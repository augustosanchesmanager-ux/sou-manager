import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getTodayRangeInSaoPaulo, toISOInSaoPaulo } from '../../src/modules/dashboard/timezone';
import { allocateComandaDiscounts } from '../../src/utils/financial/discountAllocation';

const ROOT = process.cwd();

describe('Frente E — Financeiro, Relatórios & Dashboard P0', () => {
  it('should_pass_percentage_0_to_100_to_allocateComandaDiscounts_preventing_100x_underpayment', () => {
    const reportsSrc = fs.readFileSync(
      path.join(ROOT, 'src/modules/reports/reportsDataService.ts'),
      'utf8',
    );
    expect(reportsSrc).toContain('commission_rate: Math.round(commRate * 10000) / 100,');

    const [allocated] = allocateComandaDiscounts(
      [
        {
          id: 'item-1',
          comanda_id: 'cmd-1',
          item_name: 'Corte',
          item_type: 'service',
          barber_id: 'staff-1',
          barber_name: 'Barbeiro',
          quantity: 1,
          unit_price: 100,
          item_discount: 0,
          commission_rate: Math.round(0.5 * 10000) / 100,
        },
      ],
      0,
    );
    expect(allocated.commission_rate).toBe(50);
    expect(allocated.commission_amount).toBe(50);
  });

  it('should_emit_explicit_brt_offset_in_dashboard_timezone_helpers', () => {
    const range = getTodayRangeInSaoPaulo();
    expect(range.start).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\.000-03:00$/);
    expect(range.end).toMatch(/^\d{4}-\d{2}-\d{2}T23:59:59\.999-03:00$/);
    expect(toISOInSaoPaulo(new Date('2026-12-09T15:00:00Z'))).toBe('2026-12-09T12:00:00-03:00');
  });

  it('should_filter_paid_transactions_and_protect_dashboard_finance_from_non_managers', () => {
    const queriesSrc = fs.readFileSync(path.join(ROOT, 'src/modules/dashboard/queries.ts'), 'utf8');
    expect(queriesSrc).toContain("if (role === 'receptionist')");
    expect(queriesSrc).toContain(".eq('status', 'paid')");

    const txRepoSrc = fs.readFileSync(path.join(ROOT, 'domain/transaction/repository.ts'), 'utf8');
    const recentIdx = txRepoSrc.indexOf('async listRecentCashEntries(');
    expect(recentIdx).toBeGreaterThan(-1);
    expect(txRepoSrc.slice(recentIdx, recentIdx + 500)).toContain(".eq('status', 'paid')");

    const dashSrc = fs.readFileSync(path.join(ROOT, 'pages/Dashboard.tsx'), 'utf8');
    expect(dashSrc).toContain('const canViewGlobalFinance = !isBarberRole && !isReceptionistRole;');
    expect(dashSrc).toContain('{canViewGlobalFinance && (');
  });

  it('should_enforce_tenant_id_pagination_and_rounding_in_payoutRepository', () => {
    const payoutSrc = fs.readFileSync(path.join(ROOT, 'domain/payout/payoutRepository.ts'), 'utf8');
    expect(payoutSrc).toContain(
      'Math.round((input.grossCommission - input.advancesDeducted + input.bonusesAdded + Number.EPSILON) * 100) / 100',
    );
    const partsIdx = payoutSrc.indexOf("from('service_execution_participants')");
    expect(partsIdx).toBeGreaterThan(-1);
    expect(payoutSrc.slice(partsIdx, partsIdx + 300)).toContain(".eq('tenant_id', tenantId)");
    expect(payoutSrc).toContain('const buildPaymentsQuery = () =>');
  });

  it('should_fix_dailySummary_errors_timezone_cards_and_club_exclusion', () => {
    const summarySrc = fs.readFileSync(path.join(ROOT, 'services/dailySummaryService.ts'), 'utf8');
    expect(summarySrc).toContain('const cashClosedComandas = closedComandas.filter((c) => c.financial_effect !== false);');
    expect(summarySrc).toContain("pm === 'credit' || pm === 'debit' || pm === 'credit_card' || pm === 'debit_card'");
    expect(summarySrc).toContain("timeZone: 'America/Sao_Paulo'");
    expect(summarySrc).toContain('if (queryError)');
  });

  it('should_fix_bankReconciliation_status_difference_dates_and_atelier_palette', () => {
    const svcSrc = fs.readFileSync(path.join(ROOT, 'services/bankReconciliationService.ts'), 'utf8');
    const pageSrc = fs.readFileSync(path.join(ROOT, 'pages/BankReconciliation.tsx'), 'utf8');

    expect(svcSrc).toContain("status: 'paid'");
    expect(svcSrc).toContain('systemBalance: reconciledStatementSum');
    expect(svcSrc).not.toContain('#0284c7');
    expect(pageSrc).not.toContain('#0284c7');
  });
});
