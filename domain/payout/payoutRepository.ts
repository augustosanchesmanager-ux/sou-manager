/**
 * [SMG][DOMAIN][PAYOUT] payoutRepository
 *
 * RESPONSABILIDADE: acesso a `barber_payout_configs`, `barber_advances` e
 * `barber_payout_settlements` (ADR-030), além das três RPCs atômicas.
 *
 * GARANTIAS:
 *   - Toda operação filtra por tenant_id. A RLS não é delegated: o filtro
 *     é explícito porque `public.staff` tem RLS permissiva (USING (true))
 *     e não isola tenant.
 *   - Lança RepositoryError em falhas; nunca retorna { data, error }.
 *   - Zero conhecimento de React, UI, navigate, toast.
 *
 * MUTAÇÃO: `barber_advances` é append-only no cliente REST. INSERT é
 * direto; `settlement_id` e `reversed_at` só mudam via RPC SECURITY
 * DEFINER. Não há UPDATE nem DELETE exposto aqui de propósito.
 */

import { RepositoryError } from '../shared/errors';
import type { DatabaseClient } from '../shared/database-client';
import { createSupabaseClient } from '../shared/supabase-client-factory';
import type { AppSlug } from '../shared/app';
import type {
    AdvanceRegistrationResult,
    BarberAdvance,
    BarberPayoutConfig,
    BarberPayoutSettlement,
    CancelSettlementResult,
    CreateSettlementDraftInput,
    PayoutFrequency,
    PayoutReceiptItem,
    StaffProfile,
} from './types';
import { roundCents } from './money';

interface ConfigRow {
    id: string;
    tenant_id: string;
    staff_id: string;
    frequency: PayoutFrequency;
    payout_weekday: number | null;
    payout_month_day: number | null;
    allow_advances: boolean;
    created_at: string;
    updated_at: string;
}

interface AdvanceRow {
    id: string;
    tenant_id: string;
    staff_id: string;
    amount: number | string;
    transaction_id: string | null;
    settlement_id: string | null;
    reversed_at: string | null;
    reversal_motivo: string | null;
    issued_at: string;
    notes: string | null;
    created_by: string;
    created_at: string;
}

interface SettlementRow {
    id: string;
    tenant_id: string;
    staff_id: string;
    period_start: string;
    period_end: string;
    gross_commission: number | string;
    advances_deducted: number | string;
    bonuses_added: number | string;
    net_payout: number | string;
    status: BarberPayoutSettlement['status'];
    paid_at: string | null;
    payment_method: string | null;
    cancel_reason: string | null;
    created_at: string;
}

interface StaffProfileRow {
    id: string;
    name: string | null;
    role: string | null;
    avatar: string | null;
    commission_rate: number | string | null;
    product_commission_rate?: number | string | null;
}

const CONFIG_COLUMNS =
    'id, tenant_id, staff_id, frequency, payout_weekday, payout_month_day, allow_advances, created_at, updated_at';

const ADVANCE_COLUMNS =
    'id, tenant_id, staff_id, amount, transaction_id, settlement_id, reversed_at, reversal_motivo, issued_at, notes, created_by, created_at';

const SETTLEMENT_COLUMNS =
    'id, tenant_id, staff_id, period_start, period_end, gross_commission, advances_deducted, bonuses_added, net_payout, status, paid_at, payment_method, cancel_reason, created_at';

import {
    type FallbackComandaItem,
    type RawCommissionRecord,
    reconcileSettledCommissionsToPeriodRows,
} from './settledCommission';
import { isProductComandaItem } from '../commission/calculate';
import { normalizePercentage } from '../../shared/numbers/normalize';

export interface ComandaPaymentPeriodRow {
    comanda_id: string;
    staff_id: string | null;
    amount: number | string;
    created_at: string;
    commission_value?: number | string;
    status?: string;
    record_type?: string;
    comanda_item_id?: string | null;
    service_id?: string | null;
    product_id?: string | null;
    product_name?: string | null;
}

/**
 * Detecta se o erro decorre de tabela, visão ou RPC inexistente no schema.
 * Permite degradação graciosa quando migrações (como ADR-030) ainda não
 * foram aplicadas em produção, evitando que a tela de repasse quebre por completo.
 */
export function isTableMissingError(error: unknown): boolean {
    if (!error) return false;
    const err = error as { code?: string; message?: string; details?: string; hint?: string };
    const code = err.code ?? '';
    const message = (err.message ?? '').toLowerCase();
    const details = (err.details ?? '').toLowerCase();

    // 42P01: Postgres undefined_table
    // 42883: Postgres undefined_function
    // PGRST200 / PGRST204 / PGRST205 / PGRST106: relation not in schema cache
    if (
        code === '42P01' ||
        code === '42883' ||
        code === 'PGRST204' ||
        code === 'PGRST205' ||
        code === 'PGRST200' ||
        code === 'PGRST106'
    ) {
        return true;
    }

    if (
        message.includes('does not exist') ||
        message.includes('could not find the table') ||
        message.includes('schema cache') ||
        message.includes('relation') ||
        details.includes('does not exist') ||
        details.includes('relation')
    ) {
        return true;
    }

    return false;
}

export class PayoutRepository {
    private readonly db: DatabaseClient;
    private readonly tableName = 'barber_payout';

    constructor(db?: DatabaseClient, appSlug: AppSlug = 'barber') {
        this.db = db ?? createSupabaseClient('barber_payout_configs', appSlug);
    }

    private fail(error: unknown, context: string): never {
        if (error instanceof RepositoryError) throw error;
        const err = error as { message?: string; code?: string } | null;
        throw new RepositoryError(
            `${context}: ${err?.message || 'Erro desconhecido'}`,
            err?.code,
            this.tableName,
            error,
        );
    }

    private data<T>(result: { data: T | null; error: unknown }, context: string): T {
        if (result.error) this.fail(result.error, context);
        if (result.data === null) {
            throw new RepositoryError(
                `${context}: sem dados retornados`,
                undefined,
                this.tableName,
            );
        }
        return result.data;
    }

    // ── Configurações ───────────────────────────────────────────────

    async getConfigByStaff(
        tenantId: string,
        staffId: string,
    ): Promise<BarberPayoutConfig | null> {
        try {
            const result = await this.db.from('barber_payout_configs')
                .select(CONFIG_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('staff_id', staffId)
                .maybeSingle();

            if (result.error) {
                if (isTableMissingError(result.error)) return null;
                this.fail(result.error, 'getConfigByStaff');
            }
            if (!result.data) return null;

            const row = result.data as ConfigRow;
            return {
                id: row.id,
                tenantId: row.tenant_id,
                staffId: row.staff_id,
                frequency: row.frequency,
                payoutWeekday: row.payout_weekday,
                payoutMonthDay: row.payout_month_day,
                allowAdvances: row.allow_advances,
                createdAt: row.created_at,
                updatedAt: row.updated_at,
            };
        } catch (err) {
            if (isTableMissingError(err)) return null;
            throw err;
        }
    }

    async upsertConfig(
        tenantId: string,
        staffId: string,
        input: {
            frequency: PayoutFrequency;
            payoutWeekday: number | null;
            payoutMonthDay: number | null;
            allowAdvances: boolean;
        },
    ): Promise<BarberPayoutConfig> {
        const result = await this.db.from('barber_payout_configs')
            .upsert(
                {
                    tenant_id: tenantId,
                    staff_id: staffId,
                    frequency: input.frequency,
                    payout_weekday: input.payoutWeekday,
                    payout_month_day: input.payoutMonthDay,
                    allow_advances: input.allowAdvances,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'tenant_id,staff_id' },
            )
            .select(CONFIG_COLUMNS)
            .single();

        const row = this.data(result, 'upsertConfig') as ConfigRow;
        return {
            id: row.id,
            tenantId: row.tenant_id,
            staffId: row.staff_id,
            frequency: row.frequency,
            payoutWeekday: row.payout_weekday,
            payoutMonthDay: row.payout_month_day,
            allowAdvances: row.allow_advances,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
        };
    }

    // ── Vales ────────────────────────────────────────────────────────

    async listPendingAdvances(tenantId: string, staffId: string): Promise<BarberAdvance[]> {
        try {
            const result = await this.db.from('barber_advances')
                .select(ADVANCE_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('staff_id', staffId)
                .is('settlement_id', null)
                .is('reversed_at', null)
                .order('issued_at', { ascending: true });

            if (result.error) {
                if (isTableMissingError(result.error)) return [];
                this.fail(result.error, 'listPendingAdvances');
            }
            const rows = (result.data || []) as AdvanceRow[];
            return rows.map(mapAdvance);
        } catch (err) {
            if (isTableMissingError(err)) return [];
            throw err;
        }
    }

    async listAdvancesBySettlement(tenantId: string, settlementId: string): Promise<BarberAdvance[]> {
        try {
            const result = await this.db.from('barber_advances')
                .select(ADVANCE_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('settlement_id', settlementId);

            if (result.error) {
                if (isTableMissingError(result.error)) return [];
                this.fail(result.error, 'listAdvancesBySettlement');
            }
            const rows = (result.data || []) as AdvanceRow[];
            return rows.map(mapAdvance);
        } catch (err) {
            if (isTableMissingError(err)) return [];
            throw err;
        }
    }

    async listActiveAdvancesByDateRange(
        tenantId: string,
        start: string,
        end: string,
    ): Promise<Array<{ staff_id: string; amount: number }>> {
        try {
            const result = await this.db.from('barber_advances')
                .select('staff_id, amount')
                .eq('tenant_id', tenantId)
                .is('reversed_at', null)
                .gte('issued_at', start)
                .lte('issued_at', end);

            if (result.error) {
                if (isTableMissingError(result.error)) return [];
                this.fail(result.error, 'listActiveAdvancesByDateRange');
            }
            return ((result.data || []) as Array<{ staff_id: string; amount: number | string }>).map((row) => ({
                staff_id: row.staff_id,
                amount: Number(row.amount || 0),
            }));
        } catch (err) {
            if (isTableMissingError(err)) return [];
            throw err;
        }
    }

/**
     * Delegado à RPC `register_barber_advance`, que insere o vale e
     * espelha a saída no caixa na mesma transação. INSERT direto quebraria
     * a atomicidade do espelho.
     */
    async registerAdvance(input: {
        tenantId: string;
        staffId: string;
        amount: number;
        paymentMethod?: string | null;
        notes?: string | null;
        idempotencyKey?: string | null;
    }): Promise<AdvanceRegistrationResult> {
        const { data, error } = await this.db.rpc('register_barber_advance', {
            p_tenant_id: input.tenantId,
            p_staff_id: input.staffId,
            p_amount: input.amount,
            p_payment_method: input.paymentMethod ?? null,
            p_notes: input.notes ?? null,
            p_idempotency_key: input.idempotencyKey ?? null,
        });

        if (error) this.fail(error, 'registerAdvance');
        const payload = (data ?? {}) as Partial<AdvanceRegistrationResult> & {
            advance_id?: string;
            transaction_id?: string | null;
        };
        return {
            success: payload.success ?? true,
            idempotent: payload.idempotent ?? false,
            advanceId: payload.advanceId ?? payload.advance_id ?? '',
            transactionId: payload.transactionId ?? payload.transaction_id ?? null,
            amount: input.amount,
            message: payload.message ?? '',
        };
    }

    async linkAdvanceToSettlement(
        tenantId: string,
        advanceId: string,
        settlementId: string,
    ): Promise<{ success: boolean; message: string }> {
        const { data, error } = await this.db.rpc('link_advance_to_settlement', {
            p_tenant_id: tenantId,
            p_advance_id: advanceId,
            p_settlement_id: settlementId,
        });

        if (error) this.fail(error, 'linkAdvanceToSettlement');
        const payload = (data ?? {}) as { success?: boolean; message?: string };
        return { success: payload.success ?? true, message: payload.message ?? '' };
    }

    async reverseAdvance(
        tenantId: string,
        advanceId: string,
        motivo: string,
    ): Promise<{ success: boolean; message: string }> {
        const { data, error } = await this.db.rpc('reverse_barber_advance', {
            p_tenant_id: tenantId,
            p_advance_id: advanceId,
            p_motivo: motivo,
        });

        if (error) this.fail(error, 'reverseAdvance');
        const payload = (data ?? {}) as { success?: boolean; message?: string };
        return { success: payload.success ?? true, message: payload.message ?? '' };
    }

    // ── Liquidações ─────────────────────────────────────────────────

    /**
 * Profissionais ativos do tenant para os quais o repasse é apurável.
 *
 * O filtro de `role` NÃO é aplicado aqui: `receivesCommission` decide
 * elegibilidade e, por decisão FIX-001, gestor com `commission_rate > 0`
 * também é comissionado. Filtrar por `role = 'Barber'` aqui excluiria esse
 * caso. A elegibilidade é resolvida na camada de apresentação, que já usa o
 * helper canônico.
 *
 * `tenant_id` é filtro explícito e obrigatório: `public.staff` tem RLS
 * permissiva (USING (true)) e não isola tenant por conta própria.
 */
async listActiveProfessionals(tenantId: string): Promise<StaffProfile[]> {
    const result = await this.db.from('staff')
        .select('id, name, role, avatar, commission_rate, product_commission_rate')
        .eq('tenant_id', tenantId)
        .eq('status', 'active')
        .order('name', { ascending: true });

    const rows = this.data(result, 'listActiveProfessionals') as StaffProfileRow[];
    return rows.map((row) => ({
        id: row.id,
        name: row.name ?? '',
        role: row.role ?? 'Profissional',
        avatar: row.avatar ?? '',
        commissionRate: Number(row.commission_rate ?? 0),
        productCommissionRate: normalizePercentage(Number(row.product_commission_rate ?? 0)),
        commission_rate: row.commission_rate,
        product_commission_rate: row.product_commission_rate ?? 0,
    }));
}

async createSettlementDraft(
        input: CreateSettlementDraftInput,
    ): Promise<BarberPayoutSettlement> {
        const result = await this.db.from('barber_payout_settlements')
            .insert({
                tenant_id: input.tenantId,
                staff_id: input.staffId,
                period_start: input.periodStart,
                period_end: input.periodEnd,
                gross_commission: input.grossCommission,
                advances_deducted: input.advancesDeducted,
                bonuses_added: input.bonusesAdded,
                net_payout:
                    Math.round((input.grossCommission - input.advancesDeducted + input.bonusesAdded + Number.EPSILON) * 100) / 100,
                status: 'draft',
            })
            .select(SETTLEMENT_COLUMNS)
            .single();

        return mapSettlement(this.data(result, 'createSettlementDraft') as SettlementRow);
    }

    async listSettlementsByStaff(
        tenantId: string,
        staffId: string,
    ): Promise<BarberPayoutSettlement[]> {
        try {
            const result = await this.db.from('barber_payout_settlements')
                .select(SETTLEMENT_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('staff_id', staffId)
                .order('period_start', { ascending: false });

            if (result.error) {
                if (isTableMissingError(result.error)) return [];
                this.fail(result.error, 'listSettlementsByStaff');
            }
            const rows = (result.data || []) as SettlementRow[];
            return rows.map(mapSettlement);
        } catch (err) {
            if (isTableMissingError(err)) return [];
            throw err;
        }
    }

    async getSettlementByPeriod(
        tenantId: string,
        staffId: string,
        periodStart: string,
        periodEnd: string,
    ): Promise<BarberPayoutSettlement | null> {
        try {
            const result = await this.db.from('barber_payout_settlements')
                .select(SETTLEMENT_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('staff_id', staffId)
                .eq('period_start', periodStart)
                .eq('period_end', periodEnd)
                .maybeSingle();

            if (result.error) {
                if (isTableMissingError(result.error)) return null;
                this.fail(result.error, 'getSettlementByPeriod');
            }
            if (!result.data) return null;
            return mapSettlement(result.data as SettlementRow);
        } catch (err) {
            if (isTableMissingError(err)) return null;
            throw err;
        }
    }

    async getSettlementById(tenantId: string, settlementId: string): Promise<BarberPayoutSettlement | null> {
        try {
            const result = await this.db.from('barber_payout_settlements')
                .select(SETTLEMENT_COLUMNS)
                .eq('tenant_id', tenantId)
                .eq('id', settlementId)
                .maybeSingle();

            if (result.error) {
                if (isTableMissingError(result.error)) return null;
                this.fail(result.error, 'getSettlementById');
            }
            if (!result.data) return null;
            return mapSettlement(result.data as SettlementRow);
        } catch (err) {
            if (isTableMissingError(err)) return null;
            throw err;
        }
    }

    /**
     * Transição de status. Autorizada pela policy `barber_payout_settlements_write`
     * (FOR ALL, gestor do tenant) — por isso não há RPC para approve/pay.
     *
     * As regras da FSM são validadas na camada de domínio
     * (`settlementStateMachine`) antes de chegar aqui. `paid_at` é carimbado
     * por este UPDATE; o banco exige via `chk_paid_has_timestamp`.
     */
    async updateSettlementStatus(
        tenantId: string,
        settlementId: string,
        status: BarberPayoutSettlement['status'],
        extra: { paidAt?: string | null; paymentMethod?: string | null } = {},
    ): Promise<BarberPayoutSettlement> {
        const payload: Record<string, unknown> = { status };
        if (extra.paidAt !== undefined) payload.paid_at = extra.paidAt;
        if (extra.paymentMethod !== undefined) payload.payment_method = extra.paymentMethod;

        const result = await this.db.from('barber_payout_settlements')
            .update(payload)
            .eq('id', settlementId)
            .eq('tenant_id', tenantId)
            .select(SETTLEMENT_COLUMNS)
            .single();

        return mapSettlement(this.data(result, 'updateSettlementStatus') as SettlementRow);
    }

    /**
     * Espelho idempotente da liquidação positiva (`net_payout > 0`) no Fluxo de Caixa
     * (`public.transactions`, `type = 'expense'`, `status = 'paid'`).
     * Usa chave estável `category = 'repasse_comissao'` e `idempotency_key = 'payout-settlement:<id>'`
     * alinhada ao contrato contábil do ADR-030.
     */
    async recordSettlementExpense(input: {
        tenantId: string;
        settlementId: string;
        staffId: string;
        staffName?: string;
        periodStart: string;
        periodEnd: string;
        amount: number;
        paymentMethod: string;
        paidAt: string;
    }): Promise<{ transactionId: string | null; idempotent: boolean }> {
        if (!input.tenantId) {
            throw new RepositoryError(
                'Multi-tenant violation: tenant_id is mandatory for settlement mirroring',
                undefined,
                'transactions',
            );
        }

        const normalizedAmount = roundCents(Math.max(0, Number(input.amount) || 0));
        if (normalizedAmount <= 0) {
            return { transactionId: null, idempotent: true };
        }

        const idempotencyKey = `payout-settlement:${input.settlementId}`;

        const existingRes = await this.db
            .from('transactions')
            .select('id')
            .eq('tenant_id', input.tenantId)
            .eq('idempotency_key', idempotencyKey)
            .maybeSingle();

        if (existingRes.error) {
            this.fail(existingRes.error, 'recordSettlementExpense:lookup');
        }
        const existingRow = existingRes.data as { id?: string } | null;
        if (existingRow?.id) {
            return { transactionId: existingRow.id, idempotent: true };
        }

        let resolvedStaffName = input.staffName?.trim();
        if (!resolvedStaffName && input.staffId) {
            const staffRes = await this.db
                .from('staff')
                .select('name')
                .eq('tenant_id', input.tenantId)
                .eq('id', input.staffId)
                .maybeSingle();
            if (!staffRes.error && staffRes.data && typeof (staffRes.data as { name?: unknown }).name === 'string') {
                resolvedStaffName = String((staffRes.data as { name: string }).name).trim();
            }
        }

        const staffLabel = resolvedStaffName || 'Profissional';
        const description = `Repasse de Comissão - ${staffLabel} (${input.periodStart} a ${input.periodEnd})`;

        const insertRes = await this.db
            .from('transactions')
            .insert({
                tenant_id: input.tenantId,
                type: 'expense',
                category: 'repasse_comissao',
                amount: normalizedAmount,
                description,
                payment_method: input.paymentMethod.trim(),
                date: input.paidAt,
                source_type: 'barber_payout_settlement',
                source_id: input.settlementId,
                idempotency_key: idempotencyKey,
                status: 'paid',
            })
            .select('id')
            .single();

        if (insertRes.error) {
            const code = (insertRes.error as { code?: string }).code;
            if (code === '23505') {
                return { transactionId: null, idempotent: true };
            }
            this.fail(insertRes.error, 'recordSettlementExpense:insert');
        }

        const inserted = insertRes.data as { id?: string } | null;
        return { transactionId: inserted?.id ?? null, idempotent: false };
    }

    /**
     * Delegado à RPC `cancel_payout_settlement`, que executa desvinculação
     * e mudança de status numa única transação. O UPDATE direto em
     * `barber_advances` é impossível: não há policy de UPDATE (append-only).
     * A RPC substituiu `unlink_advances_from_settlement`, removida para não
     * deixar código morto com SECURITY DEFINER no schema.
     */
    async cancelSettlement(
        tenantId: string,
        settlementId: string,
        motivo: string,
    ): Promise<CancelSettlementResult> {
        const { data, error } = await this.db.rpc('cancel_payout_settlement', {
            p_tenant_id: tenantId,
            p_settlement_id: settlementId,
            p_motivo: motivo,
        });

        if (error) this.fail(error, 'cancelSettlement');
        const payload = (data ?? {}) as Partial<CancelSettlementResult> & {
            unlinked_advances?: number;
        };
        return {
            success: payload.success ?? true,
            unlinkedAdvances: payload.unlinkedAdvances ?? payload.unlinked_advances ?? 0,
            idempotent: payload.idempotent ?? false,
            message: payload.message ?? '',
        };
    }

    // ── Base liquidada (regime de caixa) ─────────────────────────────

    /**
     * Pagamentos NÃO estornados do profissional no período em regime de caixa puro
     * (ADR-030 Decisão C / C1 ADR-033 / C2 ADR-034):
     * 1. Filtra comanda_payments com reversed_at IS NULL no período.
     * 2. Filtra apenas comandas com status = 'paid'.
     * 3. Reconcilia os lançamentos com o livro-razão (commission_records),
     *    expurgando comissões estornadas (reversed / reversal) e somando todos
     *    os itens prestados pelo profissional na comanda.
     * 4. Executa fallback para comanda_items caso a comanda paga não tenha sido
     *    processada pelo livro-razão.
     */
    async listSettledPaymentsInPeriod(
        tenantId: string,
        staffId: string,
        periodStartIso: string,
        periodEndIso: string,
    ): Promise<ComandaPaymentPeriodRow[]> {
        // 1. Obter pagamentos liquidados no período (regime de caixa: reversed_at IS NULL) com paginação em lotes
        const PAGE_SIZE = 1000;
        const buildPaymentsQuery = () =>
            this.db.from('comanda_payments')
                .select('comanda_id, amount, created_at')
                .eq('tenant_id', tenantId)
                .is('reversed_at', null)
                .gte('created_at', periodStartIso)
                .lte('created_at', periodEndIso)
                .order('created_at', { ascending: true });

        const payments: Array<{ comanda_id: string; amount: number | string; created_at: string }> = [];
        const firstPaymentsQuery = buildPaymentsQuery();
        if (typeof (firstPaymentsQuery as { range?: unknown }).range !== 'function') {
            const paymentsRes = await firstPaymentsQuery;
            if (paymentsRes.error) this.fail(paymentsRes.error, 'listSettledPaymentsInPeriod:comanda_payments');
            payments.push(...((paymentsRes.data || []) as Array<{ comanda_id: string; amount: number | string; created_at: string }>));
        } else {
            for (let from = 0; ; from += PAGE_SIZE) {
                const pageQuery = from === 0 ? firstPaymentsQuery : buildPaymentsQuery();
                const paymentsRes = await (
                    pageQuery as {
                        range: (
                            a: number,
                            b: number,
                        ) => Promise<{
                            data: Array<{ comanda_id: string; amount: number | string; created_at: string }> | null;
                            error: unknown;
                        }>;
                    }
                ).range(from, from + PAGE_SIZE - 1);
                if (paymentsRes.error) this.fail(paymentsRes.error, 'listSettledPaymentsInPeriod:comanda_payments');
                const batch = paymentsRes.data || [];
                payments.push(...batch);
                if (batch.length < PAGE_SIZE) break;
            }
        }
        if (payments.length === 0) return [];

        const comandaIds = Array.from(new Set(payments.map((p) => p.comanda_id).filter(Boolean)));
        if (comandaIds.length === 0) return [];

        // 2. Filtrar apenas comandas que estão com status = 'paid'
        const comandasRes = await this.db.from('comandas')
            .select('id, status')
            .eq('tenant_id', tenantId)
            .in('id', comandaIds)
            .eq('status', 'paid');

        if (comandasRes.error) this.fail(comandasRes.error, 'listSettledPaymentsInPeriod:comandas');
        const paidComandas = (comandasRes.data || []) as Array<{ id: string; status: string }>;
        const paidComandaIds = paidComandas.map((c) => c.id);
        if (paidComandaIds.length === 0) return [];

        // 3. Buscar commission_records do profissional para as comandas pagas
        const recordsRes = await this.db.from('commission_records')
            .select('id, comanda_id, comanda_item_id, staff_id, gross_value, net_value, commission_value, status, record_type, original_record_id, created_at')
            .eq('tenant_id', tenantId)
            .eq('staff_id', staffId)
            .in('comanda_id', paidComandaIds);

        if (recordsRes.error) this.fail(recordsRes.error, 'listSettledPaymentsInPeriod:commission_records');
        const records = (recordsRes.data || []) as RawCommissionRecord[];

        // 4. Comandas pagas sem registro no livro-razão (fallback para comanda_items)
        const recordedComandaIds = new Set(records.map((r) => r.comanda_id));
        const unrecordedComandaIds = paidComandaIds.filter((id) => !recordedComandaIds.has(id));

        let fallbackItems: FallbackComandaItem[] = [];
        if (unrecordedComandaIds.length > 0) {
            const itemsRes = await this.db.from('comanda_items')
                .select('id, comanda_id, service_id, product_id, product_name, staff_id, unit_price, quantity, created_at')
                .eq('tenant_id', tenantId)
                .eq('staff_id', staffId)
                .in('comanda_id', unrecordedComandaIds);

            if (!itemsRes.error && itemsRes.data) {
                fallbackItems = itemsRes.data as FallbackComandaItem[];
            }
        }

        return reconcileSettledCommissionsToPeriodRows({
            records,
            fallbackItems,
        });
    }

    /**
     * Retorna os itens discriminados de serviços liquidados do profissional no período,
     * reconciliados com o livro-razão e comanda_items, para exibição no recibo oficial.
     */
    async listSettledPaymentItems(
        tenantId: string,
        staffId: string,
        periodStartIso: string,
        periodEndIso: string,
        commissionRate: number,
        productCommissionRate = 0,
    ): Promise<PayoutReceiptItem[]> {
        // 1. Obter pagamentos liquidados no período (regime de caixa: reversed_at IS NULL)
        const paymentsRes = await this.db.from('comanda_payments')
            .select('comanda_id, amount, created_at')
            .eq('tenant_id', tenantId)
            .is('reversed_at', null)
            .gte('created_at', periodStartIso)
            .lte('created_at', periodEndIso)
            .order('created_at', { ascending: true });

        if (paymentsRes.error) this.fail(paymentsRes.error, 'listSettledPaymentItems:comanda_payments');
        const payments = (paymentsRes.data || []) as Array<{ comanda_id: string; amount: number | string; created_at: string }>;
        if (payments.length === 0) return [];

        const comandaIds = Array.from(new Set(payments.map((p) => p.comanda_id).filter(Boolean)));
        if (comandaIds.length === 0) return [];

        // 2. Filtrar apenas comandas que estão com status = 'paid'
        const comandasRes = await this.db.from('comandas')
            .select('id, status, client_id, clients(name)')
            .eq('tenant_id', tenantId)
            .in('id', comandaIds)
            .eq('status', 'paid');

        if (comandasRes.error) this.fail(comandasRes.error, 'listSettledPaymentItems:comandas');
        const paidComandas = (comandasRes.data || []) as Array<{ id: string; status: string; client_id?: string; clients?: { name?: string } }>;
        const paidComandaIds = paidComandas.map((c) => c.id);
        if (paidComandaIds.length === 0) return [];

        const comandaClientMap = new Map<string, string>();
        for (const c of paidComandas as any[]) {
            const name = c.clients?.name || c.customer_name;
            if (name) comandaClientMap.set(c.id, name);
        }

        // 3. Buscar comanda_items para obter nome do produto/serviço, quantidade e preço unitário
        const itemsRes = await this.db.from('comanda_items')
            .select('id, comanda_id, service_id, product_id, product_name, quantity, unit_price, staff_id, created_at, services(name)')
            .eq('tenant_id', tenantId)
            .in('comanda_id', paidComandaIds);

        const allItems = (!itemsRes.error && itemsRes.data)
            ? (itemsRes.data as Array<{
                id: string;
                comanda_id: string;
                service_id?: string | null;
                product_id?: string | null;
                product_name?: string | null;
                quantity: number | string;
                unit_price: number | string;
                staff_id?: string | null;
                created_at?: string;
                services?: { name?: string | null } | null;
            }>)
            : [];

        const itemsById = new Map<string, (typeof allItems)[number]>();
        for (const item of allItems) {
            itemsById.set(item.id, item);
        }

        // 4. Buscar participantes de serviços compartilhados caso existam
        const participantsMap = new Map<string, any>();
        if (allItems.length > 0) {
            const itemIds = allItems.map((i) => i.id);
            try {
                const partsRes = await this.db.from('service_execution_participants')
                    .select('id, comanda_item_id, staff_id, role, percentage_share, split_ratio, affects_commission')
                    .eq('tenant_id', tenantId)
                    .in('comanda_item_id', itemIds);
                if (partsRes && !partsRes.error && partsRes.data) {
                    for (const p of partsRes.data as any[]) {
                        if (p.staff_id === staffId) {
                            participantsMap.set(p.comanda_item_id, p);
                        }
                    }
                }
            } catch {
                // Silencioso se mock ou ambiente sem a tabela
            }
        }

        // 5. Buscar commission_records do profissional para as comandas pagas
        const recordsRes = await this.db.from('commission_records')
            .select('id, comanda_id, comanda_item_id, staff_id, gross_value, net_value, commission_value, status, record_type, original_record_id, created_at')
            .eq('tenant_id', tenantId)
            .eq('staff_id', staffId)
            .in('comanda_id', paidComandaIds);

        if (recordsRes.error) this.fail(recordsRes.error, 'listSettledPaymentItems:commission_records');
        const records = (recordsRes.data || []) as RawCommissionRecord[];

        // 6. Fallback items para comandas sem commission_records
        const recordedComandaIds = new Set(records.map((r) => r.comanda_id));
        const unrecordedComandaIds = paidComandaIds.filter((id) => !recordedComandaIds.has(id));

        const fallbackItems: FallbackComandaItem[] = allItems
            .filter((item) => unrecordedComandaIds.includes(item.comanda_id) && item.staff_id === staffId)
            .map((item) => ({
                id: item.id,
                comanda_id: item.comanda_id,
                service_id: item.service_id ?? null,
                product_id: item.product_id ?? null,
                product_name: item.product_name ?? null,
                staff_id: item.staff_id || staffId,
                unit_price: item.unit_price,
                quantity: item.quantity,
                created_at: item.created_at,
            }));

        const reconciledRows = reconcileSettledCommissionsToPeriodRows({
            records,
            fallbackItems,
        });

        const rate = Math.min(Math.max(0, commissionRate), 1);
        const prodRate = Math.min(Math.max(0, productCommissionRate), 1);

        return reconciledRows.map((row, index) => {
            const item = row.comanda_item_id ? itemsById.get(row.comanda_item_id) : undefined;
            const quantity = Number(item?.quantity ?? 1) || 1;
            const gross = Number(row.amount);
            const unitPrice = item ? Number(item.unit_price) : (quantity > 0 ? gross / quantity : gross);
            const itemRate = isProductComandaItem(item ?? row) ? prodRate : rate;
            const commission = row.commission_value !== undefined && row.commission_value !== null
                ? Number(row.commission_value)
                : roundCents(gross * itemRate);

            const itemName = item?.services?.name || item?.product_name || `Atendimento #${row.comanda_id.slice(0, 8)}`;
            const customerName = comandaClientMap.get(row.comanda_id);
            const participant = row.comanda_item_id ? participantsMap.get(row.comanda_item_id) : undefined;
            const isShared = Boolean(
                participant && (participant.role === 'assistant' || participant.role === 'co_executor' || participant.percentage_share)
            );
            const sharePercentage = participant?.percentage_share
                ? Number(participant.percentage_share)
                : participant?.split_ratio
                ? Number(participant.split_ratio) * 100
                : undefined;

            return {
                id: row.comanda_item_id || `${row.comanda_id}-${index}`,
                comandaId: row.comanda_id,
                description: itemName,
                date: row.created_at,
                quantity,
                unitPrice: roundCents(unitPrice),
                grossAmount: roundCents(gross),
                commissionAmount: roundCents(commission),
                ...(customerName ? { customerName } : {}),
                ...(isShared ? { isShared, sharePercentage } : {}),
            };
        });
    }
}

function mapAdvance(row: AdvanceRow): BarberAdvance {
    return {
        id: row.id,
        tenantId: row.tenant_id,
        staffId: row.staff_id,
        amount: Number(row.amount),
        transactionId: row.transaction_id,
        settlementId: row.settlement_id,
        reversedAt: row.reversed_at,
        reversalMotivo: row.reversal_motivo,
        issuedAt: row.issued_at,
        notes: row.notes,
        createdBy: row.created_by,
        createdAt: row.created_at,
    };
}

function mapSettlement(row: SettlementRow): BarberPayoutSettlement {
    return {
        id: row.id,
        tenantId: row.tenant_id,
        staffId: row.staff_id,
        periodStart: row.period_start,
        periodEnd: row.period_end,
        grossCommission: Number(row.gross_commission),
        advancesDeducted: Number(row.advances_deducted),
        bonusesAdded: Number(row.bonuses_added),
        netPayout: Number(row.net_payout),
        status: row.status,
        paidAt: row.paid_at,
        paymentMethod: row.payment_method,
        cancelReason: row.cancel_reason,
        createdAt: row.created_at,
    };
}