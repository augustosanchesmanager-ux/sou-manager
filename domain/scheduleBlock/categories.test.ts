import { describe, it, expect } from 'vitest';
import {
  blockAppliesToDatePure,
  calculateDailyTeamCoverage,
  getNationalHolidaysBR,
  inferBlockCategory,
} from './categories';

describe('domain/scheduleBlock/categories', () => {
  it('should_infer_category_from_explicit_category_or_legacy_reason', () => {
    expect(inferBlockCategory({ category: 'ferias', reason: 'Qualquer' })).toBe('ferias');
    expect(inferBlockCategory({ reason: 'Feriado de Natal' })).toBe('feriado');
    expect(inferBlockCategory({ reason: 'Almoço 1h', block_type: 'time_range' })).toBe('pausa');
    expect(inferBlockCategory({ reason: 'Folga / Ausência no dia' })).toBe('folga');
    expect(inferBlockCategory({ reason: 'Reunião interna' })).toBe('reuniao');
    expect(inferBlockCategory({ reason: 'Manutenção elétrica' })).toBe('agenda_fechada');
  });

  it('should_compute_fixed_and_moveable_brazilian_holidays', () => {
    const holidays2026 = getNationalHolidaysBR(2026);
    const map = new Map(holidays2026.map((h) => [h.date, h.name]));

    expect(map.get('2026-01-01')).toBe('Confraternização Universal');
    expect(map.get('2026-04-03')).toBe('Sexta-feira Santa');
    expect(map.get('2026-06-04')).toBe('Corpus Christi');
    expect(map.get('2026-12-25')).toBe('Natal');
  });

  it('should_evaluate_weekly_multiple_weekdays_and_ignore_pending_by_default', () => {
    const block = {
      status: 'active',
      approval_status: 'approved',
      block_type: 'full_day' as const,
      start_date: '2026-12-07', // Segunda
      end_date: '2026-12-07',
      recurrence_type: 'weekly' as const,
      recurrence_weekdays: [1, 3], // Segunda e Quarta
      recurrence_until: '2026-12-31',
    };

    expect(blockAppliesToDatePure(block, '2026-12-07')).toBe(true);  // Seg
    expect(blockAppliesToDatePure(block, '2026-12-09')).toBe(true);  // Qua
    expect(blockAppliesToDatePure(block, '2026-12-10')).toBe(false); // Qui
    expect(blockAppliesToDatePure(block, '2026-12-14')).toBe(true);  // Próx Seg

    const pending = { ...block, approval_status: 'pending' as const };
    expect(blockAppliesToDatePure(pending, '2026-12-07')).toBe(false);
    expect(blockAppliesToDatePure(pending, '2026-12-07', { includePending: true })).toBe(true);
  });

  it('should_evaluate_biweekly_parity_correctly', () => {
    const biweeklyBlock = {
      status: 'active',
      approval_status: 'approved',
      block_type: 'full_day' as const,
      start_date: '2026-12-05', // Sábado semana A
      end_date: '2026-12-05',
      recurrence_type: 'biweekly' as const,
      recurrence_weekdays: [6],
      recurrence_interval_weeks: 2,
      recurrence_until: null,
    };

    expect(blockAppliesToDatePure(biweeklyBlock, '2026-12-05')).toBe(true);
    expect(blockAppliesToDatePure(biweeklyBlock, '2026-12-12')).toBe(false);
    expect(blockAppliesToDatePure(biweeklyBlock, '2026-12-19')).toBe(true);
    expect(blockAppliesToDatePure(biweeklyBlock, '2026-12-26')).toBe(false);
  });

  it('should_calculate_daily_team_coverage_and_low_coverage_warning', () => {
    const staffList = [
      { id: 's1', name: 'Carlos' },
      { id: 's2', name: 'Marcos' },
      { id: 's3', name: 'Rafael' },
    ];

    const coverage = calculateDailyTeamCoverage({
      dateKey: '2026-12-19',
      staffList,
      blocks: [
        {
          status: 'active',
          approval_status: 'approved',
          block_type: 'full_day',
          start_date: '2026-12-19',
          end_date: '2026-12-19',
          recurrence_type: 'none',
          professional_id: 's1',
        },
        {
          status: 'active',
          approval_status: 'approved',
          block_type: 'full_day',
          start_date: '2026-12-19',
          end_date: '2026-12-19',
          recurrence_type: 'none',
          professional_id: 's2',
        },
      ],
    });

    expect(coverage.availableStaffCount).toBe(1);
    expect(coverage.fullDayOffStaffIds).toEqual(['s1', 's2']);
    expect(coverage.isShopClosed).toBe(false);
    expect(coverage.lowCoverageWarning).toBe(true);
  });
});
