import { describe, it, expect } from 'vitest';
import {
  buildSelectableTimeSlots,
  calculateBarberOccupancyStats,
  getAppointmentEndLabel,
  getComandaStatusDisplay,
  getDecimalTimeLabel,
  getOriginLabel,
  getShortNotes,
  getStaffDaySchedule,
  getTimelinePercent,
  hasCustomWorkingHours,
  isHiddenFromScheduleMissingError,
  mergeStaffSchedulePreservingProfile,
  SCHEDULE_GRID_SLOT_MINUTES,
  SCHEDULE_START_HOUR,
  validateAppointmentAgainstWorkingHours,
} from './scheduleHelpers';

describe('pages/schedule/scheduleHelpers (UXQ-007 #397)', () => {
  it('should_format_decimal_times_and_timeline_percentages', () => {
    expect(getDecimalTimeLabel(9.5)).toBe('09:30');
    expect(getAppointmentEndLabel({ start: 10, duration: 0.75 })).toBe('10:45');
    expect(getTimelinePercent(SCHEDULE_START_HOUR)).toBe(0);
    expect(getTimelinePercent(24)).toBe(100);
  });

  it('should_map_origin_and_comanda_status_labels', () => {
    expect(getOriginLabel('kiosk', 'totem', false)).toBe('Totem');
    expect(getOriginLabel('kiosk', 'qr', false)).toBe('QR');
    expect(getOriginLabel('web', 'whatsapp', false)).toBe('WhatsApp');
    expect(getComandaStatusDisplay('open', false).label).toBe('Aberta');
    expect(getComandaStatusDisplay('paid', false).label).toBe('Paga');
    expect(getComandaStatusDisplay(null, false).label).toBe('Sem comanda');
  });

  it('should_truncate_long_notes_and_detect_missing_column_error', () => {
    expect(getShortNotes('curto')).toBe('curto');
    expect(getShortNotes('a'.repeat(80)).endsWith('...')).toBe(true);
    expect(isHiddenFromScheduleMissingError({ code: '42703', message: 'column hidden_from_schedule does not exist' })).toBe(true);
    expect(isHiddenFromScheduleMissingError({ code: '23505', message: 'duplicate' })).toBe(false);
  });

  it('should_calculate_booked_available_slots_and_occupancy_when_no_blocks', () => {
    expect(calculateBarberOccupancyStats({ bookedCount: 3 })).toEqual({
      count: 3,
      availableSlots: 7,
      effectiveCapacity: 10,
      occupancy: 30,
    });
    expect(calculateBarberOccupancyStats({ bookedCount: 12 })).toEqual({
      count: 12,
      availableSlots: 0,
      effectiveCapacity: 10,
      occupancy: 100,
    });
  });

  it('should_deduct_blocked_hours_and_full_day_blocks_from_available_slots', () => {
    expect(
      calculateBarberOccupancyStats({
        bookedCount: 4,
        blocks: [{ block_type: 'time_range', start_time: '12:00', end_time: '14:00' }],
      }),
    ).toEqual({
      count: 4,
      availableSlots: 4,
      effectiveCapacity: 8,
      occupancy: 50,
    });

    expect(
      calculateBarberOccupancyStats({
        bookedCount: 0,
        blocks: [{ block_type: 'full_day', start_time: null, end_time: null }],
      }),
    ).toEqual({
      count: 0,
      availableSlots: 0,
      effectiveCapacity: 0,
      occupancy: 0,
    });
  });

  it('should_ignore_profile_key_when_detecting_custom_working_hours_and_preserve_profile_on_merge', () => {
    const profileOnly = { _profile: { cpf: '12345678900', show_in_calendar: true } };
    expect(hasCustomWorkingHours(profileOnly)).toBe(false);
    expect(
      hasCustomWorkingHours({
        ...profileOnly,
        thursday: { open: '10:00', close: '19:00', break_start: '13:00', break_end: '14:00' },
      }),
    ).toBe(true);

    const merged = mergeStaffSchedulePreservingProfile(profileOnly, {
      thursday: { open: '10:00', close: '19:00', break_start: null, break_end: null },
    });
    expect(merged?._profile?.cpf).toBe('12345678900');
    expect(merged?.thursday?.open).toBe('10:00');

    const reset = mergeStaffSchedulePreservingProfile(merged, null);
    expect(reset?._profile?.cpf).toBe('12345678900');
    expect(hasCustomWorkingHours(reset)).toBe(false);
  });

  it('should_block_appointments_outside_individual_working_hours_break_or_day_off', () => {
    // 2026-12-10 is Thursday
    const heronHours = {
      thursday: { open: '10:00', close: '19:00', break_start: '13:00', break_end: '14:00' },
      sunday: null,
    };

    const beforeShift = validateAppointmentAgainstWorkingHours({
      staffName: 'Heron',
      workingHours: heronHours,
      dateKey: '2026-12-10',
      startHour: 8,
      durationHours: 1,
    });
    expect(beforeShift.allowed).toBe(false);
    expect(beforeShift.reason).toContain('10:00');

    const duringBreak = validateAppointmentAgainstWorkingHours({
      staffName: 'Heron',
      workingHours: heronHours,
      dateKey: '2026-12-10',
      startHour: 13,
      durationHours: 0.5,
    });
    expect(duringBreak.allowed).toBe(false);
    expect(duringBreak.reason).toContain('intervalo');

    const insideShift = validateAppointmentAgainstWorkingHours({
      staffName: 'Heron',
      workingHours: heronHours,
      dateKey: '2026-12-10',
      startHour: 10,
      durationHours: 1,
    });
    expect(insideShift.allowed).toBe(true);

    // 2026-12-13 is Sunday (day off)
    const dayOff = validateAppointmentAgainstWorkingHours({
      staffName: 'Heron',
      workingHours: heronHours,
      dateKey: '2026-12-13',
      startHour: 11,
      durationHours: 1,
    });
    expect(dayOff.allowed).toBe(false);
    expect(dayOff.reason).toContain('folga');

    // Individual shift capacity: 10:00-19:00 minus 1h break = 8 slots
    expect(getStaffDaySchedule(heronHours, '2026-12-10').openHour).toBe(10);
    expect(
      calculateBarberOccupancyStats({
        bookedCount: 2,
        workingHours: heronHours,
        dateKey: '2026-12-10',
      }),
    ).toEqual({
      count: 2,
      availableSlots: 6,
      effectiveCapacity: 8,
      occupancy: 25,
    });
  });

  it('should_generate_5_minute_selectable_slots_including_40m_boundaries_and_format_without_60_minutes', () => {
    const slots = buildSelectableTimeSlots();
    const labels = slots.map((slot) => getDecimalTimeLabel(slot));

    expect(labels[0]).toBe('07:00');
    expect(labels[1]).toBe('07:05');
    expect(labels).toContain('09:40');
    expect(labels).toContain('10:20');
    expect(labels[labels.length - 1]).toBe('23:55');
    expect(getDecimalTimeLabel(9 + 59.9 / 60)).toBe('10:00');

    const gridSlots = buildSelectableTimeSlots(SCHEDULE_START_HOUR, 24, SCHEDULE_GRID_SLOT_MINUTES);
    const gridLabels = gridSlots.map((slot) => getDecimalTimeLabel(slot));
    expect(SCHEDULE_GRID_SLOT_MINUTES).toBe(10);
    expect(gridLabels.slice(0, 7)).toEqual(['07:00', '07:10', '07:20', '07:30', '07:40', '07:50', '08:00']);
    expect(gridLabels[gridLabels.length - 1]).toBe('23:50');
  });
});
