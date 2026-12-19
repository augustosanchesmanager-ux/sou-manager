/**
 * [SMG][DOMAIN][TRANSACTION] repository
 *
 * Acesso a dados de transações financeiras.
 */

import { SupabaseRepository } from '../shared/supabase-repository';
import { createSupabaseClient } from '../shared/supabase-client-factory';
import type { DatabaseClient } from '../shared/database-client';
import type { IRepository } from '../shared/repository';
import type { Transaction, CreateTransactionInput, UpdateTransactionInput, TransactionListOptions } from './types';

export class TransactionRepository extends SupabaseRepository {
  constructor(db?: DatabaseClient) {
    super('transactions', db ?? createSupabaseClient('transactions', 'barber'));
  }

  async list(
    tenantId: string,
    options?: TransactionListOptions,
    appSlug?: string,
  ): Promise<Transaction[]> {
    try {
      const buildQuery = () => {
        let query = this.from()
          .select('*')
          .eq('tenant_id', tenantId)
          .order('date', { ascending: options?.orderAscending ?? false });

        if (options?.type) {
          query = query.eq('type', options.type);
        }
        if (options?.status) {
          query = query.eq('status', options.status);
        }
        if (options?.category) {
          query = query.eq('category', options.category);
        }
        if (options?.dateFrom) {
          query = query.gte('date', options.dateFrom);
        }
        if (options?.dateTo) {
          query = query.lte('date', options.dateTo);
        }
        if (options?.sourceType) {
          query = query.eq('source_type', options.sourceType);
        }
        if (options?.sourceId) {
          query = query.eq('source_id', options.sourceId);
        }
        return query;
      };

      if (options?.limit) {
        const result = await buildQuery().limit(options.limit);
        return this.extractData<Transaction[]>(result, 'list transactions');
      }

      const PAGE_SIZE = 1000;
      const firstQuery = buildQuery();
      if (typeof (firstQuery as { range?: unknown }).range !== 'function') {
        const result = await firstQuery;
        return this.extractData<Transaction[]>(result, 'list transactions');
      }

      const allRows: Transaction[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const pageQuery = from === 0 ? firstQuery : buildQuery();
        const result = await (
          pageQuery as { range: (a: number, b: number) => Promise<{ data: Transaction[] | null; error: unknown }> }
        ).range(from, from + PAGE_SIZE - 1);
        const batch = this.extractData<Transaction[]>(result, 'list transactions');
        allRows.push(...batch);
        if (batch.length < PAGE_SIZE) {
          break;
        }
      }

      return allRows;
    } catch (error) {
      this.throwOnError(error, 'list transactions');
    }
  }

  async get(id: string, tenantId: string, appSlug?: string): Promise<Transaction | null> {
    try {
      const result = await this.from()
        .select('*')
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      return this.extractData<Transaction | null>(result, 'get transaction');
    } catch (error) {
      this.throwOnError(error, 'get transaction');
    }
  }

  async create(
    input: CreateTransactionInput,
    tenantId: string,
    appSlug?: string,
  ): Promise<Transaction> {
    try {
      const result = await this.from()
        .insert({
          tenant_id: tenantId,
          type: input.type,
          category: input.category,
          amount: input.amount,
          description: input.description,
          payment_method: input.payment_method ?? null,
          date: input.date,
          status: input.status ?? 'paid',
          source_type: input.source_type ?? null,
          source_id: input.source_id ?? null,
        })
        .select()
        .single();

      return this.extractData<Transaction>(result, 'create transaction');
    } catch (error) {
      this.throwOnError(error, 'create transaction');
    }
  }

  async update(
    id: string,
    input: UpdateTransactionInput,
    tenantId: string,
    appSlug?: string,
  ): Promise<void> {
    try {
      const fields: Record<string, unknown> = {};
      if (input.type !== undefined) fields.type = input.type;
      if (input.category !== undefined) fields.category = input.category;
      if (input.amount !== undefined) fields.amount = input.amount;
      if (input.description !== undefined) fields.description = input.description;
      if (input.payment_method !== undefined) fields.payment_method = input.payment_method;
      if (input.date !== undefined) fields.date = input.date;
      if (input.status !== undefined) fields.status = input.status;
      if (input.source_type !== undefined) fields.source_type = input.source_type;
      if (input.source_id !== undefined) fields.source_id = input.source_id;

      if (Object.keys(fields).length === 0) return;

      const result = await this.from()
        .update(fields)
        .eq('id', id)
        .eq('tenant_id', tenantId);

      this.extractData(result, 'update transaction');
    } catch (error) {
      this.throwOnError(error, 'update transaction');
    }
  }

  async delete(id: string, tenantId: string, appSlug?: string): Promise<void> {
    try {
      const result = await this.from()
        .delete()
        .eq('id', id)
        .eq('tenant_id', tenantId);

      this.extractData(result, 'delete transaction');
    } catch (error) {
      this.throwOnError(error, 'delete transaction');
    }
  }

  async createBulk(
    records: Array<CreateTransactionInput & { user_id?: string }>,
    tenantId: string,
    appSlug?: string,
  ): Promise<void> {
    try {
      if (records.length === 0) return;

      const rows = records.map(input => ({
        tenant_id: tenantId,
        type: input.type,
        category: input.category,
        amount: input.amount,
        description: input.description,
        payment_method: input.payment_method ?? null,
        date: input.date,
        status: input.status ?? 'completed',
        source_type: input.source_type ?? null,
        source_id: input.source_id ?? null,
        user_id: input.user_id ?? null,
      }));

      const result = await this.from().insert(rows);
      this.extractData(result, 'bulk create transactions');
    } catch (error) {
      this.throwOnError(error, 'bulk create transactions');
    }
  }

  async listRecentCashEntries(
    tenantId: string,
    limit = 5,
  ): Promise<Array<{ id: string; type: string; amount: number | string; description: string | null; created_at: string | null; date: string | null }>> {
    try {
      const result = await this.from()
        .select('id, type, amount, description, created_at, date')
        .eq('tenant_id', tenantId)
        .eq('status', 'paid')
        .in('type', ['income', 'expense'])
        .order('created_at', { ascending: false })
        .limit(limit);

      return this.extractData(result, 'list recent cash entries');
    } catch (error) {
      this.throwOnError(error, 'list recent cash entries');
    }
  }

  async listTypeAmountsBefore(
    tenantId: string,
    beforeDate: string,
    status: string = 'paid',
    fromDate?: string,
  ): Promise<Array<{ type: string; amount: number | string; payment_method?: string | null }>> {
    try {
      const PAGE_SIZE = 1000;
      const buildQuery = () => {
        let q = this.from()
          .select('type, amount, payment_method')
          .eq('tenant_id', tenantId)
          .lt('date', beforeDate);
        if (fromDate) {
          q = q.gte('date', fromDate);
        }
        if (status) {
          q = q.eq('status', status);
        }
        if (typeof (q as { order?: unknown }).order === 'function') {
          q = (q as { order: (col: string, opts: { ascending: boolean }) => typeof q })
            .order('date', { ascending: true })
            .order('id', { ascending: true });
        }
        return q;
      };

      const firstQuery = buildQuery();
      if (typeof (firstQuery as { range?: unknown }).range !== 'function') {
        const result = await firstQuery;
        return this.extractData<Array<{ type: string; amount: number | string; payment_method?: string | null }>>(
          result,
          'list transaction amounts before date',
        );
      }

      const allRows: Array<{ type: string; amount: number | string; payment_method?: string | null }> = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const pageQuery = from === 0 ? firstQuery : buildQuery();
        const result = await (
          pageQuery as {
            range: (
              a: number,
              b: number,
            ) => Promise<{
              data: Array<{ type: string; amount: number | string; payment_method?: string | null }> | null;
              error: unknown;
            }>;
          }
        ).range(from, from + PAGE_SIZE - 1);
        const batch = this.extractData<Array<{ type: string; amount: number | string; payment_method?: string | null }>>(
          result,
          'list transaction amounts before date',
        );
        allRows.push(...batch);
        if (batch.length < PAGE_SIZE) {
          break;
        }
      }

      return allRows;
    } catch (error) {
      this.throwOnError(error, 'list transaction amounts before date');
    }
  }

  async exists(id: string, tenantId: string, appSlug?: string): Promise<boolean> {
    try {
      const result = await this.from()
        .select('id')
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .maybeSingle();

      const data = this.extractData<{ id: string } | null>(result, 'check transaction exists');
      return data !== null;
    } catch (error) {
      this.throwOnError(error, 'check transaction exists');
    }
  }
}

export interface TransactionRepository extends IRepository<Transaction> {
  list(tenantId: string, options?: TransactionListOptions, appSlug?: string): Promise<Transaction[]>;
  get(id: string, tenantId: string, appSlug?: string): Promise<Transaction | null>;
  exists(id: string, tenantId: string, appSlug?: string): Promise<boolean>;
  create(input: CreateTransactionInput, tenantId: string, appSlug?: string): Promise<Transaction>;
  update(id: string, input: UpdateTransactionInput, tenantId: string, appSlug?: string): Promise<void>;
  delete(id: string, tenantId: string, appSlug?: string): Promise<void>;
  createBulk(records: Array<CreateTransactionInput & { user_id?: string }>, tenantId: string, appSlug?: string): Promise<void>;
  listRecentCashEntries(tenantId: string, limit?: number): Promise<Array<{ id: string; type: string; amount: number | string; description: string | null; created_at: string | null; date: string | null }>>;
  listTypeAmountsBefore(
    tenantId: string,
    beforeDate: string,
    status?: string,
    fromDate?: string,
  ): Promise<Array<{ type: string; amount: number | string; payment_method?: string | null }>>;
}

export const transactionRepository = new TransactionRepository();
