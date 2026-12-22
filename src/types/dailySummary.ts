export type ShiftType = 'morning' | 'evening';
export type PreviewChannel = 'WHATSAPP' | 'EMAIL';
export type DispatchStatus = 'SENT' | 'SKIPPED_DUPLICATE' | 'FAILED';

export type B2BAlertEventType =
  | 'comanda_cancelled'
  | 'cash_closing_completed'
  | 'subscription_overdue'
  | 'high_discount_applied';

export type DispatchHistoryCategory = 'all' | 'summaries' | 'alerts';
export type DispatchHistoryStatusFilter = 'all' | 'sent' | 'pending' | 'failed';
export type DispatchHistoryPeriod = 'today' | '7d' | '30d';
export type UnifiedDispatchRawStatus =
  | 'SENT'
  | 'PENDING'
  | 'FAILED'
  | 'DEAD_LETTER'
  | 'SKIPPED_DUPLICATE'
  | (string & {});

export interface UnifiedDispatchCursor {
  createdAt: string;
  id: string;
}

export interface UnifiedDispatchHistoryItem {
  id: string;
  sourceId: string;
  category: 'summaries' | 'alerts';
  title: string;
  subtitle: string;
  rawStatus: UnifiedDispatchRawStatus;
  statusGroup: 'sent' | 'pending' | 'failed' | 'duplicate' | 'unknown';
  isDeadLetter: boolean;
  createdAtIso: string;
  occurredAtIso: string;
  recipientPhone: string | null;
  providerMessageId: string | null;
  errorMessage: string | null;
  attempts?: number;
}

export interface UnifiedDispatchHistoryPage {
  items: UnifiedDispatchHistoryItem[];
  hasMore: boolean;
  nextCursor: UnifiedDispatchCursor | null;
}

export interface StaffOccupancyItem {
  staffId: string;
  name: string;
  initials: string;
  roleBadge: string;
  isManager?: boolean;
  scheduledCount: number;
  projectedRevenue: number;
  occupancyPercentage: number;
  freeWindows: string;
  timeRangeDescription: string;
}

export interface ClubClientItem {
  time: string;
  clientName: string;
  serviceDescription: string;
  status: 'Em dia' | 'Renova Hoje' | 'Pendente';
}

export interface FinancialAlertItem {
  id: string;
  title: string;
  subtitle: string;
  amount: number;
  type: 'payable' | 'receivable' | 'club_renewal';
}

export interface MorningSummaryData {
  scheduledCount: number;
  scheduledDeltaLabel: string;
  projectedRevenue: number;
  projectedBreakdownLabel: string;
  occupancyRate: number;
  freeSlotsLabel: string;
  clubSubscribersCount: number;
  staffOccupancy: StaffOccupancyItem[];
  clubClients: ClubClientItem[];
  financialAlerts: FinancialAlertItem[];
}

export interface OpenComandaItem {
  id: string;
  comandaNumber: string;
  clientName: string;
  staffName: string;
  serviceDescription: string;
  time: string;
  amount: number;
}

export interface StaffClosingItem {
  staffId: string;
  name: string;
  roleDescription: string;
  completedCount: number;
  cashRevenue: number;
  clubCredits: number;
  commissionAmount: number;
}

export interface EveningSummaryData {
  realizedRevenue: number;
  paymentBreakdownLabel: string;
  clubCreditsCount: number;
  completedCount: number;
  totalAppointments: number;
  openCount: number;
  cancelledCount: number;
  ticketMedio: number;
  ticketMedioDeltaLabel: string;
  openComandasTotal: number;
  openComandas: OpenComandaItem[];
  staffClosing: StaffClosingItem[];
  totalCashRevenue: number;
  totalClubCredits: number;
  totalCommissions: number;
}

export interface AutomationSettings {
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
  sendIndividualBarber: boolean;
  b2bWhatsappEnabled: boolean;
  managerWhatsappPhone: string;
  realtimeAlertsEnabled: boolean;
  realtimeAlertEvents: B2BAlertEventType[];
  highDiscountThresholdPct: number;
  highDiscountThresholdAmount: number;
  skipEmptyEveningSummary: boolean;
}

export interface DispatchLogItem {
  id: string;
  date: string;
  shift: ShiftType;
  channel: PreviewChannel;
  idempotencyKey: string;
  status: DispatchStatus;
  dispatchedAt: string;
}

export interface DailySummaryPayload {
  date: string;
  formattedDate: string;
  tenantName: string;
  unitName: string;
  timezone: string;
  morning: MorningSummaryData;
  evening: EveningSummaryData;
  automationSettings: AutomationSettings;
  recentLogs: DispatchLogItem[];
}
