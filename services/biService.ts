/**
 * [SMG][SERVICES][BI] biService
 *
 * Consultas agregadas para:
 * - hooks/useStrategicDashboard.ts
 * - pages/BusinessIntelligence.tsx
 * - pages/SupabaseMonitoring.tsx
 */

import { getClientForTable, getScopedClient, supabase } from './supabaseClient';
import { businessDateInTimeZone } from '../shared/dates/timezone';

const BI_PAGE_SIZE = 1000;

export const toSaoPauloIsoBoundary = (
  rawDate: string,
  bound: 'start' | 'end' = 'start',
): string => {
  const trimmed = String(rawDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return bound === 'end'
      ? `${trimmed}T23:59:59.999-03:00`
      : `${trimmed}T00:00:00.000-03:00`;
  }

  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) {
    const todayStr = businessDateInTimeZone();
    return bound === 'end'
      ? `${todayStr}T23:59:59.999-03:00`
      : `${todayStr}T00:00:00.000-03:00`;
  }

  const datePart = businessDateInTimeZone(parsed, 'America/Sao_Paulo');
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const partMap: Record<string, string> = {};
  for (const part of timeParts) {
    partMap[part.type] = part.value;
  }

  const ms = String(parsed.getMilliseconds()).padStart(3, '0');
  const hour = partMap.hour === '24' ? '00' : partMap.hour || '00';
  return `${datePart}T${hour}:${partMap.minute || '00'}:${partMap.second || '00'}.${ms}-03:00`;
};

async function fetchAllPages<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error?: unknown }>,
  pageSize = BI_PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      throw error;
    }

    const chunk = Array.isArray(data) ? data : [];
    rows.push(...chunk);

    if (chunk.length < pageSize) {
      break;
    }
    from += pageSize;
  }

  return rows;
}

export interface StrategicDashboardQueryParams {
  currentStart: string;
  currentEnd: string;
  previousStart: string;
  previousEnd: string;
}

export interface StrategicDashboardRawData {
  currentTransactions: Array<{ id: string; amount: number; date: string }>;
  previousTransactions: Array<{ id: string; amount: number; date: string }>;
  currentAppointments: Array<{
    id: string;
    status: string;
    start_time: string;
    staff_id?: string | null;
    staff_name?: string | null;
  }>;
  clients: Array<{ id: string; created_at: string; last_visit?: string | null }>;
  staff: Array<{ id: string; name: string; avatar?: string | null }>;
  products: Array<{
    id: string;
    name: string;
    stock_quantity?: number | null;
    minimum_stock?: number | null;
  }>;
  clubSubscriptions: Array<{
    id: string;
    status: string;
    next_billing_date?: string | null;
    plan_id?: string | null;
  }>;
  clubPlans: Array<{ id: string; name: string; monthly_price?: number | null }>;
}

export const biService = {
  async fetchStrategicDashboardRaw(
    tenantId: string,
    params: StrategicDashboardQueryParams,
  ): Promise<StrategicDashboardRawData> {
    const barberSupabase = getScopedClient('barber');
    const currentStartIso = toSaoPauloIsoBoundary(params.currentStart, 'start');
    const currentEndIso = toSaoPauloIsoBoundary(params.currentEnd, 'end');
    const previousStartIso = toSaoPauloIsoBoundary(params.previousStart, 'start');
    const previousEndIso = toSaoPauloIsoBoundary(params.previousEnd, 'start');

    const [
      currentTransactions,
      previousTransactions,
      currentAppointments,
      clientsRes,
      staffRes,
      productsRes,
      clubSubsRes,
      clubPlansRes,
    ] = await Promise.all([
      fetchAllPages<{ id: string; amount: number; date: string }>((from, to) =>
        supabase
          .from('transactions')
          .select('id, amount, date')
          .eq('tenant_id', tenantId)
          .eq('type', 'income')
          .eq('status', 'paid')
          .gte('date', currentStartIso)
          .lte('date', currentEndIso)
          .order('date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      fetchAllPages<{ id: string; amount: number; date: string }>((from, to) =>
        supabase
          .from('transactions')
          .select('id, amount, date')
          .eq('tenant_id', tenantId)
          .eq('type', 'income')
          .eq('status', 'paid')
          .gte('date', previousStartIso)
          .lt('date', previousEndIso)
          .order('date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      fetchAllPages<StrategicDashboardRawData['currentAppointments'][number]>((from, to) =>
        supabase
          .from('appointments')
          .select('id, status, start_time, staff_id, staff_name')
          .eq('tenant_id', tenantId)
          .gte('start_time', currentStartIso)
          .lte('start_time', currentEndIso)
          .order('start_time', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to),
      ),
      supabase
        .from('clients')
        .select('id, created_at, last_visit')
        .eq('tenant_id', tenantId),
      supabase
        .from('staff')
        .select('id, name, avatar')
        .eq('tenant_id', tenantId)
        .eq('status', 'active'),
      supabase
        .from('products')
        .select('id, name, stock_quantity, minimum_stock')
        .eq('tenant_id', tenantId),
      barberSupabase
        .from('customer_subscriptions')
        .select('id, status, next_billing_date, plan_id')
        .eq('tenant_id', tenantId)
        .eq('status', 'active'),
      barberSupabase
        .from('customer_plans')
        .select('id, name, monthly_price')
        .eq('tenant_id', tenantId),
    ]);

    return {
      currentTransactions,
      previousTransactions,
      currentAppointments,
      clients: (clientsRes.data || []) as StrategicDashboardRawData['clients'],
      staff: (staffRes.data || []) as StrategicDashboardRawData['staff'],
      products: (productsRes.data || []) as StrategicDashboardRawData['products'],
      clubSubscriptions: (clubSubsRes.data || []) as StrategicDashboardRawData['clubSubscriptions'],
      clubPlans: (clubPlansRes.data || []) as StrategicDashboardRawData['clubPlans'],
    };
  },

  async fetchBiAppointments(tenantId: string, fromIso: string, futureHorizonIso: string) {
    const appointmentsClient = getClientForTable('appointments', 'barber');
    return fetchAllPages<any>((from, to) =>
      appointmentsClient
        .from('appointments')
        .select('id, start_time, staff_id, staff_name, price, status, service_name')
        .eq('tenant_id', tenantId)
        .gte('start_time', fromIso)
        .lte('start_time', futureHorizonIso)
        .order('start_time', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
  },

  async fetchBiTransactions(tenantId: string, fromDate: string, toDate?: string) {
    const transactionsClient = getClientForTable('transactions', 'barber');
    const startIso = toSaoPauloIsoBoundary(fromDate, 'start');
    const endIso = toDate ? toSaoPauloIsoBoundary(toDate, 'end') : null;

    return fetchAllPages<any>((from, to) => {
      let query = transactionsClient
        .from('transactions')
        .select('id, type, amount, category, status, date')
        .eq('tenant_id', tenantId)
        .gte('date', startIso);

      if (endIso) {
        query = query.lte('date', endIso);
      }

      return query
        .order('date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });
  },

  async fetchBiCommissionRecords(tenantId: string, fromIso: string, toIso: string) {
    const commissionClient = getClientForTable('commission_records', 'barber');
    const startIso = toSaoPauloIsoBoundary(fromIso, 'start');
    const endIso = toSaoPauloIsoBoundary(toIso, 'end');

    return fetchAllPages<{
      id: string;
      staff_id?: string | null;
      comanda_id?: string | null;
      comanda_item_id?: string | null;
      gross_value?: number | null;
      net_value?: number | null;
      commission_value?: number | null;
      status?: string | null;
      record_type?: string | null;
      created_at?: string | null;
    }>((from, to) =>
      commissionClient
        .from('commission_records')
        .select('id, staff_id, comanda_id, comanda_item_id, gross_value, net_value, commission_value, status, record_type, created_at')
        .eq('tenant_id', tenantId)
        .eq('status', 'active')
        .eq('record_type', 'commission')
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
  },

  async fetchBiPaidComandas(tenantId: string, fromIso: string, toIso: string) {
    const comandasClient = getClientForTable('comandas', 'barber');
    const startIso = toSaoPauloIsoBoundary(fromIso, 'start');
    const endIso = toSaoPauloIsoBoundary(toIso, 'end');

    return fetchAllPages<{
      id: string;
      staff_id?: string | null;
      total?: number | null;
      status?: string | null;
      financial_effect?: boolean | null;
      closed_at?: string | null;
    }>((from, to) =>
      comandasClient
        .from('comandas')
        .select('id, staff_id, total, status, financial_effect, closed_at')
        .eq('tenant_id', tenantId)
        .in('status', ['paid', 'closed'])
        .gte('closed_at', startIso)
        .lte('closed_at', endIso)
        .order('closed_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to),
    );
  },

  async fetchBankStatementStatuses(tenantId: string) {
    const { data } = await supabase
      .from('bank_statement_transactions')
      .select('status')
      .eq('tenant_id', tenantId);

    return (data || []) as Array<{ status?: string }>;
  },

  async fetchBiExpenses(tenantId: string, fromDate?: string, toDate?: string) {
    const transactionsClient = getClientForTable('transactions', 'barber');
    const startIso = fromDate ? toSaoPauloIsoBoundary(fromDate, 'start') : null;
    const endIso = toDate ? toSaoPauloIsoBoundary(toDate, 'end') : null;

    return fetchAllPages<{ id?: string; category?: string; amount?: number; status?: string | null; date?: string }>((from, to) => {
      let query = transactionsClient
        .from('transactions')
        .select('id, category, amount, status, date')
        .eq('tenant_id', tenantId)
        .eq('type', 'expense')
        .eq('status', 'paid');

      if (startIso) {
        query = query.gte('date', startIso);
      }
      if (endIso) {
        query = query.lte('date', endIso);
      }

      return query
        .order('date', { ascending: true })
        .order('id', { ascending: true })
        .range(from, to);
    });
  },

  async fetchMonitoringSnapshotData() {
    const [usageLogsRes, alertsRes, channelsRes] = await Promise.all([
      supabase
        .from('usage_logs')
        .select('resource_type, value, limit_value, unit, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase
        .from('alerts')
        .select('id, resource_type, message, level, usage_pct, created_at, resolved_at')
        .order('created_at', { ascending: false })
        .limit(200),
      supabase
        .from('notification_channels')
        .select('id, channel_type, target, is_enabled, last_triggered_at')
        .order('created_at', { ascending: true })
        .limit(100),
    ]);

    const normalizedUsageLogsRes = usageLogsRes.data
      ? { ...usageLogsRes, data: [...usageLogsRes.data].reverse() }
      : usageLogsRes;

    return { usageLogsRes: normalizedUsageLogsRes, alertsRes, channelsRes };
  },
};
