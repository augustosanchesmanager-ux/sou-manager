import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { validateEvolutionBaseUrl } from "../evolution-manager/contract.ts";
import { extractEvolutionSentMessageId } from "../whatsapp-inbox-send/contract.ts";
import {
  buildAiSendTextPayload,
  DEFAULT_WHATSAPP_AI_GEMINI_MODEL,
  fetchGeminiWithRetry,
  processClaimedConversation,
  timingSafeEqual,
  type ClaimedWhatsAppAiConversation,
  type ThreadMessageRow,
  type WhatsAppAiWorkerDeps,
} from "./contract.ts";
import type {
  GeminiStructuredPrompt,
  PublicAvailableSlotItem,
  PublicTenantProfileSlim,
} from "./prompt.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const DEFAULT_GEMINI_MODEL = DEFAULT_WHATSAPP_AI_GEMINI_MODEL;
const MAX_BATCH_SIZE = 10;

function estimateBase64ByteLength(base64: string): number {
  const clean = base64.replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function createRuntimeDeps(params: {
  adminClient: SupabaseClient;
  evolutionBaseUrl: string;
  evolutionApiKey: string;
  geminiApiKey: string;
  geminiModel: string;
  appBaseUrl: string;
}): WhatsAppAiWorkerDeps {
  const {
    adminClient,
    evolutionBaseUrl,
    evolutionApiKey,
    geminiApiKey,
    geminiModel,
    appBaseUrl,
  } = params;

  return {
    appBaseUrl,

    async getInstance(tenantId: string) {
      const { data } = await adminClient
        .from("tenant_whatsapp_instances")
        .select("instance_name, status")
        .eq("tenant_id", tenantId)
        .maybeSingle();

      if (!data?.instance_name) return null;
      return {
        instance_name: String(data.instance_name),
        status: String(data.status || "disconnected"),
      };
    },

    async listRecentMessages(tenantId: string, conversationId: string, limit: number) {
      const { data } = await adminClient
        .from("whatsapp_messages")
        .select(
          "id, external_message_id, direction, sender_type, message_type, body, media_metadata, created_at",
        )
        .eq("tenant_id", tenantId)
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(limit);

      return ((data as ThreadMessageRow[]) || []).reverse();
    },

    async getPublicTenantProfile(tenantId: string): Promise<PublicTenantProfileSlim | null> {
      const { data, error } = await adminClient.rpc("get_public_tenant_profile", {
        p_tenant_identifier: tenantId,
      });
      if (error || !data || typeof data !== "object") return null;
      return data as PublicTenantProfileSlim;
    },

    async getPublicAvailableSlots(
      tenantId: string,
      dateKey: string,
    ): Promise<{ slots: PublicAvailableSlotItem[]; has_shorter_slots?: boolean }> {
      const { data, error } = await adminClient.rpc("get_public_available_slots", {
        p_tenant_identifier: tenantId,
        p_staff_id: null,
        p_service_ids: null,
        p_date: dateKey,
      });

      if (error || !data || typeof data !== "object") {
        return { slots: [], has_shorter_slots: false };
      }

      const obj = data as { slots?: PublicAvailableSlotItem[]; has_shorter_slots?: boolean };
      return {
        slots: Array.isArray(obj.slots) ? obj.slots : [],
        has_shorter_slots: Boolean(obj.has_shorter_slots),
      };
    },

    async getQuotaUsage({ tenantId, dayStartIso, monthStartIso }) {
      const [{ data: cfg }, { count: dailyCount }, { count: monthlyCount }] = await Promise.all([
        adminClient
          .from("whatsapp_agent_configs")
          .select("daily_ai_limit, monthly_ai_limit")
          .eq("tenant_id", tenantId)
          .maybeSingle(),
        adminClient
          .from("ai_usage_logs")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .eq("feature", "whatsapp_ai_agent")
          .eq("status", "success")
          .gte("created_at", dayStartIso),
        adminClient
          .from("ai_usage_logs")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId)
          .eq("feature", "whatsapp_ai_agent")
          .eq("status", "success")
          .gte("created_at", monthStartIso),
      ]);

      return {
        dailyUsed: Number(dailyCount || 0),
        dailyLimit: typeof cfg?.daily_ai_limit === "number" ? cfg.daily_ai_limit : 150,
        monthlyUsed: Number(monthlyCount || 0),
        monthlyLimit: typeof cfg?.monthly_ai_limit === "number" ? cfg.monthly_ai_limit : 3000,
      };
    },

    async pauseConversationForQuota({ tenantId, conversationId, pauseUntilIso, exceededKind, quota }) {
      console.warn("[whatsapp-ai-worker] Quota exceeded — AI paused, manual inbox unaffected:", {
        tenantId,
        conversationId,
        exceededKind,
        dailyUsed: quota.dailyUsed,
        dailyLimit: quota.dailyLimit,
        monthlyUsed: quota.monthlyUsed,
        monthlyLimit: quota.monthlyLimit,
      });

      await adminClient
        .from("whatsapp_conversations")
        .update({
          ai_paused_until: pauseUntilIso,
          ai_pause_reason: "quota_exceeded",
          pending_ai_reply_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId)
        .eq("tenant_id", tenantId);
    },

    async downloadMediaBase64({ instanceName, externalMessageId, remoteJid }) {
      const url = `${evolutionBaseUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(instanceName)}`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: evolutionApiKey,
        },
        body: JSON.stringify({
          message: {
            key: {
              id: externalMessageId,
              remoteJid,
              fromMe: false,
            },
          },
          convertToMp4: false,
        }),
      }).catch(() => null);

      if (!res || !res.ok) return null;
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      const rawBase64 = typeof body?.base64 === "string" ? body.base64.trim() : "";
      if (!rawBase64) return null;

      const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, "");
      const mimeType =
        typeof body?.mimetype === "string" && body.mimetype.trim()
          ? body.mimetype.split(";")[0].trim()
          : "audio/ogg";

      return {
        base64: cleanBase64,
        mimeType,
        byteLength: estimateBase64ByteLength(cleanBase64),
      };
    },

    async transcribeAudioWithGemini({ base64, mimeType }) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey}`;
      const res = await fetchGeminiWithRetry(
        geminiUrl,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: "Transcreva fielmente em português do Brasil o áudio a seguir enviado por um cliente de barbearia. Retorne apenas a transcrição limpa, sem comentários adicionais.",
                  },
                  {
                    inlineData: {
                      mimeType,
                      data: base64,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 400,
            },
          }),
        },
        {
          onRetry: (attempt, reason, delayMs) => {
            console.warn("[whatsapp-ai-worker] Retry transcrição Gemini:", {
              attempt,
              reason,
              delayMs,
              model: geminiModel,
            });
          },
        },
      ).catch(() => null);

      if (!res || !res.ok) return null;
      const data = await res.json().catch(() => null);
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      return typeof text === "string" && text.trim() ? text.trim() : null;
    },

    async saveAudioTranscript({ tenantId, messageId, transcript }) {
      await adminClient
        .from("whatsapp_messages")
        .update({ body: transcript })
        .eq("id", messageId)
        .eq("tenant_id", tenantId);
    },

    async generateAgentReply(prompt: GeminiStructuredPrompt) {
      const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${geminiApiKey}`;
      const res = await fetchGeminiWithRetry(
        geminiUrl,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: prompt.systemInstruction }],
            },
            contents: prompt.contents,
            generationConfig: {
              temperature: 0.3,
              maxOutputTokens: 700,
              responseMimeType: "application/json",
            },
          }),
        },
        {
          onRetry: (attempt, reason, delayMs) => {
            console.warn("[whatsapp-ai-worker] Retry resposta Gemini:", {
              attempt,
              reason,
              delayMs,
              model: geminiModel,
            });
          },
        },
      );

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new Error(`Gemini HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }

      const data = await res.json();
      const rawText = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || "");
      const usage = data?.usageMetadata || {};
      const promptTokens = Number(usage.promptTokenCount || 0);
      const completionTokens = Number(usage.candidatesTokenCount || 0);
      const totalTokens = Number(usage.totalTokenCount || promptTokens + completionTokens);

      return {
        rawText,
        promptTokens,
        completionTokens,
        totalTokens,
        model: geminiModel,
      };
    },

    async preRegisterPendingOutbound({ tenantId, conversationId, body, bodyHash, createdAtIso }) {
      const { data, error } = await adminClient
        .from("whatsapp_messages")
        .insert({
          tenant_id: tenantId,
          conversation_id: conversationId,
          external_message_id: null,
          body_hash: bodyHash,
          direction: "outbound",
          sender_type: "ai_agent",
          message_type: "text",
          body,
          delivery_status: "pending",
          created_at: createdAtIso,
        })
        .select("id")
        .single();

      if (error || !data?.id) {
        throw new Error(`Falha ao pré-registrar mensagem outbound: ${error?.message || "unknown"}`);
      }

      return { id: String(data.id) };
    },

    async sendEvolutionText({ instanceName, recipient, text, delayMs }) {
      const payload = buildAiSendTextPayload({ recipient, text, delayMs });
      let res: Response;
      try {
        res = await fetch(
          `${evolutionBaseUrl}/message/sendText/${encodeURIComponent(instanceName)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: evolutionApiKey,
            },
            body: JSON.stringify(payload),
          },
        );
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : "Erro de rede ao enviar via Evolution API.",
        };
      }

      const body = await res.json().catch(() => null);
      if (!res.ok) {
        return {
          ok: false,
          error: `Evolution API HTTP ${res.status}`,
        };
      }

      return {
        ok: true,
        externalMessageId: extractEvolutionSentMessageId(body),
      };
    },

    async finalizeOutboundMessage({ tenantId, messageId, externalMessageId, deliveryStatus }) {
      const patch: Record<string, unknown> = { delivery_status: deliveryStatus };
      if (externalMessageId) {
        patch.external_message_id = externalMessageId;
      }
      await adminClient
        .from("whatsapp_messages")
        .update(patch)
        .eq("id", messageId)
        .eq("tenant_id", tenantId);
    },

    async updateConversationAfterReply({
      tenantId,
      conversationId,
      lastMessageAtIso,
      lastMessagePreview,
      pauseUntilIso,
      pauseReason,
    }) {
      const patch: Record<string, unknown> = {
        last_message_at: lastMessageAtIso,
        last_message_preview: lastMessagePreview,
        pending_ai_reply_at: null,
        updated_at: new Date().toISOString(),
      };
      if (pauseUntilIso && pauseReason) {
        patch.ai_paused_until = pauseUntilIso;
        patch.ai_pause_reason = pauseReason;
      }

      await adminClient
        .from("whatsapp_conversations")
        .update(patch)
        .eq("id", conversationId)
        .eq("tenant_id", tenantId);
    },

    async releaseLock({ tenantId, conversationId, clearPendingReply }) {
      const patch: Record<string, unknown> = {
        processing_locked_at: null,
        updated_at: new Date().toISOString(),
      };
      if (clearPendingReply) {
        patch.pending_ai_reply_at = null;
      }
      await adminClient
        .from("whatsapp_conversations")
        .update(patch)
        .eq("id", conversationId)
        .eq("tenant_id", tenantId);
    },

    async logAiUsage({ tenantId, model, promptTokens, completionTokens, totalTokens, latencyMs, status }) {
      await adminClient.from("ai_usage_logs").insert({
        tenant_id: tenantId,
        feature: "whatsapp_ai_agent",
        model,
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: totalTokens,
        latency_ms: latencyMs,
        cached: false,
        status,
      });
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const expectedSecret = (Deno.env.get("WHATSAPP_AI_WORKER_SECRET") || "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  if (!expectedSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ ok: false, error: "Worker not configured" }, 503);
  }

  const providedSecret = (req.headers.get("x-worker-secret") || "").trim();
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse({ ok: false, error: "Unauthorized worker caller" }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 1. Atomic claim (FOR UPDATE SKIP LOCKED + 2-minute TTL recovery)
  const { data: claimedRows, error: claimError } = await adminClient.rpc(
    "claim_pending_whatsapp_ai_conversations",
    { p_limit: MAX_BATCH_SIZE },
  );

  if (claimError) {
    console.error("[whatsapp-ai-worker] Claim RPC error:", claimError.message);
    return jsonResponse({ ok: false, error: claimError.message }, 500);
  }

  const claimed = (claimedRows || []) as ClaimedWhatsAppAiConversation[];

  // 2. Fast noop exit (< 10ms) when burst waitUntil finds nothing left to claim
  if (claimed.length === 0) {
    return jsonResponse({ ok: true, claimed: 0, noop: true, results: [] });
  }

  // 3. Validate Evolution & Gemini server secrets only when there is actual work
  const rawEvolutionUrl = Deno.env.get("EVOLUTION_API_BASE_URL") || "";
  const evolutionApiKey = (Deno.env.get("EVOLUTION_API_KEY") || "").trim();
  const geminiApiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  const geminiModel = (Deno.env.get("WHATSAPP_AI_GEMINI_MODEL") || DEFAULT_GEMINI_MODEL).trim();
  const appBaseUrl = (Deno.env.get("APP_URL") || "https://barber.soumanager.com").trim();

  const urlCheck = validateEvolutionBaseUrl(rawEvolutionUrl);
  if (!urlCheck.valid || !urlCheck.normalized || !evolutionApiKey || !geminiApiKey) {
    // Release claimed locks immediately so conversations are not stuck for 2 minutes
    await Promise.all(
      claimed.map((row) =>
        adminClient
          .from("whatsapp_conversations")
          .update({ processing_locked_at: null, updated_at: new Date().toISOString() })
          .eq("id", row.conversation_id)
          .eq("tenant_id", row.tenant_id),
      ),
    );
    return jsonResponse(
      { ok: false, code: "WORKER_PROVIDERS_NOT_CONFIGURED", error: "Evolution API ou Gemini não configurados." },
      503,
    );
  }

  const deps = createRuntimeDeps({
    adminClient,
    evolutionBaseUrl: urlCheck.normalized,
    evolutionApiKey,
    geminiApiKey,
    geminiModel,
    appBaseUrl,
  });

  const results = [];
  for (const row of claimed) {
    try {
      const outcome = await processClaimedConversation(row, deps);
      results.push(outcome);
    } catch (err) {
      console.error("[whatsapp-ai-worker] Falha ao processar conversa:", {
        conversationId: row.conversation_id,
        tenantId: row.tenant_id,
        error: err instanceof Error ? err.message : String(err),
      });
      results.push({
        conversationId: row.conversation_id,
        tenantId: row.tenant_id,
        status: "error",
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return jsonResponse({
    ok: true,
    claimed: claimed.length,
    noop: false,
    results,
  });
});
