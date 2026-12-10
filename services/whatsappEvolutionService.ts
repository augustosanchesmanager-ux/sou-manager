import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from './supabaseClient';

export type WhatsAppConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface TenantWhatsAppInstance {
  id: string;
  tenant_id: string;
  instance_name: string;
  integration_type: 'WHATSAPP-BAILEYS' | 'WHATSAPP-BUSINESS';
  status: WhatsAppConnectionStatus;
  phone_number: string | null;
  profile_name: string | null;
  last_qr_code: string | null;
  last_qr_at: string | null;
  last_connected_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvolutionManagerResponse {
  ok: boolean;
  instanceName?: string;
  status?: WhatsAppConnectionStatus;
  qrCodeBase64?: string | null;
  pairingCode?: string | null;
  code?: string;
  error?: string;
  notConfigured?: boolean;
}

async function invokeManager(
  action: 'status' | 'connect' | 'refresh_qr' | 'disconnect',
  client: SupabaseClient = defaultSupabase,
): Promise<EvolutionManagerResponse> {
  const { data, error } = await client.functions.invoke('evolution-manager', {
    body: { action },
  });

  if (error) {
    const context = (error as { context?: { status?: number; json?: () => Promise<Record<string, unknown>> } })
      ?.context;
    const statusCode = context?.status;
    let payload: Record<string, unknown> | null = null;
    if (context && typeof context.json === 'function') {
      payload = await context.json().catch(() => null);
    }

    const code = typeof payload?.code === 'string' ? payload.code : undefined;
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : error.message || 'Falha ao comunicar com evolution-manager.';

    return {
      ok: false,
      code,
      error: message,
      notConfigured: statusCode === 503 || code === 'EVOLUTION_NOT_CONFIGURED',
    };
  }

  const parsed = (data || {}) as EvolutionManagerResponse;
  if (!parsed.ok) {
    return {
      ...parsed,
      ok: false,
      notConfigured: parsed.code === 'EVOLUTION_NOT_CONFIGURED',
    };
  }

  return parsed;
}

export const whatsappEvolutionService = {
  /**
   * Lê o estado persistido da instância WhatsApp do tenant (RLS SELECT-only).
   */
  async getTenantInstance(
    tenantId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<TenantWhatsAppInstance | null> {
    if (!tenantId?.trim()) {
      throw new Error('tenantId é obrigatório para consultar instância WhatsApp.');
    }

    const { data, error } = await client
      .from('tenant_whatsapp_instances')
      .select(
        'id, tenant_id, instance_name, integration_type, status, phone_number, profile_name, last_qr_code, last_qr_at, last_connected_at, last_error, created_at, updated_at',
      )
      .eq('tenant_id', tenantId.trim())
      .maybeSingle();

    if (error) {
      // Se a tabela ainda não foi migrada no ambiente, degrada sem quebrar a aba de Integrações.
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return null;
      }
      throw error;
    }

    return (data as TenantWhatsAppInstance | null) ?? null;
  },

  async checkStatus(client: SupabaseClient = defaultSupabase): Promise<EvolutionManagerResponse> {
    return invokeManager('status', client);
  },

  async connectAndGetQr(client: SupabaseClient = defaultSupabase): Promise<EvolutionManagerResponse> {
    return invokeManager('connect', client);
  },

  async refreshQr(client: SupabaseClient = defaultSupabase): Promise<EvolutionManagerResponse> {
    return invokeManager('refresh_qr', client);
  },

  async disconnect(client: SupabaseClient = defaultSupabase): Promise<EvolutionManagerResponse> {
    return invokeManager('disconnect', client);
  },
};
