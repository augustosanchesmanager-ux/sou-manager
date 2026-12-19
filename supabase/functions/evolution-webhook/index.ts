import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  buildMessagePreview,
  computeMessageBodyHash,
  ECHO_RECONCILIATION_WINDOW_MS,
  parseEvolutionWebhookEvent,
  parseMessagesUpdatePayload,
  parseMessagesUpsertPayload,
  reconcileInFlightOutboundEcho,
  timingSafeEqual,
  type ParsedEvolutionMessageUpsert,
  type PendingOutboundEchoCandidate,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-evolution-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

interface TenantAgentConfigSlim {
  enabled: boolean;
  handoff_pause_minutes: number;
  debounce_seconds: number;
}

interface ConversationRowSlim {
  id: string;
  unread_count: number;
  contact_name: string | null;
  ai_paused_until: string | null;
}

async function resolveTenantByInstance(
  adminClient: SupabaseClient,
  instanceName: string,
): Promise<string | null> {
  const { data } = await adminClient
    .from("tenant_whatsapp_instances")
    .select("tenant_id")
    .eq("instance_name", instanceName)
    .maybeSingle();

  return data?.tenant_id ? String(data.tenant_id) : null;
}

async function loadAgentConfig(
  adminClient: SupabaseClient,
  tenantId: string,
): Promise<TenantAgentConfigSlim> {
  const { data } = await adminClient
    .from("whatsapp_agent_configs")
    .select("enabled, handoff_pause_minutes, debounce_seconds")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  return {
    enabled: Boolean(data?.enabled),
    handoff_pause_minutes:
      typeof data?.handoff_pause_minutes === "number" ? data.handoff_pause_minutes : 60,
    debounce_seconds:
      typeof data?.debounce_seconds === "number" ? data.debounce_seconds : 6,
  };
}

async function findOrCreateConversation(
  adminClient: SupabaseClient,
  tenantId: string,
  msg: ParsedEvolutionMessageUpsert,
): Promise<ConversationRowSlim | null> {
  const { data: existing } = await adminClient
    .from("whatsapp_conversations")
    .select("id, unread_count, contact_name, ai_paused_until")
    .eq("tenant_id", tenantId)
    .eq("remote_jid", msg.remoteJid)
    .maybeSingle();

  if (existing?.id) {
    return existing as ConversationRowSlim;
  }

  const nowIso = new Date().toISOString();
  const { data: inserted, error: insertError } = await adminClient
    .from("whatsapp_conversations")
    .insert({
      tenant_id: tenantId,
      remote_jid: msg.remoteJid,
      contact_phone: msg.contactPhone,
      contact_name: msg.contactName,
      status: "open",
      unread_count: 0,
      last_message_at: msg.timestampIso,
      last_message_preview: buildMessagePreview(msg.messageType, msg.body),
      updated_at: nowIso,
    })
    .select("id, unread_count, contact_name, ai_paused_until")
    .maybeSingle();

  if (inserted?.id) {
    return inserted as ConversationRowSlim;
  }

  // Concurrent insert on UNIQUE(tenant_id, remote_jid): re-fetch
  if (insertError?.code === "23505") {
    const { data: retried } = await adminClient
      .from("whatsapp_conversations")
      .select("id, unread_count, contact_name, ai_paused_until")
      .eq("tenant_id", tenantId)
      .eq("remote_jid", msg.remoteJid)
      .maybeSingle();
    return (retried as ConversationRowSlim | null) ?? null;
  }

  return null;
}

interface EdgeRuntimeGlobal {
  EdgeRuntime?: {
    waitUntil?: (promise: Promise<unknown>) => void;
  };
}

function scheduleAsyncAiWorkerTrigger(params: {
  supabaseUrl: string;
  workerSecret: string;
  delaySeconds: number;
  instanceName: string;
}): boolean {
  if (!params.workerSecret || !params.supabaseUrl) {
    console.warn(
      "[evolution-webhook] WHATSAPP_AI_WORKER_SECRET ausente; disparo imediato pulado (fallback pg_cron ativo).",
    );
    return false;
  }

  const boundedDelayMs = Math.max(1_000, Math.min(20_000, params.delaySeconds * 1_000)) + 250;
  const workerUrl = `${params.supabaseUrl.replace(/\/+$/, "")}/functions/v1/whatsapp-ai-worker`;

  const triggerTask = (async () => {
    try {
      await new Promise((resolve) => setTimeout(resolve, boundedDelayMs));
      const response = await fetch(workerUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-worker-secret": params.workerSecret,
        },
        body: JSON.stringify({
          source: "webhook_debounce",
          instanceName: params.instanceName,
        }),
      });
      if (!response.ok) {
        console.warn(
          `[evolution-webhook] whatsapp-ai-worker respondeu HTTP ${response.status} para ${params.instanceName}.`,
        );
      }
    } catch (err) {
      console.error(
        "[evolution-webhook] Falha no disparo assíncrono do whatsapp-ai-worker:",
        err instanceof Error ? err.message : String(err),
      );
    }
  })();

  const runtime = (globalThis as unknown as EdgeRuntimeGlobal).EdgeRuntime;
  if (runtime && typeof runtime.waitUntil === "function") {
    runtime.waitUntil(triggerTask);
  } else {
    void triggerTask;
  }

  return true;
}

async function handleMessagesUpsert(
  adminClient: SupabaseClient,
  instanceName: string,
  rawBody: unknown,
): Promise<{
  processed: number;
  reconciled: number;
  ignored: number;
  scheduleWorkerDelaySeconds: number | null;
}> {
  const messages = parseMessagesUpsertPayload(rawBody);
  if (messages.length === 0) {
    return { processed: 0, reconciled: 0, ignored: 1, scheduleWorkerDelaySeconds: null };
  }

  const tenantId = await resolveTenantByInstance(adminClient, instanceName);
  if (!tenantId) {
    return { processed: 0, reconciled: 0, ignored: messages.length, scheduleWorkerDelaySeconds: null };
  }

  const config = await loadAgentConfig(adminClient, tenantId);
  let processed = 0;
  let reconciled = 0;
  let ignored = 0;
  let scheduleWorkerDelaySeconds: number | null = null;

  for (const msg of messages) {
    // 1. Strict idempotency by (tenant_id, external_message_id)
    const { data: duplicate } = await adminClient
      .from("whatsapp_messages")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("external_message_id", msg.externalMessageId)
      .maybeSingle();

    if (duplicate?.id) {
      ignored += 1;
      continue;
    }

    const conversation = await findOrCreateConversation(adminClient, tenantId, msg);
    if (!conversation) {
      ignored += 1;
      continue;
    }

    const bodyHash = await computeMessageBodyHash(msg.body);
    const preview = buildMessagePreview(msg.messageType, msg.body);
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    if (msg.fromMe) {
      // 2. ADR-063 Echo Protection (15s window against pre-registered pending outbound rows)
      let candidates: PendingOutboundEchoCandidate[] = [];
      if (bodyHash) {
        const windowStartIso = new Date(nowMs - ECHO_RECONCILIATION_WINDOW_MS).toISOString();
        const { data: pendingRows } = await adminClient
          .from("whatsapp_messages")
          .select("id, sender_type, body_hash, created_at")
          .eq("tenant_id", tenantId)
          .eq("conversation_id", conversation.id)
          .eq("direction", "outbound")
          .eq("delivery_status", "pending")
          .is("external_message_id", null)
          .eq("body_hash", bodyHash)
          .gte("created_at", windowStartIso)
          .order("created_at", { ascending: false })
          .limit(5);

        candidates = (pendingRows || []) as PendingOutboundEchoCandidate[];
      }

      const decision = reconcileInFlightOutboundEcho({
        incomingBodyHash: bodyHash,
        candidates,
        nowMs,
      });

      if (decision.action === "reconcile") {
        await adminClient
          .from("whatsapp_messages")
          .update({
            external_message_id: msg.externalMessageId,
            delivery_status: "sent",
          })
          .eq("id", decision.messageId)
          .eq("tenant_id", tenantId);

        reconciled += 1;
        continue;
      }

      // Manual reply typed directly on the barbershop phone (`human_phone`)
      const { error: insertErr } = await adminClient.from("whatsapp_messages").insert({
        tenant_id: tenantId,
        conversation_id: conversation.id,
        external_message_id: msg.externalMessageId,
        body_hash: bodyHash,
        direction: "outbound",
        sender_type: "human_phone",
        message_type: msg.messageType,
        body: msg.body,
        media_metadata: msg.mediaMetadata,
        delivery_status: "sent",
        created_at: msg.timestampIso,
      });

      if (insertErr?.code === "23505") {
        ignored += 1;
        continue;
      }

      const pausedUntilIso = new Date(
        nowMs + config.handoff_pause_minutes * 60_000,
      ).toISOString();

      await adminClient
        .from("whatsapp_conversations")
        .update({
          last_message_at: msg.timestampIso,
          last_message_preview: preview,
          ai_paused_until: pausedUntilIso,
          ai_pause_reason: "human_reply",
          pending_ai_reply_at: null,
          updated_at: nowIso,
        })
        .eq("id", conversation.id)
        .eq("tenant_id", tenantId);

      processed += 1;
      continue;
    }

    // 3. Inbound customer message
    const { error: inboundErr } = await adminClient.from("whatsapp_messages").insert({
      tenant_id: tenantId,
      conversation_id: conversation.id,
      external_message_id: msg.externalMessageId,
      body_hash: bodyHash,
      direction: "inbound",
      sender_type: "customer",
      message_type: msg.messageType,
      body: msg.body,
      media_metadata: msg.mediaMetadata,
      delivery_status: "delivered",
      created_at: msg.timestampIso,
    });

    if (inboundErr?.code === "23505") {
      ignored += 1;
      continue;
    }

    const isAiPaused =
      Boolean(conversation.ai_paused_until) &&
      Date.parse(String(conversation.ai_paused_until)) > nowMs;

    const convUpdate: Record<string, unknown> = {
      status: "open",
      unread_count: (conversation.unread_count || 0) + 1,
      last_message_at: msg.timestampIso,
      last_message_preview: preview,
      updated_at: nowIso,
    };

    if (msg.contactName && !conversation.contact_name) {
      convUpdate.contact_name = msg.contactName;
    }

    // Subfase 2: schedule debounce window when AI agent is enabled and not paused
    if (config.enabled && !isAiPaused) {
      convUpdate.pending_ai_reply_at = new Date(
        nowMs + config.debounce_seconds * 1_000,
      ).toISOString();
      scheduleWorkerDelaySeconds =
        scheduleWorkerDelaySeconds === null
          ? config.debounce_seconds
          : Math.min(scheduleWorkerDelaySeconds, config.debounce_seconds);
    }

    await adminClient
      .from("whatsapp_conversations")
      .update(convUpdate)
      .eq("id", conversation.id)
      .eq("tenant_id", tenantId);

    processed += 1;
  }

  return { processed, reconciled, ignored, scheduleWorkerDelaySeconds };
}

async function handleMessagesUpdate(
  adminClient: SupabaseClient,
  instanceName: string,
  rawBody: unknown,
): Promise<number> {
  const updates = parseMessagesUpdatePayload(rawBody);
  if (updates.length === 0) return 0;

  const tenantId = await resolveTenantByInstance(adminClient, instanceName);
  if (!tenantId) return 0;

  let updated = 0;
  for (const item of updates) {
    const { error } = await adminClient
      .from("whatsapp_messages")
      .update({ delivery_status: item.deliveryStatus })
      .eq("tenant_id", tenantId)
      .eq("external_message_id", item.externalMessageId);

    if (!error) updated += 1;
  }
  return updated;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const expectedSecret = (Deno.env.get("EVOLUTION_WEBHOOK_SECRET") || "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  if (!expectedSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: "Webhook not configured" }, 503);
  }

  const providedSecret = (req.headers.get("x-evolution-webhook-secret") || "").trim();
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse({ ok: false, error: "Unauthorized webhook caller" }, 401);
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = parseEvolutionWebhookEvent(rawBody);
  if (!parsed) {
    return jsonResponse({ ok: false, error: "Invalid Evolution webhook payload" }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (parsed.event === "MESSAGES_UPSERT") {
    const result = await handleMessagesUpsert(adminClient, parsed.instanceName, rawBody);
    let workerScheduled = false;
    if (result.scheduleWorkerDelaySeconds !== null) {
      const workerSecret = (Deno.env.get("WHATSAPP_AI_WORKER_SECRET") || "").trim();
      workerScheduled = scheduleAsyncAiWorkerTrigger({
        supabaseUrl,
        workerSecret,
        delaySeconds: result.scheduleWorkerDelaySeconds,
        instanceName: parsed.instanceName,
      });
    }
    return jsonResponse({
      ok: true,
      received: true,
      event: parsed.event,
      instanceName: parsed.instanceName,
      processed: result.processed,
      reconciled: result.reconciled,
      ignored: result.ignored,
      workerScheduled,
    });
  }

  if (parsed.event === "MESSAGES_UPDATE") {
    const updated = await handleMessagesUpdate(adminClient, parsed.instanceName, rawBody);
    return jsonResponse({
      ok: true,
      received: true,
      event: parsed.event,
      instanceName: parsed.instanceName,
      updated,
    });
  }

  if (!parsed.nextStatus) {
    return jsonResponse({ ok: true, received: true, event: parsed.event, updated: false });
  }

  const updatePayload: Record<string, unknown> = {
    status: parsed.nextStatus,
    last_error: parsed.lastError ?? null,
    updated_at: new Date().toISOString(),
  };

  if (parsed.qrCodeBase64 !== undefined) {
    updatePayload.last_qr_code = parsed.qrCodeBase64;
    if (parsed.qrCodeBase64) {
      updatePayload.last_qr_at = new Date().toISOString();
    }
  }

  if (parsed.nextStatus === "connected") {
    updatePayload.last_connected_at = new Date().toISOString();
    updatePayload.last_qr_code = null;
  }

  const { error } = await adminClient
    .from("tenant_whatsapp_instances")
    .update(updatePayload)
    .eq("instance_name", parsed.instanceName);

  if (error) {
    return jsonResponse({ ok: false, error: error.message }, 500);
  }

  return jsonResponse({
    ok: true,
    received: true,
    event: parsed.event,
    instanceName: parsed.instanceName,
    status: parsed.nextStatus,
  });
});
