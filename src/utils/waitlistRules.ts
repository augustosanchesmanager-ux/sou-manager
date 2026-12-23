import type { WaitlistEntry, WaitlistStatus } from '../types/waitlist';
import { getTodayDateKey, toLocalDateKey } from './dateTimezone';

/**
 * Active statuses that represent clients still waiting for an appointment slot.
 * Terminal statuses ('booked', 'expired') are excluded from the active queue.
 */
export const ACTIVE_WAITLIST_STATUSES: readonly WaitlistStatus[] = ['waiting', 'notified'] as const;

export const PAST_WAITLIST_DATE_ERROR =
  'Não é possível adicionar cliente à fila de espera para uma data passada.';

const ALLOWED_TRANSITIONS: Record<WaitlistStatus, readonly WaitlistStatus[]> = {
  waiting: ['notified', 'booked', 'expired'],
  notified: ['booked', 'expired'],
  booked: [],
  expired: [],
};

/**
 * Checks whether a waitlist status transition is valid.
 * Terminal states ('booked', 'expired') cannot transition further.
 */
export function canTransitionWaitlistStatus(from: WaitlistStatus, to: WaitlistStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Validates that desired_date is today or in the future in America/Sao_Paulo.
 */
export function isDesiredDateValidForWaitlist(
  desiredDate: string,
  todayKey: string = getTodayDateKey(),
): boolean {
  const dateKey = toLocalDateKey(desiredDate);
  if (!dateKey) return false;
  return dateKey >= todayKey;
}

/**
 * Determines whether a waitlist entry is expired based on America/Sao_Paulo calendar day.
 * Entries with desired_date strictly before today (YYYY-MM-DD) are considered expired.
 */
export function isWaitlistEntryExpired(
  entry: Pick<WaitlistEntry, 'desired_date' | 'status'>,
  todayKey: string = getTodayDateKey(),
): boolean {
  if (entry.status === 'expired') return true;
  const entryDateKey = toLocalDateKey(entry.desired_date);
  if (!entryDateKey) return true;
  return entryDateKey < todayKey;
}

/**
 * Determines whether a waitlist entry belongs in the active queue.
 * Excludes terminal statuses ('booked', 'expired') and past dates (< today in America/Sao_Paulo).
 */
export function isWaitlistEntryActive(
  entry: Pick<WaitlistEntry, 'desired_date' | 'status'>,
  todayKey: string = getTodayDateKey(),
): boolean {
  if (!ACTIVE_WAITLIST_STATUSES.includes(entry.status)) return false;
  return !isWaitlistEntryExpired(entry, todayKey);
}

/**
 * Filters a list of waitlist entries to only active, non-expired items.
 */
export function filterActiveWaitlistEntries<T extends Pick<WaitlistEntry, 'desired_date' | 'status'>>(
  entries: readonly T[],
  todayKey: string = getTodayDateKey(),
): T[] {
  return entries.filter((entry) => isWaitlistEntryActive(entry, todayKey));
}

/**
 * Formats a YYYY-MM-DD waitlist date in pt-BR using America/Sao_Paulo timezone.
 */
export function formatWaitlistDateBR(desiredDate: string): string {
  const dateKey = toLocalDateKey(desiredDate);
  if (!dateKey) return desiredDate;
  return new Date(`${dateKey}T12:00:00-03:00`).toLocaleDateString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
  });
}
