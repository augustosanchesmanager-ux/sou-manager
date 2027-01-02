import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  createAppointmentRpc: vi.fn(),
  tenantGetById: vi.fn(),
  publish: vi.fn(),
  comandaList: vi.fn(),
  comandaUpdate: vi.fn(),
  comandaItemList: vi.fn(),
  comandaItemUpdate: vi.fn(),
  getPaymentsByComandaIds: vi.fn(),
  appointmentGet: vi.fn(),
}));

vi.mock('../../domain/appointment/rpc-repository', () => ({
  appointmentRpcRepository: {
    createAppointmentRpc: mocks.createAppointmentRpc,
  },
}));

vi.mock('../../domain/tenant/repository', () => ({
  tenantRepository: {
    getById: mocks.tenantGetById,
  },
}));

vi.mock('../../domain/events/app-bus', () => ({
  appEventBus: {
    publish: mocks.publish,
  },
}));

vi.mock('../../domain/comanda/repository', () => ({
  comandaRepository: {
    list: mocks.comandaList,
    update: mocks.comandaUpdate,
  },
}));

vi.mock('../../domain/comanda/item-repository', () => ({
  comandaItemRepository: {
    list: mocks.comandaItemList,
    update: mocks.comandaItemUpdate,
  },
}));

vi.mock('../../domain/comanda/comandaPaymentRepository', () => ({
  comandaPaymentRepository: {
    getPaymentsByComandaIds: mocks.getPaymentsByComandaIds,
  },
}));

vi.mock('../../domain/appointment/repository', () => ({
  appointmentRepository: {
    get: mocks.appointmentGet,
  },
}));

import { createAppointment } from './lifecycle';
import { syncComandaForAppointmentUpdate } from './comandaSync';

describe('application/appointment pre-discount lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenantGetById.mockResolvedValue({ id: 't-1', first_appointment_at: '2026-01-01T00:00:00Z' });
    mocks.publish.mockResolvedValue(undefined);
    mocks.createAppointmentRpc.mockResolvedValue({
      data: {
        appointment_id: 'apt-1',
        comanda_id: 'cmd-1',
        service_price: 100,
        discount_amount: 20,
        total_price: 80,
      },
      error: null,
    });
  });

  // 4. Comanda born with discount via RPC
  it('should_forward_discount_params_so_comanda_is_born_with_discount', async () => {
    const result = await createAppointment({
      tenantId: 't-1',
      appSlug: 'barber',
      schema: 'barber',
      userId: 'mgr-1',
      clientName: 'Carlos Silva',
      staffId: 'staff-1',
      serviceIds: ['svc-1'],
      serviceNames: ['Corte + Barba'],
      totalPrice: 100,
      duration: 1,
      startTime: '2026-12-31T14:00:00.000Z',
      endTime: '2026-12-31T15:00:00.000Z',
      idempotencyKey: 'idem-1',
      discount: {
        type: 'fixed',
        value: 20,
        reason: 'Valor diferenciado combinado',
        actorRole: 'manager',
        actorUserId: 'mgr-1',
      },
    });

    expect(mocks.createAppointmentRpc).toHaveBeenCalledWith(
      'create_appointment_with_comanda',
      expect.objectContaining({
        p_price: 100,
        p_discount_type: 'fixed',
        p_discount_value: 20,
        p_discount_reason: 'Valor diferenciado combinado',
      }),
    );
    expect(result.comandaId).toBe('cmd-1');
    expect(result.discountAmount).toBe(20);
    expect(result.totalPrice).toBe(80);
  });

  it('should_reject_createAppointment_when_discount_has_no_reason', async () => {
    await expect(
      createAppointment({
        tenantId: 't-1',
        appSlug: 'barber',
        schema: 'barber',
        userId: 'mgr-1',
        clientName: 'Carlos Silva',
        staffId: 'staff-1',
        serviceIds: ['svc-1'],
        serviceNames: ['Corte'],
        totalPrice: 60,
        duration: 0.5,
        startTime: '2026-12-31T14:00:00.000Z',
        endTime: '2026-12-31T14:30:00.000Z',
        idempotencyKey: 'idem-2',
        discount: {
          type: 'fixed',
          value: 10,
          reason: '   ',
          actorRole: 'manager',
        },
      }),
    ).rejects.toThrow(/motivo/i);
    expect(mocks.createAppointmentRpc).not.toHaveBeenCalled();
  });

  it('should_reject_createAppointment_when_non_manager_tries_to_apply_discount', async () => {
    await expect(
      createAppointment({
        tenantId: 't-1',
        appSlug: 'barber',
        schema: 'barber',
        userId: 'barber-1',
        clientName: 'Carlos Silva',
        staffId: 'staff-1',
        serviceIds: ['svc-1'],
        serviceNames: ['Corte'],
        totalPrice: 60,
        duration: 0.5,
        startTime: '2026-12-31T14:00:00.000Z',
        endTime: '2026-12-31T14:30:00.000Z',
        idempotencyKey: 'idem-3',
        discount: {
          type: 'percent',
          value: 15,
          reason: 'Desconto não autorizado',
          actorRole: 'barber',
        },
      }),
    ).rejects.toThrow(/gestores/i);
    expect(mocks.createAppointmentRpc).not.toHaveBeenCalled();
  });

  // 4b. Preserved when editing appointment
  it('should_preserve_existing_discount_when_syncComandaForAppointmentUpdate_recalculates_total', async () => {
    mocks.getPaymentsByComandaIds.mockResolvedValue([]);
    mocks.comandaItemList.mockResolvedValue([
      { id: 'ci-1', service_id: 'svc-1', product_name: 'Corte', quantity: 1, unit_price: 100, staff_id: 'staff-1' },
    ]);
    mocks.comandaItemUpdate.mockResolvedValue(undefined);
    mocks.comandaUpdate.mockResolvedValue(undefined);

    await syncComandaForAppointmentUpdate({
      tenantId: 't-1',
      appointmentId: 'apt-1',
      serviceId: 'svc-1',
      serviceName: 'Corte Premium',
      unitPrice: 120,
      previousAppointment: { service_id: 'svc-1', staff_id: 'staff-1' },
      comandas: [
        {
          id: 'cmd-1',
          tenant_id: 't-1',
          client_id: 'cli-1',
          appointment_id: 'apt-1',
          staff_id: 'staff-1',
          status: 'open',
          total: 80,
          discount: 20,
          discount_origin: 'appointment',
          payment_method: null,
          created_at: '2026-12-31T12:00:00.000Z',
          closed_at: null,
        },
      ],
    });

    // Gross updated to 120, existing discount 20 preserved -> net total = 100
    expect(mocks.comandaUpdate).toHaveBeenCalledWith(
      'cmd-1',
      expect.objectContaining({ total: 100 }),
      't-1',
    );
  });
});
