import { describe, it, expect } from 'vitest';
import {
  calculateBarberOccupancyStats,
  getAppointmentEndLabel,
  getComandaStatusDisplay,
  getDecimalTimeLabel,
  getOriginLabel,
  getShortNotes,
  getTimelinePercent,
  isHiddenFromScheduleMissingError,
  SCHEDULE_START_HOUR,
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
});
