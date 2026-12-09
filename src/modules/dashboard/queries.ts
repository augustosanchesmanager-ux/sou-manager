import { getClientForTable, supabase } from '../../../services/supabaseClient';
import { logSupabaseError as logSupabaseErrorBase } from '../../lib/supabase/errors';
import {
  buildDashboardMetrics,
  buildReturningClients,
  buildRevenueChartData,
  buildUpcomingBirthdays,
  normalizeAppointmentRecord,
  normalizeServiceRecord,
} from './selectors';
import { shouldAppearOnSchedule } from '../../lib/staff/roles';
import { getTodayRangeInSaoPaulo } from './timezone';
import { getTodayDateKey, toLocalDateKey } from '../../utils/dateTimezone';
import type {
  DashboardClient,
  DashboardData,
  DashboardPeriod,
  DashboardProfile,
  DashboardService,
  DashboardStaff,
  TodayDashboardData,
} from './types';

export type DashboardUserRole = 'barber' | 'receptionist' | 'manager' | 'superadmin' | 'unknown';

const APP_SLUG_FOR_DASHBOARD = 'barber' as const;

const logSupabaseError = (label: string, error: unknown) => {
  if (error) {
    logSupabaseErrorBase(label, error);
  }
};

const toDateInput = (date: Date): string => toLocalDateKey(date);

const parseTransactionDate = (value: unknown): Date => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(String(value || ''));
};

const startOfDay = (date: Date): Date => {
  const next = new Date(date);
  next.setHours(0, 0, 0, 0);
  return next;
};

const addDays = (date: Date, days: number): Date => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

const getDashboardPeriodRange = (period: DashboardPeriod) => {
  const today = startOfDay(new Date());

  if (period === 'yesterday') {
    const currentStart = addDays(today, -1);
    const currentEnd = today;
    return {
      currentStart,
      currentEnd,
      previousStart: addDays(currentStart, -1),
      previousEnd: currentStart,
    };
  }

  if (period === 'week') {
    const day = today.getDay();
    const daysSinceMonday = day === 0 ? 6 : day - 1;
    const currentStart = addDays(today, -daysSinceMonday);
    const currentEnd = addDays(currentStart, 7);
    return {
      currentStart,
      currentEnd,
      previousStart: addDays(currentStart, -7),
      previousEnd: currentStart,
    };
  }

  if (period === 'month') {
    const currentStart = new Date(today.getFullYear(), today.getMonth(), 1);
    const currentEnd = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    return {
      currentStart,
      currentEnd,
      previousStart: new Date(today.getFullYear(), today.getMonth() - 1, 1),
      previousEnd: currentStart,
    };
  }

  return {
    currentStart: today,
    currentEnd: addDays(today, 1),
    previousStart: addDays(today, -1),
    previousEnd: today,
  };
};

const fetchServicesWithFallback = async (tenantId: string): Promise<DashboardService[]> => {
  const servicesClient = getClientForTable('services', APP_SLUG_FOR_DASHBOARD);

  const primaryRes = await servicesClient
    .from('services')
    .select('id, name, duration, price')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .order('name');

  if (primaryRes.error) {
    logSupabaseError('services.primary', primaryRes.error);
    const legacyRes = await servicesClient
      .from('services')
      .select('id, name, duration_minutes, price')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('name');

    logSupabaseError('services.legacy-on-error', legacyRes.error);
    return (legacyRes.data || []).map(normalizeServiceRecord);
  }

  if (primaryRes.data && primaryRes.data.length > 0) {
    return primaryRes.data.map(normalizeServiceRecord);
  }

  const fallbackRes = await servicesClient
    .from('services')
    .select('id, name, duration, price')
    .eq('tenant_id', tenantId)
    .neq('active', false)
    .order('name');

  logSupabaseError('services.fallback', fallbackRes.error);
  if (fallbackRes.data && fallbackRes.data.length > 0) {
    return fallbackRes.data.map(normalizeServiceRecord);
  }

  const legacyRes = await servicesClient
    .from('services')
    .select('id, name, duration_minutes, price')
    .eq('tenant_id', tenantId)
    .eq('is_active', true)
    .order('name');

  logSupabaseError('services.legacy', legacyRes.error);
  return (legacyRes.data || []).map(normalizeServiceRecord);
};

export const fetchDashboardData = async ({
  tenantId,
  userId,
  role,
  period = 'today',
}: {
  tenantId: string;
  userId?: string | null;
  role?: DashboardUserRole;
  period?: DashboardPeriod;
}): Promise<DashboardData> => {
  const clientsClient = getClientForTable('clients', APP_SLUG_FOR_DASHBOARD);
  const appointmentsClient = getClientForTable('appointments', APP_SLUG_FOR_DASHBOARD);
  const transactionsClient = getClientForTable('transactions', APP_SLUG_FOR_DASHBOARD);
  const comandasClient = getClientForTable('comandas', APP_SLUG_FOR_DASHBOARD);
  const periodRange = getDashboardPeriodRange(period);
  const isBarber = role === 'barber' && userId;

  const profilePromise = userId
    ? supabase.from('profiles').select('onboarding_completed').eq('id', userId).single()
    : Promise.resolve({ data: null, error: null });

  const [
    clientsRes,
    staffRes,
    servicesList,
    appointmentsRes,
    profileRes,
    transactionsRes,
    previousAppointmentsCountRes,
    last90daysAppointmentsRes,
    currentAppointmentsCountRes,
    openComandasRes,
  ] = await Promise.all([
    clientsClient
      .from('clients')
      .select('id, name, phone, email, birthday, last_visit, avatar')
      .eq('tenant_id', tenantId)
      .order('name'),
    supabase.from('staff').select('id, name, role').eq('tenant_id', tenantId).eq('status', 'active'),
    fetchServicesWithFallback(tenantId),
    (() => {
      let q = appointmentsClient
        .from('appointments')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('hidden_from_schedule', false)
        .neq('status', 'cancelled')
        .gte('start_time', new Date().toISOString())
        .order('start_time', { ascending: true })
        .limit(10);
      if (isBarber) q = q.eq('staff_id', userId);
      return q;
    })(),
    profilePromise,
    (() => {
      if (role === 'receptionist') {
        return Promise.resolve({ data: [], error: null });
      }
      let q = transactionsClient
        .from('transactions')
        .select('*')
        .eq('tenant_id', tenantId)
        .eq('status', 'paid')
        .in('type', ['income', 'expense'])
        .gte('date', toDateInput(periodRange.previousStart))
        .lt('date', toDateInput(periodRange.currentEnd))
        .order('date', { ascending: true });
      if (isBarber) q = q.eq('user_id', userId);
      return q;
    })(),
    (() => {
      let q = appointmentsClient
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('hidden_from_schedule', false)
        .neq('status', 'cancelled')
        .gte('start_time', periodRange.previousStart.toISOString())
        .lt('start_time', periodRange.previousEnd.toISOString());
      if (isBarber) q = q.eq('staff_id', userId);
      return q;
    })(),
    (() => {
      let q = appointmentsClient
        .from('appointments')
        .select('id, client_id, client_name, start_time, status')
        .eq('tenant_id', tenantId)
        .eq('hidden_from_schedule', false)
        .neq('status', 'cancelled')
        .gte('start_time', (() => {
          const d = new Date();
          d.setDate(d.getDate() - 90);
          return d.toISOString();
        })());
      if (isBarber) q = q.eq('staff_id', userId);
      return q;
    })(),
    (() => {
      let q = appointmentsClient
        .from('appointments')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('hidden_from_schedule', false)
        .neq('status', 'cancelled')
        .gte('start_time', periodRange.currentStart.toISOString())
        .lt('start_time', periodRange.currentEnd.toISOString());
      if (isBarber) q = q.eq('staff_id', userId);
      return q;
    })(),
    (() => {
      let q = comandasClient
        .from('comandas')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .eq('status', 'open');
      if (isBarber) q = q.eq('staff_id', userId);
      return q;
    })(),
  ]);

  logSupabaseError('clients', clientsRes.error);
  logSupabaseError('staff', staffRes.error);
  logSupabaseError('appointments', appointmentsRes.error);
  logSupabaseError('profile', profileRes.error);
  logSupabaseError('transactions', transactionsRes.error);
  logSupabaseError('appointments.previous-period-count', previousAppointmentsCountRes.error);
  logSupabaseError('appointments.last-90-days', last90daysAppointmentsRes.error);
  logSupabaseError('appointments.current-period-count', currentAppointmentsCountRes.error);
  logSupabaseError('comandas.open', openComandasRes.error);

  const goalsRes = await supabase
    .from('tenant_goals')
    .select('revenue_goal, appointments_goal, clients_goal')
    .eq('tenant_id', tenantId)
    .eq('active', true)
    .maybeSingle();

  if (goalsRes.error) {
    logSupabaseError('tenant_goals', goalsRes.error);
  }

  const goals = goalsRes.data || { revenue_goal: 0, appointments_goal: 0, clients_goal: 0 };

  const clients = (clientsRes.data || []) as DashboardClient[];
  const staffList = ((staffRes.data || []) as Array<DashboardStaff & { role?: string }>).filter(shouldAppearOnSchedule).map((staff) => ({
    id: staff.id,
    name: staff.name,
  }));

  const todayStr = getTodayDateKey();

  const upcomingClientIds = new Set(
    (appointmentsRes.data || [])
      .map((a: any) => a.client_id)
      .filter(Boolean)
  );

  const clientPhoneMap: Record<string, string> = {};
  (clientsRes.data || []).forEach((client: any) => {
    if (client.id && client.phone) {
      clientPhoneMap[client.id] = client.phone;
    }
  });

  const appointments = (appointmentsRes.data || []).map((apt: any) => {
    const phone = apt.client_phone || clientPhoneMap[apt.client_id] || null;
    return { ...normalizeAppointmentRecord(apt), client_phone: phone };
  });

  const allPeriodTransactions = transactionsRes.data || [];
  const currentTransactions = allPeriodTransactions.filter((transaction: any) => {
    const transactionDate = parseTransactionDate(transaction.date);
    return transactionDate >= periodRange.currentStart && transactionDate < periodRange.currentEnd;
  });
  const previousTransactions = allPeriodTransactions.filter((transaction: any) => {
    const transactionDate = parseTransactionDate(transaction.date);
    return transactionDate >= periodRange.previousStart && transactionDate < periodRange.previousEnd;
  });

  const last90DaysApts = (last90daysAppointmentsRes.data || []) as any[];

  const last60to90daysAppointments = last90DaysApts.filter((a: any) => {
    const d = new Date(a.start_time);
    const cutoff90 = new Date(); cutoff90.setDate(cutoff90.getDate() - 90);
    const cutoff60 = new Date(); cutoff60.setDate(cutoff60.getDate() - 60);
    return d >= cutoff90 && d < cutoff60;
  });

  const last30to60daysAppointments = last90DaysApts.filter((a: any) => {
    const d = new Date(a.start_time);
    const cutoff60 = new Date(); cutoff60.setDate(cutoff60.getDate() - 60);
    const cutoff30 = new Date(); cutoff30.setDate(cutoff30.getDate() - 30);
    return d >= cutoff60 && d < cutoff30;
  });

  const todayAppointmentsByStaff = last90DaysApts.filter((a: any) => {
    return a.start_time && toLocalDateKey(a.start_time) === todayStr;
  });

  const returningClients = buildReturningClients({
    clients,
    appointments: last90DaysApts,
    upcomingClientIds,
  });

  return {
    clients: clientsRes.data || [],
    staffList,
    servicesList,
    appointments,
    upcomingBirthdays: buildUpcomingBirthdays(clientsRes.data || []),
    returningClients,
    chartData: buildRevenueChartData(currentTransactions),
    metrics: buildDashboardMetrics(
      currentTransactions,
      previousTransactions,
      staffList,
      todayAppointmentsByStaff,
      currentAppointmentsCountRes.count || 0,
      previousAppointmentsCountRes.count || 0,
      last90DaysApts,
      last60to90daysAppointments,
      goals.revenue_goal || 0,
      goals.appointments_goal || 0,
    ),
    profile: (profileRes.data as DashboardProfile | null) || null,
    openComandasCount: openComandasRes.count || 0,
  };
};

/**
 * Busca dados operacionais do dia (agenda completa + 6 KPIs).
 * Usa timezone America/Sao_Paulo para definir "hoje".
 * Respeita escopo de barbeiro (staff_id) quando role === 'barber'.
 */
export const fetchTodayDashboardData = async ({
  tenantId,
  userId,
  role,
}: {
  tenantId: string;
  userId?: string | null;
  role?: DashboardUserRole;
}): Promise<TodayDashboardData> => {
  const appointmentsClient = getClientForTable('appointments', APP_SLUG_FOR_DASHBOARD);
  const comandasClient = getClientForTable('comandas', APP_SLUG_FOR_DASHBOARD);
  const todayRange = getTodayRangeInSaoPaulo();
  const isBarber = role === 'barber' && userId;

  let appointmentsQuery = appointmentsClient
    .from('appointments')
    .select('*')
    .eq('tenant_id', tenantId)
    .eq('hidden_from_schedule', false)
    .gte('start_time', todayRange.start)
    .lte('start_time', todayRange.end)
    .order('start_time', { ascending: true });

  if (isBarber) {
    appointmentsQuery = appointmentsQuery.eq('staff_id', userId);
  }

  const appointmentsRes = await appointmentsQuery;
  logSupabaseError('today.appointments', appointmentsRes.error);

  let comandasQuery = comandasClient
    .from('comandas')
    .select('total, closed_at')
    .eq('tenant_id', tenantId)
    .eq('status', 'paid')
    .gte('closed_at', todayRange.start)
    .lte('closed_at', todayRange.end);

  if (isBarber) {
    comandasQuery = comandasQuery.eq('staff_id', userId);
  }

  const [comandasRes, staffRes, clientsRes] = await Promise.all([
    comandasQuery,
    supabase.from('staff').select('id, name').eq('tenant_id', tenantId),
    getClientForTable('clients', APP_SLUG_FOR_DASHBOARD).from('clients').select('id, phone').eq('tenant_id', tenantId),
  ]);

  logSupabaseError('today.comandas_paid', comandasRes.error);

  const staffNameMap: Record<string, string> = {};
  if (staffRes?.data) {
    staffRes.data.forEach((s: any) => {
      staffNameMap[s.id] = s.name;
    });
  }

  const clientPhoneMap: Record<string, string> = {};
  if (clientsRes?.data) {
    clientsRes.data.forEach((c: any) => {
      if (c.phone) clientPhoneMap[c.id] = c.phone;
    });
  }

  const todayAppointments = (appointmentsRes.data || []).map((apt: any) => {
    const normalized = normalizeAppointmentRecord(apt);
    return {
      ...normalized,
      staff_name: normalized.staff_name || (apt.staff_id ? staffNameMap[apt.staff_id] : '') || '',
      client_phone: normalized.client_phone || (apt.client_id ? clientPhoneMap[apt.client_id] : null) || null,
    };
  });

  const totalToday = todayAppointments.length;
  const emAtendimento = todayAppointments.filter((a) => a.status === 'in_progress').length;
  const pendentes = todayAppointments.filter((a) => a.status === 'pending').length;
  const cancelados = todayAppointments.filter((a) => a.status === 'cancelled').length;
  const concluidos = todayAppointments.filter((a) => a.status === 'completed').length;

  const faturamento = (comandasRes.data || []).reduce((sum: number, c: any) => {
    const value = c.total ?? 0;
    return sum + Number(value || 0);
  }, 0);

  return {
    todayAppointments,
    kpis: {
      totalToday,
      faturamento,
      emAtendimento,
      pendentes,
      cancelados,
      concluidos,
    },
    todayRange,
  };
};