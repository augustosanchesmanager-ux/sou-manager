export type PaymentOriginFilter = 'all' | 'cash' | 'pix' | 'cards';

export interface CashflowBalanceAmountRow {
  type: string;
  amount: number | string;
  payment_method?: string | null;
}

export interface ComputePreviousCashflowBalanceInput {
  openingBalanceDate: string | null;
  openingBalanceAmount: number;
  filterStartDate: string;
  paymentOriginFilter: PaymentOriginFilter;
  rowsBetweenCutoffAndPeriod: CashflowBalanceAmountRow[];
}

export const roundCashflowCurrency = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Matches a transaction payment method against the Cashflow payment-origin selector.
 */
export const matchesPaymentOriginFilter = (
  paymentMethod: string | null | undefined,
  filter: PaymentOriginFilter,
): boolean => {
  if (filter === 'all') return true;
  const pm = String(paymentMethod || '').toLowerCase();
  if (filter === 'cash') {
    return pm.includes('cash') || pm.includes('dinheiro');
  }
  if (filter === 'pix') {
    return pm.includes('pix');
  }
  if (filter === 'cards') {
    return (
      pm.includes('credit') ||
      pm.includes('debit') ||
      pm.includes('crédito') ||
      pm.includes('credito') ||
      pm.includes('débito') ||
      pm.includes('debito') ||
      pm.includes('cartão')
    );
  }
  return true;
};

/**
 * Computes the Cashflow previous balance using the configured tenant cutoff.
 * Without a cutoff date (or when filtering prior to the cutoff), returns 0 so
 * unclosed historical revenue does not inflate the selected period balance.
 */
export const computePreviousCashflowBalance = ({
  openingBalanceDate,
  openingBalanceAmount,
  filterStartDate,
  paymentOriginFilter,
  rowsBetweenCutoffAndPeriod,
}: ComputePreviousCashflowBalanceInput): number => {
  if (!openingBalanceDate || !filterStartDate || filterStartDate < openingBalanceDate) {
    return 0;
  }

  let balance = paymentOriginFilter === 'all' ? Number(openingBalanceAmount || 0) : 0;
  for (const row of rowsBetweenCutoffAndPeriod) {
    if (!matchesPaymentOriginFilter(row.payment_method, paymentOriginFilter)) {
      continue;
    }
    const amt = Number(row.amount || 0);
    if (!Number.isFinite(amt)) continue;
    balance += row.type === 'income' ? amt : -amt;
  }

  return roundCashflowCurrency(balance);
};
