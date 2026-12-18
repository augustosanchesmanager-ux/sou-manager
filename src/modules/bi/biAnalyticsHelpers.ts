import { canPerformServices } from '../../lib/staff/roles';
import type { RevenueEvolutionPoint, TopService } from '../../types/business-insights';

const MONTHS_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'] as const;

export interface RawBiTransaction {
  amount: number | string | null;
  date: string;
  type: string | null;
  status?: string | null;
  category?: string | null;
}

export interface BiProductiveStaffCandidate {
  id: string;
  name: string;
  role?: string | null;
  status?: string | null;
  working_hours?: {
    _profile?: {
      show_in_calendar?: boolean | null;
    } | null;
  } | null;
}

export interface BiWalkInAppointmentLike {
  staff_id?: string | null;
  staff_name?: string | null;
  price?: number | string | null;
  status?: string | null;
  start_time?: string | null;
}

export interface CashBasisFinancialSummary {
  grossRevenue: number;
  operatingExpenses: number;
  personalExpenses: number;
  netOperatingCash: number;
  netProfitMargin: number;
  pendingIncome: number;
  pendingExpenses: number;
}

export interface MonthlyGoalsInput {
  currentMonthGrossRevenue: number;
  currentMonthAppts: number;
  currentMonthClients: number;
  targetRevenue: number;
  targetAppts: number;
  targetClients: number;
  referenceDate?: Date;
}

export interface MonthlyGoalItem {
  metric: string;
  target: number;
  current: number;
  percentage: number;
  projectedMonthEnd: number;
  isMonthInProgress: boolean;
  unit: 'currency' | 'count';
  status: 'on_track' | 'at_risk' | 'behind';
}

const PAID_STATUSES = new Set(['completed', 'paid', 'settled', 'confirmed']);
const PENDING_STATUSES = new Set(['pending', 'open', 'overdue', 'scheduled']);

/**
 * Extracts YYYY-MM strictly in America/Sao_Paulo without UTC midnight shift bugs.
 */
const toSaoPauloYearMonth = (rawDate: string): string | null => {
  if (!rawDate) return null;
  const trimmed = String(rawDate).trim();
  // Pure date string YYYY-MM-DD: read calendar year/month directly
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed.slice(0, 7);
  }
  const parsed = new Date(trimmed);
  if (!Number.isFinite(parsed.getTime())) return null;
  const isoDate = parsed.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  return isoDate.slice(0, 7);
};

/**
 * Returns true if a transaction belongs to the "Pessoal" (personal/owner withdrawal) category.
 */
export const isPersonalCategory = (category?: string | null): boolean => {
  if (!category) return false;
  const normalized = String(category).trim().toLowerCase();
  return normalized === 'pessoal' || normalized.startsWith('pessoal ') || normalized.startsWith('pessoal/');
};

/**
 * Cash-basis filter: returns true only for effectively settled/paid transactions.
 * Legacy rows without status are treated as paid; pending/open/cancelled/reversed rows are excluded.
 */
export const isPaidCashTransaction = (tx: { status?: string | null }): boolean => {
  if (tx.status === undefined || tx.status === null || String(tx.status).trim() === '') {
    return true;
  }
  const normalized = String(tx.status).trim().toLowerCase();
  return PAID_STATUSES.has(normalized);
};

/**
 * Returns true for open/pending transactions to be shown as a discrete cash-basis auxiliary indicator.
 */
export const isPendingCashTransaction = (tx: { status?: string | null }): boolean => {
  if (!tx.status) return false;
  const normalized = String(tx.status).trim().toLowerCase();
  return PENDING_STATUSES.has(normalized);
};

/**
 * Filters active staff members who actually perform services on the bench/chair.
 * Uses official canPerformServices() ('barber' | 'manager') and respects show_in_calendar !== false.
 */
export const filterProductiveStaff = <T extends BiProductiveStaffCandidate>(staffList: T[]): T[] => {
  return staffList.filter((member) => {
    if (member.status && String(member.status).toLowerCase() !== 'active') {
      return false;
    }
    if (!canPerformServices(member)) {
      return false;
    }
    const showInCalendar = member.working_hours?._profile?.show_in_calendar;
    return showInCalendar !== false;
  });
};

/**
 * Allocates projected walk-in revenue across productive barbers proportionally to their
 * historical completed/confirmed revenue share, falling back to equal split only when total = 0.
 */
export const allocateWalkInByHistory = <T extends { id: string; name: string }>(params: {
  staffList: T[];
  historicalAppointments: BiWalkInAppointmentLike[];
  projectedWalkIns: number;
}): Array<{ id: string; name: string; share: number; allocatedWalkIn: number }> => {
  const { staffList, historicalAppointments, projectedWalkIns } = params;
  if (staffList.length === 0) return [];

  const revenueByStaffId = new Map<string, number>();
  for (const member of staffList) {
    revenueByStaffId.set(member.id, 0);
  }

  for (const appt of historicalAppointments) {
    const status = String(appt.status || '').toLowerCase();
    if (status !== 'completed' && status !== 'confirmed') continue;
    const price = Math.max(0, Number(appt.price) || 0);
    if (price <= 0) continue;

    if (appt.staff_id && revenueByStaffId.has(appt.staff_id)) {
      revenueByStaffId.set(appt.staff_id, (revenueByStaffId.get(appt.staff_id) || 0) + price);
    } else if (appt.staff_name) {
      const matched = staffList.find((s) => s.name === appt.staff_name);
      if (matched) {
        revenueByStaffId.set(matched.id, (revenueByStaffId.get(matched.id) || 0) + price);
      }
    }
  }

  const totalHistoricalRevenue = Array.from(revenueByStaffId.values()).reduce((sum, v) => sum + v, 0);

  return staffList.map((member) => {
    const share = totalHistoricalRevenue > 0
      ? (revenueByStaffId.get(member.id) || 0) / totalHistoricalRevenue
      : 1 / staffList.length;

    return {
      id: member.id,
      name: member.name,
      share,
      allocatedWalkIn: Math.round(projectedWalkIns * share),
    };
  });
};

/**
 * Pure cash-basis financial summary:
 * - Only effectively paid income and operating expenses (excluding "Pessoal").
 * - Guarantees exact mathematical closure: grossRevenue - operatingExpenses === netOperatingCash.
 * - Tracks "Pessoal" and open pendings separately without polluting operating profit.
 */
export const computeCashBasisFinancials = (transactions: RawBiTransaction[]): CashBasisFinancialSummary => {
  let grossRevenue = 0;
  let operatingExpenses = 0;
  let personalExpenses = 0;
  let pendingIncome = 0;
  let pendingExpenses = 0;

  for (const tx of transactions) {
    const amt = Math.abs(Number(tx.amount) || 0);
    if (amt <= 0) continue;

    const isPersonal = isPersonalCategory(tx.category);

    if (isPaidCashTransaction(tx)) {
      if (tx.type === 'income') {
        grossRevenue += amt;
      } else if (tx.type === 'expense') {
        if (isPersonal) {
          personalExpenses += amt;
        } else {
          operatingExpenses += amt;
        }
      }
    } else if (isPendingCashTransaction(tx)) {
      if (tx.type === 'income') {
        pendingIncome += amt;
      } else if (tx.type === 'expense' && !isPersonal) {
        pendingExpenses += amt;
      }
    }
  }

  const roundedGross = Math.round(grossRevenue * 100) / 100;
  const roundedOpExp = Math.round(operatingExpenses * 100) / 100;
  const roundedPersonal = Math.round(personalExpenses * 100) / 100;
  const netOperatingCash = Math.round((roundedGross - roundedOpExp) * 100) / 100;
  const netProfitMargin = roundedGross > 0 ? Math.round((netOperatingCash / roundedGross) * 1000) / 10 : 0;

  return {
    grossRevenue: roundedGross,
    operatingExpenses: roundedOpExp,
    personalExpenses: roundedPersonal,
    netOperatingCash,
    netProfitMargin,
    pendingIncome: Math.round(pendingIncome * 100) / 100,
    pendingExpenses: Math.round(pendingExpenses * 100) / 100,
  };
};

/**
 * Computes monthly goals progress and run-rate projection using America/Sao_Paulo calendar day.
 */
export const computeMonthlyGoalsProgress = (input: MonthlyGoalsInput): MonthlyGoalItem[] => {
  const refDate = input.referenceDate ?? new Date();
  const saoPauloIso = refDate.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const [yearStr, monthStr, dayStr] = saoPauloIso.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const currentDay = Math.max(1, Number(dayStr));
  const daysInCurrentMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const isMonthInProgress = currentDay < daysInCurrentMonth;
  const monthProgressFraction = currentDay / daysInCurrentMonth;

  const project = (current: number) =>
    isMonthInProgress ? Math.round(current / monthProgressFraction) : Math.round(current);

  const revenueCurrent = Math.round(input.currentMonthGrossRevenue);
  const revenuePct = input.targetRevenue > 0 ? Math.min(100, Math.round((revenueCurrent / input.targetRevenue) * 100)) : 0;

  const apptsPct = input.targetAppts > 0 ? Math.min(100, Math.round((input.currentMonthAppts / input.targetAppts) * 100)) : 0;
  const clientsPct = input.targetClients > 0 ? Math.min(100, Math.round((input.currentMonthClients / input.targetClients) * 100)) : 0;

  const statusFor = (pct: number): 'on_track' | 'at_risk' | 'behind' =>
    pct >= 80 ? 'on_track' : pct >= 50 ? 'at_risk' : 'behind';

  return [
    {
      metric: 'Faturamento Bruto',
      target: input.targetRevenue,
      current: revenueCurrent,
      percentage: revenuePct,
      projectedMonthEnd: project(revenueCurrent),
      isMonthInProgress,
      unit: 'currency',
      status: statusFor(revenuePct),
    },
    {
      metric: 'Atendimentos Realizados',
      target: input.targetAppts,
      current: input.currentMonthAppts,
      percentage: apptsPct,
      projectedMonthEnd: project(input.currentMonthAppts),
      isMonthInProgress,
      unit: 'count',
      status: statusFor(apptsPct),
    },
    {
      metric: 'Clientes Atendidos',
      target: input.targetClients,
      current: input.currentMonthClients,
      percentage: clientsPct,
      projectedMonthEnd: project(input.currentMonthClients),
      isMonthInProgress,
      unit: 'count',
      status: statusFor(clientsPct),
    },
  ];
};

/**
 * Builds an accurate 6-month revenue vs expense series keyed by YYYY-MM
 * (never merges same-named months from different years and ignores non-income/non-expense rows).
 */
export const buildRevenueEvolutionSeries = (
  transactions: RawBiTransaction[],
  referenceDate: Date = new Date()
): RevenueEvolutionPoint[] => {
  const refIso = referenceDate.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const [refYearStr, refMonthStr] = refIso.split('-');
  const refYear = Number(refYearStr);
  const refMonthIndex = Number(refMonthStr) - 1; // 0-based

  const buckets = new Map<string, { label: string; income: number; expense: number }>();

  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(refYear, refMonthIndex - offset, 15));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    const shortYear = String(y).slice(-2);
    buckets.set(key, {
      label: `${MONTHS_PT[m]}/${shortYear}`,
      income: 0,
      expense: 0,
    });
  }

  for (const tx of transactions) {
    if (!isPaidCashTransaction(tx)) continue;
    const key = toSaoPauloYearMonth(tx.date);
    if (!key) continue;
    const bucket = buckets.get(key);
    if (!bucket) continue;

    const amount = Math.abs(Number(tx.amount) || 0);
    if (tx.type === 'income') {
      bucket.income += amount;
    } else if (tx.type === 'expense' && !isPersonalCategory(tx.category)) {
      bucket.expense += amount;
    }
  }

  return Array.from(buckets.values()).map((b) => ({
    month: b.label,
    income: Math.round(b.income * 100) / 100,
    expense: Math.round(b.expense * 100) / 100,
  }));
};

export type ServiceQuadrant = 'star' | 'opportunity' | 'traffic' | 'review';

export interface ServiceMatrixPoint {
  name: string;
  count: number;
  revenue: number;
  avgTicket: number;
  revenueShare: number;
  quadrant: ServiceQuadrant;
}

export interface ServiceMatrixResult {
  points: ServiceMatrixPoint[];
  avgVolume: number;
  avgTicket: number;
  countsByQuadrant: Record<ServiceQuadrant, number>;
}

/**
 * Classifies services into a 2x2 strategic matrix (Volume x Ticket Medio)
 * so barbershop managers immediately see Stars vs Opportunities.
 */
export const buildServiceMatrix2x2 = (services: TopService[]): ServiceMatrixResult => {
  const valid = services.filter((s) => s.count > 0);
  if (valid.length === 0) {
    return {
      points: [],
      avgVolume: 0,
      avgTicket: 0,
      countsByQuadrant: { star: 0, opportunity: 0, traffic: 0, review: 0 },
    };
  }

  const totalRevenue = valid.reduce((sum, s) => sum + (Number(s.revenue) || 0), 0);
  const avgVolume = valid.reduce((sum, s) => sum + s.count, 0) / valid.length;
  const enriched = valid.map((s) => ({
    ...s,
    avgTicket: s.count > 0 ? s.revenue / s.count : 0,
  }));
  const avgTicket = enriched.reduce((sum, s) => sum + s.avgTicket, 0) / enriched.length;

  const countsByQuadrant: Record<ServiceQuadrant, number> = {
    star: 0,
    opportunity: 0,
    traffic: 0,
    review: 0,
  };

  const points: ServiceMatrixPoint[] = enriched.map((s) => {
    const highVolume = s.count >= avgVolume;
    const highTicket = s.avgTicket >= avgTicket;
    let quadrant: ServiceQuadrant;
    if (highVolume && highTicket) quadrant = 'star';
    else if (!highVolume && highTicket) quadrant = 'opportunity';
    else if (highVolume && !highTicket) quadrant = 'traffic';
    else quadrant = 'review';

    countsByQuadrant[quadrant] += 1;
    return {
      name: s.name,
      count: s.count,
      revenue: Math.round(s.revenue * 100) / 100,
      avgTicket: Math.round(s.avgTicket * 100) / 100,
      revenueShare: totalRevenue > 0 ? Math.round((s.revenue / totalRevenue) * 1000) / 10 : 0,
      quadrant,
    };
  });

  return {
    points: points.sort((a, b) => b.revenue - a.revenue),
    avgVolume: Math.round(avgVolume * 10) / 10,
    avgTicket: Math.round(avgTicket * 100) / 100,
    countsByQuadrant,
  };
};

export type TopSellingSortBy = 'revenue' | 'quantity';

export interface TopSellingItemInput {
  id?: string;
  comanda_id?: string | null;
  comanda_status?: string | null;
  product_id?: string | null;
  service_id?: string | null;
  item_type?: string | null;
  type?: string | null;
  name?: string | null;
  service_name?: string | null;
  product_name?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
}

export interface TopSellingItem {
  name: string;
  quantity: number;
  revenue: number;
  sharePercent: number;
}

export interface TopSellingItemsResult {
  services: TopSellingItem[];
  products: TopSellingItem[];
  totalServicesCount: number;
  totalProductsCount: number;
}

const PAID_COMANDA_STATUSES = new Set(['paid', 'completed', 'settled']);

const isProductItem = (item: TopSellingItemInput): boolean => {
  const rawType = String(item.item_type || item.type || '').trim().toLowerCase();
  if (rawType === 'product') return true;
  if (rawType === 'service') return false;
  if (item.product_id) return true;
  if (item.service_id) return false;
  return false;
};

/**
 * Aggregates paid comanda items into separate Top Services and Top Products rankings.
 * Strictly filters by paidComandaIds (and comanda_status when present) to stay consistent with cash-basis BI.
 */
export const computeTopSellingItems = (params: {
  items: TopSellingItemInput[];
  paidComandaIds?: Set<string>;
  sortBy?: TopSellingSortBy;
  limit?: number;
}): TopSellingItemsResult => {
  const { items, paidComandaIds, sortBy = 'revenue', limit = 10 } = params;

  const serviceBuckets = new Map<string, { name: string; quantity: number; revenue: number }>();
  const productBuckets = new Map<string, { name: string; quantity: number; revenue: number }>();

  for (const item of items) {
    if (paidComandaIds && (!item.comanda_id || !paidComandaIds.has(item.comanda_id))) {
      continue;
    }
    if (item.comanda_status && !PAID_COMANDA_STATUSES.has(String(item.comanda_status).trim().toLowerCase())) {
      continue;
    }

    const qty = Math.max(0, Number(item.quantity ?? 1) || 0);
    const unitPrice = Math.max(0, Number(item.unit_price ?? 0) || 0);
    if (qty <= 0) continue;

    const isProduct = isProductItem(item);
    const rawName = item.name || (isProduct ? item.product_name : item.service_name || item.product_name) || '';
    const cleanName = String(rawName).trim() || (isProduct ? 'Produto sem nome' : 'Serviço sem nome');
    const key = cleanName.toLowerCase();
    const revenue = qty * unitPrice;

    const targetMap = isProduct ? productBuckets : serviceBuckets;
    const existing = targetMap.get(key);
    if (existing) {
      existing.quantity += qty;
      existing.revenue += revenue;
    } else {
      targetMap.set(key, { name: cleanName, quantity: qty, revenue });
    }
  }

  const finalize = (bucketMap: Map<string, { name: string; quantity: number; revenue: number }>): { list: TopSellingItem[]; totalDistinct: number } => {
    const entries = Array.from(bucketMap.values());
    const totalRevenue = entries.reduce((sum, e) => sum + e.revenue, 0);
    const totalQty = entries.reduce((sum, e) => sum + e.quantity, 0);

    const mapped: TopSellingItem[] = entries.map((e) => {
      const denominator = sortBy === 'quantity' ? totalQty : totalRevenue;
      const numerator = sortBy === 'quantity' ? e.quantity : e.revenue;
      const sharePercent = denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : 0;
      return {
        name: e.name,
        quantity: Math.round(e.quantity * 100) / 100,
        revenue: Math.round(e.revenue * 100) / 100,
        sharePercent,
      };
    });

    mapped.sort((a, b) => {
      if (sortBy === 'quantity') {
        return b.quantity - a.quantity || b.revenue - a.revenue;
      }
      return b.revenue - a.revenue || b.quantity - a.quantity;
    });

    return {
      list: mapped.slice(0, limit),
      totalDistinct: entries.length,
    };
  };

  const servicesRes = finalize(serviceBuckets);
  const productsRes = finalize(productBuckets);

  return {
    services: servicesRes.list,
    products: productsRes.list,
    totalServicesCount: servicesRes.totalDistinct,
    totalProductsCount: productsRes.totalDistinct,
  };
};

export interface BiCommissionRecordInput {
  staff_id?: string | null;
  comanda_id?: string | null;
  gross_value?: number | string | null;
  net_value?: number | string | null;
  commission_value?: number | string | null;
  status?: string | null;
  record_type?: string | null;
}

export interface BiPaidComandaInput {
  id: string;
  staff_id?: string | null;
  total?: number | string | null;
  status?: string | null;
  financial_effect?: boolean | null;
}

export interface CanonicalStaffProductivityRow {
  staffId: string;
  name: string;
  appointmentsCount: number;
  totalGrossRevenue: number;
  avgTicket: number;
  totalCommission: number;
  netShopMargin: number;
  netMarginPercent: number;
}

const roundMoney2 = (val: number): number => Math.round((val + Number.EPSILON) * 100) / 100;

/**
 * Computes per-staff productivity & commissions from canonical sources:
 * - Active `commission_records` (`status = 'active'`, `record_type = 'commission'`)
 *   preserve exact discounts, product commissions, and co-execution splits.
 * - Paid comandas with `financial_effect !== false` and without `commission_records`
 *   (e.g. 0% commission owner/manager settlements) still count toward revenue/ticket
 *   without fabricating commissions.
 */
export const computeCanonicalStaffProductivity = (params: {
  staffList: Array<{ id: string; name: string }>;
  commissionRecords: BiCommissionRecordInput[];
  paidComandas: BiPaidComandaInput[];
}): { staffDetails: CanonicalStaffProductivityRow[]; totalCommissions: number } => {
  const staffNameById = new Map<string, string>();
  for (const st of params.staffList) {
    staffNameById.set(st.id, st.name);
  }

  const buckets = new Map<
    string,
    {
      name: string;
      comandaIds: Set<string>;
      fallbackCount: number;
      revenue: number;
      commission: number;
    }
  >();

  const ensureBucket = (staffId: string) => {
    let bucket = buckets.get(staffId);
    if (!bucket) {
      bucket = {
        name: staffNameById.get(staffId) || 'Profissional',
        comandaIds: new Set<string>(),
        fallbackCount: 0,
        revenue: 0,
        commission: 0,
      };
      buckets.set(staffId, bucket);
    }
    return bucket;
  };

  const comandasWithCommissionRecords = new Set<string>();

  for (const rec of params.commissionRecords) {
    const status = String(rec.status || 'active').toLowerCase();
    const recordType = String(rec.record_type || 'commission').toLowerCase();
    if (status !== 'active' || recordType !== 'commission') continue;

    const staffId = rec.staff_id || 'unknown';
    const bucket = ensureBucket(staffId);

    const rev = Math.max(0, Number(rec.net_value ?? rec.gross_value) || 0);
    const comm = Math.max(0, Number(rec.commission_value) || 0);

    bucket.revenue += rev;
    bucket.commission += comm;
    if (rec.comanda_id) {
      bucket.comandaIds.add(rec.comanda_id);
      comandasWithCommissionRecords.add(rec.comanda_id);
    } else {
      bucket.fallbackCount += 1;
    }
  }

  for (const cmd of params.paidComandas) {
    const status = String(cmd.status || '').toLowerCase();
    if (status !== 'paid' && status !== 'closed') continue;
    if (cmd.id && comandasWithCommissionRecords.has(cmd.id)) continue;
    if (cmd.financial_effect === false) continue;

    const staffId = cmd.staff_id || 'unknown';
    const bucket = ensureBucket(staffId);
    bucket.revenue += Math.max(0, Number(cmd.total) || 0);
    if (cmd.id) {
      bucket.comandaIds.add(cmd.id);
    } else {
      bucket.fallbackCount += 1;
    }
  }

  let totalCommissionsRaw = 0;
  const staffDetails: CanonicalStaffProductivityRow[] = Array.from(buckets.entries()).map(
    ([staffId, bucket]) => {
      const appointmentsCount = bucket.comandaIds.size + bucket.fallbackCount;
      const totalGrossRevenue = roundMoney2(bucket.revenue);
      const totalCommission = roundMoney2(bucket.commission);
      totalCommissionsRaw += bucket.commission;
      const avgTicket = appointmentsCount > 0 ? totalGrossRevenue / appointmentsCount : 0;
      const netShopMargin = roundMoney2(totalGrossRevenue - totalCommission);
      const netMarginPercent = totalGrossRevenue > 0 ? (netShopMargin / totalGrossRevenue) * 100 : 0;

      return {
        staffId,
        name: bucket.name,
        appointmentsCount,
        totalGrossRevenue,
        avgTicket,
        totalCommission,
        netShopMargin,
        netMarginPercent,
      };
    },
  );

  return {
    staffDetails,
    totalCommissions: roundMoney2(totalCommissionsRaw),
  };
};
