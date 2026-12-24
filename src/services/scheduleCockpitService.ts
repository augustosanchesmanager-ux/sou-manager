/**
 * [SMG][SERVICE] scheduleCockpitService
 *
 * Camada de dados do Cockpit de Atendimento na Agenda (Etapa 1):
 * - Cache de clientes com TTL curto (sem migration / sem martelar o Supabase)
 * - Teto de segurança para sinalizar necessidade de índice server-side ao PO
 * - Consulta em lote de próximo agendamento e último atendimento por tenant_id
 */

import { clientRepository } from '../../domain/client/repository';
import type { Client } from '../../domain/client/types';
import { getClientForTable } from '../../services/supabaseClient';
import {
  COCKPIT_CLIENT_CACHE_TTL_MS,
  COCKPIT_CLIENT_SAFETY_CEILING,
  pickNextAndLastAppointment,
  resolveClientForConversation,
  type CockpitAppointmentSummary,
  type CockpitClientAppointmentMatch,
  type CockpitSearchableClient,
} from '../utils/scheduleCockpitSearch';

interface ClientCacheEntry {
  tenantId: string;
  fetchedAt: number;
  clients: Client[];
}

let clientCache: ClientCacheEntry | null = null;

const APPOINTMENT_SUMMARY_COLUMNS =
  'id, client_id, client_name, client_phone, staff_id, staff_name, service_id, service_name, start_time, end_time, duration, status';

export function clearCockpitClientCache(): void {
  clientCache = null;
}

export async function getCockpitClientsForTenant(
  tenantId: string,
  options: { forceRefresh?: boolean; nowMs?: number } = {},
): Promise<{ clients: Client[]; exceedsSafetyCeiling: boolean }> {
  const cleanTenantId = tenantId.trim();
  if (!cleanTenantId) {
    return { clients: [], exceedsSafetyCeiling: false };
  }

  const nowMs = options.nowMs ?? Date.now();
  if (
    !options.forceRefresh &&
    clientCache &&
    clientCache.tenantId === cleanTenantId &&
    nowMs - clientCache.fetchedAt < COCKPIT_CLIENT_CACHE_TTL_MS
  ) {
    return {
      clients: clientCache.clients,
      exceedsSafetyCeiling: clientCache.clients.length >= COCKPIT_CLIENT_SAFETY_CEILING,
    };
  }

  const clients = await clientRepository.list(cleanTenantId);
  clientCache = {
    tenantId: cleanTenantId,
    fetchedAt: nowMs,
    clients,
  };

  return {
    clients,
    exceedsSafetyCeiling: clients.length >= COCKPIT_CLIENT_SAFETY_CEILING,
  };
}

/**
 * Busca em lote o próximo agendamento futuro e último atendimento para um conjunto
 * limitado de client_ids (ex: top 10 resultados da busca ou conversas do painel).
 */
export async function fetchBatchClientAppointments(
  tenantId: string,
  clientIds: readonly string[],
  nowMs: number = Date.now(),
): Promise<Record<string, CockpitClientAppointmentMatch>> {
  const cleanTenantId = tenantId.trim();
  const uniqueIds = Array.from(new Set(clientIds.map((id) => id.trim()).filter(Boolean)));
  if (!cleanTenantId || uniqueIds.length === 0) {
    return {};
  }

  const db = getClientForTable('appointments');
  const { data, error } = await db
    .from('appointments')
    .select(APPOINTMENT_SUMMARY_COLUMNS)
    .eq('tenant_id', cleanTenantId)
    .in('client_id', uniqueIds)
    .neq('status', 'cancelled')
    .order('start_time', { ascending: false })
    .limit(Math.max(50, uniqueIds.length * 10));

  if (error) {
    throw error;
  }

  const grouped: Record<string, CockpitAppointmentSummary[]> = {};
  for (const row of (data as CockpitAppointmentSummary[]) || []) {
    if (!row.client_id) continue;
    if (!grouped[row.client_id]) {
      grouped[row.client_id] = [];
    }
    grouped[row.client_id].push(row);
  }

  const result: Record<string, CockpitClientAppointmentMatch> = {};
  for (const id of uniqueIds) {
    result[id] = pickNextAndLastAppointment(grouped[id] || [], nowMs);
  }

  return result;
}

/**
 * Resolve o cliente e seu próximo agendamento futuro para uma lista de conversas
 * do WhatsApp, usando client_id ou telefone canônico.
 */
export async function resolveConversationsAppointments<T extends CockpitSearchableClient>(
  tenantId: string,
  conversations: ReadonlyArray<{ id: string; client_id: string | null; contact_phone: string }>,
  clients: readonly T[],
): Promise<Record<string, { client: T | null; nextAppointment: CockpitAppointmentSummary | null }>> {
  const resolvedClients: Record<string, T | null> = {};
  const matchedClientIds: string[] = [];

  for (const conv of conversations) {
    const client = resolveClientForConversation(clients, conv);
    resolvedClients[conv.id] = client;
    if (client?.id) {
      matchedClientIds.push(client.id);
    }
  }

  const matchesByClientId = await fetchBatchClientAppointments(tenantId, matchedClientIds);
  const output: Record<string, { client: T | null; nextAppointment: CockpitAppointmentSummary | null }> = {};

  for (const conv of conversations) {
    const client = resolvedClients[conv.id] ?? null;
    output[conv.id] = {
      client,
      nextAppointment: client ? matchesByClientId[client.id]?.nextAppointment ?? null : null,
    };
  }

  return output;
}
