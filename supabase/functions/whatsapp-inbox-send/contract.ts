/**
 * [SMG][EDGE][WHATSAPP-INBOX] whatsapp-inbox-send contract (ADR-063 Subfase 1)
 *
 * Pure helpers for manual outbound message sending from the SMG Barber Inbox.
 * Zero Deno-only dependencies so it can be unit-tested directly in Vitest.
 */

export const INBOX_SEND_ALLOWED_ROLES = new Set([
  'owner',
  'admin',
  'manager',
  'gerente',
  'receptionist',
  'recepcionista',
  'super_admin',
  'superadmin',
]);

export const MAX_WHATSAPP_MESSAGE_LENGTH = 4096;

export function isInboxSendRoleAllowed(
  role: string | null | undefined,
  isSuperAdmin: boolean,
): boolean {
  if (isSuperAdmin) return true;
  const normalized = String(role || '').trim().toLowerCase();
  return INBOX_SEND_ALLOWED_ROLES.has(normalized);
}

export interface ValidatedInboxSendRequest {
  valid: true;
  conversationId: string;
  text: string;
}

export interface InvalidInboxSendRequest {
  valid: false;
  code: string;
  error: string;
}

export function validateInboxSendRequest(
  payload: unknown,
): ValidatedInboxSendRequest | InvalidInboxSendRequest {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, code: 'INVALID_PAYLOAD', error: 'Payload inválido.' };
  }

  const obj = payload as Record<string, unknown>;
  const conversationId = typeof obj.conversationId === 'string' ? obj.conversationId.trim() : '';
  const text = typeof obj.text === 'string' ? obj.text.trim() : '';

  if (!conversationId) {
    return {
      valid: false,
      code: 'MISSING_CONVERSATION_ID',
      error: 'conversationId é obrigatório.',
    };
  }

  if (!text) {
    return {
      valid: false,
      code: 'EMPTY_MESSAGE',
      error: 'A mensagem não pode estar vazia.',
    };
  }

  if (text.length > MAX_WHATSAPP_MESSAGE_LENGTH) {
    return {
      valid: false,
      code: 'MESSAGE_TOO_LONG',
      error: `A mensagem excede o limite de ${MAX_WHATSAPP_MESSAGE_LENGTH} caracteres.`,
    };
  }

  return { valid: true, conversationId, text };
}

/**
 * Normalizes a phone/JID into digits-only Evolution API `number` field.
 */
export function normalizeEvolutionRecipientNumber(rawNumber: string): string {
  const localPart = String(rawNumber || '').split('@')[0] || '';
  const withoutDevice = localPart.split(':')[0] || '';
  return withoutDevice.replace(/\D/g, '');
}

/**
 * Builds Evolution API v2 `POST /message/sendText/{instanceName}` payload.
 */
export function buildEvolutionSendTextPayload(params: {
  recipient: string;
  text: string;
}): {
  number: string;
  text: string;
  options: { delay: number; presence: 'composing' };
} {
  const number = normalizeEvolutionRecipientNumber(params.recipient);
  if (!number) {
    throw new Error('Número de destino inválido para envio via WhatsApp.');
  }

  return {
    number,
    text: params.text,
    options: {
      delay: 800,
      presence: 'composing',
    },
  };
}

/**
 * Extracts `external_message_id` returned by Evolution API v2 `sendText`.
 */
export function extractEvolutionSentMessageId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const key = obj.key && typeof obj.key === 'object' ? (obj.key as Record<string, unknown>) : null;
  const data =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : null;
  const dataKey =
    data?.key && typeof data.key === 'object' ? (data.key as Record<string, unknown>) : null;

  const candidate = key?.id ?? dataKey?.id ?? obj.id ?? data?.id;
  return typeof candidate === 'string' && candidate.trim() ? candidate.trim() : null;
}
