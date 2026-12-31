/**
 * [SMG][STORAGE][LGPD] purge-expired-exports — testable core contract.
 *
 * Removes expired report files (> retentionDays, default 7) from the private
 * 'exports' bucket using the Supabase Storage API instead of direct SQL DELETE
 * on storage.objects (blocked by storage.protect_delete() with SQLSTATE 42501).
 */

export const DEFAULT_RETENTION_DAYS = 7;
export const DEFAULT_BATCH_SIZE = 100;
export const DEFAULT_MAX_BATCHES = 10;

export interface PurgeExportsDeps {
  listExpiredPaths: (retentionDays: number, limit: number) => Promise<string[]>;
  removeFromStorage: (paths: string[]) => Promise<{ removedCount: number; error: string | null }>;
}

export interface PurgeExportsOptions {
  retentionDays?: number;
  batchSize?: number;
  maxBatches?: number;
}

export interface PurgeExportsReport {
  ok: boolean;
  found: number;
  deleted: number;
  batches: number;
  truncated: boolean;
  errors: string[];
}

/** Constant-time string comparison to avoid timing leaks on secret validation. */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left[i] ^ right[i];
  }
  return diff === 0;
}

export interface AuthValidationInput {
  authHeader: string;
  workerSecretHeader: string;
  serviceRoleKey: string;
  purgeSecret: string;
}

export type AuthValidationResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; code: 'UNAUTHORIZED' | 'MISCONFIGURED'; message: string };

export function validatePurgeAuthorization(input: AuthValidationInput): AuthValidationResult {
  const hasServiceRole = input.serviceRoleKey.length > 0;
  const hasPurgeSecret = input.purgeSecret.length > 0;

  if (!hasServiceRole && !hasPurgeSecret) {
    return {
      ok: false,
      status: 503,
      code: 'MISCONFIGURED',
      message: 'Purge authorization secrets are not configured.',
    };
  }

  const authorizedByServiceRole =
    hasServiceRole && constantTimeEqual(input.authHeader, `Bearer ${input.serviceRoleKey}`);
  const authorizedByWorkerSecret =
    hasPurgeSecret && constantTimeEqual(input.workerSecretHeader, input.purgeSecret);

  if (!authorizedByServiceRole && !authorizedByWorkerSecret) {
    return {
      ok: false,
      status: 401,
      code: 'UNAUTHORIZED',
      message: 'Valid service or worker secret authorization is required.',
    };
  }

  return { ok: true };
}

export async function runPurgeExpiredExports(
  deps: PurgeExportsDeps,
  options: PurgeExportsOptions = {},
): Promise<PurgeExportsReport> {
  const retentionDays = Math.max(1, Math.floor(options.retentionDays ?? DEFAULT_RETENTION_DAYS));
  const batchSize = Math.max(1, Math.min(500, Math.floor(options.batchSize ?? DEFAULT_BATCH_SIZE)));
  const maxBatches = Math.max(1, Math.min(50, Math.floor(options.maxBatches ?? DEFAULT_MAX_BATCHES)));

  const report: PurgeExportsReport = {
    ok: true,
    found: 0,
    deleted: 0,
    batches: 0,
    truncated: false,
    errors: [],
  };

  for (let batch = 0; batch < maxBatches; batch++) {
    let rawPaths: string[];
    try {
      rawPaths = await deps.listExpiredPaths(retentionDays, batchSize);
    } catch (err) {
      report.ok = false;
      report.errors.push(
        `list_failed: ${err instanceof Error ? err.message : String(err)}`,
      );
      break;
    }

    const paths = rawPaths.filter((p) => typeof p === 'string' && p.trim().length > 0);
    if (paths.length === 0) {
      break;
    }

    report.batches++;
    report.found += paths.length;

    try {
      const result = await deps.removeFromStorage(paths);
      report.deleted += Math.max(0, result.removedCount);
      if (result.error) {
        report.ok = false;
        report.errors.push(`remove_failed: ${result.error}`);
        break;
      }
    } catch (err) {
      report.ok = false;
      report.errors.push(
        `remove_threw: ${err instanceof Error ? err.message : String(err)}`,
      );
      break;
    }

    // Fewer items than batchSize means no more expired files remain.
    if (paths.length < batchSize) {
      break;
    }

    if (batch === maxBatches - 1) {
      report.truncated = true;
    }
  }

  return report;
}
