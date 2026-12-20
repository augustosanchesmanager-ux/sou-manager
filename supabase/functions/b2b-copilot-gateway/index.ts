import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  B2B_COPILOT_SECRET_HEADER,
  timingSafeEqual,
  validateB2bGatewayRequest,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": `content-type, ${B2B_COPILOT_SECRET_HEADER}`,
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

  // 1. Fail-closed server secret validation (zero SUPABASE_SERVICE_ROLE_KEY exposed to n8n)
  const expectedSecret = (Deno.env.get("B2B_COPILOT_N8N_SECRET") || "").trim();
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  if (!expectedSecret || !supabaseUrl || !serviceRoleKey) {
    return jsonResponse(
      { ok: false, code: "GATEWAY_NOT_CONFIGURED", error: "B2B Copilot Gateway not configured." },
      503,
    );
  }

  const providedSecret = (req.headers.get(B2B_COPILOT_SECRET_HEADER) || "").trim();
  if (!providedSecret || !timingSafeEqual(providedSecret, expectedSecret)) {
    return jsonResponse(
      { ok: false, code: "UNAUTHORIZED", error: "Unauthorized B2B Copilot caller." },
      401,
    );
  }

  // 2. Strict action & payload validation (explicit allowlist only)
  const rawBody = await req.json().catch(() => null);
  const validated = validateB2bGatewayRequest(rawBody);
  if (!validated.valid) {
    return jsonResponse({ ok: false, code: validated.code, error: validated.error }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 3. Dispatch exclusively to allowlisted B2B RPCs
  if (validated.action === "fetch_daily_summaries") {
    const { data, error } = await adminClient.rpc("get_daily_whatsapp_summaries", {
      p_target_date: validated.targetDate,
      p_shift: validated.shift,
      p_ignore_schedule: validated.ignoreSchedule,
    });

    if (error) {
      console.error("[b2b-copilot-gateway] fetch_daily_summaries RPC error:", error.message);
      return jsonResponse({ ok: false, code: "RPC_ERROR", error: error.message }, 500);
    }

    return jsonResponse({ ok: true, data });
  }

  if (validated.action === "record_summary_dispatch") {
    const { data, error } = await adminClient.rpc("record_b2b_summary_dispatch", {
      p_tenant_id: validated.tenantId,
      p_dispatch_date: validated.dispatchDate,
      p_shift: validated.shift,
      p_idempotency_key: validated.idempotencyKey,
      p_status: validated.status,
      p_recipient_phone: validated.recipientPhone,
      p_provider_message_id: validated.providerMessageId,
      p_error_message: validated.errorMessage,
      p_payload_summary: validated.payloadSummary,
    });

    if (error) {
      console.error("[b2b-copilot-gateway] record_summary_dispatch RPC error:", error.message);
      return jsonResponse({ ok: false, code: "RPC_ERROR", error: error.message }, 500);
    }

    return jsonResponse({ ok: true, data });
  }

  if (validated.action === "claim_pending_alerts") {
    const { data, error } = await adminClient.rpc("claim_pending_b2b_alerts", {
      p_limit: validated.limit,
    });

    if (error) {
      console.error("[b2b-copilot-gateway] claim_pending_alerts RPC error:", error.message);
      return jsonResponse({ ok: false, code: "RPC_ERROR", error: error.message }, 500);
    }

    return jsonResponse({ ok: true, data });
  }

  // ack_alert_dispatch
  const { data, error } = await adminClient.rpc("ack_b2b_alert_dispatch", {
    p_alert_id: validated.alertId,
    p_tenant_id: validated.tenantId,
    p_status: validated.status,
    p_provider_message_id: validated.providerMessageId,
    p_error_message: validated.errorMessage,
  });

  if (error) {
    console.error("[b2b-copilot-gateway] ack_alert_dispatch RPC error:", error.message);
    return jsonResponse({ ok: false, code: "RPC_ERROR", error: error.message }, 500);
  }

  return jsonResponse({ ok: true, data });
});
