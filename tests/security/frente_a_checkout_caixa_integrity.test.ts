import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TransactionRepository } from '../../domain/transaction/repository';
import { checkoutApplicationService } from '../../application/checkout';

describe('Frente A — Integridade Financeira (Checkout & Caixa)', () => {
  it('should_validate_voucher_without_double_subtraction_when_manual_discount_is_zero', () => {
    const errors = checkoutApplicationService.validateFinishRequest({
      tenantId: '11111111-1111-4111-8111-111111111111',
      appSlug: 'barber',
      schema: 'public',
      userId: '22222222-2222-4222-8222-222222222222',
      comandaId: null,
      cart: [
        {
          id: 'item-1',
          type: 'service',
          itemId: 'svc-1',
          name: 'Corte Degradê',
          price: 100,
          quantity: 1,
          staff_id: 'staff-1',
        },
      ],
      client: { id: 'client-1', name: 'Carlos', phone: '11999999999' },
      total: 80,
      discountValue: 0,
      voucherDiscount: 20,
      voucherId: 'voucher-1',
      voucherCode: 'DESC20',
      paymentStatus: 'paid',
      paymentMethod: 'pix',
      paymentDescription: '',
      closureMode: 'standard',
      closureNote: '',
      relatedAppointmentId: null,
      shouldApplyFinancialEffects: true,
      shouldDeductMembershipCredits: false,
      isLegacyClubSettlement: false,
      legacyReferenceMonth: '',
      canCloseWithAdministrativeOrigin: false,
      shouldSettleZeroWithAudit: false,
      zeroCloseOrigin: 'standard',
      zeroCloseReason: '',
      zeroClosePin: '',
      creditItems: [],
      chefClubInfo: null,
      shouldCollectDiscountAudit: false,
      discountAuditDraft: null,
      discountBearer: 'house',
      internalSettlementTitle: '',
      incomeCategory: 'Venda de Balcao',
      terminalSnapshot: null,
      cashAudit: null,
    } as any);

    expect(errors).toEqual([]);
  });

  it('should_filter_status_paid_and_paginate_in_listTypeAmountsBefore', async () => {
    const page1 = Array.from({ length: 1000 }, () => ({ type: 'income', amount: 10 }));
    const page2 = [{ type: 'expense', amount: 25 }];

    const rangeMock = vi
      .fn()
      .mockResolvedValueOnce({ data: page1, error: null })
      .mockResolvedValueOnce({ data: page2, error: null });
    const eqStatusMock = vi.fn().mockReturnValue({ range: rangeMock });
    const ltMock = vi.fn().mockReturnValue({ eq: eqStatusMock });
    const eqTenantMock = vi.fn().mockReturnValue({ lt: ltMock });
    const selectMock = vi.fn().mockReturnValue({ eq: eqTenantMock });
    const fromMock = vi.fn().mockReturnValue({ select: selectMock });

    const repo = new TransactionRepository({ from: fromMock } as any);
    const rows = await repo.listTypeAmountsBefore('tenant-1', '2026-12-01T00:00:00.000-03:00');

    expect(rows).toHaveLength(1001);
    expect(eqStatusMock).toHaveBeenCalledWith('status', 'paid');
    expect(rangeMock).toHaveBeenNthCalledWith(1, 0, 999);
    expect(rangeMock).toHaveBeenNthCalledWith(2, 1000, 1999);
  });

  it('should_enforce_paid_status_and_previousBalance_chart_alignment_in_cashflow_and_checkout', () => {
    const checkoutSrc = readFileSync(resolve(process.cwd(), 'pages/Checkout.tsx'), 'utf-8');
    const cashflowSrc = readFileSync(resolve(process.cwd(), 'pages/Cashflow.tsx'), 'utf-8');
    const loadersSrc = readFileSync(resolve(process.cwd(), 'application/cashClosing/loaders.ts'), 'utf-8');

    expect(checkoutSrc).toContain('const effectiveManualDiscount = appliedVoucher ? 0 : discountValue;');
    expect(checkoutSrc).toContain('const effectiveVoucherDiscount = appliedVoucher ? discountValue : 0;');
    expect(checkoutSrc).toContain('computePaymentFeeSnapshot(remainingToPay, resolvedTerms, new Date())');

    expect(cashflowSrc).toContain("status: 'paid'");
    expect(cashflowSrc).toContain('let runningBalance = previousBalance;');
    expect(cashflowSrc).toContain('filteredEntries.reduce');
    expect(cashflowSrc).not.toContain('listTypeAmountsBefore(tenantId, startIso).catch(() => [])');

    expect(loadersSrc).toContain("transactionRepository.list(tenantId, { dateFrom: start, dateTo: end, status: 'paid' })");
  });
});
