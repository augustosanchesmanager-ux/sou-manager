import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Client } from '../../../domain/client/types';

const { insertMock, updateMock, eqMock, inMock } = vi.hoisted(() => ({
  insertMock: vi.fn(),
  updateMock: vi.fn(),
  eqMock: vi.fn(),
  inMock: vi.fn(),
}));

vi.mock('../../../services/supabaseClient', () => ({
  getClientForTable: vi.fn(() => ({
    from: vi.fn(() => ({
      insert: insertMock,
      update: updateMock,
    })),
  })),
}));

import {
  canManageFixedSchedules,
  recurringScheduleService,
} from './recurringScheduleService';

const makeClient = (overrides: Partial<Client> = {}): Client => ({
  id: 'c1',
  name: 'João Teste',
  email: 'joao@example.com',
  phone: '11999998888',
  last_visit: '',
  last_service: '',
  total_spent: 0,
  status: 'active',
  avatar: '',
  birthday: '',
  ...overrides,
});

describe('recurringScheduleService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    insertMock.mockResolvedValue({ error: null });
    inMock.mockResolvedValue({ error: null });
    eqMock.mockReturnValue({
      eq: eqMock,
      in: inMock,
      then: (resolve: (v: { error: null }) => void) => resolve({ error: null }),
    });
    updateMock.mockReturnValue({
      eq: eqMock,
    });
  });

  it('should_enforce_rbac_for_barber_vs_manager_roles', () => {
    expect(canManageFixedSchedules('owner')).toBe(true);
    expect(canManageFixedSchedules('admin')).toBe(true);
    expect(canManageFixedSchedules('manager')).toBe(true);
    expect(canManageFixedSchedules('receptionist')).toBe(true);
    expect(canManageFixedSchedules('barber')).toBe(false);
  });

  it('should_reject_batch_generation_when_role_is_barber', async () => {
    await expect(
      recurringScheduleService.generateWeekFixedAppointments(
        'tenant-1',
        [],
        new Map(),
        'barber'
      )
    ).rejects.toThrow('Permissão insuficiente');
  });

  it('should_insert_pending_recurring_appointments_scoped_by_tenant', async () => {
    const count = await recurringScheduleService.generateWeekFixedAppointments(
      'tenant-1',
      [
        {
          entry: {
            clientId: 'c1',
            clientName: 'João Teste',
            clientPhone: '11999998888',
            frequency: 'weekly',
            weekday: 5,
            time: '18:00',
            staffId: 's1',
            staffName: 'Barbeiro 1',
            serviceId: 'srv1',
            serviceName: 'Corte',
            durationMinutes: 30,
            isActive: true,
            anchorDate: '2026-12-25',
          },
          dateYmd: '2026-12-25',
          startIso: '2026-12-25T21:00:00.000Z',
          endIso: '2026-12-25T21:30:00.000Z',
        },
      ],
      new Map([['srv1', { id: 'srv1', name: 'Corte', price: 60, duration: 30 }]]),
      'receptionist'
    );

    expect(count).toBe(1);
    expect(insertMock).toHaveBeenCalledWith([
      expect.objectContaining({
        tenant_id: 'tenant-1',
        client_id: 'c1',
        status: 'pending',
        is_recurring: true,
      }),
    ]);
  });

  it('should_expire_overdue_pending_appointments_for_tenant', async () => {
    const expired = await recurringScheduleService.expireOverduePendingFixedAppointments(
      'tenant-1',
      ['apt-1', 'apt-2'],
      'owner'
    );

    expect(expired).toBe(2);
    expect(eqMock).toHaveBeenCalledWith('tenant_id', 'tenant-1');
    expect(inMock).toHaveBeenCalledWith('id', ['apt-1', 'apt-2']);
  });

  it('should_prevent_duplicate_phone_when_updating_client_profile', async () => {
    const c1 = makeClient({ id: 'c1', name: 'Cliente 1', phone: '11999998888' });
    const c2 = makeClient({ id: 'c2', name: 'Cliente 2', phone: '11988887777' });

    await expect(
      recurringScheduleService.updateClientProfileSafe(
        'tenant-1',
        c1,
        { name: 'Cliente 1 Editado', phone: '(11) 98888-7777' },
        [c1, c2],
        'receptionist'
      )
    ).rejects.toThrow('Já existe outro cliente cadastrado com este WhatsApp');

    await recurringScheduleService.updateClientProfileSafe(
      'tenant-1',
      c1,
      { name: 'Cliente 1 Editado', phone: '(11) 97777-6666', notes: 'VIP' },
      [c1, c2],
      'receptionist'
    );

    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Cliente 1 Editado',
        phone: '11977776666',
        notes: 'VIP',
      })
    );
    expect(eqMock).toHaveBeenCalledWith('id', 'c1');
    expect(eqMock).toHaveBeenCalledWith('tenant_id', 'tenant-1');
  });
});
