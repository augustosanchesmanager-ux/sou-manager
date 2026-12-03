import { describe, expect, it } from 'vitest';
import {
  classifyExpenseScope,
  computeMonthlyExpensesComparison,
  isPersonalExpenseCategory,
  matchesExpenseScopeFilter,
} from './expensesAnalytics';

describe('expensesAnalytics', () => {
  it('should_classify_personal_and_operational_categories_consistently', () => {
    expect(isPersonalExpenseCategory('Pessoal')).toBe(true);
    expect(isPersonalExpenseCategory('Pessoal / Casa')).toBe(true);
    expect(isPersonalExpenseCategory('pessoal - babá')).toBe(true);
    expect(isPersonalExpenseCategory('Infraestrutura')).toBe(false);
    expect(isPersonalExpenseCategory('')).toBe(false);
    expect(isPersonalExpenseCategory(null)).toBe(false);

    expect(classifyExpenseScope('Pessoal')).toBe('personal');
    expect(classifyExpenseScope('Utilidades')).toBe('operational');
  });

  it('should_filter_by_scope_all_operational_personal', () => {
    expect(matchesExpenseScopeFilter('Pessoal', 'all')).toBe(true);
    expect(matchesExpenseScopeFilter('Infraestrutura', 'all')).toBe(true);

    expect(matchesExpenseScopeFilter('Pessoal', 'personal')).toBe(true);
    expect(matchesExpenseScopeFilter('Infraestrutura', 'personal')).toBe(false);

    expect(matchesExpenseScopeFilter('Infraestrutura', 'operational')).toBe(true);
    expect(matchesExpenseScopeFilter('Pessoal', 'operational')).toBe(false);
  });

  it('should_compute_monthly_comparison_separating_personal_and_ignoring_cancelled', () => {
    const current = [
      { amount: 1500, category: 'Infraestrutura', status: 'paid' },
      { amount: 500, category: 'Utilidades', status: 'pending' },
      { amount: 900, category: 'Pessoal', status: 'paid' },
      { amount: 9999, category: 'Infraestrutura', status: 'cancelled' },
    ];
    const previous = [
      { amount: 1600, category: 'Infraestrutura', status: 'paid' },
      { amount: 400, category: 'Utilidades', status: 'paid' },
      { amount: 700, category: 'Pessoal / Família', status: 'paid' },
    ];

    const result = computeMonthlyExpensesComparison(current, previous);

    expect(result.currentOperationalTotal).toBe(2000);
    expect(result.previousOperationalTotal).toBe(2000);
    expect(result.operationalDeltaAmount).toBe(0);
    expect(result.operationalDeltaPercent).toBe(0);
    expect(result.currentPersonalTotal).toBe(900);
    expect(result.previousPersonalTotal).toBe(700);
    expect(result.topCategories).toHaveLength(2);
    expect(result.topCategories[0].category).toBe('Infraestrutura');
  });

  it('should_handle_zero_previous_month_without_nan_or_infinity', () => {
    const current = [{ amount: 350.5, category: 'Marketing', status: 'paid' }];
    const result = computeMonthlyExpensesComparison(current, []);

    expect(result.currentOperationalTotal).toBe(350.5);
    expect(result.previousOperationalTotal).toBe(0);
    expect(result.operationalDeltaPercent).toBeNull();
    expect(result.topCategories[0].deltaPercent).toBeNull();
  });

  it('should_sort_top_categories_by_max_amount_and_limit_count', () => {
    const current = [
      { amount: 100, category: 'A' },
      { amount: 400, category: 'B' },
      { amount: 300, category: 'C' },
      { amount: 200, category: 'D' },
    ];
    const result = computeMonthlyExpensesComparison(current, [], 2);
    expect(result.topCategories.map((c) => c.category)).toEqual(['B', 'C']);
  });
});
