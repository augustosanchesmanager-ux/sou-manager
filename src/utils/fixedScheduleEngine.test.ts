import { describe, expect, it } from 'vitest';
import type { Client } from '../../domain/client/types';
import {
  buildFixedScheduleEntries,
  findOverduePendingFixedAppointments,
  matchesFrequencyForDate,
  parseFixedScheduleMeta,
  planWeekFixedGeneration,
  serializeFixedScheduleMeta,
  stripFixedScheduleMeta,
} from './fixedScheduleEngine';

const makeClient = (overrides: Partial<Client> = {}): Client => ({
  id: 'c1',
  name: 'Carlos Silva',
  email: 'carlos@example.com',
  phone: '11999998888',
  last_visit: '',
  last_service: '',
  total_spent: 0,
  status: 'active',
  avatar: '',
  birthday: '',
  preferred_frequency: 'weekly',
  preferred_weekday: 5, // Sexta
  preferred_time: '18:00',
  preferred_staff_id: 's1',
  ...overrides,
});

describe('fixedScheduleEngine', () => {
  it('should_preserve_free_text_when_serializing_and_stripping_fixed_meta', () => {
    const raw = 'Degradê na zero alta';
    const serialized = serializeFixedScheduleMeta(raw, {
      serviceId: 'srv-1',
      isActive: false,
      anchorDate: '2026-12-25',
    });

    expect(stripFixedScheduleMeta(serialized)).toBe('Degradê na zero alta');
    expect(parseFixedScheduleMeta(serialized)).toEqual({
      serviceId: 'srv-1',
      isActive: false,
      anchorDate: '2026-12-25',
    });
  });

  it('should_skip_paused_entries_and_detect_idempotency_conflict_block_and_holiday', () => {
    const clients: Client[] = [
      makeClient({ id: 'c1', name: 'Ativo OK', preferred_weekday: 2, preferred_time: '10:00' }), // Terça 2026-12-22
      makeClient({
        id: 'c2',
        name: 'Pausado',
        preferred_weekday: 2,
        preferred_time: '11:00',
        booking_preferences: serializeFixedScheduleMeta('', { isActive: false }),
      }),
      makeClient({ id: 'c3', name: 'Já Gerado', preferred_weekday: 2, preferred_time: '14:00' }),
      makeClient({ id: 'c4', name: 'Com Conflito', preferred_weekday: 3, preferred_time: '15:00' }), // Quarta 2026-12-23
      makeClient({ id: 'c5', name: 'Na Folga', preferred_weekday: 4, preferred_time: '16:00' }), // Quinta 2026-12-24
      makeClient({ id: 'c6', name: 'No Feriado', preferred_weekday: 5, preferred_time: '10:00' }), // Sexta 2026-12-25 (Natal)
    ];

    const entries = buildFixedScheduleEntries(
      clients,
      [{ id: 's1', name: 'João' }],
      [{ id: 'srv-1', name: 'Corte', duration: 45 }]
    );

    const tuesday14 = new Date(2026, 11, 22, 14, 0, 0, 0).toISOString();
    const wed15 = new Date(2026, 11, 23, 15, 0, 0, 0).toISOString();

    const plan = planWeekFixedGeneration({
      entries,
      weekStartYmd: '2026-12-21',
      appointments: [
        { id: 'a1', client_id: 'c3', staff_id: 's1', start_time: tuesday14, status: 'pending', is_recurring: true },
        { id: 'a2', client_id: 'other', staff_id: 's1', start_time: wed15, duration: 30, status: 'confirmed' },
      ],
      scheduleBlocks: [
        {
          id: 'b1',
          professional_id: 's1',
          start_date: '2026-12-24',
          end_date: '2026-12-24',
          block_type: 'full_day',
          category: 'folga',
          reason: 'Folga João',
          status: 'active',
        },
      ],
    });

    expect(plan.readyToGenerate.map((r) => r.entry.clientId)).toEqual(['c1']);
    expect(plan.alreadyGenerated.map((r) => r.entry.clientId)).toEqual(['c3']);
    expect(plan.exceptions.map((e) => ({ id: e.entry.clientId, type: e.type }))).toEqual([
      { id: 'c4', type: 'conflict' },
      { id: 'c5', type: 'staff_block' },
      { id: 'c6', type: 'holiday' },
    ]);
  });

  it('should_match_biweekly_and_monthly_frequencies_deterministically', () => {
    expect(matchesFrequencyForDate('biweekly', '2026-12-18', '2026-12-04')).toBe(true);
    expect(matchesFrequencyForDate('biweekly', '2026-12-11', '2026-12-04')).toBe(false);
    expect(matchesFrequencyForDate('monthly', '2026-12-04', '2026-11-06')).toBe(true);
    expect(matchesFrequencyForDate('monthly', '2026-12-11', '2026-11-06')).toBe(false);
  });

  it('should_find_only_overdue_pending_recurring_appointments', () => {
    const now = new Date('2026-12-24T12:00:00.000Z');
    const overdue = findOverduePendingFixedAppointments(
      [
        {
          id: 'p1',
          start_time: '2026-12-25T10:00:00.000Z', // 22h away (< 24h) => overdue
          status: 'pending',
          is_recurring: true,
        },
        {
          id: 'p2',
          start_time: '2026-12-26T15:00:00.000Z', // 51h away (> 24h) => not overdue
          status: 'pending',
          is_recurring: true,
        },
        {
          id: 'p3',
          start_time: '2026-12-25T10:00:00.000Z',
          status: 'confirmed',
          is_recurring: true,
        },
      ],
      24,
      now
    );

    expect(overdue.map((a) => a.id)).toEqual(['p1']);
  });
});
