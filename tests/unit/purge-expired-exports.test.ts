import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  constantTimeEqual,
  runPurgeExpiredExports,
  validatePurgeAuthorization,
} from '../../supabase/functions/purge-expired-exports/contract';

describe('purge-expired-exports Edge Function contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('authorization', () => {
    it('should_return_503_when_no_secrets_are_configured', () => {
      const res = validatePurgeAuthorization({
        authHeader: '',
        workerSecretHeader: '',
        serviceRoleKey: '',
        purgeSecret: '',
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(503);
        expect(res.code).toBe('MISCONFIGURED');
      }
    });

    it('should_return_401_when_secret_does_not_match', () => {
      const res = validatePurgeAuthorization({
        authHeader: 'Bearer wrong-token',
        workerSecretHeader: 'wrong-secret',
        serviceRoleKey: 'srv-key-123',
        purgeSecret: 'purge-secret-456',
      });

      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.status).toBe(401);
        expect(res.code).toBe('UNAUTHORIZED');
      }
    });

    it('should_authorize_when_worker_secret_matches', () => {
      const res = validatePurgeAuthorization({
        authHeader: '',
        workerSecretHeader: 'purge-secret-456',
        serviceRoleKey: 'srv-key-123',
        purgeSecret: 'purge-secret-456',
      });

      expect(res).toEqual({ ok: true });
    });

    it('should_authorize_when_service_role_bearer_matches', () => {
      const res = validatePurgeAuthorization({
        authHeader: 'Bearer srv-key-123',
        workerSecretHeader: '',
        serviceRoleKey: 'srv-key-123',
        purgeSecret: 'purge-secret-456',
      });

      expect(res).toEqual({ ok: true });
    });

    it('should_compare_strings_safely_with_constantTimeEqual', () => {
      expect(constantTimeEqual('abc', 'abc')).toBe(true);
      expect(constantTimeEqual('abc', 'abd')).toBe(false);
      expect(constantTimeEqual('abc', 'abcd')).toBe(false);
    });
  });

  describe('runPurgeExpiredExports', () => {
    it('should_skip_storage_remove_when_no_expired_files_exist', async () => {
      const listExpiredPaths = vi.fn().mockResolvedValue([]);
      const removeFromStorage = vi.fn();

      const report = await runPurgeExpiredExports({ listExpiredPaths, removeFromStorage });

      expect(report).toEqual({
        ok: true,
        found: 0,
        deleted: 0,
        batches: 0,
        truncated: false,
        errors: [],
      });
      expect(listExpiredPaths).toHaveBeenCalledWith(7, 100);
      expect(removeFromStorage).not.toHaveBeenCalled();
    });

    it('should_remove_expired_files_via_storage_api_in_single_batch', async () => {
      // Arrange
      const expiredPaths = ['tenant-a/report-1.xlsx', 'tenant-b/report-2.xlsx'];
      const listExpiredPaths = vi.fn().mockResolvedValue(expiredPaths);
      const removeFromStorage = vi.fn().mockResolvedValue({ removedCount: 2, error: null });

      // Act
      const report = await runPurgeExpiredExports({ listExpiredPaths, removeFromStorage });

      // Assert
      expect(report).toEqual({
        ok: true,
        found: 2,
        deleted: 2,
        batches: 1,
        truncated: false,
        errors: [],
      });
      expect(removeFromStorage).toHaveBeenCalledWith(expiredPaths);
      expect(listExpiredPaths).toHaveBeenCalledTimes(1);
    });

    it('should_paginate_across_multiple_batches_and_flag_truncation_at_maxBatches', async () => {
      // Arrange
      const listExpiredPaths = vi
        .fn()
        .mockResolvedValueOnce(['t1/a.xlsx', 't1/b.xlsx'])
        .mockResolvedValueOnce(['t1/c.xlsx', 't1/d.xlsx']);
      const removeFromStorage = vi.fn().mockResolvedValue({ removedCount: 2, error: null });

      // Act
      const report = await runPurgeExpiredExports(
        { listExpiredPaths, removeFromStorage },
        { retentionDays: 7, batchSize: 2, maxBatches: 2 },
      );

      // Assert
      expect(report.ok).toBe(true);
      expect(report.found).toBe(4);
      expect(report.deleted).toBe(4);
      expect(report.batches).toBe(2);
      expect(report.truncated).toBe(true);
      expect(removeFromStorage).toHaveBeenCalledTimes(2);
    });

    it('should_report_error_and_stop_when_storage_api_returns_error', async () => {
      const listExpiredPaths = vi.fn().mockResolvedValue(['t1/a.xlsx']);
      const removeFromStorage = vi
        .fn()
        .mockResolvedValue({ removedCount: 0, error: 'Storage API 500' });

      const report = await runPurgeExpiredExports({ listExpiredPaths, removeFromStorage });

      expect(report.ok).toBe(false);
      expect(report.found).toBe(1);
      expect(report.deleted).toBe(0);
      expect(report.errors).toEqual(['remove_failed: Storage API 500']);
    });

    it('should_report_error_when_list_rpc_throws', async () => {
      const listExpiredPaths = vi.fn().mockRejectedValue(new Error('RPC timeout'));
      const removeFromStorage = vi.fn();

      const report = await runPurgeExpiredExports({ listExpiredPaths, removeFromStorage });

      expect(report.ok).toBe(false);
      expect(report.errors).toEqual(['list_failed: RPC timeout']);
      expect(removeFromStorage).not.toHaveBeenCalled();
    });
  });

  describe('migration safety guarantees (20261231021500_fix_purge_expired_exports_storage_api.sql)', () => {
    const migrationPath = resolve(
      process.cwd(),
      'supabase/migrations/20261231021500_fix_purge_expired_exports_storage_api.sql',
    );
    const rawSql = readFileSync(migrationPath, 'utf8');
    const executableSql = rawSql.replace(/^\s*--.*$/gm, '');

    it('should_never_execute_direct_delete_on_storage_objects', () => {
      expect(executableSql).not.toMatch(/DELETE\s+FROM\s+storage\.objects/i);
    });

    it('should_revoke_public_anon_authenticated_and_use_vault_and_cron_reschedule', () => {
      expect(executableSql).toMatch(/REVOKE ALL ON FUNCTION public\.list_expired_export_paths/i);
      expect(executableSql).toMatch(/REVOKE ALL ON FUNCTION public\.purge_expired_exports_cron/i);
      expect(executableSql).toMatch(/vault\.decrypted_secrets/i);
      expect(executableSql).toMatch(/cron\.unschedule\('purge-expired-exports'\)/i);
      expect(executableSql).toMatch(/cron\.schedule\(/i);
      expect(executableSql).not.toMatch(/UPDATE\s+cron\.job/i);
    });
  });
});
