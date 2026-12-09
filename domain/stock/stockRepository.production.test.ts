import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockRpc = vi.fn();
const mockFrom = vi.fn();
const mockGetClientForTable = vi.fn();

vi.mock('../../src/lib/supabase/client', () => ({
    hasSupabaseEnv: true,
    isLocalDemoEnabled: () => false,
}));

vi.mock('../../services/supabaseClient', () => ({
    supabase: {
        rpc: (...args: unknown[]) => mockRpc(...args),
    },
    getClientForTable: (...args: unknown[]) => mockGetClientForTable(...args),
}));

import { StockRepository } from './stockRepository';

const stockRepository = new StockRepository({ forceRemote: true });

describe('stockRepository (Modo Produção — Fail-Closed, Empty State e RPCs PostgreSQL)', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const productId = '22222222-2222-4222-8222-222222222222';

    beforeEach(() => {
        vi.clearAllMocks();
        stockRepository.clearInMemory();
        mockGetClientForTable.mockReturnValue({
            from: (...args: unknown[]) => mockFrom(...args),
        });
    });

    it('should_fail_closed_when_validate_audit_pin_rpc_errors_in_production', async () => {
        mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'RPC unavailable' } });

        const valid = await stockRepository.validateManagerPin(tenantId, '123456');

        expect(valid).toBe(false);
        expect(mockRpc).toHaveBeenCalledWith('validate_audit_pin', {
            p_pin: '123456',
            p_tenant_id: tenantId,
        });
    });

    it('should_fail_closed_when_validate_audit_pin_throws_in_production', async () => {
        mockRpc.mockRejectedValueOnce(new Error('Network error'));

        const valid = await stockRepository.validateManagerPin(tenantId, '654321');

        expect(valid).toBe(false);
    });

    it('should_return_empty_state_when_products_table_is_empty_in_production', async () => {
        const orderMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const eqMock = vi.fn().mockReturnValue({ order: orderMock });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        mockFrom.mockReturnValue({ select: selectMock });

        const products = await stockRepository.listProducts(tenantId);

        expect(products).toEqual([]);
        expect(mockFrom).toHaveBeenCalledWith('products');
        expect(eqMock).toHaveBeenCalledWith('tenant_id', tenantId);
    });

    it('should_call_transactional_rpcs_for_purchase_consumption_and_adjustment_in_production', async () => {
        mockRpc
            .mockResolvedValueOnce({
                data: {
                    success: true,
                    new_quantity: 20,
                    new_average_cost: 21.5,
                    movement_id: 'mov-1',
                },
                error: null,
            })
            .mockResolvedValueOnce({
                data: {
                    success: true,
                    new_quantity: 18,
                    movement_id: 'mov-2',
                },
                error: null,
            })
            .mockResolvedValueOnce({ data: true, error: null })
            .mockResolvedValueOnce({
                data: {
                    success: true,
                    adjusted_count: 1,
                    total_divergence_value: -43,
                    message: '1 item(ns) ajustado(s) com sucesso via PIN do Gestor.',
                },
                error: null,
            });

        const purchase = await stockRepository.recordPurchaseEntry({
            tenantId,
            productId,
            quantity: 5,
            unitCost: 25,
            supplierName: 'Fornecedor Alpha',
            invoiceNumber: 'NF-99',
        });
        expect(purchase).toEqual({
            success: true,
            newQuantity: 20,
            newAverageCost: 21.5,
            movementId: 'mov-1',
        });

        const consumption = await stockRepository.recordInternalConsumption({
            tenantId,
            productId,
            staffId: '33333333-3333-4333-8333-333333333333',
            staffName: 'Barbeiro João',
            quantity: 2,
            notes: 'Bancada 1',
        });
        expect(consumption).toEqual({
            success: true,
            newQuantity: 18,
            movementId: 'mov-2',
        });

        const adjustment = await stockRepository.adjustInventoryWithPin({
            tenantId,
            managerPin: '123456',
            items: [{ productId, countedQuantity: 16, reason: 'Conferência mensal' }],
        });
        expect(adjustment.success).toBe(true);
        expect(adjustment.adjustedCount).toBe(1);
        expect(adjustment.totalDivergenceValue).toBe(-43);

        expect(mockRpc).toHaveBeenNthCalledWith(
            1,
            'stock_record_purchase_entry',
            expect.objectContaining({ p_tenant_id: tenantId, p_product_id: productId, p_quantity: 5 })
        );
        expect(mockRpc).toHaveBeenNthCalledWith(
            2,
            'stock_record_internal_consumption',
            expect.objectContaining({ p_tenant_id: tenantId, p_product_id: productId, p_quantity: 2 })
        );
        expect(mockRpc).toHaveBeenNthCalledWith(3, 'validate_audit_pin', {
            p_pin: '123456',
            p_tenant_id: tenantId,
        });
        expect(mockRpc).toHaveBeenNthCalledWith(
            4,
            'stock_adjust_inventory_with_pin',
            expect.objectContaining({ p_tenant_id: tenantId, p_manager_pin: '123456' })
        );
    });
});
