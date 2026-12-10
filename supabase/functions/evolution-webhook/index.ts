import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseEvolutionWebhookEvent, timingSafeEqual } from "./contract.ts";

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

  if (!parsed.nextStatus) {
    return jsonResponse({ ok: true, received: true, event: parsed.event, updated: false });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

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
