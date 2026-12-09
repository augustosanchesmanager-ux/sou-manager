/**
 * [SMG][DOMAIN][STOCK] migrateLocalStock360.ts
 *
 * Script/helper de migração de dados residuais do Estoque 360 gravados
 * anteriormente em localStorage (`smg.stock360.<tenantId>`) para o PostgreSQL
 * (`public.products`), ignorando seeds demo (`prod-seed-*`).
 */

import { getClientForTable } from '../../services/supabaseClient';
import type { ProductStockItem } from './types';

export interface LocalStock360Inspection {
    storageKey: string;
    totalRawItems: number;
    skippedSeedItems: number;
    migratableItems: ProductStockItem[];
}

export interface LocalStock360MigrationReport {
    tenantId: string;
    storageKey: string;
    dryRun: boolean;
    found: number;
    skippedSeeds: number;
    created: number;
    alreadyExisted: number;
    failed: Array<{ name: string; reason: string }>;
    cleared: boolean;
}

const SEED_ID_PREFIX = 'prod-seed-';

export const getLegacyStockStorageKey = (tenantId: string): string =>
    `smg.stock360.${tenantId}`;

export function inspectLocalStock360(tenantId: string): LocalStock360Inspection {
    const storageKey = getLegacyStockStorageKey(tenantId);
    if (typeof window === 'undefined' || !window.localStorage) {
        return {
            storageKey,
            totalRawItems: 0,
            skippedSeedItems: 0,
            migratableItems: [],
        };
    }

    const raw = window.localStorage.getItem(storageKey);
    if (!raw) {
        return {
            storageKey,
            totalRawItems: 0,
            skippedSeedItems: 0,
            migratableItems: [],
        };
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return {
            storageKey,
            totalRawItems: 0,
            skippedSeedItems: 0,
            migratableItems: [],
        };
    }

    if (!Array.isArray(parsed)) {
        return {
            storageKey,
            totalRawItems: 0,
            skippedSeedItems: 0,
            migratableItems: [],
        };
    }

    const migratableItems: ProductStockItem[] = [];
    let skippedSeedItems = 0;

    for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const candidate = item as Partial<ProductStockItem>;
        const id = String(candidate.id || '');
        if (id.startsWith(SEED_ID_PREFIX)) {
            skippedSeedItems++;
            continue;
        }
        if (!candidate.name || !String(candidate.name).trim()) {
            continue;
        }
        migratableItems.push({
            id,
            tenant_id: tenantId,
            name: String(candidate.name).trim(),
            description: String(candidate.description || ''),
            category: String(candidate.category || 'Geral'),
            brand: String(candidate.brand || ''),
            cost_price: Number(candidate.cost_price || 0),
            sale_price: Number(candidate.sale_price || 0),
            commission_rate: Number(candidate.commission_rate || 0),
            stock_quantity: Math.max(0, Math.trunc(Number(candidate.stock_quantity ?? 0))),
            minimum_stock: Math.max(0, Math.trunc(Number(candidate.minimum_stock ?? 0))),
            purpose: (candidate.purpose as ProductStockItem['purpose']) || 'sale',
            supplier_id: candidate.supplier_id ?? null,
            supplier_name: candidate.supplier_name ?? null,
            is_combo: Boolean(candidate.is_combo),
            combo_items: candidate.combo_items,
            active: typeof candidate.active === 'boolean' ? candidate.active : true,
        });
    }

    return {
        storageKey,
        totalRawItems: parsed.length,
        skippedSeedItems,
        migratableItems,
    };
}

export async function migrateLocalStock360ToPostgres(
    tenantId: string,
    options: { dryRun?: boolean; clearOnSuccess?: boolean } = {}
): Promise<LocalStock360MigrationReport> {
    const dryRun = options.dryRun ?? false;
    const clearOnSuccess = options.clearOnSuccess ?? true;
    const inspection = inspectLocalStock360(tenantId);

    const report: LocalStock360MigrationReport = {
        tenantId,
        storageKey: inspection.storageKey,
        dryRun,
        found: inspection.migratableItems.length,
        skippedSeeds: inspection.skippedSeedItems,
        created: 0,
        alreadyExisted: 0,
        failed: [],
        cleared: false,
    };

    if (inspection.migratableItems.length === 0) {
        if (!dryRun && clearOnSuccess && inspection.totalRawItems > 0 && typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(inspection.storageKey);
            report.cleared = true;
        }
        return report;
    }

    const client = getClientForTable('products', 'barber');
    if (!client) {
        throw new Error('Cliente Supabase indisponível para migração do Estoque 360.');
    }

    const { data: existingRows, error: listError } = await client
        .from('products')
        .select('id, name')
        .eq('tenant_id', tenantId);

    if (listError) {
        throw listError;
    }

    const existingNames = new Set(
        (existingRows || []).map((row: Record<string, unknown>) =>
            String(row.name || '').trim().toLowerCase()
        )
    );

    for (const item of inspection.migratableItems) {
        const normalizedName = item.name.trim().toLowerCase();
        if (existingNames.has(normalizedName)) {
            report.alreadyExisted++;
            continue;
        }

        if (dryRun) {
            report.created++;
            existingNames.add(normalizedName);
            continue;
        }

        const { error: insertError } = await client.from('products').insert({
            tenant_id: tenantId,
            name: item.name,
            description: item.description,
            category: item.category,
            brand: item.brand,
            cost_price: item.cost_price,
            sale_price: item.sale_price,
            commission_rate: item.commission_rate,
            stock_quantity: item.stock_quantity,
            minimum_stock: item.minimum_stock,
            purpose: item.purpose,
            supplier_id: item.supplier_id ?? null,
            supplier_name: item.supplier_name ?? null,
            is_combo: Boolean(item.is_combo),
            combo_items: item.combo_items ?? null,
            active: item.active,
        });

        if (insertError) {
            report.failed.push({
                name: item.name,
                reason: insertError.message || 'Erro ao inserir produto',
            });
        } else {
            report.created++;
            existingNames.add(normalizedName);
        }
    }

    if (
        !dryRun &&
        clearOnSuccess &&
        report.failed.length === 0 &&
        typeof window !== 'undefined' &&
        window.localStorage
    ) {
        const raw = window.localStorage.getItem(inspection.storageKey);
        if (raw) {
            window.localStorage.setItem(`${inspection.storageKey}.migrated_backup`, raw);
            window.localStorage.removeItem(inspection.storageKey);
            report.cleared = true;
        }
    }

    return report;
}
