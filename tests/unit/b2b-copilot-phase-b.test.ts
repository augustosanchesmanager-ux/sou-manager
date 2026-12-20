import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  ALLOWED_B2B_GATEWAY_ACTIONS,
  B2B_COPILOT_SECRET_HEADER,
  DEFAULT_EVENING_TIME,
  DEFAULT_MORNING_TIME,
  formatB2bAlertWhatsAppMessage,
  formatDailySummaryWhatsAppMessage,
  isWithinB2bQuietHours,
  shouldSkipEmptyEveningSummary,
  shouldTriggerHighDiscountAlert,
  timingSafeEqual,
  validateB2bGatewayRequest,
  type ClaimedB2bAlertItem,
  type DailySummaryTenantItem,
} from '../../supabase/functions/b2b-copilot-gateway/contract';

const TENANT_UUID = '2823a3b4-57e9-4292-a0f6-37db52d64c8b';
const ALERT_UUID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

function buildSummaryTenantItem(
  overrides: Partial<DailySummaryTenantItem> = {},
): DailySummaryTenantItem {
  return {
    tenant_id: TENANT_UUID,
    tenant_name: 'Barbearia Central',
    dispatch_date: '2026-12-20',
    shift: 'evening',
    timezone: 'America/Sao_Paulo',
    idempotency_key: `b2b_summary:${TENANT_UUID}:2026-12-20:evening:WHATSAPP`,
    recipient_phone: '5511999998888',
    financial: {
      gross_income: 1850,
      reversals: 50,
      net_revenue: 1800,
      expenses_paid: 220,
      net_result: 1580,
      average_ticket: 75,
      open_comandas_count: 1,
      open_comandas_total: 95,
      card_fees_total: 28.4,
    },
    payments_breakdown: {
      pix: 920,
      card_credit: 510,
      card_debit: 250,
      cash: 120,
      other: 0,
    },
    operations: {
      appointments_total: 28,
      completed: 24,
      pending_or_confirmed: 1,
      cancelled: 2,
      no_show: 1,
      first_appointment_time: '09:00',
      last_appointment_time: '19:30',
    },
    commissions: {
      theoretical_total: 720,
    },
    chef_club: {
      active_subscriptions: 19,
      club_appointments_today: 5,
      receivables_paid_today: 398,
      overdue_receivables_count: 2,
      overdue_receivables_total: 199,
    },
    ...overrides,
  };
}

describe('SMG Copilot B2B via n8n — Phase B Contract & Security Tests', () => {
  describe('1. Gateway fail-closed auth & strict action allowlist', () => {
    it('should_compare_secrets_in_constant_time_and_expose_only_4_allowlisted_actions', () => {
      expect(B2B_COPILOT_SECRET_HEADER).toBe('x-b2b-copilot-secret');
      expect(timingSafeEqual('secret-abc-123', 'secret-abc-123')).toBe(true);
      expect(timingSafeEqual('secret-abc-123', 'secret-abc-124')).toBe(false);
      expect(timingSafeEqual('short', 'longer-secret')).toBe(false);
      expect(Array.from(ALLOWED_B2B_GATEWAY_ACTIONS)).toEqual([
        'fetch_daily_summaries',
        'record_summary_dispatch',
        'claim_pending_alerts',
        'ack_alert_dispatch',
      ]);
    });

    it('should_reject_unknown_actions_and_malformed_payloads_fail_closed', () => {
      expect(validateB2bGatewayRequest(null)).toMatchObject({ valid: false, code: 'INVALID_PAYLOAD' });
      expect(validateB2bGatewayRequest({ action: 'execute_sql' })).toMatchObject({
        valid: false,
        code: 'FORBIDDEN_ACTION',
      });
      expect(
        validateB2bGatewayRequest({
          action: 'fetch_daily_summaries',
          shift: 'afternoon',
        }),
      ).toMatchObject({ valid: false, code: 'INVALID_SHIFT' });
      expect(
        validateB2bGatewayRequest({
          action: 'record_summary_dispatch',
          tenantId: 'not-a-uuid',
          dispatchDate: '2026-12-20',
          shift: 'evening',
          idempotencyKey: 'k1',
          status: 'SENT',
        }),
      ).toMatchObject({ valid: false, code: 'INVALID_TENANT_ID' });
      expect(
        validateB2bGatewayRequest({
          action: 'ack_alert_dispatch',
          alertId: ALERT_UUID,
          tenantId: TENANT_UUID,
          status: 'UNKNOWN',
        }),
      ).toMatchObject({ valid: false, code: 'INVALID_STATUS' });
    });

    it('should_accept_valid_requests_and_clamp_claim_limit_between_1_and_50', () => {
      expect(
        validateB2bGatewayRequest({
          action: 'fetch_daily_summaries',
          shift: 'evening',
          targetDate: '2026-12-20',
          ignoreSchedule: true,
        }),
      ).toEqual({
        valid: true,
        action: 'fetch_daily_summaries',
        targetDate: '2026-12-20',
        shift: 'evening',
        ignoreSchedule: true,
      });

      expect(
        validateB2bGatewayRequest({
          action: 'claim_pending_alerts',
          limit: 999,
        }),
      ).toEqual({
        valid: true,
        action: 'claim_pending_alerts',
        limit: 50,
      });

      expect(
        validateB2bGatewayRequest({
          action: 'ack_alert_dispatch',
          alertId: ALERT_UUID,
          tenantId: TENANT_UUID,
          status: 'SENT',
          providerMessageId: 'EVO-B2B-1',
        }),
      ).toEqual({
        valid: true,
        action: 'ack_alert_dispatch',
        alertId: ALERT_UUID,
        tenantId: TENANT_UUID,
        status: 'SENT',
        providerMessageId: 'EVO-B2B-1',
        errorMessage: null,
      });
    });
  });

  describe('2. PO rules: quiet hours (22:00-08:00 BRT), empty evening guard & high discount thresholds', () => {
    it('should_detect_quiet_hours_strictly_in_sao_paulo_timezone_not_utc', () => {
      // 2026-12-20 01:30 UTC = 2026-12-19 22:30 BRT -> quiet hours
      expect(isWithinB2bQuietHours(new Date('2026-12-20T01:30:00.000Z'), 'America/Sao_Paulo')).toBe(
        true,
      );
      // 2026-12-20 10:59 UTC = 2026-12-20 07:59 BRT -> quiet hours
      expect(isWithinB2bQuietHours(new Date('2026-12-20T10:59:00.000Z'), 'America/Sao_Paulo')).toBe(
        true,
      );
      // 2026-12-20 11:00 UTC = 2026-12-20 08:00 BRT -> released!
      expect(isWithinB2bQuietHours(new Date('2026-12-20T11:00:00.000Z'), 'America/Sao_Paulo')).toBe(
        false,
      );
      // 2026-12-21 00:59 UTC = 2026-12-20 21:59 BRT -> outside quiet hours
      expect(isWithinB2bQuietHours(new Date('2026-12-21T00:59:00.000Z'), 'America/Sao_Paulo')).toBe(
        false,
      );
      // 2026-12-21 01:00 UTC = 2026-12-20 22:00 BRT -> quiet hours
      expect(isWithinB2bQuietHours(new Date('2026-12-21T01:00:00.000Z'), 'America/Sao_Paulo')).toBe(
        true,
      );
      expect(DEFAULT_MORNING_TIME).toBe('07:30');
      expect(DEFAULT_EVENING_TIME).toBe('22:00');
    });

    it('should_skip_empty_evening_summary_only_when_zero_activity_and_flag_enabled', () => {
      expect(
        shouldSkipEmptyEveningSummary({
          shift: 'evening',
          skipEmptyEveningSummary: true,
          appointmentsTotal: 0,
          grossIncome: 0,
          netRevenue: 0,
          expensesPaid: 0,
          openComandasCount: 0,
        }),
      ).toBe(true);

      expect(
        shouldSkipEmptyEveningSummary({
          shift: 'evening',
          skipEmptyEveningSummary: true,
          appointmentsTotal: 1,
          grossIncome: 0,
          netRevenue: 0,
          expensesPaid: 0,
          openComandasCount: 0,
        }),
      ).toBe(false);

      expect(
        shouldSkipEmptyEveningSummary({
          shift: 'morning',
          skipEmptyEveningSummary: true,
          appointmentsTotal: 0,
          grossIncome: 0,
          netRevenue: 0,
          expensesPaid: 0,
          openComandasCount: 0,
        }),
      ).toBe(false);
    });

    it('should_evaluate_high_discount_threshold_by_amount_or_percentage', () => {
      // Below both thresholds (R$ 10 on R$ 100 = 10% < 20% and < R$ 30)
      expect(
        shouldTriggerHighDiscountAlert({
          subtotal: 100,
          discountAmount: 10,
          voucherDiscount: 0,
          thresholdPct: 20,
          thresholdAmount: 30,
        }),
      ).toEqual({ triggered: false, totalDiscount: 10, discountPct: 10 });

      // Exceeds percentage threshold (R$ 25 on R$ 100 = 25% >= 20%)
      expect(
        shouldTriggerHighDiscountAlert({
          subtotal: 100,
          discountAmount: 15,
          voucherDiscount: 10,
          thresholdPct: 20,
          thresholdAmount: 30,
        }),
      ).toEqual({ triggered: true, totalDiscount: 25, discountPct: 25 });

      // Exceeds absolute amount threshold (R$ 35 on R$ 350 = 10% < 20%, but R$ 35 >= R$ 30)
      expect(
        shouldTriggerHighDiscountAlert({
          subtotal: 350,
          discountAmount: 35,
          voucherDiscount: 0,
          thresholdPct: 20,
          thresholdAmount: 30,
        }),
      ).toEqual({ triggered: true, totalDiscount: 35, discountPct: 10 });
    });
  });

  describe('3. Deterministic pt-BR templates (zero LLM)', () => {
    it('should_format_evening_and_morning_summaries_preserving_financial_parity_fields', () => {
      const eveningMsg = formatDailySummaryWhatsAppMessage(buildSummaryTenantItem());
      expect(eveningMsg).toContain('Receita Líquida:* R$ 1800,00 (Estornos: -R$ 50,00)');
      expect(eveningMsg).toContain('Resultado Líquido:* R$ 1580,00');
      expect(eveningMsg).toContain('Comissões teóricas do dia:* R$ 720,00');
      expect(eveningMsg).toContain('1 comanda(s) ainda aberta(s)');

      const morningMsg = formatDailySummaryWhatsAppMessage(
        buildSummaryTenantItem({ shift: 'morning' }),
      );
      expect(morningMsg).toContain('Bom dia, Barbearia Central!');
      expect(morningMsg).toContain('09:00 às 19:30');
      expect(morningMsg).toContain('Assinaturas em atraso:* 2');
    });

    it('should_format_all_4_realtime_b2b_alert_events_deterministically', () => {
      const base: Omit<ClaimedB2bAlertItem, 'event_type' | 'payload'> = {
        alert_id: ALERT_UUID,
        tenant_id: TENANT_UUID,
        tenant_name: 'Barbearia Central',
        timezone: 'America/Sao_Paulo',
        source_entity_id: ALERT_UUID,
        idempotency_key: 'k',
        recipient_phone: '5511999998888',
        attempts: 1,
        created_at: '2026-12-20T15:00:00Z',
      };

      expect(
        formatB2bAlertWhatsAppMessage({
          ...base,
          event_type: 'comanda_cancelled',
          payload: { client_name: 'Lucas', staff_name: 'João', total: 85, closure_note: 'Duplicada' },
        }),
      ).toContain('Comanda Cancelada');

      expect(
        formatB2bAlertWhatsAppMessage({
          ...base,
          event_type: 'cash_closing_completed',
          payload: {
            business_date: '2026-12-20',
            expected_balance: 1500,
            total_counted: 1495,
            total_difference: -5,
            appointments_completed_count: 18,
          },
        }),
      ).toContain('Fechamento de Caixa Confirmado');

      expect(
        formatB2bAlertWhatsAppMessage({
          ...base,
          event_type: 'subscription_overdue',
          payload: {
            client_name: 'Marcos',
            plan_name: 'Clube Ouro',
            due_date: '2026-12-18',
            days_overdue: 2,
            amount: 149.9,
          },
        }),
      ).toContain('Assinatura em Atraso');

      expect(
        formatB2bAlertWhatsAppMessage({
          ...base,
          event_type: 'high_discount_applied',
          payload: {
            client_name: 'Pedro',
            staff_name: 'Carlos',
            discount_amount: 40,
            discount_pct: 40,
            total: 60,
            subtotal: 100,
          },
        }),
      ).toContain('Desconto Alto Aplicado');
    });
  });

  describe('4. n8n Workflow JSON & Migration Security Invariants', () => {
    it('should_validate_both_n8n_workflows_are_pull_only_zero_llm_zero_service_role_and_use_smg_oficial', () => {
      const summaryRaw = readFileSync(
        resolve(process.cwd(), 'docs/n8n/workflows/B2B_Resumo_Diario.workflow.json'),
        'utf-8',
      );
      const alertsRaw = readFileSync(
        resolve(process.cwd(), 'docs/n8n/workflows/B2B_Alertas_Realtime.workflow.json'),
        'utf-8',
      );

      for (const [label, raw] of [
        ['B2B_Resumo_Diario', summaryRaw],
        ['B2B_Alertas_Realtime', alertsRaw],
      ] as const) {
        const wf = JSON.parse(raw) as {
          name: string;
          nodes: Array<{ type: string; name: string }>;
          connections: Record<string, unknown>;
        };

        expect(wf.name).toBe(label);
        expect(wf.nodes.length).toBeGreaterThanOrEqual(8);
        expect(Object.keys(wf.connections).length).toBeGreaterThanOrEqual(7);

        // Zero inbound webhooks (strict PULL/OUTBOX) & zero LLM nodes in V1
        const nodeTypes = wf.nodes.map((n) => n.type.toLowerCase());
        expect(nodeTypes.some((t) => t.includes('webhook'))).toBe(false);
        expect(nodeTypes.some((t) => t.includes('openai') || t.includes('gemini') || t.includes('langchain'))).toBe(
          false,
        );

        // Auth fail-closed via gateway secret, zero SUPABASE_SERVICE_ROLE_KEY, exclusive smg_oficial instance
        expect(raw).toContain('x-b2b-copilot-secret');
        expect(raw).toContain('smg_oficial');
        expect(raw).not.toContain('SERVICE_ROLE');
      }
    });

    it('should_enforce_rls_hardening_idempotency_and_service_role_acl_in_phase_b_migration', () => {
      const sql = readFileSync(
        resolve(process.cwd(), 'supabase/migrations/20261220093000_smg_copilot_b2b_phase_b.sql'),
        'utf-8',
      );

      expect(sql).toContain('DROP POLICY IF EXISTS daily_summary_settings_tenant_all');
      expect(sql).toContain('DROP POLICY IF EXISTS summary_dispatch_logs_tenant_all');
      expect(sql).toContain('CONSTRAINT uq_b2b_alert_dispatch_logs_idempotency UNIQUE (tenant_id, idempotency_key)');
      expect(sql).toContain('FOR UPDATE SKIP LOCKED');
      expect(sql).toContain("INTERVAL '2 minutes'");
      expect(sql).toContain('FROM public.financial_reversals fr');
      expect(sql).toContain("ALTER COLUMN evening_time SET DEFAULT '22:00:00'");
      expect(sql).toContain(
        'REVOKE ALL ON FUNCTION public.get_daily_whatsapp_summaries(DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;',
      );
      expect(sql).toContain(
        'REVOKE ALL ON FUNCTION public.claim_pending_b2b_alerts(INTEGER) FROM PUBLIC, anon, authenticated;',
      );
    });
  });
});
