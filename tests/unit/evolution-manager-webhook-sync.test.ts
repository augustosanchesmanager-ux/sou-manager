import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildEvolutionWebhookSetPayload,
  EVOLUTION_WEBHOOK_EVENTS,
  executeConnectOrRefreshFlow,
  isInstanceAlreadyExistsResponse,
  isValidEvolutionManagerAction,
  requiresWebhookSecretForAction,
  syncEvolutionInstanceWebhook,
  validateWebhookSecretForAction,
} from '../../supabase/functions/evolution-manager/contract';

describe('evolution-manager Webhook Sync & Fail-Closed Secret Guard (ADR-062 / ADR-063)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. Fail-closed validation for EVOLUTION_WEBHOOK_SECRET (HTTP 503)', () => {
    it.each(['connect', 'refresh_qr', 'sync_webhook'] as const)(
      'should_return_503_fail_closed_when_webhook_secret_missing_or_blank_for_%s',
      (action) => {
        expect(requiresWebhookSecretForAction(action)).toBe(true);

        const missing = validateWebhookSecretForAction(action, undefined);
        expect(missing).toMatchObject({
          valid: false,
          status: 503,
          code: 'EVOLUTION_WEBHOOK_SECRET_MISSING',
        });
        expect(missing.error).toContain('EVOLUTION_WEBHOOK_SECRET');

        const blank = validateWebhookSecretForAction(action, '   ');
        expect(blank).toMatchObject({
          valid: false,
          status: 503,
          code: 'EVOLUTION_WEBHOOK_SECRET_MISSING',
        });
      },
    );

    it.each(['status', 'disconnect'] as const)(
      'should_not_block_%s_when_webhook_secret_is_absent',
      (action) => {
        expect(requiresWebhookSecretForAction(action)).toBe(false);
        expect(validateWebhookSecretForAction(action, '')).toEqual({
          valid: true,
          secret: '',
        });
      },
    );

    it('should_accept_and_trim_non_empty_webhook_secret', () => {
      expect(validateWebhookSecretForAction('sync_webhook', '  sec_live_123  ')).toEqual({
        valid: true,
        secret: 'sec_live_123',
      });
    });
  });

  describe('2. buildEvolutionWebhookSetPayload contract', () => {
    it('should_build_evolution_v2_webhook_set_payload_with_url_secret_header_and_5_events', () => {
      const payload = buildEvolutionWebhookSetPayload({
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook ',
        webhookSecret: ' whsec_test_999 ',
      });

      expect(payload).toEqual({
        webhook: {
          enabled: true,
          url: 'https://proj.supabase.co/functions/v1/evolution-webhook',
          webhookByEvents: false,
          webhookBase64: false,
          headers: {
            'x-evolution-webhook-secret': 'whsec_test_999',
          },
          events: [
            'QRCODE_UPDATED',
            'CONNECTION_UPDATE',
            'MESSAGES_UPSERT',
            'MESSAGES_UPDATE',
            'SEND_MESSAGE',
          ],
        },
      });
      expect(payload.webhook.events).toEqual([...EVOLUTION_WEBHOOK_EVENTS]);
    });

    it('should_throw_when_webhook_url_or_secret_is_empty', () => {
      expect(() =>
        buildEvolutionWebhookSetPayload({ webhookUrl: '', webhookSecret: 'sec' }),
      ).toThrow('webhookUrl');

      expect(() =>
        buildEvolutionWebhookSetPayload({
          webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
          webhookSecret: '   ',
        }),
      ).toThrow('EVOLUTION_WEBHOOK_SECRET');
    });
  });

  describe('3. Reconnect / refresh_qr flow syncing webhook on existing instance', () => {
    it('should_detect_already_exists_responses_for_403_409_and_message_hints', () => {
      expect(isInstanceAlreadyExistsResponse(403, {})).toBe(true);
      expect(isInstanceAlreadyExistsResponse(409, {})).toBe(true);
      expect(
        isInstanceAlreadyExistsResponse(400, { message: 'This name "smg_123" is already in use.' }),
      ).toBe(true);
      expect(isInstanceAlreadyExistsResponse(201, { instance: { state: 'created' } })).toBe(false);
    });

    it('should_call_webhook_set_before_instance_connect_when_instance_already_exists', async () => {
      // Arrange
      const callSequence: Array<{ url: string; method: string; body?: unknown }> = [];
      const mockFetch = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
        const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
        callSequence.push({
          url: input,
          method: init?.method || 'GET',
          body: parsedBody,
        });

        if (input.endsWith('/instance/create')) {
          return new Response(
            JSON.stringify({ message: 'This name "smg_b716e290f7f6" is already in use.' }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          );
        }

        if (input.includes('/webhook/set/')) {
          return new Response(JSON.stringify({ webhook: { enabled: true } }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }

        if (input.includes('/instance/connect/')) {
          return new Response(
            JSON.stringify({ base64: 'data:image/png;base64,RECONNECT_QR', pairingCode: '9999-8888' }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }

        return new Response('{}', { status: 404 });
      });

      // Act
      const result = await executeConnectOrRefreshFlow({
        baseUrl: 'https://evo.soumanager.com',
        instanceName: 'smg_b716e290f7f6',
        evoHeaders: { 'Content-Type': 'application/json', apikey: 'global-key' },
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        webhookSecret: 'sec_rotated_2026',
        fetchImpl: mockFetch as unknown as typeof fetch,
      });

      // Assert
      expect(result).toEqual({
        qrCodeBase64: 'data:image/png;base64,RECONNECT_QR',
        pairingCode: '9999-8888',
        webhookSynced: true,
      });
      expect(callSequence.map((c) => `${c.method} ${c.url}`)).toEqual([
        'POST https://evo.soumanager.com/instance/create',
        'POST https://evo.soumanager.com/webhook/set/smg_b716e290f7f6',
        'GET https://evo.soumanager.com/instance/connect/smg_b716e290f7f6',
      ]);
      expect(callSequence[1].body).toEqual(
        buildEvolutionWebhookSetPayload({
          webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
          webhookSecret: 'sec_rotated_2026',
        }),
      );
    });

    it('should_skip_extra_webhook_set_when_instance_is_freshly_created_with_qr', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ qrcode: { base64: 'data:image/png;base64,FRESH_QR', pairingCode: '1111-2222' } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );

      const result = await executeConnectOrRefreshFlow({
        baseUrl: 'https://evo.soumanager.com',
        instanceName: 'smg_b716e290f7f6',
        evoHeaders: { 'Content-Type': 'application/json', apikey: 'global-key' },
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        webhookSecret: 'sec_fresh_2026',
        fetchImpl: mockFetch as unknown as typeof fetch,
      });

      expect(result).toEqual({
        qrCodeBase64: 'data:image/png;base64,FRESH_QR',
        pairingCode: '1111-2222',
        webhookSynced: false,
      });
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });

  describe('4. sync_webhook action contract & upstream handling', () => {
    it('should_recognize_sync_webhook_as_valid_evolution_manager_action', () => {
      expect(isValidEvolutionManagerAction('sync_webhook')).toBe(true);
      expect(isValidEvolutionManagerAction('connect')).toBe(true);
      expect(isValidEvolutionManagerAction('refresh_qr')).toBe(true);
      expect(isValidEvolutionManagerAction('status')).toBe(true);
      expect(isValidEvolutionManagerAction('disconnect')).toBe(true);
      expect(isValidEvolutionManagerAction('invalid_action')).toBe(false);
    });

    it('should_sync_webhook_and_return_instance_url_and_events_on_success', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      const result = await syncEvolutionInstanceWebhook({
        baseUrl: 'https://evo.soumanager.com',
        instanceName: 'smg_b716e290f7f6',
        evoHeaders: { 'Content-Type': 'application/json', apikey: 'global-key' },
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        webhookSecret: 'sec_sync_123',
        fetchImpl: mockFetch as unknown as typeof fetch,
      });

      expect(result).toEqual({
        ok: true,
        instanceName: 'smg_b716e290f7f6',
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        events: [...EVOLUTION_WEBHOOK_EVENTS],
      });
      expect(mockFetch).toHaveBeenCalledWith(
        'https://evo.soumanager.com/webhook/set/smg_b716e290f7f6',
        expect.objectContaining({ method: 'POST' }),
      );
    });

    it('should_throw_clear_error_when_evolution_api_rejects_webhook_set', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'Instance not found on Evolution server' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

      await expect(
        syncEvolutionInstanceWebhook({
          baseUrl: 'https://evo.soumanager.com',
          instanceName: 'smg_missing1234',
          evoHeaders: { 'Content-Type': 'application/json', apikey: 'global-key' },
          webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
          webhookSecret: 'sec_sync_123',
          fetchImpl: mockFetch as unknown as typeof fetch,
        }),
      ).rejects.toThrow('Instance not found on Evolution server');
    });
  });
});
