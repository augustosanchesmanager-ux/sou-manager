import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';
import { create, getNumericDate, verify } from 'https://deno.land/x/djwt@v2.9.1/mod.ts';
import {
  buildPortalOtpWhatsAppText,
  normalizePortalPhoneDigits,
  validatePortalJwtClaims,
} from '../_shared/portalSecurity.ts';
import {
  buildTenantInstanceName,
  validateEvolutionBaseUrl,
} from '../evolution-manager/contract.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-portal-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jwtSecret = Deno.env.get('PORTAL_JWT_SECRET');
if (!jwtSecret) {
  throw new Error('Missing PORTAL_JWT_SECRET for portal-auth function.');
}

const keyBuf = new TextEncoder().encode(jwtSecret.padEnd(32, '0').substring(0, 32));
const cryptoKey = await crypto.subtle.importKey(
  'raw',
  keyBuf,
  { name: 'HMAC', hash: 'SHA-512' },
  false,
  ['sign', 'verify'],
);

interface RequestPayload {
  action: 'request_otp' | 'verify_otp' | 'validate_session' | 'logout';
  phone?: string;
  tenantId?: string;
  tenantSlug?: string;
  code?: string;
  token?: string;
  clientId?: string;
}

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });

async function isTenantPortalEligible(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
): Promise<{ eligible: boolean; shopName: string }> {
  const [{ data: addon }, { data: obs }, { data: settings }, { data: tenant }] = await Promise.all([
    supabase
      .from('tenant_addons')
      .select('status')
      .eq('tenant_id', tenantId)
      .eq('addon_key', 'CLIENT_PORTAL')
      .maybeSingle(),
    supabase
      .from('online_booking_settings')
      .select('is_active, display_name')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    supabase
      .from('tenant_settings')
      .select('booking_enabled')
      .eq('tenant_id', tenantId)
      .maybeSingle(),
    supabase
      .from('tenants')
      .select('name, status')
      .eq('id', tenantId)
      .maybeSingle(),
  ]);

  const tenantActive = tenant?.status === 'active' || tenant?.status === 'trial';
  const eligible =
    Boolean(tenantActive) &&
    (addon?.status === 'enabled' ||
      Boolean(obs?.is_active) ||
      Boolean(settings?.booking_enabled));

  const shopName = String(obs?.display_name || tenant?.name || 'Barbearia').trim();
  return { eligible, shopName };
}

async function dispatchOtpViaEvolution(
  supabase: ReturnType<typeof createClient>,
  tenantId: string,
  shopName: string,
  e164Digits: string,
  otp: string,
): Promise<{ sent: boolean; channel: 'whatsapp' | 'mock' | 'unavailable'; reason?: string }> {
  const rawBaseUrl = (Deno.env.get('EVOLUTION_API_BASE_URL') || '').trim();
  const apiKey = (Deno.env.get('EVOLUTION_API_KEY') || '').trim();
  const allowMock = Deno.env.get('PORTAL_OTP_ALLOW_MOCK') === 'true';

  if (rawBaseUrl && apiKey) {
    const urlCheck = validateEvolutionBaseUrl(rawBaseUrl);
    if (urlCheck.valid && urlCheck.normalized) {
      const { data: instance } = await supabase
        .from('tenant_whatsapp_instances')
        .select('instance_name, status')
        .eq('tenant_id', tenantId)
        .maybeSingle();

      if (instance?.status === 'connected') {
        const instanceName = instance.instance_name || buildTenantInstanceName(tenantId);
        const text = buildPortalOtpWhatsAppText(shopName, otp);

        const response = await fetch(
          `${urlCheck.normalized}/message/sendText/${encodeURIComponent(instanceName)}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: apiKey,
            },
            body: JSON.stringify({
              number: e164Digits,
              text,
              options: {
                delay: 1200,
                presence: 'composing',
              },
            }),
          },
        ).catch(() => null);

        if (response?.ok) {
          return { sent: true, channel: 'whatsapp' };
        }
      }
    }
  }

  if (allowMock) {
    console.log(`[MOCK WHATSAPP OTP] tenant=${tenantId} phone=${e164Digits}`);
    return { sent: true, channel: 'mock' };
  }

  return {
    sent: false,
    channel: 'unavailable',
    reason: 'WhatsApp da barbearia não conectado para envio automático do código.',
  };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const payload = (await req.json()) as RequestPayload;
    const { action, phone, code, token, clientId, tenantSlug } = payload;
    let tenantId = String(payload.tenantId || '').trim();

    if (!tenantId && tenantSlug) {
      const { data: resolvedId } = await supabase.rpc('resolve_public_booking_tenant_id', {
        p_tenant_identifier: tenantSlug.trim(),
      });
      if (resolvedId) {
        tenantId = String(resolvedId);
      }
    }

    if (!action || !tenantId) {
      return json({ error: 'Missing required fields' }, 400);
    }

    if (action === 'validate_session' || action === 'logout') {
      const candidateToken = token || req.headers.get('x-portal-token') || '';
      if (!candidateToken || !clientId) {
        return json({ error: 'Missing token or clientId' }, 400);
      }

      try {
        const verifiedPayload = (await verify(candidateToken, cryptoKey)) as Record<string, unknown>;
        const claimsCheck = validatePortalJwtClaims(verifiedPayload, tenantId, clientId);
        if (!claimsCheck.valid) {
          return json({ valid: false, error: claimsCheck.error || 'Invalid token claims' }, 401);
        }

        const { data: sessions, error: sessionsError } = await supabase
          .from('portal_sessions')
          .select('id, token_hash, expires_at')
          .eq('tenant_id', tenantId)
          .eq('client_id', clientId)
          .gte('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false })
          .limit(10);

        if (sessionsError || !sessions || sessions.length === 0) {
          return json({ valid: false, error: 'Session not found' }, 401);
        }

        let matchedSessionId: string | null = null;
        for (const session of sessions) {
          if (await bcrypt.compare(candidateToken, session.token_hash)) {
            matchedSessionId = session.id;
            break;
          }
        }

        if (!matchedSessionId) {
          return json({ valid: false, error: 'Session token mismatch' }, 401);
        }

        if (action === 'logout') {
          await supabase.from('portal_sessions').delete().eq('id', matchedSessionId);
          return json({ valid: false, loggedOut: true }, 200);
        }

        await supabase
          .from('portal_sessions')
          .update({ last_seen_at: new Date().toISOString() })
          .eq('id', matchedSessionId);

        return json({ valid: true }, 200);
      } catch (jwtError) {
        console.error('Portal token validation error:', jwtError);
        return json({ valid: false, error: 'Invalid session token' }, 401);
      }
    }

    if (!phone) {
      return json({ error: 'Missing required phone field' }, 400);
    }

    const normalizedPhone = normalizePortalPhoneDigits(phone);
    if (!normalizedPhone.valid) {
      return json({ error: 'Número de telefone inválido. Informe DDD + número.', code: 'INVALID_PHONE' }, 400);
    }

    const cleanPhone = normalizedPhone.localDigits;

    if (action === 'request_otp') {
      const { eligible, shopName } = await isTenantPortalEligible(supabase, tenantId);
      if (!eligible) {
        return json({ error: 'Área do Cliente não habilitada para esta barbearia.' }, 403);
      }

      const waitTimeMinutes = 1;
      const { data: recentRequests } = await supabase
        .from('otp_requests')
        .select('id, created_at, attempts')
        .eq('tenant_id', tenantId)
        .eq('phone', cleanPhone)
        .eq('status', 'pending')
        .gte('created_at', new Date(Date.now() - waitTimeMinutes * 60000).toISOString())
        .order('created_at', { ascending: false });

      if (recentRequests && recentRequests.length > 0) {
        const latestRequest = recentRequests[0];
        if ((latestRequest.attempts || 0) >= 3) {
          return json({ error: 'Muitas tentativas. Aguarde alguns instantes antes de pedir outro código.' }, 429);
        }
        return json({ error: 'Aguarde 60 segundos antes de solicitar um novo código.' }, 429);
      }

      const { data: clientRows, error: clientLookupError } = await supabase.rpc(
        'portal_lookup_client_for_auth',
        { p_tenant_id: tenantId, p_phone: cleanPhone },
      );

      const client = Array.isArray(clientRows) ? clientRows[0] : clientRows;
      if (clientLookupError || !client) {
        return json({
          error: 'Cliente não encontrado. Faça seu primeiro agendamento para liberar sua Área do Cliente.',
          code: 'CLIENT_NOT_FOUND',
          cleanPhone,
        }, 404);
      }

      const otpBytes = new Uint32Array(1);
      crypto.getRandomValues(otpBytes);
      const otp = String(100000 + (otpBytes[0] % 900000));

      const dispatch = await dispatchOtpViaEvolution(
        supabase,
        tenantId,
        shopName,
        normalizedPhone.e164Digits,
        otp,
      );

      if (!dispatch.sent) {
        return json({
          error: dispatch.reason || 'Canal WhatsApp indisponível para envio do código.',
          code: 'WHATSAPP_DELIVERY_UNAVAILABLE',
        }, 503);
      }

      const salt = await bcrypt.genSalt(8);
      const code_hash = await bcrypt.hash(otp, salt);
      const expiresAt = new Date(Date.now() + 5 * 60000).toISOString();

      const { error: insertError } = await supabase.from('otp_requests').insert({
        tenant_id: tenantId,
        phone: cleanPhone,
        code_hash,
        expires_at: expiresAt,
        status: 'pending',
        last_sent_at: new Date().toISOString(),
      });

      if (insertError) {
        return json({ error: 'Failed to create OTP request' }, 500);
      }

      return json({
        message: 'OTP sent successfully',
        delivery_channel: dispatch.channel,
      }, 200);
    }

    if (action === 'verify_otp') {
      if (!code) {
        return json({ error: 'Código de verificação é obrigatório.' }, 400);
      }

      const { data: requests, error: reqError } = await supabase
        .from('otp_requests')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('phone', cleanPhone)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
        .limit(1);

      if (reqError || !requests || requests.length === 0) {
        return json({ error: 'Nenhum código pendente encontrado ou o código expirou.' }, 400);
      }

      const otpRequest = requests[0];
      if (new Date(otpRequest.expires_at) < new Date()) {
        await supabase.from('otp_requests').update({ status: 'expired' }).eq('id', otpRequest.id);
        return json({ error: 'O código expirou. Solicite um novo código.' }, 400);
      }

      const isMatch = await bcrypt.compare(String(code).trim(), otpRequest.code_hash);
      if (!isMatch) {
        const newAttempts = (otpRequest.attempts || 0) + 1;
        await supabase.from('otp_requests').update({ attempts: newAttempts }).eq('id', otpRequest.id);

        if (newAttempts >= 3) {
          await supabase.from('otp_requests').update({ status: 'expired' }).eq('id', otpRequest.id);
          return json({ error: 'Muitas tentativas incorretas. Solicite um novo código.' }, 400);
        }

        return json({ error: 'Código inválido.' }, 400);
      }

      await supabase.from('otp_requests').update({ status: 'verified' }).eq('id', otpRequest.id);

      const { data: clientRows } = await supabase.rpc('portal_lookup_client_for_auth', {
        p_tenant_id: tenantId,
        p_phone: cleanPhone,
      });
      const client = Array.isArray(clientRows) ? clientRows[0] : clientRows;

      if (!client) {
        return json({ error: 'Cliente não encontrado.' }, 404);
      }

      const jwtPayload = {
        iss: 'sou-manager-portal',
        sub: client.id,
        tenant_id: tenantId,
        role: 'portal_client',
        exp: getNumericDate(30 * 24 * 60 * 60),
      };
      const jwt = await create({ alg: 'HS512', typ: 'JWT' }, jwtPayload, cryptoKey);

      const tokenSalt = await bcrypt.genSalt(6);
      const token_hash = await bcrypt.hash(jwt, tokenSalt);

      await supabase.from('portal_sessions').insert({
        tenant_id: tenantId,
        client_id: client.id,
        token_hash,
        expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        last_seen_at: new Date().toISOString(),
      });

      return json({
        message: 'Successfully verified',
        token: jwt,
        client: {
          id: client.id,
          name: client.name,
          phone: cleanPhone,
        },
      }, 200);
    }

    return json({ error: 'Invalid action' }, 400);
  } catch (error) {
    console.error('Error:', error);
    return json({
      error: 'Internal Server Error',
      details: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
