import {
  appointmentDotColors,
  normalizeAppointmentStatus,
} from '../../shared/status/appointment';
import type {
  ExistingAppointmentsAction,
  ScheduleBlock,
  ScheduleBlockInput,
} from '../../services/scheduleBlocksApi';
import type { RecurrenceFrequency } from '../../src/utils/recurringSchedule';
import type { DayWorkingHours, StaffDayKey, StaffWorkingHours } from '../../domain/staff/types';

export interface DBStaff {
  id: string;
  name: string;
  role: string;
  avatar: string;
  commission_rate?: number | string | null;
  working_hours?: StaffWorkingHours;
}

export interface DBService {
  id: string;
  name: string;
  duration: number;
  buffer?: number;
  price?: number;
}

export interface DBClient {
  id: string;
  name: string;
  phone: string;
  parent_client_id?: string | null;
  is_shared_phone?: boolean | null;
}

export interface CalendarAppointment {
  id: string;
  clientId?: string | null;
  staffId: string;
  serviceId?: string | null;
  start: number;
  duration: number;
  client: string;
  service: string;
  status: string;
  color: string;
  staffName: string;
  clientPhone: string;
  price: number;
  startTime: string;
  notes: string;
  date: string;
  source?: string | null;
  channel?: string | null;
  isOverbooked?: boolean;
  isRecurring?: boolean;
  attendedAt?: string | null;
  attendedAtSource?: string | null;
  duration_minutes?: number;
}

export type DisplayMode = 'calendar' | 'list' | 'chair';
export type ListPeriod = 'today' | 'tomorrow' | 'week' | 'month' | 'custom';
export type QuickChip = 'all' | 'today' | 'pending' | 'confirmed' | 'in_progress' | 'overdue' | 'without_comanda';

export const SCHEDULE_START_HOUR = 7;
export const SCHEDULE_END_HOUR = 24;
export const SCHEDULE_SLOT_DURATION = 0.5;
export const SCHEDULE_GRID_SLOT_MINUTES = 10;
export const SCHEDULE_SELECT_SLOT_MINUTES = 5;
export const SCHEDULE_TOTAL_HOURS = SCHEDULE_END_HOUR - SCHEDULE_START_HOUR;

export const buildSelectableTimeSlots = (
  startHour = SCHEDULE_START_HOUR,
  endHour = SCHEDULE_END_HOUR,
  stepMinutes = SCHEDULE_SELECT_SLOT_MINUTES,
): number[] => {
  const safeStep = Math.max(1, Math.round(stepMinutes));
  const startTotalMinutes = Math.round(startHour * 60);
  const endTotalMinutes = Math.round(endHour * 60);
  const slots: number[] = [];

  for (let mins = startTotalMinutes; mins < endTotalMinutes; mins += safeStep) {
    slots.push(mins / 60);
  }

  return slots;
};

export const isMissingColumnError = (error: { code?: string; message?: string } | null | undefined, columnName: string) => (
  error?.code === '42703' && String(error?.message || '').includes(columnName)
);

export const isHiddenFromScheduleMissingError = (error: { code?: string; message?: string } | null | undefined) => (
  isMissingColumnError(error, 'hidden_from_schedule')
);

export interface AppointmentFiltersState {
  date: string;
  period: ListPeriod;
  professional: string;
  status: string;
  service: string;
  origin: string;
  search: string;
  quickChip: QuickChip;
}

export interface EnrichedAppointment extends CalendarAppointment {
  normalizedStatus: string;
  statusLabel: string;
  statusIcon: string;
  statusBadgeClassName: string;
  originLabel: string;
  isOverdue: boolean;
  shortNotes: string;
  searchIndex: string;
  hasOpenComanda: boolean;
  comandaId: string | null;
  comandaStatus: string | null;
  comandaTotal: number | null;
  isAwaitingCheckout: boolean;
}

export interface NewAppointmentForm {
  client: string;
  clientPhone?: string;
  service: string;
  serviceIds: string[];
  staffId: string;
  date: string;
  start: number;
  duration: number;
  notes: string;
  isRecurring?: boolean;
  recurrenceFrequency?: RecurrenceFrequency;
  recurrenceOccurrences?: number;
  recurrenceCustomDays?: number;
  recurrenceEndDate?: string;
}

export interface ScheduleBlockForm {
  type: 'full_day' | 'time_range';
  professionalScope: 'all' | 'specific';
  professionalId: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  notes: string;
  recurrence: 'none' | 'weekly';
  recurrenceUntil: string;
  actionForExisting: ExistingAppointmentsAction;
}

export type ScheduleConfirmIntent =
  | { type: 'deleteBlock'; block: ScheduleBlock }
  | { type: 'saveImpactedBlock'; payload: ScheduleBlockInput; impacted: CalendarAppointment[] }
  | { type: 'statusChange'; appointment: CalendarAppointment; nextStatus: string; confirmationLabel: string };

export const roleLabels: Record<string, string> = { Manager: 'Gerente', Barber: 'Barbeiro', Receptionist: 'Recepcionista' };

export const statusColors: Record<string, string> = appointmentDotColors;

export const getAtelierAppointmentStyle = (status: string, comandaStatus?: string | null) => {
  const normalizedStatus = normalizeAppointmentStatus(status);
  if (normalizedStatus === 'completed') {
    if (comandaStatus === 'open') {
      return {
        card: 'bg-amber-500/15 border-l-4 border-l-amber-500 border-t border-r border-b border-amber-500/40 ring-1 ring-amber-500/30',
        clientText: 'text-amber-100 font-black',
        serviceText: 'text-amber-300 font-semibold',
        timeBadge: 'bg-amber-500 text-slate-950 font-black',
      };
    }

    if (comandaStatus === 'paid' || !comandaStatus) {
      return {
        card: 'bg-emerald-950/40 border-l-4 border-l-emerald-500 border-t border-r border-b border-emerald-500/30 opacity-85',
        clientText: 'text-emerald-100 font-bold',
        serviceText: 'text-emerald-300/80',
        timeBadge: 'bg-emerald-600 text-white font-bold',
      };
    }

    return {
      card: 'bg-zinc-950/90 border-l-2 border-l-stone-700 border-t border-r border-b border-zinc-900 opacity-50',
      clientText: 'text-stone-400 font-medium',
      serviceText: 'text-stone-500',
      timeBadge: 'bg-zinc-900 text-stone-500',
    };
  }

  switch (normalizedStatus) {
    case 'in_progress':
      return {
        card: 'bg-[#B88A44]/15 border-l-4 border-l-[#B88A44] border-t border-r border-b border-[#B88A44]/30',
        clientText: 'text-stone-50 font-black',
        serviceText: 'text-[#F3D9A4] font-medium',
        timeBadge: 'bg-[#B88A44] text-stone-950 font-bold',
      };
    case 'pending':
      return {
        card: 'bg-zinc-900 border-l-4 border-l-red-800 border-t border-r border-b border-zinc-800',
        clientText: 'text-stone-200 font-bold',
        serviceText: 'text-stone-400',
        timeBadge: 'bg-red-950/80 text-red-300 border border-red-800/40',
      };
    case 'confirmed':
    default:
      return {
        card: 'bg-zinc-900 border-l-4 border-l-[#B88A44] border-t border-r border-b border-zinc-800 hover:border-l-[#D99A2B]',
        clientText: 'text-stone-300 font-bold',
        serviceText: 'text-stone-400',
        timeBadge: 'bg-zinc-950 text-stone-300 border border-[#B88A44]/30',
      };
  }
};

export const getComandaStatusDisplay = (
  comandaStatus: string | null | undefined,
  isEsteticaApp = false,
): { label: string; toneClassName: string } => {
  switch (comandaStatus) {
    case 'open':
      return {
        label: isEsteticaApp ? 'Aberto' : 'Aberta',
        toneClassName: 'text-amber-600 dark:text-amber-400',
      };
    case 'paid':
      return {
        label: isEsteticaApp ? 'Finalizado' : 'Paga',
        toneClassName: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'blocked':
      return {
        label: isEsteticaApp ? 'Bloqueado' : 'Bloqueada',
        toneClassName: 'text-teal-600 dark:text-teal-400',
      };
    case 'cancelled':
      return {
        label: isEsteticaApp ? 'Cancelado' : 'Cancelada',
        toneClassName: 'text-slate-500 dark:text-slate-400',
      };
    default:
      return {
        label: 'Sem comanda',
        toneClassName: 'text-slate-500 dark:text-slate-400',
      };
  }
};

export const getOriginLabel = (source?: string | null, channel?: string | null, isEsteticaApp = false) => {
  const normalizedSource = `${source || ''}`.toLowerCase();
  const normalizedChannel = `${channel || ''}`.toLowerCase();

  if (normalizedChannel === 'whatsapp') return 'WhatsApp';
  if (normalizedChannel === 'admin') return 'Admin';
  if (normalizedSource === 'kiosk' && normalizedChannel === 'totem') return isEsteticaApp ? 'Autoatendimento' : 'Totem';
  if (normalizedSource === 'kiosk' && normalizedChannel === 'qr') return 'QR';
  if (normalizedSource === 'kiosk') return isEsteticaApp ? 'Autoatendimento' : 'Totem';
  return 'App';
};

export const getShortNotes = (notes: string) => {
  const clean = (notes || '').trim();
  if (clean.length <= 60) return clean;
  return `${clean.slice(0, 57)}...`;
};

export const isAppointmentOverdue = (appointment: Pick<CalendarAppointment, 'status' | 'startTime'>) => {
  const status = normalizeAppointmentStatus(appointment.status);
  if (status === 'in_progress' || status === 'completed' || status === 'cancelled') return false;
  const startDate = new Date(appointment.startTime);
  return !Number.isNaN(startDate.getTime()) && startDate.getTime() < Date.now();
};

export const getDecimalTimeLabel = (value: number) => {
  const totalMinutes = Math.round(value * 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = ((totalMinutes % 60) + 60) % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

export const getTimelinePercent = (value: number) => {
  const clamped = Math.max(SCHEDULE_START_HOUR, Math.min(SCHEDULE_START_HOUR + SCHEDULE_TOTAL_HOURS, value));
  return ((clamped - SCHEDULE_START_HOUR) / SCHEDULE_TOTAL_HOURS) * 100;
};

export const getAppointmentEndLabel = (appointment: Pick<CalendarAppointment, 'start' | 'duration'>) =>
  getDecimalTimeLabel(appointment.start + appointment.duration);

export const getDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseDateInputValue = (value: string, endOfDay = false) => {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
};

export const toLocalDatetimeInput = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

export const DEFAULT_BARBER_DAILY_SLOTS = 10;

export const STAFF_DAY_KEYS_BY_JS_DAY: readonly StaffDayKey[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
] as const;

export const ALL_STAFF_DAY_KEYS: readonly StaffDayKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/**
 * Retorna true apenas se houver ao menos uma chave de dia da semana configurada
 * (ignora `_profile`, evitando falsos positivos quando só há dados cadastrais).
 */
export const hasCustomWorkingHours = (workingHours?: StaffWorkingHours | null): boolean => {
  if (!workingHours || typeof workingHours !== 'object') return false;
  return ALL_STAFF_DAY_KEYS.some((key) => Object.prototype.hasOwnProperty.call(workingHours, key));
};

/**
 * Mescla a grade de horários preservando `_profile` (CPF, RG, PIX, show_in_calendar).
 * Quando `nextSchedule` é null (herdar horário da barbearia), remove apenas as chaves de dias.
 */
export const mergeStaffSchedulePreservingProfile = (
  existingWorkingHours: StaffWorkingHours | null | undefined,
  nextSchedule: StaffWorkingHours | null,
): StaffWorkingHours => {
  const existingProfile =
    existingWorkingHours && typeof existingWorkingHours === 'object'
      ? existingWorkingHours._profile ?? null
      : null;

  if (!nextSchedule) {
    return existingProfile ? { _profile: existingProfile } : null;
  }

  const merged: Record<string, unknown> = {};
  for (const dayKey of ALL_STAFF_DAY_KEYS) {
    if (Object.prototype.hasOwnProperty.call(nextSchedule, dayKey)) {
      merged[dayKey] = nextSchedule[dayKey] ?? null;
    }
  }
  if (existingProfile) {
    merged._profile = existingProfile;
  }
  return merged as StaffWorkingHours;
};

export interface ResolvedStaffDaySchedule {
  hasCustomSchedule: boolean;
  isDayOff: boolean;
  openHour: number | null;
  closeHour: number | null;
  breakStartHour: number | null;
  breakEndHour: number | null;
  openLabel: string | null;
  closeLabel: string | null;
  breakStartLabel: string | null;
  breakEndLabel: string | null;
}

export interface BarberOccupancyStats {
  count: number;
  availableSlots: number;
  effectiveCapacity: number;
  occupancy: number;
}

const parseTimeToHours = (timeStr?: string | null): number | null => {
  if (!timeStr) return null;
  const [hoursStr, minutesStr] = timeStr.split(':');
  const hours = Number(hoursStr);
  const minutes = Number(minutesStr || 0);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours + minutes / 60;
};

export const getStaffDayKeyForDate = (dateKey: string): StaffDayKey | null => {
  const parsed = parseDateInputValue(dateKey);
  if (!parsed) return null;
  return STAFF_DAY_KEYS_BY_JS_DAY[parsed.getDay()] || null;
};

export const getStaffDaySchedule = (
  workingHours: StaffWorkingHours | null | undefined,
  dateKey: string,
): ResolvedStaffDaySchedule => {
  if (!hasCustomWorkingHours(workingHours)) {
    return {
      hasCustomSchedule: false,
      isDayOff: false,
      openHour: null,
      closeHour: null,
      breakStartHour: null,
      breakEndHour: null,
      openLabel: null,
      closeLabel: null,
      breakStartLabel: null,
      breakEndLabel: null,
    };
  }

  const dayKey = getStaffDayKeyForDate(dateKey);
  if (!dayKey || !workingHours || !Object.prototype.hasOwnProperty.call(workingHours, dayKey)) {
    return {
      hasCustomSchedule: false,
      isDayOff: false,
      openHour: null,
      closeHour: null,
      breakStartHour: null,
      breakEndHour: null,
      openLabel: null,
      closeLabel: null,
      breakStartLabel: null,
      breakEndLabel: null,
    };
  }

  const dayConfig = workingHours[dayKey] as DayWorkingHours | null | undefined;
  if (!dayConfig) {
    return {
      hasCustomSchedule: true,
      isDayOff: true,
      openHour: null,
      closeHour: null,
      breakStartHour: null,
      breakEndHour: null,
      openLabel: null,
      closeLabel: null,
      breakStartLabel: null,
      breakEndLabel: null,
    };
  }

  const openHour = parseTimeToHours(dayConfig.open);
  const closeHour = parseTimeToHours(dayConfig.close);
  const breakStartHour = parseTimeToHours(dayConfig.break_start);
  const breakEndHour = parseTimeToHours(dayConfig.break_end);

  return {
    hasCustomSchedule: true,
    isDayOff: false,
    openHour,
    closeHour,
    breakStartHour,
    breakEndHour,
    openLabel: dayConfig.open || null,
    closeLabel: dayConfig.close || null,
    breakStartLabel: dayConfig.break_start || null,
    breakEndLabel: dayConfig.break_end || null,
  };
};

export const validateAppointmentAgainstWorkingHours = (params: {
  staffName: string;
  workingHours: StaffWorkingHours | null | undefined;
  dateKey: string;
  startHour: number;
  durationHours: number;
}): { allowed: boolean; reason?: string } => {
  const schedule = getStaffDaySchedule(params.workingHours, params.dateKey);
  if (!schedule.hasCustomSchedule) {
    return { allowed: true };
  }

  if (schedule.isDayOff) {
    return {
      allowed: false,
      reason: `${params.staffName} está de folga nesta data conforme sua escala individual.`,
    };
  }

  const endHour = params.startHour + Math.max(0.25, params.durationHours);
  const EPS = 0.001;

  if (
    (schedule.openHour !== null && params.startHour < schedule.openHour - EPS) ||
    (schedule.closeHour !== null && endHour > schedule.closeHour + EPS)
  ) {
    return {
      allowed: false,
      reason: `Fora do expediente de ${params.staffName} (atende das ${schedule.openLabel || '—'} às ${schedule.closeLabel || '—'}).`,
    };
  }

  if (
    schedule.breakStartHour !== null &&
    schedule.breakEndHour !== null &&
    schedule.breakEndHour > schedule.breakStartHour &&
    params.startHour < schedule.breakEndHour - EPS &&
    endHour > schedule.breakStartHour + EPS
  ) {
    return {
      allowed: false,
      reason: `Conflito com o intervalo de ${params.staffName} (${schedule.breakStartLabel} às ${schedule.breakEndLabel}).`,
    };
  }

  return { allowed: true };
};

/**
 * Calcula agendamentos ativos, vagas livres e percentual de ocupação por barbeiro,
 * considerando a jornada individual (`working_hours`) e descontando bloqueios da data selecionada.
 */
export const calculateBarberOccupancyStats = (params: {
  bookedCount: number;
  blocks?: Pick<ScheduleBlock, 'block_type' | 'start_time' | 'end_time'>[];
  baseDailySlots?: number;
  workingHours?: StaffWorkingHours | null;
  dateKey?: string;
}): BarberOccupancyStats => {
  let baseCapacity = Math.max(0, params.baseDailySlots ?? DEFAULT_BARBER_DAILY_SLOTS);
  const count = Math.max(0, params.bookedCount);
  const blocks = params.blocks || [];

  if (params.workingHours && params.dateKey) {
    const daySchedule = getStaffDaySchedule(params.workingHours, params.dateKey);
    if (daySchedule.hasCustomSchedule) {
      if (daySchedule.isDayOff) {
        return {
          count,
          availableSlots: 0,
          effectiveCapacity: 0,
          occupancy: count > 0 ? 100 : 0,
        };
      }
      if (
        daySchedule.openHour !== null &&
        daySchedule.closeHour !== null &&
        daySchedule.closeHour > daySchedule.openHour
      ) {
        let shiftHours = daySchedule.closeHour - daySchedule.openHour;
        if (
          daySchedule.breakStartHour !== null &&
          daySchedule.breakEndHour !== null &&
          daySchedule.breakEndHour > daySchedule.breakStartHour
        ) {
          shiftHours -= daySchedule.breakEndHour - daySchedule.breakStartHour;
        }
        baseCapacity = Math.max(0, Math.round(shiftHours));
      }
    }
  }

  const hasFullDayBlock = blocks.some((b) => b.block_type === 'full_day');
  if (hasFullDayBlock) {
    return {
      count,
      availableSlots: 0,
      effectiveCapacity: 0,
      occupancy: count > 0 ? 100 : 0,
    };
  }

  let blockedHours = 0;
  for (const block of blocks) {
    if (block.block_type === 'time_range') {
      const start = parseTimeToHours(block.start_time);
      const end = parseTimeToHours(block.end_time);
      if (start !== null && end !== null && end > start) {
        blockedHours += end - start;
      }
    }
  }

  const effectiveCapacity = Math.max(0, baseCapacity - Math.round(blockedHours));
  const availableSlots = Math.max(0, effectiveCapacity - count);
  const occupancy =
    effectiveCapacity > 0
      ? Math.min(Math.round((count / effectiveCapacity) * 100), 100)
      : count > 0
        ? 100
        : 0;

  return {
    count,
    availableSlots,
    effectiveCapacity,
    occupancy,
  };
};
