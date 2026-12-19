/**
 * [SMG][DOMAIN][SCHEDULE_BLOCK] Categorias, recorrência, feriados e cobertura
 *
 * Funções puras de domínio para administração visual de folgas, férias,
 * feriados e fechamentos de agenda. Zero dependência de React ou Supabase.
 */

export type ScheduleBlockCategory =
  | 'folga'
  | 'ferias'
  | 'feriado'
  | 'agenda_fechada'
  | 'pausa'
  | 'reuniao';

export type ScheduleBlockApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ScheduleBlockCategoryMeta {
  id: ScheduleBlockCategory;
  label: string;
  shortLabel: string;
  description: string;
  defaultReason: string;
  defaultBlockType: 'full_day' | 'time_range';
  allowAllProfessionals: boolean;
  badgeClass: string;
  gridClass: string;
  chipClass: string;
  dotClass: string;
  iconName: 'calendar_off' | 'palmtree' | 'flag' | 'lock' | 'coffee' | 'users';
}

export const SCHEDULE_BLOCK_CATEGORIES: Record<ScheduleBlockCategory, ScheduleBlockCategoryMeta> = {
  folga: {
    id: 'folga',
    label: 'Folga',
    shortLabel: 'Folga',
    description: 'Dia ou turno de descanso do profissional.',
    defaultReason: 'Folga programada',
    defaultBlockType: 'full_day',
    allowAllProfessionals: false,
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    gridClass: 'bg-sky-500/15 border-sky-500/40 text-sky-900 dark:text-sky-100',
    chipClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    dotClass: 'bg-sky-500',
    iconName: 'calendar_off',
  },
  ferias: {
    id: 'ferias',
    label: 'Férias',
    shortLabel: 'Férias',
    description: 'Período contínuo de afastamento ou recesso.',
    defaultReason: 'Férias',
    defaultBlockType: 'full_day',
    allowAllProfessionals: true,
    badgeClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
    gridClass: 'bg-teal-500/15 border-teal-500/40 text-teal-900 dark:text-teal-100',
    chipClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
    dotClass: 'bg-teal-500',
    iconName: 'palmtree',
  },
  feriado: {
    id: 'feriado',
    label: 'Feriado',
    shortLabel: 'Feriado',
    description: 'Fechamento de feriado nacional, estadual ou municipal.',
    defaultReason: 'Feriado',
    defaultBlockType: 'full_day',
    allowAllProfessionals: true,
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    gridClass: 'bg-rose-500/15 border-rose-500/40 text-rose-900 dark:text-rose-100',
    chipClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    dotClass: 'bg-rose-500',
    iconName: 'flag',
  },
  agenda_fechada: {
    id: 'agenda_fechada',
    label: 'Agenda Fechada',
    shortLabel: 'Fechado',
    description: 'Fechamento administrativo ou manutenção da barbearia.',
    defaultReason: 'Agenda fechada',
    defaultBlockType: 'full_day',
    allowAllProfessionals: true,
    badgeClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    gridClass: 'bg-red-500/15 border-red-500/40 text-red-900 dark:text-red-100',
    chipClass: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    dotClass: 'bg-red-500',
    iconName: 'lock',
  },
  pausa: {
    id: 'pausa',
    label: 'Almoço / Pausa',
    shortLabel: 'Pausa',
    description: 'Intervalo rápido ou horário de almoço na cadeira.',
    defaultReason: 'Pausa / Almoço',
    defaultBlockType: 'time_range',
    allowAllProfessionals: true,
    badgeClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    gridClass: 'bg-slate-500/15 border-slate-400/50 text-slate-800 dark:text-slate-200',
    chipClass: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30',
    dotClass: 'bg-slate-500',
    iconName: 'coffee',
  },
  reuniao: {
    id: 'reuniao',
    label: 'Reunião / Treino',
    shortLabel: 'Reunião',
    description: 'Reunião interna, curso ou alinhamento de equipe.',
    defaultReason: 'Reunião interna',
    defaultBlockType: 'time_range',
    allowAllProfessionals: true,
    badgeClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    gridClass: 'bg-amber-500/15 border-amber-500/40 text-amber-900 dark:text-amber-100',
    chipClass: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    dotClass: 'bg-amber-500',
    iconName: 'users',
  },
};

export const SCHEDULE_BLOCK_CATEGORY_LIST: ScheduleBlockCategoryMeta[] = [
  SCHEDULE_BLOCK_CATEGORIES.folga,
  SCHEDULE_BLOCK_CATEGORIES.ferias,
  SCHEDULE_BLOCK_CATEGORIES.feriado,
  SCHEDULE_BLOCK_CATEGORIES.agenda_fechada,
  SCHEDULE_BLOCK_CATEGORIES.pausa,
  SCHEDULE_BLOCK_CATEGORIES.reuniao,
];

export const WEEKDAY_OPTIONS: Array<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'Dom', label: 'Domingo' },
  { value: 1, short: 'Seg', label: 'Segunda' },
  { value: 2, short: 'Ter', label: 'Terça' },
  { value: 3, short: 'Qua', label: 'Quarta' },
  { value: 4, short: 'Qui', label: 'Quinta' },
  { value: 5, short: 'Sex', label: 'Sexta' },
  { value: 6, short: 'Sáb', label: 'Sábado' },
];

export function inferBlockCategory(input: {
  category?: string | null;
  reason?: string | null;
  block_type?: string | null;
}): ScheduleBlockCategory {
  if (input.category && input.category in SCHEDULE_BLOCK_CATEGORIES) {
    return input.category as ScheduleBlockCategory;
  }

  const reason = (input.reason || '').toLowerCase();
  if (reason.includes('férias') || reason.includes('ferias') || reason.includes('recesso')) return 'ferias';
  if (reason.includes('feriado')) return 'feriado';
  if (reason.includes('almoço') || reason.includes('almoco') || reason.includes('pausa')) return 'pausa';
  if (reason.includes('reunião') || reason.includes('reuniao') || reason.includes('treinamento')) return 'reuniao';
  if (reason.includes('folga') || reason.includes('ausência') || reason.includes('ausencia')) return 'folga';
  if (input.block_type === 'time_range') return 'pausa';
  return 'agenda_fechada';
}

export function getCategoryMeta(input: {
  category?: string | null;
  reason?: string | null;
  block_type?: string | null;
}): ScheduleBlockCategoryMeta {
  return SCHEDULE_BLOCK_CATEGORIES[inferBlockCategory(input)];
}

export interface NationalHolidayPreset {
  date: string;
  name: string;
  isMoveable: boolean;
}

function formatDateKey(year: number, monthIndexZero: number, day: number): string {
  return `${year}-${String(monthIndexZero + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function computeEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month, day, 12, 0, 0);
}

function addDaysToDate(date: Date, days: number): string {
  const copy = new Date(date.getTime());
  copy.setDate(copy.getDate() + days);
  return formatDateKey(copy.getFullYear(), copy.getMonth(), copy.getDate());
}

/**
 * Retorna os feriados nacionais brasileiros para o ano informado (fixos + móveis).
 */
export function getNationalHolidaysBR(year: number): NationalHolidayPreset[] {
  const easter = computeEasterSunday(year);

  const list: NationalHolidayPreset[] = [
    { date: formatDateKey(year, 0, 1), name: 'Confraternização Universal', isMoveable: false },
    { date: addDaysToDate(easter, -47), name: 'Carnaval', isMoveable: true },
    { date: addDaysToDate(easter, -2), name: 'Sexta-feira Santa', isMoveable: true },
    { date: formatDateKey(year, 3, 21), name: 'Tiradentes', isMoveable: false },
    { date: formatDateKey(year, 4, 1), name: 'Dia do Trabalho', isMoveable: false },
    { date: addDaysToDate(easter, 60), name: 'Corpus Christi', isMoveable: true },
    { date: formatDateKey(year, 8, 7), name: 'Independência do Brasil', isMoveable: false },
    { date: formatDateKey(year, 9, 12), name: 'Nossa Senhora Aparecida', isMoveable: false },
    { date: formatDateKey(year, 10, 2), name: 'Finados', isMoveable: false },
    { date: formatDateKey(year, 10, 15), name: 'Proclamação da República', isMoveable: false },
    { date: formatDateKey(year, 10, 20), name: 'Dia da Consciência Negra', isMoveable: false },
    { date: formatDateKey(year, 11, 25), name: 'Natal', isMoveable: false },
  ];

  return list.sort((a, b) => a.date.localeCompare(b.date));
}

export interface EvaluableScheduleBlock {
  status: string;
  approval_status?: ScheduleBlockApprovalStatus | string | null;
  block_type: 'full_day' | 'time_range';
  start_date: string;
  end_date: string;
  recurrence_type: 'none' | 'weekly' | 'biweekly' | string;
  recurrence_until?: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_interval_weeks?: number | null;
  professional_id?: string | null;
}

function parseDateNoonUTC(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

function getMondayWeekAnchorUTC(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const day = utcDate.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  utcDate.setUTCDate(utcDate.getUTCDate() + diffToMonday);
  return utcDate.getTime();
}

export function blockAppliesToDatePure(
  block: EvaluableScheduleBlock,
  dateKey: string,
  options?: { includePending?: boolean },
): boolean {
  if (block.status !== 'active') return false;

  const approval = block.approval_status || 'approved';
  if (approval === 'rejected') return false;
  if (approval === 'pending' && !options?.includePending) return false;

  if (!block.start_date || dateKey < block.start_date) return false;

  const recurrence = block.recurrence_type || 'none';
  if (recurrence === 'none') {
    return dateKey <= (block.end_date || block.start_date);
  }

  const effectiveUntil =
    block.recurrence_until ||
    (block.end_date && block.end_date > block.start_date ? block.end_date : null);

  if (effectiveUntil && dateKey > effectiveUntil) {
    return false;
  }

  const startDow = new Date(parseDateNoonUTC(block.start_date)).getUTCDay();
  const targetDow = new Date(parseDateNoonUTC(dateKey)).getUTCDay();
  const allowedWeekdays =
    Array.isArray(block.recurrence_weekdays) && block.recurrence_weekdays.length > 0
      ? block.recurrence_weekdays
      : [startDow];

  if (!allowedWeekdays.includes(targetDow)) {
    return false;
  }

  const isBiweekly = recurrence === 'biweekly' || block.recurrence_interval_weeks === 2;
  if (isBiweekly) {
    const startMonday = getMondayWeekAnchorUTC(block.start_date);
    const targetMonday = getMondayWeekAnchorUTC(dateKey);
    const weeksDiff = Math.round((targetMonday - startMonday) / (7 * 24 * 60 * 60 * 1000));
    if (weeksDiff % 2 !== 0) {
      return false;
    }
  }

  return true;
}

export interface DailyCoverageStaffItem {
  id: string;
  name: string;
}

export interface DailyTeamCoverage {
  dateKey: string;
  totalStaff: number;
  availableStaffCount: number;
  fullDayOffStaffIds: string[];
  partialBlockStaffIds: string[];
  isShopClosed: boolean;
  lowCoverageWarning: boolean;
}

export function calculateDailyTeamCoverage(params: {
  dateKey: string;
  staffList: DailyCoverageStaffItem[];
  blocks: EvaluableScheduleBlock[];
  minRecommendedRatio?: number;
}): DailyTeamCoverage {
  const { dateKey, staffList, blocks, minRecommendedRatio = 0.5 } = params;
  const activeBlocks = blocks.filter((b) => blockAppliesToDatePure(b, dateKey));

  const isShopClosed = activeBlocks.some(
    (b) => !b.professional_id && b.block_type === 'full_day',
  );

  const fullDayOffStaffIds: string[] = [];
  const partialBlockStaffIds: string[] = [];

  for (const staff of staffList) {
    if (isShopClosed) {
      fullDayOffStaffIds.push(staff.id);
      continue;
    }

    const staffBlocks = activeBlocks.filter(
      (b) => !b.professional_id || b.professional_id === staff.id,
    );

    if (staffBlocks.some((b) => b.block_type === 'full_day')) {
      fullDayOffStaffIds.push(staff.id);
    } else if (staffBlocks.length > 0) {
      partialBlockStaffIds.push(staff.id);
    }
  }

  const totalStaff = staffList.length;
  const availableStaffCount = Math.max(0, totalStaff - fullDayOffStaffIds.length);
  const lowCoverageWarning =
    !isShopClosed &&
    totalStaff > 1 &&
    availableStaffCount / totalStaff < minRecommendedRatio;

  return {
    dateKey,
    totalStaff,
    availableStaffCount,
    fullDayOffStaffIds,
    partialBlockStaffIds,
    isShopClosed,
    lowCoverageWarning,
  };
}
