/**
 * [SMG][APPLICATION][SCHEDULE_BLOCK] ScheduleBlockApplicationService
 *
 * RESPONSABILIDADE: Orquestra o CRUD, solicitações, aprovações e resolução de conflitos
 * de folgas, férias, feriados e bloqueios de agenda.
 */

import {
  scheduleBlocksApi,
  detectBlockConflicts,
  blockAppliesToDate,
  blockMatchesProfessional,
  blockOverlapsTimeRange,
  type ScheduleBlock,
  type ScheduleBlockInput,
  type ScheduleBlockRecurrence,
  type ExistingAppointmentsAction,
} from '../services/scheduleBlocksApi';
import {
  inferBlockCategory,
  type ScheduleBlockCategory,
} from '../domain/scheduleBlock/categories';
import { appointmentRepository } from '../domain/appointment/repository';
import { cancelAppointment } from './appointment/lifecycle';
import { getLocalDayRangeIso, getTodayDateKey, toLocalDateKey } from '../src/utils/dateTimezone';

// ─── Types ───────────────────────────────────────────────────────

export interface ValidateBlockParams {
  reason: string;
  startDate: string;
  endDate: string;
  startTime?: string | null;
  endTime?: string | null;
  blockType: 'full_day' | 'time_range';
  category?: ScheduleBlockCategory;
  recurrenceType: ScheduleBlockRecurrence;
  recurrenceUntil?: string | null;
  recurrenceWeekdays?: number[] | null;
  professionalId?: string | null;
}

export interface SaveBlockParams {
  tenantId: string;
  userId: string;
  editingBlockId?: string;
  payload: ScheduleBlockInput;
  existingAppointmentsAction: ExistingAppointmentsAction;
}

export interface DeleteBlockParams {
  tenantId: string;
  blockId: string;
  userId: string;
}

export interface ConflictCheckResult {
  hasConflicts: boolean;
  conflictingBlocks: ScheduleBlock[];
}

export interface ImpactedAppointmentItem {
  id: string;
  clientName: string;
  clientPhone: string;
  serviceName: string;
  staffId: string | null;
  staffName: string;
  startTime: string;
  endTime: string;
  duration: number;
  status: string;
}

export interface ImpactedAppointmentsResult {
  count: number;
  appointments: ImpactedAppointmentItem[];
}

export interface PendingBlockConflictItem {
  block: ScheduleBlock;
  appointment: ImpactedAppointmentItem;
}

// ─── Errors ──────────────────────────────────────────────────────

export class ScheduleBlockError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ScheduleBlockError';
  }
}

// ─── Helpers ─────────────────────────────────────────────────────

const saoPauloTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function getLocalDecimalHour(isoString: string): number {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 0;
  const parts = saoPauloTimeFormatter.formatToParts(d);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return h + m / 60;
}

function addDaysToKey(dateKey: string, days: number): string {
  const d = new Date(`${dateKey}T12:00:00`);
  d.setDate(d.getDate() + days);
  return toLocalDateKey(d);
}

function draftToEvaluableBlock(draft: ScheduleBlockInput): ScheduleBlock {
  return {
    id: 'draft',
    tenant_id: '',
    professional_id: draft.professional_id,
    block_type: draft.block_type,
    category: inferBlockCategory(draft),
    approval_status: 'approved',
    start_date: draft.start_date,
    end_date: draft.end_date,
    start_time: draft.start_time ?? null,
    end_time: draft.end_time ?? null,
    reason: draft.reason,
    notes: draft.notes ?? null,
    recurrence_type: draft.recurrence_type || 'none',
    recurrence_until: draft.recurrence_until ?? null,
    recurrence_weekdays: draft.recurrence_weekdays ?? null,
    recurrence_interval_weeks: draft.recurrence_interval_weeks ?? (draft.recurrence_type === 'biweekly' ? 2 : 1),
    existing_appointments_action: draft.existing_appointments_action || 'keep',
    resolved_conflict_appointment_ids: [],
    created_by: null,
    removed_by: null,
    removed_at: null,
    created_at: '',
    updated_at: '',
    status: 'active',
  };
}

function doesAppointmentOverlapBlock(
  apt: {
    id: string;
    staff_id: string | null;
    start_time: string;
    end_time: string;
    duration: number;
    status: string;
  },
  block: ScheduleBlock,
): boolean {
  const normalizedStatus = (apt.status || '').toLowerCase();
  if (normalizedStatus === 'cancelled' || normalizedStatus === 'canceled' || normalizedStatus === 'no_show') {
    return false;
  }
  if (!blockMatchesProfessional(block, apt.staff_id)) return false;

  const aptDateKey = toLocalDateKey(apt.start_time);
  if (!aptDateKey || !blockAppliesToDate(block, aptDateKey, { includePending: true })) {
    return false;
  }

  if (block.block_type === 'full_day') return true;

  const aptStartDec = getLocalDecimalHour(apt.start_time);
  const aptEndDec = apt.end_time
    ? Math.max(aptStartDec + 0.25, getLocalDecimalHour(apt.end_time))
    : aptStartDec + Math.max(apt.duration || 0.5, 0.25);

  return blockOverlapsTimeRange(block, aptStartDec, aptEndDec);
}

// ─── Service ─────────────────────────────────────────────────────

class ScheduleBlockApplicationServiceImpl {
  validateBlock(params: ValidateBlockParams): string[] {
    const errors: string[] = [];

    if (!params.reason.trim()) {
      errors.push('Motivo é obrigatório.');
    }
    if (!params.startDate) {
      errors.push('Data de início é obrigatória.');
    }
    if (!params.endDate) {
      errors.push('Data de fim é obrigatória.');
    }
    if (params.startDate && params.endDate && params.endDate < params.startDate) {
      errors.push('Data de fim não pode ser anterior à data de início.');
    }
    if (params.blockType === 'time_range') {
      if (!params.startTime || !params.endTime) {
        errors.push('Horário de início e fim são obrigatórios para bloqueio por horário.');
      }
      if (params.startTime && params.endTime && params.endTime <= params.startTime) {
        errors.push('Horário de fim deve ser posterior ao horário de início.');
      }
    }
    if (params.recurrenceType !== 'none') {
      if (params.recurrenceUntil && params.recurrenceUntil < params.startDate) {
        errors.push('Data de fim da recorrência não pode ser anterior à data de início.');
      }
      if (params.recurrenceWeekdays && params.recurrenceWeekdays.length === 0) {
        errors.push('Selecione ao menos um dia da semana para a recorrência.');
      }
    }

    return errors;
  }

  async checkConflicts(
    tenantId: string,
    draft: ScheduleBlockInput,
    excludeBlockId?: string,
  ): Promise<ConflictCheckResult> {
    const existing = await scheduleBlocksApi.listHistory(tenantId);
    const filtered = excludeBlockId
      ? existing.filter((b) => b.id !== excludeBlockId)
      : existing;

    const conflicts = detectBlockConflicts(filtered, draft);

    return {
      hasConflicts: conflicts.length > 0,
      conflictingBlocks: conflicts,
    };
  }

  async findImpactedAppointments(
    tenantId: string,
    draft: ScheduleBlockInput,
  ): Promise<ImpactedAppointmentsResult> {
    const isRecurring = draft.recurrence_type && draft.recurrence_type !== 'none';
    const maxLookaheadEnd = addDaysToKey(draft.start_date, 90);
    const effectiveEnd = isRecurring
      ? (draft.recurrence_until && draft.recurrence_until < maxLookaheadEnd ? draft.recurrence_until : maxLookaheadEnd)
      : draft.end_date;

    const { startIso } = getLocalDayRangeIso(draft.start_date);
    const { endIso } = getLocalDayRangeIso(effectiveEnd >= draft.start_date ? effectiveEnd : draft.start_date);

    const appointments = await appointmentRepository.list(tenantId, {
      startTimeFrom: startIso,
      startTimeTo: endIso,
    });

    const evaluable = draftToEvaluableBlock(draft);
    const impacted = appointments.filter((apt) => doesAppointmentOverlapBlock(apt, evaluable));

    return {
      count: impacted.length,
      appointments: impacted.map((apt) => ({
        id: apt.id,
        clientName: apt.client_name,
        clientPhone: apt.client_phone,
        serviceName: apt.service_name,
        staffId: apt.staff_id,
        staffName: apt.staff_name,
        startTime: apt.start_time,
        endTime: apt.end_time,
        duration: apt.duration,
        status: apt.status,
      })),
    };
  }

  async listPendingConflicts(
    tenantId: string,
    preloadedBlocks?: ScheduleBlock[],
  ): Promise<PendingBlockConflictItem[]> {
    const todayKey = getTodayDateKey();
    const horizonKey = addDaysToKey(todayKey, 90);
    const blocks = preloadedBlocks ?? (await scheduleBlocksApi.listByRange(tenantId, {
      startDate: todayKey,
      endDate: horizonKey,
    }));

    const reviewBlocks = blocks.filter(
      (b) =>
        b.status === 'active' &&
        (b.approval_status || 'approved') === 'approved' &&
        b.existing_appointments_action === 'review',
    );

    if (reviewBlocks.length === 0) return [];

    const { startIso } = getLocalDayRangeIso(todayKey);
    const { endIso } = getLocalDayRangeIso(horizonKey);
    const appointments = await appointmentRepository.list(tenantId, {
      startTimeFrom: startIso,
      startTimeTo: endIso,
    });

    const items: PendingBlockConflictItem[] = [];
    for (const block of reviewBlocks) {
      const resolvedIds = new Set(block.resolved_conflict_appointment_ids || []);
      for (const apt of appointments) {
        if (resolvedIds.has(apt.id)) continue;
        if (!doesAppointmentOverlapBlock(apt, block)) continue;
        items.push({
          block,
          appointment: {
            id: apt.id,
            clientName: apt.client_name,
            clientPhone: apt.client_phone,
            serviceName: apt.service_name,
            staffId: apt.staff_id,
            staffName: apt.staff_name,
            startTime: apt.start_time,
            endTime: apt.end_time,
            duration: apt.duration,
            status: apt.status,
          },
        });
      }
    }

    return items.sort((a, b) => a.appointment.startTime.localeCompare(b.appointment.startTime));
  }

  async saveBlock(params: SaveBlockParams): Promise<ScheduleBlock> {
    const { tenantId, userId, editingBlockId, payload, existingAppointmentsAction } = params;

    const blockData: ScheduleBlockInput = {
      ...payload,
      existing_appointments_action: existingAppointmentsAction,
    };

    const block = editingBlockId
      ? await scheduleBlocksApi.update(tenantId, editingBlockId, blockData)
      : await scheduleBlocksApi.create(tenantId, userId, blockData);

    if (existingAppointmentsAction === 'cancel' && (block.approval_status || 'approved') === 'approved') {
      const impacted = await this.findImpactedAppointments(tenantId, blockData);
      for (const apt of impacted.appointments) {
        try {
          await cancelAppointment({
            tenantId,
            appointmentId: apt.id,
            cancellationType: 'other',
            cancellationReason: `Cancelado por bloqueio: ${blockData.reason}`,
            userId,
            paymentDecision: 'remarcar',
          });
        } catch (err) {
          console.warn('[SMG][SCHEDULE_BLOCK] Falha ao cancelar agendamento impactado:', {
            appointmentId: apt.id,
            blockId: block.id,
            error: err,
          });
        }
      }
    }

    return block;
  }

  async requestTimeOff(params: {
    tenantId: string;
    userId: string;
    payload: ScheduleBlockInput;
  }): Promise<ScheduleBlock> {
    return scheduleBlocksApi.create(params.tenantId, params.userId, {
      ...params.payload,
      approval_status: 'pending',
      requested_by: params.userId,
      existing_appointments_action: params.payload.existing_appointments_action || 'review',
    });
  }

  async approveRequest(params: {
    tenantId: string;
    blockId: string;
    reviewerUserId: string;
    existingAppointmentsAction: ExistingAppointmentsAction;
  }): Promise<ScheduleBlock> {
    const approved = await scheduleBlocksApi.approveRequest(
      params.tenantId,
      params.blockId,
      params.reviewerUserId,
      params.existingAppointmentsAction,
    );

    if (params.existingAppointmentsAction === 'cancel') {
      const impacted = await this.findImpactedAppointments(params.tenantId, approved);
      for (const apt of impacted.appointments) {
        try {
          await cancelAppointment({
            tenantId: params.tenantId,
            appointmentId: apt.id,
            cancellationType: 'other',
            cancellationReason: `Cancelado por folga aprovada: ${approved.reason}`,
            userId: params.reviewerUserId,
            paymentDecision: 'remarcar',
          });
        } catch (err) {
          console.warn('[SMG][SCHEDULE_BLOCK] Falha ao cancelar agendamento ao aprovar folga:', {
            appointmentId: apt.id,
            blockId: approved.id,
            error: err,
          });
        }
      }
    }

    return approved;
  }

  async rejectRequest(params: {
    tenantId: string;
    blockId: string;
    reviewerUserId: string;
    rejectionReason?: string | null;
  }): Promise<ScheduleBlock> {
    return scheduleBlocksApi.rejectRequest(
      params.tenantId,
      params.blockId,
      params.reviewerUserId,
      params.rejectionReason,
    );
  }

  async rescheduleImpactedAppointment(params: {
    tenantId: string;
    block: ScheduleBlock;
    appointmentId: string;
    newStaffId: string | null;
    newStaffName: string;
    newStartTimeIso: string;
    newEndTimeIso: string;
  }): Promise<void> {
    await appointmentRepository.update(
      params.appointmentId,
      {
        staff_id: params.newStaffId,
        staff_name: params.newStaffName,
        start_time: params.newStartTimeIso,
        end_time: params.newEndTimeIso,
      },
      params.tenantId,
    );

    await scheduleBlocksApi.resolveConflictAppointment(
      params.tenantId,
      params.block.id,
      params.appointmentId,
      params.block.resolved_conflict_appointment_ids || [],
    );
  }

  async dismissConflictAppointment(params: {
    tenantId: string;
    block: ScheduleBlock;
    appointmentId: string;
  }): Promise<ScheduleBlock> {
    return scheduleBlocksApi.resolveConflictAppointment(
      params.tenantId,
      params.block.id,
      params.appointmentId,
      params.block.resolved_conflict_appointment_ids || [],
    );
  }

  async deleteBlock(params: DeleteBlockParams): Promise<void> {
    await scheduleBlocksApi.remove(params.tenantId, params.blockId, params.userId);
  }

  async listBlocks(
    tenantId: string,
    startDate: string,
    endDate: string,
  ): Promise<ScheduleBlock[]> {
    return scheduleBlocksApi.listByRange(tenantId, { startDate, endDate });
  }
}

export const scheduleBlockApplicationService = new ScheduleBlockApplicationServiceImpl();
