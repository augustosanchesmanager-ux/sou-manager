import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Settings,
  Briefcase,
  Clock,
  Receipt,
  CircleDollarSign,
  Plus,
  User,
  ChevronDown,
  ChevronUp,
  Ban,
  Download,
  QrCode,
  CalendarOff,
  Search,
  Scissors,
  CheckCircle2
} from 'lucide-react';
import { ScheduleClientSearchModal } from '../components/schedule/cockpit/ScheduleClientSearchModal';
import { ScheduleWhatsAppPanel } from '../components/schedule/cockpit/ScheduleWhatsAppPanel';
import { useScheduleWhatsAppCockpit } from '../src/hooks/useScheduleWhatsAppCockpit';
import type {
  CockpitAppointmentSummary,
  CockpitSearchableClient,
} from '../src/utils/scheduleCockpitSearch';
import type { Client as DomainClient } from '../domain/client/types';
import ClientProfile360Drawer from '../components/customers/ClientProfile360Drawer';
import { BookingQrCodePanel } from '../src/components/qrcode/BookingQrCodePanel';
import { supabase, getScopedClient, ensureAppSupportsModule } from '../services/supabaseClient';
import { generateIdempotencyKey } from '@/src/utils/idempotency';
import Toast from '../components/Toast';
import Modal from '../components/ui/Modal';
import DatePickerInput from '../components/ui/DatePickerInput';
import { useAuth, isManagerAccessRole } from '../context/AuthContext';
import {
  APPOINTMENT_DISCOUNT_REASON_OTHER,
  APPOINTMENT_DISCOUNT_REASON_PRESETS,
  calculateAppointmentDiscount,
  parseAppointmentDiscountReason,
  parseDiscountNumber,
  resolveAppointmentDiscountReason,
  validateAppointmentDiscount,
  type AppointmentDiscountType,
} from '../domain/appointment/discount';
import { getTotalAvailableCredits, normalizeCreditBalances } from '../src/utils/chefClubCredits';
import { getBusinessLabels } from '../src/lib/apps/businessLabels';
import { appointmentApplicationService, AppointmentError } from '../application/appointment';
import { appointmentRepository } from '../domain/appointment';
import { comandaRepository, type AppointmentComandaSummary } from '../domain/comanda';
import { comandaItemRepository } from '../domain/comanda/item-repository';
import { serviceExecutionParticipantRepository } from '../domain/comanda/participant-repository';
import { staffRepository } from '../domain/staff';
import { serviceRepository } from '../domain/service/repository';
import { promotionRepository } from '../domain/promotion/repository';
import { chefClubSubscriptionRepository } from '../domain/chefClub/subscription-repository';
import { chefClubPlanRepository } from '../domain/chefClub/plan-repository';
import { chefClubCreditRepository } from '../domain/chefClub/credit-repository';
import { getCatalogDisplayName, getEsteticaDemoServiceName } from '../src/lib/catalog/display';
import { shouldAppearOnSchedule } from '../src/lib/staff/roles';
import {
  appointmentStatusMeta,
  appointmentDotColors,
  normalizeAppointmentStatus,
  getAppointmentStatusMeta,
} from '../shared/status/appointment';
import {
  ExistingAppointmentsAction,
  ScheduleBlock,
  ScheduleBlockInput,
  blockAppliesToDate,
  blockMatchesProfessional,
  blockOverlapsTimeRange,
  detectBlockConflicts,
  getBlocksForDate,
  isDateFullyBlocked,
  scheduleBlocksApi,
  toDateKey,
} from '../services/scheduleBlocksApi';
import {
  QUICK_BLOCK_PRESETS,
  QuickBlockPresetId,
  calculatePresetTimes,
  detectPresetAppointmentConflicts,
} from '../services/scheduleQuickBlocks';
import { isSharedServiceItem, calculateParticipantBaseValue } from '../domain/commission';
import { buildWhatsAppUrl, findClientByCanonicalPhone } from '../src/lib/utils/phone';
import { WhatsAppTemplateDropdown } from '../src/components/whatsapp/WhatsAppTemplateDropdown';
import { buildNoShowWhatsAppUrl, buildPublicBookingUrl } from '../src/utils/whatsappHub';
import { getTodayDateKey, toLocalDateKey } from '../src/utils/dateTimezone';
import { clientRepository } from '../domain/client/repository';
import { confirmAppointmentAttendance, correctAppointmentAttendance } from '../src/lib/finance/attendance';
import { unblockComandaIfDue } from '../src/lib/finance/unblock';
import { BarberChairQueue } from '../components/schedule/BarberChairQueue';
import { CategoryIcon } from '../components/schedule/CategoryIcon';
import { ScheduleBlockFormModal } from '../components/schedule/ScheduleBlockFormModal';
import { ScheduleBlockDetailDrawer } from '../components/schedule/ScheduleBlockDetailDrawer';
import { getCategoryMeta } from '../domain/scheduleBlock/categories';
import { scheduleBlockApplicationService } from '../application/scheduleBlock';
import { QuickWalkInModal, type QuickWalkInPayload } from '../components/schedule/QuickWalkInModal';
import { AppointmentActionMenu } from '../components/schedule/AppointmentActionMenu';
import { DailyReconciliationBar } from '../components/schedule/DailyReconciliationBar';
import { QuickCheckoutModal } from '../components/checkout/QuickCheckoutModal';
import { ChairSelfCheckoutModal } from '../components/checkout/ChairSelfCheckoutModal';
import { QuickRegisterAndSettleModal } from '../components/checkout/QuickRegisterAndSettleModal';
import {
  findOpenComandaForAppointment,
  type HydratedQuickComanda,
  type QuickPdvCatalogItem,
} from '../application/checkout/quickPdv';
import { stockRepository } from '../domain/stock/stockRepository';
import { type QueueAppointment } from '../src/utils/barberQueue';
import { triggerHapticFeedback } from '../src/utils/feedbackSensory';
import {
  comandaScheduleSyncService,
  appointmentComandaSyncService,
  AppointmentComandaSyncError,
} from '../application/appointment/comandaSync';
import { canModifyLinkedComanda, type CascadingCancelEvaluation } from '@/src/utils/comandaScheduleSync';
import {
  SCHEDULE_DURATION_PRESETS,
  calculateServicesNominalDuration,
  getResolvedAppointmentInterval,
  detectAppointmentOverlap,
  decimalHoursToMinutes,
  resolveDurationToMinutes,
  buildLocalDateTimeFromDecimal,
} from '@/src/utils/scheduleDuration';
import { scheduleDurationService } from '../services/scheduleDurationService';
import { WaitlistModal } from '../components/schedule/WaitlistModal';
import { waitlistService } from '../services/waitlistService';
import { RecurringConfirmModal, type RecurringAppointmentInfo } from '../components/schedule/RecurringConfirmModal';
import { FixedSchedulesDrawer } from '../components/schedule/FixedSchedulesDrawer';
import { recurringScheduleService } from '../src/modules/schedule/recurringScheduleService';
import {
  calculateProjectedDates,
  parseLocalDate,
  type RecurrenceFrequency,
} from '../src/utils/recurringSchedule';
import {
  enrichClientsWithFamilyContext,
  searchClientsWithDependents,
  type FamilyEnrichedClient,
} from '../src/utils/clientFamilySearch';

import {
  calculateBarberOccupancyStats,
  getStaffDaySchedule,
  validateAppointmentAgainstWorkingHours,
  type DBStaff,
  type DBService,
  type DBClient,
  type CalendarAppointment,
  type DisplayMode,
  type ListPeriod,
  type QuickChip,
  type AppointmentFiltersState,
  type EnrichedAppointment,
  type NewAppointmentForm,
  type ScheduleBlockForm,
  type ScheduleConfirmIntent,
  SCHEDULE_START_HOUR,
  SCHEDULE_END_HOUR,
  SCHEDULE_SLOT_DURATION,
  SCHEDULE_GRID_SLOT_MINUTES,
  SCHEDULE_TOTAL_HOURS,
  buildSelectableTimeSlots,
  isHiddenFromScheduleMissingError,
  roleLabels,
  statusColors,
  getAtelierAppointmentStyle,
  getComandaStatusDisplay,
  getOriginLabel,
  getShortNotes,
  isAppointmentOverdue,
  getDecimalTimeLabel,
  getTimelinePercent,
  getAppointmentEndLabel,
  getDateInputValue,
  parseDateInputValue,
  toLocalDatetimeInput,
} from './schedule/scheduleHelpers';

const Schedule: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { appSlug, tenantId, tenantSlug, tenant, user, accessRole, canAccessSuperAdmin } = useAuth();
  const [isBookingQrModalOpen, setIsBookingQrModalOpen] = useState(false);
  const businessLabels = getBusinessLabels(appSlug);
  const isEsteticaApp = appSlug === 'estetica';
  const serviceLabel = businessLabels.service;
  const servicePluralLabel = businessLabels.servicePlural;
  const serviceLabelLower = serviceLabel.toLowerCase();
  const orderLabel = businessLabels.order;
  const orderLabelLower = orderLabel.toLowerCase();
  const orderPluralLabel = businessLabels.orderPlural;
  const professionalLabel = businessLabels.professional;
  const getVisibleRoleLabel = useCallback((role: string) => {
    if (!isEsteticaApp) return roleLabels[role] || role;
    if (role === 'Manager') return 'Gestor';
    if (role === 'Barber') return professionalLabel;
    if (role === 'Receptionist') return 'Recepção';
    return roleLabels[role] || role;
  }, [isEsteticaApp, professionalLabel]);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return 'chair';
    }
    return 'calendar';
  });
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [isHeaderExpanded, setIsHeaderExpanded] = useState(true);
  const [isMoreActionsOpen, setIsMoreActionsOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info'; action?: { label: string; onClick: () => void } } | null>(null);

  const isBarberRole = accessRole === 'barber';

  // Data from Supabase
  const [staffList, setStaffList] = useState<DBStaff[]>([]);
  const currentUserStaff = React.useMemo(() => {
    if (!user) return null;
    return staffList.find((s) => s.id === user.id || (user.email && (s as any).email === user.email)) || null;
  }, [user, staffList]);

  const [selectedQueueStaffId, setSelectedQueueStaffId] = useState<string>('all');
  const [showQuickWalkInModal, setShowQuickWalkInModal] = useState(false);
  const [isWalkInSubmitting, setIsWalkInSubmitting] = useState(false);
  const [productsList, setProductsList] = useState<Array<{ id: string; name: string; price: number; stock?: number }>>([]);
  const [showQuickRegisterModal, setShowQuickRegisterModal] = useState(false);
  const [quickRegisterPrefillClient, setQuickRegisterPrefillClient] = useState<{
    id?: string | null;
    name: string;
    phone?: string | null;
  } | null>(null);
  const [quickCheckoutComanda, setQuickCheckoutComanda] = useState<HydratedQuickComanda | null>(null);
  const [quickCheckoutOpen, setQuickCheckoutOpen] = useState(false);
  const [chairCheckoutOpen, setChairCheckoutOpen] = useState(false);

  useEffect(() => {
    if (isBarberRole && currentUserStaff?.id) {
      setSelectedQueueStaffId(currentUserStaff.id);
    } else if (isBarberRole && staffList.length > 0 && selectedQueueStaffId === 'all') {
      setSelectedQueueStaffId(staffList[0].id);
    }
  }, [isBarberRole, currentUserStaff, staffList]);
  const [servicesList, setServicesList] = useState<DBService[]>([]);
  const [clientsList, setClientsList] = useState<DBClient[]>([]);
  const [appointments, setAppointments] = useState<CalendarAppointment[]>([]);
  const [modalDateAppointments, setModalDateAppointments] = useState<CalendarAppointment[] | null>(null);
  const [scheduleBlocks, setScheduleBlocks] = useState<ScheduleBlock[]>([]);
  const [scheduleBlockHistory, setScheduleBlockHistory] = useState<ScheduleBlock[]>([]);
  const [activePromotions, setActivePromotions] = useState<any[]>([]);
  const [comandasByAppointment, setComandasByAppointment] = useState<Record<string, AppointmentComandaSummary>>({});
  const [loading, setLoading] = useState(true);
  const [deletingBlockId, setDeletingBlockId] = useState<string | null>(null);
  const [showOnlyBlocks] = useState(false);
  const [pendingBlockRequestCount, setPendingBlockRequestCount] = useState(0);
  const [pendingBlockConflictCount, setPendingBlockConflictCount] = useState(0);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [waitlistWaitingCount, setWaitlistWaitingCount] = useState(0);
  const [isClientSearchOpen, setIsClientSearchOpen] = useState(false);
  const [cockpitProfileClient, setCockpitProfileClient] = useState<DomainClient | null>(null);
  const [cockpitWalkInPrefill, setCockpitWalkInPrefill] = useState<{
    clientId?: string | null;
    name: string;
    phone: string;
  } | null>(null);

  const refreshWaitlistCount = useCallback(async () => {
    if (!tenantId) return;
    try {
      const count = await waitlistService.countWaiting(tenantId);
      setWaitlistWaitingCount(count);
    } catch {
      // Silencioso em caso de tabela ainda vazia
    }
  }, [tenantId]);

  useEffect(() => {
    void refreshWaitlistCount();
  }, [refreshWaitlistCount]);
  const [listFilters, setListFilters] = useState<AppointmentFiltersState>({
    date: getDateInputValue(new Date()),
    period: 'today',
    professional: 'all',
    status: 'all',
    service: 'all',
    origin: 'all',
    search: '',
    quickChip: 'all',
  });
  const [showFiltersDropdown, setShowFiltersDropdown] = useState(false);
  const scheduleCreateLockRef = useRef(false);
  const scheduleIdempotencyKeyRef = useRef<string | null>(null);
  const silentAppointmentRefreshRef = useRef(false);
  const [isSavingAppointment, setIsSavingAppointment] = useState(false);

  // Week days (Mon-Sun of the week containing selectedDate)
  const getWeekDays = (date: Date): Date[] => {
    const d = new Date(date);
    const day = d.getDay(); // 0=Sun
    const monday = new Date(d);
    monday.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
    return Array.from({ length: 7 }, (_, i) => {
      const wd = new Date(monday);
      wd.setDate(monday.getDate() + i);
      return wd;
    });
  };
  const weekDays = React.useMemo(() => getWeekDays(selectedDate), [selectedDate]);
  const selectedDateKey = toDateKey(selectedDate);

  const toHourDecimal = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return hour + (minute / 60);
  };

  const startOfRangeDate = (date: Date) => {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  };

  const endOfRangeDate = (date: Date) => {
    const d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d;
  };

  const getListRange = useCallback(() => {
    const now = new Date();
    if (listFilters.period === 'tomorrow') {
      const tomorrow = new Date(now);
      tomorrow.setDate(now.getDate() + 1);
      return { start: startOfRangeDate(tomorrow), end: endOfRangeDate(tomorrow) };
    }

    if (listFilters.period === 'week') {
      const start = startOfRangeDate(now);
      const end = endOfRangeDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6));
      return { start, end };
    }

    if (listFilters.period === 'month') {
      const start = startOfRangeDate(now);
      const end = endOfRangeDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
      return { start, end };
    }

    if (listFilters.period === 'custom') {
      const customDate = parseDateInputValue(listFilters.date) || selectedDate;
      return { start: startOfRangeDate(customDate), end: endOfRangeDate(customDate) };
    }

    return { start: startOfRangeDate(now), end: endOfRangeDate(now) };
  }, [listFilters.date, listFilters.period, selectedDate]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isBeneficiaryMode, setIsBeneficiaryMode] = useState(false);
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<ScheduleBlock | null>(null);
  const [blockModalInitialStaffId, setBlockModalInitialStaffId] = useState<string | null>(null);
  const [selectedBlockForDetail, setSelectedBlockForDetail] = useState<ScheduleBlock | null>(null);
  const [confirmIntent, setConfirmIntent] = useState<ScheduleConfirmIntent | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Detail Modal State
  const [selectedAppointment, setSelectedAppointment] = useState<CalendarAppointment | null>(null);
  const [isDetailDrawerOpen, setIsDetailDrawerOpen] = useState(false);
  const isDetailModalOpen = false;
  const setIsDetailModalOpen = (_open: boolean) => {};

  // Cancel Modal State
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellationType, setCancellationType] = useState<string>('');
  const [appointmentToCancel, setAppointmentToCancel] = useState<{ id: string; client: string } | null>(null);
  const [showPaymentDecisionModal, setShowPaymentDecisionModal] = useState(false);
  const [cancelComandaEvaluation, setCancelComandaEvaluation] = useState<CascadingCancelEvaluation | null>(null);
  const [retailActionChoice, setRetailActionChoice] = useState<'discard_all' | 'retain_retail'>('discard_all');
  const cancelModalRef = useRef<HTMLDivElement>(null);

  // Quick Block Dropdown state per staff in schedule header
  const [activeQuickBlockMenuStaffId, setActiveQuickBlockMenuStaffId] = useState<string | null>(null);

  // P4 — Correção retroativa de attended_at (apenas gestão)
  const isManagementRole = accessRole === 'manager' || accessRole === 'superadmin';
  const [correctionAppointment, setCorrectionAppointment] = useState<CalendarAppointment | null>(null);
  const [correctionDatetime, setCorrectionDatetime] = useState('');
  const [correctionMotivo, setCorrectionMotivo] = useState('');
  const [correctionBusy, setCorrectionBusy] = useState(false);
  const [correctionError, setCorrectionError] = useState<string | null>(null);

  useEffect(() => {
    if (showCancelModal && cancelModalRef.current) {
      requestAnimationFrame(() => {
        cancelModalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [showCancelModal]);

  const dynamicTimeSlots = React.useMemo(
    () => buildSelectableTimeSlots(SCHEDULE_START_HOUR, SCHEDULE_END_HOUR, SCHEDULE_GRID_SLOT_MINUTES),
    [],
  );

  const selectableTimeSlots = React.useMemo(() => buildSelectableTimeSlots(), []);

  const [editingAppointmentId, setEditingAppointmentId] = useState<string | null>(null);
  const [editingComandaStatus, setEditingComandaStatus] = useState<string | null>(null);
  const canManageAppointmentDiscount = isManagerAccessRole(accessRole);
  const [discountType, setDiscountType] = useState<AppointmentDiscountType>('fixed');
  const [discountValueInput, setDiscountValueInput] = useState<string>('');
  const [discountReasonPreset, setDiscountReasonPreset] = useState<string>('');
  const [discountReasonDetail, setDiscountReasonDetail] = useState<string>('');
  const resolvedDiscountReason = resolveAppointmentDiscountReason(discountReasonPreset, discountReasonDetail);
  const [discountAppliedBy, setDiscountAppliedBy] = useState<string | null>(null);
  const [discountAppliedAt, setDiscountAppliedAt] = useState<string | null>(null);
  const [initialDiscountSignature, setInitialDiscountSignature] = useState<string>('fixed::0::');

  const resetAppointmentDiscountState = useCallback(() => {
    setDiscountType('fixed');
    setDiscountValueInput('');
    setDiscountReasonPreset('');
    setDiscountReasonDetail('');
    setDiscountAppliedBy(null);
    setDiscountAppliedAt(null);
    setInitialDiscountSignature('fixed::0::');
  }, []);

  const isComandaLocked = React.useMemo(() => {
    return Boolean(
      editingAppointmentId &&
      editingComandaStatus &&
      ['paid', 'closed', 'billed'].includes(editingComandaStatus)
    );
  }, [editingAppointmentId, editingComandaStatus]);

  // Form State
  const [formData, setFormData] = useState<NewAppointmentForm>({
    client: '',
    clientPhone: '',
    service: '',
    serviceIds: [],
    staffId: '',
    date: getTodayDateKey(),
    start: SCHEDULE_START_HOUR,
    duration: 0,
    notes: '',
    isRecurring: false,
    recurrenceFrequency: 'weekly',
    recurrenceOccurrences: 4,
    recurrenceCustomDays: 7,
    recurrenceEndDate: '',
  });
  const [cativaConfirmAppointment, setCativaConfirmAppointment] = useState<RecurringAppointmentInfo | null>(null);
  const [isCativaConfirmModalOpen, setIsCativaConfirmModalOpen] = useState(false);
  const [isFixedSchedulesDrawerOpen, setIsFixedSchedulesDrawerOpen] = useState(
    () => typeof window !== 'undefined' && window.location.hash.includes('openFixed=1')
  );
  const [reschedulingPendingFixedId, setReschedulingPendingFixedId] = useState<string | null>(null);
  const [pendingFixedIdsToReleaseOnSave, setPendingFixedIdsToReleaseOnSave] = useState<string[]>([]);
  const [pendingFixedOverrideCandidates, setPendingFixedOverrideCandidates] = useState<Array<{ id: string; client: string }> | null>(null);
  const [serviceSearchTerm, setServiceSearchTerm] = useState('');

  const selectedServices = React.useMemo(
    () => servicesList.filter((service) => formData.serviceIds.includes(service.id)),
    [formData.serviceIds, servicesList],
  );

  const appointmentsForModalDate = modalDateAppointments ?? appointments;

  // Client Autocomplete & Family Dependent State
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [filteredClients, setFilteredClients] = useState<FamilyEnrichedClient<DBClient>[]>([]);
  const [isNewClientMode, setIsNewClientMode] = useState(false);
  const [chefClubInfo, setChefClubInfo] = useState<{ planName: string; credits: number; status: string } | null>(null);
  const [isAddingChildInline, setIsAddingChildInline] = useState(false);
  const [inlineChildName, setInlineChildName] = useState('');
  const [inlineChildBirthday, setInlineChildBirthday] = useState('');
  const [isSavingInlineChild, setIsSavingInlineChild] = useState(false);
  const [showOverbookModal, setShowOverbookModal] = useState(false);
  const [overbookConflicts, setOverbookConflicts] = useState<CalendarAppointment[]>([]);
  const [forceOverbook, setForceOverbook] = useState(false);
  const searchWrapperRef = useRef<HTMLDivElement>(null);
  const overbookModalRef = useRef<HTMLDivElement>(null);

  const enrichedClientsList = React.useMemo(
    () => enrichClientsWithFamilyContext(clientsList),
    [clientsList],
  );

  const selectedClientRecord = React.useMemo(() => {
    if (!selectedClientId) return null;
    return enrichedClientsList.find((c) => c.id === selectedClientId) || null;
  }, [selectedClientId, enrichedClientsList]);

  const selectedClientDependents = React.useMemo(() => {
    if (!selectedClientRecord || selectedClientRecord.isDependent) return [];
    return enrichedClientsList.filter((c) => c.parent_client_id === selectedClientRecord.id);
  }, [selectedClientRecord, enrichedClientsList]);

  const sameDayAppointmentForClient = React.useMemo(() => {
    if (!isModalOpen || editingAppointmentId || !formData.date || (!formData.client && !formData.clientPhone)) {
      return null;
    }
    const cleanPhone = (formData.clientPhone || '').replace(/\D/g, '');
    const cleanName = (formData.client || '').trim().toLowerCase();

    return appointmentsForModalDate.find((apt) => {
      if (apt.status === 'cancelled' || apt.status === 'no_show') return false;
      const aptDate = apt.date ? toLocalDateKey(apt.date) : '';
      if (aptDate !== formData.date) return false;

      if (selectedClientId && apt.clientId) {
        return apt.clientId === selectedClientId;
      }

      const aptPhone = (apt.clientPhone || '').replace(/\D/g, '');
      const aptName = (apt.client || '').trim().toLowerCase();

      const phoneMatches =
        !selectedClientRecord?.isDependent &&
        cleanPhone.length >= 10 &&
        aptPhone.length >= 10 &&
        (cleanPhone === aptPhone || cleanPhone.endsWith(aptPhone) || aptPhone.endsWith(cleanPhone));
      const nameMatches = cleanName.length >= 3 && aptName === cleanName;

      return phoneMatches || nameMatches;
    });
  }, [
    isModalOpen,
    editingAppointmentId,
    formData.date,
    formData.client,
    formData.clientPhone,
    appointmentsForModalDate,
    selectedClientId,
    selectedClientRecord,
  ]);
  const filteredServicesForModal = React.useMemo(() => {
    const normalizedSearch = serviceSearchTerm.trim().toLowerCase();
    if (!normalizedSearch) return servicesList;
    return servicesList.filter((service) =>
      `${service.name} ${getCatalogDisplayName(service, appSlug)}`.toLowerCase().includes(normalizedSearch),
    );
  }, [serviceSearchTerm, servicesList]);
  const selectedServicesTotal = React.useMemo(() => selectedServices.reduce((sum, service) => sum + Number(service.price || 0), 0), [selectedServices]);

  const getServicesLabel = (services: DBService[]) => {
    if (services.length === 0) return '';
    if (services.length === 1) return services[0].name;
    return `${services[0].name} +${services.length - 1}`;
  };

  const getServicesDurationHours = (services: DBService[]) => {
    if (services.length === 0) return 0;
    const totalMinutes = services.reduce(
      (sum, service) => sum + Number(service.duration || 0) + Number(service.buffer || 0),
      0,
    );
    return Math.max(0.25, Math.round((totalMinutes / 60) * 100) / 100);
  };

  const nominalServicesDurationMinutes = React.useMemo(() => {
    return calculateServicesNominalDuration(formData.serviceIds, servicesList);
  }, [formData.serviceIds, servicesList]);

  useEffect(() => {
    const navState = location.state as {
      openNewAppointment?: boolean;
      clientId?: string;
      client?: string;
      clientPhone?: string;
      staffId?: string;
      date?: string;
      start?: number;
    } | null;
    if (!navState?.openNewAppointment) return;

    setEditingAppointmentId(null);
    setEditingComandaStatus(null);
    resetAppointmentDiscountState();
    setSelectedClientId(navState.clientId ?? null);
    setIsAddingChildInline(false);
    setFormData(prev => ({
      ...prev,
      client: navState.client ?? '',
      clientPhone: navState.clientPhone ?? '',
      staffId: navState.staffId || prev.staffId,
      date: navState.date || prev.date,
      start: typeof navState.start === 'number' ? navState.start : prev.start,
      service: '',
      serviceIds: [],
      duration: 0,
      notes: '',
    }));
    setServiceSearchTerm('');
    setIsModalOpen(true);

    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  useEffect(() => {
    if (showOverbookModal && overbookModalRef.current) {
      requestAnimationFrame(() => {
        overbookModalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }, [showOverbookModal]);

  // Fetch base data
  const fetchBaseData = useCallback(async () => {
    if (!tenantId) {
      setStaffList([]);
      setServicesList([]);
      setClientsList([]);
      setFilteredClients([]);
      return;
    }

    const scheduleAppSlug = ensureAppSupportsModule(appSlug, 'schedule', ['barber']);

    const [loadedStaff, loadedServices, loadedClients, activePromos, loadedProducts] = await Promise.all([
      staffRepository.list(tenantId).catch(() => []),
      serviceRepository.listFull(tenantId).catch((err) => {
        console.error('Erro ao buscar serviços:', err);
        return [] as any[];
      }),
      clientRepository.list(tenantId).catch(() => [] as DBClient[]),
      promotionRepository.listActive(tenantId, scheduleAppSlug).catch(() => []),
      stockRepository.listProducts(tenantId).catch(() => []),
    ]);

    setStaffList(
      loadedStaff
        .filter((s) => s.status === 'active')
        .filter(shouldAppearOnSchedule) as DBStaff[]
    );

    const activeServices = loadedServices.filter((s: any) => s.active === true);
    const resolvedServices = activeServices.length > 0
      ? activeServices
      : loadedServices.filter((s: any) => s.active !== false && s.is_active !== false);

    setServicesList(
      resolvedServices.map((s: any) => ({
        id: s.id,
        name: s.name,
        duration: Number(s.duration ?? s.duration_minutes) || 30,
        ...(s.buffer !== undefined ? { buffer: s.buffer } : {}),
        price: Number(s.price) || 0,
      }))
    );

    if (loadedClients) {
      setClientsList(loadedClients);
      setFilteredClients(enrichClientsWithFamilyContext(loadedClients));
    }
    if (Array.isArray(loadedProducts)) {
      setProductsList(
        loadedProducts
          .filter((p) => p.active !== false && p.purpose !== 'internal_use' && Number(p.sale_price) > 0)
          .map((p) => ({
            id: p.id,
            name: p.name,
            price: Number(p.sale_price) || 0,
            stock: Number(p.stock_quantity) || 0,
          })),
      );
    }
    if (activePromos) {
      const now = new Date();
      const validPromos = activePromos.filter((p: any) => {
        const start = new Date(p.start_date);
        const end = new Date(p.end_date);
        end.setHours(23, 59, 59, 999);
        return now >= start && now <= end;
      });
      setActivePromotions(validPromos);
    }
  }, [appSlug, tenantId]);

  const fetchAppointmentsInRange = useCallback(async (rangeStart: string, rangeEnd: string): Promise<CalendarAppointment[]> => {
    if (!tenantId) {
      return [];
    }

    const scheduleAppSlug = ensureAppSupportsModule(appSlug, 'schedule', ['barber']);

    const fetchAppointmentRows = async (options: { includeHiddenFilter: boolean; includeServerRange: boolean }) => (
      appointmentRepository.list(
        tenantId,
        {
          staffId: accessRole === 'barber' && user?.id ? user.id : undefined,
          includeHidden: options.includeHiddenFilter ? false : undefined,
          ...(options.includeServerRange ? { startTimeFrom: rangeStart, startTimeTo: rangeEnd } : {}),
        },
        scheduleAppSlug,
      )
    );

    let includeHiddenFilter = true;
    let appointmentRows: Awaited<ReturnType<typeof fetchAppointmentRows>> = [];

    try {
      appointmentRows = await fetchAppointmentRows({ includeHiddenFilter, includeServerRange: true });
    } catch (error) {
      if (isHiddenFromScheduleMissingError(error)) {
        includeHiddenFilter = false;
        try {
          appointmentRows = await fetchAppointmentRows({ includeHiddenFilter, includeServerRange: true });
        } catch (retryError) {
          console.warn('Falha ao carregar agendamentos com filtro por start_time. Aplicando fallback local.', retryError);
          const fallbackData = await fetchAppointmentRows({ includeHiddenFilter, includeServerRange: false });
          appointmentRows = fallbackData.filter((apt) => {
            const startTime = new Date(apt.start_time).getTime();
            const isVisible = apt.hidden_from_schedule === undefined || apt.hidden_from_schedule === false;
            return isVisible
              && !Number.isNaN(startTime)
              && startTime >= new Date(rangeStart).getTime()
              && startTime <= new Date(rangeEnd).getTime();
          });
        }
      } else {
        console.warn('Falha ao carregar agendamentos com filtro por start_time. Aplicando fallback local.', error);
        let fallbackData: Awaited<ReturnType<typeof fetchAppointmentRows>>;
        try {
          fallbackData = await fetchAppointmentRows({ includeHiddenFilter, includeServerRange: false });
        } catch (fallbackError) {
          if (isHiddenFromScheduleMissingError(fallbackError)) {
            includeHiddenFilter = false;
            fallbackData = await fetchAppointmentRows({ includeHiddenFilter, includeServerRange: false });
          } else {
            throw fallbackError;
          }
        }
        appointmentRows = fallbackData.filter((apt) => {
          const startTime = new Date(apt.start_time).getTime();
          const isVisible = apt.hidden_from_schedule === undefined || apt.hidden_from_schedule === false;
          return isVisible
            && !Number.isNaN(startTime)
            && startTime >= new Date(rangeStart).getTime()
            && startTime <= new Date(rangeEnd).getTime();
        });
      }
    }

    appointmentRows = [...appointmentRows].sort(
      (first: any, second: any) => new Date(first.start_time).getTime() - new Date(second.start_time).getTime(),
    );

    return appointmentRows.map(apt => {
      const d = new Date(apt.start_time);
      const startHour = d.getHours() + d.getMinutes() / 60;
      const resolvedMinutes = Number(apt.duration_minutes) || (Number(apt.duration) ? (Number(apt.duration) <= 12 ? Math.round(Number(apt.duration) * 60) : Math.round(Number(apt.duration))) : 60);
      const resolvedDecimal = Math.round((resolvedMinutes / 60) * 100) / 100;

      return {
        id: apt.id,
        clientId: apt.client_id || null,
        staffId: apt.staff_id,
        serviceId: apt.service_id || null,
        start: startHour,
        duration: resolvedDecimal,
        duration_minutes: resolvedMinutes,
        client: apt.client_name || 'Cliente',
        service: getEsteticaDemoServiceName(apt.service_name, appSlug) || serviceLabel,
        status: apt.status,
        color: statusColors[apt.status] || 'bg-sched-scheduled',
        staffName: apt.staff_name || '',
        clientPhone: apt.client_phone || '',
        price: apt.price || 0,
        startTime: apt.start_time,
        notes: apt.notes || '',
        date: apt.start_time,
        source: apt.source || null,
        channel: apt.channel || null,
        isOverbooked: Boolean(apt.is_overbooked || apt.is_walk_in),
        isRecurring: Boolean(apt.is_recurring),
        attendedAt: apt.attended_at || null,
        attendedAtSource: apt.attended_at_source || null,
        discountType: apt.discount_type ?? null,
        discountValue: apt.discount_value ?? null,
        discountAmount: Number(apt.discount_amount || 0),
        discountReason: apt.discount_reason ?? null,
        discountAppliedBy: apt.discount_applied_by ?? null,
        discountAppliedAt: apt.discount_applied_at ?? null,
      };
    });
  }, [accessRole, appSlug, serviceLabel, tenantId, user?.id]);

  // Fetch appointments for the selected date (or week)
  const fetchAppointments = useCallback(async () => {
    const isSilent = silentAppointmentRefreshRef.current;
    silentAppointmentRefreshRef.current = false;

    if (!tenantId) {
      setAppointments([]);
      setComandasByAppointment({});
      setLoading(false);
      return;
    }

    if (!isSilent) {
      setLoading(true);
    }
    try {
      let rangeStart: string;
      let rangeEnd: string;

      if (displayMode === 'list') {
        const listRange = getListRange();
        rangeStart = listRange.start.toISOString();
        rangeEnd = listRange.end.toISOString();
      } else if (displayMode === 'chair') {
        const dStart = new Date(selectedDate);
        dStart.setHours(0, 0, 0, 0);
        const dEnd = new Date(selectedDate);
        dEnd.setHours(23, 59, 59, 999);
        rangeStart = dStart.toISOString();
        rangeEnd = dEnd.toISOString();
      } else if (viewMode === 'week') {
        const days = getWeekDays(selectedDate);
        const first = new Date(days[0]);
        first.setHours(0, 0, 0, 0);
        const last = new Date(days[6]);
        last.setHours(23, 59, 59, 999);
        rangeStart = first.toISOString();
        rangeEnd = last.toISOString();
      } else {
        const dStart = new Date(selectedDate);
        dStart.setHours(0, 0, 0, 0);
        const dEnd = new Date(selectedDate);
        dEnd.setHours(23, 59, 59, 999);
        rangeStart = dStart.toISOString();
        rangeEnd = dEnd.toISOString();
      }

      const scheduleAppSlug = ensureAppSupportsModule(appSlug, 'schedule', ['barber']);
      const mapped = await fetchAppointmentsInRange(rangeStart, rangeEnd);

      if (mapped.length > 0) {
        setAppointments(mapped);

        const appointmentIds = mapped.map((apt) => apt.id);
        if (appointmentIds.length > 0) {
          const nextComandasByAppointment = await comandaRepository.getComandaStatusesByAppointmentIds(appointmentIds, tenantId, scheduleAppSlug);
          setComandasByAppointment(nextComandasByAppointment);
        } else {
          setComandasByAppointment({});
        }
      } else {
        setAppointments([]);
        setComandasByAppointment({});
      }
    } catch (err) {
      console.error('[Schedule] Erro ao carregar agendamentos:', err);
      setAppointments([]);
      setComandasByAppointment({});
    } finally {
      setLoading(false);
    }
  }, [appSlug, displayMode, fetchAppointmentsInRange, getListRange, selectedDate, tenantId, viewMode]);

  const fetchScheduleBlocks = useCallback(async () => {
    if (!tenantId) {
      setScheduleBlocks([]);
      setScheduleBlockHistory([]);
      return;
    }

    let rangeStartDate: Date;
    let rangeEndDate: Date;

    if (viewMode === 'week') {
      const days = getWeekDays(selectedDate);
      rangeStartDate = startOfRangeDate(days[0]);
      rangeEndDate = endOfRangeDate(days[6]);
    } else {
      rangeStartDate = startOfRangeDate(selectedDate);
      rangeEndDate = endOfRangeDate(selectedDate);
    }

    const rangeStart = toDateKey(rangeStartDate);
    const rangeEnd = toDateKey(rangeEndDate);

    try {
      const [activeBlocks, history] = await Promise.all([
        scheduleBlocksApi.listByRange(tenantId, { startDate: rangeStart, endDate: rangeEnd }),
        scheduleBlocksApi.listHistory(tenantId, 100),
      ]);
      const approvedActiveBlocks = activeBlocks.filter(
        (b) => (b.approval_status || 'approved') === 'approved',
      );
      setScheduleBlocks(approvedActiveBlocks);
      setScheduleBlockHistory(history);
      setPendingBlockRequestCount(
        history.filter((b) => b.status === 'active' && b.approval_status === 'pending').length,
      );
      scheduleBlockApplicationService
        .listPendingConflicts(tenantId, approvedActiveBlocks)
        .then((items) => setPendingBlockConflictCount(items.length))
        .catch(() => setPendingBlockConflictCount(0));
    } catch (err) {
      console.error('Erro ao buscar bloqueios da agenda:', err);
      setToast({ message: 'Não foi possível carregar os bloqueios da agenda.', type: 'error' });
    }
  }, [selectedDate, tenantId, viewMode]);

  useEffect(() => { fetchBaseData(); }, [fetchBaseData]);
  useEffect(() => { fetchAppointments(); }, [fetchAppointments, selectedDate]);
  useEffect(() => { fetchScheduleBlocks(); }, [fetchScheduleBlocks]);

  // Close suggestions when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(event.target as Node)) {
        setShowClientSuggestions(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Sync modal date with selected view date (only when creating a new appointment)
  useEffect(() => {
    if (isModalOpen && !editingAppointmentId) {
      setFormData(prev => ({ ...prev, date: toLocalDateKey(selectedDate), staffId: prev.staffId || (staffList[0]?.id ?? '') }));
    }
  }, [editingAppointmentId, isModalOpen, selectedDate, staffList]);

  // Fetch appointments for the date selected inside the modal when it differs from the loaded view
  useEffect(() => {
    if (!isModalOpen || !tenantId || !/^\d{4}-\d{2}-\d{2}$/.test(formData.date)) {
      setModalDateAppointments(null);
      return;
    }

    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const selectedDateKey = `${year}-${month}-${day}`;

    if (formData.date === selectedDateKey && displayMode !== 'list') {
      setModalDateAppointments(null);
      return;
    }

    let cancelled = false;
    setModalDateAppointments([]);

    const dStart = new Date(`${formData.date}T00:00:00`);
    const dEnd = new Date(`${formData.date}T23:59:59.999`);

    fetchAppointmentsInRange(dStart.toISOString(), dEnd.toISOString())
      .then((mapped) => {
        if (!cancelled) {
          setModalDateAppointments(mapped);
        }
      })
      .catch((err) => {
        console.warn('Falha ao carregar agendamentos para a data do modal:', err);
        if (!cancelled) {
          setModalDateAppointments(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [displayMode, fetchAppointmentsInRange, formData.date, isModalOpen, selectedDate, tenantId]);

  const handleNavigateToCheckout = async (apt: CalendarAppointment) => {
    try {
      if (!tenantId) {
        navigate('/checkout');
        return;
      }

      const scheduleAppSlug = ensureAppSupportsModule(appSlug || 'barber', 'schedule', ['barber']);

      let existingComanda: { id: string; status: string } | null = null;
      let existingComandaError: unknown = null;
      try {
        existingComanda = await comandaRepository.findLatestByAppointment(apt.id, tenantId, scheduleAppSlug);
      } catch (err) {
        existingComandaError = err;
      }

      if (existingComandaError) {
        throw existingComandaError;
      }

      if (existingComanda?.id && existingComanda.status !== 'cancelled') {
        if (existingComanda.status === 'blocked') {
          try {
            const unblockResult = await unblockComandaIfDue({
              tenantId,
              comandaId: existingComanda.id,
              status: existingComanda.status,
              appointmentStartTime: apt.startTime,
              supabase: getScopedClient('barber'),
            });
            if (unblockResult.unblocked) {
              setComandasByAppointment((prev) => ({
                ...prev,
                [apt.id]: {
                  id: existingComanda.id,
                  status: 'open',
                  total: prev[apt.id]?.total ?? Number(apt.price || 0),
                },
              }));
            }
          } catch (unblockError) {
            console.warn('[Schedule] Falha ao auto-desbloquear comanda ao abrir:', unblockError);
          }
        } else {
          setComandasByAppointment((prev) => ({
            ...prev,
            [apt.id]: {
              id: existingComanda.id,
              status: existingComanda.status,
              total: prev[apt.id]?.total ?? Number(apt.price || 0),
            },
          }));
        }
        navigate(`/checkout/${existingComanda.id}`);
        return;
      }

      const clientData = await clientRepository.findByPhoneOrName(apt.clientPhone, apt.client, tenantId);

      const clientId = clientData?.id || '';

      navigate('/checkout', {
        state: {
          fromAppointment: true,
          appointmentId: apt.id,
          clientId: clientId,
          clientName: apt.client,
          serviceName: apt.service,
          staffId: apt.staffId,
          price: apt.price
        }
      });
    } catch (err) {
      console.error('Error navigating to checkout:', err);
      navigate('/checkout');
    }
  };

  const handleInputChange = (field: keyof NewAppointmentForm, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setError(null);

    if (field === 'service') {
      const selectedService = servicesList.find(s => s.name === value);
      if (selectedService) {
        const fullDuration = (selectedService.duration + (selectedService.buffer || 0)) / 60;
        setFormData(prev => ({ ...prev, service: value, duration: fullDuration }));
      }
    }

    if (field === 'client') {
      setSelectedClientId(null);
      setIsAddingChildInline(false);
      const filtered = searchClientsWithDependents(clientsList, String(value || ''), {
        includeAllOnEmpty: true,
      });
      setFilteredClients(filtered);
      setShowClientSuggestions(true);
      setIsNewClientMode(false);
    }
  };

  const toggleServiceSelection = (service: DBService) => {
    setError(null);
    setFormData((prev) => {
      const nextServiceIds = prev.serviceIds.includes(service.id)
        ? prev.serviceIds.filter((id) => id !== service.id)
        : [...prev.serviceIds, service.id];
      const nextServices = servicesList.filter((item) => nextServiceIds.includes(item.id));
      return {
        ...prev,
        serviceIds: nextServiceIds,
        service: getServicesLabel(nextServices),
        duration: getServicesDurationHours(nextServices),
      };
    });
  };

  const loadChefClubInfo = async (clientName: string, explicitClientId?: string | null) => {
    const client = explicitClientId
      ? clientsList.find((c) => c.id === explicitClientId)
      : clientsList.find((c) => c.name === clientName);
    if (!client) {
      setChefClubInfo(null);
      return;
    }

    if (!tenantId) {
      setChefClubInfo(null);
      return;
    }

    let subscription = null;
    let subError: unknown = null;
    try {
      subscription = await chefClubSubscriptionRepository.getActiveByClient(client.id, tenantId);
    } catch (err) {
      subError = err;
      console.warn('[loadChefClubInfo] Falha ao buscar subscription:', err);
    }

    let inheritedHolderName: string | null = null;
    if (!subError && !subscription && client.parent_client_id) {
      const parentClient = clientsList.find((c) => c.id === client.parent_client_id);
      try {
        const parentSub = await chefClubSubscriptionRepository.getActiveByClient(client.parent_client_id, tenantId);
        if (parentSub) {
          subscription = parentSub;
          inheritedHolderName = parentClient?.name || 'Responsável';
        }
      } catch (err) {
        console.warn('[loadChefClubInfo] Falha ao buscar subscription do responsável:', err);
      }
    }

    if (!subscription) {
      setChefClubInfo(null);
      return;
    }

    let planName = 'Plano ativo';
    try {
      const plan = await chefClubPlanRepository.get(subscription.plan_id, tenantId);
      if (plan?.name) {
        planName = inheritedHolderName ? `${plan.name} (Titular: ${inheritedHolderName})` : plan.name;
      } else if (inheritedHolderName) {
        planName = `Plano ativo (Titular: ${inheritedHolderName})`;
      }
    } catch (planError) {
      console.warn('[loadChefClubInfo] Falha ao buscar plano:', planError);
      if (inheritedHolderName) {
        planName = `Plano ativo (Titular: ${inheritedHolderName})`;
      }
    }

    let availableCredits = 0;
    try {
      const credits = await chefClubCreditRepository.getActiveBySubscription(subscription.id, tenantId);
      if (credits) {
        const serviceBalances = normalizeCreditBalances(
          credits.service_balance_map,
          Number(credits.available_credits) || 0,
          Number(credits.used_credits) || 0,
        );
        availableCredits = serviceBalances.length > 0
          ? getTotalAvailableCredits(serviceBalances)
          : Number(credits.available_credits) || 0;
      }
    } catch (creditsError) {
      console.warn('[loadChefClubInfo] Falha ao buscar créditos:', creditsError);
    }

    setChefClubInfo({
      planName,
      credits: availableCredits,
      status: subscription.status
    });
  };

  const selectClient = async (target: DBClient | FamilyEnrichedClient<DBClient> | string) => {
    const resolved =
      typeof target === 'string'
        ? enrichedClientsList.find((c) => c.name === target)
        : enrichedClientsList.find((c) => c.id === target.id) || target;

    const resolvedId = typeof target === 'string' ? resolved?.id || null : target.id;
    const resolvedName = typeof target === 'string' ? target : target.name;
    const resolvedPhone: string =
      resolved && 'effectivePhone' in resolved && typeof resolved.effectivePhone === 'string'
        ? resolved.effectivePhone
        : resolved?.phone || '';

    setSelectedClientId(resolvedId);
    setIsAddingChildInline(false);
    setInlineChildName('');
    setInlineChildBirthday('');
    setFormData((prev) => ({
      ...prev,
      client: resolvedName,
      clientPhone: resolvedPhone || prev.clientPhone,
    }));
    setShowClientSuggestions(false);
    setIsNewClientMode(false);
    await loadChefClubInfo(resolvedName, resolvedId);
  };

  const handleCreateInlineDependent = async () => {
    if (!tenantId || !selectedClientRecord || selectedClientRecord.isDependent) return;
    const cleanName = inlineChildName.trim();
    if (!cleanName) {
      setError('Informe o nome do filho/dependente.');
      return;
    }

    setIsSavingInlineChild(true);
    setError(null);
    try {
      const created = await clientRepository.createDependent(
        {
          id: selectedClientRecord.id,
          phone: selectedClientRecord.effectivePhone || selectedClientRecord.phone,
          parent_client_id: selectedClientRecord.parent_client_id,
        },
        {
          name: cleanName,
          birthday: inlineChildBirthday || undefined,
        },
        tenantId,
      );

      const newEntry: DBClient = {
        id: created.id,
        name: created.name,
        phone: created.phone,
        parent_client_id: created.parent_client_id,
        is_shared_phone: created.is_shared_phone,
      };

      const nextList = [...clientsList, newEntry];
      setClientsList(nextList);
      setFilteredClients(enrichClientsWithFamilyContext(nextList));
      setSelectedClientId(created.id);
      setFormData((prev) => ({
        ...prev,
        client: created.name,
        clientPhone: created.phone || selectedClientRecord.effectivePhone || selectedClientRecord.phone,
      }));
      setIsAddingChildInline(false);
      setInlineChildName('');
      setInlineChildBirthday('');
      setToast({
        message: `${created.name} vinculado(a) a ${selectedClientRecord.name} e selecionado(a) para o agendamento.`,
        type: 'success',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro ao cadastrar filho/dependente.';
      setError(message);
    } finally {
      setIsSavingInlineChild(false);
    }
  };

  const enableNewClientMode = () => {
    setSelectedClientId(null);
    setIsAddingChildInline(false);
    setIsNewClientMode(true);
    setShowClientSuggestions(false);
    setChefClubInfo(null);
  };

  const handleEditAppointment = (apt: CalendarAppointment) => {
    setEditingAppointmentId(apt.id);
    setEditingComandaStatus(null);
    setSelectedClientId(apt.clientId || null);
    setIsAddingChildInline(false);

    if (tenantId) {
      void comandaRepository
        .findLatestByAppointment(apt.id, tenantId, appSlug)
        .then((comanda) => {
          setEditingComandaStatus(comanda?.status || null);
        })
        .catch((err) => {
          console.error('[SMG][SCHEDULE] Erro ao carregar status da comanda vinculada:', err);
        });
    }

    const datePart = toLocalDateKey(apt.startTime);
    const rawServiceNames = (apt.service || '')
      .split(',')
      .map((name) => name.trim().toLowerCase())
      .filter(Boolean);
    const matchedServices = servicesList.filter(
      (service) =>
        (apt.serviceId && service.id === apt.serviceId) ||
        service.name === apt.service ||
        rawServiceNames.includes(service.name.trim().toLowerCase()),
    );

    setFormData({
      client: apt.client,
      clientPhone: apt.clientPhone,
      service: apt.service,
      serviceIds: matchedServices.map((service) => service.id),
      staffId: apt.staffId,
      date: datePart,
      start: apt.start,
      duration: apt.duration,
      notes: apt.notes || '',
    });

    const hydratedDiscountType: AppointmentDiscountType = apt.discountType === 'percent' ? 'percent' : 'fixed';
    const hydratedDiscountValue = Number(apt.discountValue || apt.discountAmount || 0);
    const hydratedDiscountReason = apt.discountReason || '';
    const parsedDiscountReason = parseAppointmentDiscountReason(hydratedDiscountReason);
    setDiscountType(hydratedDiscountType);
    setDiscountValueInput(hydratedDiscountValue > 0 ? String(hydratedDiscountValue) : '');
    setDiscountReasonPreset(parsedDiscountReason.preset);
    setDiscountReasonDetail(parsedDiscountReason.customNote);
    setDiscountAppliedBy(apt.discountAppliedBy || null);
    setDiscountAppliedAt(apt.discountAppliedAt || null);
    setInitialDiscountSignature(`${hydratedDiscountType}::${hydratedDiscountValue}::${hydratedDiscountReason.trim()}`);

    void loadChefClubInfo(apt.client, apt.clientId);
    setIsDetailDrawerOpen(false);
    setIsModalOpen(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault(); // Necessário para permitir o drop
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDropAppointment = async (e: React.DragEvent, dropStaffId: string, dropDate?: string) => {
    e.preventDefault();
    const aptId = e.dataTransfer.getData('aptId');
    if (!aptId) return;

    const apt = appointments.find(a => a.id === aptId);
    if (!apt) return;

    const columnRect = e.currentTarget.getBoundingClientRect();
    const yPosition = e.clientY - columnRect.top;

    // Calcula o novo horário dinamicamente (respeita escala compacta no modo Dia)
    const percentage = yPosition / columnRect.height;
    const dropRangeStart = viewMode === 'day' ? dayTimelineRange.startHour : SCHEDULE_START_HOUR;
    const dropRangeTotal = viewMode === 'day' ? dayTimelineRange.totalHours : SCHEDULE_TOTAL_HOURS;
    const exactHour = dropRangeStart + (percentage * dropRangeTotal);

    // Arredonda para blocos de 5 minutos mais próximos
    const roundedHour = Math.round(exactHour * 12) / 12;

    if (roundedHour < SCHEDULE_START_HOUR || roundedHour >= SCHEDULE_END_HOUR) {
      setToast({ message: 'Horário fora de operação.', type: 'error' });
      return;
    }

    // Calcula nova Start_time usando minutos inteiros
    const dateStr = dropDate || toLocalDateKey(apt.startTime);
    const newStartTimeLine = buildLocalDateTimeFromDecimal(dateStr, roundedHour);
    const aptDurationMinutes = apt.duration_minutes || decimalHoursToMinutes(apt.duration);
    const newEndTimeLine = new Date(newStartTimeLine.getTime() + aptDurationMinutes * 60 * 1000);

    // Validação Anti-Overbooking
    const dropDateKey = toDateKey(dateStr);
    const overlapCheck = detectAppointmentOverlap(
      {
        id: apt.id,
        staffId: dropStaffId,
        dateKey: dropDateKey,
        startDecimal: roundedHour,
        durationDecimal: apt.duration,
      },
      appointments.map((a) => ({
        id: a.id,
        staffId: a.staffId,
        dateKey: toDateKey(a.date),
        startDecimal: a.start,
        durationDecimal: a.duration,
        status: a.status,
      })),
    );

    if (overlapCheck.hasOverlap) {
      setToast({ message: 'Conflito de horário! Não é possível encaixar aqui.', type: 'error' });
      return;
    }

    const blockDateKey = toDateKey(dateStr);
    const hasBlockConflict = scheduleBlocks.some((block) =>
      doesBlockMatchDateAndStaff(block, blockDateKey, dropStaffId) &&
      blockOverlapsTimeRange(block, roundedHour, roundedHour + apt.duration),
    );
    if (hasBlockConflict) {
      setToast({ message: 'Não é possível mover: existe bloqueio de agenda nesse período.', type: 'error' });
      return;
    }

    const dropStaff = staffList.find((s) => s.id === dropStaffId);
    if (dropStaff) {
      const shiftValidation = validateAppointmentAgainstWorkingHours({
        staffName: dropStaff.name,
        workingHours: dropStaff.working_hours,
        dateKey: blockDateKey,
        startHour: roundedHour,
        durationHours: apt.duration,
      });
      if (!shiftValidation.allowed) {
        setToast({ message: shiftValidation.reason || 'Horário fora do expediente do profissional.', type: 'error' });
        return;
      }
    }

    // Frente 1.H: Guardrail contábil preventivo antes de mover agendamento para outro profissional
    if (tenantId && dropStaffId !== apt.staffId) {
      try {
        const comandaDetails = await comandaScheduleSyncService.getLinkedComandaDetails(tenantId, apt.id);
        const check = canModifyLinkedComanda(comandaDetails.comanda);
        if (!check.canModify) {
          setToast({
            message: check.message || 'Não é possível alterar profissional/serviço: a comanda correspondente já foi fechada/paga.',
            type: 'error',
          });
          return;
        }
      } catch (checkErr) {
        console.warn('[Schedule] Erro ao verificar trava de comanda vinculada no drag:', checkErr);
      }
    }

    // Otimista Update UI
    setAppointments(prev => prev.map(a =>
      a.id === apt.id
        ? {
          ...a,
          staffId: dropStaffId,
          staffName: staffList.find(s => s.id === dropStaffId)?.name || apt.staffName,
          start: roundedHour,
          startTime: newStartTimeLine.toISOString(),
          date: newStartTimeLine.toISOString(),
        }
        : a
    ));

    try {
      if (!tenantId) {
        setToast({ message: 'Tenant inválido para mover agendamento.', type: 'error' });
        fetchAppointments();
        return;
      }

      const selectedStaff = staffList.find(s => s.id === dropStaffId);

      const servicesPayload = apt.serviceId
        ? [{
            serviceId: apt.serviceId,
            name: apt.service || '',
            price: Number(apt.price) || 0,
            duration: apt.duration_minutes || Math.round((Number(apt.duration) || 0.5) * 60),
          }]
        : [];

      const syncResult = await appointmentComandaSyncService.syncAppointmentWithComanda({
        tenantId,
        appointmentId: apt.id,
        newStaffId: dropStaffId,
        newStartTime: newStartTimeLine.toISOString(),
        newEndTime: newEndTimeLine.toISOString(),
        services: servicesPayload,
        notes: apt.notes || '',
        syncComanda: true,
      });

      if (syncResult.comandaUpdated && dropStaffId !== apt.staffId && selectedStaff?.name) {
        setToast({
          message: `Agendamento e comanda atualizados para ${selectedStaff.name}`,
          type: 'success',
        });
      } else {
        setToast({ message: 'Agendamento movido com sucesso!', type: 'success' });
      }
      fetchAppointments();
    } catch (err) {
      console.error('Error dragging appointment:', err);
      fetchAppointments(); // Revert on failure
      const message = err instanceof AppointmentComandaSyncError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Erro ao mover agendamento.';
      setToast({ message, type: 'error' });
    }
  };

  const handleCancelAppointment = async (appointmentId: string, paymentDecision?: 'remarcar' | 'estornar') => {
    if (!tenantId) {
      setToast({ message: 'Tenant inválido para cancelar agendamento.', type: 'error' });
      return;
    }

    try {
      await appointmentApplicationService.cancelAppointment({
        tenantId,
        appointmentId,
        cancellationType: (cancellationType as any) || 'client_request',
        cancellationReason: cancelReason || 'Não informado',
        userId: user?.id || '',
        paymentDecision,
      });

      setToast({ message: 'Agendamento cancelado com sucesso.', type: 'info' });
      setAppointments((prev) => prev.filter((apt) => apt.id !== appointmentId));
      closeDetailDrawer();
      silentAppointmentRefreshRef.current = true;
      void fetchAppointments();
    } catch (err) {
      console.error('Error cancelling appointment:', err);
      if (err instanceof AppointmentError && err.code === 'PAYMENT_DECISION_REQUIRED') {
        setShowPaymentDecisionModal(true);
        return;
      }
      setToast({ message: 'Erro ao cancelar agendamento.', type: 'error' });
    }
  };

  const openCancelModal = (appointment: CalendarAppointment) => {
    setAppointmentToCancel({ id: appointment.id, client: appointment.client });
    setCancelReason('');
    setCancellationType('');
    setCancelComandaEvaluation(null);
    setRetailActionChoice('discard_all');
    setShowCancelModal(true);

    if (tenantId) {
      void comandaScheduleSyncService
        .evaluateCancel(tenantId, appointment.id)
        .then((evaluation) => {
          setCancelComandaEvaluation(evaluation);
        })
        .catch((err) => {
          console.warn('[Schedule] Erro ao avaliar cancelamento em cascata:', err);
        });
    }
  };

  const confirmCancelAppointment = async (paymentDecision?: 'remarcar' | 'estornar') => {
    if (!appointmentToCancel || !tenantId) return;
    const targetAppointment = appointmentToCancel;
    setShowCancelModal(false);
    if (paymentDecision) {
      setShowPaymentDecisionModal(false);
    }

    try {
      if (cancelComandaEvaluation?.reason === 'has_products' && retailActionChoice === 'retain_retail') {
        const details = await comandaScheduleSyncService.getLinkedComandaDetails(tenantId, targetAppointment.id);
        if (details.comanda) {
          const serviceItem = details.items.find((i) => i.service_id !== null && i.service_id !== undefined);
          await comandaScheduleSyncService.cancelAppointmentAndRetainRetailComanda({
            tenantId,
            appointmentId: targetAppointment.id,
            comandaId: details.comanda.id,
            serviceItemId: serviceItem?.id,
            cancellationType,
            cancellationReason: cancelReason,
            userId: user?.id,
          });
          setToast({
            message: 'Agendamento cancelado. Comanda mantida no balcão com os produtos avulsos.',
            type: 'info',
          });
          setAppointments((prev) => prev.filter((apt) => apt.id !== targetAppointment.id));
          closeDetailDrawer();
          silentAppointmentRefreshRef.current = true;
          void fetchAppointments();
          setAppointmentToCancel(null);
          return;
        }
      }

      await handleCancelAppointment(targetAppointment.id, paymentDecision);
    } catch (cancelErr) {
      console.error('[Schedule] Erro ao processar cancelamento:', cancelErr);
      setToast({ message: 'Erro ao processar cancelamento do agendamento.', type: 'error' });
    } finally {
      setAppointmentToCancel(null);
    }
  };

  const openCorrectionModal = (appointment: CalendarAppointment) => {
    setCorrectionAppointment(appointment);
    setCorrectionDatetime(appointment.attendedAt ? toLocalDatetimeInput(appointment.attendedAt) : toLocalDatetimeInput(appointment.startTime));
    setCorrectionMotivo('');
    setCorrectionError(null);
  };

  const submitAttendanceCorrection = async () => {
    if (!correctionAppointment || !tenantId) return;

    const motivo = correctionMotivo.trim();
    if (!motivo) {
      setCorrectionError('O motivo é obrigatório para corrigir o atendimento.');
      return;
    }

    const newAttendedAt = new Date(correctionDatetime);
    if (!correctionDatetime || Number.isNaN(newAttendedAt.getTime())) {
      setCorrectionError('Informe uma data e hora válidas para o atendimento.');
      return;
    }

    const apptId = correctionAppointment.id;
    setCorrectionBusy(true);
    setCorrectionError(null);
    try {
      const result = await correctAppointmentAttendance({
        tenantId,
        appointmentId: apptId,
        newAttendedAt: newAttendedAt.toISOString(),
        motivo,
        supabase,
      });
      const correctedAt = result.correctedAttendedAt || newAttendedAt.toISOString();
      setAppointments((prev) => prev.map((apt) => apt.id === apptId ? { ...apt, attendedAt: correctedAt, attendedAtSource: 'management_correction' } : apt));
      setSelectedAppointment((prev) => prev && prev.id === apptId ? { ...prev, attendedAt: correctedAt, attendedAtSource: 'management_correction' } : prev);
      setCorrectionAppointment(null);
      setCorrectionDatetime('');
      setCorrectionMotivo('');
      setToast({ message: result.message || 'Atendimento corrigido com sucesso.', type: 'success' });
    } catch (err) {
      console.error('Erro ao corrigir atendimento:', err);
      setCorrectionError(err instanceof Error ? err.message : 'Erro ao corrigir o atendimento.');
    } finally {
      setCorrectionBusy(false);
    }
  };

  const doesBlockMatchDateAndStaff = (block: ScheduleBlock, dateKey: string, staffId: string) => {
    return blockAppliesToDate(block, dateKey) && blockMatchesProfessional(block, staffId);
  };

  /**
   * Executa a criação instantânea de um bloqueio a partir do cabeçalho da coluna do barbeiro.
   * Valida preventivamente contra qualquer agendamento ativo. Se houver conflito, emite alerta bloqueante.
   */
  const handleQuickBlockForStaff = async (staffId: string, staffName: string, presetId: QuickBlockPresetId) => {
    if (!tenantId) {
      setToast({ message: 'Tenant inválido para criar bloqueio.', type: 'error' });
      return;
    }

    try {
      const targetDateKey = selectedDateKey || toDateKey(new Date());
      const calculated = calculatePresetTimes(presetId);

      // 1. Checagem preventiva e estrita de conflitos com agendamentos do barbeiro no dia
      const conflictCheck = detectPresetAppointmentConflicts(
        appointments,
        staffId,
        targetDateKey,
        calculated.blockType,
        calculated.startTime,
        calculated.endTime
      );

      if (conflictCheck.hasConflict) {
        // Bloqueio impedido: não cancela nem sobrescreve cliente
        setToast({
          message: `Bloqueio impedido: ${conflictCheck.conflictingAppointments.length} agendamento(s) ativo(s) no horário de ${staffName}. Cancele ou remarque antes.`,
          type: 'error',
        });
        return;
      }

      // 2. Checagem de sobreposição com blocos já existentes
      const payload: ScheduleBlockInput = {
        block_type: calculated.blockType === 'full_day' ? 'full_day' : 'time_range',
        category: presetId === 'folga_hoje' ? 'folga' : 'pausa',
        professional_id: staffId,
        start_date: targetDateKey,
        end_date: targetDateKey,
        start_time: calculated.blockType === 'full_day' ? null : calculated.startTime,
        end_time: calculated.blockType === 'full_day' ? null : calculated.endTime,
        reason: `${calculated.reason} (${staffName})`,
        notes: `Criado via ação rápida da grade (${calculated.preset.label})`,
        recurrence_type: 'none',
        recurrence_until: null,
        existing_appointments_action: 'keep',
      };

      const activeBlocks = scheduleBlockHistory.filter((block) => block.status === 'active');
      const overlappingBlocks = detectBlockConflicts(activeBlocks, payload);
      if (overlappingBlocks.length > 0) {
        setToast({
          message: `Já existe um bloqueio no mesmo horário para ${staffName}.`,
          type: 'error',
        });
        return;
      }

      // 3. Persistência
      await scheduleBlocksApi.create(tenantId, user?.id || null, payload);
      await fetchScheduleBlocks();
      setToast({
        message: `${calculated.preset.label} aplicada com sucesso para ${staffName}!`,
        type: 'success',
      });
    } catch (err: any) {
      console.error('[SMG][SCHEDULE][QUICK_BLOCK][ERROR]', err);
      setToast({
        message: err?.message || 'Falha ao aplicar bloqueio rápido.',
        type: 'error',
      });
    }
  };

  const handleOpenCreateBlockModal = (staffId?: string) => {
    setEditingBlock(null);
    setBlockModalInitialStaffId(staffId || null);
    setIsBlockModalOpen(true);
  };

  const handleEditBlock = (block: ScheduleBlock) => {
    setEditingBlock(block);
    setBlockModalInitialStaffId(block.professional_id);
    setIsBlockModalOpen(true);
  };

  const executeDeleteBlock = async (block: ScheduleBlock) => {
    if (!tenantId || deletingBlockId) return;
    setDeletingBlockId(block.id);
    try {
      await scheduleBlocksApi.remove(tenantId, block.id, user?.id || null);
      setToast({ message: 'Bloqueio removido com sucesso.', type: 'success' });
      fetchScheduleBlocks();
    } catch (err) {
      console.error('[SMG][SCHEDULE][BLOCK_DELETE][ERROR]', err);
      setToast({ message: 'Não foi possível remover o bloqueio.', type: 'error' });
    } finally {
      setDeletingBlockId(null);
    }
  };

  const handleDeleteBlock = (block: ScheduleBlock) => {
    setConfirmIntent({ type: 'deleteBlock', block });
  };

  const handleSave = async (options?: { preventLock?: boolean; forceOverbookOverride?: boolean }) => {
    const effectiveForceOverbook = Boolean(options?.forceOverbookOverride || forceOverbook);
    if (!tenantId) {
      setError('Tenant inválido para salvar agendamento.');
      return;
    }

    if (!formData.client || selectedServices.length === 0) {
      setError(`Por favor, preencha o nome do cliente e selecione ao menos um ${serviceLabelLower}.`);
      return;
    }

    if (!formData.staffId || !formData.staffId.trim()) {
      setError(`Por favor, selecione um ${professionalLabel.toLowerCase()} para o agendamento.`);
      return;
    }

    if (!formData.duration || Number(formData.duration) <= 0) {
      setError('Defina uma duração maior que 0 minutos para o agendamento.');
      return;
    }

    if (isNewClientMode && !formData.clientPhone) {
      setError("Para novos clientes, informe um telefone de contato.");
      return;
    }

    if (scheduleCreateLockRef.current && !options?.preventLock) {
      setError('Agendamento já está sendo criado. Aguarde alguns segundos.');
      return;
    }
    if (!options?.preventLock) {
      scheduleCreateLockRef.current = true;
    }

    if (!scheduleIdempotencyKeyRef.current) {
      scheduleIdempotencyKeyRef.current = generateIdempotencyKey('schedule-appt');
    }

    const scheduleAppSlug = ensureAppSupportsModule(appSlug || 'barber', 'schedule', ['barber']);

    const selectedService = selectedServices[0];
    const selectedStaff = staffList.find(s => s.id === formData.staffId);
    const selectedServicesLabel = getServicesLabel(selectedServices);
    const selectedServicesTotalPrice = selectedServices.reduce((sum, service) => sum + Number(service.price || 0), 0);
    const parsedDiscountRaw = parseDiscountNumber(discountValueInput);
    const currentDiscountSignature = `${discountType}::${parsedDiscountRaw}::${resolvedDiscountReason.trim()}`;
    const hasDiscountChanged = editingAppointmentId
      ? currentDiscountSignature !== initialDiscountSignature
      : parsedDiscountRaw > 0;

    if (hasDiscountChanged && (parsedDiscountRaw > 0 || (editingAppointmentId && !initialDiscountSignature.includes('::0::')))) {
      if (!canManageAppointmentDiscount) {
        const errorMsg = 'Apenas gestores podem aplicar ou alterar desconto no agendamento.';
        setError(errorMsg);
        setToast({ message: errorMsg, type: 'error' });
        return;
      }
      if (parsedDiscountRaw > 0) {
        const discountCheck = validateAppointmentDiscount({
          role: accessRole,
          type: discountType,
          rawValue: parsedDiscountRaw,
          reason: resolvedDiscountReason,
          grossTotal: selectedServicesTotalPrice,
        });
        if (!discountCheck.valid) {
          setError(discountCheck.message);
          setToast({ message: discountCheck.message, type: 'error' });
          return;
        }
      }
    }

    let clientId: string | null = null;
    let canonicalClientName = formData.client;
    if (isNewClientMode) {
      const localMatch = findClientByCanonicalPhone<DBClient>(clientsList, formData.clientPhone);
      if (localMatch) {
        clientId = localMatch.id;
        canonicalClientName = localMatch.name || formData.client;
      } else {
        try {
          const resolvedClient = await clientRepository.create(
            {
              name: formData.client,
              email: '',
              phone: formData.clientPhone || '',
              birthday: '',
            },
            tenantId,
          );
          clientId = resolvedClient.id;
          setClientsList(prev =>
            prev.some(c => c.id === resolvedClient.id)
              ? prev
              : [...prev, { id: resolvedClient.id, name: resolvedClient.name, phone: resolvedClient.phone }],
          );
        } catch {
          setError('Erro ao cadastrar cliente.');
          scheduleCreateLockRef.current = false;
          scheduleIdempotencyKeyRef.current = null;
          return;
        }
      }
    } else {
      const existing =
        (selectedClientId ? clientsList.find((c) => c.id === selectedClientId) : undefined) ||
        clientsList.find((c) => c.name.toLowerCase() === formData.client.toLowerCase());
      if (existing) {
        clientId = existing.id;
        canonicalClientName = existing.name;
      }
    }

    const startTimeLine = buildLocalDateTimeFromDecimal(formData.date, formData.start);
    const durationMinutesForSave = decimalHoursToMinutes(Number(formData.duration));
    const endTimeLine = new Date(startTimeLine.getTime() + durationMinutesForSave * 60 * 1000);
    const selectedDateKeyForSave = toDateKey(formData.date);
    const activeBlocks = scheduleBlockHistory.filter((block) => block.status === 'active');
    const hasBlockConflict = activeBlocks.some((block) =>
      doesBlockMatchDateAndStaff(block, selectedDateKeyForSave, formData.staffId) &&
      blockOverlapsTimeRange(block, formData.start, formData.start + Number(formData.duration)),
    );

    if (hasBlockConflict) {
      setError('Existe um bloqueio de agenda nesse período. Escolha outro horário.');
      scheduleCreateLockRef.current = false;
      scheduleIdempotencyKeyRef.current = null;
      return;
    }

    const targetStaffForSave = staffList.find((s) => s.id === formData.staffId);
    if (targetStaffForSave) {
      const shiftValidation = validateAppointmentAgainstWorkingHours({
        staffName: targetStaffForSave.name,
        workingHours: targetStaffForSave.working_hours,
        dateKey: selectedDateKeyForSave,
        startHour: formData.start,
        durationHours: Number(formData.duration),
      });
      if (!shiftValidation.allowed) {
        setError(shiftValidation.reason || 'Horário fora do expediente do profissional.');
        scheduleCreateLockRef.current = false;
        scheduleIdempotencyKeyRef.current = null;
        return;
      }
    }

    if (!effectiveForceOverbook) {
      const selectedDateKeyForCheck = toDateKey(formData.date);
      const overlapCheck = detectAppointmentOverlap(
        {
          id: editingAppointmentId || undefined,
          staffId: formData.staffId,
          dateKey: selectedDateKeyForCheck,
          startDecimal: formData.start,
          durationDecimal: Number(formData.duration),
        },
        appointmentsForModalDate.map((apt) => ({
          id: apt.id,
          staffId: apt.staffId,
          dateKey: toDateKey(apt.date),
          startDecimal: apt.start,
          durationDecimal: apt.duration,
          status: apt.status,
          client: apt.client,
          service: apt.service,
        })),
      );

      if (overlapCheck.hasOverlap) {
        const overlappingIds = new Set(overlapCheck.conflictingAppointments.map((c) => c.id));
        const overlappingApts = appointmentsForModalDate.filter((a) => overlappingIds.has(a.id));
        const onlyPendingFixed =
          overlappingApts.length > 0 &&
          overlappingApts.every((a) => a.isRecurring && a.status === 'pending');

        if (onlyPendingFixed && !editingAppointmentId) {
          setPendingFixedOverrideCandidates(
            overlappingApts.map((a) => ({ id: a.id, client: a.client || 'Cliente' }))
          );
          scheduleCreateLockRef.current = false;
          scheduleIdempotencyKeyRef.current = null;
          return;
        } else {
          setOverbookConflicts(
            overlapCheck.conflictingAppointments.map((c) => ({
              id: c.id,
              staffId: c.staffId,
              client: c.client || 'Cliente',
              service: c.service || 'Serviço',
              start: c.startDecimal,
              duration: c.durationDecimal,
            })) as any,
          );
          setShowOverbookModal(true);
          scheduleCreateLockRef.current = false;
          scheduleIdempotencyKeyRef.current = null;
          return;
        }
      }
    }

    let createdSuccessNavState: {
      operationType: 'appointment';
      appointment: {
        id: string;
        client: string;
        clientPhone: string;
        service: string;
        professional: string;
        dateTime: string;
        status: string;
      };
    } | null = null;

    setIsSavingAppointment(true);
    try {
      if (editingAppointmentId) {
        if (isComandaLocked) {
          const originalApt = appointments.find((a) => a.id === editingAppointmentId);
          const isStaffChanged = originalApt && formData.staffId !== originalApt.staffId;
          const isServiceChanged =
            originalApt &&
            ((originalApt.serviceId && selectedServices[0]?.id !== originalApt.serviceId) ||
              (!originalApt.serviceId && selectedServicesLabel !== originalApt.service));

          if (isStaffChanged || isServiceChanged) {
            const errorMsg = 'Não é possível alterar profissional/serviço: a comanda correspondente já foi fechada/paga.';
            setError(errorMsg);
            setToast({ message: errorMsg, type: 'error' });
            return;
          }
        }

        const updatedStartIso = startTimeLine.toISOString();
        const updatedAppointmentDate = updatedStartIso;

        // UPDATE EXISTING VIA ATOMIC RPC
        try {
          const syncDiscountSummary = calculateAppointmentDiscount(selectedServicesTotalPrice, discountType, parsedDiscountRaw);
          const syncResult = await appointmentComandaSyncService.syncAppointmentWithComanda({
            tenantId,
            appointmentId: editingAppointmentId,
            newStaffId: formData.staffId,
            newStartTime: updatedStartIso,
            newEndTime: endTimeLine.toISOString(),
            services: selectedServices.map((s) => ({
              serviceId: s.id,
              name: s.name,
              price: Number(s.price) || 0,
              duration: Number(s.duration) || 30,
            })),
            notes: formData.notes.trim(),
            syncComanda: true,
            discount: canManageAppointmentDiscount && hasDiscountChanged
              ? {
                  updateDiscount: true,
                  type: parsedDiscountRaw > 0 ? discountType : null,
                  value: parsedDiscountRaw > 0 ? parsedDiscountRaw : 0,
                  reason: resolvedDiscountReason.trim() || null,
                  actorRole: accessRole,
                }
              : undefined,
          });

          const savedDiscountAmount = syncResult.discountAmount !== undefined
            ? syncResult.discountAmount
            : syncDiscountSummary.discountAmount;
          const savedNetTotal = syncResult.newTotal !== null && syncResult.newTotal !== undefined
            ? syncResult.newTotal
            : Math.max(0, selectedServicesTotalPrice - savedDiscountAmount);

          setAppointments(prev => prev.map((apt) =>
            apt.id === editingAppointmentId
              ? {
                ...apt,
                staffId: formData.staffId,
                staffName: selectedStaff?.name || '',
                start: formData.start,
                duration: Number(formData.duration),
                duration_minutes: durationMinutesForSave,
                client: formData.client,
                clientPhone: formData.clientPhone || '',
                service: selectedServicesLabel,
                price: selectedServicesTotalPrice,
                startTime: updatedStartIso,
                notes: formData.notes.trim(),
                date: updatedAppointmentDate,
                ...(canManageAppointmentDiscount && hasDiscountChanged
                  ? {
                      discountType: parsedDiscountRaw > 0 ? discountType : null,
                      discountValue: parsedDiscountRaw > 0 ? parsedDiscountRaw : null,
                      discountAmount: savedDiscountAmount,
                      discountReason: resolvedDiscountReason.trim() || null,
                      discountAppliedBy: user?.id || null,
                      discountAppliedAt: new Date().toISOString(),
                    }
                  : {}),
              }
              : apt
          ));

          if (syncResult.comandaUpdated && syncResult.comandaId) {
            setComandasByAppointment((prev) => ({
              ...prev,
              [editingAppointmentId]: {
                id: syncResult.comandaId!,
                status: prev[editingAppointmentId]?.status || 'open',
                total: savedNetTotal,
              },
            }));
          }

          const originalApt = appointments.find((a) => a.id === editingAppointmentId);
          const isStaffChanged = originalApt && formData.staffId !== originalApt.staffId;
          if (isStaffChanged && selectedStaff?.name) {
            setToast({
              message: `Agendamento e comanda atualizados para ${selectedStaff.name}`,
              type: 'success',
            });
          } else if (syncResult.comandaUpdated) {
            setToast({
              message: 'Agendamento e comanda sincronizados com sucesso!',
              type: 'success',
            });
          } else {
            setToast({
              message: 'Agendamento atualizado com sucesso!',
              type: 'success',
            });
          }
        } catch (updateErr) {
          const message = updateErr instanceof AppointmentComandaSyncError
            ? updateErr.message
            : updateErr instanceof Error
              ? updateErr.message
              : 'Erro ao atualizar agendamento.';
          console.error('Erro ao atualizar agendamento com comanda:', updateErr);
          setError(message);
          setToast({ message, type: 'error' });
          await fetchAppointments();
          return;
        }
    } else {
      let finalPrice = selectedServicesTotalPrice;

      if (selectedService && selectedServices.length === 1) {
        finalPrice = await appointmentApplicationService.resolveFinalPrice({
          tenantId,
          serviceId: selectedService.id,
          basePrice: selectedService.price || 0,
          promotions: activePromotions.map(p => ({
            target_type: p.target_type,
            target_id: p.target_id,
            discount_type: p.discount_type,
            discount_value: p.discount_value,
          })),
        });
      }

      const effectiveClientName = isBeneficiaryMode && beneficiaryName.trim()
        ? beneficiaryName.trim()
        : canonicalClientName;

      const effectiveNotes = isBeneficiaryMode && beneficiaryName.trim()
        ? [formData.notes.trim(), `Agendado por ${canonicalClientName} para ${beneficiaryName.trim()}`].filter(Boolean).join(' | ')
        : formData.notes.trim() || undefined;

      const result = await appointmentApplicationService.createAppointment({
        tenantId,
        appSlug: scheduleAppSlug,
        schema: 'barber',
        userId: user?.id || '',
        clientId: clientId || undefined,
        clientName: effectiveClientName,
        clientPhone: formData.clientPhone || undefined,
        staffId: formData.staffId || '',
        serviceIds: selectedServices.map(s => s.id),
        serviceNames: selectedServices.map(s => s.name),
        totalPrice: finalPrice,
        duration: Number(formData.duration),
        startTime: startTimeLine.toISOString(),
        endTime: endTimeLine.toISOString(),
        notes: effectiveNotes,
        idempotencyKey: scheduleIdempotencyKeyRef.current,
        isOverbooked: effectiveForceOverbook || undefined,
        discount: canManageAppointmentDiscount && parsedDiscountRaw > 0
          ? {
              type: discountType,
              value: parsedDiscountRaw,
              reason: resolvedDiscountReason.trim(),
              actorRole: accessRole,
              actorUserId: user?.id || null,
            }
          : undefined,
      });

      const newAptId = result.appointmentId;
      const newComandaId = result.comandaId;
      const createdTotalPrice = Number(result.totalPrice ?? finalPrice);

      // Cadeira Cativa / Agendamento Recorrente: projetar sessões futuras
      if (formData.isRecurring && !editingAppointmentId && tenantId) {
        try {
          const startDateParsed = parseLocalDate(formData.date);
          const projected = calculateProjectedDates({
            startDate: startDateParsed,
            frequency: formData.recurrenceFrequency || 'weekly',
            occurrences: formData.recurrenceOccurrences || 4,
            customIntervalDays: formData.recurrenceCustomDays || 7,
            endDate: formData.recurrenceEndDate ? parseLocalDate(formData.recurrenceEndDate) : undefined,
          });

          if (projected.length > 1) {
            const futureDates = projected.slice(1);
            const futureRows = futureDates.map((p) => {
              const rowStart = buildLocalDateTimeFromDecimal(p.date, formData.start);
              const rowEnd = new Date(rowStart.getTime() + durationMinutesForSave * 60 * 1000);
              return {
                tenant_id: tenantId,
                client_id: clientId || null,
                client_name: formData.client,
                client_phone: formData.clientPhone || null,
                staff_id: formData.staffId || null,
                service_id: selectedServices[0]?.id || null,
                service_ids: selectedServices.map((s) => s.id),
                service_names: selectedServices.map((s) => s.name),
                start_time: rowStart.toISOString(),
                end_time: rowEnd.toISOString(),
                total_price: finalPrice,
                duration: Number(formData.duration),
                status: 'pending' as const,
                notes: formData.notes ? `${formData.notes} (Cadeira Cativa a confirmar)` : 'Cadeira Cativa (A Confirmar)',
                is_recurring: true,
              };
            });

            await recurringScheduleService.insertProjectedAppointments(futureRows, scheduleAppSlug);
          }
        } catch (cativaErr) {
          console.error('Erro ao projetar sessões futuras de Cadeira Cativa:', cativaErr);
        }
      }

      setAppointments(prev => [...prev, {
        id: newAptId,
        clientId: clientId,
        staffId: formData.staffId,
        start: formData.start,
        duration: Number(formData.duration),
        client: formData.client,
        service: selectedServicesLabel,
        status: 'confirmed',
        color: 'bg-sched-confirmed',
        staffName: selectedStaff?.name || '',
        clientPhone: formData.clientPhone || '',
        price: createdTotalPrice,
        startTime: startTimeLine.toISOString(),
        notes: formData.notes.trim(),
        date: startTimeLine.toISOString(),
        source: null,
        channel: null,
        isRecurring: formData.isRecurring || false,
      }]);

      if (newComandaId) {
        setComandasByAppointment(prev => ({
          ...prev,
          [newAptId]: {
            id: newComandaId,
            status: 'open',
            total: createdTotalPrice,
          },
        }));
      }

      if (reschedulingPendingFixedId) {
        await recurringScheduleService.releaseCativaAppointment(
          tenantId,
          reschedulingPendingFixedId,
          'Remarcado para outro horário',
          appSlug as any
        );
        setReschedulingPendingFixedId(null);
      }

      if (pendingFixedIdsToReleaseOnSave.length > 0) {
        await Promise.all(
          pendingFixedIdsToReleaseOnSave.map((pendingId) =>
            recurringScheduleService.releaseCativaAppointment(
              tenantId,
              pendingId,
              'Liberado por venda definitiva no mesmo horário',
              appSlug as any
            )
          )
        );
        setPendingFixedIdsToReleaseOnSave([]);
      }

      setToast({ message: 'Agendamento criado com sucesso!', type: 'success' });
      createdSuccessNavState = {
        operationType: 'appointment',
        appointment: {
          id: newAptId,
          client: formData.client,
          clientPhone: formData.clientPhone || clientsList.find(c => c.name.toLowerCase() === formData.client.toLowerCase())?.phone || '',
          service: selectedServicesLabel,
          professional: selectedStaff?.name || '',
          dateTime: startTimeLine.toISOString(),
          status: 'confirmed',
        },
      };
    }
    } catch (saveErr) {
      const message = saveErr instanceof Error ? saveErr.message : 'Erro ao salvar agendamento.';
      console.error('Erro ao salvar agendamento:', saveErr);
      setError(message);
      setToast({ message, type: 'error' });
      return;
    } finally {
      scheduleCreateLockRef.current = false;
      scheduleIdempotencyKeyRef.current = null;
      setIsSavingAppointment(false);
    }

    setIsModalOpen(false);
    setIsNewClientMode(false);
    setIsBeneficiaryMode(false);
    setBeneficiaryName('');
    setEditingAppointmentId(null);
    setEditingComandaStatus(null);
    resetAppointmentDiscountState();
    setServiceSearchTerm('');
    setForceOverbook(false);
    setOverbookConflicts([]);
    setFormData({
      client: '',
      clientPhone: '',
      service: '',
      serviceIds: [],
      staffId: staffList[0]?.id ?? '',
      date: formData.date,
      start: SCHEDULE_START_HOUR,
      duration: 0,
      notes: '',
      isRecurring: false,
      recurrenceFrequency: 'weekly',
      recurrenceOccurrences: 4,
      recurrenceCustomDays: 7,
      recurrenceEndDate: '',
    });

    if (createdSuccessNavState) {
      navigate('/operation-success', {
        state: createdSuccessNavState,
        replace: true,
      });
      return;
    }

    fetchAppointments();
  };

  const formatDateDisplay = (date: Date) => {
    return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
  };

  const visibleStaffList = React.useMemo(() => {
    if (listFilters.professional === 'all') return staffList;
    return staffList.filter((s) => s.id === listFilters.professional);
  }, [staffList, listFilters.professional]);

  const visibleAppointments = React.useMemo(() => {
    const matchesProfessional = (appointment: CalendarAppointment) =>
      listFilters.professional === 'all' || appointment.staffId === listFilters.professional;

    if (viewMode === 'week') {
      const weekKeys = new Set(weekDays.map((day) => toDateKey(day)));
      return appointments.filter(
        (appointment) =>
          weekKeys.has(toDateKey(appointment.date || appointment.startTime)) &&
          matchesProfessional(appointment),
      );
    }

    return appointments.filter(
      (appointment) =>
        toDateKey(appointment.date || appointment.startTime) === selectedDateKey &&
        matchesProfessional(appointment),
    );
  }, [appointments, selectedDateKey, viewMode, weekDays, listFilters.professional]);

  const reconciliationAppointments = React.useMemo(() => {
    return appointments.filter((appointment) => {
      const matchesDate = toDateKey(appointment.date || appointment.startTime) === selectedDateKey;
      const matchesProfessional =
        listFilters.professional === 'all' || appointment.staffId === listFilters.professional;
      return matchesDate && matchesProfessional;
    });
  }, [appointments, selectedDateKey, listFilters.professional]);

  const visibleOpenComandasCount = React.useMemo(
    () => visibleAppointments.filter((appointment) => comandasByAppointment[appointment.id]?.status === 'open').length,
    [visibleAppointments, comandasByAppointment],
  );
  const visibleExpectedRevenue = React.useMemo(() => visibleAppointments
    .filter((appointment) => !['cancelled', 'no_show'].includes(normalizeAppointmentStatus(appointment.status)))
    .reduce((sum, appointment) => sum + Number(appointment.price || 0), 0), [visibleAppointments]);
  const visiblePendingCount = React.useMemo(() => visibleAppointments
    .filter((appointment) => ['pending', 'scheduled'].includes(normalizeAppointmentStatus(appointment.status)))
    .length, [visibleAppointments]);
  const visibleConfirmedCount = React.useMemo(() => visibleAppointments
    .filter((appointment) => normalizeAppointmentStatus(appointment.status) === 'confirmed')
    .length, [visibleAppointments]);
  const visibleCancelledCount = React.useMemo(() => visibleAppointments
    .filter((appointment) => ['cancelled', 'canceled'].includes(normalizeAppointmentStatus(appointment.status)))
    .length, [visibleAppointments]);
  const barberOccupancies = React.useMemo(() => {
    const activeStaff = staffList.filter((s) => shouldAppearOnSchedule(s));
    if (activeStaff.length === 0) return [];
    return activeStaff.map((staff) => {
      const bookedCount = visibleAppointments.filter((a) => a.staffId === staff.id && !['cancelled', 'canceled'].includes(normalizeAppointmentStatus(a.status))).length;
      const dayBlocks = viewMode === 'day' ? getBlocksForDate(scheduleBlocks, selectedDateKey, staff.id) : [];
      const stats = calculateBarberOccupancyStats({
        bookedCount,
        blocks: dayBlocks,
        workingHours: viewMode === 'day' ? staff.working_hours : null,
        dateKey: viewMode === 'day' ? selectedDateKey : undefined,
      });
      const nameParts = (staff.name || '').trim().split(/\s+/);
      const shortName = nameParts.length > 1 ? `${nameParts[0]} ${nameParts[1][0]}.` : nameParts[0] || 'Barbeiro';
      const initials = nameParts.length > 1 ? `${nameParts[0][0]}${nameParts[1][0]}`.toUpperCase() : (nameParts[0]?.[0] || 'B').toUpperCase();
      return {
        id: staff.id,
        name: shortName,
        fullName: staff.name,
        count: stats.count,
        availableSlots: stats.availableSlots,
        occupancy: stats.occupancy,
        initials,
      };
    });
  }, [staffList, visibleAppointments, scheduleBlocks, selectedDateKey, viewMode]);
  const visibleRangeLabel = React.useMemo(() => viewMode === 'week'
    ? `${weekDays[0].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} a ${weekDays[6].toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })}`
    : formatDateDisplay(selectedDate), [viewMode, weekDays, selectedDate]);
  const visibleBlockCount = React.useMemo(() => viewMode === 'week'
    ? scheduleBlocks.filter((block) => weekDays.some((day) => blockAppliesToDate(block, toDateKey(day)))).length
    : scheduleBlocks.filter((block) => blockAppliesToDate(block, selectedDateKey)).length, [viewMode, scheduleBlocks, weekDays, selectedDateKey]);
  // Escala compacta de 30 minutos para a Grade do Dia (alinhada ao visual de referência: 08:00–19:30+ sem rolagem excessiva)
  const dayTimelineRange = React.useMemo(() => {
    const activeApts = appointments.filter((apt) => normalizeAppointmentStatus(apt.status) !== 'cancelled');
    let minStart = 8;
    let maxEnd = 19.5;
    for (const apt of activeApts) {
      if (apt.start < minStart) {
        minStart = Math.max(SCHEDULE_START_HOUR, Math.floor(apt.start));
      }
      const aptEnd = apt.start + Math.max(apt.duration || 0.5, 0.5);
      if (aptEnd > maxEnd) {
        maxEnd = Math.min(SCHEDULE_END_HOUR, Math.ceil(aptEnd * 2) / 2);
      }
    }
    const slots = buildSelectableTimeSlots(minStart, maxEnd, 30);
    const totalHours = Math.max(1, maxEnd - minStart);
    const gridHeightPx = Math.max(760, Math.round(slots.length * 46));
    return { startHour: minStart, endHour: maxEnd, totalHours, slots, gridHeightPx };
  }, [appointments]);

  const getDayTimelinePercent = useCallback(
    (value: number) => {
      const clamped = Math.max(dayTimelineRange.startHour, Math.min(dayTimelineRange.endHour, value));
      return ((clamped - dayTimelineRange.startHour) / dayTimelineRange.totalHours) * 100;
    },
    [dayTimelineRange.endHour, dayTimelineRange.startHour, dayTimelineRange.totalHours],
  );

  // Largura mínima da Grade: sem forçar rolagem horizontal no desktop compacto (<= 4 barbeiros cabem sem scroll)
  const scheduleGridTimeGutterWidth = 56;
  const dayGridMinWidth = visibleStaffList.length > 4 ? scheduleGridTimeGutterWidth + visibleStaffList.length * 200 : undefined;
  const weekGridMinWidth = scheduleGridTimeGutterWidth + weekDays.length * 96;
  const formatScheduleCurrency = (value: number) =>
    `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const escapeCSV = (value: string | number | null | undefined) => {
    const normalized = value == null ? '' : String(value);
    return `"${normalized.replace(/"/g, '""')}"`;
  };

  const toCSVLine = (fields: Array<string | number | null | undefined>) => fields.map(escapeCSV).join(';');

  const getParticipantStaffId = (participant: any) => participant?.staff_id || participant?.professional_id || '';

  const formatExportMoneyValue = (value: number) => Number(value || 0).toFixed(2).replace('.', ',');

  const formatParticipantPayout = (participant: any, name: string) => {
    if (participant?.payout_type === 'fixed') {
      return `${name} R$ ${formatExportMoneyValue(Number(participant.payout_value || 0))}`;
    }
    const numeric = Number(participant?.payout_value || 0);
    const percent = (!Number.isFinite(numeric) ? 0 : numeric > 1 ? numeric / 100 : numeric) * 100;
    return `${name} ${percent.toFixed(2).replace('.', ',').replace(/,00$/, '')}%`;
  };

  const exportToCSV = async () => {
    if (appointments.length === 0) {
      setToast({ message: `Não há ${isEsteticaApp ? 'atendimentos' : 'agendamentos'} para exportar no período selecionado.`, type: 'error' });
      return;
    }
    if (!tenantId) {
      setToast({ message: 'Tenant inválido para exportar agenda.', type: 'error' });
      return;
    }

    const appointmentIds = appointments.map((apt) => apt.id);
    const comandasByAppointment = await comandaRepository
      .getComandaStatusesByAppointmentIds(appointmentIds, tenantId)
      .catch((comandasError) => {
        console.warn('Erro ao carregar comandas para exportação da agenda:', comandasError);
        return {} as Record<string, AppointmentComandaSummary>;
      });

    const comandaIds = Object.values(comandasByAppointment).map((comanda) => comanda.id);
    const itemRows = comandaIds.length > 0
      ? await comandaItemRepository
          .listByComandaIds(comandaIds, tenantId)
          .catch((itemsError) => {
            console.warn('Erro ao carregar itens para exportação da agenda:', itemsError);
            return [] as any[];
          })
      : ([] as any[]);

    const itemIds = itemRows.map((item) => item.id);
    const participantRows = itemIds.length > 0
      ? await serviceExecutionParticipantRepository
          .listByComandaItemIds(itemIds, tenantId)
          .catch((participantsError) => {
            console.warn('Erro ao carregar participantes para exportação da agenda:', participantsError);
            return [] as any[];
          })
      : ([] as any[]);

    const participantStaffIds = participantRows.map(getParticipantStaffId).filter(Boolean);
    const itemStaffIds = itemRows.map((item) => item.staff_id).filter(Boolean);
    const staffIds = Array.from(new Set([...participantStaffIds, ...itemStaffIds]));
    const staffRows = staffIds.length > 0
      ? await staffRepository.list(tenantId).catch(() => [])
      : [];
    const staffById = staffRows.reduce((acc, staff) => {
      if (staffIds.includes(staff.id)) {
        acc[staff.id] = staff.name;
      }
      return acc;
    }, {} as Record<string, string>);

    const itemsByComanda = itemRows.reduce((acc, item) => {
      if (!acc[item.comanda_id]) acc[item.comanda_id] = [];
      acc[item.comanda_id].push(item);
      return acc;
    }, {} as Record<string, any[]>);
    const participantsByItem = participantRows.reduce((acc, participant) => {
      if (!acc[participant.comanda_item_id]) acc[participant.comanda_item_id] = [];
      acc[participant.comanda_item_id].push(participant);
      return acc;
    }, {} as Record<string, any[]>);

    const headers = [
      'Data',
      'Início',
      'Fim',
      'Cliente',
      'Telefone',
      serviceLabel,
      'Profissional',
      'Duração',
      'Valor',
      'Status',
      `Valor do ${serviceLabelLower}`,
      'Valor compartilhado',
      'Valor pago',
      'Status de pagamento',
      `${serviceLabel} compartilhado`,
      'Profissionais participantes',
      'Divisão lançada',
      'Base por participante',
      'Profissional principal',
    ];

    const rows = appointments.map(apt => {
      const parsedDate = new Date(apt.date);
      const dateStr = Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toLocaleDateString('pt-BR');
      const comanda = comandasByAppointment[apt.id];
      const comandaItems = comanda ? (itemsByComanda[comanda.id] || []) : [];
      const serviceItems = comandaItems.filter((item) => Boolean(item.service_id));
      const isShared = serviceItems.some((item) => isSharedServiceItem(item, participantsByItem[item.id] || []));
      const serviceValue = serviceItems.length > 0
        ? serviceItems.reduce((sum, item) => sum + Number(item.unit_price || 0), 0)
        : Number(apt.price || 0);
      const visibleParticipantDetails = isShared
        ? serviceItems.flatMap((item) => (participantsByItem[item.id] || [])
          .map((participant) => {
            const staffId = getParticipantStaffId(participant);
            const name = staffById[staffId] || staffId || 'Profissional';
            const itemValue = Number(item.unit_price || 0);
            const participantBase = calculateParticipantBaseValue(itemValue, participant);
            return { participant, name, participantBase };
          }))
        : [];
      const participantNames = visibleParticipantDetails.map((detail) => detail.name).filter(Boolean);
      const splitDescription = visibleParticipantDetails
        .map((detail) => formatParticipantPayout(detail.participant, detail.name))
        .join(' / ');
      const baseByParticipant = visibleParticipantDetails
        .map((detail) => `${detail.name} R$ ${formatExportMoneyValue(detail.participantBase)}`)
        .join(' / ');
      const sharedValue = visibleParticipantDetails.reduce((sum, detail) => sum + detail.participantBase, 0);
      const serviceParticipants = serviceItems.flatMap((item) => participantsByItem[item.id] || []);
      const primaryParticipant = serviceParticipants.find((participant) => participant.role === 'primary');
      const primaryStaffId = getParticipantStaffId(primaryParticipant);
      const primaryName = primaryParticipant
        ? staffById[primaryStaffId] || primaryStaffId
        : apt.staffName;
      const paidValue = comanda?.status === 'paid' ? Number(comanda.total || 0) : 0;
      const paymentStatus = comanda?.status === 'paid'
        ? 'Pago'
        : comanda?.status === 'cancelled'
          ? 'Cancelado'
          : 'Pendente';

      return [
        dateStr,
        getDecimalTimeLabel(apt.start),
        getDecimalTimeLabel(apt.start + apt.duration),
        apt.client,
        apt.clientPhone || '',
        apt.service,
        apt.staffName,
        apt.duration * 60,
        formatExportMoneyValue(Number(apt.price || 0)),
        apt.status,
        formatExportMoneyValue(serviceValue),
        isShared ? formatExportMoneyValue(sharedValue) : '-',
        formatExportMoneyValue(paidValue),
        paymentStatus,
        isShared ? 'Sim' : 'Não',
        isShared ? Array.from(new Set(participantNames)).join(' / ') : '',
        isShared ? splitDescription || '-' : '-',
        isShared ? baseByParticipant || '-' : '-',
        primaryName,
      ];
    });

    const csvContent = '\uFEFF' + [toCSVLine(headers), ...rows.map(toCSVLine)].join('\n'); // \uFEFF for BOM (UTF-8 Excel interpretation)
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `agenda_exportada_${toLocalDateKey(selectedDate)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setToast({ message: 'Agenda exportada com sucesso!', type: 'success' });
  };

  const enrichedAppointments = React.useMemo<EnrichedAppointment[]>(() => {
    return appointments.map((apt) => {
      const statusMeta = getAppointmentStatusMeta(apt.status, isEsteticaApp);
      const originLabel = getOriginLabel(apt.source, apt.channel, isEsteticaApp);
      const shortNotes = getShortNotes(apt.notes || '');
      const isOverdue = isAppointmentOverdue(apt);
      const linkedComanda = comandasByAppointment[apt.id] || null;
      const comandaStatus = linkedComanda?.status || null;
      const isAwaitingCheckout = statusMeta.normalized === 'completed' && comandaStatus === 'open';
      const isCompletedAndSettled =
        statusMeta.normalized === 'completed' &&
        (comandaStatus === 'paid' || !comandaStatus);

      let effectiveStatusLabel = statusMeta.label;
      let effectiveStatusIcon = statusMeta.icon;
      let effectiveStatusBadgeClassName = statusMeta.badge;

      if (isAwaitingCheckout) {
        effectiveStatusLabel = 'Aguardando Caixa';
        effectiveStatusIcon = 'point_of_sale';
        effectiveStatusBadgeClassName = 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40';
      } else if (statusMeta.normalized === 'completed' && !isCompletedAndSettled) {
        effectiveStatusBadgeClassName = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
      }

      return {
        ...apt,
        normalizedStatus: statusMeta.normalized,
        statusLabel: effectiveStatusLabel,
        statusIcon: effectiveStatusIcon,
        statusBadgeClassName: effectiveStatusBadgeClassName,
        originLabel,
        isOverdue,
        shortNotes,
        searchIndex: `${apt.client} ${apt.clientPhone} ${apt.service} ${apt.staffName} ${shortNotes}`.toLowerCase(),
        hasOpenComanda: comandaStatus === 'open',
        comandaId: linkedComanda?.id || null,
        comandaStatus,
        comandaTotal: linkedComanda?.total ?? null,
        isAwaitingCheckout,
      };
    });
  }, [appointments, comandasByAppointment, isEsteticaApp]);

  const appointmentsForSummary = React.useMemo(() => {
    const selectedFilterDate = listFilters.period === 'custom' ? parseDateInputValue(listFilters.date) : null;
    return enrichedAppointments.filter((apt) => {
      const matchesDate = !selectedFilterDate || new Date(apt.startTime).toDateString() === selectedFilterDate.toDateString();
      const matchesProfessional = listFilters.professional === 'all' || apt.staffId === listFilters.professional;
      const matchesStatus = listFilters.status === 'all' || apt.normalizedStatus === listFilters.status;
      const matchesService = listFilters.service === 'all' || apt.service === listFilters.service;
      const matchesOrigin = listFilters.origin === 'all' || apt.originLabel === listFilters.origin;
      const matchesQuickChip =
        listFilters.quickChip === 'all' ||
        (listFilters.quickChip === 'today' && new Date(apt.startTime).toDateString() === new Date().toDateString()) ||
        (listFilters.quickChip === 'pending' && apt.normalizedStatus === 'pending') ||
        (listFilters.quickChip === 'confirmed' && apt.normalizedStatus === 'confirmed') ||
        (listFilters.quickChip === 'in_progress' && apt.normalizedStatus === 'in_progress') ||
        (listFilters.quickChip === 'overdue' && apt.isOverdue) ||
        (listFilters.quickChip === 'without_comanda' && (!apt.comandaId || apt.comandaStatus === 'cancelled'));
      return matchesDate && matchesProfessional && matchesStatus && matchesService && matchesOrigin && matchesQuickChip;
    });
  }, [enrichedAppointments, listFilters]);

  const filteredListAppointments = React.useMemo(() => {
    const searchTerm = listFilters.search.trim().toLowerCase();
    return appointmentsForSummary
      .filter((apt) => !searchTerm || apt.searchIndex.includes(searchTerm))
      .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
  }, [appointmentsForSummary, listFilters.search]);

  const summaryCards = React.useMemo(() => [
    { key: 'total', label: 'Total', value: appointmentsForSummary.length, tone: 'text-slate-700 dark:text-slate-100' },
    { key: 'confirmed', label: 'Confirmados', value: appointmentsForSummary.filter((apt) => apt.normalizedStatus === 'confirmed').length, tone: 'text-sched-confirmed-strong' },
    { key: 'pending', label: 'Pendentes', value: appointmentsForSummary.filter((apt) => apt.normalizedStatus === 'pending').length, tone: 'text-amber-600 dark:text-amber-300' },
    { key: 'in_progress', label: 'Em atendimento', value: appointmentsForSummary.filter((apt) => apt.normalizedStatus === 'in_progress').length, tone: 'text-sched-in-progress-strong' },
    { key: 'completed', label: 'Finalizados', value: appointmentsForSummary.filter((apt) => apt.normalizedStatus === 'completed').length, tone: 'text-emerald-600 dark:text-emerald-300' },
    { key: 'cancelled', label: 'Cancelados', value: appointmentsForSummary.filter((apt) => apt.normalizedStatus === 'cancelled').length, tone: 'text-rose-600 dark:text-rose-300' },
    { key: 'overdue', label: 'Atrasados', value: appointmentsForSummary.filter((apt) => apt.isOverdue).length, tone: 'text-red-600 dark:text-red-300' },
  ], [appointmentsForSummary]);

  const originOptions = React.useMemo(() => Array.from(new Set(enrichedAppointments.map((apt) => apt.originLabel))).sort(), [enrichedAppointments]);

  const selectedAppointmentDetails = React.useMemo(() => {
    if (!selectedAppointment) return null;
    return enrichedAppointments.find((apt) => apt.id === selectedAppointment.id) || null;
  }, [enrichedAppointments, selectedAppointment]);

  const handleOpenAppointmentDetails = (apt: CalendarAppointment) => {
    setSelectedAppointment(apt);
    setIsDetailDrawerOpen(true);
  };

  const closeDetailDrawer = useCallback(() => {
    setIsDetailDrawerOpen(false);
    setSelectedAppointment(null);
  }, []);

  const executeAppointmentStatusChange = async (appointment: CalendarAppointment, nextStatus: string, confirmationLabel: string) => {
    if (!tenantId) return;

    // Snapshot para rollback otimista
    const previousAppointments = appointments;
    const previousSelected = selectedAppointment;

    // Transição otimista imediata na UI
    setAppointments((prev) => prev.map((apt) => apt.id === appointment.id ? { ...apt, status: nextStatus, color: statusColors[nextStatus] || apt.color } : apt));
    setSelectedAppointment((prev) => prev && prev.id === appointment.id ? { ...prev, status: nextStatus, color: statusColors[nextStatus] || prev.color } : prev);

    try {
      // P4/P5/M4: "Finalizar" (completed) agora registra attended_at = now() via
      // confirm_appointment_attendance (gate: barbeiro-próprio, recepção, gestão).
      // O antigo caminho changeStatus('completed') não preenchia attended_at.
      if (nextStatus === 'completed') {
        const result = await confirmAppointmentAttendance({
          tenantId,
          appointmentId: appointment.id,
          supabase,
        });
        const finalStatus = result.status || 'completed';
        const attendedAt = result.attendedAt || new Date().toISOString();
        setAppointments((prev) => prev.map((apt) => apt.id === appointment.id ? { ...apt, status: finalStatus, color: statusColors[finalStatus] || apt.color, attendedAt, attendedAtSource: null } : apt));
        setSelectedAppointment((prev) => prev && prev.id === appointment.id ? { ...prev, status: finalStatus, color: statusColors[finalStatus] || prev.color, attendedAt, attendedAtSource: null } : prev);

        const openComandaId = comandasByAppointment[appointment.id]?.status === 'open'
          ? comandasByAppointment[appointment.id].id
          : undefined;
        setToast({
          message: 'Atendimento finalizado! Comanda enviada ao caixa.',
          type: 'success',
          action: {
            label: 'Cobrar no Balcão',
            onClick: () => {
              if (openComandaId) {
                navigate(`/checkout/${openComandaId}`);
              } else {
                handleOpenComanda(appointment);
              }
            },
          },
        });
        return;
      }

      if (nextStatus === 'no_show') {
        await appointmentApplicationService.cancelAppointment({
          tenantId,
          appointmentId: appointment.id,
          cancellationType: 'no_show',
          cancellationReason: 'Cliente não compareceu',
          userId: user?.id || '',
        });

        setComandasByAppointment((prev) => {
          const linked = prev[appointment.id];
          if (!linked || (linked.status !== 'open' && linked.status !== 'blocked')) {
            return prev;
          }
          return {
            ...prev,
            [appointment.id]: { ...linked, status: 'cancelled' },
          };
        });

        const noShowUrl = buildNoShowWhatsAppUrl({
          clientName: appointment.client,
          clientPhone: appointment.clientPhone,
          serviceName: appointment.service,
          timeLabel: getDecimalTimeLabel(appointment.start),
          bookingUrl: buildPublicBookingUrl(tenantSlug || tenant?.slug),
        });
        if (noShowUrl) {
          setToast({
            message: 'Cliente marcado como ausente. Deseja avisar no WhatsApp?',
            type: 'info',
            action: {
              label: 'Avisar no WhatsApp',
              onClick: () => {
                window.open(noShowUrl, '_blank', 'noopener,noreferrer');
              },
            },
          });
        } else {
          setToast({ message: 'Cliente marcado como ausente (sem telefone válido para WhatsApp).', type: 'info' });
        }
        return;
      }

      await appointmentApplicationService.changeStatus({
        tenantId,
        appointmentId: appointment.id,
        newStatus: nextStatus as 'confirmed' | 'in_progress',
      });

      setToast({ message: `${confirmationLabel} com sucesso.`, type: 'success' });
    } catch (err) {
      console.error('Erro ao atualizar status do agendamento:', err);
      // Rollback otimista seguro em caso de falha da RPC
      setAppointments(previousAppointments);
      setSelectedAppointment(previousSelected);
      if (err instanceof AppointmentError && err.code === 'PAYMENT_DECISION_REQUIRED') {
        setAppointmentToCancel({ id: appointment.id, client: appointment.client });
        setCancellationType('no_show');
        setCancelReason('Cliente não compareceu');
        setShowPaymentDecisionModal(true);
        return;
      }
      setToast({ message: err instanceof Error ? err.message : 'Erro ao atualizar status do agendamento.', type: 'error' });
    }
  };

  const handleAppointmentStatusChange = (appointment: CalendarAppointment, nextStatus: string, confirmationLabel: string) => {
    if (!tenantId) return;
    setConfirmIntent({ type: 'statusChange', appointment, nextStatus, confirmationLabel });
  };

  const handleCloseConfirmDialog = () => {
    if (confirmBusy) return;
    setConfirmIntent(null);
  };

  const handleCancelConfirmDialog = () => {
    if (confirmBusy) return;
    setConfirmIntent(null);
  };

  const handleConfirmAction = async () => {
    if (!confirmIntent) return;
    setConfirmBusy(true);

    try {
      if (confirmIntent.type === 'deleteBlock') {
        await executeDeleteBlock(confirmIntent.block);
      }

      if (confirmIntent.type === 'statusChange') {
        await executeAppointmentStatusChange(confirmIntent.appointment, confirmIntent.nextStatus, confirmIntent.confirmationLabel);
      }

      setConfirmIntent(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  const toCalendarAppointmentFromSummary = useCallback((summary: CockpitAppointmentSummary): CalendarAppointment => {
    const startDate = new Date(summary.start_time);
    const startDecimal = Number.isNaN(startDate.getTime())
      ? 9
      : startDate.getHours() + startDate.getMinutes() / 60;
    const durationHours = Math.max(0.25, (summary.duration || 30) / 60);
    return {
      id: summary.id,
      clientId: summary.client_id || undefined,
      client: summary.client_name || 'Cliente',
      clientPhone: summary.client_phone || '',
      service: summary.service_name || '',
      serviceId: summary.service_id || undefined,
      staffId: summary.staff_id || (staffList[0]?.id ?? ''),
      staffName: summary.staff_name || '',
      date: toLocalDateKey(summary.start_time),
      start: startDecimal,
      startTime: summary.start_time,
      duration: durationHours,
      status: summary.status || 'scheduled',
      price: 0,
      notes: '',
      source: 'manual',
      color: '#B88A44',
    };
  }, [staffList]);

  const whatsAppCockpit = useScheduleWhatsAppCockpit(tenantId ?? null, clientsList);

  const handleConfirmPresenceFromCockpit = useCallback(async (summary: CockpitAppointmentSummary) => {
    if (!tenantId) return;
    try {
      await appointmentRepository.updateStatus(summary.id, 'confirmed', tenantId, appSlug);
      setToast({ message: 'Presença confirmada!', type: 'success' });
      void fetchAppointments();
      void whatsAppCockpit.refreshConversations();
    } catch (err) {
      setToast({
        message: err instanceof Error ? err.message : 'Não foi possível confirmar presença.',
        type: 'error',
      });
    }
  }, [tenantId, appSlug, fetchAppointments, whatsAppCockpit]);

  const handleOpenAppointmentFromCockpit = useCallback((summary: CockpitAppointmentSummary) => {
    handleEditAppointment(toCalendarAppointmentFromSummary(summary));
  }, [toCalendarAppointmentFromSummary]);

  const handleScheduleNewFromCockpit = useCallback((payload: {
    client: CockpitSearchableClient | null;
    name: string;
    phone: string;
  }) => {
    setEditingAppointmentId(null);
    setEditingComandaStatus(null);
    resetAppointmentDiscountState();
    setSelectedClientId(payload.client?.id || null);
    setFormData((prev) => ({
      ...prev,
      client: payload.client?.name || payload.name,
      clientPhone: payload.client?.phone || payload.phone,
      service: '',
      serviceIds: [],
      duration: 0,
      notes: '',
    }));
    setChefClubInfo(null);
    setIsModalOpen(true);
  }, []);

  const handleWalkInFromCockpit = useCallback((payload: {
    client: CockpitSearchableClient | null;
    name: string;
    phone: string;
  }) => {
    setCockpitWalkInPrefill({
      clientId: payload.client?.id ?? null,
      name: payload.client?.name || payload.name,
      phone: payload.client?.phone || payload.phone,
    });
    setShowQuickWalkInModal(true);
  }, []);

  const handleOpenClient = (appointment: CalendarAppointment) => {
    if (appointment.clientId) {
      navigate('/clients', { state: { openClientId: appointment.clientId } });
      return;
    }

    navigate('/clients', { state: { clientSearch: appointment.clientPhone || appointment.client } });
  };

  const handleOpenComanda = async (appointment: CalendarAppointment) => {
    const linkedComanda = comandasByAppointment[appointment.id];
    if (linkedComanda?.id && linkedComanda.status !== 'cancelled' && linkedComanda.status !== 'blocked') {
      navigate(`/checkout/${linkedComanda.id}`);
      return;
    }

    await handleNavigateToCheckout(appointment);
  };

  const quickCatalogItems = React.useMemo<QuickPdvCatalogItem[]>(() => {
    const srvItems: QuickPdvCatalogItem[] = servicesList.map((s) => ({
      id: s.id,
      type: 'service',
      name: s.name,
      price: Number(s.price) || 0,
      duration: s.duration,
    }));
    const prdItems: QuickPdvCatalogItem[] = productsList.map((p) => ({
      id: p.id,
      type: 'product',
      name: p.name,
      price: Number(p.price) || 0,
    }));
    return [...srvItems, ...prdItems];
  }, [servicesList, productsList]);

  const handleQuickCheckoutFromSchedule = async (apt: QueueAppointment) => {
    if (!tenantId) return;
    const calApt = appointments.find((a) => a.id === apt.id);
    const scheduleAppSlug = ensureAppSupportsModule(appSlug, 'schedule', ['barber']);

    try {
      const lookup = await findOpenComandaForAppointment(tenantId, apt.id, scheduleAppSlug, {
        clientId: calApt?.clientId || null,
        clientName: calApt?.client || apt.client,
        clientPhone: calApt?.clientPhone || apt.clientPhone || null,
        staffId: calApt?.staffId || apt.staffId || null,
        price: calApt?.price ?? apt.price ?? 0,
        serviceName: calApt?.service || apt.service,
      });

      if (lookup.status === 'open' && lookup.comanda) {
        setQuickCheckoutComanda(lookup.comanda);
        setQuickCheckoutOpen(true);
        return;
      }

      if (lookup.status === 'paid') {
        setToast({ message: `A ${orderLabelLower} deste atendimento já foi liquidada.`, type: 'info' });
        return;
      }

      if (lookup.status === 'blocked') {
        setToast({
          message: `${orderLabel} bloqueada para data futura. Abra o atendimento para desbloquear antes da baixa.`,
          type: 'info',
        });
        return;
      }

      setQuickRegisterPrefillClient({
        id: calApt?.clientId || null,
        name: calApt?.client || apt.client,
        phone: calApt?.clientPhone || apt.clientPhone || null,
      });
      setShowQuickRegisterModal(true);
    } catch (err: any) {
      setToast({
        message: err?.message || `Falha ao abrir fechamento rápido da ${orderLabelLower}.`,
        type: 'error',
      });
    }
  };

  // Retorna a URL do WhatsApp (ou null quando o telefone é inválido).
  // O fechamento em nova aba é feito via <a target="_blank">, nunca via window.open
  // (window.open é bloqueado por popup blockers; links <a> não são).
  const handleSendWhatsApp = (appointment: CalendarAppointment): string | null => {
    if (!appointment.clientPhone) return null;

    const text = `Olá ${appointment.client.split(' ')[0]}! Tudo bem? Aqui é da ${isEsteticaApp ? 'clínica' : 'barbearia'}. Passando para confirmar seu ${isEsteticaApp ? 'atendimento' : 'agendamento'}:

📅 *Data:* ${new Date(appointment.startTime).toLocaleDateString('pt-BR')}
⏰ *Hora:* ${new Date(appointment.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
${isEsteticaApp ? '✨' : '💈'} *${serviceLabel}:* ${appointment.service}
👤 *${professionalLabel}:* ${appointment.staffName}

Podemos confirmar? 😄`;

    return buildWhatsAppUrl(appointment.client, appointment.clientPhone, text);
  };

  // onClick compartilhado pelos links de WhatsApp: se a URL for inválida/ausente,
  // impede a navegação e exibe um toast explicativo.
  const handleWhatsAppClick = (clientPhone: string | undefined, url: string | null, e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!clientPhone) {
      e.preventDefault();
      setToast({ message: 'Esse cliente não possui telefone cadastrado.', type: 'error' });
      return;
    }
    if (!url) {
      e.preventDefault();
      setToast({ message: 'Telefone do cliente inválido. Confira o número cadastrado.', type: 'error' });
    }
  };

  const handleStartAppointmentFromQueue = (apt: QueueAppointment) => {
    triggerHapticFeedback(40);
    executeAppointmentStatusChange(apt as CalendarAppointment, 'in_progress', 'Atendimento iniciado');
  };

  const handleFinishAppointmentFromQueue = (apt: QueueAppointment) => {
    triggerHapticFeedback(50);
    executeAppointmentStatusChange(apt as CalendarAppointment, 'completed', 'Atendimento finalizado');
  };

  const handleCancelAppointmentFromQueue = (apt: QueueAppointment) => {
    openCancelModal(apt as CalendarAppointment);
  };

  const handleSendWhatsAppDirect = (apt: QueueAppointment) => {
    const url = handleSendWhatsApp(apt as CalendarAppointment);
    if (!apt.clientPhone) {
      setToast({ message: 'Esse cliente não possui telefone cadastrado.', type: 'error' });
      return;
    }
    if (!url) {
      setToast({ message: 'Telefone do cliente inválido. Confira o número cadastrado.', type: 'error' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleQuickWalkIn = async (payload: QuickWalkInPayload) => {
    if (!tenantId) {
      setToast({ message: 'Tenant inválido para realizar encaixe.', type: 'error' });
      return;
    }

    setIsWalkInSubmitting(true);
    try {
      const now = new Date();
      const startTimeIso = now.toISOString();
      const durationMinutes = resolveDurationToMinutes(payload.duration, 30);
      const durationHours = Math.round((durationMinutes / 60) * 100) / 100;
      const endTimeIso = new Date(now.getTime() + durationMinutes * 60 * 1000).toISOString();
      const idempotencyKey = `walkin_${tenantId}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

      const scheduleAppSlug = ensureAppSupportsModule(appSlug, 'schedule', ['barber']);

      const result = await appointmentApplicationService.createAppointment({
        tenantId,
        appSlug: scheduleAppSlug,
        schema: 'barber',
        userId: user?.id || '',
        clientId: payload.clientId,
        clientName: payload.clientName,
        clientPhone: payload.clientPhone,
        staffId: payload.staffId,
        serviceIds: [payload.serviceId],
        serviceNames: [payload.serviceName],
        totalPrice: payload.price,
        duration: durationHours,
        startTime: startTimeIso,
        endTime: endTimeIso,
        notes: 'Encaixe rápido na cadeira',
        idempotencyKey,
        isOverbooked: true,
      });

      const newAptId = result.appointmentId;
      const newComandaId = result.comandaId;

      // Coloca imediatamente em status 'in_progress'
      await appointmentApplicationService.changeStatus({
        tenantId,
        appointmentId: newAptId,
        newStatus: 'in_progress',
      });

      const selectedStaff = staffList.find((s) => s.id === payload.staffId);
      const decimalStart = now.getHours() + now.getMinutes() / 60;

      const createdApt: CalendarAppointment = {
        id: newAptId,
        clientId: payload.clientId || null,
        staffId: payload.staffId,
        staffName: selectedStaff?.name || 'Profissional',
        serviceId: payload.serviceId,
        service: payload.serviceName,
        client: payload.clientName,
        clientPhone: payload.clientPhone || '',
        start: decimalStart,
        duration: durationHours,
        duration_minutes: durationMinutes,
        startTime: startTimeIso,
        status: 'in_progress',
        color: statusColors['in_progress'] || 'bg-sched-in-progress',
        price: payload.price,
        notes: 'Encaixe rápido na cadeira',
        date: startTimeIso,
        isOverbooked: true,
        source: 'walk_in',
        channel: 'in_person',
      };

      setAppointments((prev) => [...prev, createdApt]);
      if (newComandaId) {
        setComandasByAppointment((prev) => ({
          ...prev,
          [newAptId]: {
            id: newComandaId,
            status: 'open',
            total: Number(payload.price || 0),
          },
        }));
      }

      setToast({
        message: `Encaixe iniciado com sucesso na cadeira de ${selectedStaff?.name || 'profissional'}!`,
        type: 'success',
      });
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao realizar encaixe.', type: 'error' });
      throw err;
    } finally {
      setIsWalkInSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] pb-24 animate-fade-in relative">
      <header className="flex flex-col w-full rounded-xl bg-card dark:bg-card-dark border border-line dark:border-border-dark overflow-visible shadow-xs mb-4 transition-all duration-200">
        {/* LINHA 1: Identidade + Resumo natural + 3 Ações visíveis (resto em Mais) */}
        <div className="flex flex-wrap items-center justify-between px-4 py-3 gap-3 border-b border-line dark:border-border-dark">
          {/* Esquerda: Título + Contagem natural sem abreviação nem plural quebrado */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-baseline gap-2.5 flex-wrap">
              <h1 className="font-display text-lg font-bold text-ink dark:text-white tracking-tight">
                Agenda
              </h1>
              <span className="font-display text-2xl sm:text-[28px] font-extrabold tabular-nums leading-none text-ink dark:text-white">
                {loading ? '—' : visibleAppointments.length}
              </span>
              <span className="text-xs text-ink-soft">
                {loading
                  ? 'carregando'
                  : [
                      visibleAppointments.length === 1 ? 'agendamento' : 'agendamentos',
                      visiblePendingCount > 0
                        ? `${visiblePendingCount} ${visiblePendingCount === 1 ? 'pendente' : 'pendentes'}`
                        : null,
                      visibleOpenComandasCount > 0
                        ? `${visibleOpenComandasCount} ${visibleOpenComandasCount === 1 ? `${orderLabel.toLowerCase()} aberta` : `${orderPluralLabel.toLowerCase()} abertas`}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
              </span>
            </div>

            {/* Navegador de Data Compacto */}
            <div className="flex items-center gap-1 bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl px-1.5 py-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  const newDate = new Date(selectedDate);
                  newDate.setDate(selectedDate.getDate() - 1);
                  setSelectedDate(newDate);
                }}
                className="text-ink-soft hover:text-ink p-1 rounded-xl cursor-pointer"
                title="Dia anterior"
              >
                <ChevronLeft size={16} />
              </button>

              <span className="font-bold uppercase tracking-wide text-xs text-ink dark:text-white px-1.5 whitespace-nowrap">
                {selectedDate.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')}
              </span>

              <button
                type="button"
                onClick={() => {
                  const newDate = new Date(selectedDate);
                  newDate.setDate(selectedDate.getDate() + 1);
                  setSelectedDate(newDate);
                }}
                className="text-ink-soft hover:text-ink p-1 rounded-xl cursor-pointer"
                title="Próximo dia"
              >
                <ChevronRight size={16} />
              </button>

              <div className="relative ml-0.5">
                <DatePickerInput
                  value={getDateInputValue(selectedDate)}
                  onChange={(e) => {
                    const newDate = parseDateInputValue(e.target.value);
                    if (newDate) setSelectedDate(newDate);
                  }}
                  className="sr-only"
                  containerClassName="relative"
                  buttonClassName="text-ink-soft hover:text-ink p-1 rounded-xl flex items-center cursor-pointer"
                  icon={<CalendarDays size={14} />}
                />
              </div>
            </div>
          </div>

          {/* Direita: Máximo 3 ações visíveis (Novo Agendamento, Buscar, Mais) */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setEditingAppointmentId(null);
                setEditingComandaStatus(null);
                resetAppointmentDiscountState();
                setFormData((prev) => ({ ...prev, client: '', clientPhone: '', service: '', serviceIds: [], duration: 0, notes: '' }));
                setChefClubInfo(null);
                setIsModalOpen(true);
              }}
              className="px-4 py-2 text-xs sm:text-sm font-bold bg-primary hover:bg-primary-dark text-night rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={15} strokeWidth={3} />
              <span>Novo Agendamento</span>
            </button>

            <button
              type="button"
              onClick={() => setIsClientSearchOpen(true)}
              className="px-3 py-2 text-xs font-semibold bg-card dark:bg-surface-dark border border-line dark:border-border-dark text-ink-soft hover:text-ink rounded-xl hover:border-primary/40 transition-colors cursor-pointer flex items-center gap-1.5"
              title="Buscar cliente e conferir agendamento"
              aria-label="Buscar cliente"
            >
              <Search size={14} />
              <span>Buscar</span>
            </button>

            {/* Menu Mais (agrupa ações secundárias sem poluir o topo) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsMoreActionsOpen((prev) => !prev)}
                aria-expanded={isMoreActionsOpen}
                className="px-3 py-2 text-xs font-semibold bg-card dark:bg-surface-dark border border-line dark:border-border-dark text-ink dark:text-white rounded-xl hover:border-primary/40 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <span>Mais</span>
                {(pendingBlockRequestCount + pendingBlockConflictCount + waitlistWaitingCount) > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                    {pendingBlockRequestCount + pendingBlockConflictCount + waitlistWaitingCount}
                  </span>
                )}
                <ChevronDown size={14} className="text-ink-soft" />
              </button>

              {isMoreActionsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setIsMoreActionsOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-1.5 w-52 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark shadow-lg py-1.5 z-40">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setShowQuickWalkInModal(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center gap-2 cursor-pointer"
                    >
                      <Plus size={14} className="text-primary-dark dark:text-primary" />
                      <span>Encaixe Rápido</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setQuickRegisterPrefillClient(null);
                        setShowQuickRegisterModal(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center gap-2 cursor-pointer"
                    >
                      <Receipt size={14} className="text-primary-dark dark:text-primary" />
                      <span>Lançar + Baixar</span>
                    </button>
                    <div className="my-1 border-t border-line dark:border-border-dark" />
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        navigate('/time-off');
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <CalendarOff size={14} className="text-ink-soft" />
                        Folgas e Fechamentos
                      </span>
                      {(pendingBlockRequestCount + pendingBlockConflictCount) > 0 && (
                        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {pendingBlockRequestCount + pendingBlockConflictCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setIsWaitlistModalOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Clock size={14} className="text-ink-soft" />
                        Fila de Espera
                      </span>
                      {waitlistWaitingCount > 0 && (
                        <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          {waitlistWaitingCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setIsFixedSchedulesDrawerOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center gap-2 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[14px] text-ink-soft">event_repeat</span>
                      <span>Horários Fixos</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreActionsOpen(false);
                        setIsBookingQrModalOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-semibold text-ink dark:text-white hover:bg-cream dark:hover:bg-surface-dark flex items-center gap-2 cursor-pointer"
                    >
                      <QrCode size={14} className="text-ink-soft" />
                      <span>QR Code de Agendamento</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsHeaderExpanded(!isHeaderExpanded)}
              className="p-2 text-ink-soft bg-card dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl hover:text-ink transition-colors cursor-pointer"
              title={isHeaderExpanded ? 'Ocultar barra de dias' : 'Exibir barra de dias'}
            >
              {isHeaderExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
          </div>
        </div>

        {/* LINHA 2: Dias da Semana + Visualização enxuta */}
        {isHeaderExpanded && (
          <div className="flex flex-wrap items-center justify-between px-4 py-2.5 gap-3 bg-cream/40 dark:bg-surface-dark rounded-b-xl animate-in fade-in duration-150">
            {/* Dias da Semana */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-0.5 min-w-0">
              {weekDays.map((day) => {
                const dayKey = toDateKey(day);
                const isActive = dayKey === selectedDateKey;
                const rawWeekday = day.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').trim();
                const weekdayLabel = rawWeekday.charAt(0).toUpperCase() + rawWeekday.slice(1, 3);
                const dayNum = String(day.getDate()).padStart(2, '0');

                return (
                  <button
                    key={dayKey}
                    type="button"
                    onClick={() => setSelectedDate(day)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs transition-all cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-primary border-primary text-night font-bold shadow-xs'
                        : 'bg-card dark:bg-card-dark border-line dark:border-border-dark text-ink-soft hover:text-ink'
                    }`}
                  >
                    <span className="text-[10px] font-semibold uppercase">{weekdayLabel}</span>
                    <span className="font-bold tabular-nums">{dayNum}</span>
                  </button>
                );
              })}
            </div>

            {/* Seletor único de visualização + barbeiro (Dia/Semana só aparece na Grade) */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex bg-card dark:bg-card-dark rounded-xl p-0.5 border border-line dark:border-border-dark text-xs font-semibold">
                {[
                  { key: 'chair', label: 'Cadeiras' },
                  { key: 'calendar', label: 'Grade' },
                  { key: 'list', label: 'Lista' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setDisplayMode(tab.key as DisplayMode)}
                    className={`px-2.5 py-1 rounded-xl transition-all cursor-pointer ${
                      displayMode === tab.key
                        ? 'bg-primary/15 text-primary-dark dark:text-primary font-bold'
                        : 'text-ink-soft hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {displayMode === 'calendar' && (
                <div className="flex bg-card dark:bg-card-dark rounded-xl p-0.5 border border-line dark:border-border-dark text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setViewMode('day')}
                    className={`px-2.5 py-1 rounded-xl transition-all cursor-pointer ${
                      viewMode === 'day'
                        ? 'bg-primary/15 text-primary-dark dark:text-primary font-bold'
                        : 'text-ink-soft hover:text-ink'
                    }`}
                  >
                    Dia
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('week')}
                    className={`px-2.5 py-1 rounded-xl transition-all cursor-pointer ${
                      viewMode === 'week'
                        ? 'bg-primary/15 text-primary-dark dark:text-primary font-bold'
                        : 'text-ink-soft hover:text-ink'
                    }`}
                  >
                    Semana
                  </button>
                </div>
              )}

              {displayMode !== 'chair' && (
                <div className="relative hidden md:block">
                  <select
                    value={listFilters.professional}
                    onChange={(e) => setListFilters((prev) => ({ ...prev, professional: e.target.value }))}
                    className="appearance-none pl-7 pr-6 py-1.5 text-xs font-semibold bg-card dark:bg-card-dark border border-line dark:border-border-dark text-ink dark:text-white rounded-xl hover:border-primary/40 cursor-pointer outline-none"
                  >
                    <option value="all">Todos os Barbeiros</option>
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <User size={13} className="text-ink-soft absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <ChevronDown size={12} className="text-ink-soft absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <DailyReconciliationBar
        appointments={reconciliationAppointments}
        comandasByAppointment={comandasByAppointment}
        selectedDate={selectedDate}
        onOpenDetails={handleOpenAppointmentDetails}
        onOpenComanda={handleOpenComanda}
        onStartAppointment={(apt) => handleAppointmentStatusChange(apt, 'in_progress', 'Atendimento iniciado')}
        orderLabel={orderLabel}
      />

      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
      {displayMode === 'chair' ? (
        <BarberChairQueue
          appointments={appointments}
          staffList={staffList}
          selectedStaffId={selectedQueueStaffId}
          onSelectStaff={setSelectedQueueStaffId}
          isBarberRole={isBarberRole}
          scheduleBlocks={scheduleBlocks}
          selectedDateKey={selectedDateKey}
          onOpenTimeOffHub={() => navigate('/time-off')}
          onSelectBlock={(blk) => setSelectedBlockForDetail(blk)}
          onStartAppointment={handleStartAppointmentFromQueue}
          onFinishAppointment={handleFinishAppointmentFromQueue}
          onOpenDetails={handleOpenAppointmentDetails}
          onEditAppointment={handleEditAppointment}
          onCancelAppointment={handleCancelAppointmentFromQueue}
          onOpenClient={handleOpenClient}
          onOpenComanda={handleOpenComanda}
          onQuickCheckout={handleQuickCheckoutFromSchedule}
          onStatusChange={handleAppointmentStatusChange}
          onWhatsApp={handleSendWhatsAppDirect}
          onOpenQuickWalkIn={() => setShowQuickWalkInModal(true)}
          onOpenQuickRegisterAndSettle={() => {
            setQuickRegisterPrefillClient(null);
            setShowQuickRegisterModal(true);
          }}
          orderLabel={orderLabel}
        />
      ) : displayMode === 'calendar' ? (
      <div className="flex flex-col xl:flex-row gap-4 xl:gap-6">
        {/* DASHBOARD INDICATORS - Ocultos para simplificar */}
        <div className="hidden" />

        <div
          className={`flex-1 flex flex-col min-w-0 ${
            viewMode === 'week'
              ? 'bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark overflow-hidden shadow-sm'
              : 'bg-transparent'
          }`}
        >
          {viewMode === 'week' ? (
            <div className="w-full overflow-x-auto custom-scrollbar">
              <div className="flex border-b border-slate-200 dark:border-border-dark shrink-0" style={{ minWidth: weekGridMinWidth }}>
                <div className="sticky left-0 z-30 w-20 shrink-0 border-r border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/5" />
                {weekDays.map((day, i) => {
                  const isToday = day.toDateString() === new Date().toDateString();
                  const isSelected = day.toDateString() === selectedDate.toDateString();
                  const dayApts = appointments.filter(a => {
                    const d = new Date((a as any).date);
                    return d.toDateString() === day.toDateString();
                  });
                  const dayKey = toDateKey(day);
                  const hasDayBlock = scheduleBlocks.some((block) => block.block_type === 'full_day' && blockAppliesToDate(block, dayKey));
                  return (
                    <div
                      key={i}
                      onClick={() => { setSelectedDate(day); setViewMode('day'); }}
                      className={`min-w-[96px] flex-1 py-3 px-2 border-r border-slate-200 dark:border-border-dark last:border-r-0 flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03] ${isSelected ? 'bg-amber-500/10 dark:bg-amber-500/15' : ''
                        } ${hasDayBlock ? 'bg-red-50/70 dark:bg-red-900/10' : ''
                        }`}
                    >
                      <p className={`text-[10px] font-bold uppercase ${isToday ? 'text-primary font-black' : 'text-slate-400'
                        }`}>
                        {day.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}
                      </p>
                      <div className={`size-8 rounded-full flex items-center justify-center text-sm font-black tabular-nums tracking-[-0.02em] ${isToday ? 'bg-primary text-night shadow-xs' : 'text-slate-700 dark:text-white'
                        }`}>
                        {day.getDate()}
                      </div>
                      {dayApts.length > 0 && !showOnlyBlocks && (
                        <span className="text-[9px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded-full tabular-nums tracking-[-0.02em]">
                          {dayApts.length} aptos
                        </span>
                      )}
                      {hasDayBlock && (
                        <span className="text-[9px] font-bold bg-red-500/10 text-red-600 dark:text-red-300 px-1.5 py-0.5 rounded-full">
                          Agenda fechada
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="relative">
                {loading ? (
                  <div className="flex items-center justify-center py-20">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
                  </div>
                ) : (
                  <div className="flex min-h-[3468px]" style={{ minWidth: (viewMode as 'day' | 'week') === 'week' ? weekGridMinWidth : dayGridMinWidth }}>
                    <div className="sticky left-0 z-30 w-20 shrink-0 border-r border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/5 flex flex-col">
                      {dynamicTimeSlots.map(hour => {
                        const slotMinutes = decimalHoursToMinutes(hour);
                        const isFullHour = slotMinutes % 60 === 0;
                        const isHalfHour = slotMinutes % 60 === 30;
                        return (
                          <div
                            key={slotMinutes}
                            className={`flex-1 flex items-start justify-center pt-1.5 tabular-nums tracking-[-0.02em] ${
                              isFullHour
                                ? 'border-b border-slate-200 dark:border-border-dark text-xs font-bold text-slate-600 dark:text-slate-300'
                                : isHalfHour
                                  ? 'border-b border-slate-200/80 dark:border-border-dark/70 text-[11px] font-semibold text-slate-500 dark:text-slate-400'
                                  : 'border-b border-slate-100 dark:border-border-dark/40 text-[10px] font-medium text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {getDecimalTimeLabel(hour)}
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex-1 flex">
                      {weekDays.map((day, di) => {
                        const dayApts = appointments.filter(a => {
                          const d = new Date((a as any).date);
                          const matchesProfessional =
                            listFilters.professional === 'all' || a.staffId === listFilters.professional;
                          return (
                            d.toDateString() === day.toDateString() &&
                            matchesProfessional &&
                            normalizeAppointmentStatus(a.status) !== 'cancelled'
                          );
                        });
                        const dayKey = toDateKey(day);
                        const dayBlocks = getBlocksForDate(scheduleBlocks, dayKey);
                        const isDayFullyBlocked = dayBlocks.some((block) => block.block_type === 'full_day' && !block.professional_id);
                        const isToday = day.toDateString() === new Date().toDateString();
                        return (
                          <div
                            key={di}
                            className={`min-w-[96px] flex-1 border-r border-slate-200 dark:border-border-dark last:border-r-0 relative group overflow-hidden ${isToday ? 'bg-amber-500/[0.03] dark:bg-amber-500/[0.04]' : ''} ${isDayFullyBlocked ? 'bg-red-50/40 dark:bg-red-900/10' : ''}`}
                            onDragOver={handleDragOver}
                            onDrop={(e) => {
                              const aptId = e.dataTransfer.getData('aptId');
                              const apt = appointments.find(a => a.id === aptId);
                              if (apt) {
                                const dateStr = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
                                handleDropAppointment(e, apt.staffId, dateStr);
                              }
                            }}
                          >
                            <div className="absolute inset-0 opacity-0 group-hover:opacity-100 bg-slate-50/50 dark:bg-white/[0.02] pointer-events-none transition-opacity"></div>
                            {dayBlocks
                              .filter((block) => block.block_type === 'time_range' && !block.professional_id)
                              .map((block) => {
                                const meta = getCategoryMeta(block);
                                const start = Number(block.start_time?.slice(0, 2) || '0') + Number(block.start_time?.slice(3, 5) || '0') / 60;
                                const end = Number(block.end_time?.slice(0, 2) || '0') + Number(block.end_time?.slice(3, 5) || '0') / 60;
                                const top = getTimelinePercent(start);
                                const height = getTimelinePercent(end) - getTimelinePercent(start);
                                return (
                                  <button
                                    type="button"
                                    key={block.id}
                                    onClick={() => setSelectedBlockForDetail(block)}
                                    className={`absolute left-0.5 right-0.5 rounded-lg border px-1.5 py-1 text-left z-[6] overflow-hidden cursor-pointer hover:brightness-95 transition-all ${meta.gridClass}`}
                                    style={{ top: `${top}%`, height: `${Math.max(height, 2.5)}%` }}
                                    title={`${meta.label}: ${block.reason}`}
                                  >
                                    <div className="flex items-center gap-1 text-[10px] font-black truncate">
                                      <CategoryIcon iconName={meta.iconName} size={11} />
                                      <span className="truncate">{block.reason}</span>
                                    </div>
                                  </button>
                                );
                              })}
                            <div className="absolute inset-0 flex flex-col z-0">
                              {dynamicTimeSlots.map(h => {
                                const slotMinutes = decimalHoursToMinutes(h);
                                const isFullHour = slotMinutes % 60 === 0;
                                return (
                                  <div
                                    key={slotMinutes}
                                    className={`flex-1 border-b ${
                                      isFullHour
                                        ? 'border-slate-200/90 dark:border-border-dark/70'
                                        : 'border-slate-100/80 dark:border-border-dark/35'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                            {!showOnlyBlocks && dayApts.map((apt, idx) => {
                              const startOffset = getTimelinePercent(apt.start);
                              const rawHeight = getTimelinePercent(apt.start + apt.duration) - getTimelinePercent(apt.start);
                              const height = Math.max(rawHeight, 4);
                              const comandaStatus = comandasByAppointment[apt.id]?.status || null;
                              const normalizedAptStatus = normalizeAppointmentStatus(apt.status);
                              const isAwaitingCheckout = normalizedAptStatus === 'completed' && comandaStatus === 'open';
                              const isCompletedAndSettled = normalizedAptStatus === 'completed' && (comandaStatus === 'paid' || !comandaStatus);
                              const atelier = getAtelierAppointmentStyle(apt.status, comandaStatus);
                              const resolvedInterval = getResolvedAppointmentInterval(
                                {
                                  serviceId: apt.serviceId,
                                  duration: apt.duration,
                                  duration_minutes: apt.duration_minutes,
                                },
                                servicesList,
                              );
                              return (
                                <div
                                  key={apt.id}
                                  draggable
                                  onDragStart={(e) => { e.dataTransfer.setData('aptId', apt.id); }}
                                  onClick={() => handleOpenAppointmentDetails(apt)}
                                  className={`absolute left-0.5 right-0.5 rounded-md px-1.5 py-1 ${atelier.card} z-10 overflow-hidden shadow-xs hover:brightness-110 cursor-pointer transition-all hover:shadow-md active:scale-95 active:opacity-80 ${apt.isOverbooked ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`}
                                  style={{ top: `${startOffset}%`, height: `${Math.max(height, 4)}%` }}
                                  title={`${getDecimalTimeLabel(apt.start)} - ${getDecimalTimeLabel(apt.start + apt.duration)} | ${apt.client} — ${apt.service} | ${apt.staffName}${apt.isOverbooked ? ' (ENCAIXE)' : ''}${isAwaitingCheckout ? ' (AGUARDANDO CAIXA)' : ''}`}
                                >
                                  <div className="flex min-w-0 items-center justify-between gap-1">
                                    <div className="flex items-center gap-1 min-w-0">
                                      <span className={`shrink-0 rounded px-1 py-0.5 text-[8px] font-black font-mono leading-none ${atelier.timeBadge} tabular-nums tracking-[-0.02em]`}>
                                        {getDecimalTimeLabel(apt.start)}
                                      </span>
                                      {resolvedInterval.isCustom && (
                                        <span
                                          className="shrink-0 rounded bg-amber-400 text-slate-950 px-1 py-0.5 text-[8px] font-black leading-none tabular-nums whitespace-nowrap"
                                          title={`Duração ajustada: ${resolvedInterval.durationMinutes}m (Padrão: ${resolvedInterval.nominalMinutes}m)`}
                                        >
                                          ⏱️ {resolvedInterval.durationMinutes}m
                                        </span>
                                      )}
                                      {apt.isOverbooked && (
                                        <span className="shrink-0 rounded bg-amber-400 text-slate-950 px-1 py-0.5 text-[8px] font-black uppercase leading-none">ENCAIXE</span>
                                      )}
                                    </div>
                                    <div className="flex shrink-0 items-center gap-0.5">
                                      {normalizedAptStatus === 'confirmed' && <span className="material-symbols-outlined text-[10px] text-[#B88A44]">check_circle</span>}
                                      {normalizedAptStatus === 'in_progress' && <span className="w-1.5 h-1.5 rounded-full bg-[#B88A44] animate-pulse"></span>}
                                      {normalizedAptStatus === 'pending' && <span className="text-[9px] font-black text-red-400">✕</span>}
                                      {isAwaitingCheckout && (
                                        <span
                                          className="rounded bg-amber-500 text-slate-950 px-1 py-0.5 text-[8px] font-black uppercase leading-none whitespace-nowrap"
                                          title="Atendimento finalizado, mas a comanda ainda está aberta no caixa"
                                        >
                                          Aguardando Caixa
                                        </span>
                                      )}
                                      {isCompletedAndSettled && (
                                        <span className="material-symbols-outlined text-[10px] text-emerald-400" title="Concluído / Pago">task_alt</span>
                                      )}
                                      {normalizedAptStatus === 'completed' && !isAwaitingCheckout && !isCompletedAndSettled && (
                                        <span className="material-symbols-outlined text-[10px] text-stone-500" title="Finalizado">task_alt</span>
                                      )}
                                    </div>
                                  </div>
                                  <p className={`mt-0.5 truncate text-[10px] leading-tight ${atelier.clientText}`}>
                                    {apt.client}
                                  </p>
                                  <p className={`truncate text-[9px] leading-tight ${atelier.serviceText}`}>
                                    {apt.service}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full overflow-x-auto custom-scrollbar">
              {loading ? (
                <div className="flex items-center justify-center py-20">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
              ) : visibleStaffList.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">Nenhum profissional encontrado</div>
              ) : (
                <div
                  className="flex items-stretch gap-2.5 w-full"
                  style={dayGridMinWidth ? { minWidth: dayGridMinWidth } : undefined}
                >
                  {/* Régua de horários compacta (30 em 30 min) */}
                  <div className="sticky left-0 z-30 w-14 shrink-0 flex flex-col bg-transparent">
                    <div className="h-[58px] shrink-0" />
                    <div
                      className="relative flex flex-col"
                      style={{ height: `${dayTimelineRange.gridHeightPx}px` }}
                    >
                      {dayTimelineRange.slots.map((hour) => {
                        const slotMinutes = decimalHoursToMinutes(hour);
                        const isFullHour = slotMinutes % 60 === 0;
                        return (
                          <div
                            key={slotMinutes}
                            className={`flex-1 flex items-start justify-end pr-2 pt-0.5 tabular-nums tracking-[-0.02em] border-t ${
                              isFullHour
                                ? 'border-slate-200/80 dark:border-zinc-800/80 text-[11px] font-bold text-slate-700 dark:text-stone-300'
                                : 'border-slate-100/80 dark:border-zinc-900/80 text-[10px] font-medium text-slate-400 dark:text-stone-500'
                            }`}
                          >
                            {getDecimalTimeLabel(hour)}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Colunas individuais arredondadas por barbeiro */}
                  <div className="flex-1 flex gap-2.5 min-w-0">
                    {visibleStaffList.map((resource, resourceIdx) => {
                      const staffDayShift = getStaffDaySchedule(resource.working_hours, selectedDateKey);
                      const occData = barberOccupancies.find((b) => b.id === resource.id);
                      const count = occData?.count ?? 0;
                      const occ = occData?.occupancy ?? 0;
                      const availableSlots = occData?.availableSlots ?? 10;
                      const avatarTones = [
                        'bg-amber-100 dark:bg-amber-900/45 text-amber-800 dark:text-amber-300 border-amber-300/80 dark:border-amber-700/50',
                        'bg-teal-100 dark:bg-teal-950/65 text-teal-800 dark:text-teal-300 border-teal-300/80 dark:border-teal-700/50',
                        'bg-slate-200 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700/60',
                      ];
                      const avatarTone = avatarTones[resourceIdx % avatarTones.length];
                      const columnAppointments = !showOnlyBlocks
                        ? appointments.filter(
                            (apt) =>
                              apt.staffId === resource.id &&
                              normalizeAppointmentStatus(apt.status) !== 'cancelled',
                          )
                        : [];

                      return (
                        <div
                          key={resource.id}
                          className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-zinc-800/85 bg-slate-50/70 dark:bg-[#141412] flex flex-col overflow-hidden"
                        >
                          {/* Cabeçalho compacto da coluna do barbeiro */}
                          <div className="h-[58px] shrink-0 px-3 border-b border-slate-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-[#181815] flex items-center justify-between gap-2 relative">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {resource.avatar && !resource.avatar.includes('ui-avatars.com') ? (
                                <div
                                  className="size-8 rounded-full bg-slate-200 dark:bg-zinc-900 overflow-hidden border border-slate-300 dark:border-zinc-700 bg-cover bg-center shrink-0"
                                  style={{ backgroundImage: `url(${resource.avatar})` }}
                                />
                              ) : (
                                <div
                                  className={`size-8 rounded-full border flex items-center justify-center font-bold text-xs tracking-wider shrink-0 ${avatarTone}`}
                                  title={resource.name}
                                >
                                  {resource.name
                                    .split(' ')
                                    .map((n: string) => n[0])
                                    .slice(0, 2)
                                    .join('')
                                    .toUpperCase()}
                                </div>
                              )}
                              <div className="min-w-0 text-left">
                                <p className="text-sm font-bold text-slate-900 dark:text-stone-100 leading-tight truncate" title={resource.name}>
                                  {resource.name}
                                </p>
                                <p
                                  className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-stone-400 leading-tight mt-0.5 tabular-nums"
                                  title={`${resource.name}: ${count} agendamento(s) · ${availableSlots} vaga(s) livre(s) · ${occ}% de ocupação`}
                                >
                                  <span className="size-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                                  <span className="truncate">
                                    {count} {count === 1 ? 'agendamento' : 'agendamentos'}
                                  </span>
                                </p>
                              </div>
                            </div>

                            {/* Gatilho discreto de Bloqueio Rápido por Coluna */}
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveQuickBlockMenuStaffId((prev) =>
                                    prev === resource.id ? null : resource.id,
                                  );
                                }}
                                className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded-lg text-[10px] font-semibold text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-stone-200 hover:bg-slate-100 dark:hover:bg-white/5 border border-transparent hover:border-slate-200 dark:hover:border-zinc-700/80 transition-colors cursor-pointer"
                                title={`Bloqueio rápido / pausa para ${resource.name}`}
                              >
                                <span className="material-symbols-outlined text-[13px]">lock_clock</span>
                                <span className="material-symbols-outlined text-[11px]">expand_more</span>
                              </button>

                              {activeQuickBlockMenuStaffId === resource.id && (
                                <>
                                  <div
                                    className="fixed inset-0 z-40"
                                    onClick={() => setActiveQuickBlockMenuStaffId(null)}
                                  />
                                  <div className="absolute top-full right-0 mt-1 w-48 bg-white dark:bg-card-dark border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl p-1.5 z-50 flex flex-col gap-1 text-left">
                                    <div className="px-2 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-white/5">
                                      Bloquear {resource.name.split(' ')[0]}
                                    </div>
                                    {QUICK_BLOCK_PRESETS.map((preset) => (
                                      <button
                                        key={preset.id}
                                        type="button"
                                        onClick={() => {
                                          setActiveQuickBlockMenuStaffId(null);
                                          void handleQuickBlockForStaff(resource.id, resource.name, preset.id);
                                        }}
                                        className="w-full px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center justify-between transition-colors"
                                      >
                                        <span>{preset.label}</span>
                                        <span className="text-[10px] text-slate-400 tabular-nums">
                                          {preset.durationMinutes ? `${preset.durationMinutes}m` : 'Dia todo'}
                                        </span>
                                      </button>
                                    ))}
                                    <div className="my-0.5 border-t border-slate-100 dark:border-white/5" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setActiveQuickBlockMenuStaffId(null);
                                        handleOpenCreateBlockModal(resource.id);
                                      }}
                                      className="w-full px-2 py-1.5 rounded-lg text-xs font-bold text-[#B88A44] hover:bg-[#B88A44]/10 flex items-center gap-1.5 transition-colors"
                                    >
                                      <Plus size={13} strokeWidth={2.5} />
                                      <span>Bloqueio personalizado</span>
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Corpo da timeline da coluna */}
                          <div
                            className="relative flex-1 overflow-hidden group"
                            style={{ height: `${dayTimelineRange.gridHeightPx}px` }}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDropAppointment(e, resource.id)}
                          >
                            {/* Linhas sutis de 30 em 30 min */}
                            <div className="absolute inset-0 flex flex-col z-0 pointer-events-none">
                              {dayTimelineRange.slots.map((hour) => {
                                const slotMinutes = decimalHoursToMinutes(hour);
                                const isFullHour = slotMinutes % 60 === 0;
                                return (
                                  <div
                                    key={slotMinutes}
                                    className={`flex-1 border-t ${
                                      isFullHour
                                        ? 'border-slate-200/75 dark:border-zinc-800/60'
                                        : 'border-slate-100/70 dark:border-zinc-900/50'
                                    }`}
                                  />
                                );
                              })}
                            </div>

                            {/* Faixas visuais de expediente individual do barbeiro */}
                            {staffDayShift.hasCustomSchedule && staffDayShift.isDayOff && (
                              <div
                                className="absolute inset-0 z-[1] bg-slate-200/50 dark:bg-zinc-900/75 pointer-events-none flex items-start justify-center pt-6"
                                title={`${resource.name}: folga nesta data`}
                              >
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-300/80 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400 border border-slate-300 dark:border-zinc-700">
                                  Folga
                                </span>
                              </div>
                            )}
                            {staffDayShift.hasCustomSchedule && !staffDayShift.isDayOff && staffDayShift.openHour !== null && staffDayShift.openHour > dayTimelineRange.startHour && (
                              <div
                                className="absolute left-0 right-0 top-0 z-[1] bg-slate-200/45 dark:bg-zinc-900/65 border-b border-dashed border-slate-300 dark:border-zinc-700 pointer-events-none flex items-end justify-center pb-1.5"
                                style={{ height: `${getDayTimelinePercent(staffDayShift.openHour)}%` }}
                                title={`Fora do expediente de ${resource.name} (entra às ${staffDayShift.openLabel})`}
                              >
                                <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                                  Entra {staffDayShift.openLabel}
                                </span>
                              </div>
                            )}
                            {staffDayShift.hasCustomSchedule && !staffDayShift.isDayOff && staffDayShift.closeHour !== null && staffDayShift.closeHour < dayTimelineRange.endHour && (
                              <div
                                className="absolute left-0 right-0 bottom-0 z-[1] bg-slate-200/45 dark:bg-zinc-900/65 border-t border-dashed border-slate-300 dark:border-zinc-700 pointer-events-none flex items-start justify-center pt-1.5"
                                style={{ top: `${getDayTimelinePercent(staffDayShift.closeHour)}%` }}
                                title={`Fora do expediente de ${resource.name} (encerra às ${staffDayShift.closeLabel})`}
                              >
                                <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-500">
                                  Encerra {staffDayShift.closeLabel}
                                </span>
                              </div>
                            )}
                            {staffDayShift.hasCustomSchedule && !staffDayShift.isDayOff && staffDayShift.breakStartHour !== null && staffDayShift.breakEndHour !== null && staffDayShift.breakEndHour > staffDayShift.breakStartHour && (
                              <div
                                className="absolute left-0 right-0 z-[1] bg-amber-500/10 border-y border-dashed border-amber-500/30 pointer-events-none flex items-center justify-center"
                                style={{
                                  top: `${getDayTimelinePercent(staffDayShift.breakStartHour)}%`,
                                  height: `${getDayTimelinePercent(staffDayShift.breakEndHour) - getDayTimelinePercent(staffDayShift.breakStartHour)}%`,
                                }}
                                title={`Intervalo de ${resource.name} (${staffDayShift.breakStartLabel} às ${staffDayShift.breakEndLabel})`}
                              >
                                <span className="text-[9px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                                  Intervalo
                                </span>
                              </div>
                            )}

                            {/* Cards de agendamento (layout fiel à referência visual) */}
                            {columnAppointments.map((apt) => {
                              const startOffset = getDayTimelinePercent(apt.start);
                              const rawHeight = getDayTimelinePercent(apt.start + apt.duration) - startOffset;
                              const height = Math.max(rawHeight, 5.8);
                              const comandaStatus = comandasByAppointment[apt.id]?.status || null;
                              const normalizedAptStatus = normalizeAppointmentStatus(apt.status);
                              const isAwaitingCheckout = normalizedAptStatus === 'completed' && comandaStatus === 'open';
                              const isCompletedAndSettled = normalizedAptStatus === 'completed' && (comandaStatus === 'paid' || !comandaStatus);
                              const isPendingFixed = Boolean(apt.isRecurring && normalizedAptStatus === 'pending');
                              const isPendingAny = normalizedAptStatus === 'pending';
                              const leftAccentClass = isCompletedAndSettled
                                ? 'border-l-[3px] border-l-emerald-500'
                                : isAwaitingCheckout
                                  ? 'border-l-[3px] border-l-amber-500'
                                  : normalizedAptStatus === 'in_progress'
                                    ? 'border-l-[3px] border-l-emerald-400'
                                    : 'border-l-[3px] border-l-[#B88A44]';

                              return (
                                <div
                                  key={apt.id}
                                  draggable
                                  onDragStart={(e) => {
                                    e.dataTransfer.setData('aptId', apt.id);
                                  }}
                                  onClick={() => handleOpenAppointmentDetails(apt)}
                                  className={`absolute left-2 right-2 rounded-lg px-3 py-1.5 cursor-pointer transition-all z-20 overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md active:scale-[0.99] ${
                                    isPendingFixed
                                      ? 'border-2 border-dashed border-amber-500/75 dark:border-amber-500/70 bg-amber-50/95 dark:bg-[#241B0E]/95'
                                      : `bg-white dark:bg-[#1B1B18] border border-slate-200/95 dark:border-zinc-800/90 hover:border-slate-300 dark:hover:border-zinc-700 ${leftAccentClass}`
                                  } ${apt.isOverbooked ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`}
                                  style={{ top: `calc(${startOffset}% + 2px)`, height: `calc(${height}% - 4px)` }}
                                  title={`${getDecimalTimeLabel(apt.start)} - ${getDecimalTimeLabel(apt.start + apt.duration)} | ${apt.client} — ${apt.service} | ${apt.staffName}${apt.isOverbooked ? ' (ENCAIXE)' : ''}${isAwaitingCheckout ? ' (AGUARDANDO CAIXA)' : ''}`}
                                >
                                  {/* Linha superior: horário + ícone discreto */}
                                  <div className="flex items-center justify-between gap-1.5 min-w-0">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span
                                        className={`text-[10.5px] font-medium tabular-nums leading-none whitespace-nowrap ${
                                          isPendingFixed
                                            ? 'text-amber-700 dark:text-amber-400'
                                            : 'text-amber-700 dark:text-[#C8A15A]'
                                        }`}
                                      >
                                        {getDecimalTimeLabel(apt.start)} - {getDecimalTimeLabel(apt.start + apt.duration)}
                                      </span>
                                      {apt.isRecurring && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setCativaConfirmAppointment({
                                              id: apt.id,
                                              client: apt.client,
                                              clientPhone: apt.clientPhone,
                                              service: apt.service,
                                              staffName: apt.staffName,
                                              date: apt.date || apt.startTime,
                                              time: getDecimalTimeLabel(apt.start),
                                              status: apt.status,
                                            });
                                            setIsCativaConfirmModalOpen(true);
                                          }}
                                          className="shrink-0 rounded px-1 py-0.5 text-[9px] font-bold uppercase leading-none bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25"
                                          title="Horário Fixo — Gerenciar confirmação semanal"
                                        >
                                          Fixo
                                        </button>
                                      )}
                                      {apt.isOverbooked && (
                                        <span className="shrink-0 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 px-1 py-0.5 text-[9px] font-bold uppercase leading-none">
                                          Encaixe
                                        </span>
                                      )}
                                    </div>
                                    <div className="shrink-0 flex items-center">
                                      {isPendingAny ? (
                                        <Clock size={13} className="text-amber-600 dark:text-amber-400" />
                                      ) : isCompletedAndSettled || normalizedAptStatus === 'confirmed' ? (
                                        <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400" />
                                      ) : null}
                                    </div>
                                  </div>

                                  {/* Corpo: Cliente + Serviço (esquerda) | Preço + Status (direita) */}
                                  <div className="flex items-end justify-between gap-2 min-w-0">
                                    <div className="min-w-0 flex-1">
                                      <p className="truncate text-[13px] font-bold text-slate-900 dark:text-stone-100 leading-tight">
                                        {apt.client}
                                      </p>
                                      <p className="flex items-center gap-1 truncate text-[11px] text-slate-500 dark:text-stone-400 leading-tight mt-0.5">
                                        <Scissors size={10} className="shrink-0 opacity-75" />
                                        <span className="truncate">{apt.service}</span>
                                      </p>
                                      {isPendingFixed && (
                                        <p className="truncate text-[10.5px] font-semibold text-amber-700 dark:text-amber-400 leading-tight mt-1">
                                          Aguardando confirmação
                                        </p>
                                      )}
                                    </div>

                                    <div className="flex flex-col items-end shrink-0 text-right">
                                      {Number(apt.price) > 0 && (
                                        <span className="text-xs font-bold text-slate-900 dark:text-stone-100 tabular-nums whitespace-nowrap leading-tight">
                                          {formatScheduleCurrency(Number(apt.price))}
                                        </span>
                                      )}
                                      {!isPendingFixed && (
                                        <span
                                          className={`mt-0.5 inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold leading-none whitespace-nowrap ${
                                            isAwaitingCheckout
                                              ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                              : isPendingAny
                                                ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                                : normalizedAptStatus === 'in_progress'
                                                  ? 'bg-amber-100 dark:bg-[#B88A44]/20 text-amber-900 dark:text-[#E8C889]'
                                                  : 'bg-emerald-100/90 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-400'
                                          }`}
                                        >
                                          {isAwaitingCheckout
                                            ? 'Aguardando caixa'
                                            : isPendingAny
                                              ? 'Aguardando'
                                              : normalizedAptStatus === 'in_progress'
                                                ? 'Ao vivo'
                                                : 'Confirmado'}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}

                            {/* Bloqueios do dia na coluna */}
                            {getBlocksForDate(scheduleBlocks, selectedDateKey, resource.id).map((block) => {
                              const meta = getCategoryMeta(block);
                              if (block.block_type === 'full_day') {
                                return (
                                  <button
                                    type="button"
                                    key={block.id}
                                    onClick={() => setSelectedBlockForDetail(block)}
                                    className={`absolute inset-1.5 rounded-xl border p-2.5 z-[5] flex flex-col items-center justify-center text-center gap-1 cursor-pointer hover:brightness-95 transition-all ${meta.gridClass}`}
                                    title={`${meta.label}: ${block.reason}`}
                                  >
                                    <span className={`size-8 rounded-lg border flex items-center justify-center ${meta.badgeClass}`}>
                                      <CategoryIcon iconName={meta.iconName} size={16} />
                                    </span>
                                    <span className="text-[10px] font-black uppercase tracking-wider">
                                      {meta.label}
                                    </span>
                                    <span className="text-xs font-bold leading-tight line-clamp-2">
                                      {block.reason}
                                    </span>
                                    <span className="text-[10px] opacity-75">Dia inteiro · Clique p/ ver</span>
                                  </button>
                                );
                              }

                              const start = Number(block.start_time?.slice(0, 2) || '0') + Number(block.start_time?.slice(3, 5) || '0') / 60;
                              const end = Number(block.end_time?.slice(0, 2) || '0') + Number(block.end_time?.slice(3, 5) || '0') / 60;
                              const top = getDayTimelinePercent(start);
                              const height = getDayTimelinePercent(end) - top;
                              return (
                                <button
                                  type="button"
                                  key={block.id}
                                  onClick={() => setSelectedBlockForDetail(block)}
                                  className={`absolute left-1.5 right-1.5 rounded-lg border px-2 py-1 text-left z-[6] overflow-hidden cursor-pointer hover:brightness-95 transition-all ${meta.gridClass}`}
                                  style={{ top: `${top}%`, height: `${Math.max(height, 3.5)}%` }}
                                  title={`${meta.label}: ${block.reason}${block.notes ? ` - ${block.notes}` : ''}`}
                                >
                                  <div className="flex items-center gap-1 text-[10px] font-black uppercase truncate">
                                    <CategoryIcon iconName={meta.iconName} size={11} />
                                    <span className="truncate">{meta.shortLabel}: {block.reason}</span>
                                  </div>
                                  <p className="text-[10px] opacity-80 font-mono truncate">
                                    {(block.start_time || '').slice(0, 5)}–{(block.end_time || '').slice(0, 5)}
                                  </p>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Próximos Agendamentos - Oculto para simplificar */}
        <div className="hidden" />
      </div>
      ) : (
        <div className="space-y-4 pr-1 pb-20">
          <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-4 shadow-sm">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative min-w-[200px] flex-1 max-w-xs">
                <input
                  type="text"
                  value={listFilters.search}
                  onChange={(e) => setListFilters((prev) => ({ ...prev, search: e.target.value }))}
                  placeholder={isEsteticaApp ? `Buscar cliente, telefone ou ${serviceLabelLower}...` : 'Buscar cliente ou telefone...'}
                  className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl pl-9 pr-3 py-2.5 text-sm"
                />
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg">search</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'all', label: 'Todos' },
                  { key: 'pending', label: 'Pendentes' },
                  { key: 'confirmed', label: 'Confirmados' },
                  { key: 'in_progress', label: 'Em atend.' },
                  { key: 'overdue', label: 'Atrasados' },
                ].map((chip) => (
                  <button
                    key={chip.key}
                    onClick={() => setListFilters((prev) => ({ ...prev, quickChip: chip.key as QuickChip }))}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${listFilters.quickChip === chip.key
                      ? 'bg-primary text-night shadow-sm'
                      : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setShowFiltersDropdown(!showFiltersDropdown)}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all ${showFiltersDropdown
                  ? 'bg-slate-800 text-white'
                  : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                }`}
              >
                <span className="material-symbols-outlined text-lg">tune</span>
                Filtros
              </button>
            </div>

            {showFiltersDropdown && (
              <div className="mt-4 pt-4 border-t border-slate-200 dark:border-border-dark">
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Período</label>
                    <select
                      value={listFilters.period}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, period: e.target.value as ListPeriod }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value="today">Hoje</option>
                      <option value="tomorrow">Amanhã</option>
                      <option value="week">Próximos 7 dias</option>
                      <option value="month">Este mês</option>
                      <option value="custom">Data específica</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Data</label>
                    <DatePickerInput
                      value={listFilters.date}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, date: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Profissional</label>
                    <select
                      value={listFilters.professional}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, professional: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value="all">Todos</option>
                      {staffList.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">{serviceLabel}</label>
                    <select
                      value={listFilters.service}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, service: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value="all">Todos</option>
                      {servicesList.map((service) => <option key={service.id} value={service.name}>{getCatalogDisplayName(service, appSlug)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Origem</label>
                    <select
                      value={listFilters.origin}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, origin: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value="all">Todas</option>
                      {originOptions.map((origin) => <option key={origin} value={origin}>{origin}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1.5">Status</label>
                    <select
                      value={listFilters.status}
                      onChange={(e) => setListFilters((prev) => ({ ...prev, status: e.target.value }))}
                      className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl px-3 py-2.5 text-sm"
                    >
                      <option value="all">Todos</option>
                      {Object.keys(appointmentStatusMeta).map((status) => <option key={status} value={status}>{getAppointmentStatusMeta(status, isEsteticaApp).label}</option>)}
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { key: 'all', label: 'Todos' },
                    { key: 'today', label: 'Hoje' },
                    { key: 'pending', label: 'Pendentes' },
                    { key: 'confirmed', label: 'Confirmados' },
                    { key: 'in_progress', label: 'Em atendimento' },
                    { key: 'overdue', label: 'Atrasados' },
                    { key: 'without_comanda', label: isEsteticaApp ? `Sem ${orderLabelLower}` : 'Sem comanda' },
                  ].map((chip) => (
                    <button
                      key={chip.key}
                      onClick={() => setListFilters((prev) => ({ ...prev, quickChip: chip.key as QuickChip }))}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${listFilters.quickChip === chip.key
                        ? 'bg-primary text-night shadow-sm'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 xl:grid-cols-7 gap-3">
            {summaryCards.map((card) => (
              <div key={card.key} className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-4 shadow-sm">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1">{card.label}</p>
                <p className={`text-2xl font-black ${card.tone}`}>{card.value}</p>
              </div>
            ))}
          </div>

          <div className="hidden lg:block bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-slate-50 dark:bg-white/[0.03] border-b border-slate-200 dark:border-border-dark">
                  <tr className="text-left">
                    {['Horário', 'Cliente', 'Telefone', serviceLabel, professionalLabel, 'Status', 'Observação', 'Origem', 'Ações'].map((label) => (
                      <th key={label} className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-slate-500">{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {filteredListAppointments.map((apt) => (
                    <tr key={apt.id} className={`${apt.isOverdue ? 'bg-red-50/80 dark:bg-red-900/10' : 'hover:bg-slate-50 dark:hover:bg-white/[0.02]'} transition-colors`}>
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="text-sm font-black text-slate-900 dark:text-white">{getDecimalTimeLabel(apt.start)}</span>
                          <span className="text-[11px] text-slate-500">até {getAppointmentEndLabel(apt)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col">
                          <span className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                            {apt.client}
                            {apt.isRecurring && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20" title="Horário Fixo Chef Club">
                                <span className="material-symbols-outlined text-[10px]">repeat</span> Clube
                              </span>
                            )}
                          </span>
                          {apt.isOverdue && <span className="text-[10px] font-black uppercase tracking-wider text-red-600 dark:text-red-300">Atrasado</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{apt.clientPhone || '-'}</td>
                      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{apt.service}</td>
                      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{apt.staffName || '-'}</td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${apt.statusBadgeClassName}`}>
                          <span className="material-symbols-outlined text-[14px]">{apt.statusIcon}</span>
                          {apt.statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300" title={apt.notes || ''}>{apt.shortNotes || '-'}</td>
                      <td className="px-4 py-3 text-sm text-slate-600 dark:text-slate-300">{apt.originLabel}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 flex-wrap">
                          <button onClick={() => handleOpenAppointmentDetails(apt)} className="p-2 rounded-lg text-slate-500 hover:text-primary-dark hover:bg-primary/10" title="Ver detalhes"><span className="material-symbols-outlined text-[18px]">visibility</span></button>
                          <button onClick={() => handleEditAppointment(apt)} className="p-2 rounded-lg text-slate-500 hover:text-amber-500 hover:bg-amber-500/10" title="Editar"><span className="material-symbols-outlined text-[18px]">edit</span></button>
                          <button onClick={() => handleAppointmentStatusChange(apt, 'confirmed', 'Confirmado')} className="p-2 rounded-lg text-slate-500 hover:text-sched-confirmed-strong hover:bg-sched-confirmed/10" title="Confirmar"><span className="material-symbols-outlined text-[18px]">check_circle</span></button>
                          <button onClick={() => handleAppointmentStatusChange(apt, 'in_progress', 'Atendimento iniciado')} className="p-2 rounded-lg text-slate-500 hover:text-sched-in-progress-strong hover:bg-sched-in-progress/10" title="Iniciar atendimento"><span className="material-symbols-outlined text-[18px]">play_circle</span></button>
                          <button onClick={() => handleAppointmentStatusChange(apt, 'completed', 'Atendimento finalizado')} className="p-2 rounded-lg text-slate-500 hover:text-emerald-500 hover:bg-emerald-500/10" title="Finalizar"><span className="material-symbols-outlined text-[18px]">task_alt</span></button>
                          <button onClick={() => handleEditAppointment(apt)} className="p-2 rounded-lg text-slate-500 hover:text-primary-dark hover:bg-primary/10" title="Reagendar"><span className="material-symbols-outlined text-[18px]">update</span></button>
                          <button onClick={() => handleCancelAppointment(apt.id)} className="p-2 rounded-lg text-slate-500 hover:text-red-500 hover:bg-red-500/10" title="Cancelar"><span className="material-symbols-outlined text-[18px]">cancel</span></button>
                          <button onClick={() => handleOpenClient(apt)} className="p-2 rounded-lg text-slate-500 hover:text-primary-dark hover:bg-primary/10" title="Abrir cliente"><span className="material-symbols-outlined text-[18px]">person</span></button>
                          {apt.status !== 'completed' && apt.status !== 'cancelled' && apt.status !== 'no_show' && (
                            <button onClick={() => void handleQuickCheckoutFromSchedule(apt)} className="p-2 rounded-lg text-amber-500 hover:text-amber-600 hover:bg-amber-500/10" title="Fechar Rápido (1 Toque)"><span className="material-symbols-outlined text-[18px]">bolt</span></button>
                          )}
                          <button onClick={() => handleOpenComanda(apt)} className="p-2 rounded-lg text-slate-500 hover:text-emerald-500 hover:bg-emerald-500/10" title={`Abrir ${orderLabelLower}`}><span className="material-symbols-outlined text-[18px]">receipt_long</span></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && filteredListAppointments.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-12 text-center text-sm text-slate-500">{isEsteticaApp ? 'Nenhum atendimento encontrado com os filtros atuais.' : 'Nenhum agendamento encontrado com os filtros atuais.'}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:hidden space-y-3">
            {filteredListAppointments.map((apt) => (
              <div key={apt.id} className={`bg-white dark:bg-surface-dark rounded-2xl border p-4 shadow-sm ${apt.isOverdue ? 'border-red-300 dark:border-red-800 bg-red-50/60 dark:bg-red-900/10' : 'border-slate-200 dark:border-border-dark'}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-black text-slate-900 dark:text-white">{getDecimalTimeLabel(apt.start)}</p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {apt.client}
                      {apt.isRecurring && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20" title="Horário Fixo Chef Club">
                          <span className="material-symbols-outlined text-[10px]">repeat</span> Clube
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">{apt.clientPhone || 'Sem telefone'}</p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider ${apt.statusBadgeClassName}`}>
                    <span className="material-symbols-outlined text-[14px]">{apt.statusIcon}</span>
                    {apt.statusLabel}
                  </span>
                </div>
                <div className="mt-3 space-y-1 text-sm text-slate-600 dark:text-slate-300">
                  <p><strong>{serviceLabel}:</strong> {apt.service}</p>
                  <p><strong>{professionalLabel}:</strong> {apt.staffName || '-'}</p>
                  <p><strong>Origem:</strong> {apt.originLabel}</p>
                  <p title={apt.notes || ''}><strong>Obs.:</strong> {apt.shortNotes || '-'}</p>
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between gap-2">
                  {apt.status === 'in_progress' ? (
                    <button
                      type="button"
                      onClick={() => handleAppointmentStatusChange(apt, 'completed', 'Atendimento finalizado')}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-xs py-2.5 transition-colors shadow-sm"
                    >
                      <span className="material-symbols-outlined text-base">task_alt</span>
                      <span>Finalizar Atendimento</span>
                    </button>
                  ) : apt.status === 'confirmed' || apt.status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => handleAppointmentStatusChange(apt, 'in_progress', 'Atendimento iniciado')}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-sched-in-progress text-night hover:brightness-95 font-bold text-xs py-2.5 transition-colors shadow-sm"
                    >
                      <span className="material-symbols-outlined text-base">play_arrow</span>
                      <span>Iniciar Atendimento</span>
                    </button>
                  ) : apt.status === 'completed' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenComanda(apt)}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 font-bold text-xs py-2.5 transition-colors"
                    >
                      <span className="material-symbols-outlined text-base">receipt_long</span>
                      <span>Ver {orderLabel}</span>
                    </button>
                  ) : (
                    <div className="flex-1 text-xs text-slate-400 italic">Cancelado / No-show</div>
                  )}

                  <AppointmentActionMenu
                    appointment={apt}
                    onOpenDetails={handleOpenAppointmentDetails}
                    onEdit={handleEditAppointment}
                    onStatusChange={handleAppointmentStatusChange}
                    onCancel={(a) => openCancelModal(a as CalendarAppointment)}
                    onOpenClient={handleOpenClient}
                    onOpenComanda={handleOpenComanda}
                    onQuickCheckout={handleQuickCheckoutFromSchedule}
                    onWhatsApp={handleSendWhatsAppDirect}
                    orderLabel={orderLabel}
                  />
                </div>
              </div>
            ))}
            {!loading && filteredListAppointments.length === 0 && (
              <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-8 text-center text-sm text-slate-500">
                {isEsteticaApp ? 'Nenhum atendimento encontrado com os filtros atuais.' : 'Nenhum agendamento encontrado com os filtros atuais.'}
              </div>
            )}
          </div>
        </div>
      )}
        </div>

        <ScheduleWhatsAppPanel
          isVisible={whatsAppCockpit.isPanelVisible}
          isCollapsed={whatsAppCockpit.isCollapsed}
          onToggleCollapse={whatsAppCockpit.toggleCollapsed}
          conversations={whatsAppCockpit.conversations}
          appointmentContextByConversationId={whatsAppCockpit.appointmentContextByConversationId}
          totalUnreadCount={whatsAppCockpit.totalUnreadCount}
          loading={whatsAppCockpit.loading}
          schemaUnavailable={whatsAppCockpit.schemaUnavailable}
          togglingAiId={whatsAppCockpit.togglingAiId}
          onToggleAiPause={whatsAppCockpit.toggleAiPause}
          onConfirmPresence={(apt) => { void handleConfirmPresenceFromCockpit(apt); }}
          onReschedule={handleOpenAppointmentFromCockpit}
          onScheduleNew={handleScheduleNewFromCockpit}
          onWalkIn={handleWalkInFromCockpit}
        />
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setIsNewClientMode(false);
          setIsBeneficiaryMode(false);
          setBeneficiaryName('');
          setEditingAppointmentId(null);
          setEditingComandaStatus(null);
          resetAppointmentDiscountState();
          setChefClubInfo(null);
          setServiceSearchTerm('');
          setForceOverbook(false);
          setReschedulingPendingFixedId(null);
          setPendingFixedIdsToReleaseOnSave([]);
          setError(null);
        }}
        title={editingAppointmentId ? (isEsteticaApp ? 'Editar atendimento' : 'Editar Agendamento') : (isEsteticaApp ? 'Novo atendimento' : 'Novo Agendamento')}
        maxWidth="4xl"
        footer={
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-600 dark:text-zinc-300">
              <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#B88A44]/15 text-[#B88A44] font-black text-xs border border-[#B88A44]/30">
                R$ {calculateAppointmentDiscount(selectedServicesTotal, discountType, discountValueInput).netTotal.toFixed(2).replace('.', ',')}
              </span>
              <span>•</span>
              <span>{selectedServices.length} {selectedServices.length === 1 ? 'serviço' : 'serviços'}</span>
              <span>•</span>
              <span className="flex items-center gap-1">
                <Clock size={13} className="text-[#B88A44]" />
                {Math.round(formData.duration * 60)} min
              </span>
              {forceOverbook && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 text-[10px] font-black uppercase">
                  Encaixe
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsModalOpen(false);
                  setIsNewClientMode(false);
                  setIsBeneficiaryMode(false);
                  setBeneficiaryName('');
                  setEditingAppointmentId(null);
                  setEditingComandaStatus(null);
                  resetAppointmentDiscountState();
                  setChefClubInfo(null);
                  setServiceSearchTerm('');
                  setForceOverbook(false);
                  setReschedulingPendingFixedId(null);
                  setPendingFixedIdsToReleaseOnSave([]);
                  setError(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-zinc-300 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingAppointment}
                onClick={() => handleSave()}
                className="px-5 py-2 rounded-xl text-xs font-black bg-[#B88A44] text-zinc-950 hover:bg-[#c99a53] shadow-md shadow-[#B88A44]/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingAppointment ? (
                  <>
                    <span className="inline-block w-3 h-3 border-2 border-zinc-950/20 border-t-zinc-950 rounded-full animate-spin"></span>
                    Salvando...
                  </>
                ) : editingAppointmentId ? (
                  'Salvar Alterações'
                ) : (
                  'Confirmar Agendamento'
                )}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          {error && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg flex items-start gap-3">
              <span className="material-symbols-outlined text-red-500 text-sm mt-0.5">error</span>
              <p className="text-xs text-red-600 dark:text-red-300 font-medium">{error}</p>
            </div>
          )}

          {isComandaLocked && (
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-start gap-3">
              <span className="material-symbols-outlined text-amber-500 text-base mt-0.5 shrink-0">lock</span>
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                  Comanda finalizada (Trava Contábil)
                </p>
                <p className="text-xs text-amber-600/90 dark:text-amber-400/90 leading-relaxed">
                  A comanda vinculada já foi finalizada no caixa. Alterações de serviço ou profissional estão bloqueadas e exigem reabertura contábil prévia no módulo de Comandas/Caixa.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Coluna Esquerda: Quem & Quando (5 colunas) */}
            <div className="lg:col-span-5 space-y-4">
              {/* Cliente */}
              <div className="relative" ref={searchWrapperRef}>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">
                  Cliente
                </label>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Buscar ou cadastrar cliente..."
                    value={formData.client}
                    onChange={(e) => handleInputChange('client', e.target.value)}
                    onFocus={() => setShowClientSuggestions(true)}
                    className={`w-full bg-slate-50 dark:bg-[#121214] border ${isNewClientMode ? 'border-[#B88A44]' : 'border-slate-200 dark:border-white/10'} rounded-lg p-2.5 pl-9 text-xs font-semibold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none`}
                  />
                  <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">search</span>
                </div>

                {isNewClientMode && (
                  <div className="mt-2 animate-fade-in bg-[#B88A44]/10 p-2.5 rounded-lg border border-[#B88A44]/30">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#B88A44] mb-1 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">person_add</span>
                      Novo Cadastro
                    </label>
                    <input
                      type="tel"
                      placeholder="Telefone (Obrigatório)"
                      value={formData.clientPhone}
                      onChange={(e) => handleInputChange('clientPhone', e.target.value)}
                      className="w-full bg-white dark:bg-[#1A1A1E] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                    />
                  </div>
                )}

                {showClientSuggestions && (
                  <div className="absolute z-50 left-0 right-0 mt-1 bg-white dark:bg-[#18181B] border border-slate-200 dark:border-white/10 rounded-lg shadow-xl max-h-56 overflow-y-auto custom-scrollbar">
                    {filteredClients.length > 0 ? (
                      filteredClients.map(c => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => selectClient(c)}
                          className={`w-full text-left px-3 py-2 hover:bg-slate-50 dark:hover:bg-white/5 flex flex-col border-b border-slate-100 dark:border-white/5 last:border-0 ${
                            c.isDependent && c.matchedViaParent ? 'pl-6 bg-slate-50/60 dark:bg-white/[0.02]' : ''
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-slate-900 dark:text-zinc-100">{c.name}</span>
                            {c.isDependent && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-600 dark:text-sky-300 text-[10px] font-bold">
                                Filho(a) de {c.parentName || 'Responsável'}
                              </span>
                            )}
                            {!c.isDependent && c.dependentsCount > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-[#B88A44]/15 text-[#B88A44] text-[10px] font-bold">
                                {c.dependentsCount} {c.dependentsCount === 1 ? 'filho' : 'filhos'}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                            {c.effectivePhone || c.phone || 'Sem telefone'}
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="px-3 py-2.5 text-center">
                        <p className="text-xs text-slate-500 mb-2">Cliente não encontrado.</p>
                        <button
                          type="button"
                          onClick={enableNewClientMode}
                          className="w-full py-1.5 bg-[#B88A44]/15 text-[#B88A44] hover:bg-[#B88A44]/25 rounded text-[11px] font-bold uppercase tracking-wider transition-colors"
                        >
                          Cadastrar "{formData.client}"
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedClientRecord?.isDependent && (
                  <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/20 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-sky-700 dark:text-sky-300 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs">family_restroom</span>
                      Filho(a) de {selectedClientRecord.parentName || 'Responsável'}
                    </span>
                    <span className="text-slate-500 dark:text-zinc-400">
                      WhatsApp: {selectedClientRecord.effectivePhone || '—'}
                    </span>
                  </div>
                )}

                {selectedClientRecord && !selectedClientRecord.isDependent && !editingAppointmentId && (
                  <div className="mt-2 p-2.5 rounded-lg bg-slate-100/80 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {selectedClientDependents.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                            Agendar para filho:
                          </span>
                          {selectedClientDependents.map((dep) => (
                            <button
                              key={dep.id}
                              type="button"
                              onClick={() => void selectClient(dep)}
                              className="px-2 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/25 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[11px] font-bold transition-colors"
                            >
                              {dep.name}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Agendando para um filho de {selectedClientRecord.name.split(' ')[0]}?
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => setIsAddingChildInline((prev) => !prev)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#B88A44]/15 hover:bg-[#B88A44]/25 text-[#B88A44] text-[10px] font-bold uppercase tracking-wider transition-colors"
                      >
                        <span className="material-symbols-outlined text-xs">person_add</span>
                        {isAddingChildInline ? 'Cancelar' : '+ Adicionar filho'}
                      </button>
                    </div>

                    {isAddingChildInline && (
                      <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            placeholder="Nome do filho(a) *"
                            value={inlineChildName}
                            onChange={(e) => setInlineChildName(e.target.value)}
                            className="w-full bg-white dark:bg-[#1A1A1E] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                          />
                          <input
                            type="date"
                            title="Data de nascimento (opcional)"
                            value={inlineChildBirthday}
                            onChange={(e) => setInlineChildBirthday(e.target.value)}
                            className="w-full bg-white dark:bg-[#1A1A1E] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] text-slate-500 dark:text-zinc-400">
                            Usa o WhatsApp de {selectedClientRecord.name.split(' ')[0]} ({selectedClientRecord.effectivePhone || 'sem telefone'})
                          </span>
                          <button
                            type="button"
                            disabled={isSavingInlineChild || !inlineChildName.trim()}
                            onClick={() => void handleCreateInlineDependent()}
                            className="px-3 py-1.5 rounded-lg bg-[#B88A44] text-zinc-950 text-[11px] font-bold hover:bg-[#B88A44]/90 transition disabled:opacity-50"
                          >
                            {isSavingInlineChild ? 'Salvando...' : 'Salvar e Selecionar Filho'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!isEsteticaApp && chefClubInfo && (
                  <div className="mt-2 bg-amber-500/10 p-2.5 rounded-lg border border-amber-500/20 flex items-center justify-between">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-amber-600 mb-0.5 flex items-center gap-1">
                        <span className="material-symbols-outlined text-sm">workspace_premium</span>
                        Membro Club dos Chefes
                      </label>
                      <p className="text-xs font-bold text-slate-700 dark:text-amber-200">Plano {chefClubInfo.planName}</p>
                      <p className="text-[10px] font-black text-emerald-600 uppercase tracking-wider">
                        {chefClubInfo.status === 'active' ? 'Membro ativo' : 'Assinatura pendente'}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-black text-amber-600 uppercase">Créditos</p>
                      <p className="text-base font-black text-amber-600">{chefClubInfo.credits}</p>
                    </div>
                  </div>
                )}

                {/* Alerta de agendamento duplicado no mesmo dia / Agendamento para terceiro */}
                {sameDayAppointmentForClient && !editingAppointmentId && (
                  <div className="mt-2.5 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 space-y-2 animate-fade-in">
                    <div className="flex items-start gap-2">
                      <span className="material-symbols-outlined text-amber-500 text-sm mt-0.5 shrink-0">warning</span>
                      <div className="text-xs space-y-0.5">
                        <p className="font-bold text-amber-900 dark:text-amber-200">
                          Este cliente já possui agendamento nesta data ({sameDayAppointmentForClient.startTime ? new Date(sameDayAppointmentForClient.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''} com {sameDayAppointmentForClient.staffName}).
                        </p>
                        <p className="text-[11px] text-slate-600 dark:text-zinc-400">
                          Este novo agendamento é para outra pessoa (filho, parente ou amigo)?
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setIsBeneficiaryMode(true)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                          isBeneficiaryMode
                            ? 'bg-[#B88A44] text-zinc-950 shadow-sm'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-zinc-300 hover:bg-slate-300'
                        }`}
                      >
                        Sim, é para dependente/amigo
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsBeneficiaryMode(false);
                          setBeneficiaryName('');
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer ${
                          !isBeneficiaryMode
                            ? 'bg-slate-300 dark:bg-white/20 text-slate-900 dark:text-white font-extrabold'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-zinc-300 hover:bg-slate-300'
                        }`}
                      >
                        Não, é 2º horário do cliente
                      </button>
                    </div>

                    {isBeneficiaryMode && (
                      <div className="pt-1.5 space-y-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#B88A44]">
                          Nome de quem será atendido (ex: Enzo - Filho)
                        </label>
                        <input
                          type="text"
                          placeholder="Informe o nome da pessoa atendida"
                          value={beneficiaryName}
                          onChange={(e) => setBeneficiaryName(e.target.value)}
                          className="w-full bg-white dark:bg-[#1A1A1E] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Profissional (Cards Compactos em Grid 2xN) */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1.5">
                  Profissional
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                  {staffList.map((r) => {
                    const isSelected = formData.staffId === r.id;
                    const roleLabel = getVisibleRoleLabel(r.role);

                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={isComandaLocked}
                        onClick={() => handleInputChange('staffId', r.id)}
                        className={`group relative flex items-center gap-2 p-2 rounded-xl border text-left transition-all ${
                          isSelected
                            ? 'border-[#B88A44] bg-[#B88A44]/15 shadow-xs ring-1 ring-[#B88A44]/50'
                            : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/[0.03] hover:border-slate-300 dark:hover:border-white/20'
                        } ${isComandaLocked ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer active:scale-[0.98]'}`}
                      >
                        <div className="relative shrink-0">
                          {r.avatar ? (
                            <img
                              src={r.avatar}
                              alt={r.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-white/10"
                            />
                          ) : (
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center font-black text-[11px] ${
                                isSelected
                                  ? 'bg-[#B88A44] text-zinc-950'
                                  : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-zinc-300'
                              }`}
                            >
                              {r.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          {isSelected && (
                            <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#B88A44] text-zinc-950 text-[9px] font-black">
                              ✓
                            </span>
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-xs font-bold truncate leading-tight ${
                              isSelected ? 'text-slate-900 dark:text-amber-100 font-extrabold' : 'text-slate-800 dark:text-zinc-200'
                            }`}
                            title={r.name}
                          >
                            {r.name}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400 capitalize truncate mt-0.5">
                            {roleLabel}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Data e Horário de Início */}
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">
                    Data
                  </label>
                  <DatePickerInput
                    value={formData.date}
                    onChange={(e) => handleInputChange('date', e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#121214] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs font-semibold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">
                    Horário
                  </label>
                  <div className="relative">
                    <select
                      value={decimalHoursToMinutes(formData.start) / 60}
                      onChange={(e) => handleInputChange('start', Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#121214] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs font-semibold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none appearance-none"
                    >
                      {(() => {
                        const normalizedStart = decimalHoursToMinutes(formData.start) / 60;
                        const allSlots = selectableTimeSlots.some(
                          (slot) => decimalHoursToMinutes(slot) === decimalHoursToMinutes(normalizedStart),
                        )
                          ? selectableTimeSlots
                          : [...selectableTimeSlots, normalizedStart].sort((a, b) => a - b);
                        const aptsOnDay = appointmentsForModalDate.filter(a => {
                          if (['cancelled', 'canceled', 'no_show'].includes(normalizeAppointmentStatus(a.status))) {
                            return false;
                          }
                          const aptDate = new Date(a.date);
                          const fDate = new Date(formData.date + 'T12:00:00');
                          return aptDate.getFullYear() === fDate.getFullYear() &&
                            aptDate.getMonth() === fDate.getMonth() &&
                            aptDate.getDate() === fDate.getDate() &&
                            a.staffId === formData.staffId &&
                            a.id !== editingAppointmentId;
                        });
                        const activeBlocks = scheduleBlockHistory.filter((block) => block.status === 'active');
                        const blocksOnDay = getBlocksForDate(activeBlocks, formData.date, formData.staffId);
                        const durationMinutes = decimalHoursToMinutes(Number(formData.duration || 0));

                        return allSlots.map(slot => {
                          const slotMin = decimalHoursToMinutes(slot);
                          const slotEndMin = slotMin + durationMinutes;
                          const slotEnd = slotEndMin / 60;
                          const isOccupied = aptsOnDay.some(apt => {
                            const aptStartMin = decimalHoursToMinutes(apt.start);
                            const aptEndMin = aptStartMin + (apt.duration_minutes || decimalHoursToMinutes(apt.duration));
                            return slotMin >= aptStartMin && slotMin < aptEndMin;
                          });
                          const hasDurationConflict = durationMinutes > 0 && aptsOnDay.some(apt => {
                            const aptStartMin = decimalHoursToMinutes(apt.start);
                            const aptEndMin = aptStartMin + (apt.duration_minutes || decimalHoursToMinutes(apt.duration));
                            return slotMin < aptEndMin && slotEndMin > aptStartMin;
                          });
                          const isBlocked = blocksOnDay.some((block) =>
                            blockOverlapsTimeRange(block, slot, slot + 0.01)
                          );
                          const hasBlockDurationConflict = durationMinutes > 0 && blocksOnDay.some((block) =>
                            blockOverlapsTimeRange(block, slot, slotEnd)
                          );
                          const hasInsufficientSpace = !isOccupied && !isBlocked && (hasDurationConflict || hasBlockDurationConflict);
                          const hasConflict = isOccupied || hasDurationConflict;
                          const hasBlock = isBlocked || hasBlockDurationConflict;
                          const isDisabled = hasBlock || (hasConflict && !forceOverbook);
                          const statusLabel = isOccupied
                            ? '(Ocupado)'
                            : isBlocked
                              ? '(Bloqueado)'
                              : hasInsufficientSpace
                                ? '(Sem espaço suficiente)'
                                : '';

                          return (
                            <option key={slotMin} value={slot} disabled={isDisabled} className={hasConflict || hasBlock ? 'text-red-400 bg-red-50 dark:bg-red-900/10' : ''}>
                              {getDecimalTimeLabel(slot)} {statusLabel}
                            </option>
                          );
                        });
                      })()}
                    </select>
                    <span className="material-symbols-outlined absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none">schedule</span>
                  </div>
                </div>
              </div>

              {/* Duração & Término */}
              <div className="rounded-xl border border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Clock size={13} className="text-[#B88A44]" />
                    <label className="block text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300">
                      Duração
                    </label>
                  </div>
                  {nominalServicesDurationMinutes > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const decimal = Math.round((nominalServicesDurationMinutes / 60) * 100) / 100;
                        handleInputChange('duration', decimal);
                      }}
                      className={`text-[10px] font-bold transition flex items-center gap-1 ${
                        Math.round(formData.duration * 60) === nominalServicesDurationMinutes
                          ? 'text-slate-400 dark:text-zinc-500 cursor-default'
                          : 'text-[#B88A44] hover:underline cursor-pointer'
                      }`}
                      title="Restaurar a duração nominal do catálogo"
                    >
                      Restaurar ({nominalServicesDurationMinutes}m)
                    </button>
                  )}
                </div>

                {/* Chips de Duração */}
                <div className="flex flex-wrap gap-1">
                  {SCHEDULE_DURATION_PRESETS.map((preset) => {
                    const currentMinutes = Math.round(Number(formData.duration) * 60);
                    const isSelected = currentMinutes === preset.minutes;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleInputChange('duration', preset.decimalHours)}
                        className={`px-2 py-1 rounded-md text-[11px] font-bold transition-all ${
                          isSelected
                            ? 'bg-[#B88A44] text-zinc-950 font-black shadow-xs'
                            : 'bg-white dark:bg-white/5 border border-slate-200/80 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/10'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                {/* Minutos Customizados & Término Previsto */}
                <div className="grid grid-cols-2 gap-2 pt-1 items-center">
                  <div className="relative">
                    <input
                      type="number"
                      min="0"
                      max="720"
                      step="5"
                      value={Math.round(Number(formData.duration || 0) * 60)}
                      onChange={(e) => {
                        const raw = Number(e.target.value);
                        const val = Number.isFinite(raw) ? Math.max(0, Math.min(720, raw)) : 0;
                        handleInputChange('duration', val === 0 ? 0 : Math.round((val / 60) * 100) / 100);
                      }}
                      className="w-full bg-white dark:bg-[#121214] border border-slate-200 dark:border-white/10 rounded-lg py-1.5 pl-2.5 pr-8 text-xs font-bold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                      min
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg text-xs font-bold text-slate-900 dark:text-zinc-100">
                    <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Término:</span>
                    <span className="font-black text-[#B88A44]">
                      {Number(formData.duration) > 0 ? getDecimalTimeLabel(formData.start + formData.duration) : '00:00'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Encaixe Toggle */}
              {!editingAppointmentId && (
                <button
                  type="button"
                  onClick={() => setForceOverbook((current) => !current)}
                  className={`w-full rounded-xl border p-2.5 text-left transition-all ${
                    forceOverbook
                      ? 'border-[#B88A44] bg-[#B88A44]/15 text-[#B88A44]'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold">
                      <span className="material-symbols-outlined text-sm">event_repeat</span>
                      Encaixe de Horário
                    </span>
                    <span className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                      forceOverbook
                        ? 'border-[#B88A44] bg-[#B88A44] text-zinc-950'
                        : 'border-slate-200 dark:border-white/10 text-slate-400'
                    }`}>
                      {forceOverbook ? 'Ativo' : 'Opcional'}
                    </span>
                  </div>
                </button>
              )}

              {/* Cadeira Cativa (Recorrência) */}
              {!editingAppointmentId && (
                <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-white/[0.02] p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-md bg-[#B88A44]/15 text-[#B88A44] flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-sm">event_repeat</span>
                      </div>
                      <div>
                        <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-900 dark:text-zinc-100">
                          Cadeira Cativa
                        </h4>
                        <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                          Horário fixo recorrente
                        </p>
                      </div>
                    </div>

                    <label className="relative inline-flex items-center cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={!!formData.isRecurring}
                        onChange={(e) => handleInputChange('isRecurring', e.target.checked)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer dark:bg-white/10 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#B88A44]"></div>
                    </label>
                  </div>

                  {formData.isRecurring && (
                    <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wider">Frequência</label>
                        <div className="grid grid-cols-2 gap-1.5">
                          {[
                            { id: 'weekly' as RecurrenceFrequency, label: 'Semanal (7d)' },
                            { id: 'biweekly' as RecurrenceFrequency, label: 'Quinzenal (14d)' },
                            { id: 'monthly' as RecurrenceFrequency, label: 'Mensal (28d)' },
                            { id: 'custom' as RecurrenceFrequency, label: 'Personalizado' },
                          ].map((freq) => (
                            <button
                              key={freq.id}
                              type="button"
                              onClick={() => handleInputChange('recurrenceFrequency', freq.id)}
                              className={`px-2 py-1.5 rounded-lg text-[10px] font-bold border transition-all ${
                                (formData.recurrenceFrequency || 'weekly') === freq.id
                                  ? 'bg-[#B88A44] text-zinc-950 border-[#B88A44] font-black shadow-xs'
                                  : 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:border-slate-300 dark:hover:border-white/20'
                              }`}
                            >
                              {freq.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {formData.recurrenceFrequency === 'custom' && (
                        <div>
                          <label className="block text-[10px] font-bold text-slate-500 mb-1">Repetir a cada (dias)</label>
                          <input
                            type="number"
                            min="1"
                            max="90"
                            value={formData.recurrenceCustomDays || 7}
                            onChange={(e) => handleInputChange('recurrenceCustomDays', Math.max(1, Number(e.target.value) || 1))}
                            className="w-full bg-white dark:bg-[#121214] border border-slate-200 dark:border-white/10 rounded-lg py-1.5 px-2.5 text-xs font-bold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                          />
                        </div>
                      )}

                      <div>
                        <label className="block text-[10px] font-bold text-slate-500 mb-1 uppercase tracking-wider">Sessões</label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[
                            { count: 4, label: '4 sessões' },
                            { count: 8, label: '8 sessões' },
                            { count: 12, label: '12 sessões' },
                          ].map((item) => (
                            <button
                              key={item.count}
                              type="button"
                              onClick={() => handleInputChange('recurrenceOccurrences', item.count)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                                (formData.recurrenceOccurrences || 4) === item.count
                                  ? 'bg-[#B88A44] text-zinc-950 border-[#B88A44] font-black shadow-xs'
                                  : 'bg-white dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300'
                              }`}
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Prévia das datas projetadas */}
                      {(() => {
                        const parsedStart = parseLocalDate(formData.date);
                        const projections = calculateProjectedDates({
                          startDate: parsedStart,
                          frequency: formData.recurrenceFrequency || 'weekly',
                          occurrences: formData.recurrenceOccurrences || 4,
                          customIntervalDays: formData.recurrenceCustomDays || 7,
                          endDate: formData.recurrenceEndDate ? parseLocalDate(formData.recurrenceEndDate) : undefined,
                        });

                        return (
                          <div className="p-2 bg-white dark:bg-black/20 rounded-lg border border-slate-200 dark:border-white/10 space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-bold uppercase text-slate-500 dark:text-zinc-400">
                                Datas Projetadas ({projections.length})
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto custom-scrollbar">
                              {projections.map((p, idx) => {
                                const [year, month, day] = p.date.split('-');
                                const formatted = `${day}/${month}`;
                                return (
                                  <span
                                    key={p.date}
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      idx === 0
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20'
                                        : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20'
                                    }`}
                                  >
                                    {idx === 0 ? '🟢' : '⏳'} {formatted}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Coluna Direita: O Quê & Resumo (7 colunas) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Seleção de Procedimentos / Serviços */}
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                      {servicePluralLabel}
                    </label>
                    <span className="rounded-full bg-[#B88A44]/15 px-2 py-0.5 text-[10px] font-black uppercase text-[#B88A44] border border-[#B88A44]/30">
                      {selectedServices.length} selecionado(s)
                    </span>
                  </div>
                  {selectedServices.length > 0 && (
                    <span className="text-xs font-black text-[#B88A44]">
                      R$ {selectedServicesTotal.toFixed(2)}
                    </span>
                  )}
                </div>

                {/* Campo de Busca de Serviços */}
                <div className="relative mb-2.5">
                  <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-sm">search</span>
                  <input
                    type="text"
                    value={serviceSearchTerm}
                    onChange={(e) => setServiceSearchTerm(e.target.value)}
                    placeholder={`Buscar ${serviceLabelLower}...`}
                    disabled={isComandaLocked}
                    className={`w-full rounded-lg border py-2 pl-8 pr-3 text-xs outline-none ${
                      isComandaLocked
                        ? 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:border-white/5 dark:bg-white/5 dark:text-slate-500'
                        : 'border-slate-200 bg-slate-50 text-slate-900 focus:ring-1 focus:ring-[#B88A44] dark:border-white/10 dark:bg-[#121214] dark:text-zinc-100'
                    }`}
                  />
                </div>

                {/* Grid de Serviços Selecionáveis */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[280px] overflow-y-auto custom-scrollbar pr-1">
                  {servicesList.length === 0 ? (
                    <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.02]">
                      {isEsteticaApp ? 'Ainda não há procedimentos ativos para agendamento.' : 'Nenhum serviço disponível'}
                    </div>
                  ) : filteredServicesForModal.length > 0 ? (
                    filteredServicesForModal.map((service) => {
                      const isSelected = formData.serviceIds.includes(service.id);
                      return (
                        <button
                          key={service.id}
                          type="button"
                          disabled={isComandaLocked}
                          onClick={() => !isComandaLocked && toggleServiceSelection(service)}
                          className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all ${
                            isComandaLocked ? 'cursor-not-allowed opacity-60 ' : 'cursor-pointer hover:border-[#B88A44]/50'
                          } ${
                            isSelected
                              ? 'border-[#B88A44] bg-[#B88A44]/15 text-slate-900 dark:text-zinc-100 shadow-xs ring-1 ring-[#B88A44]/40'
                              : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-200'
                          }`}
                        >
                          <span className={`flex size-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isSelected
                              ? 'border-[#B88A44] bg-[#B88A44] text-zinc-950 font-black'
                              : 'border-slate-300 bg-white dark:border-white/20 dark:bg-transparent'
                          }`}>
                            {isSelected && <span className="material-symbols-outlined text-[12px] font-black">check</span>}
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-bold leading-tight" title={getCatalogDisplayName(service, appSlug)}>
                              {getCatalogDisplayName(service, appSlug)}
                            </span>
                            <span className="block text-[10px] text-slate-500 dark:text-zinc-400 mt-0.5">
                              {service.duration} min • <span className="font-bold text-[#B88A44]">R$ {Number(service.price || 0).toFixed(2)}</span>
                            </span>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-semibold text-slate-500 dark:border-white/10 dark:bg-white/[0.02]">
                      {isEsteticaApp ? 'Nenhum procedimento encontrado' : 'Nenhum serviço encontrado'}
                    </div>
                  )}
                </div>
              </div>

              {/* Observações */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400 mb-1">
                  Observações do Atendimento
                </label>
                <textarea
                  value={formData.notes}
                  onChange={(e) => handleInputChange('notes', e.target.value)}
                  rows={2}
                  placeholder="Instruções especiais ou preferências do cliente..."
                  className="w-full resize-none bg-slate-50 dark:bg-[#121214] border border-slate-200 dark:border-white/10 rounded-lg p-2 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                />
              </div>

              {/* Desconto Prévio do Agendamento */}
              {(() => {
                const discountSummary = calculateAppointmentDiscount(
                  selectedServicesTotal,
                  discountType,
                  discountValueInput,
                );
                const hasPreviewDiscount = discountSummary.discountAmount > 0;
                const appliedByLabel = discountAppliedBy
                  ? (staffList.find(s => s.id === discountAppliedBy)?.name || 'Gestor')
                  : null;
                const appliedAtLabel = discountAppliedAt
                  ? new Date(discountAppliedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                  : null;

                return (
                  <>
                    {canManageAppointmentDiscount ? (
                      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121214] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-300">
                            Desconto prévio (opcional)
                          </label>
                          <div className="inline-flex rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-zinc-900 p-0.5 text-[11px] font-bold">
                            <button
                              type="button"
                              onClick={() => setDiscountType('fixed')}
                              className={`px-2 py-0.5 rounded-md transition ${discountType === 'fixed' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-zinc-400'}`}
                            >
                              R$
                            </button>
                            <button
                              type="button"
                              onClick={() => setDiscountType('percent')}
                              className={`px-2 py-0.5 rounded-md transition ${discountType === 'percent' ? 'bg-white dark:bg-zinc-800 text-slate-900 dark:text-white shadow-sm' : 'text-slate-500 dark:text-zinc-400'}`}
                            >
                              %
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step={discountType === 'percent' ? '1' : '0.01'}
                            max={discountType === 'percent' ? '100' : undefined}
                            value={discountValueInput}
                            onChange={(e) => setDiscountValueInput(e.target.value)}
                            placeholder={discountType === 'percent' ? 'Ex: 10' : 'Ex: 15,00'}
                            aria-label="Valor do desconto prévio"
                            className="w-28 bg-slate-50 dark:bg-[#18181b] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                          />
                          {hasPreviewDiscount && (
                            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              - R$ {discountSummary.discountAmount.toFixed(2).replace('.', ',')}
                            </span>
                          )}
                        </div>
                        {parseDiscountNumber(discountValueInput) > 0 && (
                          <div className="space-y-2">
                            <div>
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 mb-1">
                                Motivo do desconto *
                              </label>
                              <select
                                value={discountReasonPreset}
                                onChange={(e) => {
                                  const nextPreset = e.target.value;
                                  setDiscountReasonPreset(nextPreset);
                                  if (nextPreset !== APPOINTMENT_DISCOUNT_REASON_OTHER && !nextPreset) {
                                    setDiscountReasonDetail('');
                                  }
                                }}
                                aria-label="Motivo do desconto"
                                className="w-full bg-slate-50 dark:bg-[#18181b] border border-amber-400/60 dark:border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-amber-500 outline-none"
                              >
                                <option value="">Selecione o motivo...</option>
                                {APPOINTMENT_DISCOUNT_REASON_PRESETS.map((preset) => (
                                  <option key={preset} value={preset}>
                                    {preset}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {discountReasonPreset === APPOINTMENT_DISCOUNT_REASON_OTHER ? (
                              <input
                                type="text"
                                value={discountReasonDetail}
                                onChange={(e) => setDiscountReasonDetail(e.target.value)}
                                placeholder="Descreva o motivo do desconto *"
                                aria-label="Descrição do motivo do desconto"
                                className="w-full bg-slate-50 dark:bg-[#18181b] border border-amber-400/60 dark:border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-amber-500 outline-none"
                              />
                            ) : discountReasonPreset ? (
                              <input
                                type="text"
                                value={discountReasonDetail}
                                onChange={(e) => setDiscountReasonDetail(e.target.value)}
                                placeholder="Detalhe opcional (ex: pacote mensal)"
                                aria-label="Detalhe opcional do motivo do desconto"
                                className="w-full bg-slate-50 dark:bg-[#18181b] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-zinc-100 focus:ring-1 focus:ring-[#B88A44] outline-none"
                              />
                            ) : null}
                            {!resolvedDiscountReason && (
                              <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                                {discountReasonPreset === APPOINTMENT_DISCOUNT_REASON_OTHER
                                  ? 'Descreva o motivo para salvar o agendamento com desconto.'
                                  : 'Selecione um motivo para salvar o agendamento com desconto.'}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ) : hasPreviewDiscount ? (
                      <div className="rounded-xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-3 text-xs space-y-1">
                        <p className="font-bold text-amber-800 dark:text-amber-300">
                          Desconto prévio aplicado: - R$ {discountSummary.discountAmount.toFixed(2).replace('.', ',')}
                        </p>
                        {resolvedDiscountReason && (
                          <p className="text-slate-700 dark:text-zinc-300">
                            Motivo: <span className="font-semibold">{resolvedDiscountReason}</span>
                          </p>
                        )}
                        {(appliedByLabel || appliedAtLabel) && (
                          <p className="text-[10px] text-slate-500 dark:text-zinc-400">
                            Aplicado por {appliedByLabel || 'Gestor'}{appliedAtLabel ? ` em ${appliedAtLabel}` : ''} · Somente leitura
                          </p>
                        )}
                      </div>
                    ) : null}

                    {/* Card Resumo do Agendamento */}
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.02] p-3 text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400 text-[11px]">
                        <span>Cliente:</span>
                        <span className="font-bold text-slate-900 dark:text-zinc-200 truncate max-w-[200px]">
                          {formData.client || 'A definir'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400 text-[11px]">
                        <span>Profissional:</span>
                        <span className="font-bold text-slate-900 dark:text-zinc-200">
                          {staffList.find(s => s.id === formData.staffId)?.name || 'Não selecionado'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-600 dark:text-zinc-400 text-[11px]">
                        <span>Horário:</span>
                        <span className="font-bold text-slate-900 dark:text-zinc-200">
                          {formData.date} das {getDecimalTimeLabel(formData.start)} às {getDecimalTimeLabel(formData.start + formData.duration)}
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-slate-200 dark:border-white/10 space-y-1">
                        <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-zinc-400">
                          <span>Valor cheio:</span>
                          <span className="font-semibold text-slate-800 dark:text-zinc-200">
                            R$ {discountSummary.grossTotal.toFixed(2).replace('.', ',')}
                          </span>
                        </div>
                        {hasPreviewDiscount && (
                          <div className="flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400">
                            <span>
                              Desconto ({discountType === 'percent' ? `${discountSummary.discountValue}%` : 'R$'}):
                            </span>
                            <span className="font-bold">
                              - R$ {discountSummary.discountAmount.toFixed(2).replace('.', ',')}
                            </span>
                          </div>
                        )}
                        <div className="flex items-center justify-between font-bold pt-0.5">
                          <span className="text-slate-700 dark:text-zinc-300">Total previsto:</span>
                          <span className="text-base font-black text-[#B88A44]">
                            R$ {discountSummary.netTotal.toFixed(2).replace('.', ',')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      </Modal>

      <ScheduleBlockFormModal
        isOpen={isBlockModalOpen}
        onClose={() => {
          setIsBlockModalOpen(false);
          setEditingBlock(null);
        }}
        tenantId={tenantId}
        userId={user?.id || null}
        staffList={staffList}
        mode={isBarberRole ? 'request' : 'manager'}
        lockedStaffId={isBarberRole ? (user?.id || null) : null}
        initialStaffId={blockModalInitialStaffId}
        initialDate={selectedDateKey}
        editingBlock={editingBlock}
        onSaved={async (saved, impacted) => {
          await Promise.all([fetchAppointments(), fetchScheduleBlocks()]);
          if (saved.approval_status === 'pending') {
            setToast({ message: 'Solicitação de folga enviada para aprovação!', type: 'success' });
          } else if (impacted.length > 0 && saved.existing_appointments_action === 'review') {
            setToast({
              message: `Bloqueio salvo! ${impacted.length} agendamento(s) enviados para Pendências de Remarcação.`,
              type: 'info',
            });
          } else {
            setToast({
              message: editingBlock ? 'Bloqueio atualizado com sucesso.' : 'Bloqueio registrado com sucesso.',
              type: 'success',
            });
          }
        }}
      />

      <ScheduleBlockDetailDrawer
        block={selectedBlockForDetail}
        onClose={() => setSelectedBlockForDetail(null)}
        staffName={
          selectedBlockForDetail?.professional_id
            ? staffList.find((s) => s.id === selectedBlockForDetail.professional_id)?.name || 'Profissional'
            : 'Toda a barbearia'
        }
        canManage={!isBarberRole}
        onEdit={handleEditBlock}
        onDelete={handleDeleteBlock}
      />

      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => { setIsDetailModalOpen(false); setSelectedAppointment(null); }}
        title="Resumo do Atendimento"
        maxWidth="md"
      >
        {selectedAppointment && (() => {
          const apt = selectedAppointment;
          const startDate = new Date(apt.startTime);
          const endDate = new Date(startDate.getTime() + apt.duration * 60 * 60 * 1000);
          const staff = staffList.find(s => s.id === apt.staffId);
          const aptMeta = getAppointmentStatusMeta(apt.status, isEsteticaApp);

          return (
            <div className="space-y-5">
              <div className="flex justify-center">
                <span className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-bold ${aptMeta.badge || 'bg-slate-100 text-slate-700'}`}>
                  <span className="material-symbols-outlined text-base">{aptMeta.icon || 'info'}</span>
                  {aptMeta.label || apt.status}
                </span>
              </div>

              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <div className="flex items-center gap-3">
                  <div className="size-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-primary text-2xl">person</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-base font-black text-slate-900 dark:text-white truncate">{apt.client}</p>
                    {apt.clientPhone && (
                      <p className="text-sm text-slate-500 flex items-center gap-1 mt-0.5">
                        <span className="material-symbols-outlined text-sm">phone</span>
                        {apt.clientPhone}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1.5">{serviceLabel}</p>
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-lg">content_cut</span>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{apt.service}</p>
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1.5">Profissional</p>
                  <div className="flex items-center gap-2">
                    {staff?.avatar ? (
                      <img src={staff.avatar} alt={staff.name || 'Avatar do profissional'} className="size-7 rounded-full bg-slate-200 object-cover object-center border border-slate-100 dark:border-slate-600" />
                    ) : (
                      <span className="material-symbols-outlined text-primary text-lg">badge</span>
                    )}
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{staff?.name || apt.staffName || '—'}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Data</p>
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {startDate.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </p>
                </div>
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Horário</p>
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {startDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} — {endDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark text-center">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Duração</p>
                  <p className="text-sm font-black text-slate-900 dark:text-white">
                    {apt.duration >= 1 ? `${Math.floor(apt.duration)}h` : ''}{apt.duration % 1 !== 0 ? ` ${Math.round((apt.duration % 1) * 60)}min` : ''}
                  </p>
                </div>
              </div>

              {apt.notes && (
                <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                  <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1.5">Observações</p>
                  <p className="text-sm text-slate-700 dark:text-slate-300">{apt.notes}</p>
                </div>
              )}

              <div className="pt-4 flex justify-center gap-3 border-t border-slate-100 dark:border-white/5 mt-2 flex-wrap">
                <WhatsAppTemplateDropdown
                  clientName={apt.client}
                  clientPhone={apt.clientPhone}
                  serviceName={apt.service}
                  timeLabel={startDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                  className="flex-1 min-w-[120px]"
                />

                <button
                  onClick={() => handleEditAppointment(apt)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold border border-line bg-card text-ink-soft hover:border-primary/40 hover:text-primary-dark transition-all flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">edit</span>
                  Editar
                </button>

                <button
                  onClick={() => handleNavigateToCheckout(apt)}
                  className="flex-1 min-w-[120px] px-4 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-primary to-primary-dark text-night hover:brightness-105 shadow-lg shadow-primary/20 transition-all flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">point_of_sale</span>
                  {isEsteticaApp ? businessLabels.checkout : 'Checkout'}
                </button>

                <button
                  onClick={() => handleCancelAppointment(apt.id)}
                  className="flex-1 min-w-[120px] px-4 py-2.5 rounded-xl text-sm font-bold border border-red-500 text-red-500 hover:bg-red-500 hover:text-white transition-all flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">delete</span>
                  Cancelar
                </button>

                <button
                  onClick={() => { setIsDetailModalOpen(false); setSelectedAppointment(null); }}
                  className="w-full mt-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 transition-colors"
                >
                  Fechar Revisor
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal isOpen={isDetailDrawerOpen && !!selectedAppointmentDetails} onClose={closeDetailDrawer} title="Detalhes do Agendamento" maxWidth="lg">
        {selectedAppointmentDetails && (
          <div className="space-y-5">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              {selectedAppointmentDetails.isOverdue ? (
                <span className="inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs font-bold uppercase tracking-wider bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300">
                  <span className="material-symbols-outlined text-sm">warning</span>
                  Atrasado
                </span>
              ) : (
                <span className={`inline-flex items-center gap-2 px-3 py-2 rounded-full text-xs font-bold uppercase tracking-wider ${selectedAppointmentDetails.statusBadgeClassName}`}>
                  <span className="material-symbols-outlined text-sm">{selectedAppointmentDetails.statusIcon}</span>
                  {selectedAppointmentDetails.statusLabel}
                </span>
              )}
            </div>

            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400 mb-3">Ações rápidas</p>
              {selectedAppointmentDetails.isRecurring && (
                <div className="mb-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-amber-500 text-lg">event_repeat</span>
                    <div>
                      <p className="text-xs font-black uppercase text-amber-600 dark:text-amber-400">
                        Cadeira Cativa {selectedAppointmentDetails.status === 'confirmed' ? '✅ Confirmada' : '⏳ A Confirmar'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Horário fixo semanal do cliente.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCativaConfirmAppointment({
                        id: selectedAppointmentDetails.id,
                        client: selectedAppointmentDetails.client,
                        clientPhone: selectedAppointmentDetails.clientPhone,
                        service: selectedAppointmentDetails.service,
                        staffName: selectedAppointmentDetails.staffName,
                        date: selectedAppointmentDetails.date || selectedAppointmentDetails.startTime,
                        time: getDecimalTimeLabel(selectedAppointmentDetails.start),
                        status: selectedAppointmentDetails.status,
                      });
                      setIsCativaConfirmModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 text-slate-950 hover:bg-amber-400 transition-all shrink-0"
                  >
                    Gerenciar Semana
                  </button>
                </div>
              )}
              {selectedAppointmentDetails.status === 'no_show' && (() => {
                const noShowUrl = buildNoShowWhatsAppUrl({
                  clientName: selectedAppointmentDetails.client,
                  clientPhone: selectedAppointmentDetails.clientPhone,
                  serviceName: selectedAppointmentDetails.service,
                  timeLabel: getDecimalTimeLabel(selectedAppointmentDetails.start),
                  bookingUrl: buildPublicBookingUrl(tenantSlug || tenant?.slug),
                });
                return (
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/40 bg-rose-50/70 dark:bg-rose-950/20 px-3.5 py-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="material-symbols-outlined text-rose-500 text-lg shrink-0">person_off</span>
                      <span className="text-xs font-bold text-rose-700 dark:text-rose-300 truncate">
                        Cliente marcado como ausente
                      </span>
                    </div>
                    {noShowUrl ? (
                      <a
                        href={noShowUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors shrink-0"
                      >
                        <span className="material-symbols-outlined text-sm">chat</span>
                        Avisar no WhatsApp
                      </a>
                    ) : (
                      <span className="text-[11px] text-rose-500/80 shrink-0">Sem telefone válido</span>
                    )}
                  </div>
                );
              })()}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button onClick={() => { if (selectedAppointmentDetails) handleEditAppointment(selectedAppointmentDetails); }} className="px-3 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold">Editar</button>
                <button onClick={() => { if (selectedAppointmentDetails) handleAppointmentStatusChange(selectedAppointmentDetails, 'confirmed', 'Confirmado'); }} className="px-3 py-3 rounded-xl bg-sched-confirmed/15 text-sched-confirmed-strong text-sm font-bold hover:bg-sched-confirmed/25 transition-colors">Confirmar</button>
                <button onClick={() => { if (selectedAppointmentDetails) handleAppointmentStatusChange(selectedAppointmentDetails, 'in_progress', 'Atendimento iniciado'); }} className="px-3 py-3 rounded-xl bg-sched-in-progress/15 text-sched-in-progress-strong text-sm font-bold hover:bg-sched-in-progress/25 transition-colors">Iniciar</button>
                <button onClick={() => { if (selectedAppointmentDetails) handleAppointmentStatusChange(selectedAppointmentDetails, 'completed', 'Atendimento finalizado'); }} className="px-3 py-3 rounded-xl bg-emerald-50 text-emerald-600 text-sm font-bold">Finalizar</button>
                {selectedAppointmentDetails.status !== 'completed' && selectedAppointmentDetails.status !== 'cancelled' && selectedAppointmentDetails.status !== 'no_show' && (
                  <button
                    onClick={() => { if (selectedAppointmentDetails) handleAppointmentStatusChange(selectedAppointmentDetails, 'no_show', 'Marcado como ausente'); }}
                    className="px-3 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-300 text-sm font-bold hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors"
                  >
                    Ausente
                  </button>
                )}
                <WhatsAppTemplateDropdown
                  clientName={selectedAppointmentDetails.client}
                  clientPhone={selectedAppointmentDetails.clientPhone}
                  serviceName={selectedAppointmentDetails.service}
                  timeLabel={getDecimalTimeLabel(selectedAppointmentDetails.start)}
                  buttonClassName="w-full px-3 py-3 rounded-xl text-sm"
                />
                <button onClick={() => { if (selectedAppointmentDetails) handleOpenClient(selectedAppointmentDetails); }} className="px-3 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold">Cliente</button>
                {selectedAppointmentDetails.status !== 'completed' && selectedAppointmentDetails.status !== 'cancelled' && selectedAppointmentDetails.status !== 'no_show' && (
                  <button
                    onClick={() => {
                      if (selectedAppointmentDetails) {
                        const target = selectedAppointmentDetails;
                        closeDetailDrawer();
                        void handleQuickCheckoutFromSchedule(target);
                      }
                    }}
                    className="px-3 py-3 rounded-xl bg-amber-400/20 text-amber-700 dark:text-amber-300 text-sm font-bold inline-flex items-center justify-center gap-1"
                  >
                    <span className="material-symbols-outlined text-base">bolt</span>
                    Fechar Rápido
                  </button>
                )}
                <button onClick={() => { if (selectedAppointmentDetails) handleOpenComanda(selectedAppointmentDetails); }} className="px-3 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold">{orderLabel}</button>
                <button onClick={() => { if (selectedAppointmentDetails) openCancelModal(selectedAppointmentDetails); }} className="px-3 py-3 rounded-xl border border-red-500 text-red-500 text-sm font-bold">Cancelar</button>
              </div>
            </div>

            {isManagementRole && selectedAppointmentDetails.status === 'completed' && (
              <div>
                <button
                  onClick={() => { if (selectedAppointmentDetails) openCorrectionModal(selectedAppointmentDetails); }}
                  className="w-full px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-400 text-sm font-bold hover:bg-amber-100 dark:hover:bg-amber-500/20 transition-colors inline-flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-lg">edit_calendar</span>
                  Corrigir Atendimento
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Horário</p>
                <p className="text-sm font-black text-slate-900 dark:text-white">{getDecimalTimeLabel(selectedAppointmentDetails.start)} - {getAppointmentEndLabel(selectedAppointmentDetails)}</p>
              </div>
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Data</p>
                <p className="text-sm font-black text-slate-900 dark:text-white">{new Date(selectedAppointmentDetails.startTime).toLocaleDateString('pt-BR')}</p>
              </div>
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Cliente</p>
                <p className="text-sm font-black text-slate-900 dark:text-white">{selectedAppointmentDetails.client}</p>
                {selectedAppointmentDetails.clientPhone && (
                  <p className="text-xs text-slate-500 mt-0.5">{selectedAppointmentDetails.clientPhone}</p>
                )}
              </div>
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">{serviceLabel}</p>
                <p className="text-sm font-black text-slate-900 dark:text-white">{selectedAppointmentDetails.service}</p>
              </div>
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Status do Atendimento</p>
                <p className="text-sm font-black text-slate-900 dark:text-white">
                  {selectedAppointmentDetails.status === 'in_progress' ? 'Iniciado' : selectedAppointmentDetails.isOverdue ? 'Atrasado' : selectedAppointmentDetails.statusLabel}
                </p>
                {selectedAppointmentDetails.attendedAt && (
                  <p className="text-xs text-slate-500 mt-1">
                    Atendido em {new Date(selectedAppointmentDetails.attendedAt).toLocaleString('pt-BR')}
                  </p>
                )}
              </div>
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Status da Comanda</p>
                {(() => {
                  const comandaDisplay = getComandaStatusDisplay(selectedAppointmentDetails.comandaStatus, isEsteticaApp);
                  const isBlockedComanda = selectedAppointmentDetails.comandaStatus === 'blocked';
                  return (
                    <>
                      <p className={`text-sm font-black ${comandaDisplay.toneClassName}`}>
                        {isBlockedComanda ? 'Aguardando atendimento (bloqueada)' : comandaDisplay.label}
                        {selectedAppointmentDetails.isAwaitingCheckout ? ' — Aguardando Caixa' : ''}
                      </p>
                      {isBlockedComanda && (
                        <p className="text-xs text-slate-500 dark:text-stone-400 mt-1 leading-snug">
                          Clique em <strong>Iniciar</strong> ou <strong>Fechar Rápido</strong> para liberar a comanda no caixa.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            {selectedAppointmentDetails.notes && (
              <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
                <p className="text-[10px] font-bold uppercase text-slate-400 tracking-wider mb-1">Observações</p>
                <p className="text-sm text-slate-700 dark:text-slate-300">{selectedAppointmentDetails.notes}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal
        isOpen={!!correctionAppointment}
        onClose={() => { if (!correctionBusy) { setCorrectionAppointment(null); setCorrectionError(null); } }}
        title="Corrigir Atendimento"
        maxWidth="md"
        footer={
          <div className="flex items-center justify-end gap-3 w-full">
            <button
              onClick={() => { if (!correctionBusy) { setCorrectionAppointment(null); setCorrectionError(null); } }}
              disabled={correctionBusy}
              className="px-4 py-2.5 rounded-xl text-sm font-bold bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-white/15 transition-colors disabled:opacity-50"
            >
              Voltar
            </button>
            <button
              onClick={() => void submitAttendanceCorrection()}
              disabled={correctionBusy}
              className="px-4 py-2.5 rounded-xl text-sm font-bold bg-amber-500 text-white hover:bg-amber-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {correctionBusy ? 'Salvando...' : 'Confirmar Correção'}
            </button>
          </div>
        }
      >
        {correctionAppointment && (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-white/5 rounded-xl p-4 border border-slate-100 dark:border-border-dark">
              <p className="text-sm font-black text-slate-900 dark:text-white">{correctionAppointment.client}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {correctionAppointment.service} com {correctionAppointment.staffName || 'profissional não informado'}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {new Date(correctionAppointment.startTime).toLocaleDateString('pt-BR')} às {getDecimalTimeLabel(correctionAppointment.start)}
              </p>
              {correctionAppointment.attendedAt && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Atendido em {new Date(correctionAppointment.attendedAt).toLocaleString('pt-BR')}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 dark:text-slate-300">Nova data e hora do atendimento</label>
              <input
                type="datetime-local"
                value={correctionDatetime}
                onChange={(e) => setCorrectionDatetime(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 focus:border-transparent"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 dark:text-slate-300">
                Motivo da correção <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={correctionMotivo}
                onChange={(e) => setCorrectionMotivo(e.target.value)}
                placeholder="Descreva o motivo da correção"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-amber-500 focus:border-transparent"
              />
            </div>

            {correctionError && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30">
                <p className="text-xs font-bold text-red-700 dark:text-red-400">{correctionError}</p>
              </div>
            )}
          </div>
        )}
      </Modal>

      {showCancelModal && appointmentToCancel && createPortal(
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => setShowCancelModal(false)} />
          <div ref={cancelModalRef} className="relative z-10 bg-white dark:bg-surface-dark rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-slate-200 dark:border-border-dark">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Cancelar Agendamento</h3>
              <p className="text-sm text-slate-500 mt-1">Cliente: <span className="font-semibold">{appointmentToCancel.client}</span></p>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-bold text-slate-700 dark:text-slate-300">Motivo do cancelamento</label>
              <select
                value={cancellationType}
                onChange={(e) => {
                  setCancellationType(e.target.value);
                  setCancelReason(e.target.value === 'other' ? '' : e.target.value);
                }}
                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-red-500 focus:border-transparent"
              >
                <option value="">Selecione um motivo</option>
                <option value="client_cancelled">Cliente cancelou</option>
                <option value="no_show">Não compareceu</option>
                <option value="rescheduled">Reagendado</option>
                <option value="registration_error">Erro de cadastro</option>
                <option value="test">Teste interno</option>
                <option value="other">Outro</option>
              </select>
            </div>

            {cancellationType === 'registration_error' && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-xs text-amber-800 font-medium">
                  ⚠️ Este agendamento será <strong>ocultado da agenda operacional</strong>. Use esta opção quando o agendamento foi criado por engano ou com dados incorretos.
                </p>
              </div>
            )}

            {cancellationType === 'test' && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                <p className="text-xs text-amber-800 font-medium">
                  ⚠️ Este agendamento será <strong>ocultado da agenda operacional</strong>. Use esta opção para agendamentos de teste interno que não devem aparecer na operação.
                </p>
              </div>
            )}

            {cancellationType === 'other' && (
              <div className="space-y-2">
                <label className="text-sm font-bold text-slate-700 dark:text-slate-300">Justificativa</label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Descreva o motivo..."
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-red-500 focus:border-transparent"
                />
              </div>
            )}

            {/* Frente 1.H: Alerta preventivo e escolha de ação contábil se houver produtos avulsos */}
            {cancelComandaEvaluation?.reason === 'has_products' && (
              <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-2 text-left">
                <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400 font-bold text-sm">
                  <span className="material-symbols-outlined text-base">inventory_2</span>
                  <span>Produtos adicionados no balcão</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {cancelComandaEvaluation.message}
                </p>
                <div className="pt-1 flex flex-col gap-2">
                  <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="radio"
                      name="retailCancelAction"
                      checked={retailActionChoice === 'discard_all'}
                      onChange={() => setRetailActionChoice('discard_all')}
                      className="mt-0.5 text-red-500 focus:ring-red-500"
                    />
                    <span>Cancelar comanda inteira e descartar itens</span>
                  </label>
                  <label className="flex items-start gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="radio"
                      name="retailCancelAction"
                      checked={retailActionChoice === 'retain_retail'}
                      onChange={() => setRetailActionChoice('retain_retail')}
                      className="mt-0.5 text-primary focus:ring-primary"
                    />
                    <span>Manter comanda aberta no balcão apenas com os produtos</span>
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => setShowCancelModal(false)}
                className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
              >
                Voltar
              </button>
              <button
                onClick={() => confirmCancelAppointment()}
                disabled={!cancellationType || (cancellationType === 'other' && !cancelReason.trim())}
                className="px-4 py-3 rounded-xl bg-red-500 text-white text-sm font-bold hover:bg-red-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Confirmar Cancelamento
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {showPaymentDecisionModal && appointmentToCancel && createPortal(
        <div className="fixed inset-0 z-[210] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[1px]" onClick={() => setShowPaymentDecisionModal(false)} />
          <div className="relative z-10 bg-white dark:bg-surface-dark rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4 border border-slate-200 dark:border-border-dark">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Pagamento detectado</h3>
              <p className="text-sm text-slate-500 mt-1">
                O agendamento de <span className="font-semibold">{appointmentToCancel.client}</span> possui comanda(s)
                com pagamento válido. Escolha como tratar o pagamento antes de cancelar.
              </p>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-800 font-medium">
                ⚠️ <strong>Remarcar</strong> mantém a comanda aberta e o pagamento preservado (recomendado se o
                cliente vai voltar). <strong>Estornar</strong> reverte o pagamento (crédito interno) e cancela a
                comanda.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={() => setShowPaymentDecisionModal(false)}
                className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
              >
                Voltar
              </button>
              <button
                onClick={() => void confirmCancelAppointment('estornar')}
                className="px-4 py-3 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 transition-colors"
              >
                Estornar
              </button>
              <button
                onClick={() => void confirmCancelAppointment('remarcar')}
                className="px-4 py-3 rounded-xl bg-primary hover:bg-primary-dark text-night text-sm font-black transition-colors col-span-2 shadow-xs"
              >
                Remarcar (manter pagamento)
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {confirmIntent && (
        <Modal
          isOpen={!!confirmIntent}
          onClose={handleCloseConfirmDialog}
          title={
            confirmIntent.type === 'deleteBlock'
              ? 'Remover bloqueio'
              : confirmIntent.type === 'saveImpactedBlock'
                ? 'Confirmar bloqueio'
                : `${confirmIntent.confirmationLabel} atendimento`
          }
          maxWidth="sm"
          footer={
            <>
              <button
                type="button"
                onClick={handleCancelConfirmDialog}
                disabled={confirmBusy}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmAction()}
                disabled={confirmBusy}
                className={`rounded-xl px-4 py-2.5 text-sm font-bold shadow-lg transition disabled:cursor-not-allowed disabled:opacity-60 ${
                  confirmIntent.type === 'deleteBlock'
                    ? 'bg-red-500 text-white shadow-red-500/20 hover:bg-red-600'
                    : confirmIntent.type === 'saveImpactedBlock'
                      ? 'bg-amber-500 text-white shadow-amber-500/20 hover:bg-amber-600'
                      : 'bg-primary text-night font-black shadow-[0_8px_20px_rgba(217,154,43,0.25)] hover:bg-primary-dark'
                }`}
              >
                {confirmBusy
                  ? 'Processando...'
                  : confirmIntent.type === 'deleteBlock'
                    ? 'Remover bloqueio'
                    : confirmIntent.type === 'saveImpactedBlock'
                      ? 'Confirmar bloqueio'
                      : 'Atualizar status'}
              </button>
            </>
          }
        >
          <div className="space-y-4">
            <div className={`flex items-start gap-3 rounded-2xl border p-4 ${
              confirmIntent.type === 'deleteBlock'
                ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-100'
                : confirmIntent.type === 'saveImpactedBlock'
                  ? 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100'
                  : 'border-primary/25 bg-primary/10 text-ink dark:border-primary/20 dark:bg-primary/10 dark:text-primary-dark'
            }`}>
              <span className="material-symbols-outlined mt-0.5 text-2xl">
                {confirmIntent.type === 'deleteBlock'
                  ? 'event_busy'
                  : confirmIntent.type === 'saveImpactedBlock'
                    ? 'event_repeat'
                    : 'task_alt'}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-black">
                  {confirmIntent.type === 'deleteBlock'
                    ? 'Este bloqueio sairá da agenda operacional.'
                    : confirmIntent.type === 'saveImpactedBlock'
                      ? `${confirmIntent.impacted.length} agendamento(s) serão impactados.`
                      : 'O status deste agendamento será atualizado.'}
                </p>
                <p className="mt-1 text-xs font-semibold opacity-80">
                  {confirmIntent.type === 'deleteBlock'
                    ? 'Agendamentos já criados não serão alterados por esta ação.'
                    : confirmIntent.type === 'saveImpactedBlock'
                      ? 'Revise a lista exibida no formulário antes de confirmar o bloqueio.'
                      : 'Use esta ação quando a equipe já confirmou a etapa no atendimento.'}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm dark:border-border-dark dark:bg-white/5">
              {confirmIntent.type === 'deleteBlock' && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Bloqueio</p>
                  <p className="mt-1 font-bold text-slate-900 dark:text-white">{confirmIntent.block.reason || 'Agenda fechada'}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {confirmIntent.block.start_date} até {confirmIntent.block.end_date}
                  </p>
                </div>
              )}

              {confirmIntent.type === 'saveImpactedBlock' && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Impacto</p>
                  <p className="mt-1 font-bold text-slate-900 dark:text-white">
                    {confirmIntent.impacted.length} atendimento(s) dentro do período selecionado
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    A ação para agendamentos existentes continuará seguindo a opção escolhida no formulário.
                  </p>
                </div>
              )}

              {confirmIntent.type === 'statusChange' && (
                <div>
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Atendimento</p>
                  <p className="mt-1 font-bold text-slate-900 dark:text-white">{confirmIntent.appointment.client}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {confirmIntent.appointment.service} com {confirmIntent.appointment.staffName || 'profissional não informado'} às {getDecimalTimeLabel(confirmIntent.appointment.start)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {toast && <Toast message={toast.message} type={toast.type} action={toast.action} onClose={() => setToast(null)} />}

      <QuickWalkInModal
        isOpen={showQuickWalkInModal}
        onClose={() => {
          setShowQuickWalkInModal(false);
          setCockpitWalkInPrefill(null);
        }}
        staffList={staffList}
        servicesList={servicesList.map((s) => ({ ...s, price: s.price ?? 0 }))}
        clientsList={clientsList}
        defaultStaffId={selectedQueueStaffId !== 'all' ? selectedQueueStaffId : currentUserStaff?.id || staffList[0]?.id}
        prefillClient={cockpitWalkInPrefill}
        onSubmitWalkIn={handleQuickWalkIn}
        isSubmitting={isWalkInSubmitting}
      />

      <ScheduleClientSearchModal
        isOpen={isClientSearchOpen}
        onClose={() => setIsClientSearchOpen(false)}
        tenantId={tenantId ?? null}
        onOpenClientProfile={(client) => setCockpitProfileClient(client)}
        onOpenAppointment={handleOpenAppointmentFromCockpit}
        onNavigateFullClient={(client) => navigate('/clients', { state: { openClientId: client.id } })}
      />

      {cockpitProfileClient && (
        <ClientProfile360Drawer
          isOpen={Boolean(cockpitProfileClient)}
          onClose={() => setCockpitProfileClient(null)}
          client={cockpitProfileClient}
          onClientUpdated={(updated) => {
            setCockpitProfileClient(updated);
            setClientsList((prev) => prev.map((c) => (c.id === updated.id ? { ...c, name: updated.name, phone: updated.phone } : c)));
          }}
          chefClub={null}
          openComandas={[]}
          openComandasCount={0}
          openComandasLoading={false}
          upcomingAppointments={[]}
          upcomingLoading={false}
          preferredBarber={null}
          visitsCount={0}
          averageTicket={0}
          staffOptions={staffList.map((s) => ({ id: s.id, name: s.name, avatar: s.avatar ?? null }))}
          tenantId={tenantId ?? null}
          currentUserId={user?.id ?? null}
          orderLabel={orderLabel}
          orderLabelLower={orderLabel.toLowerCase()}
          orderPluralLower={`${orderLabel.toLowerCase()}s`}
          serviceLabel={serviceLabel}
          isEsteticaApp={isEsteticaApp}
          onToast={(t) => setToast({ message: t.message, type: t.type === 'warning' ? 'info' : t.type })}
          onOpenComanda={(comandaId) => navigate(`/checkout/${comandaId}`)}
          onBookAppointment={(params) => {
            setCockpitProfileClient(null);
            handleScheduleNewFromCockpit({
              client: cockpitProfileClient,
              name: params?.clientName || cockpitProfileClient?.name || '',
              phone: params?.clientPhone || cockpitProfileClient?.phone || '',
            });
          }}
        />
      )}

      {showOverbookModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => { setShowOverbookModal(false); setOverbookConflicts([]); setForceOverbook(false); }} />
          <div ref={overbookModalRef} className="relative bg-white dark:bg-surface-dark rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">Conflito de Horário</h3>
              <p className="text-sm text-slate-500 mt-1">Horários já ocupados pelo profissional:</p>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {overbookConflicts.map((apt) => (
                <div key={apt.id} className="p-3 bg-slate-50 dark:bg-white/5 rounded-lg border border-slate-200 dark:border-white/10">
                  <p className="text-sm font-semibold text-slate-700 dark:text-white">{apt.client}</p>
                  <p className="text-xs text-slate-500">
                    {apt.service} • {Math.floor(apt.start)}:{String(Math.round((apt.start % 1) * 60)).padStart(2, '0')} - {Math.floor(apt.start + apt.duration)}:{String(Math.round(((apt.start + apt.duration) % 1) * 60)).padStart(2, '0')}
                  </p>
                </div>
              ))}
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
              <p className="text-xs text-amber-800 font-medium">
                ⚠️ Criar como <strong>encaixe</strong> significa sobrepor horários. Confirme que o profissional(atendimento) está ciente.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => { setShowOverbookModal(false); setOverbookConflicts([]); setForceOverbook(false); }}
                className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-white/5 text-sm font-bold hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => {
                  setForceOverbook(true);
                  setShowOverbookModal(false);
                  setOverbookConflicts([]);
                  handleSave({ preventLock: true, forceOverbookOverride: true });
                }}
                className="px-4 py-3 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 transition-colors"
              >
                Criar como Encaixe
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingFixedOverrideCandidates && pendingFixedOverrideCandidates.length > 0 && (
        <Modal
          isOpen={true}
          onClose={() => {
            setPendingFixedOverrideCandidates(null);
            setPendingFixedIdsToReleaseOnSave([]);
          }}
          title="Liberar Horário Fixo Pendente?"
          maxWidth="md"
          footer={
            <div className="flex items-center justify-end gap-2 w-full">
              <button
                type="button"
                onClick={() => {
                  setPendingFixedOverrideCandidates(null);
                  setPendingFixedIdsToReleaseOnSave([]);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const ids = pendingFixedOverrideCandidates.map((c) => c.id);
                  setPendingFixedIdsToReleaseOnSave(ids);
                  setPendingFixedOverrideCandidates(null);
                  handleSave({ preventLock: true, forceOverbookOverride: true });
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black hover:bg-amber-400"
              >
                Confirmar venda e liberar fixo
              </button>
            </div>
          }
        >
          <p className="text-sm text-slate-700 dark:text-slate-200">
            Existe horário fixo ainda pendente de confirmação para{' '}
            <strong>{pendingFixedOverrideCandidates.map((c) => c.client).join(', ')}</strong> neste horário.
          </p>
          <p className="text-xs text-slate-500 mt-2">
            Ao confirmar a venda definitiva, o fixo pendente desta semana será liberado automaticamente, mantendo a recorrência das próximas semanas.
          </p>
        </Modal>
      )}

      <WaitlistModal
        isOpen={isWaitlistModalOpen}
        onClose={() => setIsWaitlistModalOpen(false)}
        tenantId={tenantId || ''}
        selectedDate={getDateInputValue(selectedDate)}
        clients={clientsList.map((c) => ({ id: c.id, name: c.name, phone: c.phone || null }))}
        staffList={staffList.map((s) => ({ id: s.id, name: s.name }))}
        services={servicesList.map((s) => ({ id: s.id, name: s.name }))}
        onWaitlistUpdated={refreshWaitlistCount}
      />

      {isBookingQrModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="QR Code de Agendamento Online"
        >
          <div className="w-full max-w-2xl bg-white dark:bg-card-dark border border-slate-200 dark:border-border-dark rounded-2xl p-6 shadow-2xl">
            <BookingQrCodePanel
              tenantSlug={tenantSlug || tenant?.slug || 'sua-barbearia'}
              shopDisplayName={tenant?.name || 'Barbearia'}
              staffOptions={staffList.map((s) => ({ id: s.id, name: s.name, role: s.role }))}
              variant="modal"
              onCloseModal={() => setIsBookingQrModalOpen(false)}
            />
          </div>
        </div>
      )}

      <RecurringConfirmModal
        isOpen={isCativaConfirmModalOpen}
        onClose={() => {
          setIsCativaConfirmModalOpen(false);
          setCativaConfirmAppointment(null);
        }}
        appointment={cativaConfirmAppointment}
        onConfirmAppointment={async (appointmentId) => {
          const success = await recurringScheduleService.confirmCativaAppointment(tenantId || '', appointmentId, appSlug as any);
          if (success) {
            setAppointments((prev) =>
              prev.map((a) => (a.id === appointmentId ? { ...a, status: 'confirmed', color: statusColors['confirmed'] || a.color } : a))
            );
            setToast({
              message: 'Cadeira Cativa confirmada com sucesso para esta semana!',
              type: 'success',
            });
            fetchAppointments();
          } else {
            setToast({ message: 'Erro ao confirmar Cadeira Cativa.', type: 'error' });
          }
        }}
        onReleaseAppointment={async (appointmentId) => {
          const success = await recurringScheduleService.releaseCativaAppointment(tenantId || '', appointmentId, 'Pulado pelo cliente nesta semana', appSlug as any);
          if (success) {
            setAppointments((prev) =>
              prev.map((a) => (a.id === appointmentId ? { ...a, status: 'cancelled', color: statusColors['cancelled'] || a.color } : a))
            );
            setToast({
              message: 'Horário liberado apenas nesta semana. Próximas semanas mantidas!',
              type: 'info',
            });
            fetchAppointments();
          } else {
            setToast({ message: 'Erro ao liberar horário.', type: 'error' });
          }
        }}
        onRescheduleAppointment={(info) => {
          const sourceApt = appointments.find((a) => a.id === info.id);
          const matchedService = servicesList.find(
            (s) => s.id === sourceApt?.serviceId || s.name === info.service
          );
          setReschedulingPendingFixedId(info.id);
          setEditingAppointmentId(null);
          setEditingComandaStatus(null);
          resetAppointmentDiscountState();
          setFormData((prev) => ({
            ...prev,
            client: info.client,
            clientPhone: info.clientPhone || '',
            staffId: sourceApt?.staffId || prev.staffId,
            service: matchedService?.name || info.service || '',
            serviceIds: matchedService ? [matchedService.id] : [],
            duration: matchedService ? Number(matchedService.duration) / 60 : prev.duration,
            isRecurring: false,
            notes: 'Remarcado de horário fixo',
          }));
          setIsModalOpen(true);
        }}
      />

      <FixedSchedulesDrawer
        isOpen={isFixedSchedulesDrawerOpen}
        onClose={() => setIsFixedSchedulesDrawerOpen(false)}
        tenantId={tenantId}
        userRole={accessRole}
        currentUserStaffId={currentUserStaff?.id || null}
        clients={clientsList}
        staffList={staffList.map((s) => ({ id: s.id, name: s.name }))}
        servicesList={servicesList.map((s) => ({
          id: s.id,
          name: s.name,
          price: Number(s.price ?? 0),
          duration: s.duration,
        }))}
        appointments={appointments.map((a) => ({
          id: a.id,
          client_id: a.clientId || null,
          staff_id: a.staffId || null,
          start_time: a.startTime || a.date,
          duration: a.duration_minutes || Math.round(a.duration * 60),
          status: a.status,
          is_recurring: a.isRecurring,
        }))}
        scheduleBlocks={scheduleBlocks.map((b) => ({
          id: b.id,
          professional_id: b.professional_id || null,
          start_date: b.start_date,
          end_date: b.end_date,
          block_type: b.block_type,
          start_time: b.start_time || null,
          end_time: b.end_time || null,
          category: b.category || null,
          reason: b.reason || null,
          status: b.status,
        }))}
        onClientsChanged={(updatedClient) => {
          setClientsList((prev) =>
            prev.map((c) => (c.id === updatedClient.id ? { ...c, ...updatedClient } : c))
          );
        }}
        onAppointmentsChanged={fetchAppointments}
        onToast={(t) => setToast(t)}
      />

      {/* Modal A (ADR-059): Express 1-Toque direto da Agenda */}
      <QuickCheckoutModal
        isOpen={quickCheckoutOpen}
        onClose={() => setQuickCheckoutOpen(false)}
        comanda={quickCheckoutComanda}
        tenantId={tenantId || ''}
        userId={user?.id || null}
        userRole={accessRole}
        isSuperAdmin={canAccessSuperAdmin}
        appSlug={appSlug || 'barber'}
        schema="barber"
        catalogItems={quickCatalogItems}
        onSuccess={(comandaId, method) => {
          setToast({
            message: `${orderLabel} #${comandaId.slice(0, 8)} liquidada (${method.toUpperCase()})!`,
            type: 'success',
          });
          void fetchAppointments();
        }}
        onOpenChairQrCode={() => setChairCheckoutOpen(true)}
        onOpenFullPdv={(comandaId) => navigate(`/checkout/${comandaId}`)}
      />

      <ChairSelfCheckoutModal
        isOpen={chairCheckoutOpen}
        onClose={() => setChairCheckoutOpen(false)}
        comanda={
          quickCheckoutComanda
            ? {
                id: quickCheckoutComanda.id,
                total: quickCheckoutComanda.total,
                client_name: quickCheckoutComanda.client_name,
              }
            : null
        }
        tenantId={tenantId || ''}
        tenantName={tenant?.name || 'SMG BARBER'}
        onSuccess={(comandaId) => {
          setToast({
            message: `Pagamento recebido na cadeira! ${orderLabel} #${comandaId.slice(0, 8)} liquidada.`,
            type: 'success',
          });
          void fetchAppointments();
        }}
      />

      {/* Modal B (ADR-059): Lançamento & Baixa Simultânea (Fim de Dia / Retroativo / Lote) */}
      <QuickRegisterAndSettleModal
        isOpen={showQuickRegisterModal}
        onClose={() => {
          setShowQuickRegisterModal(false);
          setQuickRegisterPrefillClient(null);
        }}
        tenantId={tenantId || ''}
        userId={user?.id || null}
        userRole={accessRole}
        isSuperAdmin={canAccessSuperAdmin}
        appSlug={appSlug || 'barber'}
        schema="barber"
        staffList={staffList.map((s) => ({ id: s.id, name: s.name, role: s.role }))}
        servicesList={servicesList.map((s) => ({
          id: s.id,
          name: s.name,
          price: Number(s.price ?? 0),
          duration: s.duration,
        }))}
        productsList={productsList}
        clientsList={clientsList}
        defaultStaffId={
          selectedQueueStaffId !== 'all'
            ? selectedQueueStaffId
            : currentUserStaff?.id || staffList[0]?.id
        }
        initialClient={quickRegisterPrefillClient}
        onClientCreated={(created) => {
          setClientsList((prev) => [
            ...prev,
            {
              id: created.id,
              name: created.name,
              phone: created.phone,
              email: '',
              last_visit: '',
              last_service: '',
              total_spent: 0,
              status: 'active',
              avatar: '',
              birthday: '',
            } as DBClient,
          ]);
        }}
        onSuccess={(result) => {
          setToast({
            message: `Lançado e liquidado: ${result.clientName} (${result.paymentLabel})!`,
            type: 'success',
          });
          void fetchAppointments();
        }}
      />
    </div >
  );
};

export default Schedule;
