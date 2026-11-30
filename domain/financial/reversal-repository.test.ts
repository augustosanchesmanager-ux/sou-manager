import { describe, expect, it, vi, beforeEach } from 'vitest';
import { createFinancialReversalRepository, type ReversalRow } from './reversal-repository';
import type { DatabaseClient } from '../shared/database-client';

function makeRow(orig: string, rev: string): ReversalRow {
  return {
    original_transaction_id: orig,
    reversal_transaction_id: rev,
    reversal_type: 'full',
    amount: 50,
    reason_type: 'customer_request',
    created_at: '2026-11-29T10:00:00Z',
  };
}

describe('FinancialReversalRepository — chunked ID queries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should_return_empty_array_without_querying_when_ids_are_empty', async () => {
    const fromMock = vi.fn();
    const db = { from: fromMock } as unknown as DatabaseClient;
    const repo = createFinancialReversalRepository(db);

    const res = await repo.listByOriginalOrReversalIds([], 'tenant-1');

    expect(res).toEqual([]);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it('should_split_large_id_lists_into_chunks_of_50_and_deduplicate_rows', async () => {
    const ids = Array.from({ length: 125 }, (_, i) => `tx-${i + 1}`);
    const orCalls: string[] = [];
    const sharedRow = makeRow('tx-1', 'tx-51');

    const db = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            or: vi.fn((expr: string) => {
              orCalls.push(expr);
              return Promise.resolve({
                data: [sharedRow, makeRow(`tx-batch-${orCalls.length}`, `rev-${orCalls.length}`)],
                error: null,
              });
            }),
          })),
        })),
      })),
    } as unknown as DatabaseClient;

    const repo = createFinancialReversalRepository(db);

    const rows = await repo.listByOriginalOrReversalIds([...ids, 'tx-1', ''], 'tenant-1');

    expect(orCalls).toHaveLength(3);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual(sharedRow);
  });

  it('should_chunk_listByTransactionIds_when_more_than_50_ids', async () => {
    const ids = Array.from({ length: 75 }, (_, i) => `rev-${i + 1}`);
    const inCalls: string[][] = [];

    const db = {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            in: vi.fn((_col: string, chunk: string[]) => {
              inCalls.push(chunk);
              return Promise.resolve({ data: [], error: null });
            }),
          })),
        })),
      })),
    } as unknown as DatabaseClient;

    const repo = createFinancialReversalRepository(db);

    await repo.listByTransactionIds(ids, 'tenant-1');

    expect(inCalls).toHaveLength(2);
    expect(inCalls[0]).toHaveLength(50);
    expect(inCalls[1]).toHaveLength(25);
  });
});
