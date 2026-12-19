import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  computeEditableComandaTotals,
  persistOpenComandaEdits,
  toCheckoutCartItemsFromDraft,
  type EditableComandaItemDraft,
} from './comandaEdit';

const mockComandaUpdate = vi.fn();
const mockSyncItemsWithCompensation = vi.fn();
const mockSyncParticipants = vi.fn();

vi.mock('../../domain/comanda/repository', () => ({
  comandaRepository: {
    update: (...args: unknown[]) => mockComandaUpdate(...args),
  },
}));

vi.mock('../checkout', () => ({
  checkoutApplicationService: {
    syncItemsWithCompensation: (...args: unknown[]) => mockSyncItemsWithCompensation(...args),
    syncParticipants: (...args: unknown[]) => mockSyncParticipants(...args),
  },
}));

const sampleItem: EditableComandaItemDraft = {
  localKey: 'item-1',
  dbId: 'db-item-1',
  type: 'service',
  serviceId: 'srv-1',
  productId: null,
  name: 'Corte Degrade',
  quantity: 1,
  unitPrice: 60,
  staffId: 'staff-1',
  staffName: 'Carlos',
  participants: [
    {
      id: 'part-1',
      staffId: 'staff-1',
      staffName: 'Carlos',
      payoutType: 'percentage',
      payoutValue: 100,
      role: 'primary',
    },
  ],
};

describe('comandaEdit helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockComandaUpdate.mockResolvedValue({});
    mockSyncItemsWithCompensation.mockResolvedValue(['new-item-id-1']);
    mockSyncParticipants.mockResolvedValue(undefined);
  });

  it('should_compute_totals_and_clamp_discount_to_gross_subtotal', () => {
    expect(computeEditableComandaTotals([{ quantity: 2, unitPrice: 45 }], '10,50')).toEqual({
      grossSubtotal: 90,
      discount: 10.5,
      netTotal: 79.5,
    });

    expect(computeEditableComandaTotals([{ quantity: 1, unitPrice: 50 }], 120)).toEqual({
      grossSubtotal: 50,
      discount: 50,
      netTotal: 0,
    });
  });

  it('should_update_header_only_when_only_discount_changed', async () => {
    const res = await persistOpenComandaEdits({
      tenantId: 'tenant-1',
      comandaId: 'cmd-1',
      items: [sampleItem],
      discount: 10,
      itemsChanged: false,
    });

    expect(res).toEqual({ grossSubtotal: 60, discount: 10, netTotal: 50 });
    expect(mockComandaUpdate).toHaveBeenCalledWith(
      'cmd-1',
      expect.objectContaining({ total: 50, discount: 10 }),
      'tenant-1',
    );
    expect(mockSyncItemsWithCompensation).not.toHaveBeenCalled();
    expect(mockSyncParticipants).not.toHaveBeenCalled();
  });

  it('should_sync_items_and_participants_when_items_changed', async () => {
    const extraProduct: EditableComandaItemDraft = {
      localKey: 'item-2',
      dbId: null,
      type: 'product',
      serviceId: null,
      productId: 'prod-1',
      name: 'Pomada Matte',
      quantity: 1,
      unitPrice: 35,
      staffId: 'staff-1',
      staffName: 'Carlos',
      participants: [],
    };
    mockSyncItemsWithCompensation.mockResolvedValue(['inserted-1', 'inserted-2']);

    const res = await persistOpenComandaEdits({
      tenantId: 'tenant-1',
      comandaId: 'cmd-1',
      items: [sampleItem, extraProduct],
      discount: 5,
      itemsChanged: true,
    });

    expect(res).toEqual({ grossSubtotal: 95, discount: 5, netTotal: 90 });
    const mapped = toCheckoutCartItemsFromDraft([sampleItem, extraProduct]);
    expect(mockSyncItemsWithCompensation).toHaveBeenCalledWith('cmd-1', 'tenant-1', mapped);
    expect(mockSyncParticipants).toHaveBeenCalledWith(
      'cmd-1',
      'tenant-1',
      ['inserted-1', 'inserted-2'],
      mapped,
    );
  });

  it('should_reject_saving_comanda_without_items', async () => {
    await expect(
      persistOpenComandaEdits({
        tenantId: 'tenant-1',
        comandaId: 'cmd-1',
        items: [],
        discount: 0,
        itemsChanged: true,
      }),
    ).rejects.toThrow('A comanda deve manter pelo menos um item.');
    expect(mockComandaUpdate).not.toHaveBeenCalled();
  });
});
