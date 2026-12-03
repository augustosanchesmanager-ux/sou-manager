import { describe, it, expect } from 'vitest';
import {
  allocateWalkInByHistory,
  buildRevenueEvolutionSeries,
  buildServiceMatrix2x2,
  computeCashBasisFinancials,
  computeMonthlyGoalsProgress,
  computeTopSellingItems,
  filterProductiveStaff,
} from './biAnalyticsHelpers';

describe('src/modules/bi/biAnalyticsHelpers (ADR-057 Lote 1)', () => {
  it('should_aggregate_last_6_months_without_merging_previous_year_or_shifting_utc_dates', () => {
    const ref = new Date('2026-11-26T15:00:00-03:00');
    const result = buildRevenueEvolutionSeries(
      [
        // Previous year same month name (Nov/25) must NOT be merged into Nov/26
        { date: '2025-11-15', amount: 9999, type: 'income' },
        // Pure YYYY-MM-DD on the 1st must stay in Nov/26 (not shift to Oct)
        { date: '2026-11-01', amount: 250, type: 'income', status: 'completed' },
        { date: '2026-11-20T22:30:00-03:00', amount: 150, type: 'income', status: 'paid' },
        // Pending income/expense must NOT enter cash-basis evolution
        { date: '2026-11-21', amount: 500, type: 'income', status: 'pending' },
        { date: '2026-11-10', amount: 80, type: 'expense', status: 'completed', category: 'Aluguel' },
        // Pessoal category must NOT pollute operating expenses
        { date: '2026-11-11', amount: 1200, type: 'expense', status: 'completed', category: 'Pessoal' },
        // Unknown type should not inflate expense
        { date: '2026-11-12', amount: 500, type: 'adjustment' },
        { date: '2026-10-05', amount: 300, type: 'income' },
      ],
      ref
    );

    expect(result).toHaveLength(6);
    expect(result[0].month).toBe('Jun/26');
    expect(result[4]).toEqual({ month: 'Out/26', income: 300, expense: 0 });
    expect(result[5]).toEqual({ month: 'Nov/26', income: 400, expense: 80 });
  });

  it('should_filter_only_productive_bench_staff_excluding_admin_reception_and_hidden', () => {
    const staff = [
      { id: '1', name: 'Barbeiro A', role: 'barber', status: 'active' },
      { id: '2', name: 'Gerente Op', role: 'manager', status: 'active', working_hours: { _profile: { show_in_calendar: true } } },
      { id: '3', name: 'Gerente Admin', role: 'manager', status: 'active', working_hours: { _profile: { show_in_calendar: false } } },
      { id: '4', name: 'Recepcao', role: 'receptionist', status: 'active' },
      { id: '5', name: 'Admin', role: 'admin', status: 'active' },
      { id: '6', name: 'Inativo', role: 'barber', status: 'inactive' },
    ];

    const productive = filterProductiveStaff(staff);
    expect(productive.map((s) => s.id)).toEqual(['1', '2']);
  });

  it('should_allocate_walk_in_proportionally_by_historical_revenue_with_equal_fallback', () => {
    const barbers = [
      { id: 'b1', name: 'Barbeiro 1' },
      { id: 'b2', name: 'Barbeiro 2' },
    ];

    const weighted = allocateWalkInByHistory({
      staffList: barbers,
      historicalAppointments: [
        { staff_id: 'b1', price: 300, status: 'completed' },
        { staff_id: 'b2', price: 100, status: 'confirmed' },
        { staff_id: 'b2', price: 500, status: 'cancelled' },
      ],
      projectedWalkIns: 1000,
    });

    expect(weighted[0].allocatedWalkIn).toBe(750);
    expect(weighted[1].allocatedWalkIn).toBe(250);

    const fallback = allocateWalkInByHistory({
      staffList: barbers,
      historicalAppointments: [],
      projectedWalkIns: 1000,
    });

    expect(fallback[0].allocatedWalkIn).toBe(500);
    expect(fallback[1].allocatedWalkIn).toBe(500);
  });

  it('should_close_cash_basis_math_exactly_and_exclude_pessoal_from_operating_profit', () => {
    const summary = computeCashBasisFinancials([
      { date: '2026-11-01', amount: 19855, type: 'income', status: 'completed', category: 'Serviços' },
      { date: '2026-11-02', amount: 1220, type: 'expense', status: 'paid', category: 'Comissões' },
      { date: '2026-11-03', amount: 3000, type: 'expense', status: 'paid', category: 'Pessoal' },
      { date: '2026-11-04', amount: 500, type: 'income', status: 'pending', category: 'Serviços' },
      { date: '2026-11-05', amount: 250, type: 'expense', status: 'open', category: 'Energia' },
    ]);

    expect(summary.grossRevenue).toBe(19855);
    expect(summary.operatingExpenses).toBe(1220);
    expect(summary.personalExpenses).toBe(3000);
    expect(summary.netOperatingCash).toBe(18635);
    expect(summary.grossRevenue - summary.operatingExpenses).toBe(summary.netOperatingCash);
    expect(summary.pendingIncome).toBe(500);
    expect(summary.pendingExpenses).toBe(250);
  });

  it('should_compute_monthly_goals_with_gross_revenue_label_and_run_rate_projection', () => {
    const midMonth = computeMonthlyGoalsProgress({
      currentMonthGrossRevenue: 15000,
      currentMonthAppts: 200,
      currentMonthClients: 45,
      targetRevenue: 30000,
      targetAppts: 400,
      targetClients: 90,
      referenceDate: new Date('2026-11-15T12:00:00-03:00'),
    });

    expect(midMonth[0].metric).toBe('Faturamento Bruto');
    expect(midMonth[0].isMonthInProgress).toBe(true);
    expect(midMonth[0].projectedMonthEnd).toBe(30000);

    const endMonth = computeMonthlyGoalsProgress({
      currentMonthGrossRevenue: 19855,
      currentMonthAppts: 361,
      currentMonthClients: 80,
      targetRevenue: 25000,
      targetAppts: 350,
      targetClients: 60,
      referenceDate: new Date('2026-11-30T12:00:00-03:00'),
    });

    expect(endMonth[0].isMonthInProgress).toBe(false);
    expect(endMonth[0].projectedMonthEnd).toBe(19855);
  });

  it('should_classify_services_into_2x2_quadrants_by_volume_and_ticket', () => {
    const matrix = buildServiceMatrix2x2([
      { name: 'Combo Corte + Barba', count: 40, revenue: 4000 }, // ticket 100 -> star
      { name: 'Platinado Premium', count: 5, revenue: 900 },     // ticket 180 -> opportunity
      { name: 'Corte Simples', count: 50, revenue: 2000 },       // ticket 40  -> traffic
      { name: 'Sobrancelha', count: 8, revenue: 160 },           // ticket 20  -> review
    ]);

    const byName = Object.fromEntries(matrix.points.map((p) => [p.name, p.quadrant]));
    expect(byName['Combo Corte + Barba']).toBe('star');
    expect(byName['Platinado Premium']).toBe('opportunity');
    expect(byName['Corte Simples']).toBe('traffic');
    expect(byName['Sobrancelha']).toBe('review');
    expect(matrix.countsByQuadrant).toEqual({ star: 1, opportunity: 1, traffic: 1, review: 1 });
  });

  it('should_aggregate_top_selling_services_and_products_from_paid_comandas_only', () => {
    const paidIds = new Set(['cmd-1', 'cmd-2']);
    const items = [
      { comanda_id: 'cmd-1', service_id: 'srv-1', product_name: 'Corte Masculino', quantity: 2, unit_price: 50 },
      { comanda_id: 'cmd-2', service_id: 'srv-2', product_name: 'Barba Completa', quantity: 3, unit_price: 40 },
      { comanda_id: 'cmd-1', product_id: 'prd-1', product_name: 'Pomada Matte', quantity: 2, unit_price: 60 },
      { comanda_id: 'cmd-2', product_id: 'prd-2', product_name: 'Óleo de Barba', quantity: 1, unit_price: 80 },
      // Unpaid comanda must be ignored
      { comanda_id: 'cmd-open', service_id: 'srv-1', product_name: 'Corte Masculino', quantity: 10, unit_price: 50 },
      // Cancelled comanda_status must be ignored even if id were present
      { comanda_id: 'cmd-1', comanda_status: 'cancelled', product_id: 'prd-2', product_name: 'Óleo de Barba', quantity: 5, unit_price: 80 },
    ];

    const byRevenue = computeTopSellingItems({ items, paidComandaIds: paidIds, sortBy: 'revenue' });
    expect(byRevenue.services).toEqual([
      { name: 'Barba Completa', quantity: 3, revenue: 120, sharePercent: 54.5 },
      { name: 'Corte Masculino', quantity: 2, revenue: 100, sharePercent: 45.5 },
    ]);
    expect(byRevenue.products).toEqual([
      { name: 'Pomada Matte', quantity: 2, revenue: 120, sharePercent: 60 },
      { name: 'Óleo de Barba', quantity: 1, revenue: 80, sharePercent: 40 },
    ]);

    const byQuantity = computeTopSellingItems({ items, paidComandaIds: paidIds, sortBy: 'quantity' });
    expect(byQuantity.services[0]).toEqual({ name: 'Barba Completa', quantity: 3, revenue: 120, sharePercent: 60 });
    expect(byQuantity.products[0]).toEqual({ name: 'Pomada Matte', quantity: 2, revenue: 120, sharePercent: 66.7 });
  });

  it('should_return_empty_products_list_when_only_services_were_sold', () => {
    const paidIds = new Set(['cmd-1']);
    const result = computeTopSellingItems({
      items: [{ comanda_id: 'cmd-1', service_id: 'srv-1', product_name: 'Corte', quantity: 1, unit_price: 55 }],
      paidComandaIds: paidIds,
    });

    expect(result.services).toHaveLength(1);
    expect(result.products).toEqual([]);
    expect(result.totalProductsCount).toBe(0);
  });
});
