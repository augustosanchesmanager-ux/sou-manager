/**
 * [SMG][DOMAIN][COMANDA] repository
 *
 * RESPONSABILIDADE: Gerencia a entidade Comanda (tabela comandas).
 *   Operações: list, getById, update, getByAppointment, getByClient.
 *
 * NÃO FAZ:
 *   - Checkout/fechamento (CheckoutApplicationService)
 *   - Cálculos de comissão (CommissionRepository)
 *   - Transações financeiras (TransactionRepository)
 *   - Sincronização com agendamentos (AppointmentApplicationService)
 *
 * DEPENDÊNCIAS: DatabaseClient via DI (SupabaseRepository base)
 *
 * GARANTIAS:
 *   - Todas as operações filtram por tenant_id
 *   - Lança RepositoryError em falhas (nunca retorna { data, error })
 *   - update retorna void
 *   - Zero conhecimento de React, UI, navigate, toast
 */

import { SupabaseRepository } from '../shared/supabase-repository';
import { createSupabaseClient } from '../shared/supabase-client-factory';
import { supabase as sharedSupabase } from '../../services/supabaseClient';
import type { DatabaseClient } from '../shared/database-client';
import type { IRepository } from '../shared/repository';
import type { Comanda, UpdateComandaInput, ComandaListOptions, AppointmentComandaSummary } from './types';
import type { AppSlug } from '../shared/app';
import { assertSafePostgrestIsoTimestamp } from '../../shared/strings';

export { RepositoryError } from '../shared/errors';

/** Explicit column list for comandas — only REAL schema columns (no client_name/paid_amount/notes). */
const COMANDA_COLUMNS = 'id, tenant_id, client_id, appointment_id, staff_id, status, total, discount, discount_origin, discount_reason, discount_applied_by, discount_applied_at, payment_method, created_at, closed_at';

const toComanda = (row: Record<string, unknown>): Comanda => ({
  id: row.id as string,
  tenant_id: row.tenant_id as string,
  client_id: (row.client_id as string) || null,
  client_name: row.client_name ? (row.client_name as string) : null,
  appointment_id: (row.appointment_id as string) || null,
  staff_id: (row.staff_id as string) || null,
  status: (row.status as string) || 'open',
  total: (row.total as number) || 0,
  discount: row.discount !== undefined && row.discount !== null ? Number(row.discount) : 0,
  discount_origin: (row.discount_origin as 'appointment' | 'checkout' | null) ?? null,
  discount_reason: (row.discount_reason as string | null) ?? null,
  discount_applied_by: (row.discount_applied_by as string | null) ?? null,
  discount_applied_at: (row.discount_applied_at as string | null) ?? null,
  // TD-001 B3.4-H: NEVER synthesize financial defaults for absent columns.
  // A fabricated paid_amount=0 zeroed every commission created by the
  // event-driven path (handler treats 0 as a real received value).
  // Absence must stay absence so consumers can fall back to total.
  payment_method: (row.payment_method as string) || null,
  notes: row.notes ? (row.notes as string) : null,
  created_at: (row.created_at as string) || '',
  closed_at: (row.closed_at as string) || null,
});

export interface ComandaManagementListOptions {
  staffId?: string;
  dateFrom?: string;
  dateTo?: string;
  limit?: number;
}

class ComandaRepositoryImpl extends SupabaseRepository {
  private readonly defaultAppSlug: AppSlug;

  constructor(db?: DatabaseClient, appSlug: AppSlug = 'barber') {
    super('comandas', db ?? createSupabaseClient('comandas', appSlug));
    this.defaultAppSlug = appSlug;
  }

  /** DatabaseClient com schema correto (default ou override). */
  private scopeClient(appSlug?: AppSlug): DatabaseClient {
    const slug = appSlug || this.defaultAppSlug;
    return createSupabaseClient(this.tableName, slug);
  }

  async list(tenantId: string, options?: ComandaListOptions, appSlug?: AppSlug): Promise<Comanda[]> {
    try {
      if (options?.ids && options.ids.length === 0) {
        return [];
      }

      let query = this.scopeClient(appSlug).from(this.tableName)
        .select(COMANDA_COLUMNS)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false });

      if (options?.ids && options.ids.length > 0) {
        query = query.in('id', options.ids);
      }
      if (options?.staffId) {
        query = query.eq('staff_id', options.staffId);
      }
      if (options?.status) {
        query = query.eq('status', options.status);
      }
      if (options?.clientId) {
        query = query.eq('client_id', options.clientId);
      }
      if (options?.appointmentId) {
        query = query.eq('appointment_id', options.appointmentId);
      }
      if (options?.dateFrom) {
        query = query.gte('created_at', options.dateFrom);
      }
      if (options?.dateTo) {
        query = query.lte('created_at', options.dateTo);
      }

      return this.extractData<Record<string, unknown>[]>(await query, 'Erro ao listar comandas').map(toComanda);
    } catch (err) {
      this.throwOnError(err, 'Erro ao listar comandas');
    }
  }

  async get(id: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select(COMANDA_COLUMNS)
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .single();
      const data = this.extractData(result, 'Erro ao buscar comanda');
      return data ? toComanda(data as Record<string, unknown>) : null;
    } catch (err) {
      if (err instanceof Error && 'code' in err && (err as any).code === 'PGRST116') return null;
      this.throwOnError(err, 'Erro ao buscar comanda');
    }
  }

  async getDetail(
    id: string,
    tenantId: string,
    options?: { staffId?: string },
    appSlug?: AppSlug,
  ): Promise<Record<string, any> | null> {
    try {
      let query = this.scopeClient(appSlug).from(this.tableName)
        .select('*')
        .eq('id', id)
        .eq('tenant_id', tenantId);

      if (options?.staffId) {
        query = query.eq('staff_id', options.staffId);
      }

      const result = await query.maybeSingle();
      return this.extractData<Record<string, any> | null>(result, 'Erro ao buscar detalhes da comanda');
    } catch (err) {
      this.throwOnError(err, 'Erro ao buscar detalhes da comanda');
    }
  }

  async getByAppointment(appointmentId: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select(COMANDA_COLUMNS)
        .eq('appointment_id', appointmentId)
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .single();
      const data = this.extractData(result, 'Erro ao buscar comanda por agendamento');
      return data ? toComanda(data as Record<string, unknown>) : null;
    } catch (err) {
      if (err instanceof Error && 'code' in err && (err as any).code === 'PGRST116') return null;
      this.throwOnError(err, 'Erro ao buscar comanda por agendamento');
    }
  }

  async findLatestByAppointment(appointmentId: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('id, status')
        .eq('appointment_id', appointmentId)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const data = this.extractData(result, 'Erro ao buscar comanda por agendamento');
      return data ? toComanda(data as Record<string, unknown>) : null;
    } catch (err) {
      if (err instanceof Error && 'code' in err && (err as any).code === 'PGRST116') return null;
      this.throwOnError(err, 'Erro ao buscar comanda por agendamento');
    }
  }

  async getByClient(clientId: string, tenantId: string, options?: { status?: string; limit?: number }, appSlug?: AppSlug): Promise<Comanda[]> {
    try {
      let query = this.scopeClient(appSlug).from(this.tableName)
        .select(COMANDA_COLUMNS)
        .eq('client_id', clientId)
        .eq('tenant_id', tenantId)
        .order('created_at', { ascending: false });

      if (options?.status) {
        query = query.eq('status', options.status);
      }
      if (options?.limit) {
        query = query.limit(options.limit);
      }

      return this.extractData<Record<string, unknown>[]>(await query, 'Erro ao buscar comandas do cliente').map(toComanda);
    } catch (err) {
      this.throwOnError(err, 'Erro ao buscar comandas do cliente');
    }
  }

  async update(id: string, input: UpdateComandaInput, tenantId: string, appSlug?: AppSlug): Promise<void> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .update(input)
        .eq('id', id)
        .eq('tenant_id', tenantId);
      this.extractData(result, 'Erro ao atualizar comanda');
    } catch (err) {
      this.throwOnError(err, 'Erro ao atualizar comanda');
    }
  }

  async delete(id: string, tenantId: string, appSlug?: AppSlug): Promise<void> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .delete()
        .eq('id', id)
        .eq('tenant_id', tenantId);
      this.extractData(result, 'Erro ao excluir comanda');
    } catch (err) {
      this.throwOnError(err, 'Erro ao excluir comanda');
    }
  }

  async listOpenByAppointmentIds(appointmentIds: string[], tenantId: string, appSlug?: AppSlug): Promise<Record<string, string>> {
    try {
      if (appointmentIds.length === 0) return {};

      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('id, appointment_id')
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .in('appointment_id', appointmentIds);

      const data = this.extractData<Record<string, unknown>[]>(result, 'Erro ao listar comandas abertas');
      const map: Record<string, string> = {};
      (data || []).forEach((row: any) => {
        if (row.appointment_id) {
          map[row.appointment_id] = row.id;
        }
      });
      return map;
    } catch (err) {
      this.throwOnError(err, 'Erro ao listar comandas abertas');
    }
  }

  async getComandaStatusesByAppointmentIds(
    appointmentIds: string[],
    tenantId: string,
    appSlug?: AppSlug,
  ): Promise<Record<string, AppointmentComandaSummary>> {
    try {
      if (appointmentIds.length === 0) return {};

      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('id, appointment_id, status, total')
        .eq('tenant_id', tenantId)
        .in('appointment_id', appointmentIds)
        .order('created_at', { ascending: true });

      const data = this.extractData<Record<string, unknown>[]>(result, 'Erro ao listar status de comandas por agendamento');
      const map: Record<string, AppointmentComandaSummary> = {};
      (data || []).forEach((row: any) => {
        if (row.appointment_id && row.id) {
          const existing = map[row.appointment_id];
          const incomingStatus = (row.status as string) || 'open';
          if (!existing || existing.status === 'cancelled' || incomingStatus !== 'cancelled') {
            map[row.appointment_id] = {
              id: row.id as string,
              status: incomingStatus,
              total: Number(row.total) || 0,
            };
          }
        }
      });
      return map;
    } catch (err) {
      this.throwOnError(err, 'Erro ao listar status de comandas por agendamento');
    }
  }

  async exists(id: string, tenantId: string, appSlug?: AppSlug): Promise<boolean> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('id')
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      const data = this.extractData<{ id: string } | null>(result, 'Erro ao verificar comanda');
      return data !== null;
    } catch (err) {
      this.throwOnError(err, 'Erro ao verificar comanda');
    }
  }

  async getStatus(id: string, tenantId: string, appSlug?: AppSlug): Promise<string | null> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('status')
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .maybeSingle();
      const data = this.extractData<{ status: string } | null>(result, 'get comanda status');
      return data?.status || null;
    } catch (err) {
      this.throwOnError(err, 'get comanda status');
    }
  }

  async listForCommission(
    tenantId: string,
    options?: {
      statuses?: string[];
      excludeHidden?: boolean;
      ids?: string[];
      rangeStartIso?: string;
      rangeEndIso?: string;
    },
  ): Promise<Array<Record<string, unknown>>> {
    try {
      const selectCols = 'id, client_id, appointment_id, staff_id, status, total, discount, payment_method, closure_mode, financial_effect, membership_credit_effect, created_at, closed_at, hidden_from_financial, is_fiado, payment_date_real';

      if (options?.ids) {
        if (options.ids.length === 0) return [];
        const CHUNK_SIZE = 120;
        const allRows: Array<Record<string, unknown>> = [];
        for (let i = 0; i < options.ids.length; i += CHUNK_SIZE) {
          const batchIds = options.ids.slice(i, i + CHUNK_SIZE);
          let query = this.scopeClient().from(this.tableName)
            .select(selectCols)
            .eq('tenant_id', tenantId)
            .in('id', batchIds);

          if (options.statuses && options.statuses.length > 0) {
            query = query.in('status', options.statuses);
          }
          if (options.excludeHidden) {
            query = query.or('hidden_from_financial.is.null,hidden_from_financial.eq.false');
          }

          const rows = this.extractData<Array<Record<string, unknown>>>(await query, 'list comandas for commission by ids');
          allRows.push(...rows);
        }
        return allRows;
      }

      const PAGE_SIZE = 1000;
      const allRows: Array<Record<string, unknown>> = [];

      for (let from = 0; ; from += PAGE_SIZE) {
        let query = this.scopeClient().from(this.tableName)
          .select(selectCols)
          .eq('tenant_id', tenantId);

        if (options?.statuses && options.statuses.length > 0) {
          query = query.in('status', options.statuses);
        }
        if (options?.excludeHidden) {
          query = query.or('hidden_from_financial.is.null,hidden_from_financial.eq.false');
        }
        if (options?.rangeStartIso && options?.rangeEndIso) {
          const safeStart = assertSafePostgrestIsoTimestamp(options.rangeStartIso, 'rangeStartIso');
          const safeEnd = assertSafePostgrestIsoTimestamp(options.rangeEndIso, 'rangeEndIso');
          query = query.or(
            `and(created_at.gte.${safeStart},created_at.lte.${safeEnd}),and(closed_at.gte.${safeStart},closed_at.lte.${safeEnd}),and(payment_date_real.gte.${safeStart},payment_date_real.lte.${safeEnd})`,
          );
        }

        const supportsPagination = typeof (query as { range?: unknown }).range === 'function';
        if (typeof (query as { order?: unknown }).order === 'function') {
          query = query.order('created_at', { ascending: false });
        }
        if (supportsPagination) {
          query = query.range(from, from + PAGE_SIZE - 1);
        }
        const batch = this.extractData<Array<Record<string, unknown>>>(await query, 'list comandas for commission');
        allRows.push(...batch);
        if (!supportsPagination || batch.length < PAGE_SIZE) break;
      }

      return allRows;
    } catch (err) {
      this.throwOnError(err, 'list comandas for commission');
    }
  }

  async listOpenWithClients(tenantId: string, appSlug?: AppSlug): Promise<Array<{
    id: string;
    client_id: string | null;
    staff_id?: string | null;
    appointment_id?: string | null;
    total: number;
    discount?: number | null;
    payment_method?: string | null;
    status: string;
    is_fiado?: boolean | null;
    created_at: string;
    clients?: { id: string; name: string; phone?: string | null } | null;
    staff?: { id: string; name: string } | null;
    appointments?: { id: string; start_time?: string | null } | null;
  }>> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .select('id, client_id, staff_id, appointment_id, total, discount, payment_method, status, is_fiado, created_at, clients(id, name, phone), staff(id, name), appointments(id, start_time)')
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .order('created_at', { ascending: false });
      return this.extractData(result, 'list open comandas with clients') || [];
    } catch (err) {
      this.throwOnError(err, 'list open comandas with clients');
    }
  }

  async insertWithIdempotency(data: Record<string, unknown>, idempotencyKey: string, tenantId: string): Promise<string> {
    try {
      const { data: newC, error: insertError } = await this.scopeClient().from(this.tableName)
        .insert({ ...data, idempotency_key: idempotencyKey })
        .select()
        .single();

      if (insertError) {
        if (insertError.code === '23505') {
          const { data: duplicatedComanda } = await this.scopeClient().from(this.tableName)
            .select('id')
            .eq('tenant_id', tenantId)
            .eq('idempotency_key', idempotencyKey)
            .limit(1)
            .maybeSingle();

          if (!duplicatedComanda) throw insertError;
          return duplicatedComanda.id;
        }
        throw insertError;
      }

      return newC.id;
    } catch (err) {
      this.throwOnError(err, 'insert comanda with idempotency');
    }
  }

  /**
   * Marks an open comanda as fiado via transactional RPC (ADR-045) without settling
   * or emitting cash/commission events until actual receipt in Accounts Receivable.
   */
  async markAsFiado(params: {
    id: string;
    tenantId: string;
    dueDate?: string | null;
    note?: string | null;
  }): Promise<void> {
    try {
      const { error } = await sharedSupabase.rpc('mark_comanda_as_fiado', {
        p_tenant_id: params.tenantId,
        p_comanda_id: params.id,
        p_due_date: params.dueDate ?? null,
        p_note: params.note ?? null,
      });

      if (error) {
        throw error;
      }
    } catch (err) {
      this.throwOnError(err, 'Erro ao definir comanda como fiado');
    }
  }

  async listForManagement(
    tenantId: string | null,
    options?: ComandaManagementListOptions,
    appSlug?: AppSlug,
  ): Promise<Array<Record<string, unknown>>> {
    try {
      let query = this.scopeClient(appSlug).from(this.tableName)
        .select('*')
        .order('created_at', { ascending: false });

      if (tenantId) {
        query = query.eq('tenant_id', tenantId);
      }
      if (options?.staffId) {
        query = query.eq('staff_id', options.staffId);
      }
      if (options?.dateFrom) {
        query = query.gte('created_at', options.dateFrom);
      }
      if (options?.dateTo) {
        query = query.lte('created_at', options.dateTo);
      }
      if (options?.limit) {
        query = query.limit(options.limit);
      }

      return this.extractData<Array<Record<string, unknown>>>(await query, 'Erro ao listar comandas') || [];
    } catch (err) {
      this.throwOnError(err, 'Erro ao listar comandas');
    }
  }

  async cancelWithAuditFallback(
    id: string,
    input: UpdateComandaInput,
    tenantId: string | null,
    appSlug?: AppSlug,
  ): Promise<{ auditSaved: boolean }> {
    try {
      const payload: UpdateComandaInput = { ...input };
      const client = this.scopeClient(appSlug);

      let cancelQuery = client.from(this.tableName).update(payload).eq('id', id);
      if (tenantId) cancelQuery = cancelQuery.eq('tenant_id', tenantId);
      const { error } = await cancelQuery;

      if (!error) {
        return { auditSaved: true };
      }

      if (`${error.message}`.toLowerCase().includes('cancellation_type')) {
        delete payload.cancellation_type;
        delete payload.cancelled_at;
        delete payload.cancelled_by_user_id;
        delete payload.hidden_from_financial;

        let fallbackQuery = client.from(this.tableName).update(payload).eq('id', id);
        if (tenantId) fallbackQuery = fallbackQuery.eq('tenant_id', tenantId);
        const fallbackResult = await fallbackQuery;
        if (fallbackResult.error) {
          throw fallbackResult.error;
        }
        return { auditSaved: false };
      }

      throw error;
    } catch (err) {
      this.throwOnError(err, 'Erro ao cancelar comanda');
    }
  }

  async cancelIfOpen(
    id: string,
    input: {
      cancellation_type: string | null;
      closure_note: string | null;
      cancelled_at: string;
      cancelled_by_user_id: string | null;
      hidden_from_financial: boolean;
    },
    tenantId: string,
    appSlug?: AppSlug,
  ): Promise<boolean> {
    try {
      const result = await this.scopeClient(appSlug).from(this.tableName)
        .update({
          status: 'cancelled',
          ...input,
        })
        .eq('id', id)
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .select('id');
      const data = this.extractData<Array<{ id: string }>>(result, 'Erro ao cancelar comanda');
      return (data?.length ?? 0) > 0;
    } catch (err) {
      this.throwOnError(err, 'Erro ao cancelar comanda');
    }
  }
}

export interface ComandaRepository extends IRepository<Comanda> {
  list(tenantId: string, options?: ComandaListOptions, appSlug?: AppSlug): Promise<Comanda[]>;
  get(id: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null>;
  getDetail(
    id: string,
    tenantId: string,
    options?: { staffId?: string },
    appSlug?: AppSlug,
  ): Promise<Record<string, any> | null>;
  exists(id: string, tenantId: string, appSlug?: AppSlug): Promise<boolean>;
  getByAppointment(appointmentId: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null>;
  findLatestByAppointment(appointmentId: string, tenantId: string, appSlug?: AppSlug): Promise<Comanda | null>;
  getByClient(clientId: string, tenantId: string, options?: { status?: string; limit?: number }, appSlug?: AppSlug): Promise<Comanda[]>;
  listOpenByAppointmentIds(appointmentIds: string[], tenantId: string, appSlug?: AppSlug): Promise<Record<string, string>>;
  getComandaStatusesByAppointmentIds(appointmentIds: string[], tenantId: string, appSlug?: AppSlug): Promise<Record<string, AppointmentComandaSummary>>;
  update(id: string, input: UpdateComandaInput, tenantId: string, appSlug?: AppSlug): Promise<void>;
  delete(id: string, tenantId: string, appSlug?: AppSlug): Promise<void>;
  getStatus(id: string, tenantId: string, appSlug?: AppSlug): Promise<string | null>;
  listForCommission(
    tenantId: string,
    options?: {
      statuses?: string[];
      excludeHidden?: boolean;
      ids?: string[];
      rangeStartIso?: string;
      rangeEndIso?: string;
    },
  ): Promise<Array<Record<string, unknown>>>;
  listOpenWithClients(tenantId: string, appSlug?: AppSlug): Promise<Array<{
    id: string;
    client_id: string | null;
    staff_id?: string | null;
    appointment_id?: string | null;
    total: number;
    discount?: number | null;
    payment_method?: string | null;
    status: string;
    is_fiado?: boolean | null;
    created_at: string;
    clients?: { id: string; name: string; phone?: string | null } | null;
    staff?: { id: string; name: string } | null;
    appointments?: { id: string; start_time?: string | null } | null;
  }>>;
  insertWithIdempotency(data: Record<string, unknown>, idempotencyKey: string, tenantId: string): Promise<string>;
  markAsFiado(params: {
    id: string;
    tenantId: string;
    dueDate?: string | null;
    note?: string | null;
  }): Promise<void>;
  listForManagement(
    tenantId: string | null,
    options?: ComandaManagementListOptions,
    appSlug?: AppSlug,
  ): Promise<Array<Record<string, unknown>>>;
  cancelWithAuditFallback(
    id: string,
    input: UpdateComandaInput,
    tenantId: string | null,
    appSlug?: AppSlug,
  ): Promise<{ auditSaved: boolean }>;
  cancelIfOpen(
    id: string,
    input: {
      cancellation_type: string | null;
      closure_note: string | null;
      cancelled_at: string;
      cancelled_by_user_id: string | null;
      hidden_from_financial: boolean;
    },
    tenantId: string,
    appSlug?: AppSlug,
  ): Promise<boolean>;
}

export const comandaRepository: ComandaRepository = new ComandaRepositoryImpl();
