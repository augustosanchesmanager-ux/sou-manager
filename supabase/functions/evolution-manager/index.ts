import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  buildTenantInstanceName,
  executeConnectOrRefreshFlow,
  isValidEvolutionManagerAction,
  normalizeEvolutionConnectionState,
  syncEvolutionInstanceWebhook,
  validateEvolutionBaseUrl,
  validateWebhookSecretForAction,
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

const ALLOWED_ROLES = new Set(["owner", "manager", "admin", "super_admin", "superadmin", "super admin"]);
const SUPER_ADMIN_ROLES = new Set(["super_admin", "superadmin", "super admin"]);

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
    return jsonResponse({ ok: false, code: "MISCONFIGURED_BACKEND", error: "Configuração Supabase ausente." }, 500);
  }

  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ ok: false, code: "UNAUTHORIZED", error: "Token de autenticação ausente." }, 401);
  }

  // 1. Validar usuário autenticado via JWT
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();

  if (userError || !user) {
    return jsonResponse({ ok: false, code: "UNAUTHORIZED", error: "Sessão inválida ou expirada." }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // 2. Resolver tenant_id e role do usuário (fail-closed)
  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("tenant_id, role, status")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile?.tenant_id) {
    return jsonResponse({ ok: false, code: "NO_TENANT", error: "Usuário sem barbearia vinculada." }, 403);
  }

  if (String(profile.status || "").trim().toLowerCase() !== "active") {
    return jsonResponse({ ok: false, code: "FORBIDDEN", error: "Usuário sem acesso ativo." }, 403);
  }

  const role = String(profile.role || "").trim().toLowerCase();
  const isSuperAdmin = SUPER_ADMIN_ROLES.has(role);
  if (!isSuperAdmin && !ALLOWED_ROLES.has(role)) {
    return jsonResponse(
      { ok: false, code: "FORBIDDEN", error: "Apenas gestores ou proprietários podem configurar o WhatsApp." },
      403,
    );
  }

  const tenantId = String(profile.tenant_id);

  // 3. Verificar FeatureKey 'whatsapp' no plano efetivo do tenant (via userClient para preencher auth.uid())
  const { data: hasWhatsappFeature, error: featureError } = await userClient.rpc("tenant_has_feature", {
    p_tenant_id: tenantId,
    p_feature: "whatsapp",
  });

  if (featureError || (!isSuperAdmin && !hasWhatsappFeature)) {
    return jsonResponse(
      {
        ok: false,
        code: "FEATURE_UNAVAILABLE",
        error: "A automação WhatsApp (Evolution API) não está habilitada no plano atual.",
      },
      403,
    );
  }

  const body = await req.json().catch(() => ({}));
  const action = body?.action || "status";
  if (!isValidEvolutionManagerAction(action)) {
    return jsonResponse({ ok: false, code: "INVALID_ACTION", error: "Ação inválida." }, 400);
  }

  // 4. Validar segredos server-side da Evolution API (Zero Mock + fail-closed para webhook secret)
  const rawBaseUrl = Deno.env.get("EVOLUTION_API_BASE_URL") || "";
  const apiKey = (Deno.env.get("EVOLUTION_API_KEY") || "").trim();
  const rawWebhookSecret = Deno.env.get("EVOLUTION_WEBHOOK_SECRET") || "";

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

  const webhookSecretCheck = validateWebhookSecretForAction(action, rawWebhookSecret);
  if (!webhookSecretCheck.valid) {
    return jsonResponse(
      {
        ok: false,
        code: webhookSecretCheck.code || "EVOLUTION_WEBHOOK_SECRET_MISSING",
        error: webhookSecretCheck.error || "EVOLUTION_WEBHOOK_SECRET ausente.",
      },
      webhookSecretCheck.status || 503,
    );
  }

  const webhookSecret = webhookSecretCheck.secret || "";

  const urlCheck = validateEvolutionBaseUrl(rawBaseUrl);
  if (!urlCheck.valid || !urlCheck.normalized) {
    return jsonResponse(
      { ok: false, code: "INVALID_EVOLUTION_URL", error: urlCheck.error || "URL Evolution inválida." },
      500,
    );
  }

  const baseUrl = urlCheck.normalized;
  const instanceName = buildTenantInstanceName(tenantId);
  const webhookUrl = `${supabaseUrl.replace(/\/+$/, "")}/functions/v1/evolution-webhook`;
  const evoHeaders = {
    "Content-Type": "application/json",
    apikey: apiKey,
  };

  try {
    if (action === "status") {
      const stateRes = await fetch(`${baseUrl}/instance/connectionState/${encodeURIComponent(instanceName)}`, {
        method: "GET",
        headers: evoHeaders,
      });

      if (stateRes.status === 404) {
        return jsonResponse({
          ok: true,
          instanceName,
          status: "disconnected",
          qrCodeBase64: null,
        });
      }

      const stateData = await stateRes.json().catch(() => ({}));
      const rawState = stateData?.instance?.state ?? stateData?.state ?? "close";
      const status = normalizeEvolutionConnectionState(rawState);

      await adminClient.from("tenant_whatsapp_instances").upsert(
        {
          tenant_id: tenantId,
          instance_name: instanceName,
          integration_type: "WHATSAPP-BAILEYS",
          status,
          last_qr_code: status === "connected" ? null : undefined,
          last_connected_at: status === "connected" ? new Date().toISOString() : undefined,
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id" },
      );

      return jsonResponse({
        ok: true,
        instanceName,
        status,
      });
    }

    if (action === "sync_webhook") {
      const { data: existingInstance, error: instanceError } = await adminClient
        .from("tenant_whatsapp_instances")
        .select("instance_name")
        .eq("tenant_id", tenantId)
        .maybeSingle();

      if (instanceError) {
        return jsonResponse(
          { ok: false, code: "INSTANCE_LOOKUP_ERROR", error: instanceError.message },
          500,
        );
      }

      if (!existingInstance?.instance_name) {
        return jsonResponse(
          {
            ok: false,
            code: "INSTANCE_NOT_FOUND",
            error: "Nenhuma instância WhatsApp cadastrada para esta barbearia.",
          },
          404,
        );
      }

      const targetInstanceName = String(existingInstance.instance_name);
      const syncResult = await syncEvolutionInstanceWebhook({
        baseUrl,
        instanceName: targetInstanceName,
        evoHeaders,
        webhookUrl,
        webhookSecret,
      });

      await adminClient
        .from("tenant_whatsapp_instances")
        .update({
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq("tenant_id", tenantId)
        .eq("instance_name", targetInstanceName);

      return jsonResponse({
        ok: true,
        instanceName: syncResult.instanceName,
        webhookUrl: syncResult.webhookUrl,
        events: syncResult.events,
      });
    }

    if (action === "connect" || action === "refresh_qr") {
      const flowResult = await executeConnectOrRefreshFlow({
        baseUrl,
        instanceName,
        evoHeaders,
        webhookUrl,
        webhookSecret,
      });

      const nextStatus = flowResult.qrCodeBase64 ? "connecting" : "connected";
      await adminClient.from("tenant_whatsapp_instances").upsert(
        {
          tenant_id: tenantId,
          instance_name: instanceName,
          integration_type: "WHATSAPP-BAILEYS",
          status: nextStatus,
          last_qr_code: flowResult.qrCodeBase64,
          last_qr_at: flowResult.qrCodeBase64 ? new Date().toISOString() : null,
          last_connected_at: nextStatus === "connected" ? new Date().toISOString() : undefined,
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id" },
      );

      return jsonResponse({
        ok: true,
        instanceName,
        status: nextStatus,
        qrCodeBase64: flowResult.qrCodeBase64,
        pairingCode: flowResult.pairingCode,
        webhookSynced: flowResult.webhookSynced,
      });
    }

    // action === "disconnect"
    await fetch(`${baseUrl}/instance/logout/${encodeURIComponent(instanceName)}`, {
      method: "DELETE",
      headers: evoHeaders,
    });

    await adminClient.from("tenant_whatsapp_instances").upsert(
      {
        tenant_id: tenantId,
        instance_name: instanceName,
        integration_type: "WHATSAPP-BAILEYS",
        status: "disconnected",
        last_qr_code: null,
        last_error: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "tenant_id" },
    );

    return jsonResponse({
      ok: true,
      instanceName,
      status: "disconnected",
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erro ao comunicar com a Evolution API.";
    return jsonResponse({ ok: false, code: "EVOLUTION_UPSTREAM_ERROR", error: message }, 502);
  }
});
