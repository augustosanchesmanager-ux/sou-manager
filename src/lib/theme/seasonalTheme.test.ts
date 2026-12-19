import { describe, it, expect, beforeEach } from 'vitest';
import {
  HOLIDAY_EFFECTS_STORAGE_KEY,
  getSaoPauloMonthDay,
  getStoredHolidayEffectsPreference,
  isHolidaySeason,
  resolveHolidayThemeState,
  setStoredHolidayEffectsPreference,
} from './seasonalTheme';

const createMemoryStorage = (initial: Record<string, string> = {}) => {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
};

describe('seasonalTheme: janela natalina e preferência do usuário', () => {
  beforeEach(() => {
    // Pure helpers use injected dates and memory storage
  });

  it('should_return_false_when_date_is_november_30_in_sao_paulo', () => {
    const date = new Date('2026-12-01T02:59:59.000Z'); // 23:59:59 of Nov 30 in BRT (-03:00)

    expect(getSaoPauloMonthDay(date)).toEqual({ month: 11, day: 30 });
    expect(isHolidaySeason(date)).toBe(false);
  });

  it('should_return_true_when_date_is_december_1_in_sao_paulo', () => {
    const date = new Date('2026-12-01T03:00:00.000Z'); // 00:00:00 of Dec 1 in BRT (-03:00)

    expect(getSaoPauloMonthDay(date)).toEqual({ month: 12, day: 1 });
    expect(isHolidaySeason(date)).toBe(true);
  });

  it('should_return_true_when_date_is_christmas_day', () => {
    const date = new Date('2026-12-25T15:00:00.000Z');

    expect(isHolidaySeason(date)).toBe(true);
  });

  it('should_return_true_when_date_is_january_6_in_sao_paulo', () => {
    const date = new Date('2027-01-07T02:59:59.000Z'); // 23:59:59 of Jan 6 in BRT (-03:00)

    expect(getSaoPauloMonthDay(date)).toEqual({ month: 1, day: 6 });
    expect(isHolidaySeason(date)).toBe(true);
  });

  it('should_return_false_when_date_is_january_7_in_sao_paulo', () => {
    const date = new Date('2027-01-07T03:00:00.000Z'); // 00:00:00 of Jan 7 in BRT (-03:00)

    expect(getSaoPauloMonthDay(date)).toEqual({ month: 1, day: 7 });
    expect(isHolidaySeason(date)).toBe(false);
  });

  it('should_default_holiday_effects_preference_to_true_when_storage_is_empty', () => {
    const storage = createMemoryStorage();

    expect(getStoredHolidayEffectsPreference(storage)).toBe(true);
  });

  it('should_return_false_when_holiday_effects_preference_is_paused', () => {
    const storage = createMemoryStorage({ [HOLIDAY_EFFECTS_STORAGE_KEY]: 'false' });

    expect(getStoredHolidayEffectsPreference(storage)).toBe(false);
  });

  it('should_persist_preference_and_compute_active_effects_state', () => {
    // Arrange
    const storage = createMemoryStorage();
    const decemberDate = new Date('2026-12-19T14:00:00.000Z');

    // Act
    setStoredHolidayEffectsPreference(false, storage);
    const pausedState = resolveHolidayThemeState(decemberDate, storage);
    setStoredHolidayEffectsPreference(true, storage);
    const resumedState = resolveHolidayThemeState(decemberDate, storage);

    // Assert
    expect(pausedState).toEqual({
      isHolidaySeason: true,
      holidayEffectsEnabled: false,
      isHolidayEffectsActive: false,
    });
    expect(resumedState).toEqual({
      isHolidaySeason: true,
      holidayEffectsEnabled: true,
      isHolidayEffectsActive: true,
    });
  });

  it('should_keep_effects_inactive_outside_season_even_when_preference_is_true', () => {
    const storage = createMemoryStorage({ [HOLIDAY_EFFECTS_STORAGE_KEY]: 'true' });
    const marchDate = new Date('2026-03-15T14:00:00.000Z');

    expect(resolveHolidayThemeState(marchDate, storage)).toEqual({
      isHolidaySeason: false,
      holidayEffectsEnabled: true,
      isHolidayEffectsActive: false,
    });
  });
});
