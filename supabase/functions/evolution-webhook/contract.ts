/**
 * [SMG][EDGE][EVOLUTION] evolution-webhook contract (ADR-062 + ADR-063 Subfase 1)
 *
 * Pure helpers for inbound Evolution API v2 webhooks, message normalization,
 * SHA-256 body hashing, and in-flight outbound echo reconciliation (15s window).
 * Zero Deno-only dependencies so it can be unit-tested directly in Vitest.
 */

import {
  normalizeEvolutionConnectionState,
  parseEvolutionQrPayload,
  type WhatsAppInstanceStatus,
} from '../evolution-manager/contract.ts';

const textEncoder = new TextEncoder();

export const ECHO_RECONCILIATION_WINDOW_MS = 15_000;

export type WhatsAppMessageType =
  | 'text'
  | 'audio'
  | 'image'
  | 'video'
  | 'document'
  | 'sticker'
  | 'other';

export type WhatsAppDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed';

export type WhatsAppSenderType = 'customer' | 'ai_agent' | 'human_panel' | 'human_phone';

export function timingSafeEqual(left: string, right: string): boolean {
  const leftBytes = textEncoder.encode(left);
  const rightBytes = textEncoder.encode(right);
  if (leftBytes.length !== rightBytes.length) return false;

  let diff = 0;
  for (let i = 0; i < leftBytes.length; i++) {
    diff |= leftBytes[i] ^ rightBytes[i];
  }
  return diff === 0;
}

export interface ParsedEvolutionWebhookEvent {
  event: string;
  instanceName: string;
  nextStatus?: WhatsAppInstanceStatus;
  qrCodeBase64?: string | null;
  lastError?: string | null;
}

export interface ParsedEvolutionMessageUpsert {
  externalMessageId: string;
  remoteJid: string;
  contactPhone: string;
  contactName: string | null;
  fromMe: boolean;
  messageType: WhatsAppMessageType;
  body: string | null;
  mediaMetadata: Record<string, unknown> | null;
  timestampIso: string;
}

export interface ParsedEvolutionMessageStatusUpdate {
  externalMessageId: string;
  deliveryStatus: WhatsAppDeliveryStatus;
}

export interface PendingOutboundEchoCandidate {
  id: string;
  sender_type: WhatsAppSenderType;
  body_hash: string | null;
  created_at: string;
}

export type EchoReconciliationDecision =
  | {
      action: 'reconcile';
      messageId: string;
      senderType: WhatsAppSenderType;
      shouldPauseAi: boolean;
    }
  | {
      action: 'human_phone';
      shouldPauseAi: true;
    };

/**
 * Normalizes text before hashing so trivial whitespace or Unicode normalization
 * differences do not break in-flight echo matching.
 */
export function normalizeMessageBodyForHash(text: string): string {
  return text.normalize('NFC').replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
}

/**
 * Computes lowercase hex SHA-256 hash using Web Crypto API (Deno + Node 20+).
 */
export async function computeMessageBodyHash(
  text: string | null | undefined,
): Promise<string | null> {
  if (!text) return null;
  const normalized = normalizeMessageBodyForHash(text);
  if (!normalized) return null;

  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(normalized));
  const bytes = new Uint8Array(digest);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Filters out WhatsApp groups, status broadcasts, newsletters, and empty JIDs.
 */
export function isIgnoredRemoteJid(remoteJid: string | null | undefined): boolean {
  const jid = String(remoteJid || '').trim().toLowerCase();
  if (!jid) return true;
  if (jid === 'status@broadcast') return true;
  if (jid.endsWith('@g.us')) return true;
  if (jid.endsWith('@broadcast')) return true;
  if (jid.endsWith('@newsletter')) return true;
  return false;
}

/**
 * Extracts normalized phone digits from a Baileys remoteJid (e.g. `5511999999999:12@s.whatsapp.net`).
 */
export function extractContactPhoneFromJid(remoteJid: string): string {
  const localPart = String(remoteJid || '').split('@')[0] || '';
  const withoutDevice = localPart.split(':')[0] || '';
  return withoutDevice.replace(/\D/g, '');
}

/**
 * Builds a concise conversation list preview for text or media messages.
 */
export function buildMessagePreview(
  messageType: WhatsAppMessageType,
  body: string | null,
): string {
  const clean = (body || '').replace(/\s+/g, ' ').trim();
  if (clean) {
    return clean.length > 140 ? `${clean.slice(0, 137)}...` : clean;
  }

  switch (messageType) {
    case 'audio':
      return '[Áudio]';
    case 'image':
      return '[Imagem]';
    case 'video':
      return '[Vídeo]';
    case 'document':
      return '[Documento]';
    case 'sticker':
      return '[Figurinha]';
    default:
      return '[Mensagem]';
  }
}

function unwrapNestedMessage(
  rawMessage: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!rawMessage || typeof rawMessage !== 'object') return null;

  let current: Record<string, unknown> = rawMessage;
  for (let depth = 0; depth < 4; depth++) {
    const ephemeral = current.ephemeralMessage as { message?: Record<string, unknown> } | undefined;
    if (ephemeral?.message && typeof ephemeral.message === 'object') {
      current = ephemeral.message;
      continue;
    }
    const viewOnce = current.viewOnceMessage as { message?: Record<string, unknown> } | undefined;
    if (viewOnce?.message && typeof viewOnce.message === 'object') {
      current = viewOnce.message;
      continue;
    }
    const viewOnceV2 = current.viewOnceMessageV2 as { message?: Record<string, unknown> } | undefined;
    if (viewOnceV2?.message && typeof viewOnceV2.message === 'object') {
      current = viewOnceV2.message;
      continue;
    }
    break;
  }
  return current;
}

function parseTimestampIso(rawTimestamp: unknown): string {
  if (typeof rawTimestamp === 'number' && Number.isFinite(rawTimestamp) && rawTimestamp > 0) {
    const ms = rawTimestamp < 1_000_000_000_000 ? rawTimestamp * 1000 : rawTimestamp;
    return new Date(ms).toISOString();
  }
  if (typeof rawTimestamp === 'string' && rawTimestamp.trim()) {
    const numeric = Number(rawTimestamp);
    if (Number.isFinite(numeric) && numeric > 0) {
      const ms = numeric < 1_000_000_000_000 ? numeric * 1000 : numeric;
      return new Date(ms).toISOString();
    }
    const parsed = Date.parse(rawTimestamp);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString();
    }
  }
  return new Date().toISOString();
}

function extractMessageContent(
  messageObj: Record<string, unknown> | null,
): {
  messageType: WhatsAppMessageType;
  body: string | null;
  mediaMetadata: Record<string, unknown> | null;
} | null {
  if (!messageObj) return null;

  // Ignore protocol/encryption housekeeping messages with no user content
  if (
    ('protocolMessage' in messageObj ||
      'senderKeyDistributionMessage' in messageObj ||
      'reactionMessage' in messageObj) &&
    !('conversation' in messageObj) &&
    !('extendedTextMessage' in messageObj) &&
    !('audioMessage' in messageObj) &&
    !('imageMessage' in messageObj) &&
    !('videoMessage' in messageObj) &&
    !('documentMessage' in messageObj) &&
    !('stickerMessage' in messageObj)
  ) {
    return null;
  }

  if (typeof messageObj.conversation === 'string') {
    const text = messageObj.conversation.trim();
    return text ? { messageType: 'text', body: text, mediaMetadata: null } : null;
  }

  const extended = messageObj.extendedTextMessage as { text?: unknown } | undefined;
  if (extended && typeof extended.text === 'string') {
    const text = extended.text.trim();
    return text ? { messageType: 'text', body: text, mediaMetadata: null } : null;
  }

  const audio = messageObj.audioMessage as Record<string, unknown> | undefined;
  if (audio && typeof audio === 'object') {
    return {
      messageType: 'audio',
      body: null,
      mediaMetadata: {
        mimetype: typeof audio.mimetype === 'string' ? audio.mimetype : null,
        seconds: typeof audio.seconds === 'number' ? audio.seconds : null,
        ptt: Boolean(audio.ptt),
      },
    };
  }

  const image = messageObj.imageMessage as Record<string, unknown> | undefined;
  if (image && typeof image === 'object') {
    const caption = typeof image.caption === 'string' ? image.caption.trim() || null : null;
    return {
      messageType: 'image',
      body: caption,
      mediaMetadata: {
        mimetype: typeof image.mimetype === 'string' ? image.mimetype : null,
      },
    };
  }

  const video = messageObj.videoMessage as Record<string, unknown> | undefined;
  if (video && typeof video === 'object') {
    const caption = typeof video.caption === 'string' ? video.caption.trim() || null : null;
    return {
      messageType: 'video',
      body: caption,
      mediaMetadata: {
        mimetype: typeof video.mimetype === 'string' ? video.mimetype : null,
        seconds: typeof video.seconds === 'number' ? video.seconds : null,
      },
    };
  }

  const doc = messageObj.documentMessage as Record<string, unknown> | undefined;
  if (doc && typeof doc === 'object') {
    const caption =
      typeof doc.caption === 'string'
        ? doc.caption.trim() || null
        : typeof doc.fileName === 'string'
          ? doc.fileName.trim() || null
          : null;
    return {
      messageType: 'document',
      body: caption,
      mediaMetadata: {
        mimetype: typeof doc.mimetype === 'string' ? doc.mimetype : null,
        fileName: typeof doc.fileName === 'string' ? doc.fileName : null,
      },
    };
  }

  if (messageObj.stickerMessage && typeof messageObj.stickerMessage === 'object') {
    return {
      messageType: 'sticker',
      body: null,
      mediaMetadata: null,
    };
  }

  return null;
}

/**
 * Parses `MESSAGES_UPSERT` payloads from Evolution API v2 (single object or batch).
 * Filters out groups, broadcasts, newsletters, and protocol messages.
 */
export function parseMessagesUpsertPayload(payload: unknown): ParsedEvolutionMessageUpsert[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const data = root.data;

  const rawItems: unknown[] = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).messages)
      ? ((data as Record<string, unknown>).messages as unknown[])
      : data && typeof data === 'object'
        ? [data]
        : [];

  const parsed: ParsedEvolutionMessageUpsert[] = [];

  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const key =
      record.key && typeof record.key === 'object'
        ? (record.key as Record<string, unknown>)
        : null;

    const externalMessageId = String(key?.id || '').trim();
    const remoteJid = String(key?.remoteJid || '').trim();
    if (!externalMessageId || isIgnoredRemoteJid(remoteJid)) continue;

    const contactPhone = extractContactPhoneFromJid(remoteJid);
    if (!contactPhone) continue;

    const fromMe = Boolean(key?.fromMe);
    const unwrapped = unwrapNestedMessage(
      record.message && typeof record.message === 'object'
        ? (record.message as Record<string, unknown>)
        : null,
    );
    const content = extractMessageContent(unwrapped);
    if (!content) continue;

    const pushName =
      !fromMe && typeof record.pushName === 'string' && record.pushName.trim()
        ? record.pushName.trim()
        : null;

    parsed.push({
      externalMessageId,
      remoteJid,
      contactPhone,
      contactName: pushName,
      fromMe,
      messageType: content.messageType,
      body: content.body,
      mediaMetadata: content.mediaMetadata,
      timestampIso: parseTimestampIso(record.messageTimestamp),
    });
  }

  return parsed;
}

function normalizeMessageDeliveryStatus(rawStatus: unknown): WhatsAppDeliveryStatus | null {
  if (typeof rawStatus === 'number') {
    if (rawStatus === 0) return 'failed';
    if (rawStatus === 1) return 'pending';
    if (rawStatus === 2) return 'sent';
    if (rawStatus === 3) return 'delivered';
    if (rawStatus >= 4) return 'read';
    return null;
  }

  const normalized = String(rawStatus || '')
    .trim()
    .toUpperCase();
  if (!normalized) return null;
  if (normalized === 'ERROR' || normalized === 'FAILED') return 'failed';
  if (normalized === 'PENDING') return 'pending';
  if (normalized === 'SERVER_ACK' || normalized === 'SENT') return 'sent';
  if (normalized === 'DELIVERY_ACK' || normalized === 'DELIVERED') return 'delivered';
  if (normalized === 'READ' || normalized === 'PLAYED') return 'read';
  return null;
}

/**
 * Parses `MESSAGES_UPDATE` delivery status events from Evolution API v2.
 */
export function parseMessagesUpdatePayload(payload: unknown): ParsedEvolutionMessageStatusUpdate[] {
  if (!payload || typeof payload !== 'object') return [];
  const root = payload as Record<string, unknown>;
  const data = root.data;
  const rawItems: unknown[] = Array.isArray(data)
    ? data
    : data && typeof data === 'object'
      ? [data]
      : [];

  const updates: ParsedEvolutionMessageStatusUpdate[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const key =
      record.key && typeof record.key === 'object'
        ? (record.key as Record<string, unknown>)
        : null;
    const updateObj =
      record.update && typeof record.update === 'object'
        ? (record.update as Record<string, unknown>)
        : null;

    const externalMessageId = String(key?.id || record.keyId || record.id || '').trim();
    const deliveryStatus = normalizeMessageDeliveryStatus(
      record.status ?? updateObj?.status,
    );

    if (!externalMessageId || !deliveryStatus) continue;
    updates.push({ externalMessageId, deliveryStatus });
  }

  return updates;
}

/**
 * ADR-063 Echo Protection (Race Condition Mitigation):
 * Matches an incoming `fromMe=true` webhook against a pre-registered `pending`
 * outbound message by `body_hash` within the 15-second reconciliation window.
 */
export function reconcileInFlightOutboundEcho(params: {
  incomingBodyHash: string | null;
  candidates: PendingOutboundEchoCandidate[];
  nowMs?: number;
  windowMs?: number;
}): EchoReconciliationDecision {
  const {
    incomingBodyHash,
    candidates,
    nowMs = Date.now(),
    windowMs = ECHO_RECONCILIATION_WINDOW_MS,
  } = params;

  if (!incomingBodyHash || candidates.length === 0) {
    return { action: 'human_phone', shouldPauseAi: true };
  }

  const eligible = candidates
    .filter((candidate) => {
      if (!candidate.body_hash || candidate.body_hash !== incomingBodyHash) return false;
      const createdMs = Date.parse(candidate.created_at);
      if (Number.isNaN(createdMs)) return false;
      const ageMs = nowMs - createdMs;
      return ageMs >= -5_000 && ageMs <= windowMs;
    })
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  if (eligible.length === 0) {
    return { action: 'human_phone', shouldPauseAi: true };
  }

  const matched = eligible[0];
  return {
    action: 'reconcile',
    messageId: matched.id,
    senderType: matched.sender_type,
    shouldPauseAi: matched.sender_type === 'human_panel',
  };
}

/**
 * Normaliza payload inbound da Evolution API v2 (`QRCODE_UPDATED`, `CONNECTION_UPDATE`, etc.).
 */
export function parseEvolutionWebhookEvent(payload: unknown): ParsedEvolutionWebhookEvent | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as Record<string, unknown>;

  const rawEvent = String(body.event || '')
    .trim()
    .toUpperCase()
    .replace(/\./g, '_');

  const instanceName = String(
    body.instance ||
      (body.data && typeof body.data === 'object'
        ? (body.data as Record<string, unknown>).instance
        : '') ||
      '',
  ).trim();

  if (!rawEvent || !instanceName) return null;

  const data =
    body.data && typeof body.data === 'object'
      ? (body.data as Record<string, unknown>)
      : {};

  if (rawEvent === 'QRCODE_UPDATED') {
    const qr = parseEvolutionQrPayload(data);
    return {
      event: rawEvent,
      instanceName,
      nextStatus: 'connecting',
      qrCodeBase64: qr.qrCodeBase64,
      lastError: null,
    };
  }

  if (rawEvent === 'CONNECTION_UPDATE') {
    const rawState = data.state ?? data.status;
    const nextStatus = normalizeEvolutionConnectionState(rawState);
    const reason =
      typeof data.statusReason === 'string'
        ? data.statusReason
        : typeof data.reason === 'string'
          ? data.reason
          : null;

    return {
      event: rawEvent,
      instanceName,
      nextStatus,
      qrCodeBase64: nextStatus === 'connected' ? null : undefined,
      lastError: nextStatus === 'error' ? reason || 'Falha de conexão WhatsApp.' : null,
    };
  }

  return {
    event: rawEvent,
    instanceName,
  };
}
