import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  publicApiService,
  validateWebhookUrl,
  generateWebhookSecret,
} from '../../services/publicApiService';

describe('PublicApiService — Unit Tests (P8UI-001)', () => {
  const tenantId = 'tenant-uuid-api-01';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('validateWebhookUrl (Anti-SSRF)', () => {
    it('should_accept_valid_public_https_url_when_well_formed', () => {
      // Arrange & Act
      const result = validateWebhookUrl('  https://hooks.minhabarbearia.com.br/smg/events  ');

      // Assert
      expect(result.valid).toBe(true);
      expect(result.normalized).toBe('https://hooks.minhabarbearia.com.br/smg/events');
    });

    it('should_reject_http_protocol_when_not_https', () => {
      const result = validateWebhookUrl('http://hooks.minhabarbearia.com.br/events');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('https://');
    });

    it('should_reject_embedded_credentials_when_present_in_url', () => {
      const result = validateWebhookUrl('https://user:pass@hooks.minhabarbearia.com.br/events');
      expect(result.valid).toBe(false);
      expect(result.error).toContain('credenciais');
    });

    it.each([
      'https://localhost/webhook',
      'https://127.0.0.1/webhook',
      'https://10.0.0.5/webhook',
      'https://192.168.1.20/webhook',
      'https://172.16.0.10/webhook',
      'https://169.254.169.254/latest/meta-data',
      'https://metadata.google.internal/computeMetadata/v1',
      'https://service.internal/hook',
      'https://[::1]/webhook',
    ])('should_reject_private_or_internal_host_when_ssrf_target (%s)', (blockedUrl) => {
      const result = validateWebhookUrl(blockedUrl);
      expect(result.valid).toBe(false);
      expect(result.error).toContain('anti-SSRF');
    });
  });

  describe('generateWebhookSecret', () => {
    it('should_generate_whsec_prefixed_hex_secret_when_called', () => {
      const secret = generateWebhookSecret();
      expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
    });
  });

  describe('API Keys CRUD & RPCs', () => {
    it('should_list_api_keys_filtered_by_tenant_when_valid_tenant', async () => {
      // Arrange
      const rows = [
        {
          id: 'key-1',
          tenant_id: tenantId,
          name: 'ERP Sync',
          key_prefix: 'smg_live_abcdef1',
          scopes: ['appointments:read'],
          revoked_at: null,
          expires_at: null,
          last_used_at: null,
          created_at: '2026-12-10T04:00:00Z',
          created_by: 'user-1',
        },
      ];
      const mockQueryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockResolvedValue({ data: rows, error: null }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQueryBuilder) };

      // Act
      const result = await publicApiService.listApiKeys(tenantId, mockClient);

      // Assert
      expect(mockClient.from).toHaveBeenCalledWith('api_keys');
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('tenant_id', tenantId);
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('ERP Sync');
    });

    it('should_throw_when_creating_api_key_without_scopes', async () => {
      const mockClient: any = { rpc: vi.fn() };
      await expect(
        publicApiService.createApiKey({ name: 'Chave Sem Escopo', scopes: [] }, mockClient),
      ).rejects.toThrow('escopo');
      expect(mockClient.rpc).not.toHaveBeenCalled();
    });

    it('should_call_create_api_key_rpc_and_return_plain_key_when_valid', async () => {
      // Arrange
      const created = {
        id: 'key-new',
        tenant_id: tenantId,
        name: 'Integração CRM',
        key_prefix: 'smg_live_1234567',
        plain_key: 'smg_live_1234567890abcdef',
        scopes: ['customers:read'],
        expires_at: null,
        created_at: '2026-12-10T04:10:00Z',
      };
      const mockClient: any = {
        rpc: vi.fn().mockResolvedValue({ data: [created], error: null }),
      };

      // Act
      const result = await publicApiService.createApiKey(
        { name: '  Integração CRM  ', scopes: ['customers:read'] },
        mockClient,
      );

      // Assert
      expect(mockClient.rpc).toHaveBeenCalledWith('create_api_key', {
        p_name: 'Integração CRM',
        p_scopes: ['customers:read'],
        p_expires_at: null,
      });
      expect(result.plain_key).toBe('smg_live_1234567890abcdef');
    });

    it('should_call_revoke_api_key_rpc_when_revoking_key', async () => {
      const mockClient: any = {
        rpc: vi.fn().mockResolvedValue({ data: true, error: null }),
      };

      const revoked = await publicApiService.revokeApiKey('key-1', mockClient);

      expect(mockClient.rpc).toHaveBeenCalledWith('revoke_api_key', { p_key_id: 'key-1' });
      expect(revoked).toBe(true);
    });
  });

  describe('Webhook Subscriptions & Deliveries', () => {
    it('should_block_webhook_creation_before_db_call_when_ssrf_url', async () => {
      const mockClient: any = { from: vi.fn() };

      await expect(
        publicApiService.createWebhookSubscription(
          {
            tenantId,
            url: 'https://127.0.0.1:8080/hook',
            events: ['appointment.created'],
          },
          mockClient,
        ),
      ).rejects.toThrow('anti-SSRF');

      expect(mockClient.from).not.toHaveBeenCalled();
    });

    it('should_insert_webhook_subscription_with_generated_secret_when_valid', async () => {
      // Arrange
      const inserted = {
        id: 'wh-1',
        tenant_id: tenantId,
        url: 'https://api.parceiro.com.br/webhooks',
        secret: 'whsec_generated',
        events: ['comanda.closed'],
        is_active: true,
        created_at: '2026-12-10T04:20:00Z',
        updated_at: '2026-12-10T04:20:00Z',
      };
      const mockQueryBuilder: any = {
        insert: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: inserted, error: null }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQueryBuilder) };

      // Act
      const result = await publicApiService.createWebhookSubscription(
        {
          tenantId,
          url: 'https://api.parceiro.com.br/webhooks',
          events: ['comanda.closed'],
        },
        mockClient,
      );

      // Assert
      expect(mockClient.from).toHaveBeenCalledWith('webhook_subscriptions');
      expect(mockQueryBuilder.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          tenant_id: tenantId,
          url: 'https://api.parceiro.com.br/webhooks',
          events: ['comanda.closed'],
          is_active: true,
          secret: expect.stringMatching(/^whsec_[0-9a-f]{48}$/),
        }),
      );
      expect(result.id).toBe('wh-1');
    });

    it('should_list_webhook_deliveries_filtered_by_tenant_and_subscription', async () => {
      const mockQueryBuilder: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQueryBuilder) };

      await publicApiService.listWebhookDeliveries(tenantId, 'wh-1', 25, mockClient);

      expect(mockClient.from).toHaveBeenCalledWith('webhook_deliveries');
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('tenant_id', tenantId);
      expect(mockQueryBuilder.eq).toHaveBeenCalledWith('subscription_id', 'wh-1');
      expect(mockQueryBuilder.limit).toHaveBeenCalledWith(25);
    });
  });
});
