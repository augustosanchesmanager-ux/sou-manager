import { supabase } from './supabaseClient';
import {
  blockAppliesToDatePure,
  inferBlockCategory,
  type ScheduleBlockApprovalStatus,
  type ScheduleBlockCategory,
} from '../domain/scheduleBlock/categories';

export type ScheduleBlockType = 'full_day' | 'time_range';
export type ScheduleBlockRecurrence = 'none' | 'weekly' | 'biweekly';
export type ScheduleBlockStatus = 'active' | 'cancelled';
export type ExistingAppointmentsAction = 'keep' | 'review' | 'cancel';

export interface ScheduleBlock {
  id: string;
  tenant_id: string;
  professional_id: string | null;
  block_type: ScheduleBlockType;
  category?: ScheduleBlockCategory;
  approval_status?: ScheduleBlockApprovalStatus;
  requested_by?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  rejection_reason?: string | null;
  start_date: string;
  end_date: string;
  start_time: string | null;
  end_time: string | null;
  reason: string;
  notes: string | null;
  recurrence_type: ScheduleBlockRecurrence;
  recurrence_until: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_interval_weeks?: number;
  existing_appointments_action: ExistingAppointmentsAction;
  resolved_conflict_appointment_ids?: string[] | null;
  created_by: string | null;
  removed_by: string | null;
  removed_at: string | null;
  created_at: string;
  updated_at: string;
  status: ScheduleBlockStatus;
}

export interface ScheduleBlockInput {
  professional_id: string | null;
  block_type: ScheduleBlockType;
  category?: ScheduleBlockCategory;
  approval_status?: ScheduleBlockApprovalStatus;
  requested_by?: string | null;
  start_date: string;
  end_date: string;
  start_time?: string | null;
  end_time?: string | null;
  reason: string;
  notes?: string | null;
  recurrence_type?: ScheduleBlockRecurrence;
  recurrence_until?: string | null;
  recurrence_weekdays?: number[] | null;
  recurrence_interval_weeks?: number;
  existing_appointments_action?: ExistingAppointmentsAction;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export const SCHEDULE_BLOCK_LABELS: Record<string, string> = {
  agenda_fechada: 'Agenda fechada',
  folga: 'Folga',
  ferias: 'Férias',
  pausa: 'Pausa',
  almoco: 'Almoço',
  feriado: 'Feriado',
  reuniao: 'Reunião interna',
  reuniao_interna: 'Reunião interna',
};

const DEMO_STORAGE_KEY = 'soumanager.local.demo.schedule_blocks';

const isLocalDemoActive = (): boolean => {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  return Boolean(window.localStorage.getItem('soumanager.local.demo.session'));
};

const readDemoBlocks = (tenantId: string): ScheduleBlock[] => {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as ScheduleBlock[]) : [];
    return parsed.filter((b) => b.tenant_id === tenantId);
  } catch {
    return [];
  }
};

const writeDemoBlocks = (tenantId: string, rows: ScheduleBlock[]) => {
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    const existing = raw ? (JSON.parse(raw) as ScheduleBlock[]) : [];
    const others = existing.filter((b) => b.tenant_id !== tenantId);
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify([...others, ...rows]));
  } catch {
    // ignore storage quota errors in demo mode
  }
};

const normalizeBlockRecord = (raw: ScheduleBlock): ScheduleBlock => ({
  ...raw,
  category: inferBlockCategory(raw),
  approval_status: raw.approval_status || 'approved',
  recurrence_weekdays: raw.recurrence_weekdays ?? null,
  recurrence_interval_weeks: raw.recurrence_interval_weeks ?? (raw.recurrence_type === 'biweekly' ? 2 : 1),
  resolved_conflict_appointment_ids: Array.isArray(raw.resolved_conflict_appointment_ids)
    ? raw.resolved_conflict_appointment_ids
    : [],
});

export const toDateKey = (date: Date | string): string => {
  if (typeof date === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return date;
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export const timeToHourDecimal = (time: string | null | undefined): number | null => {
  if (!time) return null;
  const normalized = time.slice(0, 5);
  const [h, m] = normalized.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h + m / 60;
};

const dateKeyToDate = (dateKey: string): Date => new Date(`${dateKey}T12:00:00`);

export const blockAppliesToDate = (
  block: ScheduleBlock,
  dateKey: string,
  options?: { includePending?: boolean },
) => blockAppliesToDatePure(block, dateKey, options);

export const blockMatchesProfessional = (block: ScheduleBlock, professionalId?: string | null) => {
  if (!block.professional_id) return true;
  if (!professionalId) return false;
  return block.professional_id === professionalId;
};

export const blockOverlapsTimeRange = (
  block: ScheduleBlock,
  startHour: number,
  endHour: number,
) => {
  if (block.block_type === 'full_day') return true;

  const blockStart = timeToHourDecimal(block.start_time);
  const blockEnd = timeToHourDecimal(block.end_time);
  if (blockStart == null || blockEnd == null) return false;

  return startHour < blockEnd && endHour > blockStart;
};

export const isDateFullyBlocked = (blocks: ScheduleBlock[], dateKey: string, professionalId?: string | null) => {
  return blocks.some(
    (block) =>
      block.block_type === 'full_day' &&
      blockMatchesProfessional(block, professionalId) &&
      blockAppliesToDate(block, dateKey),
  );
};

export const getBlocksForDate = (
  blocks: ScheduleBlock[],
  dateKey: string,
  professionalId?: string | null,
  options?: { includePending?: boolean },
) => {
  return blocks.filter(
    (block) =>
      blockMatchesProfessional(block, professionalId) &&
      blockAppliesToDate(block, dateKey, options),
  );
};

const rangesOverlap = (startA: string, endA: string, startB: string, endB: string) => {
  const aStart = dateKeyToDate(startA).getTime();
  const aEnd = dateKeyToDate(endA).getTime();
  const bStart = dateKeyToDate(startB).getTime();
  const bEnd = dateKeyToDate(endB).getTime();
  return aStart <= bEnd && bStart <= aEnd;
};

const timesOverlap = (startA?: string | null, endA?: string | null, startB?: string | null, endB?: string | null) => {
  const aStart = timeToHourDecimal(startA || null);
  const aEnd = timeToHourDecimal(endA || null);
  const bStart = timeToHourDecimal(startB || null);
  const bEnd = timeToHourDecimal(endB || null);

  if (aStart == null || aEnd == null || bStart == null || bEnd == null) return false;
  return aStart < bEnd && bStart < aEnd;
};

const getEffectiveRangeEnd = (
  startDate: string,
  endDate: string,
  recurrenceType?: ScheduleBlockRecurrence,
  recurrenceUntil?: string | null,
): string => {
  if (!recurrenceType || recurrenceType === 'none') return endDate;
  if (recurrenceUntil) return recurrenceUntil;
  return '2099-12-31';
};

const getBlockWeekdays = (startDate: string, weekdays?: number[] | null): number[] => {
  if (Array.isArray(weekdays) && weekdays.length > 0) return weekdays;
  return [dateKeyToDate(startDate).getDay()];
};

export const detectBlockConflicts = (existing: ScheduleBlock[], draft: ScheduleBlockInput) => {
  const draftEnd = getEffectiveRangeEnd(
    draft.start_date,
    draft.end_date,
    draft.recurrence_type,
    draft.recurrence_until,
  );
  const draftIsRecurring = draft.recurrence_type && draft.recurrence_type !== 'none';
  const draftWeekdays = getBlockWeekdays(draft.start_date, draft.recurrence_weekdays);

  return existing.filter((block) => {
    if (block.status !== 'active') return false;
    if ((block.approval_status || 'approved') === 'rejected') return false;
    // Solicitações pendentes não colidem com outras solicitações pendentes no pré-check
    if (draft.approval_status === 'pending' && block.approval_status === 'pending') return false;

    const sameProfessional = (block.professional_id || null) === (draft.professional_id || null);
    if (!sameProfessional) return false;

    const existingEnd = getEffectiveRangeEnd(
      block.start_date,
      block.end_date,
      block.recurrence_type,
      block.recurrence_until,
    );

    if (!rangesOverlap(block.start_date, existingEnd, draft.start_date, draftEnd)) return false;

    if (draftIsRecurring || (block.recurrence_type && block.recurrence_type !== 'none')) {
      const existingWeekdays = getBlockWeekdays(block.start_date, block.recurrence_weekdays);
      const existingIsRecurring = block.recurrence_type && block.recurrence_type !== 'none';
      if (draftIsRecurring && existingIsRecurring) {
        const sharesWeekday = draftWeekdays.some((d) => existingWeekdays.includes(d));
        if (!sharesWeekday) return false;
      } else if (draftIsRecurring && !existingIsRecurring) {
        // Verifica se alguma data no intervalo [block.start_date, block.end_date] cai nos dias da semana do draft
        let cur = dateKeyToDate(block.start_date);
        const limit = dateKeyToDate(block.end_date);
        let matches = false;
        while (cur.getTime() <= limit.getTime()) {
          if (draftWeekdays.includes(cur.getDay())) {
            matches = true;
            break;
          }
          cur.setDate(cur.getDate() + 1);
        }
        if (!matches) return false;
      } else if (!draftIsRecurring && existingIsRecurring) {
        let cur = dateKeyToDate(draft.start_date);
        const limit = dateKeyToDate(draft.end_date);
        let matches = false;
        while (cur.getTime() <= limit.getTime()) {
          if (blockAppliesToDate(block, toDateKey(cur), { includePending: true })) {
            matches = true;
            break;
          }
          cur.setDate(cur.getDate() + 1);
        }
        if (!matches) return false;
      }
    }

    if (block.block_type === 'full_day' || draft.block_type === 'full_day') return true;

    return timesOverlap(block.start_time, block.end_time, draft.start_time, draft.end_time);
  });
};

export const scheduleBlocksApi = {
  async listByRange(tenantId: string, range: DateRange) {
    if (isLocalDemoActive()) {
      const blocks = readDemoBlocks(tenantId)
        .filter((b) => b.status !== 'cancelled')
        .map(normalizeBlockRecord);
      return filterBlocksInRange(blocks, range);
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .select('*')
      .eq('tenant_id', tenantId)
      .neq('status', 'cancelled')
      .order('start_date', { ascending: true });

    if (error) throw error;

    const normalized = ((data || []) as ScheduleBlock[]).map(normalizeBlockRecord);
    return filterBlocksInRange(normalized, range);
  },

  async listHistory(tenantId: string, limit = 200) {
    if (isLocalDemoActive()) {
      return readDemoBlocks(tenantId)
        .map(normalizeBlockRecord)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, limit);
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;
    return ((data || []) as ScheduleBlock[]).map(normalizeBlockRecord);
  },

  async listPendingRequests(tenantId: string) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.listPendingRequests.');

    if (isLocalDemoActive()) {
      return readDemoBlocks(tenantId)
        .map(normalizeBlockRecord)
        .filter((b) => b.status === 'active' && b.approval_status === 'pending')
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('status', 'active')
      .eq('approval_status', 'pending')
      .order('start_date', { ascending: true });

    if (error) throw error;
    return ((data || []) as ScheduleBlock[]).map(normalizeBlockRecord);
  },

  async create(tenantId: string, userId: string | null, payload: ScheduleBlockInput) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.create.');

    const resolvedCategory = inferBlockCategory({
      category: payload.category,
      reason: payload.reason,
      block_type: payload.block_type,
    });
    const recurrenceType = payload.recurrence_type || 'none';
    const intervalWeeks = payload.recurrence_interval_weeks ?? (recurrenceType === 'biweekly' ? 2 : 1);

    const insertRow = {
      tenant_id: tenantId,
      created_by: userId,
      professional_id: payload.professional_id,
      block_type: payload.block_type,
      category: resolvedCategory,
      approval_status: payload.approval_status || 'approved',
      requested_by: payload.requested_by ?? (payload.approval_status === 'pending' ? userId : null),
      start_date: payload.start_date,
      end_date: payload.end_date,
      start_time: payload.block_type === 'full_day' ? null : (payload.start_time || null),
      end_time: payload.block_type === 'full_day' ? null : (payload.end_time || null),
      reason: payload.reason,
      notes: payload.notes || null,
      recurrence_type: recurrenceType,
      recurrence_until: recurrenceType === 'none' ? null : (payload.recurrence_until || null),
      recurrence_weekdays: recurrenceType === 'none' ? null : (payload.recurrence_weekdays || null),
      recurrence_interval_weeks: recurrenceType === 'none' ? 1 : intervalWeeks,
      existing_appointments_action: payload.existing_appointments_action || 'keep',
      status: 'active' as const,
    };

    if (isLocalDemoActive()) {
      const now = new Date().toISOString();
      const created: ScheduleBlock = normalizeBlockRecord({
        ...insertRow,
        id: `demo-blk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        reviewed_by: null,
        reviewed_at: null,
        rejection_reason: null,
        resolved_conflict_appointment_ids: [],
        removed_by: null,
        removed_at: null,
        created_at: now,
        updated_at: now,
      });
      const current = readDemoBlocks(tenantId);
      writeDemoBlocks(tenantId, [created, ...current]);
      return created;
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .insert(insertRow)
      .select('*')
      .single();

    if (error) throw error;
    return normalizeBlockRecord(data as ScheduleBlock);
  },

  async update(tenantId: string, blockId: string, payload: Partial<ScheduleBlockInput>) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.update.');
    const updateData: Record<string, unknown> = {};

    if (payload.professional_id !== undefined) updateData.professional_id = payload.professional_id;
    if (payload.block_type !== undefined) updateData.block_type = payload.block_type;
    if (payload.category !== undefined) updateData.category = payload.category;
    if (payload.approval_status !== undefined) updateData.approval_status = payload.approval_status;
    if (payload.start_date !== undefined) updateData.start_date = payload.start_date;
    if (payload.end_date !== undefined) updateData.end_date = payload.end_date;
    if (payload.start_time !== undefined) updateData.start_time = payload.start_time;
    if (payload.end_time !== undefined) updateData.end_time = payload.end_time;
    if (payload.reason !== undefined) updateData.reason = payload.reason;
    if (payload.notes !== undefined) updateData.notes = payload.notes;
    if (payload.recurrence_type !== undefined) updateData.recurrence_type = payload.recurrence_type;
    if (payload.recurrence_until !== undefined) updateData.recurrence_until = payload.recurrence_until;
    if (payload.recurrence_weekdays !== undefined) updateData.recurrence_weekdays = payload.recurrence_weekdays;
    if (payload.recurrence_interval_weeks !== undefined) updateData.recurrence_interval_weeks = payload.recurrence_interval_weeks;
    if (payload.existing_appointments_action !== undefined) updateData.existing_appointments_action = payload.existing_appointments_action;

    if (isLocalDemoActive()) {
      const current = readDemoBlocks(tenantId);
      const updated = current.map((b) =>
        b.id === blockId ? normalizeBlockRecord({ ...b, ...updateData, updated_at: new Date().toISOString() } as ScheduleBlock) : b,
      );
      writeDemoBlocks(tenantId, updated);
      const target = updated.find((b) => b.id === blockId);
      if (!target) throw new Error('Bloqueio não encontrado.');
      return target;
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .update(updateData)
      .eq('tenant_id', tenantId)
      .eq('id', blockId)
      .select('*')
      .single();

    if (error) throw error;
    return normalizeBlockRecord(data as ScheduleBlock);
  },

  async approveRequest(
    tenantId: string,
    blockId: string,
    reviewerUserId: string,
    existingAppointmentsAction?: ExistingAppointmentsAction,
  ) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.approveRequest.');
    const now = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      approval_status: 'approved',
      reviewed_by: reviewerUserId,
      reviewed_at: now,
      rejection_reason: null,
    };
    if (existingAppointmentsAction) {
      updateData.existing_appointments_action = existingAppointmentsAction;
    }

    if (isLocalDemoActive()) {
      const current = readDemoBlocks(tenantId);
      const updated = current.map((b) =>
        b.id === blockId ? normalizeBlockRecord({ ...b, ...updateData, updated_at: now } as ScheduleBlock) : b,
      );
      writeDemoBlocks(tenantId, updated);
      return updated.find((b) => b.id === blockId)!;
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .update(updateData)
      .eq('tenant_id', tenantId)
      .eq('id', blockId)
      .select('*')
      .single();

    if (error) throw error;
    return normalizeBlockRecord(data as ScheduleBlock);
  },

  async rejectRequest(
    tenantId: string,
    blockId: string,
    reviewerUserId: string,
    rejectionReason?: string | null,
  ) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.rejectRequest.');
    const now = new Date().toISOString();
    const updateData = {
      approval_status: 'rejected',
      reviewed_by: reviewerUserId,
      reviewed_at: now,
      rejection_reason: rejectionReason?.trim() || null,
    };

    if (isLocalDemoActive()) {
      const current = readDemoBlocks(tenantId);
      const updated = current.map((b) =>
        b.id === blockId ? normalizeBlockRecord({ ...b, ...updateData, updated_at: now } as ScheduleBlock) : b,
      );
      writeDemoBlocks(tenantId, updated);
      return updated.find((b) => b.id === blockId)!;
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .update(updateData)
      .eq('tenant_id', tenantId)
      .eq('id', blockId)
      .select('*')
      .single();

    if (error) throw error;
    return normalizeBlockRecord(data as ScheduleBlock);
  },

  async resolveConflictAppointment(
    tenantId: string,
    blockId: string,
    appointmentId: string,
    currentResolvedIds: string[] = [],
  ) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.resolveConflictAppointment.');
    const nextIds = Array.from(new Set([...currentResolvedIds, appointmentId]));

    if (isLocalDemoActive()) {
      const current = readDemoBlocks(tenantId);
      const updated = current.map((b) =>
        b.id === blockId
          ? normalizeBlockRecord({
              ...b,
              resolved_conflict_appointment_ids: nextIds,
              updated_at: new Date().toISOString(),
            })
          : b,
      );
      writeDemoBlocks(tenantId, updated);
      return updated.find((b) => b.id === blockId)!;
    }

    const { data, error } = await supabase
      .from('schedule_blocks')
      .update({ resolved_conflict_appointment_ids: nextIds })
      .eq('tenant_id', tenantId)
      .eq('id', blockId)
      .select('*')
      .single();

    if (error) throw error;
    return normalizeBlockRecord(data as ScheduleBlock);
  },

  async remove(tenantId: string, blockId: string, userId: string | null) {
    if (!tenantId) throw new Error('tenantId é obrigatório para scheduleBlocksApi.remove.');

    if (isLocalDemoActive()) {
      const current = readDemoBlocks(tenantId);
      const updated = current.map((b) =>
        b.id === blockId
          ? {
              ...b,
              status: 'cancelled' as const,
              removed_by: userId,
              removed_at: new Date().toISOString(),
            }
          : b,
      );
      writeDemoBlocks(tenantId, updated);
      return;
    }

    const { error } = await supabase
      .from('schedule_blocks')
      .update({
        status: 'cancelled',
        removed_by: userId,
        removed_at: new Date().toISOString(),
      })
      .eq('tenant_id', tenantId)
      .eq('id', blockId);

    if (error) throw error;
  },
};

function filterBlocksInRange(blocks: ScheduleBlock[], range: DateRange): ScheduleBlock[] {
  const hasAnyDateWithinRange = (block: ScheduleBlock) => {
    const rangeStart = dateKeyToDate(range.startDate).getTime();
    const rangeEnd = dateKeyToDate(range.endDate).getTime();

    if (block.recurrence_type === 'weekly' || block.recurrence_type === 'biweekly') {
      const start = dateKeyToDate(block.start_date).getTime();
      if (start > rangeEnd) return false;
      if (!block.recurrence_until) return true;
      const recurrenceEnd = dateKeyToDate(block.recurrence_until).getTime();
      return recurrenceEnd >= rangeStart;
    }

    const start = dateKeyToDate(block.start_date).getTime();
    const end = dateKeyToDate(block.end_date).getTime();
    return start <= rangeEnd && end >= rangeStart;
  };

  return blocks.filter(hasAnyDateWithinRange);
}
