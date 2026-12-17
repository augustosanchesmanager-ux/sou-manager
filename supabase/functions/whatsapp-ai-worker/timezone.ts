/**
 * [SMG][EDGE][WHATSAPP-AI] Timezone & Business Hours helpers (ADR-063 Subfase 2)
 *
 * Explicit tenant timezone calculations (default: America/Sao_Paulo) for
 * slot date windows, HH:MM formatting, and `out_of_hours_only` evaluation.
 * Zero Deno-only dependencies so it can be unit-tested directly in Vitest.
 */

export const DEFAULT_TENANT_TIMEZONE = 'America/Sao_Paulo';

const WEEKDAY_MAP: Record<string, { full: string; short: string; ptLabel: string }> = {
  sun: { full: 'sunday', short: 'sun', ptLabel: 'dom' },
  mon: { full: 'monday', short: 'mon', ptLabel: 'seg' },
  tue: { full: 'tuesday', short: 'tue', ptLabel: 'ter' },
  wed: { full: 'wednesday', short: 'wed', ptLabel: 'qua' },
  thu: { full: 'thursday', short: 'thu', ptLabel: 'qui' },
  fri: { full: 'friday', short: 'fri', ptLabel: 'sex' },
  sat: { full: 'saturday', short: 'sat', ptLabel: 'sáb' },
};

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  minutesSinceMidnight: number;
  dateKey: string; // YYYY-MM-DD
  weekdayKey: string; // monday..sunday
  weekdayShortKey: string; // mon..sun
  weekdayPtLabel: string; // seg..dom
}

export function resolveTenantTimezone(rawTimezone?: string | null): string {
  const candidate = String(rawTimezone || '').trim();
  if (!candidate) return DEFAULT_TENANT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TENANT_TIMEZONE;
  }
}

export function getZonedDateParts(date: Date, rawTimezone?: string | null): ZonedDateParts {
  const timezone = resolveTenantTimezone(rawTimezone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(date);
  const byType = new Map<string, string>();
  for (const part of parts) {
    byType.set(part.type, part.value);
  }

  const year = Number(byType.get('year') || '1970');
  const month = Number(byType.get('month') || '1');
  const day = Number(byType.get('day') || '1');
  const rawHour = Number(byType.get('hour') || '0');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(byType.get('minute') || '0');
  const rawWeekday = String(byType.get('weekday') || 'mon')
    .slice(0, 3)
    .toLowerCase();
  const weekday = WEEKDAY_MAP[rawWeekday] || WEEKDAY_MAP.mon;

  const dateKey = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    hour,
    minute,
    minutesSinceMidnight: hour * 60 + minute,
    dateKey,
    weekdayKey: weekday.full,
    weekdayShortKey: weekday.short,
    weekdayPtLabel: weekday.ptLabel,
  };
}

/**
 * Generates an ordered list of YYYY-MM-DD dates in the tenant timezone starting from `now`.
 */
export function getDateKeysWindowInTimezone(
  now: Date,
  rawTimezone?: string | null,
  daysCount = 3,
): Array<{ date: string; label: string }> {
  const timezone = resolveTenantTimezone(rawTimezone);
  const baseParts = getZonedDateParts(now, timezone);
  // Noon UTC anchor avoids DST boundary drift when stepping calendar days
  const anchorUtc = Date.UTC(baseParts.year, baseParts.month - 1, baseParts.day, 12, 0, 0);
  const result: Array<{ date: string; label: string }> = [];

  for (let offset = 0; offset < daysCount; offset++) {
    const targetDate = new Date(anchorUtc + offset * 86_400_000);
    const parts = getZonedDateParts(targetDate, timezone);
    const dayMonth = `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}`;
    const prefix = offset === 0 ? 'Hoje' : offset === 1 ? 'Amanhã' : parts.weekdayPtLabel;
    const label =
      offset <= 1 ? `${prefix} (${parts.weekdayPtLabel}, ${dayMonth})` : `${parts.weekdayPtLabel} (${dayMonth})`;

    result.push({ date: parts.dateKey, label });
  }

  return result;
}

export function formatTimeInTimezone(iso: string, rawTimezone?: string | null): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const timezone = resolveTenantTimezone(rawTimezone);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(parsed);
}

function parseClockMinutes(rawTime: unknown): number | null {
  if (typeof rawTime !== 'string') return null;
  const match = rawTime.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 24 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/**
 * Evaluates whether `now` falls inside the barbershop's operating hours
 * using the tenant's explicit timezone (mirrors `get_public_available_slots` schedule rules).
 */
export function isWithinBusinessHours(params: {
  schedule?: Record<string, unknown> | null;
  now: Date;
  timezone?: string | null;
  fallbackOpen?: string;
  fallbackClose?: string;
}): boolean {
  const { schedule, now, timezone, fallbackOpen = '08:00', fallbackClose = '20:00' } = params;
  const parts = getZonedDateParts(now, timezone);

  let hasEntry = false;
  let dayEntry: unknown = undefined;

  if (schedule && typeof schedule === 'object') {
    if (parts.weekdayKey in schedule) {
      hasEntry = true;
      dayEntry = schedule[parts.weekdayKey];
    } else if (parts.weekdayShortKey in schedule) {
      hasEntry = true;
      dayEntry = schedule[parts.weekdayShortKey];
    }
  }

  if (hasEntry) {
    if (dayEntry === null || dayEntry === undefined) {
      return false;
    }
    if (typeof dayEntry === 'object') {
      const obj = dayEntry as Record<string, unknown>;
      if (obj.closed === true || obj.is_open === false || obj.enabled === false) {
        return false;
      }
      const openMin = parseClockMinutes(obj.open ?? obj.start) ?? parseClockMinutes(fallbackOpen) ?? 480;
      const closeMin = parseClockMinutes(obj.close ?? obj.end) ?? parseClockMinutes(fallbackClose) ?? 1200;
      return parts.minutesSinceMidnight >= openMin && parts.minutesSinceMidnight < closeMin;
    }
  }

  const openMin = parseClockMinutes(fallbackOpen) ?? 480;
  const closeMin = parseClockMinutes(fallbackClose) ?? 1200;
  return parts.minutesSinceMidnight >= openMin && parts.minutesSinceMidnight < closeMin;
}

/**
 * Returns true when `out_of_hours_only` is enabled AND the shop is currently open,
 * meaning the AI agent should stay silent and let human staff handle the chat.
 */
export function shouldSkipBecauseInBusinessHours(params: {
  outOfHoursOnly: boolean;
  schedule?: Record<string, unknown> | null;
  now: Date;
  timezone?: string | null;
  fallbackOpen?: string;
  fallbackClose?: string;
}): boolean {
  if (!params.outOfHoursOnly) return false;
  return isWithinBusinessHours(params);
}

/**
 * Converts a local calendar midnight (YYYY-MM-DD 00:00:00) in `timezone` into its exact UTC ISO timestamp.
 * Uses iterative offset refinement so DST transitions and negative/positive offsets resolve accurately.
 */
function zonedMidnightToUtcIso(year: number, month: number, day: number, timezone: string): string {
  let guessMs = Date.UTC(year, month - 1, day, 0, 0, 0);
  const targetLocalAsUtc = Date.UTC(year, month - 1, day, 0, 0, 0);

  for (let i = 0; i < 3; i++) {
    const p = getZonedDateParts(new Date(guessMs), timezone);
    const actualLocalAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, 0);
    const diffMs = targetLocalAsUtc - actualLocalAsUtc;
    if (diffMs === 0) break;
    guessMs += diffMs;
  }

  return new Date(guessMs).toISOString();
}

/**
 * Computes the UTC ISO bounds for the current day (`00:00`) and current month (`day 1 00:00`)
 * explicitly in the tenant's timezone (default `America/Sao_Paulo`).
 */
export function getQuotaWindowBoundsInTimezone(
  now: Date,
  rawTimezone?: string | null,
): {
  timezone: string;
  dayStartIso: string;
  monthStartIso: string;
  nextDayStartIso: string;
} {
  const timezone = resolveTenantTimezone(rawTimezone);
  const parts = getZonedDateParts(now, timezone);

  const dayStartIso = zonedMidnightToUtcIso(parts.year, parts.month, parts.day, timezone);
  const monthStartIso = zonedMidnightToUtcIso(parts.year, parts.month, 1, timezone);

  // Next calendar day midnight in tenant timezone
  const noonAnchor = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0) + 86_400_000);
  const nextParts = getZonedDateParts(noonAnchor, timezone);
  const nextDayStartIso = zonedMidnightToUtcIso(
    nextParts.year,
    nextParts.month,
    nextParts.day,
    timezone,
  );

  return {
    timezone,
    dayStartIso,
    monthStartIso,
    nextDayStartIso,
  };
}
