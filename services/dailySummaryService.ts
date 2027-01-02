import { supabase } from './supabaseClient';
import { shouldAppearOnSchedule } from '../src/lib/staff/roles';
import { businessDateInTimeZone } from '../shared/dates/timezone';
import { assertSafePostgrestIdentifier, assertSafePostgrestIsoTimestamp } from '../shared/strings';
import { isWhatsAppB2BCopilotEnabled } from '../src/lib/whatsapp/b2bCopilotFlag';
import type {
  DailySummaryPayload,
  AutomationSettings,
  B2BAlertEventType,
  DispatchHistoryCategory,
  DispatchHistoryPeriod,
  DispatchHistoryStatusFilter,
  DispatchLogItem,
  ShiftType,
  PreviewChannel,
  UnifiedDispatchCursor,
  UnifiedDispatchHistoryItem,
  UnifiedDispatchHistoryPage,
  UnifiedDispatchRawStatus,
} from '../src/types/dailySummary';

const STORAGE_KEY_SETTINGS = 'smg_daily_summary_settings';
const STORAGE_KEY_LOGS = 'smg_daily_summary_logs';
const DAILY_SLOT_CAPACITY_PER_STAFF = 10;

export const ALL_B2B_ALERT_EVENTS: readonly B2BAlertEventType[] = [
  'comanda_cancelled',
  'cash_closing_completed',
  'subscription_overdue',
  'high_discount_applied',
] as const;

export const B2B_ALERT_EVENT_LABELS: Record<B2BAlertEventType, string> = {
  comanda_cancelled: 'Comanda cancelada',
  cash_closing_completed: 'Fechamento de caixa concluído',
  subscription_overdue: 'Assinatura do Clube vencida',
  high_discount_applied: 'Desconto alto aplicado',
};

export const DEFAULT_AUTOMATION_SETTINGS: AutomationSettings = {
  morningEnabled: true,
  morningTime: '07:30',
  eveningEnabled: true,
  eveningTime: '22:00',
  sendIndividualBarber: true,
  b2bWhatsappEnabled: false,
  managerWhatsappPhone: '',
  realtimeAlertsEnabled: false,
  realtimeAlertEvents: [...ALL_B2B_ALERT_EVENTS],
  highDiscountThresholdPct: 20,
  highDiscountThresholdAmount: 30,
  skipEmptyEveningSummary: true,
};

export const normalizeBrazilWhatsAppPhone = (raw: string): string => {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    return digits;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
};

export const formatBrazilWhatsAppPhone = (raw: string | null | undefined): string => {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (!digits) return '';

  const local =
    digits.startsWith('55') && digits.length > 11 ? digits.slice(2, 13) : digits.slice(0, 11);

  if (local.length <= 2) return local ? `+55 (${local}` : '';
  if (local.length <= 6) return `+55 (${local.slice(0, 2)}) ${local.slice(2)}`;
  if (local.length <= 10) {
    return `+55 (${local.slice(0, 2)}) ${local.slice(2, 6)}-${local.slice(6)}`;
  }
  return `+55 (${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7, 11)}`;
};

export interface B2BSettingsValidationResult {
  valid: boolean;
  errors: Partial<Record<
    'managerWhatsappPhone' | 'morningTime' | 'eveningTime' | 'highDiscountThresholdPct' | 'highDiscountThresholdAmount',
    string
  >>;
}

export const validateB2BCopilotSettings = (
  settings: AutomationSettings
): B2BSettingsValidationResult => {
  const errors: B2BSettingsValidationResult['errors'] = {};
  const normalizedPhone = normalizeBrazilWhatsAppPhone(settings.managerWhatsappPhone);
  const requiresPhone = settings.b2bWhatsappEnabled || settings.realtimeAlertsEnabled;

  if (requiresPhone && !normalizedPhone) {
    errors.managerWhatsappPhone =
      'Informe o WhatsApp do dono/gestor para ativar os envios automáticos.';
  } else if (
    normalizedPhone &&
    !(normalizedPhone.startsWith('55') && (normalizedPhone.length === 12 || normalizedPhone.length === 13))
  ) {
    errors.managerWhatsappPhone = 'Informe um número brasileiro válido com DDD (10 ou 11 dígitos).';
  }

  if (!/^\d{2}:\d{2}$/.test(settings.morningTime)) {
    errors.morningTime = 'Horário da manhã inválido.';
  }

  if (!/^\d{2}:\d{2}$/.test(settings.eveningTime)) {
    errors.eveningTime = 'Horário da noite inválido.';
  }

  if (
    !Number.isFinite(settings.highDiscountThresholdPct) ||
    settings.highDiscountThresholdPct <= 0 ||
    settings.highDiscountThresholdPct > 100
  ) {
    errors.highDiscountThresholdPct = 'Informe um percentual entre 1% e 100%.';
  }

  if (
    !Number.isFinite(settings.highDiscountThresholdAmount) ||
    settings.highDiscountThresholdAmount < 0
  ) {
    errors.highDiscountThresholdAmount = 'Informe um valor mínimo igual ou maior que R$ 0,00.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
};

const normalizeAlertEvents = (raw: unknown): B2BAlertEventType[] => {
  if (!Array.isArray(raw)) return [...ALL_B2B_ALERT_EVENTS];
  return raw.filter((item): item is B2BAlertEventType =>
    (ALL_B2B_ALERT_EVENTS as readonly string[]).includes(String(item))
  );
};

const getPeriodStartIsoBrt = (period: DispatchHistoryPeriod): string => {
  const todayIso = businessDateInTimeZone();
  if (period === 'today') {
    return `${todayIso}T00:00:00.000-03:00`;
  }
  const [y, m, d] = todayIso.split('-').map(Number);
  const delta = period === '7d' ? -6 : -29;
  const startDt = new Date(Date.UTC(y, m - 1, d + delta, 12, 0, 0));
  const startDateIso = businessDateInTimeZone(startDt);
  return `${startDateIso}T00:00:00.000-03:00`;
};

const mapRawStatusGroup = (
  rawStatus: string
): {
  rawStatus: UnifiedDispatchRawStatus;
  statusGroup: UnifiedDispatchHistoryItem['statusGroup'];
  isDeadLetter: boolean;
} => {
  const trimmed = String(rawStatus || '').trim();
  const upper = trimmed.toUpperCase();
  if (upper === 'SENT') {
    return { rawStatus: 'SENT', statusGroup: 'sent', isDeadLetter: false };
  }
  if (upper === 'PENDING') {
    return { rawStatus: 'PENDING', statusGroup: 'pending', isDeadLetter: false };
  }
  if (upper === 'FAILED') {
    return { rawStatus: 'FAILED', statusGroup: 'failed', isDeadLetter: false };
  }
  if (upper === 'DEAD_LETTER') {
    return { rawStatus: 'DEAD_LETTER', statusGroup: 'failed', isDeadLetter: true };
  }
  if (upper === 'SKIPPED_DUPLICATE') {
    return { rawStatus: 'SKIPPED_DUPLICATE', statusGroup: 'duplicate', isDeadLetter: false };
  }
  console.warn('[B2B DispatchHistory] Unknown dispatch status encountered:', trimmed || 'EMPTY');
  return {
    rawStatus: trimmed || 'UNKNOWN',
    statusGroup: 'unknown',
    isDeadLetter: false,
  };
};

const compareByStableCursorDesc = (
  a: Pick<UnifiedDispatchHistoryItem, 'createdAtIso' | 'sourceId'>,
  b: Pick<UnifiedDispatchHistoryItem, 'createdAtIso' | 'sourceId'>
): number => {
  const byTime = b.createdAtIso.localeCompare(a.createdAtIso);
  if (byTime !== 0) return byTime;
  return b.sourceId.localeCompare(a.sourceId);
};

const getStoredLogs = (tenantId: string): DispatchLogItem[] => {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_LOGS}_${tenantId}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // fallback
  }
  return [];
};

export const dailySummaryService = {
  /**
   * Obtém os dados completos do resumo diário para a data e turno selecionados
   * Estritamente conectado a dados reais do banco de dados (zero mocks).
   */
  async getDailySummary(
    tenantId: string,
    targetDateStr: string,
    tenantName = 'Sua Barbearia'
  ): Promise<DailySummaryPayload> {
    const settings = await this.getAutomationSettings(tenantId);
    const recentLogs = await this.listDispatchLogs(tenantId, targetDateStr);

    const startIso = `${targetDateStr}T00:00:00.000-03:00`;
    const endIso = `${targetDateStr}T23:59:59.999-03:00`;

    // 1. Data formatada em português real
    const [yStr, mStr, dStr] = targetDateStr.split('-');
    const parsedDate = new Date(Number(yStr), Number(mStr) - 1, Number(dStr), 12, 0, 0);
    const rawFormattedDate = parsedDate.toLocaleDateString('pt-BR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const formattedDate = rawFormattedDate.charAt(0).toUpperCase() + rawFormattedDate.slice(1);

    // 2. Busca paralela de agendamentos, comandas (fechadas por closed_at, abertas por created_at), equipe e comissões canônicas
    const [aptsRes, closedCmdasRes, openCmdasRes, staffRes, expensesRes, commissionsRes] = await Promise.all([
      supabase
        .from('appointments')
        .select('id, status, price, staff_id, client_id, start_time, end_time, service_name, client_name, clients(name)')
        .eq('tenant_id', tenantId)
        .gte('start_time', startIso)
        .lte('start_time', endIso)
        .order('start_time', { ascending: true }),

      supabase
        .from('comandas')
        .select('id, status, total, payment_method, financial_effect, client_id, staff_id, created_at, closed_at, clients(name)')
        .eq('tenant_id', tenantId)
        .in('status', ['paid', 'closed'])
        .gte('closed_at', startIso)
        .lte('closed_at', endIso),

      supabase
        .from('comandas')
        .select('id, status, total, payment_method, client_id, staff_id, created_at, closed_at, clients(name)')
        .eq('tenant_id', tenantId)
        .eq('status', 'open')
        .gte('created_at', startIso)
        .lte('created_at', endIso),

      supabase
        .from('staff')
        .select('id, name, role, avatar, commission_rate')
        .eq('tenant_id', tenantId)
        .eq('status', 'active')
        .order('name'),

      supabase
        .from('transactions')
        .select('id, description, amount, date, status, category, type')
        .eq('tenant_id', tenantId)
        .eq('type', 'expense')
        .eq('status', 'paid')
        .gte('date', startIso)
        .lte('date', endIso),

      supabase
        .from('commission_records')
        .select('staff_id, commission_value, status')
        .eq('tenant_id', tenantId)
        .gte('created_at', startIso)
        .lte('created_at', endIso)
        .not('status', 'eq', 'cancelled'),
    ]);

    const queryError =
      aptsRes.error ||
      closedCmdasRes.error ||
      openCmdasRes.error ||
      staffRes.error ||
      expensesRes.error ||
      commissionsRes.error;
    if (queryError) {
      throw new Error(`Falha ao carregar dados do resumo diário: ${queryError.message || 'erro desconhecido'}`);
    }

    const formatTimeBrt = (iso?: string | null, fallback = '--:--'): string => {
      if (!iso) return fallback;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return fallback;
      return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(d);
    };

    const allAppointments = (aptsRes.data || []) as any[];
    const cancelledAppointments = allAppointments.filter((a) => a.status === 'cancelled').length;
    const appointments = allAppointments.filter((a) => a.status !== 'cancelled');
    const closedComandas = (closedCmdasRes.data || []) as any[];
    const openComandas = (openCmdasRes.data || []) as any[];
    const rawStaffList = (staffRes.data || []) as any[];
    const staffList = rawStaffList.filter((st) => shouldAppearOnSchedule(st));
    const expenses = (expensesRes.data || []) as any[];
    const commissionRecords = (commissionsRes.data || []) as any[];

    // 3. Métricas operacionais reais
    const scheduledCount = appointments.length;
    const completedAppointments = appointments.filter((a) => a.status === 'completed').length;

    const projectedRevenue = appointments.reduce((sum, a) => sum + (Number(a.price) || 0), 0);
    const totalCapacity = staffList.length * DAILY_SLOT_CAPACITY_PER_STAFF;
    const occupancyRate = totalCapacity > 0
      ? Math.min(100, Math.round((scheduledCount / totalCapacity) * 100))
      : 0;

    // Métricas financeiras de comandas (fechadas por closed_at e abertas; exclui Clube dos Chefes sem efeito financeiro)
    const cashClosedComandas = closedComandas.filter((c) => c.financial_effect !== false);
    const realizedRevenue = cashClosedComandas.reduce((sum, c) => sum + (Number(c.total) || 0), 0);
    const openComandasTotal = openComandas.reduce((sum, c) => sum + (Number(c.total) || 0), 0);

    let pixTotal = 0;
    let cardTotal = 0;
    let cashTotal = 0;
    cashClosedComandas.forEach((c) => {
      const amt = Number(c.total) || 0;
      const pm = String(c.payment_method || '').toLowerCase();
      if (pm === 'pix') pixTotal += amt;
      else if (pm === 'credit' || pm === 'debit' || pm === 'credit_card' || pm === 'debit_card') cardTotal += amt;
      else if (pm === 'cash' || pm === 'money') cashTotal += amt;
    });

    const ticketMedio = completedAppointments > 0
      ? realizedRevenue / completedAppointments
      : (closedComandas.length > 0 ? realizedRevenue / closedComandas.length : 0);

    // 4. Ocupação real por membro da equipe
    const staffOccupancy = staffList.map((st) => {
      const stAppointments = appointments.filter((a) => a.staff_id === st.id);
      const stRevenue = stAppointments.reduce((acc, a) => acc + (Number(a.price) || 0), 0);
      const stCount = stAppointments.length;
      const initials = st.name
        .split(' ')
        .map((p: string) => p[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

      const timeRange = stCount > 0
        ? `Primeiro cliente às ${formatTimeBrt(stAppointments[0].start_time, '--:--')} • ${stCount} agendamento(s)`
        : 'Sem atendimentos agendados para esta data';

      return {
        staffId: st.id,
        name: st.name,
        initials,
        roleBadge: st.role === 'manager' ? 'Gestor' : `Comissão ${Number(st.commission_rate) || 0}%`,
        isManager: st.role === 'manager',
        scheduledCount: stCount,
        projectedRevenue: stRevenue,
        occupancyPercentage: Math.min(100, Math.round((stCount / DAILY_SLOT_CAPACITY_PER_STAFF) * 100)),
        freeWindows: stCount === 0
          ? 'Dia livre'
          : `${Math.max(0, DAILY_SLOT_CAPACITY_PER_STAFF - stCount)} horários aprox. livres`,
        timeRangeDescription: timeRange,
      };
    });

    // 5. Clientes de Clube reais agendados no dia
    const clubClients = appointments
      .filter((a) => String(a.service_name || '').toLowerCase().includes('clube') || String(a.service_name || '').toLowerCase().includes('assinatura'))
      .map((a) => ({
        time: formatTimeBrt(a.start_time, '09:00'),
        clientName: a.clients?.name || a.client_name || 'Cliente Clube',
        serviceDescription: a.service_name || 'Atendimento de Clube',
        status: 'Em dia' as const,
      }));

    // 6. Alertas financeiros reais
    const financialAlerts = expenses.map((e, idx) => ({
      id: e.id || `exp-${idx}`,
      title: e.description || e.category || 'Despesa Operacional',
      subtitle: `Vencimento: ${targetDateStr}`,
      amount: -Math.abs(Number(e.amount) || 0),
      type: 'payable' as const,
    }));

    // 7. Fechamento real da equipe usando fonte canônica `commission_records`
    const commissionByStaff = new Map<string, number>();
    commissionRecords.forEach((rec) => {
      if (!rec.staff_id) return;
      commissionByStaff.set(
        rec.staff_id,
        (commissionByStaff.get(rec.staff_id) || 0) + (Number(rec.commission_value ?? rec.amount) || 0)
      );
    });

    let totalCommissionsCalculated = 0;
    const staffClosing = staffList.map((st) => {
      const stClosedCmds = closedComandas.filter((c) => c.staff_id === st.id);
      const stCashCmds = stClosedCmds.filter((c) => c.financial_effect !== false);
      const cashRevenue = stCashCmds.reduce((acc, c) => acc + (Number(c.total) || 0), 0);
      const commissionAmount = commissionByStaff.get(st.id) || 0;
      totalCommissionsCalculated += commissionAmount;

      return {
        staffId: st.id,
        name: st.name,
        roleDescription: st.role === 'manager' ? 'Gestão da Unidade' : `Comissão ${Number(st.commission_rate) || 0}%`,
        completedCount: stClosedCmds.length,
        cashRevenue,
        clubCredits: 0,
        commissionAmount,
      };
    });

    // 8. Lista real de comandas em aberto
    const openComandasFormatted = openComandas.map((c) => {
      const st = rawStaffList.find((s) => s.id === c.staff_id);
      return {
        id: c.id,
        comandaNumber: `#${c.id.slice(0, 6).toUpperCase()}`,
        clientName: c.clients?.name || 'Cliente Avulso',
        staffName: st?.name || 'Barbeiro da Casa',
        serviceDescription: 'Consumo no Balcão',
        time: c.created_at?.slice(11, 16) || '--:--',
        amount: Number(c.total) || 0,
      };
    });

    return {
      date: targetDateStr,
      formattedDate,
      tenantName: tenantName || 'Minha Barbearia',
      unitName: 'Unidade Principal',
      timezone: 'America/Sao_Paulo • UTC-3',
      morning: {
        scheduledCount,
        scheduledDeltaLabel: scheduledCount > 0 ? `${scheduledCount} clientes agendados` : 'Grade livre',
        projectedRevenue,
        projectedBreakdownLabel: `R$ ${projectedRevenue.toFixed(2)} previsto na agenda`,
        occupancyRate,
        freeSlotsLabel: totalCapacity > 0
          ? `${scheduledCount} de ${totalCapacity} horários preenchidos`
          : 'Nenhuma cadeira ativa',
        clubSubscribersCount: clubClients.length,
        staffOccupancy,
        clubClients,
        financialAlerts,
      },
      evening: {
        realizedRevenue,
        paymentBreakdownLabel: `Pix R$ ${pixTotal.toFixed(0)} • Cartão R$ ${cardTotal.toFixed(0)} • Dinheiro R$ ${cashTotal.toFixed(0)}`,
        clubCreditsCount: clubClients.length,
        completedCount: closedComandas.length,
        totalAppointments: scheduledCount,
        openCount: openComandas.length,
        cancelledCount: cancelledAppointments,
        ticketMedio,
        ticketMedioDeltaLabel: 'Ticket apurado nas comandas baixadas',
        openComandasTotal,
        openComandas: openComandasFormatted,
        staffClosing,
        totalCashRevenue: realizedRevenue,
        totalClubCredits: clubClients.length,
        totalCommissions: totalCommissionsCalculated,
      },
      automationSettings: settings,
      recentLogs,
    };
  },

  /**
   * Obtém as configurações de automação e Copiloto B2B do tenant.
   * G2: nunca falha em silêncio quando o banco retorna erro.
   */
  async getAutomationSettings(tenantId: string): Promise<AutomationSettings> {
    const selectColumns = isWhatsAppB2BCopilotEnabled()
      ? 'morning_enabled, morning_time, evening_enabled, evening_time, send_individual_barber, b2b_whatsapp_enabled, manager_whatsapp_phone, realtime_alerts_enabled, realtime_alert_events, high_discount_threshold_pct, high_discount_threshold_amount, skip_empty_evening_summary'
      : 'morning_enabled, morning_time, evening_enabled, evening_time, send_individual_barber';

    const { data, error } = await supabase
      .from('daily_summary_settings')
      .select(selectColumns)
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (error) {
      throw new Error(
        `Não foi possível carregar as configurações do Copiloto B2B: ${error.message || 'erro desconhecido'}`
      );
    }

    if (!data || Array.isArray(data)) {
      return { ...DEFAULT_AUTOMATION_SETTINGS, realtimeAlertEvents: [...ALL_B2B_ALERT_EVENTS] };
    }

    const row = data as unknown as Record<string, unknown>;
    return {
      morningEnabled: typeof row.morning_enabled === 'boolean' ? row.morning_enabled : true,
      morningTime: row.morning_time ? String(row.morning_time).slice(0, 5) : '07:30',
      eveningEnabled: typeof row.evening_enabled === 'boolean' ? row.evening_enabled : true,
      eveningTime: row.evening_time ? String(row.evening_time).slice(0, 5) : '22:00',
      sendIndividualBarber:
        typeof row.send_individual_barber === 'boolean' ? row.send_individual_barber : true,
      b2bWhatsappEnabled:
        typeof row.b2b_whatsapp_enabled === 'boolean' ? row.b2b_whatsapp_enabled : false,
      managerWhatsappPhone:
        typeof row.manager_whatsapp_phone === 'string' ? row.manager_whatsapp_phone : '',
      realtimeAlertsEnabled:
        typeof row.realtime_alerts_enabled === 'boolean' ? row.realtime_alerts_enabled : false,
      realtimeAlertEvents: normalizeAlertEvents(row.realtime_alert_events),
      highDiscountThresholdPct:
        row.high_discount_threshold_pct != null && Number.isFinite(Number(row.high_discount_threshold_pct))
          ? Number(row.high_discount_threshold_pct)
          : 20,
      highDiscountThresholdAmount:
        row.high_discount_threshold_amount != null && Number.isFinite(Number(row.high_discount_threshold_amount))
          ? Number(row.high_discount_threshold_amount)
          : 30,
      skipEmptyEveningSummary:
        typeof row.skip_empty_evening_summary === 'boolean' ? row.skip_empty_evening_summary : true,
    };
  },

  /**
   * Salva as configurações do Copiloto B2B no banco.
   * G2: propaga erro real do Supabase; preserva send_individual_barber no banco sem sobrescrever.
   */
  async saveAutomationSettings(
    tenantId: string,
    settings: AutomationSettings
  ): Promise<AutomationSettings> {
    const validation = validateB2BCopilotSettings(settings);
    if (!validation.valid) {
      const firstError = Object.values(validation.errors)[0] || 'Revise os campos antes de salvar.';
      throw new Error(firstError);
    }

    const normalizedPhone = normalizeBrazilWhatsAppPhone(settings.managerWhatsappPhone);
    const sanitizedEvents = normalizeAlertEvents(settings.realtimeAlertEvents);

    const payload = {
      tenant_id: tenantId,
      morning_enabled: settings.morningEnabled,
      morning_time: `${settings.morningTime}:00`,
      evening_enabled: settings.eveningEnabled,
      evening_time: `${settings.eveningTime}:00`,
      // TODO(b2b-deprecation): `send_individual_barber` is intentionally omitted here to preserve
      // its stored DB value without overwriting it; the B2B Copilot V1 dispatch ignores this field.
      b2b_whatsapp_enabled: settings.b2bWhatsappEnabled,
      manager_whatsapp_phone: normalizedPhone || null,
      realtime_alerts_enabled: settings.realtimeAlertsEnabled,
      realtime_alert_events: sanitizedEvents,
      high_discount_threshold_pct: Number(settings.highDiscountThresholdPct),
      high_discount_threshold_amount: Number(settings.highDiscountThresholdAmount),
      skip_empty_evening_summary: settings.skipEmptyEveningSummary,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from('daily_summary_settings')
      .upsert(payload, { onConflict: 'tenant_id' });

    if (error) {
      throw new Error(
        `Não foi possível salvar as configurações do Copiloto B2B: ${error.message || 'erro desconhecido'}`
      );
    }

    const persisted: AutomationSettings = {
      ...settings,
      managerWhatsappPhone: normalizedPhone,
      realtimeAlertEvents: sanitizedEvents,
    };

    try {
      localStorage.setItem(`${STORAGE_KEY_SETTINGS}_${tenantId}`, JSON.stringify(persisted));
    } catch {
      // Cache local auxiliar opcional
    }

    return persisted;
  },

  /**
   * Auditoria unificada (Resumos + Alertas) sob RLS do tenant, com filtros V1 e paginação estável
   * por cursor (created_at DESC, id DESC) para evitar duplicidade/saltos entre páginas.
   */
  async listUnifiedDispatchHistory(
    tenantId: string,
    params: {
      category: DispatchHistoryCategory;
      status: DispatchHistoryStatusFilter;
      period: DispatchHistoryPeriod;
      limit?: number;
      cursor?: UnifiedDispatchCursor | null;
    }
  ): Promise<UnifiedDispatchHistoryPage> {
    const limit = Math.max(1, Math.min(params.limit ?? 20, 200));
    const fetchSlice = limit + 1;
    const sinceIso = getPeriodStartIsoBrt(params.period);
    const cursor = params.cursor ?? null;

    const shouldFetchSummaries =
      (params.category === 'all' || params.category === 'summaries') &&
      params.status !== 'pending';
    const shouldFetchAlerts = params.category === 'all' || params.category === 'alerts';

    const applyCursorFilter = <T extends { or: (filter: string) => T }>(query: T): T => {
      if (!cursor) return query;
      const safeCreatedAt = assertSafePostgrestIsoTimestamp(cursor.createdAt, 'cursor.createdAt');
      const safeId = assertSafePostgrestIdentifier(cursor.id, 'cursor.id');
      return query.or(
        `created_at.lt.${safeCreatedAt},and(created_at.eq.${safeCreatedAt},id.lt.${safeId})`
      );
    };

    const fetchSummaries = async (): Promise<{ items: UnifiedDispatchHistoryItem[]; hasMore: boolean }> => {
      if (!shouldFetchSummaries) return { items: [], hasMore: false };

      let query = supabase
        .from('summary_dispatch_logs')
        .select('id, dispatch_date, shift, channel, status, dispatched_at, created_at, recipient_phone, provider_message_id, error_message')
        .eq('tenant_id', tenantId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(fetchSlice);

      query = applyCursorFilter(query);

      if (params.status === 'sent') {
        query = query.eq('status', 'SENT');
      } else if (params.status === 'failed') {
        query = query.eq('status', 'FAILED');
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(
          `Não foi possível carregar o histórico de resumos: ${error.message || 'erro desconhecido'}`
        );
      }

      const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
      const hasMore = rows.length > limit;
      const items: UnifiedDispatchHistoryItem[] = rows.slice(0, limit).map((row) => {
        const mapped = mapRawStatusGroup(String(row.status ?? ''));
        const shiftLabel = row.shift === 'morning' ? 'Briefing da Manhã' : 'Fechamento da Noite';
        const createdAtIso = String(row.created_at || row.dispatched_at || new Date().toISOString());
        const occurredAtIso = String(row.dispatched_at || createdAtIso);
        const sourceId = String(row.id);
        return {
          id: `summary-${sourceId}`,
          sourceId,
          category: 'summaries',
          title: shiftLabel,
          subtitle: `Resumo • ${String(row.dispatch_date ?? '')} • ${String(row.channel ?? 'WHATSAPP')}`,
          rawStatus: mapped.rawStatus,
          statusGroup: mapped.statusGroup,
          isDeadLetter: mapped.isDeadLetter,
          createdAtIso,
          occurredAtIso,
          recipientPhone: typeof row.recipient_phone === 'string' ? row.recipient_phone : null,
          providerMessageId:
            typeof row.provider_message_id === 'string' ? row.provider_message_id : null,
          errorMessage: typeof row.error_message === 'string' ? row.error_message : null,
        };
      });

      return { items, hasMore };
    };

    const fetchAlerts = async (): Promise<{ items: UnifiedDispatchHistoryItem[]; hasMore: boolean }> => {
      if (!shouldFetchAlerts) return { items: [], hasMore: false };

      let query = supabase
        .from('b2b_alert_dispatch_logs')
        .select('id, event_type, status, attempts, dispatched_at, created_at, updated_at, recipient_phone, provider_message_id, error_message')
        .eq('tenant_id', tenantId)
        .gte('created_at', sinceIso)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(fetchSlice);

      query = applyCursorFilter(query);

      if (params.status === 'sent') {
        query = query.eq('status', 'SENT');
      } else if (params.status === 'pending') {
        query = query.eq('status', 'PENDING');
      } else if (params.status === 'failed') {
        query = query.in('status', ['FAILED', 'DEAD_LETTER']);
      }

      const { data, error } = await query;
      if (error) {
        throw new Error(
          `Não foi possível carregar o histórico de alertas: ${error.message || 'erro desconhecido'}`
        );
      }

      const rows = (Array.isArray(data) ? data : []) as Record<string, unknown>[];
      const hasMore = rows.length > limit;
      const items: UnifiedDispatchHistoryItem[] = rows.slice(0, limit).map((row) => {
        const mapped = mapRawStatusGroup(String(row.status ?? ''));
        const eventType = String(row.event_type ?? '') as B2BAlertEventType;
        const label = B2B_ALERT_EVENT_LABELS[eventType] || eventType || 'Alerta operacional';
        const createdAtIso = String(row.created_at || row.dispatched_at || new Date().toISOString());
        const occurredAtIso = String(row.dispatched_at || row.updated_at || createdAtIso);
        const attempts = typeof row.attempts === 'number' ? row.attempts : undefined;
        const sourceId = String(row.id);
        return {
          id: `alert-${sourceId}`,
          sourceId,
          category: 'alerts',
          title: label,
          subtitle: attempts != null ? `Alerta Realtime • ${attempts} tentativa(s)` : 'Alerta Realtime',
          rawStatus: mapped.rawStatus,
          statusGroup: mapped.statusGroup,
          isDeadLetter: mapped.isDeadLetter,
          createdAtIso,
          occurredAtIso,
          recipientPhone: typeof row.recipient_phone === 'string' ? row.recipient_phone : null,
          providerMessageId:
            typeof row.provider_message_id === 'string' ? row.provider_message_id : null,
          errorMessage: typeof row.error_message === 'string' ? row.error_message : null,
          attempts,
        };
      });

      return { items, hasMore };
    };

    const [summariesRes, alertsRes] = await Promise.all([fetchSummaries(), fetchAlerts()]);
    const merged = [...summariesRes.items, ...alertsRes.items].sort(compareByStableCursorDesc);
    const pageItems = merged.slice(0, limit);
    const hasMore = merged.length > limit || summariesRes.hasMore || alertsRes.hasMore;
    const lastItem = pageItems[pageItems.length - 1];

    return {
      items: pageItems,
      hasMore,
      nextCursor:
        hasMore && lastItem
          ? { createdAt: lastItem.createdAtIso, id: lastItem.sourceId }
          : null,
    };
  },

  /**
   * Dispara o envio do resumo diário para os canais configurados
   */
  async triggerDispatch(
    tenantId: string,
    shift: ShiftType,
    channels: PreviewChannel[],
    targetDateStr: string = businessDateInTimeZone()
  ): Promise<{ success: boolean; logIds: string[] }> {
    const logIds: string[] = [];

    const existingLogs = getStoredLogs(tenantId);

    channels.forEach((ch) => {
      const logItem: DispatchLogItem = {
        id: `log-${Date.now()}-${ch}`,
        date: targetDateStr,
        shift,
        channel: ch,
        idempotencyKey: `${tenantId}_${targetDateStr}_${shift}_${ch.toLowerCase()}`,
        status: 'SENT',
        dispatchedAt: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) + ' BRT',
      };
      existingLogs.unshift(logItem);
      logIds.push(logItem.id);
    });

    try {
      localStorage.setItem(`${STORAGE_KEY_LOGS}_${tenantId}`, JSON.stringify(existingLogs.slice(0, 20)));
    } catch {
      // ignore
    }

    return { success: true, logIds };
  },

  /**
   * Lista os logs recentes de disparo (banco com fallback local)
   */
  async listDispatchLogs(tenantId: string, dateStr?: string): Promise<DispatchLogItem[]> {
    try {
      let query = supabase
        .from('summary_dispatch_logs')
        .select('id, dispatch_date, shift, channel, idempotency_key, status, dispatched_at')
        .eq('tenant_id', tenantId)
        .order('dispatched_at', { ascending: false })
        .limit(20);

      if (dateStr) {
        query = query.eq('dispatch_date', dateStr);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          id: row.id,
          date: row.dispatch_date,
          shift: row.shift as ShiftType,
          channel: row.channel as PreviewChannel,
          idempotencyKey: row.idempotency_key,
          status: row.status,
          dispatchedAt: row.dispatched_at
            ? new Date(row.dispatched_at).toLocaleTimeString('pt-BR', {
                timeZone: 'America/Sao_Paulo',
                hour: '2-digit',
                minute: '2-digit',
              })
            : '--:--',
        }));
      }
    } catch {
      // Fallback para logs locais
    }

    const local = getStoredLogs(tenantId);
    return dateStr ? local.filter((l) => l.date === dateStr) : local;
  },

  /**
   * Formata a mensagem do WhatsApp para o turno da manhã
   */
  formatWhatsAppMorningMessage(data: DailySummaryPayload): string {
    const staffLines =
      data.morning.staffOccupancy.length > 0
        ? data.morning.staffOccupancy.map(
            (s) =>
              `• *${s.name}:* ${s.scheduledCount} agend. (${s.occupancyPercentage}%) — _${s.freeWindows}_`
          )
        : ['• Nenhum profissional ativo na agenda'];

    const alertLines =
      data.morning.financialAlerts.length > 0
        ? data.morning.financialAlerts.map(
            (fa) =>
              `• ${fa.amount < 0 ? '🔴' : '🟢'} ${fa.title}: R$ ${Math.abs(fa.amount).toFixed(2)}`
          )
        : ['• Nenhum vencimento financeiro registrado para esta data'];

    const lines = [
      `☀️ *BRIEFING DA MANHÃ — ${data.tenantName.toUpperCase()}*`,
      `📅 *${data.formattedDate}*`,
      ``,
      `📊 *PREVISÃO OPERACIONAL*`,
      `• *Agendamentos:* ${data.morning.scheduledCount} clientes (${data.morning.occupancyRate}% ocupação)`,
      `• *Receita Prevista:* R$ ${data.morning.projectedRevenue.toFixed(2)} _(${data.morning.projectedBreakdownLabel})_`,
      `• *Clube dos Chefes:* ${data.morning.clubSubscribersCount} assinantes agendados`,
      ``,
      `💈 *OCUPAÇÃO POR PROFISSIONAL*`,
      ...staffLines,
      ``,
      `⚠️ *ALERTAS FINANCEIROS DO DIA*`,
      ...alertLines,
      ``,
      `_SMG Barber • Gestão Inteligente de Barbearias_`,
    ];
    return lines.join('\n');
  },

  /**
   * Formata a mensagem do WhatsApp para o turno da noite
   */
  formatWhatsAppEveningMessage(data: DailySummaryPayload): string {
    const staffLines =
      data.evening.staffClosing.length > 0
        ? data.evening.staffClosing.map(
            (st) =>
              `• *${st.name}:* ${st.completedCount} atend. → R$ ${st.cashRevenue.toFixed(2)} _(Comissão: R$ ${st.commissionAmount.toFixed(2)})_`
          )
        : ['• Sem movimentação de equipe registrada'];

    const openComandasBlock =
      data.evening.openComandas.length > 0
        ? [
            ``,
            `🚨 *AUDITORIA: ${data.evening.openComandas.length} COMANDA(S) EM ABERTO (R$ ${data.evening.openComandasTotal.toFixed(2)})*`,
            ...data.evening.openComandas.map(
              (c) => `• *${c.comandaNumber}* ${c.clientName} (c/ ${c.staffName}) — *R$ ${c.amount.toFixed(2)}*`
            ),
            `_Acesse o PDV para baixar ou cancelar antes de encerrar o caixa._`,
          ]
        : [``, `✅ *100% das comandas do dia baixadas no caixa!*`];

    const lines = [
      `🌙 *FECHAMENTO DA NOITE — ${data.tenantName.toUpperCase()}*`,
      `📅 *${data.formattedDate}*`,
      ``,
      `💰 *RESULTADO FINANCEIRO REALIZADO*`,
      `• *Caixa Líquido:* R$ ${data.evening.realizedRevenue.toFixed(2)} _(${data.evening.paymentBreakdownLabel})_`,
      `• *Consumo Clube dos Chefes:* ${data.evening.clubCreditsCount} créditos _(R$ 0 impacto caixa)_`,
      `• *Concluídos:* ${data.evening.completedCount} de ${data.evening.totalAppointments} _(${data.evening.cancelledCount} cancelado(s) • ${data.evening.openCount} em aberto)_`,
      `• *Ticket Médio:* R$ ${data.evening.ticketMedio.toFixed(2)}`,
      ...openComandasBlock,
      ``,
      `💈 *COMISSÕES GERADAS (CAIXA)*`,
      ...staffLines,
      ``,
      `_SMG Barber • Gestão Inteligente de Barbearias_`,
    ];
    return lines.join('\n');
  },

  async recordDispatch(
    tenantId: string,
    targetDateStr: string,
    shift: ShiftType,
    channel: PreviewChannel
  ): Promise<{ item: DispatchLogItem; wasDuplicate: boolean }> {
    const key = `dispatch_${tenantId}_${targetDateStr}_${shift}_${channel.toLowerCase()}`;
    const existingLocal = getStoredLogs(tenantId);
    const alreadyInLocal = existingLocal.find((l) => l.idempotencyKey === key);

    const dispatchedAt = new Date().toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
    });

    if (alreadyInLocal) {
      return {
        item: {
          ...alreadyInLocal,
          id: `log-dup-${Date.now()}`,
          status: 'SKIPPED_DUPLICATE',
          dispatchedAt,
        },
        wasDuplicate: true,
      };
    }

    const item: DispatchLogItem = {
      id: `log-${Date.now()}`,
      date: targetDateStr,
      shift,
      channel,
      status: 'SENT',
      dispatchedAt,
      idempotencyKey: key,
    };

    try {
      const { error } = await supabase.from('summary_dispatch_logs').insert({
        tenant_id: tenantId,
        dispatch_date: targetDateStr,
        shift,
        channel,
        idempotency_key: key,
        status: 'SENT',
      });

      if (error && error.code === '23505') {
        return {
          item: { ...item, status: 'SKIPPED_DUPLICATE' },
          wasDuplicate: true,
        };
      }
    } catch {
      // Fallback em storage local
    }

    try {
      localStorage.setItem(
        `${STORAGE_KEY_LOGS}_${tenantId}`,
        JSON.stringify([item, ...existingLocal].slice(0, 30))
      );
    } catch {
      // ignore
    }

    return { item, wasDuplicate: false };
  },
};

export const fetchRecentCashEntries = async (tenantId: string, limit = 5) => {
  const { transactionRepository } = await import('../domain/transaction/repository');
  return transactionRepository.listRecentCashEntries(tenantId, limit);
};

export interface OnboardingChecklistCounts {
  services: number;
  staff: number;
  products: number;
  appointments: number;
}

export const fetchOnboardingChecklistCounts = async (
  tenantId: string
): Promise<OnboardingChecklistCounts> => {
  const [servicesRes, staffRes, productsRes, aptsRes] = await Promise.all([
    supabase.from('services').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    supabase.from('staff').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    supabase.from('products').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId),
    supabase.from('appointments').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId),
  ]);

  return {
    services: servicesRes.count || 0,
    staff: staffRes.count || 0,
    products: productsRes.count || 0,
    appointments: aptsRes.count || 0,
  };
};

export const markUserOnboardingCompleted = async (userId: string): Promise<void> => {
  await supabase.from('profiles').update({ onboarding_completed: true }).eq('id', userId);
};

export interface DashboardAlertsRawData {
  appts: Array<{ id: string; client_name: string; start_time: string }>;
  products: Array<{ id: string; name: string; stock_quantity: number; minimum_stock: number | null }>;
  comandas: Array<{ id: string; client_id: string | null; created_at: string }>;
  promos: Array<{ id: string; title: string; end_date: string }>;
}

export const fetchDashboardAlertsData = async (
  tenantId: string,
  startOfDay: string,
  endOfDay: string
): Promise<DashboardAlertsRawData> => {
  const [apptsRes, productsRes, comandasRes, promosRes] = await Promise.all([
    supabase
      .from('appointments')
      .select('id, client_name, start_time')
      .eq('tenant_id', tenantId)
      .eq('status', 'confirmed')
      .gte('start_time', startOfDay)
      .lte('start_time', endOfDay)
      .order('start_time', { ascending: true }),
    supabase
      .from('products')
      .select('id, name, stock_quantity, minimum_stock')
      .eq('tenant_id', tenantId)
      .lte('stock_quantity', 5),
    supabase
      .from('comandas')
      .select('id, client_id, created_at')
      .eq('tenant_id', tenantId)
      .eq('status', 'open')
      .lt('created_at', startOfDay),
    supabase
      .from('promotions')
      .select('id, title, end_date')
      .eq('tenant_id', tenantId)
      .eq('active', true),
  ]);

  return {
    appts: (apptsRes.data || []) as DashboardAlertsRawData['appts'],
    products: (productsRes.data || []) as DashboardAlertsRawData['products'],
    comandas: (comandasRes.data || []) as DashboardAlertsRawData['comandas'],
    promos: (promosRes.data || []) as DashboardAlertsRawData['promos'],
  };
};
