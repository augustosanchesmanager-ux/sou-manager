import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.38.4';
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';
import { verify } from 'https://deno.land/x/djwt@v2.9.1/mod.ts';
import {
  isClientPortalAction,
  mapPortalRpcErrorToHttp,
  validatePortalJwtClaims,
} from '../_shared/portalSecurity.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-portal-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const jwtSecret = Deno.env.get('PORTAL_JWT_SECRET');
if (!jwtSecret) {
  throw new Error('Missing PORTAL_JWT_SECRET for client-portal-api function.');
}

const keyBuf = new TextEncoder().encode(jwtSecret.padEnd(32, '0').substring(0, 32));
const cryptoKey = await crypto.subtle.importKey(
  'raw',
  keyBuf,
  { name: 'HMAC', hash: 'SHA-512' },
  false,
  ['verify'],
);

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

interface PortalApiRequest {
  action?: string;
  tenantId?: string;
  tenantSlug?: string;
  portalToken?: string;
  bookingPreferences?: string;
  appointmentId?: string;
  newStartTime?: string;
  newStaffId?: string | null;
  notes?: string | null;
  rating?: number;
  comment?: string | null;
  redirectedToGoogle?: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Use POST.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceRoleKey) {
      return json({ ok: false, code: 'MISCONFIGURED_BACKEND', error: 'Configuração Supabase ausente.' }, 500);
    }

    const body = (await req.json().catch(() => ({}))) as PortalApiRequest;
    const action = body.action;
    if (!isClientPortalAction(action)) {
      return json({ ok: false, code: 'INVALID_ACTION', error: 'Ação inválida.' }, 400);
    }

    const portalToken = (req.headers.get('x-portal-token') || body.portalToken || '').trim();
    if (!portalToken) {
      return json({ ok: false, code: 'UNAUTHORIZED', error: 'Sessão do cliente ausente.' }, 401);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let tenantId = String(body.tenantId || '').trim();
    if (!tenantId && body.tenantSlug) {
      const { data: resolvedId } = await supabase.rpc('resolve_public_booking_tenant_id', {
        p_tenant_identifier: body.tenantSlug.trim(),
      });
      if (resolvedId) {
        tenantId = String(resolvedId);
      }
    }

    if (!tenantId) {
      return json({ ok: false, code: 'TENANT_REQUIRED', error: 'Barbearia não identificada.' }, 400);
    }

    let verifiedPayload: Record<string, unknown>;
    try {
      verifiedPayload = (await verify(portalToken, cryptoKey)) as Record<string, unknown>;
    } catch {
      return json({ ok: false, code: 'INVALID_TOKEN', error: 'Sessão inválida ou expirada.' }, 401);
    }

    const claims = validatePortalJwtClaims(verifiedPayload, tenantId);
    if (!claims.valid || !claims.clientId) {
      return json({ ok: false, code: 'INVALID_CLAIMS', error: claims.error || 'Sessão inválida.' }, 401);
    }

    const clientId = claims.clientId;

    const { data: sessions, error: sessionsError } = await supabase
      .from('portal_sessions')
      .select('id, token_hash')
      .eq('tenant_id', tenantId)
      .eq('client_id', clientId)
      .gte('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(10);

    if (sessionsError || !sessions || sessions.length === 0) {
      return json({ ok: false, code: 'SESSION_EXPIRED', error: 'Sessão encerrada. Faça login novamente.' }, 401);
    }

    let matchedSessionId: string | null = null;
    for (const session of sessions) {
      if (await bcrypt.compare(portalToken, session.token_hash)) {
        matchedSessionId = session.id;
        break;
      }
    }

    if (!matchedSessionId) {
      return json({ ok: false, code: 'SESSION_MISMATCH', error: 'Sessão revogada. Faça login novamente.' }, 401);
    }

    await supabase
      .from('portal_sessions')
      .update({ last_seen_at: new Date().toISOString() })
      .eq('id', matchedSessionId);

    if (action === 'overview') {
      const { data, error } = await supabase.rpc('portal_get_client_overview', {
        p_tenant_id: tenantId,
        p_client_id: clientId,
      });
      if (error) {
        const mapped = mapPortalRpcErrorToHttp(error);
        return json({ ok: false, code: mapped.code, error: mapped.message }, mapped.status);
      }
      return json({ ok: true, data }, 200);
    }

    if (action === 'update_preferences') {
      const { data, error } = await supabase.rpc('portal_update_client_preferences', {
        p_tenant_id: tenantId,
        p_client_id: clientId,
        p_booking_preferences: body.bookingPreferences ?? '',
      });
      if (error) {
        const mapped = mapPortalRpcErrorToHttp(error);
        return json({ ok: false, code: mapped.code, error: mapped.message }, mapped.status);
      }
      return json({ ok: true, data }, 200);
    }

    if (action === 'cancel_booking') {
      if (!body.appointmentId) {
        return json({ ok: false, code: 'APPOINTMENT_REQUIRED', error: 'Agendamento obrigatório.' }, 400);
      }
      const { data, error } = await supabase.rpc('portal_cancel_booking', {
        p_tenant_id: tenantId,
        p_client_id: clientId,
        p_appointment_id: body.appointmentId,
      });
      if (error) {
        const mapped = mapPortalRpcErrorToHttp(error);
        return json({ ok: false, code: mapped.code, error: mapped.message }, mapped.status);
      }
      return json({ ok: true, data }, 200);
    }

    if (action === 'reschedule_booking') {
      if (!body.appointmentId || !body.newStartTime) {
        return json({ ok: false, code: 'RESCHEDULE_FIELDS_REQUIRED', error: 'Informe agendamento e novo horário.' }, 400);
      }
      const { data, error } = await supabase.rpc('portal_reschedule_booking', {
        p_tenant_id: tenantId,
        p_client_id: clientId,
        p_appointment_id: body.appointmentId,
        p_new_start_time: body.newStartTime,
        p_new_staff_id: body.newStaffId ?? null,
        p_notes: body.notes ?? null,
      });
      if (error) {
        const mapped = mapPortalRpcErrorToHttp(error);
        return json({ ok: false, code: mapped.code, error: mapped.message }, mapped.status);
      }
      return json({ ok: true, data }, 200);
    }

    if (action === 'submit_review') {
      if (!body.appointmentId || typeof body.rating !== 'number') {
        return json({ ok: false, code: 'REVIEW_FIELDS_REQUIRED', error: 'Informe atendimento e nota.' }, 400);
      }
      const { data, error } = await supabase.rpc('portal_submit_appointment_review', {
        p_tenant_id: tenantId,
        p_client_id: clientId,
        p_appointment_id: body.appointmentId,
        p_rating: body.rating,
        p_comment: body.comment ?? null,
        p_redirected_to_google: Boolean(body.redirectedToGoogle),
      });
      if (error) {
        const mapped = mapPortalRpcErrorToHttp(error);
        return json({ ok: false, code: mapped.code, error: mapped.message }, mapped.status);
      }
      return json({ ok: true, data }, 200);
    }

    return json({ ok: false, code: 'INVALID_ACTION', error: 'Ação inválida.' }, 400);
  } catch (error) {
    console.error('[client-portal-api] Fatal error:', error);
    return json({
      ok: false,
      code: 'PORTAL_INTERNAL_ERROR',
      error: error instanceof Error ? error.message : 'Internal server error',
    }, 500);
  }
});
