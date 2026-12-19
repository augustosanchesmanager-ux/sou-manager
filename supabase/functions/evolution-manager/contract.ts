/**
 * [SMG][EDGE][EVOLUTION] evolution-manager contract (ADR-062 + ADR-063 Webhook Sync)
 *
 * Pure helpers for Evolution API v2 (WHATSAPP-BAILEYS) instance management,
 * fail-closed webhook secret validation, and webhook synchronization (`POST /webhook/set/{instanceName}`).
 * Zero Deno dependencies so it can be unit-tested directly in Vitest.
 */

export type WhatsAppInstanceStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export type EvolutionManagerAction =
  | 'status'
  | 'connect'
  | 'refresh_qr'
  | 'disconnect'
  | 'sync_webhook';

export const EVOLUTION_WEBHOOK_EVENTS = [
  'QRCODE_UPDATED',
  'CONNECTION_UPDATE',
  'MESSAGES_UPSERT',
  'MESSAGES_UPDATE',
  'SEND_MESSAGE',
] as const;

export type EvolutionWebhookEventName = (typeof EVOLUTION_WEBHOOK_EVENTS)[number];

export interface EvolutionWebhookSetPayload {
  webhook: {
    enabled: true;
    url: string;
    webhookByEvents: false;
    webhookBase64: false;
    headers: {
      'x-evolution-webhook-secret': string;
    };
    events: EvolutionWebhookEventName[];
  };
}

export interface WebhookSecretValidationResult {
  valid: boolean;
  secret?: string;
  status?: number;
  code?: string;
  error?: string;
}

export interface SyncWebhookResult {
  ok: true;
  instanceName: string;
  webhookUrl: string;
  events: EvolutionWebhookEventName[];
}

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
 * Indica se a ação exige `EVOLUTION_WEBHOOK_SECRET` (fail-closed) para criar ou sincronizar webhook.
 */
export function requiresWebhookSecretForAction(action: EvolutionManagerAction): boolean {
  return action === 'connect' || action === 'refresh_qr' || action === 'sync_webhook';
}

/**
 * Guard fail-closed para `EVOLUTION_WEBHOOK_SECRET` em ações que configuram webhook.
 */
export function validateWebhookSecretForAction(
  action: EvolutionManagerAction,
  rawSecret: string | null | undefined,
): WebhookSecretValidationResult {
  const secret = String(rawSecret || '').trim();
  if (requiresWebhookSecretForAction(action) && !secret) {
    return {
      valid: false,
      status: 503,
      code: 'EVOLUTION_WEBHOOK_SECRET_MISSING',
      error:
        'EVOLUTION_WEBHOOK_SECRET não configurado nos secrets do ambiente. Configure o segredo antes de criar ou sincronizar o webhook da instância.',
    };
  }
  return { valid: true, secret };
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
  const nestedQr =
    obj.qrcode && typeof obj.qrcode === 'object'
      ? (obj.qrcode as Record<string, unknown>)
      : null;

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
      events: [...EVOLUTION_WEBHOOK_EVENTS],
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

/**
 * Monta o payload padrão da Evolution API v2 para `POST /webhook/set/{instanceName}`.
 */
export function buildEvolutionWebhookSetPayload(params: {
  webhookUrl: string;
  webhookSecret: string;
}): EvolutionWebhookSetPayload {
  const url = String(params.webhookUrl || '').trim();
  const secret = String(params.webhookSecret || '').trim();

  if (!url) {
    throw new Error('webhookUrl é obrigatório para configurar o webhook na Evolution API.');
  }
  if (!secret) {
    throw new Error('EVOLUTION_WEBHOOK_SECRET é obrigatório para configurar o webhook na Evolution API.');
  }

  return {
    webhook: {
      enabled: true,
      url,
      webhookByEvents: false,
      webhookBase64: false,
      headers: {
        'x-evolution-webhook-secret': secret,
      },
      events: [...EVOLUTION_WEBHOOK_EVENTS],
    },
  };
}

/**
 * Detecta respostas da Evolution API v2 indicando que a instância já existe em `POST /instance/create`.
 */
export function isInstanceAlreadyExistsResponse(status: number, body: unknown): boolean {
  if (status === 403 || status === 409) return true;
  if (status < 400 || !body || typeof body !== 'object') return false;

  const serialized = JSON.stringify(body).toLowerCase();
  return (
    serialized.includes('already in use') ||
    serialized.includes('already exists') ||
    serialized.includes('já existe')
  );
}

/**
 * Invoca `POST {baseUrl}/webhook/set/{instanceName}` na Evolution API v2.
 */
export async function syncEvolutionInstanceWebhook(params: {
  baseUrl: string;
  instanceName: string;
  evoHeaders: Record<string, string>;
  webhookUrl: string;
  webhookSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<SyncWebhookResult> {
  const fetchFn = params.fetchImpl ?? fetch;
  const payload = buildEvolutionWebhookSetPayload({
    webhookUrl: params.webhookUrl,
    webhookSecret: params.webhookSecret,
  });

  const res = await fetchFn(
    `${params.baseUrl}/webhook/set/${encodeURIComponent(params.instanceName)}`,
    {
      method: 'POST',
      headers: params.evoHeaders,
      body: JSON.stringify(payload),
    },
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const upstreamMsg =
      data && typeof data === 'object' && typeof (data as Record<string, unknown>).message === 'string'
        ? String((data as Record<string, unknown>).message)
        : `Evolution API retornou HTTP ${res.status} ao sincronizar webhook.`;
    throw new Error(upstreamMsg);
  }

  return {
    ok: true,
    instanceName: params.instanceName,
    webhookUrl: payload.webhook.url,
    events: [...EVOLUTION_WEBHOOK_EVENTS],
  };
}

/**
 * Executa o fluxo de `connect` / `refresh_qr`:
 * 1. Tenta `POST /instance/create` com webhook embutido.
 * 2. Se a instância já existir (`403`/`409` ou equivalente), sincroniza obrigatoriamente
 *    o webhook via `POST /webhook/set/{instanceName}` antes de chamar `GET /instance/connect/{instanceName}`.
 */
export async function executeConnectOrRefreshFlow(params: {
  baseUrl: string;
  instanceName: string;
  evoHeaders: Record<string, string>;
  webhookUrl: string;
  webhookSecret: string;
  fetchImpl?: typeof fetch;
}): Promise<{
  qrCodeBase64: string | null;
  pairingCode: string | null;
  webhookSynced: boolean;
}> {
  const fetchFn = params.fetchImpl ?? fetch;

  const createRes = await fetchFn(`${params.baseUrl}/instance/create`, {
    method: 'POST',
    headers: params.evoHeaders,
    body: JSON.stringify(
      buildCreateInstancePayload({
        instanceName: params.instanceName,
        webhookUrl: params.webhookUrl,
        webhookSecret: params.webhookSecret,
      }),
    ),
  });

  const createData = await createRes.json().catch(() => ({}));
  let webhookSynced = false;

  if (isInstanceAlreadyExistsResponse(createRes.status, createData)) {
    await syncEvolutionInstanceWebhook({
      baseUrl: params.baseUrl,
      instanceName: params.instanceName,
      evoHeaders: params.evoHeaders,
      webhookUrl: params.webhookUrl,
      webhookSecret: params.webhookSecret,
      fetchImpl: fetchFn,
    });
    webhookSynced = true;
  } else if (!createRes.ok) {
    const upstreamMsg =
      createData &&
      typeof createData === 'object' &&
      typeof (createData as Record<string, unknown>).message === 'string'
        ? String((createData as Record<string, unknown>).message)
        : `Evolution API retornou HTTP ${createRes.status} ao criar instância.`;
    throw new Error(upstreamMsg);
  }

  let qr = parseEvolutionQrPayload(createData);

  if (!qr.qrCodeBase64) {
    const connectRes = await fetchFn(
      `${params.baseUrl}/instance/connect/${encodeURIComponent(params.instanceName)}`,
      {
        method: 'GET',
        headers: params.evoHeaders,
      },
    );
    const connectData = await connectRes.json().catch(() => ({}));
    if (!connectRes.ok) {
      const upstreamMsg =
        connectData &&
        typeof connectData === 'object' &&
        typeof (connectData as Record<string, unknown>).message === 'string'
          ? String((connectData as Record<string, unknown>).message)
          : `Evolution API retornou HTTP ${connectRes.status}.`;
      throw new Error(upstreamMsg);
    }
    qr = parseEvolutionQrPayload(connectData);
  }

  return {
    qrCodeBase64: qr.qrCodeBase64,
    pairingCode: qr.pairingCode,
    webhookSynced,
  };
}

export function isValidEvolutionManagerAction(value: unknown): value is EvolutionManagerAction {
  return (
    value === 'status' ||
    value === 'connect' ||
    value === 'refresh_qr' ||
    value === 'disconnect' ||
    value === 'sync_webhook'
  );
}
