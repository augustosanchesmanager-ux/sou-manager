export type ExpenseScopeFilter = 'all' | 'operational' | 'personal';

export interface MonthlyExpenseItem {
  amount: number;
  category?: string | null;
  status?: string | null;
}

export interface CategoryComparison {
  category: string;
  currentTotal: number;
  previousTotal: number;
  deltaAmount: number;
  deltaPercent: number | null;
}

export interface MonthlyExpensesComparison {
  currentOperationalTotal: number;
  previousOperationalTotal: number;
  operationalDeltaAmount: number;
  operationalDeltaPercent: number | null;
  currentPersonalTotal: number;
  previousPersonalTotal: number;
  topCategories: CategoryComparison[];
}

export function isPersonalExpenseCategory(category?: string | null): boolean {
  const normalized = (category ?? '').trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === 'pessoal' ||
    normalized.startsWith('pessoal ') ||
    normalized.startsWith('pessoal/')
  );
}

export function classifyExpenseScope(category?: string | null): 'personal' | 'operational' {
  return isPersonalExpenseCategory(category) ? 'personal' : 'operational';
}

export function matchesExpenseScopeFilter(
  category: string | null | undefined,
  filter: ExpenseScopeFilter
): boolean {
  if (filter === 'all') return true;
  return classifyExpenseScope(category) === filter;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

function safePercentDelta(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

export function computeMonthlyExpensesComparison(
  currentItems: MonthlyExpenseItem[],
  previousItems: MonthlyExpenseItem[],
  topLimit = 5
): MonthlyExpensesComparison {
  let currentOperationalTotal = 0;
  let previousOperationalTotal = 0;
  let currentPersonalTotal = 0;
  let previousPersonalTotal = 0;

  const categoryTotals = new Map<string, { current: number; previous: number }>();

  const accumulate = (items: MonthlyExpenseItem[], bucket: 'current' | 'previous') => {
    for (const item of items) {
      if (item.status === 'cancelled') continue;
      const amount = Number(item.amount) || 0;
      if (amount <= 0) continue;

      if (isPersonalExpenseCategory(item.category)) {
        if (bucket === 'current') currentPersonalTotal += amount;
        else previousPersonalTotal += amount;
        continue;
      }

      if (bucket === 'current') currentOperationalTotal += amount;
      else previousOperationalTotal += amount;

      const label = (item.category ?? '').trim() || 'Outros';
      const existing = categoryTotals.get(label) ?? { current: 0, previous: 0 };
      if (bucket === 'current') existing.current += amount;
      else existing.previous += amount;
      categoryTotals.set(label, existing);
    }
  };

  accumulate(currentItems, 'current');
  accumulate(previousItems, 'previous');

  const roundedCurrentOp = roundCurrency(currentOperationalTotal);
  const roundedPreviousOp = roundCurrency(previousOperationalTotal);

  const topCategories: CategoryComparison[] = Array.from(categoryTotals.entries())
    .map(([category, totals]) => {
      const curr = roundCurrency(totals.current);
      const prev = roundCurrency(totals.previous);
      return {
        category,
        currentTotal: curr,
        previousTotal: prev,
        deltaAmount: roundCurrency(curr - prev),
        deltaPercent: safePercentDelta(curr, prev),
      };
    })
    .sort((a, b) => Math.max(b.currentTotal, b.previousTotal) - Math.max(a.currentTotal, a.previousTotal))
    .slice(0, topLimit);

  return {
    currentOperationalTotal: roundedCurrentOp,
    previousOperationalTotal: roundedPreviousOp,
    operationalDeltaAmount: roundCurrency(roundedCurrentOp - roundedPreviousOp),
    operationalDeltaPercent: safePercentDelta(roundedCurrentOp, roundedPreviousOp),
    currentPersonalTotal: roundCurrency(currentPersonalTotal),
    previousPersonalTotal: roundCurrency(previousPersonalTotal),
    topCategories,
  };
}
