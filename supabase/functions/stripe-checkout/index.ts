import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  buildStripeCheckoutFormParams,
  buildStripePortalFormParams,
  resolveStripePriceId,
  validateCheckoutRequest,
  type StripeCheckoutRequestInput,
} from "./contract.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonResponse = (body: Record<string, unknown>, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });

const ALLOWED_ROLES = new Set(["owner", "manager", "admin", "super_admin"]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ code: "METHOD_NOT_ALLOWED", error: "Use POST." }, 405);
  }

  const selfServiceEnabled = Deno.env.get("STRIPE_SELF_SERVICE_ENABLED")?.trim() === "true";
  const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY")?.trim() || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

  let payload: StripeCheckoutRequestInput = {};
  try {
    payload = (await req.json()) as StripeCheckoutRequestInput;
  } catch {
    return jsonResponse({ code: "INVALID_JSON", error: "Corpo JSON inválido." }, 400);
  }

  const validation = validateCheckoutRequest(payload, selfServiceEnabled, Boolean(stripeSecretKey));
  if (!validation.ok) {
    return jsonResponse(
      {
        code: validation.code,
        error: validation.message,
        fallbackToAssisted: Boolean(validation.fallbackToAssisted),
      },
      validation.status,
    );
  }

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse(
      {
        code: "MISCONFIGURED_RUNTIME",
        error: "Variáveis de ambiente do Supabase ausentes no runtime.",
        fallbackToAssisted: true,
      },
      500,
    );
  }

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Sessão autenticada obrigatória." }, 401);
  }

  // 1. Validate caller JWT
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData?.user) {
    return jsonResponse({ code: "UNAUTHORIZED", error: "Token de sessão inválido ou expirado." }, 401);
  }

  // 2. Resolve caller tenant and verify management role
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile, error: profileError } = await adminClient
    .from("profiles")
    .select("tenant_id, role, is_super_admin")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (profileError || !profile?.tenant_id) {
    return jsonResponse({ code: "TENANT_NOT_FOUND", error: "Tenant ativo não encontrado para o usuário." }, 403);
  }

  const normalizedRole = String(profile.role || "").toLowerCase();
  if (!profile.is_super_admin && !ALLOWED_ROLES.has(normalizedRole)) {
    return jsonResponse(
      { code: "FORBIDDEN", error: "Apenas proprietários ou gerentes podem alterar o plano da unidade." },
      403,
    );
  }

  const tenantId = String(profile.tenant_id);

  // 3. Look up existing Stripe customer id if available
  const { data: subscriptionRow } = await adminClient
    .from("subscriptions")
    .select("external_customer_id")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const existingCustomerId =
    typeof subscriptionRow?.external_customer_id === "string"
      ? subscriptionRow.external_customer_id
      : null;

  // 4. Billing Portal mode
  if (validation.mode === "portal") {
    if (!existingCustomerId) {
      return jsonResponse(
        {
          code: "NO_STRIPE_CUSTOMER",
          error: "Esta unidade ainda não possui assinatura ativa na Stripe.",
          fallbackToAssisted: true,
        },
        400,
      );
    }

    const portalBody = buildStripePortalFormParams({
      customerId: existingCustomerId,
      returnBaseUrl: validation.returnBaseUrl,
    });

    const stripeRes = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeSecretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: portalBody.toString(),
    });

    const stripeData = await stripeRes.json();
    if (!stripeRes.ok || !stripeData?.url) {
      return jsonResponse(
        {
          code: "STRIPE_PORTAL_ERROR",
          error: stripeData?.error?.message || "Falha ao abrir o portal de faturamento Stripe.",
          fallbackToAssisted: true,
        },
        502,
      );
    }

    return jsonResponse({ url: stripeData.url, sessionId: stripeData.id }, 200);
  }

  // 5. Checkout Session mode
  const priceId = resolveStripePriceId(validation.planCode!, validation.billingCycle, {
    STRIPE_PRICE_PRO_MONTHLY: Deno.env.get("STRIPE_PRICE_PRO_MONTHLY"),
    STRIPE_PRICE_PRO_ANNUAL: Deno.env.get("STRIPE_PRICE_PRO_ANNUAL"),
    STRIPE_PRICE_PREMIUM_MONTHLY: Deno.env.get("STRIPE_PRICE_PREMIUM_MONTHLY"),
    STRIPE_PRICE_PREMIUM_ANNUAL: Deno.env.get("STRIPE_PRICE_PREMIUM_ANNUAL"),
  });

  if (!priceId) {
    return jsonResponse(
      {
        code: "SELF_SERVICE_DISABLED",
        error: "Preço Stripe não configurado para o plano/ciclo selecionado.",
        fallbackToAssisted: true,
      },
      503,
    );
  }

  const checkoutBody = buildStripeCheckoutFormParams({
    tenantId,
    planCode: validation.planCode!,
    billingCycle: validation.billingCycle,
    priceId,
    returnBaseUrl: validation.returnBaseUrl,
    customerId: existingCustomerId,
    customerEmail: payload.customerEmail || userData.user.email || null,
  });

  const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stripeSecretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: checkoutBody.toString(),
  });

  const stripeData = await stripeRes.json();
  if (!stripeRes.ok || !stripeData?.url) {
    return jsonResponse(
      {
        code: "STRIPE_CHECKOUT_ERROR",
        error: stripeData?.error?.message || "Falha ao criar sessão de checkout Stripe.",
        fallbackToAssisted: true,
      },
      502,
    );
  }

  return jsonResponse({ url: stripeData.url, sessionId: stripeData.id }, 200);
});
