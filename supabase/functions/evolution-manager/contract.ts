/**
 * [SMG][EDGE][EVOLUTION] evolution-manager contract (ADR-062 — Fase A)
 *
 * Pure helpers for Evolution API v2 (WHATSAPP-BAILEYS) instance management.
 * Zero Deno dependencies so it can be unit-tested directly in Vitest.
 */

export type WhatsAppInstanceStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type EvolutionManagerAction = 'status' | 'connect' | 'refresh_qr' | 'disconnect';

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
]);

const PRIVATE_OR_LOCAL_SUFFIX = /\.(localhost|local|localdomain|internal|home\.arpa)$/i;
const PRIVATE_IPV4_PREFIX =
  /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|100\.(6[4-9]|[7-9][0-9]|1[0-1][0-9]|12[0-7])\.)/;
const PRIVATE_IPV6_PREFIX = /^(::1?|0:0:0:0:0:0:0:[01]|fc|fd|fe[89ab]|::ffff:)/i;

/**
 * Gera nome determinístico e isolado de instância por tenant (`smg_<12_hex>`).
 */
export function buildTenantInstanceName(tenantId: string): string {
  const cleaned = tenantId.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (cleaned.length < 8) {
    throw new Error('tenantId inválido para geração de instanceName.');
  }
  return `smg_${cleaned.slice(0, 12)}`;
}

/**
 * Valida a URL base da Evolution API (anti-SSRF: exige https:// e bloqueia hosts privados/loopback).
 */
export function validateEvolutionBaseUrl(rawUrl: string): {
  valid: boolean;
  normalized?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { valid: false, error: 'EVOLUTION_API_BASE_URL não configurada.' };
  }
  if (!/^https:\/\//i.test(trimmed)) {
    return { valid: false, error: 'EVOLUTION_API_BASE_URL deve usar exclusivamente https://.' };
  }
  if (/^https:\/\/[^/?#]*@/i.test(trimmed)) {
    return { valid: false, error: 'EVOLUTION_API_BASE_URL não pode conter credenciais embutidas.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'EVOLUTION_API_BASE_URL inválida.' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTS.has(host) ||
    PRIVATE_OR_LOCAL_SUFFIX.test(host) ||
    PRIVATE_IPV4_PREFIX.test(host) ||
    PRIVATE_IPV6_PREFIX.test(host)
  ) {
    return {
      valid: false,
      error: `EVOLUTION_API_BASE_URL bloqueada pela política anti-SSRF (${host || 'host inválido'}).`,
    };
  }

  return { valid: true, normalized: trimmed };
}

/**
 * Normaliza o estado retornado pela Evolution API (`open`, `connecting`, `close`) para o enum do SMG.
 */
export function normalizeEvolutionConnectionState(rawState: unknown): WhatsAppInstanceStatus {
  const normalized = String(rawState || '')
    .trim()
    .toLowerCase();
  if (normalized === 'open' || normalized === 'connected') return 'connected';
  if (normalized === 'connecting' || normalized === 'qrcode' || normalized === 'created') {
    return 'connecting';
  }
  if (normalized === 'close' || normalized === 'closed' || normalized === 'disconnected') {
    return 'disconnected';
  }
  return 'error';
}

/**
 * Extrai QR Code base64 e pairingCode de respostas da Evolution API v2
 * (`POST /instance/create` ou `GET /instance/connect/{instanceName}`).
 */
export function parseEvolutionQrPayload(payload: unknown): {
  qrCodeBase64: string | null;
  pairingCode: string | null;
} {
  if (!payload || typeof payload !== 'object') {
    return { qrCodeBase64: null, pairingCode: null };
  }
  const obj = payload as Record<string, unknown>;
  const nestedQr = (obj.qrcode && typeof obj.qrcode === 'object'
    ? (obj.qrcode as Record<string, unknown>)
    : null);

  const rawBase64 =
    (typeof obj.base64 === 'string' && obj.base64) ||
    (typeof nestedQr?.base64 === 'string' && nestedQr.base64) ||
    null;

  const rawPairing =
    (typeof obj.pairingCode === 'string' && obj.pairingCode) ||
    (typeof nestedQr?.pairingCode === 'string' && nestedQr.pairingCode) ||
    null;

  return {
    qrCodeBase64: rawBase64 ? rawBase64.trim() : null,
    pairingCode: rawPairing ? rawPairing.trim() : null,
  };
}

/**
 * Monta o payload oficial de criação de instância WHATSAPP-BAILEYS na Evolution API v2.
 */
export function buildCreateInstancePayload(params: {
  instanceName: string;
  webhookUrl?: string | null;
  webhookSecret?: string | null;
}): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    instanceName: params.instanceName,
    integration: 'WHATSAPP-BAILEYS',
    qrcode: true,
  };

  if (params.webhookUrl?.trim()) {
    const webhookConfig: Record<string, unknown> = {
      enabled: true,
      url: params.webhookUrl.trim(),
      webhookByEvents: false,
      webhookBase64: false,
      events: [
        'QRCODE_UPDATED',
        'CONNECTION_UPDATE',
        'MESSAGES_UPSERT',
        'MESSAGES_UPDATE',
        'SEND_MESSAGE',
      ],
    };

    if (params.webhookSecret?.trim()) {
      webhookConfig.headers = {
        'x-evolution-webhook-secret': params.webhookSecret.trim(),
      };
    }

    payload.webhook = webhookConfig;
  }

  return payload;
}

export function isValidEvolutionManagerAction(value: unknown): value is EvolutionManagerAction {
  return value === 'status' || value === 'connect' || value === 'refresh_qr' || value === 'disconnect';
}
