/**
 * fixedScheduleEngine.ts
 * Motor puro de regras de Horário Fixo / Cadeira Cativa (Etapa 1 — sem automação).
 * Zero dependência de React ou Supabase.
 */

import type { PreferredFrequency } from '../../domain/client/types';
import { getNationalHolidaysBR } from '../../domain/scheduleBlock/categories';

export interface FixedClientInput {
  id: string;
  name: string;
  phone?: string | null;
  notes?: string;
  booking_preferences?: string | null;
  preferred_frequency?: PreferredFrequency | null;
  preferred_weekday?: number | null;
  preferred_time?: string | null;
  preferred_staff_id?: string | null;
}

export interface FixedScheduleMeta {
  serviceId?: string | null;
  isActive?: boolean;
  anchorDate?: string | null;
}

export interface FixedScheduleEntry {
  clientId: string;
  clientName: string;
  clientPhone: string;
  frequency: PreferredFrequency;
  weekday: number; // 1 (Seg) .. 7 (Dom)
  time: string; // HH:MM
  staffId: string | null;
  staffName: string;
  serviceId: string | null;
  serviceName: string;
  durationMinutes: number;
  isActive: boolean;
  anchorDate: string | null;
}

export interface FixedOccurrenceCandidate {
  entry: FixedScheduleEntry;
  dateYmd: string;
  startIso: string;
  endIso: string;
}

export type FixedExceptionType = 'holiday' | 'staff_block' | 'conflict';

export interface FixedExceptionAlert {
  entry: FixedScheduleEntry;
  dateYmd: string;
  type: FixedExceptionType;
  message: string;
}

export interface FixedWeekPlanResult {
  readyToGenerate: FixedOccurrenceCandidate[];
  exceptions: FixedExceptionAlert[];
  alreadyGenerated: FixedOccurrenceCandidate[];
}

export interface EngineAppointmentInput {
  id: string;
  client_id?: string | null;
  staff_id?: string | null;
  start_time: string;
  end_time?: string | null;
  duration?: number | null;
  status: string;
  is_recurring?: boolean;
}

export interface EngineScheduleBlockInput {
  id: string;
  professional_id?: string | null;
  start_date: string;
  end_date: string;
  block_type: 'full_day' | 'time_range' | string;
  start_time?: string | null;
  end_time?: string | null;
  category?: string | null;
  reason?: string | null;
  status: string;
}

const META_REGEX = /\s*<!--SMG_FIXED:(\{[\s\S]*?\})-->\s*$/;

export const DEFAULT_FIXED_EXPIRATION_HOURS = 24;

export function parseFixedScheduleMeta(bookingPreferences?: string | null): FixedScheduleMeta {
  if (!bookingPreferences) return {};
  const match = bookingPreferences.match(META_REGEX);
  if (!match) return {};
  try {
    const parsed = JSON.parse(match[1]) as FixedScheduleMeta;
    return {
      serviceId: typeof parsed.serviceId === 'string' ? parsed.serviceId : null,
      isActive: typeof parsed.isActive === 'boolean' ? parsed.isActive : true,
      anchorDate: typeof parsed.anchorDate === 'string' ? parsed.anchorDate : null,
    };
  } catch {
    return {};
  }
}

export function stripFixedScheduleMeta(bookingPreferences?: string | null): string {
  if (!bookingPreferences) return '';
  return bookingPreferences.replace(META_REGEX, '').trim();
}

export function serializeFixedScheduleMeta(
  bookingPreferences: string | null | undefined,
  meta: FixedScheduleMeta
): string {
  const cleanText = stripFixedScheduleMeta(bookingPreferences);
  const payload: FixedScheduleMeta = {
    serviceId: meta.serviceId ?? null,
    isActive: meta.isActive ?? true,
    anchorDate: meta.anchorDate ?? null,
  };
  const tag = `<!--SMG_FIXED:${JSON.stringify(payload)}-->`;
  return cleanText ? `${cleanText}\n${tag}` : tag;
}

export function parseTimeToMinutes(timeStr: string): number {
  const [hh, mm] = timeStr.slice(0, 5).split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return 0;
  return hh * 60 + mm;
}

export function addDaysYmd(ymd: string, days: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function getMondayOfWeekYmd(referenceYmd: string): string {
  const [y, m, d] = referenceYmd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return dt.toISOString().slice(0, 10);
}

export function matchesFrequencyForDate(
  frequency: PreferredFrequency,
  targetDateYmd: string,
  anchorDateYmd?: string | null
): boolean {
  if (frequency === 'weekly') return true;
  if (!anchorDateYmd) return true;

  const [ty, tm, td] = targetDateYmd.split('-').map(Number);
  const [ay, am, ad] = anchorDateYmd.split('-').map(Number);
  const targetMs = Date.UTC(ty, tm - 1, td);
  const anchorMs = Date.UTC(ay, am - 1, ad);
  const diffDays = Math.round((targetMs - anchorMs) / 86_400_000);

  if (diffDays < 0) return false;

  if (frequency === 'biweekly') {
    const diffWeeks = Math.round(diffDays / 7);
    return diffWeeks % 2 === 0;
  }

  if (frequency === 'monthly') {
    const targetOrdinal = Math.ceil(td / 7);
    const anchorOrdinal = Math.ceil(ad / 7);
    return targetOrdinal === anchorOrdinal;
  }

  return true;
}

export function buildFixedScheduleEntries(
  clients: FixedClientInput[],
  staffList: Array<{ id: string; name: string }>,
  servicesList: Array<{ id: string; name: string; duration?: number }>
): FixedScheduleEntry[] {
  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const serviceMap = new Map(servicesList.map((s) => [s.id, s]));

  const entries: FixedScheduleEntry[] = [];

  for (const client of clients) {
    if (!client.preferred_frequency || !client.preferred_weekday || !client.preferred_time) {
      continue;
    }

    const meta = parseFixedScheduleMeta(client.booking_preferences);
    const staff = client.preferred_staff_id ? staffMap.get(client.preferred_staff_id) : undefined;
    const service = meta.serviceId ? serviceMap.get(meta.serviceId) : undefined;

    entries.push({
      clientId: client.id,
      clientName: client.name,
      clientPhone: client.phone || '',
      frequency: client.preferred_frequency,
      weekday: client.preferred_weekday,
      time: client.preferred_time.slice(0, 5),
      staffId: client.preferred_staff_id || null,
      staffName: staff?.name || 'Qualquer profissional',
      serviceId: meta.serviceId || null,
      serviceName: service?.name || 'Serviço padrão',
      durationMinutes: service?.duration && service.duration > 0 ? service.duration : 30,
      isActive: meta.isActive !== false,
      anchorDate: meta.anchorDate || null,
    });
  }

  return entries.sort((a, b) => {
    if (a.weekday !== b.weekday) return a.weekday - b.weekday;
    return a.time.localeCompare(b.time);
  });
}

function buildLocalDateTimeIso(dateYmd: string, timeHm: string, durationMinutes: number): {
  startIso: string;
  endIso: string;
} {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = timeHm.split(':').map(Number);
  const start = new Date(y, m - 1, d, hh, mm, 0, 0);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

function extractYmdFromIso(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function extractMinutesFromIso(iso: string): number {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 0;
  return dt.getHours() * 60 + dt.getMinutes();
}

export function planWeekFixedGeneration(params: {
  entries: FixedScheduleEntry[];
  weekStartYmd: string;
  appointments: EngineAppointmentInput[];
  scheduleBlocks: EngineScheduleBlockInput[];
}): FixedWeekPlanResult {
  const { entries, weekStartYmd, appointments, scheduleBlocks } = params;
  const readyToGenerate: FixedOccurrenceCandidate[] = [];
  const exceptions: FixedExceptionAlert[] = [];
  const alreadyGenerated: FixedOccurrenceCandidate[] = [];

  const activeAppointments = appointments.filter((a) => a.status !== 'cancelled');
  const activeBlocks = scheduleBlocks.filter((b) => b.status === 'active');

  const year = Number(weekStartYmd.slice(0, 4));
  const nationalHolidays = new Map(
    getNationalHolidaysBR(year).map((h) => [h.date, h.name])
  );

  for (const entry of entries) {
    if (!entry.isActive) continue;

    const dateYmd = addDaysYmd(weekStartYmd, entry.weekday - 1);
    if (!matchesFrequencyForDate(entry.frequency, dateYmd, entry.anchorDate)) {
      continue;
    }

    const { startIso, endIso } = buildLocalDateTimeIso(dateYmd, entry.time, entry.durationMinutes);
    const startMin = parseTimeToMinutes(entry.time);
    const endMin = startMin + entry.durationMinutes;

    // 1. Idempotência: já existe agendamento ativo para o mesmo cliente nesse dia/hora
    const existingForClient = activeAppointments.find((a) => {
      if (a.client_id !== entry.clientId) return false;
      const aYmd = extractYmdFromIso(a.start_time);
      const aMin = extractMinutesFromIso(a.start_time);
      return aYmd === dateYmd && aMin === startMin;
    });

    if (existingForClient) {
      alreadyGenerated.push({ entry, dateYmd, startIso, endIso });
      continue;
    }

    // 2. Feriado nacional ou bloqueio de feriado
    const holidayName = nationalHolidays.get(dateYmd);
    const holidayBlock = activeBlocks.find(
      (b) =>
        b.category === 'feriado' &&
        b.start_date <= dateYmd &&
        b.end_date >= dateYmd
    );

    if (holidayBlock || holidayName) {
      exceptions.push({
        entry,
        dateYmd,
        type: 'holiday',
        message: `Feriado em ${dateYmd}: ${holidayBlock?.reason || holidayName}`,
      });
      continue;
    }

    // 3. Folga / Férias / Bloqueio do barbeiro ou da loja
    const blockingRecord = activeBlocks.find((b) => {
      const appliesToStaff =
        !b.professional_id || !entry.staffId || b.professional_id === entry.staffId;
      if (!appliesToStaff) return false;
      if (b.start_date > dateYmd || b.end_date < dateYmd) return false;
      if (b.block_type === 'full_day') return true;
      if (!b.start_time || !b.end_time) return true;
      const bStart = parseTimeToMinutes(b.start_time);
      const bEnd = parseTimeToMinutes(b.end_time);
      return startMin < bEnd && endMin > bStart;
    });

    if (blockingRecord) {
      exceptions.push({
        entry,
        dateYmd,
        type: 'staff_block',
        message: `${entry.staffName} indisponível (${blockingRecord.reason || blockingRecord.category || 'Bloqueio'})`,
      });
      continue;
    }

    // 4. Conflito com agendamento existente na mesma cadeira
    const conflictingAppointment = entry.staffId
      ? activeAppointments.find((a) => {
          if (a.staff_id !== entry.staffId) return false;
          if (extractYmdFromIso(a.start_time) !== dateYmd) return false;
          const aStart = extractMinutesFromIso(a.start_time);
          const aDuration = a.duration && a.duration > 0 ? a.duration : 30;
          const aEnd = a.end_time ? extractMinutesFromIso(a.end_time) : aStart + aDuration;
          return startMin < aEnd && endMin > aStart;
        })
      : undefined;

    if (conflictingAppointment) {
      exceptions.push({
        entry,
        dateYmd,
        type: 'conflict',
        message: `Conflito de horário com agendamento existente para ${entry.staffName} às ${entry.time}`,
      });
      continue;
    }

    readyToGenerate.push({ entry, dateYmd, startIso, endIso });
  }

  return {
    readyToGenerate,
    exceptions,
    alreadyGenerated,
  };
}

export function findOverduePendingFixedAppointments(
  appointments: EngineAppointmentInput[],
  expirationHours: number = DEFAULT_FIXED_EXPIRATION_HOURS,
  nowDate: Date = new Date()
): EngineAppointmentInput[] {
  const safeHours = Number.isFinite(expirationHours) && expirationHours >= 0 ? expirationHours : DEFAULT_FIXED_EXPIRATION_HOURS;
  const nowMs = nowDate.getTime();

  return appointments.filter((apt) => {
    if (!apt.is_recurring || apt.status !== 'pending') return false;
    const startMs = new Date(apt.start_time).getTime();
    if (Number.isNaN(startMs)) return false;
    const deadlineMs = startMs - safeHours * 3_600_000;
    return nowMs >= deadlineMs;
  });
}
