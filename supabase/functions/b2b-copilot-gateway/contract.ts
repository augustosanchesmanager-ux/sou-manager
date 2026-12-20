/**
 * [SMG][EDGE][B2B-COPILOT] b2b-copilot-gateway contract (Fase B — n8n PULL/OUTBOX)
 *
 * Pure helpers for fail-closed secret verification, strict action allowlist,
 * quiet-hours evaluation (22:00-08:00 America/Sao_Paulo), empty evening summary guard,
 * high-discount threshold evaluation, and deterministic pt-BR WhatsApp templates.
 * Zero Deno-only dependencies so it can be unit-tested directly in Vitest.
 */

const textEncoder = new TextEncoder();

export const B2B_COPILOT_SECRET_HEADER = 'x-b2b-copilot-secret';
export const DEFAULT_B2B_TIMEZONE = 'America/Sao_Paulo';
export const DEFAULT_MORNING_TIME = '07:30';
export const DEFAULT_EVENING_TIME = '22:00';
export const QUIET_HOURS_START_HOUR = 22;
export const QUIET_HOURS_END_HOUR = 8;

export const ALLOWED_B2B_GATEWAY_ACTIONS = new Set([
  'fetch_daily_summaries',
  'record_summary_dispatch',
  'claim_pending_alerts',
  'ack_alert_dispatch',
] as const);

export type B2bGatewayAction =
  | 'fetch_daily_summaries'
  | 'record_summary_dispatch'
  | 'claim_pending_alerts'
  | 'ack_alert_dispatch';

export type B2bSummaryShift = 'morning' | 'evening';

export type B2bAlertEventType =
  | 'comanda_cancelled'
  | 'cash_closing_completed'
  | 'subscription_overdue'
  | 'high_discount_applied';

export type B2bDispatchStatus = 'SENT' | 'SKIPPED_DUPLICATE' | 'FAILED';

export function timingSafeEqual(left: string, right: string): boolean {
  const leftBytes = textEncoder.encode(left);
  const rightBytes = textEncoder.encode(right);
  if (leftBytes.length !== rightBytes.length) return false;

  let diff = 0;
  for (let i = 0; i < leftBytes.length; i++) {
    diff |= leftBytes[i] ^ rightBytes[i];
  }
  return diff === 0;
}

export type ValidatedB2bGatewayRequest =
  | {
      valid: true;
      action: 'fetch_daily_summaries';
      targetDate: string | null;
      shift: B2bSummaryShift;
      ignoreSchedule: boolean;
    }
  | {
      valid: true;
      action: 'record_summary_dispatch';
      tenantId: string;
      dispatchDate: string;
      shift: B2bSummaryShift;
      idempotencyKey: string;
      status: B2bDispatchStatus;
      recipientPhone: string | null;
      providerMessageId: string | null;
      errorMessage: string | null;
      payloadSummary: Record<string, unknown>;
    }
  | {
      valid: true;
      action: 'claim_pending_alerts';
      limit: number;
    }
  | {
      valid: true;
      action: 'ack_alert_dispatch';
      alertId: string;
      tenantId: string;
      status: B2bDispatchStatus;
      providerMessageId: string | null;
      errorMessage: string | null;
    }
  | {
      valid: false;
      code: string;
      error: string;
    };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_KEY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidDispatchStatus(value: unknown): value is B2bDispatchStatus {
  return value === 'SENT' || value === 'SKIPPED_DUPLICATE' || value === 'FAILED';
}

export function validateB2bGatewayRequest(raw: unknown): ValidatedB2bGatewayRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, code: 'INVALID_PAYLOAD', error: 'Payload JSON inválido.' };
  }

  const body = raw as Record<string, unknown>;
  const action = typeof body.action === 'string' ? body.action.trim() : '';

  if (!ALLOWED_B2B_GATEWAY_ACTIONS.has(action as B2bGatewayAction)) {
    return {
      valid: false,
      code: 'FORBIDDEN_ACTION',
      error: 'Ação não permitida no b2b-copilot-gateway.',
    };
  }

  if (action === 'fetch_daily_summaries') {
    const rawShift = typeof body.shift === 'string' ? body.shift.trim().toLowerCase() : 'evening';
    if (rawShift !== 'morning' && rawShift !== 'evening') {
      return { valid: false, code: 'INVALID_SHIFT', error: 'shift deve ser morning ou evening.' };
    }

    let targetDate: string | null = null;
    if (body.targetDate !== undefined && body.targetDate !== null && body.targetDate !== '') {
      const candidate = String(body.targetDate).trim();
      if (!DATE_KEY_REGEX.test(candidate)) {
        return {
          valid: false,
          code: 'INVALID_DATE',
          error: 'targetDate deve estar no formato YYYY-MM-DD.',
        };
      }
      targetDate = candidate;
    }

    return {
      valid: true,
      action: 'fetch_daily_summaries',
      targetDate,
      shift: rawShift,
      ignoreSchedule: Boolean(body.ignoreSchedule),
    };
  }

  if (action === 'record_summary_dispatch') {
    const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
    const dispatchDate = typeof body.dispatchDate === 'string' ? body.dispatchDate.trim() : '';
    const rawShift = typeof body.shift === 'string' ? body.shift.trim().toLowerCase() : '';
    const idempotencyKey =
      typeof body.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const rawStatus = typeof body.status === 'string' ? body.status.trim().toUpperCase() : '';

    if (!UUID_REGEX.test(tenantId)) {
      return { valid: false, code: 'INVALID_TENANT_ID', error: 'tenantId inválido.' };
    }
    if (!DATE_KEY_REGEX.test(dispatchDate)) {
      return { valid: false, code: 'INVALID_DATE', error: 'dispatchDate inválido (YYYY-MM-DD).' };
    }
    if (rawShift !== 'morning' && rawShift !== 'evening') {
      return { valid: false, code: 'INVALID_SHIFT', error: 'shift deve ser morning ou evening.' };
    }
    if (!idempotencyKey) {
      return { valid: false, code: 'MISSING_IDEMPOTENCY_KEY', error: 'idempotencyKey obrigatório.' };
    }
    if (!isValidDispatchStatus(rawStatus)) {
      return {
        valid: false,
        code: 'INVALID_STATUS',
        error: 'status deve ser SENT, SKIPPED_DUPLICATE ou FAILED.',
      };
    }

    const payloadSummary =
      body.payloadSummary && typeof body.payloadSummary === 'object' && !Array.isArray(body.payloadSummary)
        ? (body.payloadSummary as Record<string, unknown>)
        : {};

    return {
      valid: true,
      action: 'record_summary_dispatch',
      tenantId,
      dispatchDate,
      shift: rawShift,
      idempotencyKey,
      status: rawStatus,
      recipientPhone:
        typeof body.recipientPhone === 'string' && body.recipientPhone.trim()
          ? body.recipientPhone.trim()
          : null,
      providerMessageId:
        typeof body.providerMessageId === 'string' && body.providerMessageId.trim()
          ? body.providerMessageId.trim()
          : null,
      errorMessage:
        typeof body.errorMessage === 'string' && body.errorMessage.trim()
          ? body.errorMessage.trim().slice(0, 500)
          : null,
      payloadSummary,
    };
  }

  if (action === 'claim_pending_alerts') {
    const parsedLimit = Number(body.limit ?? 20);
    const limit = Number.isFinite(parsedLimit)
      ? Math.min(50, Math.max(1, Math.trunc(parsedLimit)))
      : 20;

    return {
      valid: true,
      action: 'claim_pending_alerts',
      limit,
    };
  }

  // ack_alert_dispatch
  const alertId = typeof body.alertId === 'string' ? body.alertId.trim() : '';
  const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
  const rawStatus = typeof body.status === 'string' ? body.status.trim().toUpperCase() : '';

  if (!UUID_REGEX.test(alertId)) {
    return { valid: false, code: 'INVALID_ALERT_ID', error: 'alertId inválido.' };
  }
  if (!UUID_REGEX.test(tenantId)) {
    return { valid: false, code: 'INVALID_TENANT_ID', error: 'tenantId inválido.' };
  }
  if (!isValidDispatchStatus(rawStatus)) {
    return {
      valid: false,
      code: 'INVALID_STATUS',
      error: 'status deve ser SENT, SKIPPED_DUPLICATE ou FAILED.',
    };
  }

  return {
    valid: true,
    action: 'ack_alert_dispatch',
    alertId,
    tenantId,
    status: rawStatus,
    providerMessageId:
      typeof body.providerMessageId === 'string' && body.providerMessageId.trim()
        ? body.providerMessageId.trim()
        : null,
    errorMessage:
      typeof body.errorMessage === 'string' && body.errorMessage.trim()
        ? body.errorMessage.trim().slice(0, 500)
        : null,
  };
}

/**
 * Evaluates whether a given instant falls inside the B2B quiet-hours window
 * (22:00-08:00 in tenant timezone, default America/Sao_Paulo).
 */
export function isWithinB2bQuietHours(
  now: Date,
  timezone: string = DEFAULT_B2B_TIMEZONE,
): boolean {
  const tz = (timezone || DEFAULT_B2B_TIMEZONE).trim() || DEFAULT_B2B_TIMEZONE;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const hourStr = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const hour = Number(hourStr) % 24;
  return hour >= QUIET_HOURS_START_HOUR || hour < QUIET_HOURS_END_HOUR;
}

/**
 * PO Decision 4: prevents sending empty evening summaries on closed / zero-activity days.
 */
export function shouldSkipEmptyEveningSummary(params: {
  shift: B2bSummaryShift;
  skipEmptyEveningSummary: boolean;
  appointmentsTotal: number;
  grossIncome: number;
  netRevenue: number;
  expensesPaid: number;
  openComandasCount: number;
}): boolean {
  if (params.shift !== 'evening' || !params.skipEmptyEveningSummary) {
    return false;
  }
  return (
    params.appointmentsTotal === 0 &&
    params.grossIncome === 0 &&
    params.netRevenue === 0 &&
    params.expensesPaid === 0 &&
    params.openComandasCount === 0
  );
}

/**
 * PO Decision 3: configurable per-tenant threshold check for `high_discount_applied`.
 */
export function shouldTriggerHighDiscountAlert(params: {
  subtotal: number;
  discountAmount: number;
  voucherDiscount?: number;
  thresholdPct: number;
  thresholdAmount: number;
}): { triggered: boolean; totalDiscount: number; discountPct: number } {
  const totalDiscount = Math.max(0, Number(params.discountAmount || 0)) +
    Math.max(0, Number(params.voucherDiscount || 0));
  const subtotal = Math.max(0, Number(params.subtotal || 0));
  const discountPct = subtotal > 0 ? Math.round((totalDiscount / subtotal) * 10000) / 100 : 0;

  const triggered =
    totalDiscount > 0 &&
    (totalDiscount >= params.thresholdAmount || discountPct >= params.thresholdPct);

  return { triggered, totalDiscount, discountPct };
}

export function formatBrl(value: number): string {
  const numeric = Number.isFinite(value) ? value : 0;
  return `R$ ${numeric.toFixed(2).replace('.', ',')}`;
}

export interface DailySummaryTenantItem {
  tenant_id: string;
  tenant_name: string;
  dispatch_date: string;
  shift: B2bSummaryShift;
  timezone: string;
  idempotency_key: string;
  recipient_phone: string;
  financial: {
    gross_income: number;
    reversals: number;
    net_revenue: number;
    expenses_paid: number;
    net_result: number;
    average_ticket: number;
    open_comandas_count: number;
    open_comandas_total: number;
    card_fees_total: number;
  };
  payments_breakdown: {
    pix: number;
    card_credit: number;
    card_debit: number;
    cash: number;
    other: number;
  };
  operations: {
    appointments_total: number;
    completed: number;
    pending_or_confirmed: number;
    cancelled: number;
    no_show: number;
    first_appointment_time: string | null;
    last_appointment_time: string | null;
  };
  commissions: {
    theoretical_total: number;
  };
  chef_club: {
    active_subscriptions: number;
    club_appointments_today: number;
    receivables_paid_today: number;
    overdue_receivables_count: number;
    overdue_receivables_total: number;
  };
}

/**
 * Deterministic pt-BR message formatter for B2B_Resumo_Diario (zero LLM in V1).
 */
export function formatDailySummaryWhatsAppMessage(item: DailySummaryTenantItem): string {
  const [y, m, d] = item.dispatch_date.split('-');
  const dateBr = d && m && y ? `${d}/${m}/${y}` : item.dispatch_date;

  if (item.shift === 'morning') {
    const lines = [
      `☀️ *SMG Copilot — Bom dia, ${item.tenant_name}!* (${dateBr})`,
      '',
      `📅 *Agenda de Hoje:* ${item.operations.appointments_total} agendamento(s) (${item.operations.pending_or_confirmed} pendentes/confirmados)`,
    ];
    if (item.operations.first_appointment_time) {
      lines.push(
        `🕒 *Janela:* ${item.operations.first_appointment_time} às ${item.operations.last_appointment_time || '--:--'}`,
      );
    }
    lines.push(
      `👑 *Clube dos Chefes:* ${item.chef_club.active_subscriptions} ativos · ${item.chef_club.club_appointments_today} atendimento(s) hoje`,
    );
    if (item.chef_club.overdue_receivables_count > 0) {
      lines.push(
        `⚠️ *Assinaturas em atraso:* ${item.chef_club.overdue_receivables_count} (${formatBrl(item.chef_club.overdue_receivables_total)})`,
      );
    }
    lines.push('', 'Ótimo expediente! 💈');
    return lines.join('\n');
  }

  const lines = [
    `🌙 *SMG Copilot — Fechamento do Dia (${item.tenant_name})* — ${dateBr}`,
    '',
    `💰 *Receita Líquida:* ${formatBrl(item.financial.net_revenue)}${
      item.financial.reversals > 0 ? ` (Estornos: -${formatBrl(item.financial.reversals)})` : ''
    }`,
    `📉 *Despesas Pagas:* ${formatBrl(item.financial.expenses_paid)}`,
    `✅ *Resultado Líquido:* ${formatBrl(item.financial.net_result)}`,
    `🧾 *Ticket Médio:* ${formatBrl(item.financial.average_ticket)}`,
    `💳 *Pagamentos:* Pix ${formatBrl(item.payments_breakdown.pix)} · Créd ${formatBrl(item.payments_breakdown.card_credit)} · Déb ${formatBrl(item.payments_breakdown.card_debit)} · Din ${formatBrl(item.payments_breakdown.cash)}`,
    '',
    `📅 *Agenda:* ${item.operations.completed} concluídos · ${item.operations.cancelled} cancelados · ${item.operations.no_show} faltas (total: ${item.operations.appointments_total})`,
    `💈 *Comissões teóricas do dia:* ${formatBrl(item.commissions.theoretical_total)}`,
    `👑 *Clube dos Chefes:* ${item.chef_club.active_subscriptions} ativos · Recebido hoje: ${formatBrl(item.chef_club.receivables_paid_today)}`,
  ];

  if (item.financial.open_comandas_count > 0) {
    lines.push(
      `⚠️ *Atenção:* ${item.financial.open_comandas_count} comanda(s) ainda aberta(s) (${formatBrl(item.financial.open_comandas_total)})`,
    );
  }
  if (item.chef_club.overdue_receivables_count > 0) {
    lines.push(
      `⚠️ *Clube em atraso:* ${item.chef_club.overdue_receivables_count} recebível(is) (${formatBrl(item.chef_club.overdue_receivables_total)})`,
    );
  }

  return lines.join('\n');
}

export interface ClaimedB2bAlertItem {
  alert_id: string;
  tenant_id: string;
  tenant_name: string;
  timezone: string;
  event_type: B2bAlertEventType;
  source_entity_id: string;
  idempotency_key: string;
  recipient_phone: string;
  attempts: number;
  payload: Record<string, unknown>;
  created_at: string;
}

/**
 * Deterministic pt-BR message formatter for the 4 V1 B2B_Alertas_Realtime events (zero LLM).
 */
export function formatB2bAlertWhatsAppMessage(alert: ClaimedB2bAlertItem): string {
  const p = alert.payload || {};
  switch (alert.event_type) {
    case 'comanda_cancelled':
      return [
        `🚨 *SMG Alerta — Comanda Cancelada (${alert.tenant_name})*`,
        `• Cliente: ${String(p.client_name || 'Não informado')}`,
        `• Profissional: ${String(p.staff_name || 'Equipe')}`,
        `• Valor: ${formatBrl(Number(p.total || 0))}`,
        p.closure_note ? `• Motivo: ${String(p.closure_note)}` : null,
      ]
        .filter(Boolean)
        .join('\n');

    case 'cash_closing_completed':
      return [
        `🧾 *SMG Alerta — Fechamento de Caixa Confirmado (${alert.tenant_name})*`,
        `• Data: ${String(p.business_date || '-')}`,
        `• Esperado: ${formatBrl(Number(p.expected_balance || 0))}`,
        `• Contado: ${formatBrl(Number(p.total_counted || 0))}`,
        `• Diferença: ${formatBrl(Number(p.total_difference || 0))}`,
        `• Atendimentos concluídos: ${Number(p.appointments_completed_count || 0)}`,
      ].join('\n');

    case 'subscription_overdue':
      return [
        `👑 *SMG Alerta — Assinatura em Atraso (${alert.tenant_name})*`,
        `• Assinante: ${String(p.client_name || 'Cliente Clube')}`,
        `• Plano: ${String(p.plan_name || 'Clube dos Chefes')}`,
        `• Vencimento: ${String(p.due_date || '-')} (${Number(p.days_overdue || 1)} dia(s) de atraso)`,
        `• Valor: ${formatBrl(Number(p.amount || 0))}`,
      ].join('\n');

    case 'high_discount_applied':
      return [
        `🏷️ *SMG Alerta — Desconto Alto Aplicado (${alert.tenant_name})*`,
        `• Cliente: ${String(p.client_name || 'Não informado')}`,
        `• Profissional: ${String(p.staff_name || 'Equipe')}`,
        `• Desconto: ${formatBrl(Number(p.discount_amount || 0))} (${Number(p.discount_pct || 0).toFixed(1)}%)`,
        `• Total final: ${formatBrl(Number(p.total || 0))} (Subtotal: ${formatBrl(Number(p.subtotal || 0))})`,
        p.voucher_code ? `• Cupom: ${String(p.voucher_code)}` : null,
      ]
        .filter(Boolean)
        .join('\n');
  }
}
