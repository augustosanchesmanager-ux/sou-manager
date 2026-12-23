import { businessDateInTimeZone } from '../../../shared/dates/timezone';

export type ReceiptStatusLabel = 'Pago' | 'Pendente' | 'Cancelado' | 'Recorrente';

/**
 * Normaliza status persistido em `transactions` para rótulos de Recibos.
 * Nunca faz fallback silencioso de status cancelado, recorrente ou desconhecido para `'Pago'`.
 */
export function mapTransactionStatusToReceiptStatus(rawStatus?: string | null): ReceiptStatusLabel {
  const normalized = String(rawStatus ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'paid' || normalized === 'pago' || normalized === 'completed' || normalized === 'settled') {
    return 'Pago';
  }
  if (normalized === 'cancelled' || normalized === 'canceled' || normalized === 'cancelado' || normalized === 'reversed') {
    return 'Cancelado';
  }
  if (normalized === 'recurring' || normalized === 'recorrente') {
    return 'Recorrente';
  }
  return 'Pendente';
}

/**
 * Constrói limites mensais explícitos no fuso `America/Sao_Paulo` (-03:00).
 */
export function getSaoPauloMonthBounds(yearMonth: string): {
  dateFrom: string;
  dateTo: string;
  startMs: number;
  endMs: number;
} {
  const [yearStr, monthStr] = yearMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const safeYear = Number.isFinite(year) && year > 1900 ? String(year).padStart(4, '0') : businessDateInTimeZone().slice(0, 4);
  const safeMonthNum = Number.isFinite(month) && month >= 1 && month <= 12 ? month : Number(businessDateInTimeZone().slice(5, 7));
  const safeMonth = String(safeMonthNum).padStart(2, '0');
  const lastDayNum = new Date(Date.UTC(Number(safeYear), safeMonthNum, 0)).getUTCDate();
  const lastDay = String(lastDayNum).padStart(2, '0');

  const dateFrom = `${safeYear}-${safeMonth}-01T00:00:00.000-03:00`;
  const dateTo = `${safeYear}-${safeMonth}-${lastDay}T23:59:59.999-03:00`;

  return {
    dateFrom,
    dateTo,
    startMs: new Date(dateFrom).getTime(),
    endMs: new Date(dateTo).getTime(),
  };
}

/**
 * Retorna intervalo padrão do mês corrente até hoje no fuso `America/Sao_Paulo`.
 */
export function getDefaultReceiptsPeriod(reference: Date = new Date()): { start: string; end: string } {
  const today = businessDateInTimeZone(reference);
  return {
    start: `${today.slice(0, 7)}-01`,
    end: today,
  };
}
