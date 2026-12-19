const SAO_PAULO_TIMEZONE = 'America/Sao_Paulo';

export const HOLIDAY_EFFECTS_STORAGE_KEY = 'smg.seasonal.holiday.effects';

export interface SaoPauloMonthDay {
  month: number;
  day: number;
}

export interface HolidayThemeState {
  isHolidaySeason: boolean;
  holidayEffectsEnabled: boolean;
  isHolidayEffectsActive: boolean;
}

/**
 * Extracts month (1-12) and day (1-31) in America/Sao_Paulo timezone.
 */
export const getSaoPauloMonthDay = (date: Date = new Date()): SaoPauloMonthDay => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: SAO_PAULO_TIMEZONE,
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(date);
  let month = 0;
  let day = 0;

  for (const part of parts) {
    if (part.type === 'month') month = Number(part.value);
    if (part.type === 'day') day = Number(part.value);
  }

  return { month, day };
};

/**
 * Returns true during the seasonal holiday window (Dec 1 through Jan 6 in America/Sao_Paulo).
 */
export const isHolidaySeason = (date: Date = new Date()): boolean => {
  const { month, day } = getSaoPauloMonthDay(date);
  return (month === 12 && day >= 1) || (month === 1 && day <= 6);
};

const getDefaultStorage = (): Storage | null => {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
};

/**
 * Reads user preference for seasonal animated effects (defaults to true).
 */
export const getStoredHolidayEffectsPreference = (
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): boolean => {
  if (!storage) return true;
  try {
    const raw = storage.getItem(HOLIDAY_EFFECTS_STORAGE_KEY);
    if (raw === 'false' || raw === 'paused') return false;
    return true;
  } catch {
    return true;
  }
};

/**
 * Persists user preference for seasonal animated effects safely.
 */
export const setStoredHolidayEffectsPreference = (
  enabled: boolean,
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): void => {
  if (!storage) return;
  try {
    storage.setItem(HOLIDAY_EFFECTS_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
};

export const resolveHolidayThemeState = (
  date: Date = new Date(),
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): HolidayThemeState => {
  const activeSeason = isHolidaySeason(date);
  const effectsEnabled = getStoredHolidayEffectsPreference(storage);

  return {
    isHolidaySeason: activeSeason,
    holidayEffectsEnabled: effectsEnabled,
    isHolidayEffectsActive: activeSeason && effectsEnabled,
  };
};
