/**
 * [SMG][UTIL] scheduleCockpitSearch
 *
 * Funções puras para o Cockpit de Atendimento na Agenda (Etapa 1):
 * - Busca tolerante a acento e nome parcial (NFD) + dígitos de telefone
 * - Seleção de próximo agendamento futuro vs último atendimento
 * - Resolução de cliente para conversas do WhatsApp
 */

import { normalizeAppointmentStatus, appointmentStatusMeta } from '../../shared/status/appointment';
import { findClientByCanonicalPhone } from '../lib/utils/phone';

export const COCKPIT_CLIENT_CACHE_TTL_MS = 90_000; // 90s para manter lista fresca no turno
export const COCKPIT_CLIENT_SAFETY_CEILING = 3_000; // Acima disso, solicitar índice server-side ao PO

export interface CockpitSearchableClient {
  id: string;
  name: string;
  phone: string;
  email?: string;
  last_visit?: string;
  last_service?: string;
}

export interface CockpitAppointmentSummary {
  id: string;
  client_id: string | null;
  client_name: string;
  client_phone: string;
  staff_id: string | null;
  staff_name: string;
  service_id: string | null;
  service_name: string;
  start_time: string;
  end_time: string;
  duration: number;
  status: string;
}

export interface CockpitClientAppointmentMatch {
  nextAppointment: CockpitAppointmentSummary | null;
  lastAppointment: CockpitAppointmentSummary | null;
}

export interface CockpitStatusBadgeInfo {
  label: string;
  tone: 'confirmed' | 'pending' | 'neutral';
}

const ACTIVE_FUTURE_STATUSES = new Set(['scheduled', 'pending', 'confirmed', 'in_progress']);
const INACTIVE_STATUSES = new Set(['cancelled', 'no_show']);

/** Normaliza texto removendo acentos (NFD), convertendo para minúsculas e removendo espaços extras. */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Extrai apenas os dígitos de um telefone ou termo de busca. */
export function normalizeSearchDigits(value: string | null | undefined): string {
  if (!value) return '';
  return value.replace(/\D/g, '');
}

/**
 * Filtra clientes do tenant por nome parcial (tolerante a acento) ou dígitos do telefone.
 * Retorna no máximo `limit` resultados, priorizando correspondência no início do nome.
 */
export function filterClientsForCockpit<T extends CockpitSearchableClient>(
  clients: readonly T[],
  query: string,
  limit = 10,
): T[] {
  const normalizedQuery = normalizeSearchText(query);
  const queryDigits = normalizeSearchDigits(query);

  if (!normalizedQuery && !queryDigits) {
    return [];
  }

  const startsWithMatches: T[] = [];
  const partialMatches: T[] = [];

  for (const client of clients) {
    const normalizedName = normalizeSearchText(client.name);
    const clientDigits = normalizeSearchDigits(client.phone);

    const matchesName = normalizedQuery.length > 0 && normalizedName.includes(normalizedQuery);
    const matchesPhone = queryDigits.length >= 2 && clientDigits.includes(queryDigits);

    if (!matchesName && !matchesPhone) {
      continue;
    }

    if (normalizedQuery && normalizedName.startsWith(normalizedQuery)) {
      startsWithMatches.push(client);
    } else {
      partialMatches.push(client);
    }

    if (startsWithMatches.length >= limit) {
      break;
    }
  }

  return [...startsWithMatches, ...partialMatches].slice(0, limit);
}

/**
 * Separa o próximo agendamento futuro (ou em atendimento) e o último atendimento
 * a partir de uma lista de agendamentos de um mesmo cliente.
 */
export function pickNextAndLastAppointment(
  appointments: readonly CockpitAppointmentSummary[],
  nowMs: number = Date.now(),
): CockpitClientAppointmentMatch {
  const futureGraceMs = nowMs - 15 * 60_000;
  let nextAppointment: CockpitAppointmentSummary | null = null;
  let nextTimeMs = Number.POSITIVE_INFINITY;

  let lastAppointment: CockpitAppointmentSummary | null = null;
  let lastTimeMs = Number.NEGATIVE_INFINITY;

  for (const apt of appointments) {
    const startMs = Date.parse(apt.start_time);
    if (Number.isNaN(startMs)) continue;

    const status = normalizeAppointmentStatus(apt.status);
    if (INACTIVE_STATUSES.has(status)) continue;

    if (ACTIVE_FUTURE_STATUSES.has(status) && startMs >= futureGraceMs) {
      if (startMs < nextTimeMs) {
        nextTimeMs = startMs;
        nextAppointment = apt;
      }
      continue;
    }

    if (status === 'completed' || startMs < nowMs) {
      if (startMs > lastTimeMs) {
        lastTimeMs = startMs;
        lastAppointment = apt;
      }
    }
  }

  return { nextAppointment, lastAppointment };
}

/** Retorna label e tom de destaque para status do próximo agendamento no cockpit. */
export function getCockpitAppointmentStatusBadge(status: string | null | undefined): CockpitStatusBadgeInfo {
  const normalized = normalizeAppointmentStatus(status);
  if (normalized === 'confirmed' || normalized === 'in_progress') {
    return {
      label: normalized === 'in_progress' ? 'Em atendimento' : 'Confirmado',
      tone: 'confirmed',
    };
  }
  if (normalized === 'scheduled' || normalized === 'pending') {
    return {
      label: 'Aguardando confirmação',
      tone: 'pending',
    };
  }
  return {
    label: appointmentStatusMeta[normalized]?.label ?? 'Agendado',
    tone: 'neutral',
  };
}

/** Resolve o cliente correspondente a uma conversa do WhatsApp por client_id ou telefone canônico. */
export function resolveClientForConversation<T extends CockpitSearchableClient>(
  clients: readonly T[],
  conversation: { client_id?: string | null; contact_phone: string },
): T | null {
  if (conversation.client_id) {
    const byId = clients.find((client) => client.id === conversation.client_id);
    if (byId) return byId;
  }

  if (!conversation.contact_phone) return null;
  return findClientByCanonicalPhone(clients, conversation.contact_phone) ?? null;
}
