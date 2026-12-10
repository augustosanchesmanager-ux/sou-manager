/**
 * [SMG][EDGE][EVOLUTION] evolution-webhook contract (ADR-062 — Fase A)
 *
 * Pure parser and timing-safe secret verification for inbound Evolution API v2 webhooks.
 */

import {
  normalizeEvolutionConnectionState,
  parseEvolutionQrPayload,
  type WhatsAppInstanceStatus,
} from '../evolution-manager/contract.ts';

const textEncoder = new TextEncoder();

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
