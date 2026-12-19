import { describe, it, expect, vi, beforeEach } from 'vitest';
import { scheduleBlockApplicationService } from './scheduleBlock';
import { appointmentRepository } from '../domain/appointment/repository';
import { scheduleBlocksApi } from '../services/scheduleBlocksApi';

vi.mock('../domain/appointment/repository', () => ({
  appointmentRepository: {
    list: vi.fn(),
    update: vi.fn(),
  },
}));

vi.mock('../services/scheduleBlocksApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/scheduleBlocksApi')>();
  return {
    ...actual,
    scheduleBlocksApi: {
      ...actual.scheduleBlocksApi,
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      approveRequest: vi.fn(),
      rejectRequest: vi.fn(),
      resolveConflictAppointment: vi.fn(),
      listByRange: vi.fn(),
      listHistory: vi.fn(),
    },
  };
});

describe('application/scheduleBlock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should_filter_impacted_appointments_by_time_range_in_local_timezone', async () => {
    vi.mocked(appointmentRepository.list).mockResolvedValue([
      {
        id: 'apt-morning',
        tenant_id: 't1',
        client_id: 'c1',
        client_name: 'João',
        client_phone: '11999999999',
        staff_id: 's1',
        staff_name: 'Carlos',
        service_id: 'srv1',
        service_name: 'Corte',
        start_time: '2026-12-20T09:00:00-03:00',
        end_time: '2026-12-20T09:45:00-03:00',
        duration: 0.75,
        price: 50,
        status: 'confirmed',
        notes: '',
        source: 'manual',
        hidden_from_schedule: false,
        cancellation_reason: null,
        cancellation_type: null,
        cancelled_at: null,
        cancelled_by_user_id: null,
        created_at: '',
      },
      {
        id: 'apt-lunch',
        tenant_id: 't1',
        client_id: 'c2',
        client_name: 'Pedro',
        client_phone: '11988888888',
        staff_id: 's1',
        staff_name: 'Carlos',
        service_id: 'srv1',
        service_name: 'Barba',
        start_time: '2026-12-20T12:30:00-03:00',
        end_time: '2026-12-20T13:00:00-03:00',
        duration: 0.5,
        price: 40,
        status: 'confirmed',
        notes: '',
        source: 'manual',
        hidden_from_schedule: false,
        cancellation_reason: null,
        cancellation_type: null,
        cancelled_at: null,
        cancelled_by_user_id: null,
        created_at: '',
      },
    ]);

    const result = await scheduleBlockApplicationService.findImpactedAppointments('t1', {
      professional_id: 's1',
      block_type: 'time_range',
      start_date: '2026-12-20',
      end_date: '2026-12-20',
      start_time: '12:00',
      end_time: '13:30',
      reason: 'Almoço',
    });

    expect(result.count).toBe(1);
    expect(result.appointments[0].id).toBe('apt-lunch');
    expect(result.appointments[0].clientName).toBe('Pedro');
  });

  it('should_create_pending_request_when_requestTimeOff_is_called', async () => {
    vi.mocked(scheduleBlocksApi.create).mockResolvedValue({
      id: 'blk-req-1',
      tenant_id: 't1',
      professional_id: 's1',
      block_type: 'full_day',
      category: 'folga',
      approval_status: 'pending',
      start_date: '2026-12-24',
      end_date: '2026-12-24',
      start_time: null,
      end_time: null,
      reason: 'Folga solicitada',
      notes: null,
      recurrence_type: 'none',
      recurrence_until: null,
      existing_appointments_action: 'review',
      created_by: 'u1',
      removed_by: null,
      removed_at: null,
      created_at: '',
      updated_at: '',
      status: 'active',
    });

    const created = await scheduleBlockApplicationService.requestTimeOff({
      tenantId: 't1',
      userId: 'u1',
      payload: {
        professional_id: 's1',
        block_type: 'full_day',
        category: 'folga',
        start_date: '2026-12-24',
        end_date: '2026-12-24',
        reason: 'Folga solicitada',
      },
    });

    expect(scheduleBlocksApi.create).toHaveBeenCalledWith(
      't1',
      'u1',
      expect.objectContaining({
        approval_status: 'pending',
        requested_by: 'u1',
      }),
    );
    expect(created.approval_status).toBe('pending');
  });

  it('should_exclude_already_resolved_appointments_from_pending_conflicts', async () => {
    vi.mocked(scheduleBlocksApi.listByRange).mockResolvedValue([
      {
        id: 'blk-1',
        tenant_id: 't1',
        professional_id: 's1',
        block_type: 'full_day',
        category: 'folga',
        approval_status: 'approved',
        start_date: '2026-12-20',
        end_date: '2026-12-20',
        start_time: null,
        end_time: null,
        reason: 'Folga',
        notes: null,
        recurrence_type: 'none',
        recurrence_until: null,
        existing_appointments_action: 'review',
        resolved_conflict_appointment_ids: ['apt-1'],
        created_by: null,
        removed_by: null,
        removed_at: null,
        created_at: '',
        updated_at: '',
        status: 'active',
      },
    ]);

    vi.mocked(appointmentRepository.list).mockResolvedValue([
      {
        id: 'apt-1',
        tenant_id: 't1',
        client_id: 'c1',
        client_name: 'Já resolvido',
        client_phone: '',
        staff_id: 's1',
        staff_name: 'Carlos',
        service_id: null,
        service_name: 'Corte',
        start_time: '2026-12-20T10:00:00-03:00',
        end_time: '2026-12-20T10:30:00-03:00',
        duration: 0.5,
        price: 50,
        status: 'confirmed',
        notes: '',
        source: 'manual',
        hidden_from_schedule: false,
        cancellation_reason: null,
        cancellation_type: null,
        cancelled_at: null,
        cancelled_by_user_id: null,
        created_at: '',
      },
      {
        id: 'apt-2',
        tenant_id: 't1',
        client_id: 'c2',
        client_name: 'Pendente',
        client_phone: '11999998888',
        staff_id: 's1',
        staff_name: 'Carlos',
        service_id: null,
        service_name: 'Barba',
        start_time: '2026-12-20T14:00:00-03:00',
        end_time: '2026-12-20T14:30:00-03:00',
        duration: 0.5,
        price: 40,
        status: 'confirmed',
        notes: '',
        source: 'manual',
        hidden_from_schedule: false,
        cancellation_reason: null,
        cancellation_type: null,
        cancelled_at: null,
        cancelled_by_user_id: null,
        created_at: '',
      },
    ]);

    const conflicts = await scheduleBlockApplicationService.listPendingConflicts('t1');
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].appointment.id).toBe('apt-2');
  });
});
