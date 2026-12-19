import { comandaRepository } from '../../domain/comanda/repository';
import {
  checkoutApplicationService,
  type CheckoutCartItem,
  type CheckoutParticipant,
} from '../checkout';

export interface EditableComandaParticipant {
  id: string;
  staffId?: string | null;
  staffName: string;
  payoutType: string;
  payoutValue: number;
  role: string;
  affectsRevenue?: boolean;
  affectsCommission?: boolean;
}

export interface EditableComandaItemDraft {
  localKey: string;
  dbId?: string | null;
  type: 'service' | 'product';
  serviceId?: string | null;
  productId?: string | null;
  name: string;
  quantity: number;
  unitPrice: number;
  staffId?: string | null;
  staffName: string;
  participants: EditableComandaParticipant[];
}

export interface EditableComandaTotals {
  grossSubtotal: number;
  discount: number;
  netTotal: number;
}

const roundMoney = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

const normalizeRole = (role?: string | null): CheckoutParticipant['role'] => {
  if (role === 'assistant' || role === 'co_executor') return role;
  return 'primary';
};

const normalizePayoutType = (payoutType?: string | null): CheckoutParticipant['payout_type'] =>
  payoutType === 'fixed' ? 'fixed' : 'percentage';

/**
 * Computes rounded gross, clamped discount, and net total for an inline comanda draft.
 */
export function computeEditableComandaTotals(
  items: Pick<EditableComandaItemDraft, 'quantity' | 'unitPrice'>[],
  rawDiscount: number | string,
): EditableComandaTotals {
  const grossSubtotal = roundMoney(
    items.reduce((sum, item) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const unit = Math.max(0, Number(item.unitPrice) || 0);
      return sum + qty * unit;
    }, 0),
  );

  const parsedDiscount = Number(String(rawDiscount ?? '0').replace(',', '.'));
  const normalizedDiscount = Number.isFinite(parsedDiscount) && parsedDiscount > 0 ? roundMoney(parsedDiscount) : 0;
  const discount = Math.min(grossSubtotal, normalizedDiscount);
  const netTotal = Math.max(0, roundMoney(grossSubtotal - discount));

  return {
    grossSubtotal,
    discount,
    netTotal,
  };
}

/**
 * Maps editable draft items to the canonical CheckoutCartItem format used by item/participant sync.
 */
export function toCheckoutCartItemsFromDraft(
  items: EditableComandaItemDraft[],
): CheckoutCartItem[] {
  return items.map((item) => {
    const participants: CheckoutParticipant[] = (item.participants || [])
      .filter((participant) => Boolean(participant.staffId))
      .map((participant) => ({
        id: participant.id,
        professional_id: String(participant.staffId),
        professional_name: participant.staffName,
        role: normalizeRole(participant.role),
        payout_type: normalizePayoutType(participant.payoutType),
        payout_value: Number(participant.payoutValue || 0),
        affects_revenue: participant.affectsRevenue !== false,
        affects_commission: participant.affectsCommission !== false,
      }));

    return {
      id: item.dbId || item.localKey,
      dbId: item.dbId || undefined,
      type: item.type,
      name: item.name,
      price: roundMoney(Math.max(0, Number(item.unitPrice) || 0)),
      quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
      service_id: item.type === 'service' ? item.serviceId || undefined : undefined,
      product_id: item.type === 'product' ? item.productId || undefined : undefined,
      staff_id: item.staffId || undefined,
      execution_participants: participants.length > 0 ? participants : undefined,
    };
  });
}

export interface PersistOpenComandaEditsInput {
  tenantId: string;
  comandaId: string;
  items: EditableComandaItemDraft[];
  discount: number | string;
  itemsChanged: boolean;
}

/**
 * Persists open comanda item/discount edits before or without immediate settlement,
 * reusing CheckoutApplicationService for atomic item + participant synchronization.
 */
export async function persistOpenComandaEdits(
  input: PersistOpenComandaEditsInput,
): Promise<EditableComandaTotals> {
  const { tenantId, comandaId, items, discount, itemsChanged } = input;
  if (!tenantId || !comandaId) {
    throw new Error('Contexto inválido para atualizar a comanda.');
  }
  if (!items || items.length === 0) {
    throw new Error('A comanda deve manter pelo menos um item.');
  }

  const totals = computeEditableComandaTotals(items, discount);

  await comandaRepository.update(
    comandaId,
    {
      total: totals.netTotal,
      discount: totals.discount,
      updated_at: new Date().toISOString(),
    } as any,
    tenantId,
  );

  if (itemsChanged) {
    const cartItems = toCheckoutCartItemsFromDraft(items);
    const insertedIds = await checkoutApplicationService.syncItemsWithCompensation(
      comandaId,
      tenantId,
      cartItems,
    );
    await checkoutApplicationService.syncParticipants(
      comandaId,
      tenantId,
      insertedIds,
      cartItems,
    );
  }

  return totals;
}
