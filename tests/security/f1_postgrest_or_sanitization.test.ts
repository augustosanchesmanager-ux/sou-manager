import { describe, expect, it, vi } from 'vitest';
import {
  assertSafePostgrestIdentifier,
  assertSafePostgrestIsoTimestamp,
  formatPostgrestFilterValue,
  formatPostgrestIlikePattern,
} from '../../shared/strings';
import { marketplaceService } from '../../services/marketplaceService';
import { enterpriseService } from '../../services/enterpriseService';
import { createClientRepository } from '../../domain/client/repository';
import { createFinancialReversalRepository } from '../../domain/financial/reversal-repository';

describe('Frente 1 — PostgREST .or() Filter Sanitization & Validation', () => {
  describe('formatPostgrestIlikePattern', () => {
    it('should_keep_plain_alphanumeric_terms_unquoted_for_compatibility', () => {
      expect(formatPostgrestIlikePattern('Totem')).toBe('%Totem%');
      expect(formatPostgrestIlikePattern('  gestor  ')).toBe('%gestor%');
    });

    it('should_quote_and_escape_commas_parentheses_dots_and_percent_injection', () => {
      const payload = 'a%,id.neq.null,and(status.eq.draft),name.ilike.%';
      const formatted = formatPostgrestIlikePattern(payload);

      expect(formatted.startsWith('"%')).toBe(true);
      expect(formatted.endsWith('%"')).toBe(true);
      // Inner % wildcards must be escaped so they cannot broaden LIKE or split clauses
      expect(formatted).toContain('a\\%');
      expect(formatted).toContain('\\%');
      // Quotes wrap the full operand so commas/dots/parentheses stay inside the literal value
      expect(formatted).toBe('"%a\\%,id.neq.null,and(status.eq.draft),name.ilike.\\%%"');
    });

    it('should_escape_double_quotes_backslashes_and_strip_control_chars', () => {
      const payload = 'foo"bar\\baz_1*2\u0000';
      const formatted = formatPostgrestIlikePattern(payload);

      expect(formatted).toBe('"%foo\\"bar\\\\baz\\_1\\*2%"');
    });
  });

  describe('formatPostgrestFilterValue', () => {
    it('should_quote_parentheses_commas_spaces_and_clause_injection_attempts', () => {
      expect(formatPostgrestFilterValue('(11) 99999-9999')).toBe('"(11) 99999-9999"');
      expect(formatPostgrestFilterValue('Maria,id.neq.null')).toBe('"Maria,id.neq.null"');
      expect(formatPostgrestFilterValue('Ana "Silva"')).toBe('"Ana \\"Silva\\""');
      expect(formatPostgrestFilterValue('11999998888')).toBe('11999998888');
    });
  });

  describe('assertSafePostgrestIdentifier & assertSafePostgrestIsoTimestamp', () => {
    it('should_accept_valid_uuids_and_technical_ids_and_reject_filter_delimiters', () => {
      expect(assertSafePostgrestIdentifier('11111111-1111-4111-8111-111111111111')).toBe(
        '11111111-1111-4111-8111-111111111111',
      );
      expect(assertSafePostgrestIdentifier('tx-1')).toBe('tx-1');

      expect(() => assertSafePostgrestIdentifier('tx-1),id.neq.null,and(id.eq.1')).toThrow();
      expect(() => assertSafePostgrestIdentifier('a.b')).toThrow();
      expect(() => assertSafePostgrestIdentifier('')).toThrow();
    });

    it('should_accept_strict_iso_timestamps_and_reject_injected_clauses', () => {
      expect(assertSafePostgrestIsoTimestamp('2027-01-02T07:50:00.000Z')).toBe(
        '2027-01-02T07:50:00.000Z',
      );
      expect(assertSafePostgrestIsoTimestamp('2027-01-02T04:50:00-03:00')).toBe(
        '2027-01-02T04:50:00-03:00',
      );

      expect(() =>
        assertSafePostgrestIsoTimestamp('2027-01-02T00:00:00Z,id.neq.null'),
      ).toThrow();
      expect(() => assertSafePostgrestIsoTimestamp('not-a-timestamp')).toThrow();
    });
  });

  describe('Service & Repository .or() hardening', () => {
    it('should_neutralize_or_clause_injection_in_marketplaceService_listExtensions', async () => {
      const mockQuery: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQuery) };

      const injection = 'x%,status.eq.draft,name.ilike.(y)';
      await marketplaceService.listExtensions({ search: injection }, mockClient);

      const expectedPattern = formatPostgrestIlikePattern(injection);
      expect(mockQuery.or).toHaveBeenCalledWith(
        `name.ilike.${expectedPattern},headline.ilike.${expectedPattern}`,
      );
    });

    it('should_neutralize_or_clause_injection_in_enterpriseService_listAuditLogs', async () => {
      const mockQuery: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockResolvedValue({ data: [], error: null, count: 0 }),
      };
      const mockClient: any = { from: vi.fn().mockReturnValue(mockQuery) };

      const injection = 'admin@a.com,severity.eq.critical),action.ilike.%';
      await enterpriseService.listAuditLogs('tenant-1', { search: injection }, 1, 20, mockClient);

      const expectedPattern = formatPostgrestIlikePattern(injection);
      expect(mockQuery.or).toHaveBeenCalledWith(
        `action.ilike.${expectedPattern},resource_type.ilike.${expectedPattern},actor_email.ilike.${expectedPattern}`,
      );
    });

    it('should_neutralize_or_clause_injection_in_clientRepository_findByPhoneOrName', async () => {
      const mockQuery: any = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      };
      const mockDb: any = { from: vi.fn().mockReturnValue(mockQuery) };
      const repo = createClientRepository(mockDb);

      await repo.findByPhoneOrName('(11) 99999-0000,id.neq.null', 'João.Silva(1)', 'tenant-1');

      expect(mockQuery.or).toHaveBeenCalledWith(
        'phone.eq."(11) 99999-0000,id.neq.null",name.eq."João.Silva(1)"',
      );
    });

    it('should_reject_injected_transaction_id_in_reversalRepository_listByOriginalOrReversalIds', async () => {
      const mockDb: any = { from: vi.fn() };
      const repo = createFinancialReversalRepository(mockDb);

      await expect(
        repo.listByOriginalOrReversalIds(['tx-1),amount.gt.0,and(id.eq.1'], 'tenant-1'),
      ).rejects.toThrow();
      expect(mockDb.from).not.toHaveBeenCalled();
    });
  });
});
