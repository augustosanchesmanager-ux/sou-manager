import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { validateEvolutionBaseUrl } from "../evolution-manager/contract.ts";
import { buildMessagePreview, computeMessageBodyHash } from "../evolution-webhook/contract.ts";
import {
  buildEvolutionSendTextPayload,
  extractEvolutionSentMessageId,
  isInboxSendRoleAllowed,
  validateInboxSendRequest,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, code: "METHOD_NOT_ALLOWED", error: "Use POST." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const authHeader = req.headers.get("Authorization") || "";

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      { ok: false, code: "MISCONFIGURED_BACKEND", error: "Configuração Supabase ausente." },
      500,
    );
  }

  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse(
      { ok: false, code: "UNAUTHORIZED", error: "Token de autenticação ausente." },
      401,
    );
  }

  // 1. Validate caller JWT
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse(
      { ok: false, code: "UNAUTHORIZED", error: "Sessão inválida ou expirada." },
      401,
    );
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 2. Resolve tenant & RBAC (owner / manager / receptionist / superadmin; barber blocked)
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("tenant_id, role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.tenant_id) {
    return jsonResponse(
      { ok: false, code: "NO_TENANT", error: "Usuário sem barbearia vinculada." },
      403,
    );
  }

  if (String(profile.status || "").trim().toLowerCase() !== "active") {
    return jsonResponse(
      { ok: false, code: "FORBIDDEN", error: "Usuário sem acesso ativo." },
      403,
    );
  }

  const normalizedRole = String(profile.role || "").trim().toLowerCase();
  const isSuperAdmin =
    normalizedRole === "superadmin" ||
    normalizedRole === "super_admin" ||
    normalizedRole === "super admin";
  if (!isInboxSendRoleAllowed(profile.role, isSuperAdmin)) {
    return jsonResponse(
      {
        ok: false,
        code: "FORBIDDEN",
        error: "Seu perfil não tem permissão para enviar mensagens pela Inbox WhatsApp.",
      },
      403,
    );
  }

  const tenantId = String(profile.tenant_id);

  // 3. Verify FeatureKey 'whatsapp' (via userClient so auth.uid() is populated inside tenant_has_feature)
  const { data: hasWhatsappFeature, error: featureError } = await userClient.rpc(
    "tenant_has_feature",
    {
      p_tenant_id: tenantId,
      p_feature: "whatsapp",
    },
  );

  if (featureError || (!isSuperAdmin && !hasWhatsappFeature)) {
    return jsonResponse(
      {
        ok: false,
        code: "FEATURE_UNAVAILABLE",
        error: "O recurso WhatsApp não está habilitado no plano atual.",
      },
      403,
    );
  }

  // 4. Validate request payload
  const rawBody = await req.json().catch(() => null);
  const validated = validateInboxSendRequest(rawBody);
  if (!validated.valid) {
    return jsonResponse({ ok: false, code: validated.code, error: validated.error }, 400);
  }

  // 5. Validate Evolution API server secrets (Zero Mock)
  const rawBaseUrl = Deno.env.get("EVOLUTION_API_BASE_URL") || "";
  const apiKey = (Deno.env.get("EVOLUTION_API_KEY") || "").trim();

  if (!rawBaseUrl.trim() || !apiKey) {
    return jsonResponse(
      {
        ok: false,
        code: "EVOLUTION_NOT_CONFIGURED",
        error: "Servidor Evolution API ainda não configurado nos secrets do ambiente.",
      },
      503,
    );
  }

  const urlCheck = validateEvolutionBaseUrl(rawBaseUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    return jsonResponse(
      { ok: false, code: "INVALID_EVOLUTION_URL", error: urlCheck.error || "URL Evolution inválida." },
      500,
    );
  }

  // 6. Load tenant-scoped conversation and WhatsApp instance
  const { data: conversation, error: convError } = await adminClient
    .from("whatsapp_conversations")
    .select("id, tenant_id, remote_jid, contact_phone")
    .eq("id", validated.conversationId)
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (convError || !conversation) {
    return jsonResponse(
      { ok: false, code: "CONVERSATION_NOT_FOUND", error: "Conversa não encontrada." },
      404,
    );
  }

  const { data: instance } = await adminClient
    .from("tenant_whatsapp_instances")
    .select("instance_name, status")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (!instance || instance.status !== "connected") {
    return jsonResponse(
      {
        ok: false,
        code: "WHATSAPP_NOT_CONNECTED",
        error: "O WhatsApp da unidade não está conectado. Reconecte via QR Code para enviar mensagens.",
      },
      409,
    );
  }

  const { data: config } = await adminClient
    .from("whatsapp_agent_configs")
    .select("handoff_pause_minutes")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  const handoffPauseMinutes =
    typeof config?.handoff_pause_minutes === "number" ? config.handoff_pause_minutes : 60;

  // 7. ADR-063 Echo Protection: pre-register message as `pending` with `body_hash` BEFORE sendText
  const bodyHash = await computeMessageBodyHash(validated.text);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const { data: pendingMessage, error: insertError } = await adminClient
    .from("whatsapp_messages")
    .insert({
      tenant_id: tenantId,
      conversation_id: conversation.id,
      external_message_id: null,
      body_hash: bodyHash,
      direction: "outbound",
      sender_type: "human_panel",
      sender_user_id: user.id,
      message_type: "text",
      body: validated.text,
      delivery_status: "pending",
      created_at: nowIso,
    })
    .select("*")
    .single();

  if (insertError || !pendingMessage) {
    return jsonResponse(
      { ok: false, code: "MESSAGE_PERSIST_FAILED", error: "Falha ao registrar mensagem na fila local." },
      500,
    );
  }

  // 8. Dispatch to Evolution API v2
  const sendPayload = buildEvolutionSendTextPayload({
    recipient: conversation.contact_phone || conversation.remote_jid,
    text: validated.text,
  });

  let evoResponse: Response;
  try {
    evoResponse = await fetch(
      `${urlCheck.normalized}/message/sendText/${encodeURIComponent(instance.instance_name)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify(sendPayload),
      },
    );
  } catch (networkErr) {
    await adminClient
      .from("whatsapp_messages")
      .update({ delivery_status: "failed" })
      .eq("id", pendingMessage.id)
      .eq("tenant_id", tenantId);

    return jsonResponse(
      {
        ok: false,
        code: "EVOLUTION_NETWORK_ERROR",
        error: networkErr instanceof Error ? networkErr.message : "Erro de rede ao enviar mensagem.",
      },
      502,
    );
  }

  const evoBody = await evoResponse.json().catch(() => null);
  if (!evoResponse.ok) {
    await adminClient
      .from("whatsapp_messages")
      .update({ delivery_status: "failed" })
      .eq("id", pendingMessage.id)
      .eq("tenant_id", tenantId);

    return jsonResponse(
      {
        ok: false,
        code: "EVOLUTION_SEND_FAILED",
        error:
          (evoBody && typeof evoBody === "object" && typeof (evoBody as Record<string, unknown>).message === "string"
            ? String((evoBody as Record<string, unknown>).message)
            : null) || `Falha ao enviar mensagem pelo WhatsApp (HTTP ${evoResponse.status}).`,
      },
      502,
    );
  }

  // 9. Finalize message and pause AI for human handoff
  const externalMessageId = extractEvolutionSentMessageId(evoBody);
  const messagePatch: Record<string, unknown> = { delivery_status: "sent" };
  if (externalMessageId) {
    messagePatch.external_message_id = externalMessageId;
  }

  const { data: finalizedMessage } = await adminClient
    .from("whatsapp_messages")
    .update(messagePatch)
    .eq("id", pendingMessage.id)
    .eq("tenant_id", tenantId)
    .select("*")
    .maybeSingle();

  const pausedUntilIso = new Date(nowMs + handoffPauseMinutes * 60_000).toISOString();
  const preview = buildMessagePreview("text", validated.text);

  await adminClient
    .from("whatsapp_conversations")
    .update({
      status: "open",
      unread_count: 0,
      last_message_at: nowIso,
      last_message_preview: preview,
      ai_paused_until: pausedUntilIso,
      ai_pause_reason: "human_reply",
      pending_ai_reply_at: null,
      updated_at: nowIso,
    })
    .eq("id", conversation.id)
    .eq("tenant_id", tenantId);

  return jsonResponse({
    ok: true,
    message: finalizedMessage ?? { ...pendingMessage, ...messagePatch },
    aiPausedUntil: pausedUntilIso,
  });
});
