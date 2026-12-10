import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from './supabaseClient';
import type {
  ApiKeyItem,
  CreateApiKeyInput,
  CreatedApiKeyResult,
  CreateWebhookSubscriptionInput,
  WebhookDeliveryItem,
  WebhookSubscriptionItem,
} from '../src/types/publicApi';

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
const NUMERIC_OR_HEX_HOST = /^(0x[0-9a-f]+|\d+)$/i;

/**
 * Validação client-side alinhada com o trigger PostgreSQL `validate_webhook_subscription_url`
 * (migration 20261209030000_bloco_c_api_rate_limit_and_webhook_ssrf.sql).
 */
export function validateWebhookUrl(rawUrl: string): { valid: boolean; error?: string; normalized?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: 'Informe a URL do endpoint de webhook.' };
  }

  if (!/^https:\/\//i.test(trimmed)) {
    return { valid: false, error: 'A URL do webhook deve usar exclusivamente o protocolo https://.' };
  }

  if (/^https:\/\/[^/?#]*@/i.test(trimmed)) {
    return { valid: false, error: 'A URL do webhook não pode conter credenciais embutidas.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'URL inválida. Verifique o formato (ex.: https://api.seudominio.com/webhooks).' };
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '').toLowerCase();
  if (
    !host ||
    BLOCKED_HOSTS.has(host) ||
    PRIVATE_OR_LOCAL_SUFFIX.test(host) ||
    PRIVATE_IPV4_PREFIX.test(host) ||
    PRIVATE_IPV6_PREFIX.test(host) ||
    NUMERIC_OR_HEX_HOST.test(host)
  ) {
    return {
      valid: false,
      error: `URL bloqueada pela política anti-SSRF (host privado, loopback ou interno: ${host || 'desconhecido'}).`,
    };
  }

  return { valid: true, normalized: trimmed };
}

/**
 * Gera um segredo HMAC criptograficamente seguro (`whsec_` + 48 chars hex).
 */
export function generateWebhookSecret(): string {
  const bytes = new Uint8Array(24);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `whsec_${hex}`;
}

export const publicApiService = {
  /**
   * Lista as API Keys do tenant (sem nunca expor `key_hash`).
   */
  async listApiKeys(
    tenantId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<ApiKeyItem[]> {
    if (!tenantId || !tenantId.trim()) {
      throw new Error('tenantId é obrigatório para listar API Keys.');
    }

    const { data, error } = await client
      .from('api_keys')
      .select('id, tenant_id, name, key_prefix, scopes, revoked_at, expires_at, last_used_at, created_at, created_by')
      .eq('tenant_id', tenantId.trim())
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[PublicApiService] Erro ao listar API Keys:', error);
      throw error;
    }

    return (data || []) as ApiKeyItem[];
  },

  /**
   * Cria uma nova API Key via RPC segura `create_api_key` (retorna `plain_key` apenas uma vez).
   */
  async createApiKey(
    input: CreateApiKeyInput,
    client: SupabaseClient = defaultSupabase,
  ): Promise<CreatedApiKeyResult> {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error('Informe um nome para identificar a chave de API.');
    }
    if (!input.scopes || input.scopes.length === 0) {
      throw new Error('Selecione ao menos um escopo de permissão para a chave.');
    }

    const { data, error } = await client.rpc('create_api_key', {
      p_name: trimmedName,
      p_scopes: input.scopes,
      p_expires_at: input.expiresAt || null,
    });

    if (error) {
      console.error('[PublicApiService] Erro ao criar API Key:', error);
      throw error;
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.plain_key) {
      throw new Error('A RPC create_api_key não retornou a chave gerada.');
    }

    return row as CreatedApiKeyResult;
  },

  /**
   * Revoga imediatamente uma API Key via RPC segura `revoke_api_key`.
   */
  async revokeApiKey(
    keyId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<boolean> {
    if (!keyId || !keyId.trim()) {
      throw new Error('keyId é obrigatório para revogar a API Key.');
    }

    const { data, error } = await client.rpc('revoke_api_key', {
      p_key_id: keyId.trim(),
    });

    if (error) {
      console.error('[PublicApiService] Erro ao revogar API Key:', error);
      throw error;
    }

    return Boolean(data);
  },

  /**
   * Lista as assinaturas de webhook cadastradas para o tenant.
   */
  async listWebhookSubscriptions(
    tenantId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WebhookSubscriptionItem[]> {
    if (!tenantId || !tenantId.trim()) {
      throw new Error('tenantId é obrigatório para listar webhooks.');
    }

    const { data, error } = await client
      .from('webhook_subscriptions')
      .select('id, tenant_id, url, secret, events, is_active, created_at, updated_at')
      .eq('tenant_id', tenantId.trim())
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[PublicApiService] Erro ao listar assinaturas de webhook:', error);
      throw error;
    }

    return (data || []) as WebhookSubscriptionItem[];
  },

  /**
   * Cadastra uma nova assinatura de webhook com validação anti-SSRF e segredo HMAC.
   */
  async createWebhookSubscription(
    input: CreateWebhookSubscriptionInput,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WebhookSubscriptionItem> {
    if (!input.tenantId || !input.tenantId.trim()) {
      throw new Error('tenantId é obrigatório para cadastrar webhook.');
    }

    const urlValidation = validateWebhookUrl(input.url);
    if (!urlValidation.valid || !urlValidation.normalized) {
      throw new Error(urlValidation.error || 'URL de webhook inválida.');
    }

    if (!input.events || input.events.length === 0) {
      throw new Error('Selecione ao menos um evento para assinar no webhook.');
    }

    const secret = input.secret?.trim() || generateWebhookSecret();

    const { data, error } = await client
      .from('webhook_subscriptions')
      .insert({
        tenant_id: input.tenantId.trim(),
        url: urlValidation.normalized,
        secret,
        events: input.events,
        is_active: true,
      })
      .select('id, tenant_id, url, secret, events, is_active, created_at, updated_at')
      .single();

    if (error) {
      console.error('[PublicApiService] Erro ao criar assinatura de webhook:', error);
      throw error;
    }

    return data as WebhookSubscriptionItem;
  },

  /**
   * Ativa ou pausa uma assinatura de webhook existente.
   */
  async toggleWebhookSubscription(
    tenantId: string,
    subscriptionId: string,
    isActive: boolean,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WebhookSubscriptionItem> {
    if (!tenantId || !subscriptionId) {
      throw new Error('tenantId e subscriptionId são obrigatórios.');
    }

    const { data, error } = await client
      .from('webhook_subscriptions')
      .update({
        is_active: isActive,
        updated_at: new Date().toISOString(),
      })
      .eq('id', subscriptionId)
      .eq('tenant_id', tenantId)
      .select('id, tenant_id, url, secret, events, is_active, created_at, updated_at')
      .single();

    if (error) {
      console.error('[PublicApiService] Erro ao atualizar status do webhook:', error);
      throw error;
    }

    return data as WebhookSubscriptionItem;
  },

  /**
   * Remove permanentemente uma assinatura de webhook do tenant.
   */
  async deleteWebhookSubscription(
    tenantId: string,
    subscriptionId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<boolean> {
    if (!tenantId || !subscriptionId) {
      throw new Error('tenantId e subscriptionId são obrigatórios.');
    }

    const { error } = await client
      .from('webhook_subscriptions')
      .delete()
      .eq('id', subscriptionId)
      .eq('tenant_id', tenantId);

    if (error) {
      console.error('[PublicApiService] Erro ao remover assinatura de webhook:', error);
      throw error;
    }

    return true;
  },

  /**
   * Lista o histórico recente de entregas de webhook (`webhook_deliveries`) do tenant.
   */
  async listWebhookDeliveries(
    tenantId: string,
    subscriptionId?: string,
    limit = 30,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WebhookDeliveryItem[]> {
    if (!tenantId || !tenantId.trim()) {
      throw new Error('tenantId é obrigatório para consultar entregas de webhook.');
    }

    let query = client
      .from('webhook_deliveries')
      .select(
        'id, subscription_id, tenant_id, event_type, payload, status, attempts, next_retry_at, response_status, response_body, delivered_at, created_at',
      )
      .eq('tenant_id', tenantId.trim());

    if (subscriptionId) {
      query = query.eq('subscription_id', subscriptionId);
    }

    const { data, error } = await query
      .order('created_at', { ascending: false })
      .limit(Math.max(1, Math.min(100, limit)));

    if (error) {
      console.error('[PublicApiService] Erro ao listar entregas de webhook:', error);
      throw error;
    }

    return (data || []) as WebhookDeliveryItem[];
  },
};
