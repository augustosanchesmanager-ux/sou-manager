/**
 * recurringScheduleService.ts
 * Serviço de infraestrutura para persistência e gestão de agendamentos recorrentes (Cadeira Cativa / Horário Fixo).
 * Localizado em src/modules/ para respeitar as regras do Architecture Guard.
 */

import { getClientForTable } from '../../../services/supabaseClient';
import type { Client, PreferredFrequency } from '../../../domain/client/types';
import { findClientByCanonicalPhone, getCanonicalBrPhone } from '../../lib/utils/phone';
import {
  DEFAULT_FIXED_EXPIRATION_HOURS,
  parseFixedScheduleMeta,
  serializeFixedScheduleMeta,
  type FixedClientInput,
  type FixedOccurrenceCandidate,
} from '../../utils/fixedScheduleEngine';

export interface CativaAppointmentInsertRow {
  tenant_id: string;
  client_id?: string | null;
  client_name: string;
  client_phone?: string | null;
  staff_id?: string | null;
  staff_name?: string | null;
  service_id?: string | null;
  service_name?: string | null;
  service_ids?: string[] | null;
  service_names?: string[] | null;
  start_time: string;
  end_time: string;
  duration: number;
  total_price?: number;
  price?: number;
  status: 'pending' | 'confirmed' | string;
  is_recurring: boolean;
  notes?: string;
}

const MANAGER_ROLES = new Set(['owner', 'admin', 'manager', 'receptionist', 'super_admin']);

export function canManageFixedSchedules(role?: string | null): boolean {
  if (!role) return false;
  return MANAGER_ROLES.has(role.toLowerCase());
}

export function assertCanManageFixedSchedules(role?: string | null): void {
  if (!canManageFixedSchedules(role)) {
    throw new Error('Permissão insuficiente: apenas Dono, Admin, Gerente ou Recepção podem gerenciar horários fixos e perfis.');
  }
}

const EXPIRATION_STORAGE_PREFIX = 'smg.fixed_schedule.expiration_hours';

export function getFixedExpirationHours(tenantId: string | null | undefined): number {
  if (!tenantId || typeof window === 'undefined') return DEFAULT_FIXED_EXPIRATION_HOURS;
  try {
    const raw = window.localStorage.getItem(`${EXPIRATION_STORAGE_PREFIX}.${tenantId}`);
    if (!raw) return DEFAULT_FIXED_EXPIRATION_HOURS;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 168
      ? parsed
      : DEFAULT_FIXED_EXPIRATION_HOURS;
  } catch {
    return DEFAULT_FIXED_EXPIRATION_HOURS;
  }
}

export function setFixedExpirationHours(
  tenantId: string | null | undefined,
  hours: number,
  userRole?: string | null
): number {
  assertCanManageFixedSchedules(userRole);
  const clamped = Math.max(1, Math.min(168, Math.round(hours)));
  if (tenantId && typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(`${EXPIRATION_STORAGE_PREFIX}.${tenantId}`, String(clamped));
    } catch {
      // ignore storage quota errors
    }
  }
  return clamped;
}

export interface SaveFixedScheduleInput {
  client: FixedClientInput;
  frequency: PreferredFrequency | null;
  weekday: number | null;
  time: string | null;
  staffId: string | null;
  serviceId: string | null;
  isActive: boolean;
  anchorDate?: string | null;
}

export interface UpdateClientProfileSafeInput {
  name: string;
  phone: string;
  notes?: string;
  fixedSchedule?: {
    frequency: PreferredFrequency | null;
    weekday: number | null;
    time: string | null;
    staffId: string | null;
    serviceId: string | null;
    isActive: boolean;
    anchorDate?: string | null;
  };
}

export const recurringScheduleService = {
  /**
   * 1. Insere em lote as datas futuras projetadas da série da Cadeira Cativa.
   */
  async insertProjectedAppointments(
    rows: CativaAppointmentInsertRow[],
    appSlug: any = 'barber'
  ): Promise<void> {
    if (!rows || rows.length === 0) return;

    const client = getClientForTable('appointments', appSlug);
    const { error } = await client.from('appointments').insert(rows as any);

    if (error) {
      console.error('[SMG][RECURRING_SCHEDULE] Erro ao inserir projeção de agendamentos:', error);
      throw new Error(`Erro ao salvar datas da cadeira cativa: ${error.message}`);
    }
  },

  /**
   * 2. Confirma a presença da semana para um agendamento de Cadeira Cativa (status -> 'confirmed').
   */
  async confirmCativaAppointment(
    tenantId: string,
    appointmentId: string,
    appSlug: any = 'barber'
  ): Promise<boolean> {
    if (!tenantId || !appointmentId) return false;

    const client = getClientForTable('appointments', appSlug);
    const { error } = await client
      .from('appointments')
      .update({
        status: 'confirmed',
        notes: 'Horário Fixo Confirmado',
      })
      .eq('id', appointmentId)
      .eq('tenant_id', tenantId);

    if (error) {
      console.error('[SMG][RECURRING_SCHEDULE] Erro ao confirmar cadeira cativa:', error);
      return false;
    }
    return true;
  },

  /**
   * 3. Libera o horário da semana sem cancelar as demais semanas da série (status -> 'cancelled').
   */
  async releaseCativaAppointment(
    tenantId: string,
    appointmentId: string,
    reason: string = 'Liberado pelo cliente nesta semana',
    appSlug: any = 'barber'
  ): Promise<boolean> {
    if (!tenantId || !appointmentId) return false;

    const client = getClientForTable('appointments', appSlug);
    const { error } = await client
      .from('appointments')
      .update({
        status: 'cancelled',
        cancellation_reason: reason,
        cancellation_type: 'client_request',
        cancelled_at: new Date().toISOString(),
      })
      .eq('id', appointmentId)
      .eq('tenant_id', tenantId);

    if (error) {
      console.error('[SMG][RECURRING_SCHEDULE] Erro ao liberar horário da semana:', error);
      return false;
    }
    return true;
  },

  /**
   * 4. Gera em lote os pré-agendamentos pendentes da semana escolhida (Etapa 1).
   */
  async generateWeekFixedAppointments(
    tenantId: string,
    candidates: FixedOccurrenceCandidate[],
    servicesLookup: Map<string, { id: string; name: string; price?: number; duration?: number }>,
    userRole?: string | null,
    appSlug: any = 'barber'
  ): Promise<number> {
    assertCanManageFixedSchedules(userRole);
    if (!tenantId) throw new Error('Tenant inválido para geração de horários fixos.');
    if (!candidates || candidates.length === 0) return 0;

    const rows: CativaAppointmentInsertRow[] = candidates.map((c) => {
      const svc = c.entry.serviceId ? servicesLookup.get(c.entry.serviceId) : undefined;
      const price = svc?.price ?? 0;
      const duration = svc?.duration && svc.duration > 0 ? svc.duration : c.entry.durationMinutes;

      return {
        tenant_id: tenantId,
        client_id: c.entry.clientId,
        client_name: c.entry.clientName,
        client_phone: c.entry.clientPhone || null,
        staff_id: c.entry.staffId,
        staff_name: c.entry.staffName,
        service_id: svc?.id ?? c.entry.serviceId ?? null,
        service_name: svc?.name ?? c.entry.serviceName,
        service_ids: svc?.id ? [svc.id] : null,
        service_names: svc?.name ? [svc.name] : null,
        start_time: c.startIso,
        end_time: c.endIso,
        duration,
        total_price: price,
        price,
        status: 'pending',
        is_recurring: true,
        notes: 'Horário Fixo (A Confirmar)',
      };
    });

    await this.insertProjectedAppointments(rows, appSlug);
    return rows.length;
  },

  /**
   * 5. Expira em lote pendentes vencidos de acordo com o prazo da barbearia.
   */
  async expireOverduePendingFixedAppointments(
    tenantId: string,
    appointmentIds: string[],
    userRole?: string | null,
    appSlug: any = 'barber'
  ): Promise<number> {
    assertCanManageFixedSchedules(userRole);
    if (!tenantId) throw new Error('Tenant inválido.');
    if (!appointmentIds || appointmentIds.length === 0) return 0;

    const client = getClientForTable('appointments', appSlug);
    const { error } = await client
      .from('appointments')
      .update({
        status: 'cancelled',
        cancellation_reason: 'Expirado automaticamente por falta de confirmação no prazo',
        cancellation_type: 'expired',
        cancelled_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId)
      .eq('is_recurring', true)
      .eq('status', 'pending')
      .in('id', appointmentIds);

    if (error) {
      console.error('[SMG][RECURRING_SCHEDULE] Erro ao expirar pendentes vencidos:', error);
      throw new Error(`Erro ao expirar pendentes vencidos: ${error.message}`);
    }
    return appointmentIds.length;
  },

  /**
   * 6. Cria, edita, pausa ou encerra um horário fixo na ficha do cliente (zero migration).
   */
  async saveClientFixedSchedule(
    tenantId: string,
    input: SaveFixedScheduleInput,
    userRole?: string | null
  ): Promise<FixedClientInput> {
    assertCanManageFixedSchedules(userRole);
    if (!tenantId || !input.client?.id) {
      throw new Error('Tenant e cliente são obrigatórios.');
    }

    const existingMeta = parseFixedScheduleMeta(input.client.booking_preferences);
    const anchorDate =
      input.anchorDate !== undefined
        ? input.anchorDate
        : existingMeta.anchorDate || new Date().toISOString().slice(0, 10);

    const nextBookingPreferences = input.frequency
      ? serializeFixedScheduleMeta(input.client.booking_preferences, {
          serviceId: input.serviceId,
          isActive: input.isActive,
          anchorDate,
        })
      : serializeFixedScheduleMeta(input.client.booking_preferences, {
          serviceId: null,
          isActive: false,
          anchorDate: null,
        });

    const payload = {
      preferred_frequency: input.frequency,
      preferred_weekday: input.weekday,
      preferred_time: input.time,
      preferred_staff_id: input.staffId,
      booking_preferences: nextBookingPreferences,
    };

    const db = getClientForTable('clients', 'barber');
    const { error } = await db
      .from('clients')
      .update(payload as any)
      .eq('id', input.client.id)
      .eq('tenant_id', tenantId);

    if (error) {
      throw new Error(`Erro ao salvar horário fixo: ${error.message}`);
    }
    return {
      ...input.client,
      ...payload,
    };
  },

  /**
   * 7. Atualiza dados cadastrais do cliente (Editar perfil) com validação de telefone único no tenant.
   */
  async updateClientProfileSafe(
    tenantId: string,
    client: Client,
    updates: UpdateClientProfileSafeInput,
    tenantClients: Client[],
    userRole?: string | null
  ): Promise<Client> {
    assertCanManageFixedSchedules(userRole);
    if (!tenantId || !client?.id) {
      throw new Error('Tenant e cliente são obrigatórios.');
    }

    const trimmedName = updates.name.trim();
    if (trimmedName.length < 2) {
      throw new Error('Informe um nome válido para o cliente.');
    }

    const rawPhone = updates.phone.trim();
    const canonical = getCanonicalBrPhone(rawPhone);
    if (!canonical) {
      throw new Error('Informe um telefone/WhatsApp válido com DDD (10 ou 11 dígitos).');
    }

    const otherClients = tenantClients.filter((c) => c.id !== client.id);
    const duplicate = findClientByCanonicalPhone(otherClients, rawPhone);
    if (duplicate) {
      throw new Error(`Já existe outro cliente cadastrado com este WhatsApp (${duplicate.name}).`);
    }

    const payload: Record<string, unknown> = {
      name: trimmedName,
      phone: canonical,
      notes: updates.notes ?? client.notes ?? '',
    };

    if (updates.fixedSchedule) {
      const existingMeta = parseFixedScheduleMeta(client.booking_preferences);
      const anchorDate =
        updates.fixedSchedule.anchorDate !== undefined
          ? updates.fixedSchedule.anchorDate
          : existingMeta.anchorDate || new Date().toISOString().slice(0, 10);

      payload.preferred_frequency = updates.fixedSchedule.frequency;
      payload.preferred_weekday = updates.fixedSchedule.weekday;
      payload.preferred_time = updates.fixedSchedule.time;
      payload.preferred_staff_id = updates.fixedSchedule.staffId;
      payload.booking_preferences = updates.fixedSchedule.frequency
        ? serializeFixedScheduleMeta(client.booking_preferences, {
            serviceId: updates.fixedSchedule.serviceId,
            isActive: updates.fixedSchedule.isActive,
            anchorDate,
          })
        : serializeFixedScheduleMeta(client.booking_preferences, {
            serviceId: null,
            isActive: false,
            anchorDate: null,
          });
    }

    const db = getClientForTable('clients', 'barber');
    const { error } = await db
      .from('clients')
      .update(payload as any)
      .eq('id', client.id)
      .eq('tenant_id', tenantId);

    if (error) {
      throw new Error(`Erro ao atualizar perfil do cliente: ${error.message}`);
    }
    return {
      ...client,
      ...payload,
    } as Client;
  },
};
