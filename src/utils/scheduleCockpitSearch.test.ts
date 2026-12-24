import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COCKPIT_CLIENT_CACHE_TTL_MS,
  COCKPIT_CLIENT_SAFETY_CEILING,
  filterClientsForCockpit,
  getCockpitAppointmentStatusBadge,
  normalizeSearchDigits,
  normalizeSearchText,
  pickNextAndLastAppointment,
  resolveClientForConversation,
  type CockpitAppointmentSummary,
  type CockpitSearchableClient,
} from './scheduleCockpitSearch';
import {
  clearCockpitClientCache,
  getCockpitClientsForTenant,
} from '../services/scheduleCockpitService';
import { clientRepository } from '../../domain/client/repository';

vi.mock('../../domain/client/repository', () => ({
  clientRepository: {
    list: vi.fn(),
  },
}));

const SAMPLE_CLIENTS: CockpitSearchableClient[] = [
  { id: 'c1', name: 'João Silva', phone: '(11) 99988-7766' },
  { id: 'c2', name: 'José Oliveira', phone: '+55 11 98877-6655' },
  { id: 'c3', name: 'Carlos Eduardo', phone: '11977665544' },
  { id: 'c4', name: 'Átila Mendes', phone: '21966554433' },
];

describe('scheduleCockpitSearch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearCockpitClientCache();
  });

  it('should_match_partial_name_and_ignore_accents_when_searching', () => {
    expect(normalizeSearchText('João')).toBe('joao');
    expect(normalizeSearchDigits('(11) 99988-7766')).toBe('11999887766');

    const byPartial = filterClientsForCockpit(SAMPLE_CLIENTS, 'joa');
    expect(byPartial.map((c) => c.id)).toEqual(['c1']);

    const byAccentless = filterClientsForCockpit(SAMPLE_CLIENTS, 'jose');
    expect(byAccentless.map((c) => c.id)).toEqual(['c2']);

    const byQueryWithAccent = filterClientsForCockpit(SAMPLE_CLIENTS, 'atila');
    expect(byQueryWithAccent.map((c) => c.id)).toEqual(['c4']);
  });

  it('should_match_partial_phone_digits_when_searching', () => {
    const byPhone = filterClientsForCockpit(SAMPLE_CLIENTS, '99988');
    expect(byPhone.map((c) => c.id)).toEqual(['c1']);

    const byFormatted = filterClientsForCockpit(SAMPLE_CLIENTS, '(11) 98877');
    expect(byFormatted.map((c) => c.id)).toEqual(['c2']);
  });

  it('should_return_empty_when_client_does_not_exist_or_query_is_blank', () => {
    expect(filterClientsForCockpit(SAMPLE_CLIENTS, 'Cliente Inexistente')).toEqual([]);
    expect(filterClientsForCockpit(SAMPLE_CLIENTS, '   ')).toEqual([]);
  });

  it('should_pick_next_future_appointment_and_last_visit_separately', () => {
    const nowMs = Date.parse('2026-12-24T12:00:00.000Z');
    const appointments: CockpitAppointmentSummary[] = [
      {
        id: 'apt-past',
        client_id: 'c1',
        client_name: 'João Silva',
        client_phone: '11999887766',
        staff_id: 's1',
        staff_name: 'Marcos',
        service_id: 'srv1',
        service_name: 'Corte',
        start_time: '2026-12-10T14:00:00.000Z',
        end_time: '2026-12-10T14:30:00.000Z',
        duration: 30,
        status: 'completed',
      },
      {
        id: 'apt-next',
        client_id: 'c1',
        client_name: 'João Silva',
        client_phone: '11999887766',
        staff_id: 's1',
        staff_name: 'Marcos',
        service_id: 'srv2',
        service_name: 'Corte + Barba',
        start_time: '2026-12-26T15:00:00.000Z',
        end_time: '2026-12-26T16:00:00.000Z',
        duration: 60,
        status: 'confirmed',
      },
    ];

    const result = pickNextAndLastAppointment(appointments, nowMs);
    expect(result.nextAppointment?.id).toBe('apt-next');
    expect(result.lastAppointment?.id).toBe('apt-past');
  });

  it('should_return_null_next_appointment_and_keep_last_visit_when_no_future_booking', () => {
    const nowMs = Date.parse('2026-12-24T12:00:00.000Z');
    const appointments: CockpitAppointmentSummary[] = [
      {
        id: 'apt-past-only',
        client_id: 'c2',
        client_name: 'José Oliveira',
        client_phone: '11988776655',
        staff_id: 's1',
        staff_name: 'Marcos',
        service_id: 'srv1',
        service_name: 'Barba',
        start_time: '2026-12-01T10:00:00.000Z',
        end_time: '2026-12-01T10:30:00.000Z',
        duration: 30,
        status: 'completed',
      },
    ];

    const result = pickNextAndLastAppointment(appointments, nowMs);
    expect(result.nextAppointment).toBeNull();
    expect(result.lastAppointment?.id).toBe('apt-past-only');
  });

  it('should_map_confirmed_and_awaiting_confirmation_badges', () => {
    expect(getCockpitAppointmentStatusBadge('confirmed')).toEqual({
      label: 'Confirmado',
      tone: 'confirmed',
    });
    expect(getCockpitAppointmentStatusBadge('scheduled')).toEqual({
      label: 'Aguardando confirmação',
      tone: 'pending',
    });
    expect(getCockpitAppointmentStatusBadge('pending')).toEqual({
      label: 'Aguardando confirmação',
      tone: 'pending',
    });
  });

  it('should_resolve_client_by_id_or_canonical_phone', () => {
    expect(
      resolveClientForConversation(SAMPLE_CLIENTS, {
        client_id: 'c2',
        contact_phone: '0000',
      })?.id,
    ).toBe('c2');

    expect(
      resolveClientForConversation(SAMPLE_CLIENTS, {
        client_id: null,
        contact_phone: '5511999887766',
      })?.id,
    ).toBe('c1');
  });

  it('should_cache_tenant_clients_within_ttl_and_flag_safety_ceiling', async () => {
    vi.mocked(clientRepository.list).mockResolvedValueOnce(SAMPLE_CLIENTS as never);

    const first = await getCockpitClientsForTenant('tenant-1', { nowMs: 1_000 });
    expect(first.clients).toHaveLength(4);
    expect(first.exceedsSafetyCeiling).toBe(false);

    const second = await getCockpitClientsForTenant('tenant-1', {
      nowMs: 1_000 + COCKPIT_CLIENT_CACHE_TTL_MS - 1,
    });
    expect(second.clients).toHaveLength(4);
    expect(clientRepository.list).toHaveBeenCalledTimes(1);

    const largeList = Array.from({ length: COCKPIT_CLIENT_SAFETY_CEILING }, (_, idx) => ({
      id: `c-${idx}`,
      name: `Cliente ${idx}`,
      phone: '11999999999',
    }));
    vi.mocked(clientRepository.list).mockResolvedValueOnce(largeList as never);

    const afterTtl = await getCockpitClientsForTenant('tenant-1', {
      nowMs: 1_000 + COCKPIT_CLIENT_CACHE_TTL_MS + 1,
    });
    expect(afterTtl.exceedsSafetyCeiling).toBe(true);
    expect(clientRepository.list).toHaveBeenCalledTimes(2);
  });
});
