import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildCreateInstancePayload,
  buildTenantInstanceName,
  normalizeEvolutionConnectionState,
  parseEvolutionQrPayload,
  validateEvolutionBaseUrl,
} from '../../supabase/functions/evolution-manager/contract';
import {
  parseEvolutionWebhookEvent,
  timingSafeEqual,
} from '../../supabase/functions/evolution-webhook/contract';
import { whatsappEvolutionService } from '../../services/whatsappEvolutionService';

describe('Evolution API v2 (WHATSAPP-BAILEYS) — Phase A Unit Tests (ADR-062)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('evolution-manager contract', () => {
    it('should_build_deterministic_tenant_instance_name_when_valid_uuid', () => {
      const name = buildTenantInstanceName('b716e290-f7f6-4449-b790-5ae9dcdadcab');
      expect(name).toBe('smg_b716e290f7f6');
    });

    it('should_throw_when_tenant_id_is_too_short', () => {
      expect(() => buildTenantInstanceName('abc')).toThrow('tenantId inválido');
    });

    it('should_accept_valid_https_evolution_url_and_strip_trailing_slash', () => {
      const res = validateEvolutionBaseUrl('https://evo.soumanager.com///');
      expect(res.valid).toBe(true);
      expect(res.normalized).toBe('https://evo.soumanager.com');
    });

    it.each([
      'http://evo.soumanager.com',
      'https://user:pass@evo.soumanager.com',
      'https://localhost:8080',
      'https://127.0.0.1:8080',
      'https://10.0.0.12',
      'https://192.168.0.5',
      'https://metadata.google.internal',
    ])('should_reject_unsafe_evolution_base_url (%s)', (unsafeUrl) => {
      const res = validateEvolutionBaseUrl(unsafeUrl);
      expect(res.valid).toBe(false);
    });

    it('should_normalize_evolution_connection_states_correctly', () => {
      expect(normalizeEvolutionConnectionState('open')).toBe('connected');
      expect(normalizeEvolutionConnectionState('connecting')).toBe('connecting');
      expect(normalizeEvolutionConnectionState('qrcode')).toBe('connecting');
      expect(normalizeEvolutionConnectionState('close')).toBe('disconnected');
      expect(normalizeEvolutionConnectionState('unknown_state')).toBe('error');
    });

    it('should_parse_qr_code_from_both_flat_and_nested_evolution_responses', () => {
      expect(
        parseEvolutionQrPayload({ base64: 'data:image/png;base64,AAA', pairingCode: '1234-5678' }),
      ).toEqual({
        qrCodeBase64: 'data:image/png;base64,AAA',
        pairingCode: '1234-5678',
      });

      expect(
        parseEvolutionQrPayload({ qrcode: { base64: 'BBB', pairingCode: 'ABCD-1234' } }),
      ).toEqual({
        qrCodeBase64: 'BBB',
        pairingCode: 'ABCD-1234',
      });
    });

    it('should_build_baileys_create_instance_payload_with_webhook_secret_header', () => {
      const payload = buildCreateInstancePayload({
        instanceName: 'smg_b716e290f7f6',
        webhookUrl: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        webhookSecret: 'sec_123',
      });

      expect(payload.instanceName).toBe('smg_b716e290f7f6');
      expect(payload.integration).toBe('WHATSAPP-BAILEYS');
      expect(payload.qrcode).toBe(true);
      expect(payload.webhook).toMatchObject({
        enabled: true,
        url: 'https://proj.supabase.co/functions/v1/evolution-webhook',
        headers: { 'x-evolution-webhook-secret': 'sec_123' },
      });
    });
  });

  describe('evolution-webhook contract', () => {
    it('should_compare_secrets_in_constant_time', () => {
      expect(timingSafeEqual('secret-abc', 'secret-abc')).toBe(true);
      expect(timingSafeEqual('secret-abc', 'secret-abd')).toBe(false);
      expect(timingSafeEqual('short', 'longer')).toBe(false);
    });

    it('should_parse_qrcode_updated_event_into_connecting_status', () => {
      const parsed = parseEvolutionWebhookEvent({
        event: 'qrcode.updated',
        instance: 'smg_b716e290f7f6',
        data: { qrcode: { base64: 'data:image/png;base64,QR123' } },
      });

      expect(parsed).toEqual({
        event: 'QRCODE_UPDATED',
        instanceName: 'smg_b716e290f7f6',
        nextStatus: 'connecting',
        qrCodeBase64: 'data:image/png;base64,QR123',
        lastError: null,
      });
    });

    it('should_parse_connection_update_open_and_clear_qr_code', () => {
      const parsed = parseEvolutionWebhookEvent({
        event: 'CONNECTION_UPDATE',
        instance: 'smg_b716e290f7f6',
        data: { state: 'open' },
      });

      expect(parsed).toEqual({
        event: 'CONNECTION_UPDATE',
        instanceName: 'smg_b716e290f7f6',
        nextStatus: 'connected',
        qrCodeBase64: null,
        lastError: null,
      });
    });

    it('should_return_null_when_webhook_payload_missing_instance', () => {
      expect(parseEvolutionWebhookEvent({ event: 'CONNECTION_UPDATE' })).toBeNull();
    });
  });

  describe('whatsappEvolutionService', () => {
    it('should_return_persisted_instance_filtered_by_tenant', async () => {
      const row = {
        id: 'inst-1',
        tenant_id: 'tenant-1',
        instance_name: 'smg_tenant123456',
        integration_type: 'WHATSAPP-BAILEYS',
        status: 'connected',
        phone_number: '5511999999999',
        profile_name: 'Barbearia Teste',
        last_qr_code: null,
        last_qr_at: null,
        last_connected_at: '2026-12-10T13:00:00Z',
        last_error: null,
        created_at: '2026-12-10T12:00:00Z',
        updated_at: '2026-12-10T13:00:00Z',
      };
      const mockQueryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: row, error: null }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQueryBuilder) };

      const result = await whatsappEvolutionService.getTenantInstance('tenant-1', mockClient);

      expect(mockClient.from).toHaveBeenCalledWith('tenant_whatsapp_instances');
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('tenant_id', 'tenant-1');
      expect(result?.status).toBe('connected');
    });

    it('should_flag_notConfigured_when_edge_function_returns_503_zero_mock', async () => {
      const mockClient: any = {
        functions: {
          invoke: vi.fn().mockResolvedValue({
            data: null,
            error: {
              message: 'Edge Function returned a non-2xx status code',
              context: {
                status: 503,
                json: vi.fn().mockResolvedValue({
                  ok: false,
                  code: 'EVOLUTION_NOT_CONFIGURED',
                  error: 'Servidor Evolution API ainda não configurado.',
                }),
              },
            },
          }),
        },
      };

      const res = await whatsappEvolutionService.connectAndGetQr(mockClient);

      expect(res.ok).toBe(false);
      expect(res.notConfigured).toBe(true);
      expect(res.code).toBe('EVOLUTION_NOT_CONFIGURED');
    });

    it('should_return_qr_payload_when_connect_succeeds', async () => {
      const mockClient: any = {
        functions: {
          invoke: vi.fn().mockResolvedValue({
            data: {
              ok: true,
              instanceName: 'smg_b716e290f7f6',
              status: 'connecting',
              qrCodeBase64: 'data:image/png;base64,QRDATA',
              pairingCode: '1111-2222',
            },
            error: null,
          }),
        },
      };

      const res = await whatsappEvolutionService.connectAndGetQr(mockClient);

      expect(mockClient.functions.invoke).toHaveBeenCalledWith('evolution-manager', {
        body: { action: 'connect' },
      });
      expect(res.ok).toBe(true);
      expect(res.qrCodeBase64).toBe('data:image/png;base64,QRDATA');
    });
  });
});
