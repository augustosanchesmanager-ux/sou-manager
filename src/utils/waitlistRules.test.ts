import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  ACTIVE_WAITLIST_STATUSES,
  canTransitionWaitlistStatus,
  filterActiveWaitlistEntries,
  formatWaitlistDateBR,
  isDesiredDateValidForWaitlist,
  isWaitlistEntryActive,
  isWaitlistEntryExpired,
} from './waitlistRules';
import type { WaitlistEntry } from '../types/waitlist';

const makeEntry = (overrides: Partial<WaitlistEntry> = {}): WaitlistEntry => ({
  id: 'w-1',
  tenant_id: 't-1',
  client_id: 'c-1',
  client_name: 'Benjamin',
  desired_date: '2026-12-23',
  status: 'waiting',
  created_at: '2026-12-23T10:00:00.000Z',
  ...overrides,
});

describe('waitlistRules', () => {
  describe('encoding integrity (WaitlistModal source)', () => {
    it('should_have_no_mojibake_sequences_in_waitlist_modal_source', () => {
      const source = readFileSync(
        resolve(process.cwd(), 'components/schedule/WaitlistModal.tsx'),
        'utf-8',
      );

      expect(source).not.toMatch(/Ã[¡-¿]|â€|ðŸ/);
      expect(source).toContain('Notificados automaticamente via motor assíncrono ao vagar horário.');
      expect(source).toContain('Serviço de preferência');
      expect(source).toContain('Confirmar agendamento');
    });
  });

  describe('status transitions (one card, one status)', () => {
    it('should_allow_transition_from_waiting_or_notified_to_booked', () => {
      expect(canTransitionWaitlistStatus('waiting', 'booked')).toBe(true);
      expect(canTransitionWaitlistStatus('notified', 'booked')).toBe(true);
      expect(canTransitionWaitlistStatus('waiting', 'notified')).toBe(true);
    });

    it('should_reject_transitions_from_terminal_statuses', () => {
      expect(canTransitionWaitlistStatus('booked', 'waiting')).toBe(false);
      expect(canTransitionWaitlistStatus('booked', 'expired')).toBe(false);
      expect(canTransitionWaitlistStatus('expired', 'waiting')).toBe(false);
      expect(canTransitionWaitlistStatus('expired', 'booked')).toBe(false);
    });
  });

  describe('expiration and active queue filtering', () => {
    const today = '2026-12-23';

    it('should_mark_past_desired_date_as_expired', () => {
      expect(isWaitlistEntryExpired(makeEntry({ desired_date: '2026-12-22', status: 'waiting' }), today)).toBe(true);
      expect(isWaitlistEntryExpired(makeEntry({ desired_date: '2026-12-23', status: 'waiting' }), today)).toBe(false);
      expect(isWaitlistEntryExpired(makeEntry({ desired_date: '2026-12-24', status: 'waiting' }), today)).toBe(false);
    });

    it('should_keep_only_active_non_expired_entries_in_queue', () => {
      expect(ACTIVE_WAITLIST_STATUSES).toEqual(['waiting', 'notified']);

      const entries = [
        makeEntry({ id: 'active-waiting', desired_date: '2026-12-23', status: 'waiting' }),
        makeEntry({ id: 'active-notified', desired_date: '2026-12-24', status: 'notified' }),
        makeEntry({ id: 'past-waiting', desired_date: '2026-12-22', status: 'waiting' }),
        makeEntry({ id: 'already-booked', desired_date: '2026-12-23', status: 'booked' }),
        makeEntry({ id: 'already-expired', desired_date: '2026-12-23', status: 'expired' }),
      ];

      const active = filterActiveWaitlistEntries(entries, today);
      expect(active.map((e) => e.id)).toEqual(['active-waiting', 'active-notified']);
      expect(isWaitlistEntryActive(entries[2], today)).toBe(false);
      expect(isWaitlistEntryActive(entries[3], today)).toBe(false);
    });
  });

  describe('date validation and formatting in America/Sao_Paulo', () => {
    it('should_reject_past_dates_and_accept_today_or_future_dates', () => {
      const today = '2026-12-23';
      expect(isDesiredDateValidForWaitlist('2026-12-22', today)).toBe(false);
      expect(isDesiredDateValidForWaitlist('2026-12-23', today)).toBe(true);
      expect(isDesiredDateValidForWaitlist('2026-12-24', today)).toBe(true);
    });

    it('should_format_desired_date_without_utc_day_shift', () => {
      expect(formatWaitlistDateBR('2026-12-23')).toBe('23/12/2026');
    });
  });
});
