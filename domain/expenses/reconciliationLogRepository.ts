import { StatementFormat } from './bankReconciliation';

export type ReconciliationAction = 'matched_payable' | 'created_expense' | 'ignored';

export interface RecordReconciliationInput {
  tenantId: string;
  externalKey: string;
  sourceFormat: StatementFormat;
  postedAt: string;
  amount: number;
  description: string;
  action: ReconciliationAction;
  accountPayableId?: string | null;
  transactionId?: string | null;
  reconciledBy?: string | null;
}

const LOCAL_STORAGE_PREFIX = 'smg.f5.reconciled.';

function getLocalStorageKeys(tenantId: string): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) return new Set();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${tenantId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function addLocalStorageKey(tenantId: string, externalKey: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const current = getLocalStorageKeys(tenantId);
    current.add(externalKey);
    window.localStorage.setItem(
      `${LOCAL_STORAGE_PREFIX}${tenantId}`,
      JSON.stringify(Array.from(current))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const err = error as Record<string, unknown>;
  const code = String(err.code ?? '');
  const message = String(err.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('expense_reconciliation_logs') && message.includes('does not exist')
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function listReconciledExternalKeys(supabase: any, tenantId: string): Promise<Set<string>> {
  const keys = getLocalStorageKeys(tenantId);
  if (!supabase || !tenantId) return keys;

  try {
    const { data, error } = await supabase
      .from('expense_reconciliation_logs')
      .select('external_key')
      .eq('tenant_id', tenantId);

    if (error) {
      if (!isMissingTableError(error)) {
        console.warn('[reconciliationLogRepository] list warning:', error);
      }
      return keys;
    }

    if (Array.isArray(data)) {
      for (const row of data) {
        if (row?.external_key) keys.add(String(row.external_key));
      }
    }
  } catch {
    // Graceful fallback to local keys
  }

  return keys;
}

export async function recordReconciliationLog(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  input: RecordReconciliationInput
): Promise<{ persistedToDb: boolean; duplicate: boolean }> {
  addLocalStorageKey(input.tenantId, input.externalKey);

  if (!supabase || !input.tenantId) {
    return { persistedToDb: false, duplicate: false };
  }

  try {
    const { error } = await supabase.from('expense_reconciliation_logs').insert({
      tenant_id: input.tenantId,
      external_key: input.externalKey,
      source_format: input.sourceFormat,
      posted_at: input.postedAt,
      amount: input.amount,
      description: input.description,
      action: input.action,
      account_payable_id: input.accountPayableId ?? null,
      transaction_id: input.transactionId ?? null,
      reconciled_by: input.reconciledBy ?? null,
    });

    if (error) {
      if (String(error.code ?? '') === '23505') {
        return { persistedToDb: true, duplicate: true };
      }
      if (isMissingTableError(error)) {
        return { persistedToDb: false, duplicate: false };
      }
      throw error;
    }

    return { persistedToDb: true, duplicate: false };
  } catch (err) {
    if (isMissingTableError(err)) {
      return { persistedToDb: false, duplicate: false };
    }
    throw err;
  }
}
