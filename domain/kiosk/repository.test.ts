import { describe, it, expect, beforeEach, vi } from 'vitest';

const mockFrom = vi.fn();

vi.mock('../shared/supabase-client-factory', () => ({
    createSupabaseClient: () => ({
        from: (...args: unknown[]) => mockFrom(...args),
    }),
}));

import { kioskRepository } from './repository';

describe('kioskRepository (GAP-04 — Lookup Seguro, Isolamento Tenant e Propagação de Erros)', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const deviceId = '22222222-2222-4222-8222-222222222222';

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('should_query_by_id_when_identifier_is_uuid_and_by_slug_otherwise', async () => {
        const maybeSingleMock = vi.fn().mockResolvedValue({
            data: { id: tenantId, name: 'Barbearia Alpha', slug: 'alpha' },
            error: null,
        });
        const eqMock = vi.fn().mockReturnValue({ maybeSingle: maybeSingleMock });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        mockFrom.mockReturnValue({ select: selectMock });

        await kioskRepository.getTenantBySlugOrId(tenantId);
        expect(eqMock).toHaveBeenLastCalledWith('id', tenantId);

        await kioskRepository.getTenantBySlugOrId('alpha,id.eq.injected');
        expect(eqMock).toHaveBeenLastCalledWith('slug', 'alpha,id.eq.injected');
    });

    it('should_require_tenant_id_and_propagate_errors_on_device_mutations', async () => {
        const eqDeviceMock = vi.fn().mockResolvedValue({ error: { message: 'RLS denied' } });
        const eqTenantMock = vi.fn().mockReturnValue({ eq: eqDeviceMock });
        const updateMock = vi.fn().mockReturnValue({ eq: eqTenantMock });
        const deleteMock = vi.fn().mockReturnValue({ eq: eqTenantMock });

        mockFrom
            .mockReturnValueOnce({ update: updateMock })
            .mockReturnValueOnce({ delete: deleteMock });

        await expect(
            kioskRepository.toggleDeviceActive(tenantId, deviceId, false)
        ).rejects.toEqual({ message: 'RLS denied' });
        expect(eqTenantMock).toHaveBeenCalledWith('tenant_id', tenantId);
        expect(eqDeviceMock).toHaveBeenCalledWith('id', deviceId);

        await expect(kioskRepository.deleteDevice(tenantId, deviceId)).rejects.toEqual({
            message: 'RLS denied',
        });
    });

    it('should_reject_device_mutations_when_tenant_id_is_missing', async () => {
        await expect(kioskRepository.toggleDeviceActive('', deviceId, true)).rejects.toThrow(
            'tenantId é obrigatório'
        );
        await expect(kioskRepository.deleteDevice('', deviceId)).rejects.toThrow(
            'tenantId é obrigatório'
        );
    });
});
