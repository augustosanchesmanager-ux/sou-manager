import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from './supabaseClient';

export type WhatsAppAgentTone = 'friendly' | 'professional' | 'casual';
export type WhatsAppQuotaAlertLevel = 'normal' | 'warning' | 'exceeded';

export interface WhatsAppAgentConfig {
  id?: string;
  tenant_id: string;
  enabled: boolean;
  agent_name: string;
  tone: WhatsAppAgentTone;
  custom_instructions: string;
  handoff_pause_minutes: number;
  debounce_seconds: number;
  daily_ai_limit: number;
  monthly_ai_limit: number;
  out_of_hours_only: boolean;
  timezone: string;
  updated_at?: string;
}

export interface WhatsAppAgentConfigInput {
  enabled: boolean;
  agent_name: string;
  tone: WhatsAppAgentTone;
  custom_instructions: string;
  handoff_pause_minutes: number;
  out_of_hours_only: boolean;
}

export interface WhatsAppAiQuotaSummary {
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;
  timezone: string;
  schemaUnavailable?: boolean;
}

export interface WhatsAppQuotaMeterState {
  used: number;
  limit: number;
  percentage: number;
  clampedPercentage: number;
  level: WhatsAppQuotaAlertLevel;
}

export interface WhatsAppAgentConfigValidationResult {
  valid: boolean;
  errors: Partial<Record<keyof WhatsAppAgentConfigInput, string>>;
}

export const MIN_HANDOFF_PAUSE_MINUTES = 15;
export const MAX_HANDOFF_PAUSE_MINUTES = 1440;
export const MAX_AGENT_NAME_LENGTH = 60;
export const MAX_CUSTOM_INSTRUCTIONS_LENGTH = 3000;
export const QUOTA_WARNING_THRESHOLD_PERCENT = 80;

export const DEFAULT_WHATSAPP_AGENT_CONFIG: Omit<WhatsAppAgentConfig, 'tenant_id'> = {
  enabled: false,
  agent_name: 'Assistente',
  tone: 'friendly',
  custom_instructions: '',
  handoff_pause_minutes: 60,
  debounce_seconds: 6,
  daily_ai_limit: 150,
  monthly_ai_limit: 3000,
  out_of_hours_only: false,
  timezone: 'America/Sao_Paulo',
};

const VALID_TONES = new Set<WhatsAppAgentTone>(['friendly', 'professional', 'casual']);

export function validateWhatsAppAgentConfigInput(
  input: WhatsAppAgentConfigInput,
): WhatsAppAgentConfigValidationResult {
  const errors: Partial<Record<keyof WhatsAppAgentConfigInput, string>> = {};
  const trimmedName = String(input.agent_name || '').trim();
  const instructions = String(input.custom_instructions || '');
  const pauseMinutes = Number(input.handoff_pause_minutes);

  if (!trimmedName) {
    errors.agent_name = 'Informe o nome do assistente.';
  } else if (trimmedName.length > MAX_AGENT_NAME_LENGTH) {
    errors.agent_name = `O nome deve ter no máximo ${MAX_AGENT_NAME_LENGTH} caracteres.`;
  }

  if (!VALID_TONES.has(input.tone)) {
    errors.tone = 'Selecione um tom de voz válido.';
  }

  if (
    !Number.isInteger(pauseMinutes) ||
    pauseMinutes < MIN_HANDOFF_PAUSE_MINUTES ||
    pauseMinutes > MAX_HANDOFF_PAUSE_MINUTES
  ) {
    errors.handoff_pause_minutes = `Informe um valor inteiro entre ${MIN_HANDOFF_PAUSE_MINUTES} e ${MAX_HANDOFF_PAUSE_MINUTES} minutos.`;
  }

  if (instructions.length > MAX_CUSTOM_INSTRUCTIONS_LENGTH) {
    errors.custom_instructions = `As instruções não podem exceder ${MAX_CUSTOM_INSTRUCTIONS_LENGTH} caracteres.`;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function computeQuotaMeterState(used: number, limit: number): WhatsAppQuotaMeterState {
  const safeUsed = Math.max(0, Math.floor(Number.isFinite(used) ? used : 0));
  const safeLimit = Math.max(0, Math.floor(Number.isFinite(limit) ? limit : 0));

  if (safeLimit === 0) {
    return {
      used: safeUsed,
      limit: 0,
      percentage: 100,
      clampedPercentage: 100,
      level: 'exceeded',
    };
  }

  const rawPct = Math.round((safeUsed / safeLimit) * 100);
  const clampedPercentage = Math.min(100, Math.max(0, rawPct));
  const level: WhatsAppQuotaAlertLevel =
    safeUsed >= safeLimit
      ? 'exceeded'
      : rawPct >= QUOTA_WARNING_THRESHOLD_PERCENT
        ? 'warning'
        : 'normal';

  return {
    used: safeUsed,
    limit: safeLimit,
    percentage: rawPct,
    clampedPercentage,
    level,
  };
}

export function resolveOverallQuotaAlertLevel(
  daily: WhatsAppQuotaMeterState,
  monthly: WhatsAppQuotaMeterState,
): WhatsAppQuotaAlertLevel {
  if (daily.level === 'exceeded' || monthly.level === 'exceeded') return 'exceeded';
  if (daily.level === 'warning' || monthly.level === 'warning') return 'warning';
  return 'normal';
}

const CONFIG_COLUMNS =
  'id, tenant_id, enabled, agent_name, tone, custom_instructions, handoff_pause_minutes, debounce_seconds, daily_ai_limit, monthly_ai_limit, out_of_hours_only, timezone, updated_at';

export const whatsappAgentConfigService = {
  async getConfig(
    tenantId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<{ config: WhatsAppAgentConfig; exists: boolean; schemaUnavailable: boolean }> {
    if (!tenantId?.trim()) {
      throw new Error('tenantId é obrigatório para consultar a configuração do Agente IA.');
    }

    const cleanTenantId = tenantId.trim();
    const { data, error } = await client
      .from('whatsapp_agent_configs')
      .select(CONFIG_COLUMNS)
      .eq('tenant_id', cleanTenantId)
      .maybeSingle();

    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return {
          config: { tenant_id: cleanTenantId, ...DEFAULT_WHATSAPP_AGENT_CONFIG },
          exists: false,
          schemaUnavailable: true,
        };
      }
      throw error;
    }

    if (!data) {
      return {
        config: { tenant_id: cleanTenantId, ...DEFAULT_WHATSAPP_AGENT_CONFIG },
        exists: false,
        schemaUnavailable: false,
      };
    }

    return {
      config: data as WhatsAppAgentConfig,
      exists: true,
      schemaUnavailable: false,
    };
  },

  async saveConfig(
    tenantId: string,
    input: WhatsAppAgentConfigInput,
    client: SupabaseClient = defaultSupabase,
  ): Promise<WhatsAppAgentConfig> {
    if (!tenantId?.trim()) {
      throw new Error('tenantId é obrigatório para salvar a configuração do Agente IA.');
    }

    const validation = validateWhatsAppAgentConfigInput(input);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Dados de configuração inválidos.';
      throw new Error(firstError);
    }

    const payload = {
      tenant_id: tenantId.trim(),
      enabled: Boolean(input.enabled),
      agent_name: input.agent_name.trim(),
      tone: input.tone,
      custom_instructions: input.custom_instructions.trim(),
      handoff_pause_minutes: Math.round(input.handoff_pause_minutes),
      out_of_hours_only: Boolean(input.out_of_hours_only),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await client
      .from('whatsapp_agent_configs')
      .upsert(payload, { onConflict: 'tenant_id' })
      .select(CONFIG_COLUMNS)
      .single();

    if (error) throw error;
    return data as WhatsAppAgentConfig;
  },

  async getQuotaSummary(
    client: SupabaseClient = defaultSupabase,
  ): Promise<WhatsAppAiQuotaSummary> {
    const { data, error } = await client.rpc('get_whatsapp_ai_quota_usage');

    if (error) {
      if (error.code === '42883' || error.code === 'PGRST202' || error.code === '42P01') {
        return {
          dailyUsed: 0,
          dailyLimit: DEFAULT_WHATSAPP_AGENT_CONFIG.daily_ai_limit,
          monthlyUsed: 0,
          monthlyLimit: DEFAULT_WHATSAPP_AGENT_CONFIG.monthly_ai_limit,
          timezone: DEFAULT_WHATSAPP_AGENT_CONFIG.timezone,
          schemaUnavailable: true,
        };
      }
      throw error;
    }

    const row = (data || {}) as Record<string, unknown>;
    return {
      dailyUsed: Number(row.daily_used ?? 0),
      dailyLimit: Number(row.daily_limit ?? DEFAULT_WHATSAPP_AGENT_CONFIG.daily_ai_limit),
      monthlyUsed: Number(row.monthly_used ?? 0),
      monthlyLimit: Number(row.monthly_limit ?? DEFAULT_WHATSAPP_AGENT_CONFIG.monthly_ai_limit),
      timezone:
        typeof row.timezone === 'string' && row.timezone.trim()
          ? row.timezone.trim()
          : DEFAULT_WHATSAPP_AGENT_CONFIG.timezone,
      schemaUnavailable: false,
    };
  },

  async getOnlineBookingEnabled(
    tenantId: string,
    client: SupabaseClient = defaultSupabase,
  ): Promise<boolean> {
    if (!tenantId?.trim()) return true;
    const cleanTenantId = tenantId.trim();

    const [{ data: obs }, { data: settings }] = await Promise.all([
      client
        .from('online_booking_settings')
        .select('is_active')
        .eq('tenant_id', cleanTenantId)
        .maybeSingle(),
      client
        .from('tenant_settings')
        .select('booking_enabled')
        .eq('tenant_id', cleanTenantId)
        .maybeSingle(),
    ]);

    if (typeof obs?.is_active === 'boolean') return obs.is_active;
    if (typeof settings?.booking_enabled === 'boolean') return settings.booking_enabled;
    return false;
  },
};
