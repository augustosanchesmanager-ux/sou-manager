/**
 * [SMG][EDGE][WHATSAPP-AI] whatsapp-ai-worker contract & pure orchestrator (ADR-063 Subfase 2)
 *
 * Pure business logic for batching debounced inbound messages, audio <= 120s transcription
 * vs media_handoff, explicit tenant timezone checks, lock TTL recovery, anti-ban sendText,
 * and ADR-063 Echo Protection (pending + body_hash pre-registration BEFORE sendText).
 * Zero Deno-only dependencies so it can be unit-tested directly in Vitest.
 */

import {
  buildMessagePreview,
  computeMessageBodyHash,
  timingSafeEqual,
  type WhatsAppMessageType,
} from '../evolution-webhook/contract.ts';
import { normalizeEvolutionRecipientNumber } from '../whatsapp-inbox-send/contract.ts';
import {
  buildPublicBookingUrlForTenant,
  buildWhatsAppAgentPrompt,
  parseStructuredGeminiResponse,
  type AgentTone,
  type ConversationTurn,
  type DayAvailabilitySnapshot,
  type GeminiStructuredPrompt,
  type PublicAvailableSlotItem,
  type PublicTenantProfileSlim,
} from './prompt.ts';
import {
  getDateKeysWindowInTimezone,
  getQuotaWindowBoundsInTimezone,
  resolveTenantTimezone,
  shouldSkipBecauseInBusinessHours,
} from './timezone.ts';

export { timingSafeEqual };

export const DEFAULT_WHATSAPP_AI_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_RETRYABLE_STATUS_CODES = new Set([429, 503]);
export const DEFAULT_GEMINI_RETRY_DELAYS_MS = [500, 1200] as const;
export const MAX_GEMINI_RETRY_AFTER_MS = 2000;

export const MAX_AUDIO_DURATION_SECONDS = 120;
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024; // 8 MB ceiling before Gemini upload
export const AI_LOCK_TTL_MINUTES = 2;
export const MIN_ANTIBAN_DELAY_MS = 1200;
export const MAX_ANTIBAN_DELAY_MS = 2500;
export const DEFAULT_CONTEXT_HISTORY_LIMIT = 12;

export const MEDIA_HANDOFF_REPLY =
  'Recebi seu arquivo! Vou encaminhar para a nossa equipe dar uma olhada e te responder por aqui em instantes.';

export const AUDIO_TOO_LONG_HANDOFF_REPLY =
  'Recebi seu áudio! Como ele é mais longo, encaminhei para nossa equipe ouvir com atenção e te responder em instantes.';

export const SAFE_FALLBACK_HANDOFF_REPLY =
  'Vou chamar um atendente da nossa equipe para te ajudar com isso em instantes, tudo bem?';

export interface ClaimedWhatsAppAiConversation {
  conversation_id: string;
  tenant_id: string;
  remote_jid: string;
  contact_phone: string;
  contact_name: string | null;
  pending_ai_reply_at: string;
  agent_name: string;
  tone: AgentTone;
  custom_instructions: string;
  handoff_pause_minutes: number;
  debounce_seconds: number;
  out_of_hours_only: boolean;
  timezone: string;
}

export interface ThreadMessageRow {
  id: string;
  external_message_id: string | null;
  direction: 'inbound' | 'outbound';
  sender_type: 'customer' | 'ai_agent' | 'human_panel' | 'human_phone';
  message_type: WhatsAppMessageType;
  body: string | null;
  media_metadata: Record<string, unknown> | null;
  created_at: string;
}

export type PendingBatchMediaClassification =
  | { kind: 'text_only' }
  | { kind: 'transcribe_audio'; audioMessages: ThreadMessageRow[] }
  | { kind: 'media_handoff'; reason: 'unsupported_media' | 'audio_too_long' }
  | { kind: 'sticker_only' };

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(MAX_GEMINI_RETRY_AFTER_MS, Math.round(seconds * 1000));
  }
  return null;
}

/**
 * Executes a Gemini HTTP request with short bounded backoff on transient 429/503
 * responses or network failures. Never retries permanent 4xx errors (400/401/403/404).
 */
export async function fetchGeminiWithRetry(
  url: string,
  init: RequestInit,
  options?: {
    fetchImpl?: typeof fetch;
    retryDelaysMs?: readonly number[];
    sleepImpl?: (ms: number) => Promise<void>;
    onRetry?: (attempt: number, reason: string, delayMs: number) => void;
  },
): Promise<Response> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const delays = options?.retryDelaysMs ?? DEFAULT_GEMINI_RETRY_DELAYS_MS;
  const sleepFn =
    options?.sleepImpl ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let lastError: unknown;
  const maxAttempts = 1 + delays.length;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchFn(url, init);
      if (!GEMINI_RETRYABLE_STATUS_CODES.has(res.status) || attempt === maxAttempts) {
        return res;
      }

      const retryAfterMs = parseRetryAfterMs(res.headers?.get?.('retry-after') ?? null);
      const delayMs = retryAfterMs ?? delays[attempt - 1] ?? 500;
      await res.body?.cancel?.().catch(() => {});
      options?.onRetry?.(attempt, `HTTP ${res.status}`, delayMs);
      await sleepFn(delayMs);
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts) {
        throw err;
      }
      const delayMs = delays[attempt - 1] ?? 500;
      options?.onRetry?.(
        attempt,
        err instanceof Error ? err.message : 'network error',
        delayMs,
      );
      await sleepFn(delayMs);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini request failed after retries.');
}

export function isLockExpired(
  processingLockedAt: string | null | undefined,
  nowMs: number = Date.now(),
  ttlMinutes: number = AI_LOCK_TTL_MINUTES,
): boolean {
  if (!processingLockedAt) return true;
  const lockedMs = Date.parse(processingLockedAt);
  if (Number.isNaN(lockedMs)) return true;
  return nowMs - lockedMs > ttlMinutes * 60_000;
}

/**
 * Selects all consecutive inbound customer messages sent after the latest outbound message
 * (grouping fragmented WhatsApp bursts during the debounce window) plus short prior history.
 */
export function selectPendingInboundBatch(
  chronologicalMessages: ThreadMessageRow[],
  maxContextMessages: number = DEFAULT_CONTEXT_HISTORY_LIMIT,
): {
  pendingInbound: ThreadMessageRow[];
  contextHistory: ConversationTurn[];
} {
  if (!chronologicalMessages || chronologicalMessages.length === 0) {
    return { pendingInbound: [], contextHistory: [] };
  }

  let lastOutboundIndex = -1;
  for (let i = chronologicalMessages.length - 1; i >= 0; i--) {
    if (chronologicalMessages[i].direction === 'outbound') {
      lastOutboundIndex = i;
      break;
    }
  }

  const pendingInbound = chronologicalMessages
    .slice(lastOutboundIndex + 1)
    .filter((m) => m.direction === 'inbound');

  const priorMessages =
    lastOutboundIndex >= 0
      ? chronologicalMessages.slice(Math.max(0, lastOutboundIndex + 1 - maxContextMessages), lastOutboundIndex + 1)
      : [];

  const contextHistory: ConversationTurn[] = [];
  for (const msg of priorMessages) {
    const text = (msg.body || '').trim();
    if (!text) continue;
    contextHistory.push({
      role: msg.direction === 'inbound' ? 'user' : 'model',
      text,
    });
  }

  return { pendingInbound, contextHistory };
}

export function extractAudioDurationSeconds(
  mediaMetadata: Record<string, unknown> | null | undefined,
): number | null {
  if (!mediaMetadata || typeof mediaMetadata !== 'object') return null;
  const raw = mediaMetadata.seconds;
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return null;
}

export function isAudioPayloadWithinLimits(params: {
  seconds?: number | null;
  byteLength?: number | null;
}): { allowed: boolean; reason?: 'audio_too_long' | 'audio_too_large' } {
  if (
    typeof params.seconds === 'number' &&
    Number.isFinite(params.seconds) &&
    params.seconds > MAX_AUDIO_DURATION_SECONDS
  ) {
    return { allowed: false, reason: 'audio_too_long' };
  }
  if (
    typeof params.byteLength === 'number' &&
    Number.isFinite(params.byteLength) &&
    params.byteLength > MAX_AUDIO_BYTES
  ) {
    return { allowed: false, reason: 'audio_too_large' };
  }
  return { allowed: true };
}

/**
 * Classifies how the worker should handle media in the pending inbound burst.
 */
export function classifyPendingBatchMedia(
  pendingInbound: ThreadMessageRow[],
): PendingBatchMediaClassification {
  let hasUnsupportedMedia = false;
  let hasAudioTooLong = false;
  const eligibleAudios: ThreadMessageRow[] = [];
  let hasText = false;
  let hasSticker = false;

  for (const msg of pendingInbound) {
    if (msg.message_type === 'image' || msg.message_type === 'video' || msg.message_type === 'document') {
      hasUnsupportedMedia = true;
      continue;
    }

    if (msg.message_type === 'audio') {
      const secs = extractAudioDurationSeconds(msg.media_metadata);
      const check = isAudioPayloadWithinLimits({ seconds: secs });
      if (!check.allowed) {
        hasAudioTooLong = true;
      } else {
        eligibleAudios.push(msg);
      }
      continue;
    }

    if (msg.message_type === 'sticker') {
      hasSticker = true;
      continue;
    }

    if ((msg.body || '').trim()) {
      hasText = true;
    }
  }

  if (hasUnsupportedMedia) {
    return { kind: 'media_handoff', reason: 'unsupported_media' };
  }
  if (hasAudioTooLong) {
    return { kind: 'media_handoff', reason: 'audio_too_long' };
  }
  if (eligibleAudios.length > 0) {
    return { kind: 'transcribe_audio', audioMessages: eligibleAudios };
  }
  if (!hasText && hasSticker) {
    return { kind: 'sticker_only' };
  }
  return { kind: 'text_only' };
}

/**
 * Computes human-like Baileys anti-ban delay in [1200, 2500] ms.
 */
export function computeAntiBanDelayMs(randomFn: () => number = Math.random): number {
  const r = Math.min(1, Math.max(0, randomFn()));
  return Math.round(MIN_ANTIBAN_DELAY_MS + r * (MAX_ANTIBAN_DELAY_MS - MIN_ANTIBAN_DELAY_MS));
}

/**
 * Builds Evolution API v2 `POST /message/sendText/{instanceName}` payload with anti-ban options.
 */
export function buildAiSendTextPayload(params: {
  recipient: string;
  text: string;
  delayMs?: number;
}): {
  number: string;
  text: string;
  options: { delay: number; presence: 'composing' };
} {
  const number = normalizeEvolutionRecipientNumber(params.recipient);
  if (!number) {
    throw new Error('Número de destino inválido para envio via Evolution API.');
  }
  const boundedDelay = Math.min(
    MAX_ANTIBAN_DELAY_MS,
    Math.max(MIN_ANTIBAN_DELAY_MS, Math.round(params.delayMs ?? computeAntiBanDelayMs())),
  );

  return {
    number,
    text: params.text,
    options: {
      delay: boundedDelay,
      presence: 'composing',
    },
  };
}

export interface WhatsAppAiQuotaSnapshot {
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;
}

export type QuotaEnforcementDecision =
  | { allowed: true }
  | { allowed: false; exceededKind: 'daily' | 'monthly' | 'both' };

/**
 * Evaluates daily and monthly AI quota ceilings before invoking Gemini (ADR-063 Subfase 3).
 * Blocks strictly when `dailyUsed >= dailyLimit` OR `monthlyUsed >= monthlyLimit`.
 */
export function evaluateQuotaEnforcement(
  quota: WhatsAppAiQuotaSnapshot,
): QuotaEnforcementDecision {
  const dailyExceeded = quota.dailyUsed >= quota.dailyLimit;
  const monthlyExceeded = quota.monthlyUsed >= quota.monthlyLimit;
  if (dailyExceeded && monthlyExceeded) {
    return { allowed: false, exceededKind: 'both' };
  }
  if (dailyExceeded) {
    return { allowed: false, exceededKind: 'daily' };
  }
  if (monthlyExceeded) {
    return { allowed: false, exceededKind: 'monthly' };
  }
  return { allowed: true };
}

export interface WhatsAppAiWorkerDeps {
  now?: () => Date;
  random?: () => number;
  appBaseUrl: string;
  getInstance: (tenantId: string) => Promise<{ instance_name: string; status: string } | null>;
  listRecentMessages: (tenantId: string, conversationId: string, limit: number) => Promise<ThreadMessageRow[]>;
  getPublicTenantProfile: (tenantId: string) => Promise<PublicTenantProfileSlim | null>;
  getPublicAvailableSlots: (
    tenantId: string,
    dateKey: string,
  ) => Promise<{ slots: PublicAvailableSlotItem[]; has_shorter_slots?: boolean }>;
  getQuotaUsage?: (params: {
    tenantId: string;
    dayStartIso: string;
    monthStartIso: string;
  }) => Promise<WhatsAppAiQuotaSnapshot>;
  pauseConversationForQuota?: (params: {
    tenantId: string;
    conversationId: string;
    pauseUntilIso: string;
    exceededKind: 'daily' | 'monthly' | 'both';
    quota: WhatsAppAiQuotaSnapshot;
  }) => Promise<void>;
  downloadMediaBase64: (params: {
    instanceName: string;
    externalMessageId: string;
    remoteJid: string;
  }) => Promise<{ base64: string; mimeType: string; byteLength: number } | null>;
  transcribeAudioWithGemini: (params: {
    base64: string;
    mimeType: string;
  }) => Promise<string | null>;
  saveAudioTranscript?: (params: {
    tenantId: string;
    messageId: string;
    transcript: string;
  }) => Promise<void>;
  generateAgentReply: (prompt: GeminiStructuredPrompt) => Promise<{
    rawText: string;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    model?: string;
  }>;
  preRegisterPendingOutbound: (params: {
    tenantId: string;
    conversationId: string;
    body: string;
    bodyHash: string;
    createdAtIso: string;
  }) => Promise<{ id: string }>;
  sendEvolutionText: (params: {
    instanceName: string;
    recipient: string;
    text: string;
    delayMs: number;
  }) => Promise<{ ok: boolean; externalMessageId?: string | null; error?: string }>;
  finalizeOutboundMessage: (params: {
    tenantId: string;
    messageId: string;
    externalMessageId: string | null;
    deliveryStatus: 'sent' | 'failed';
  }) => Promise<void>;
  updateConversationAfterReply: (params: {
    tenantId: string;
    conversationId: string;
    lastMessageAtIso: string;
    lastMessagePreview: string;
    pauseUntilIso: string | null;
    pauseReason: 'customer_request' | 'media_handoff' | null;
  }) => Promise<void>;
  releaseLock: (params: {
    tenantId: string;
    conversationId: string;
    clearPendingReply: boolean;
  }) => Promise<void>;
  logAiUsage?: (params: {
    tenantId: string;
    model: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    latencyMs: number;
    status: 'success' | 'error';
  }) => Promise<void>;
}

export interface ProcessConversationResult {
  conversationId: string;
  tenantId: string;
  status:
    | 'replied'
    | 'replied_handoff'
    | 'media_handoff'
    | 'skipped_disconnected'
    | 'skipped_in_business_hours'
    | 'skipped_sticker_only'
    | 'skipped_quota_exceeded'
    | 'noop_no_inbound'
    | 'send_failed';
  externalMessageId?: string | null;
  error?: string;
}

/**
 * Pure, dependency-injected worker loop for a single claimed conversation.
 * Guarantees `releaseLock` execution in `finally` regardless of upstream errors.
 */
export async function processClaimedConversation(
  claimed: ClaimedWhatsAppAiConversation,
  deps: WhatsAppAiWorkerDeps,
): Promise<ProcessConversationResult> {
  const nowDate = deps.now ? deps.now() : new Date();
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const startedAtMs = Date.now();
  let clearPendingReply = true;

  const dispatchWithEchoProtection = async (params: {
    instanceName: string;
    replyText: string;
    pauseReason: 'customer_request' | 'media_handoff' | null;
  }): Promise<{ ok: boolean; externalMessageId?: string | null; error?: string }> => {
    const bodyHash = (await computeMessageBodyHash(params.replyText)) || '';
    const preRegistered = await deps.preRegisterPendingOutbound({
      tenantId: claimed.tenant_id,
      conversationId: claimed.conversation_id,
      body: params.replyText,
      bodyHash,
      createdAtIso: nowIso,
    });

    const delayMs = computeAntiBanDelayMs(deps.random);
    const sendResult = await deps.sendEvolutionText({
      instanceName: params.instanceName,
      recipient: claimed.contact_phone || claimed.remote_jid,
      text: params.replyText,
      delayMs,
    });

    if (!sendResult.ok) {
      await deps.finalizeOutboundMessage({
        tenantId: claimed.tenant_id,
        messageId: preRegistered.id,
        externalMessageId: null,
        deliveryStatus: 'failed',
      });
      return sendResult;
    }

    await deps.finalizeOutboundMessage({
      tenantId: claimed.tenant_id,
      messageId: preRegistered.id,
      externalMessageId: sendResult.externalMessageId ?? null,
      deliveryStatus: 'sent',
    });

    const pauseMinutes = Math.min(1440, Math.max(15, claimed.handoff_pause_minutes || 60));
    const pauseUntilIso = params.pauseReason
      ? new Date(nowMs + pauseMinutes * 60_000).toISOString()
      : null;

    await deps.updateConversationAfterReply({
      tenantId: claimed.tenant_id,
      conversationId: claimed.conversation_id,
      lastMessageAtIso: nowIso,
      lastMessagePreview: buildMessagePreview('text', params.replyText),
      pauseUntilIso,
      pauseReason: params.pauseReason,
    });

    return sendResult;
  };

  try {
    // 1. Verify connected WhatsApp instance (graceful fallback when offline)
    const instance = await deps.getInstance(claimed.tenant_id);
    if (!instance || instance.status !== 'connected') {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'skipped_disconnected',
      };
    }

    // 2. Load recent conversation thread and group debounced inbound burst
    const recentMessages = await deps.listRecentMessages(
      claimed.tenant_id,
      claimed.conversation_id,
      25,
    );
    const { pendingInbound, contextHistory } = selectPendingInboundBatch(recentMessages);
    if (pendingInbound.length === 0) {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'noop_no_inbound',
      };
    }

    // 3. Load public tenant profile (zero PII) and resolve explicit tenant timezone
    const tenantProfile = await deps.getPublicTenantProfile(claimed.tenant_id);
    const timezone = resolveTenantTimezone(
      claimed.timezone || tenantProfile?.booking_rules?.timezone,
    );

    // 4. Evaluate `out_of_hours_only` in the tenant's explicit timezone (never raw UTC)
    if (
      shouldSkipBecauseInBusinessHours({
        outOfHoursOnly: claimed.out_of_hours_only,
        schedule: tenantProfile?.weekly_schedule,
        now: nowDate,
        timezone,
      })
    ) {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'skipped_in_business_hours',
      };
    }

    // 5. Classify media & enforce daily/monthly AI quota BEFORE any Gemini call
    const mediaAction = classifyPendingBatchMedia(pendingInbound);
    if (mediaAction.kind === 'sticker_only') {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'skipped_sticker_only',
      };
    }

    if (mediaAction.kind === 'media_handoff') {
      const replyText =
        mediaAction.reason === 'audio_too_long'
          ? AUDIO_TOO_LONG_HANDOFF_REPLY
          : MEDIA_HANDOFF_REPLY;
      const sent = await dispatchWithEchoProtection({
        instanceName: instance.instance_name,
        replyText,
        pauseReason: 'media_handoff',
      });
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: sent.ok ? 'media_handoff' : 'send_failed',
        externalMessageId: sent.externalMessageId,
        error: sent.error,
      };
    }

    // ADR-063 Subfase 3: enforce daily & monthly AI quotas strictly BEFORE calling Gemini
    if (deps.getQuotaUsage) {
      const bounds = getQuotaWindowBoundsInTimezone(nowDate, timezone);
      const quota = await deps.getQuotaUsage({
        tenantId: claimed.tenant_id,
        dayStartIso: bounds.dayStartIso,
        monthStartIso: bounds.monthStartIso,
      });
      const quotaDecision = evaluateQuotaEnforcement(quota);
      if (!quotaDecision.allowed) {
        await deps.pauseConversationForQuota?.({
          tenantId: claimed.tenant_id,
          conversationId: claimed.conversation_id,
          pauseUntilIso: bounds.nextDayStartIso,
          exceededKind: quotaDecision.exceededKind,
          quota,
        });
        return {
          conversationId: claimed.conversation_id,
          tenantId: claimed.tenant_id,
          status: 'skipped_quota_exceeded',
        };
      }
    }

    const clientMessageTexts: string[] = [];
    for (const msg of pendingInbound) {
      if (msg.message_type === 'audio') {
        if (!msg.external_message_id) {
          const sent = await dispatchWithEchoProtection({
            instanceName: instance.instance_name,
            replyText: MEDIA_HANDOFF_REPLY,
            pauseReason: 'media_handoff',
          });
          return {
            conversationId: claimed.conversation_id,
            tenantId: claimed.tenant_id,
            status: sent.ok ? 'media_handoff' : 'send_failed',
            externalMessageId: sent.externalMessageId,
            error: sent.error,
          };
        }

        const media = await deps.downloadMediaBase64({
          instanceName: instance.instance_name,
          externalMessageId: msg.external_message_id,
          remoteJid: claimed.remote_jid,
        });

        const payloadCheck = isAudioPayloadWithinLimits({
          seconds: extractAudioDurationSeconds(msg.media_metadata),
          byteLength: media?.byteLength,
        });

        if (!media || !payloadCheck.allowed) {
          const replyText =
            payloadCheck.reason === 'audio_too_long' || payloadCheck.reason === 'audio_too_large'
              ? AUDIO_TOO_LONG_HANDOFF_REPLY
              : MEDIA_HANDOFF_REPLY;
          const sent = await dispatchWithEchoProtection({
            instanceName: instance.instance_name,
            replyText,
            pauseReason: 'media_handoff',
          });
          return {
            conversationId: claimed.conversation_id,
            tenantId: claimed.tenant_id,
            status: sent.ok ? 'media_handoff' : 'send_failed',
            externalMessageId: sent.externalMessageId,
            error: sent.error,
          };
        }

        const transcript = await deps.transcribeAudioWithGemini({
          base64: media.base64,
          mimeType: media.mimeType,
        });

        if (!transcript || !transcript.trim()) {
          const sent = await dispatchWithEchoProtection({
            instanceName: instance.instance_name,
            replyText: MEDIA_HANDOFF_REPLY,
            pauseReason: 'media_handoff',
          });
          return {
            conversationId: claimed.conversation_id,
            tenantId: claimed.tenant_id,
            status: sent.ok ? 'media_handoff' : 'send_failed',
            externalMessageId: sent.externalMessageId,
            error: sent.error,
          };
        }

        const cleanTranscript = transcript.trim();
        await deps.saveAudioTranscript?.({
          tenantId: claimed.tenant_id,
          messageId: msg.id,
          transcript: cleanTranscript,
        });
        clientMessageTexts.push(`[Áudio transcrito]: ${cleanTranscript}`);
      } else if ((msg.body || '').trim()) {
        clientMessageTexts.push(msg.body!.trim());
      }
    }

    if (clientMessageTexts.length === 0) {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'noop_no_inbound',
      };
    }

    // 6. Query real available slots in the tenant's explicit timezone (today + next 2 days)
    const dateWindow = getDateKeysWindowInTimezone(nowDate, timezone, 3);
    const slotsByDay: DayAvailabilitySnapshot[] = await Promise.all(
      dateWindow.map(async (entry) => {
        try {
          const avail = await deps.getPublicAvailableSlots(claimed.tenant_id, entry.date);
          return {
            date: entry.date,
            label: entry.label,
            slots: avail?.slots || [],
            hasShorterSlots: Boolean(avail?.has_shorter_slots),
          };
        } catch {
          return {
            date: entry.date,
            label: entry.label,
            slots: [],
            hasShorterSlots: false,
          };
        }
      }),
    );

    // 7. Build strict anti-injection prompt and invoke Gemini
    const bookingUrl = buildPublicBookingUrlForTenant(deps.appBaseUrl, tenantProfile?.slug);
    const prompt = buildWhatsAppAgentPrompt({
      agentName: claimed.agent_name,
      tone: claimed.tone,
      customInstructions: claimed.custom_instructions,
      tenantProfile,
      slotsByDay,
      bookingUrl,
      timezone,
      nowIso,
      contactName: claimed.contact_name,
      contextHistory,
      currentClientMessages: clientMessageTexts,
    });

    const geminiResult = await deps.generateAgentReply(prompt);
    const parsedReply = parseStructuredGeminiResponse(geminiResult.rawText);

    await deps.logAiUsage?.({
      tenantId: claimed.tenant_id,
      model: geminiResult.model || DEFAULT_WHATSAPP_AI_GEMINI_MODEL,
      promptTokens: geminiResult.promptTokens || 0,
      completionTokens: geminiResult.completionTokens || 0,
      totalTokens: geminiResult.totalTokens || 0,
      latencyMs: Math.max(0, Date.now() - startedAtMs),
      status: parsedReply.ok ? 'success' : 'error',
    });

    const replyText = parsedReply.ok ? parsedReply.replyText : SAFE_FALLBACK_HANDOFF_REPLY;
    const shouldHandoff = parsedReply.ok ? parsedReply.shouldHandoff : true;

    // 8. Dispatch reply with Echo Protection (pending + body_hash BEFORE sendText) & Anti-Ban
    const sent = await dispatchWithEchoProtection({
      instanceName: instance.instance_name,
      replyText,
      pauseReason: shouldHandoff ? 'customer_request' : null,
    });

    if (!sent.ok) {
      return {
        conversationId: claimed.conversation_id,
        tenantId: claimed.tenant_id,
        status: 'send_failed',
        error: sent.error,
      };
    }

    return {
      conversationId: claimed.conversation_id,
      tenantId: claimed.tenant_id,
      status: shouldHandoff ? 'replied_handoff' : 'replied',
      externalMessageId: sent.externalMessageId,
    };
  } catch (err) {
    // Keep pending_ai_reply_at intact on unexpected transient crash so fallback can retry after lock release
    clearPendingReply = false;
    throw err;
  } finally {
    await deps.releaseLock({
      tenantId: claimed.tenant_id,
      conversationId: claimed.conversation_id,
      clearPendingReply,
    });
  }
}
