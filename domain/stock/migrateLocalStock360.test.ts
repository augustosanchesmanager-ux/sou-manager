import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockFrom = vi.fn();
const mockGetClientForTable = vi.fn();

vi.mock('../../services/supabaseClient', () => ({
    getClientForTable: (...args: unknown[]) => mockGetClientForTable(...args),
}));

import {
    getLegacyStockStorageKey,
    inspectLocalStock360,
    migrateLocalStock360ToPostgres,
} from './migrateLocalStock360';

function createMemoryStorage(): Storage {
    const store = new Map<string, string>();
    return {
        get length() {
            return store.size;
        },
        clear: () => store.clear(),
        getItem: (key: string) => store.get(key) ?? null,
        key: (index: number) => Array.from(store.keys())[index] ?? null,
        removeItem: (key: string) => {
            store.delete(key);
        },
        setItem: (key: string, value: string) => {
            store.set(key, value);
        },
    };
}

describe('migrateLocalStock360', () => {
    const tenantId = '11111111-1111-4111-8111-111111111111';
    const storageKey = getLegacyStockStorageKey(tenantId);
    let storage: Storage;

    beforeEach(() => {
        vi.clearAllMocks();
        storage = createMemoryStorage();
        vi.stubGlobal('window', { localStorage: storage });
        mockGetClientForTable.mockReturnValue({
            from: (...args: unknown[]) => mockFrom(...args),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('should_skip_seed_products_and_migrate_only_custom_local_products', async () => {
        storage.setItem(
            storageKey,
            JSON.stringify([
                { id: 'prod-seed-1', name: 'Pomada Seed', stock_quantity: 10 },
                { id: 'prod_12345', name: 'Cera Exclusiva', cost_price: 20, sale_price: 50, stock_quantity: 7 },
                { id: 'prod_67890', name: 'Óleo Já Existente', cost_price: 15, sale_price: 40, stock_quantity: 3 },
            ])
        );

        const eqMock = vi.fn().mockResolvedValue({
            data: [{ id: 'existing-uuid', name: 'óleo já existente' }],
            error: null,
        });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        const insertMock = vi.fn().mockResolvedValue({ error: null });

        mockFrom
            .mockReturnValueOnce({ select: selectMock })
            .mockReturnValueOnce({ insert: insertMock });

        const report = await migrateLocalStock360ToPostgres(tenantId);

        expect(report.skippedSeeds).toBe(1);
        expect(report.found).toBe(2);
        expect(report.alreadyExisted).toBe(1);
        expect(report.created).toBe(1);
        expect(report.failed).toEqual([]);
        expect(report.cleared).toBe(true);
        expect(storage.getItem(storageKey)).toBeNull();
        expect(storage.getItem(`${storageKey}.migrated_backup`)).not.toBeNull();
        expect(insertMock).toHaveBeenCalledTimes(1);
    });

    it('should_support_dry_run_without_inserting_or_clearing_local_storage', async () => {
        storage.setItem(
            storageKey,
            JSON.stringify([
                { id: 'prod_111', name: 'Shampoo Novo', stock_quantity: 4 },
            ])
        );

        const inspection = inspectLocalStock360(tenantId);
        expect(inspection.migratableItems).toHaveLength(1);

        const eqMock = vi.fn().mockResolvedValue({ data: [], error: null });
        const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
        const insertMock = vi.fn();
        mockFrom.mockReturnValue({ select: selectMock, insert: insertMock });

        const report = await migrateLocalStock360ToPostgres(tenantId, { dryRun: true });

        expect(report.dryRun).toBe(true);
        expect(report.created).toBe(1);
        expect(report.cleared).toBe(false);
        expect(insertMock).not.toHaveBeenCalled();
        expect(storage.getItem(storageKey)).not.toBeNull();
    });
});
