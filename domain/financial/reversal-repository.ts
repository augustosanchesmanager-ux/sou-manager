/**
 * [SMG][DOMAIN][FINANCIAL] reversal-repository
 *
 * RESPONSABILIDADE: Acesso a dados de estornos financeiros (tabela financial_reversals).
 *
 * GARANTIAS:
 *   - Todas as operações filtram por tenant_id
 *   - Lança RepositoryError em falhas
 *   - Zero conhecimento de React, UI, navigate, toast
 */

import { SupabaseRepository } from '../shared/supabase-repository';
import { createSupabaseClient } from '../shared/supabase-client-factory';
import type { DatabaseClient } from '../shared/database-client';
import type { AppSlug } from '../shared/app';
import { assertSafePostgrestIdentifier } from '../../shared/strings';

export interface ReversalRow {
  original_transaction_id: string;
  reversal_transaction_id: string;
  reversal_type: string;
  amount: number | string;
  reason_type: string;
  created_at: string;
}

const REVERSAL_SELECT =
  'original_transaction_id, reversal_transaction_id, reversal_type, amount, reason_type, created_at';
const MAX_IDS_PER_QUERY = 50;

function chunkUniqueIds(ids: string[], size: number): string[][] {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += size) {
    chunks.push(unique.slice(i, i + size));
  }
  return chunks;
}

function deduplicateReversals(rows: ReversalRow[]): ReversalRow[] {
  const seen = new Set<string>();
  const result: ReversalRow[] = [];
  for (const row of rows) {
    const key = `${row.original_transaction_id}:${row.reversal_transaction_id}:${row.created_at}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(row);
    }
  }
  return result;
}

class FinancialReversalRepositoryImpl extends SupabaseRepository {
  constructor(db?: DatabaseClient, appSlug: AppSlug = 'barber') {
    super('financial_reversals', db ?? createSupabaseClient('financial_reversals', appSlug));
  }

  async list(tenantId: string): Promise<ReversalRow[]> {
    try {
      const result = await this.from()
        .select(REVERSAL_SELECT)
        .eq('tenant_id', tenantId);
      return this.extractData<ReversalRow[]>(result, 'list reversals');
    } catch (error) {
      this.throwOnError(error, 'list reversals');
    }
  }

  async get(_id: string, _tenantId: string): Promise<ReversalRow | null> {
    throw new Error('FinancialReversalRepository is read-only by transaction IDs, not by reversal ID');
  }

  async exists(_id: string, _tenantId: string): Promise<boolean> {
    throw new Error('FinancialReversalRepository is read-only by transaction IDs, not by reversal ID');
  }

  async listByTransactionIds(transactionIds: string[], tenantId: string): Promise<ReversalRow[]> {
    try {
      const chunks = chunkUniqueIds(transactionIds, MAX_IDS_PER_QUERY);
      if (chunks.length === 0) return [];

      const merged: ReversalRow[] = [];
      for (const chunk of chunks) {
        const result = await this.from()
          .select(REVERSAL_SELECT)
          .eq('tenant_id', tenantId)
          .in('reversal_transaction_id', chunk);
        merged.push(...this.extractData<ReversalRow[]>(result, 'list reversals by transaction ids'));
      }
      return deduplicateReversals(merged);
    } catch (error) {
      this.throwOnError(error, 'list reversals by transaction ids');
    }
  }

  async listByOriginalOrReversalIds(transactionIds: string[], tenantId: string): Promise<ReversalRow[]> {
    try {
      const chunks = chunkUniqueIds(transactionIds, MAX_IDS_PER_QUERY);
      if (chunks.length === 0) return [];

      const merged: ReversalRow[] = [];
      for (const chunk of chunks) {
        const safeChunk = chunk.map((id) => assertSafePostgrestIdentifier(id, 'transactionId')).join(',');
        const result = await this.from()
          .select(REVERSAL_SELECT)
          .eq('tenant_id', tenantId)
          .or(`original_transaction_id.in.(${safeChunk}),reversal_transaction_id.in.(${safeChunk})`);
        merged.push(
          ...this.extractData<ReversalRow[]>(result, 'list reversals by original or reversal ids'),
        );
      }
      return deduplicateReversals(merged);
    } catch (error) {
      this.throwOnError(error, 'list reversals by original or reversal ids');
    }
  }
}

export function createFinancialReversalRepository(
  db?: DatabaseClient,
  appSlug: AppSlug = 'barber',
): FinancialReversalRepository {
  return new FinancialReversalRepositoryImpl(db, appSlug);
}

export interface FinancialReversalRepository {
  list(tenantId: string): Promise<ReversalRow[]>;
  get(id: string, tenantId: string): Promise<ReversalRow | null>;
  exists(id: string, tenantId: string): Promise<boolean>;
  listByTransactionIds(transactionIds: string[], tenantId: string): Promise<ReversalRow[]>;
  listByOriginalOrReversalIds(transactionIds: string[], tenantId: string): Promise<ReversalRow[]>;
}

export const financialReversalRepository = new FinancialReversalRepositoryImpl();
