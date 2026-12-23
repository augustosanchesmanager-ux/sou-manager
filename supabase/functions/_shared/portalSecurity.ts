/**
 * [SMG][EDGE][PORTAL] Shared security & contract helpers for Client Portal.
 *
 * Pure TypeScript (zero Deno dependencies) so Vitest security tests and
 * Supabase Edge Functions (`portal-auth` and `client-portal-api`) share
 * the exact same validation and error-mapping rules.
 */

export type ClientPortalAction =
  | 'overview'
  | 'update_preferences'
  | 'cancel_booking'
  | 'reschedule_booking'
  | 'submit_review';

const ALLOWED_PORTAL_ACTIONS = new Set<string>([
  'overview',
  'update_preferences',
  'cancel_booking',
  'reschedule_booking',
  'submit_review',
]);

export function isClientPortalAction(value: unknown): value is ClientPortalAction {
  return typeof value === 'string' && ALLOWED_PORTAL_ACTIONS.has(value);
}

/**
 * Normalizes a Brazilian phone input into local digits (10-11 digits) and
 * E.164 digits (`55` + DDD + number) for WhatsApp Evolution dispatch.
 */
export function normalizePortalPhoneDigits(raw: string): {
  valid: boolean;
  localDigits: string;
  e164Digits: string;
} {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return { valid: false, localDigits: '', e164Digits: '' };
  }

  let local = digits;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    local = digits.slice(2);
  }

  if (local.length < 10 || local.length > 11) {
    return { valid: false, localDigits: local, e164Digits: '' };
  }

  return {
    valid: true,
    localDigits: local,
    e164Digits: `55${local}`,
  };
}

export interface PortalJwtValidationResult {
  valid: boolean;
  tenantId?: string;
  clientId?: string;
  error?: string;
}

/**
 * Validates verified JWT claims for a `portal_client` session.
 * Rejects missing claims, non-portal roles, cross-tenant tokens,
 * mismatched client IDs, and expired tokens.
 */
export function validatePortalJwtClaims(
  payload: Record<string, unknown>,
  expectedTenantId: string,
  expectedClientId?: string,
  nowMs: number = Date.now(),
): PortalJwtValidationResult {
  const tokenTenantId = String(payload.tenant_id || '').trim();
  const tokenClientId = String(payload.sub || '').trim();
  const tokenRole = String(payload.role || '').trim();
  const tokenExp = Number(payload.exp || 0);

  if (!tokenTenantId || !tokenClientId || tokenRole !== 'portal_client') {
    return { valid: false, error: 'Invalid token claims' };
  }

  if (!expectedTenantId || tokenTenantId !== expectedTenantId) {
    return { valid: false, error: 'Token tenant mismatch' };
  }

  if (expectedClientId && tokenClientId !== expectedClientId) {
    return { valid: false, error: 'Token client mismatch' };
  }

  if (!Number.isFinite(tokenExp) || tokenExp * 1000 < nowMs) {
    return { valid: false, error: 'Token expired' };
  }

  return {
    valid: true,
    tenantId: tokenTenantId,
    clientId: tokenClientId,
  };
}

/**
 * Formats the 6-digit OTP message sent over WhatsApp to the client.
 */
export function buildPortalOtpWhatsAppText(shopName: string, otpCode: string): string {
  const safeShop = String(shopName || 'Barbearia').trim() || 'Barbearia';
  const safeCode = String(otpCode || '').trim();
  return [
    `🔐 *${safeShop}* — Código de acesso`,
    '',
    `Seu código de verificação é: *${safeCode}*`,
    '',
    'Ele expira em 5 minutos. Não compartilhe com ninguém.',
  ].join('\n');
}

export interface PortalHttpError {
  status: number;
  code: string;
  message: string;
}

/**
 * Maps PostgreSQL domain exceptions from `portal_*` RPCs into HTTP responses.
 */
export function mapPortalRpcErrorToHttp(err: {
  message?: string;
  details?: string;
  code?: string;
}): PortalHttpError {
  const raw = String(err?.message || '');

  if (raw.includes('cancellation_window_closed')) {
    return {
      status: 409,
      code: 'CANCELLATION_WINDOW_CLOSED',
      message: 'O prazo de antecedência para cancelamento online já encerrou. Fale com a barbearia pelo WhatsApp.',
    };
  }

  if (raw.includes('reschedule_window_closed')) {
    return {
      status: 409,
      code: 'RESCHEDULE_WINDOW_CLOSED',
      message: 'O prazo de antecedência para reagendamento online já encerrou. Fale com a barbearia pelo WhatsApp.',
    };
  }

  if (raw.includes('slot_occupied') || err?.code === '23P01') {
    return {
      status: 409,
      code: 'SLOT_OCCUPIED',
      message: 'Este horário acabou de ser preenchido ou está indisponível. Escolha outro horário.',
    };
  }

  if (raw.includes('booking_too_soon')) {
    return {
      status: 400,
      code: 'BOOKING_TOO_SOON',
      message: 'Horário escolhido está abaixo da antecedência mínima exigida pela barbearia.',
    };
  }

  if (raw.includes('booking_too_far')) {
    return {
      status: 400,
      code: 'BOOKING_TOO_FAR',
      message: 'A data escolhida ultrapassa o limite máximo de agenda disponível.',
    };
  }

  if (raw.includes('appointment_already_finalized') || raw.includes('appointment_not_reviewable')) {
    return {
      status: 409,
      code: 'APPOINTMENT_FINALIZED',
      message: 'Este atendimento não pode mais ser alterado.',
    };
  }

  if (raw.includes('appointment_not_completed')) {
    return {
      status: 409,
      code: 'APPOINTMENT_NOT_COMPLETED',
      message: 'A avaliação só fica disponível após a conclusão do atendimento.',
    };
  }

  if (raw.includes('appointment_not_found')) {
    return {
      status: 404,
      code: 'APPOINTMENT_NOT_FOUND',
      message: 'Agendamento não encontrado para este cliente.',
    };
  }

  if (raw.includes('client_not_found')) {
    return {
      status: 404,
      code: 'CLIENT_NOT_FOUND',
      message: 'Cadastro de cliente não encontrado.',
    };
  }

  if (raw.includes('invalid_rating')) {
    return {
      status: 400,
      code: 'INVALID_RATING',
      message: 'Selecione uma nota entre 1 e 5 estrelas.',
    };
  }

  return {
    status: 500,
    code: 'PORTAL_INTERNAL_ERROR',
    message: 'Não foi possível concluir a operação agora. Tente novamente em instantes.',
  };
}
