import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Modal from '../components/ui/Modal';
import MetricCard from '../components/ui/MetricCard';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import Toast from '../components/Toast';
import { useAuth } from '../context/AuthContext';
import { usePayoutService } from '../src/hooks/usePayoutService';
import { getEffectiveCommissionRate } from '../src/lib/staff/roles';
import type {
    BarberPayoutConfig,
    BarberPayoutSettlement,
    SettlementComputation,
    SettlementStatus,
} from '../domain/payout/types';
import { roundCents, sumCents } from '../domain/payout/money';
import PayoutReceiptModal from '../components/payroll/PayoutReceiptModal';
import BarberAdvanceModal from '../components/payroll/BarberAdvanceModal';
import PendingAdvancesDrawer from '../components/payroll/PendingAdvancesDrawer';
import PayoutCycleConfigModal, {
    formatPayoutCycleBadge,
    isPayoutConfigDueInPeriod,
} from '../components/payroll/PayoutCycleConfigModal';

type RowStatus = SettlementStatus | 'unsettled';

interface PayrollRow {
    staffId: string;
    professionalName: string;
    role: string;
    avatar: string;
    /** Taxa efetiva em fração (0.4 = 40%). */
    commissionRate: number;
    productCommissionRate: number;
    /**
     * Pré-visualização calculada por `computeSettlement`, que é leitura pura.
     * Não substitui os valores do acerto persistido quando existe.
     */
    preview: SettlementComputation;
    settlement: BarberPayoutSettlement | null;
    config: BarberPayoutConfig | null;
    status: RowStatus;
}

const brl = (value: number): string =>
    `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

const STATUS_LABEL: Record<RowStatus, string> = {
    unsettled: 'Não apurado',
    draft: 'Rascunho',
    approved: 'Aprovado',
    paid: 'Pago',
    cancelled: 'Cancelado',
};

const STATUS_STYLE: Record<RowStatus, string> = {
    unsettled: 'bg-slate-50 text-slate-600 border-slate-200 dark:bg-white/5 dark:text-slate-400 dark:border-border-dark',
    draft: 'bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-500/10 dark:text-amber-400 dark:border-amber-500/20',
    approved: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-500 dark:border-amber-500/20',
    paid: 'bg-emerald-50 text-emerald-600 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20',
    cancelled: 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20',
};

const btnPrimary =
    'px-3 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-bold rounded-lg transition-colors';
const btnGhost =
    'px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 text-xs font-bold rounded-lg transition-colors';
const btnDanger =
    'px-3 py-2 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 text-xs font-bold rounded-lg transition-colors';

const Payroll: React.FC = () => {
    const { tenantId } = useAuth();
    const payout = usePayoutService();

    const [loading, setLoading] = useState(true);
    const [rows, setRows] = useState<PayrollRow[]>([]);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

    const toLocalDateStr = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

    const location = useLocation();
    const navigate = useNavigate();
    const suggestedBonus = (location.state as any)?.suggestedBonus as
        | {
              staffId: string;
              staffName: string;
              amount: number;
              tierLabel?: string;
              periodFrom?: string;
              periodTo?: string;
          }
        | undefined;

    const [startDate, setStartDate] = useState(() => {
        if (suggestedBonus?.periodFrom) return suggestedBonus.periodFrom;
        const now = new Date();
        const start = new Date(now.getFullYear(), now.getMonth(), 1);
        return toLocalDateStr(start);
    });
    const [endDate, setEndDate] = useState(() => suggestedBonus?.periodTo || toLocalDateStr(new Date()));
    const [searchName, setSearchName] = useState('');

    const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

    const [generateModalRow, setGenerateModalRow] = useState<PayrollRow | null>(null);
    const [bonusInput, setBonusInput] = useState('0,00');
    const [liveDraftPreview, setLiveDraftPreview] = useState<SettlementComputation | null>(null);
    const [computingDraftPreview, setComputingDraftPreview] = useState(false);

    const [payModalRow, setPayModalRow] = useState<PayrollRow | null>(null);
    const [paymentMethod, setPaymentMethod] = useState('pix');

    const [cancelModalRow, setCancelModalRow] = useState<PayrollRow | null>(null);
    const [cancelReason, setCancelReason] = useState('');

    const [receiptModalRow, setReceiptModalRow] = useState<PayrollRow | null>(null);
    const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
    const [advanceModalStaffId, setAdvanceModalStaffId] = useState<string | null>(null);
    const [advancesDrawerRow, setAdvancesDrawerRow] = useState<PayrollRow | null>(null);
    const [configModalRow, setConfigModalRow] = useState<PayrollRow | null>(null);
    const [dueFilter, setDueFilter] = useState<'all' | 'due_today' | 'due_period'>('all');

    const parsedBonus = useMemo(() => {
        const normalized = bonusInput.replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '');
        const num = Number.parseFloat(normalized);
        if (!Number.isFinite(num) || num <= 0) return 0;
        return roundCents(num);
    }, [bonusInput]);

    useEffect(() => {
        if (!generateModalRow || !tenantId || !payout) {
            setLiveDraftPreview(null);
            return;
        }

        let cancelled = false;
        setComputingDraftPreview(true);

        payout
            .computeSettlement({
                tenantId,
                staffId: generateModalRow.staffId,
                periodStart: startDate,
                periodEnd: endDate,
                commissionRate: generateModalRow.commissionRate,
                productCommissionRate: generateModalRow.productCommissionRate,
                bonusesAdded: parsedBonus,
            })
            .then((result) => {
                if (!cancelled) {
                    setLiveDraftPreview(result);
                }
            })
            .catch((err) => {
                console.error('Erro ao recalcular prévia com bônus:', err);
            })
            .finally(() => {
                if (!cancelled) {
                    setComputingDraftPreview(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [generateModalRow, tenantId, payout, startDate, endDate, parsedBonus]);

    const fetchData = useCallback(async () => {
        if (!tenantId || !payout || !startDate || !endDate) return;
        setLoading(true);

        try {
            const professionals = await payout.listEligibleProfessionals(
                tenantId,
                getEffectiveCommissionRate,
                { includeNonCommissioned: true },
            );

            const next: PayrollRow[] = [];

            for (const professional of professionals) {
                const productRate = professional.productCommissionRate ?? 0;
                // Leitura pura: nada é persistido na pré-visualização.
                const [preview, existing, config] = await Promise.all([
                    payout.computeSettlement({
                        tenantId,
                        staffId: professional.id,
                        periodStart: startDate,
                        periodEnd: endDate,
                        commissionRate: professional.commissionRate,
                        productCommissionRate: productRate,
                    }),
                    payout.getSettlementForPeriod(
                        tenantId,
                        professional.id,
                        startDate,
                        endDate,
                    ),
                    payout.getConfigByStaff(tenantId, professional.id),
                ]);

                next.push({
                    staffId: professional.id,
                    professionalName: professional.name,
                    role: professional.role,
                    avatar: professional.avatar,
                    commissionRate: professional.commissionRate,
                    productCommissionRate: productRate,
                    preview,
                    settlement: existing,
                    config,
                    status: existing?.status ?? 'unsettled',
                });
            }

            setRows(next);
        } catch (error) {
            console.error('Erro ao apurar repasse:', error);
            setToast({ message: 'Erro ao apurar o repasse.', type: 'error' });
            setRows([]);
        } finally {
            setLoading(false);
        }
    }, [tenantId, payout, startDate, endDate]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (!suggestedBonus || rows.length === 0) return;
        const target = rows.find((r) => r.staffId === suggestedBonus.staffId);
        if (target && target.status === 'unsettled') {
            setBonusInput(suggestedBonus.amount.toFixed(2).replace('.', ','));
            setLiveDraftPreview(target.preview);
            setGenerateModalRow(target);
            setToast({
                message: `Bonificação sugerida (${suggestedBonus.tierLabel || 'Meta de Produtos'}) para ${suggestedBonus.staffName}. Confirme o valor para gerar o repasse.`,
                type: 'info',
            });
        } else if (target) {
            setToast({
                message: `${suggestedBonus.staffName} já possui repasse ${target.status} neste período. Valor da bonificação sugerida: R$ ${suggestedBonus.amount.toFixed(2)}.`,
                type: 'info',
            });
        }
        navigate(location.pathname, { replace: true, state: {} });
    }, [suggestedBonus, rows, navigate, location.pathname]);

    const withBusy = async (staffId: string, fn: () => Promise<void>) => {
        setBusyStaffId(staffId);
        try {
            await fn();
        } finally {
            setBusyStaffId(null);
        }
    };

    const openGenerateModal = (row: PayrollRow) => {
        setBonusInput('0,00');
        setLiveDraftPreview(row.preview);
        setGenerateModalRow(row);
    };

    const handleConfirmGenerateDraft = async () => {
        if (!generateModalRow || !payout || !tenantId) return;
        const activePreview = liveDraftPreview ?? generateModalRow.preview;
        if (activePreview.grossCommission <= 0 && parsedBonus <= 0) return;

        await withBusy(generateModalRow.staffId, async () => {
            try {
                await payout.generateDraft({
                    tenantId,
                    staffId: generateModalRow.staffId,
                    periodStart: startDate,
                    periodEnd: endDate,
                    commissionRate: generateModalRow.commissionRate,
                    productCommissionRate: generateModalRow.productCommissionRate,
                    bonusesAdded: parsedBonus,
                });
                setToast({ message: 'Acerto gerado com sucesso.', type: 'success' });
                setGenerateModalRow(null);
                await fetchData();
            } catch (error) {
                console.error('Erro ao gerar acerto:', error);
                setToast({ message: 'Erro ao gerar o acerto.', type: 'error' });
            }
        });
    };

    const handleApprove = (row: PayrollRow) =>
        withBusy(row.staffId, async () => {
            if (!payout || !tenantId || !row.settlement) return;
            try {
                await payout.approveSettlement(tenantId, row.settlement.id);
                setToast({ message: 'Acerto aprovado para pagamento.', type: 'success' });
                await fetchData();
            } catch (error) {
                console.error('Erro ao aprovar:', error);
                setToast({ message: 'Erro ao aprovar o acerto.', type: 'error' });
            }
        });

    const handleConfirmPayment = async () => {
        if (!payout || !tenantId || !payModalRow?.settlement) return;
        await withBusy(payModalRow.staffId, async () => {
            try {
                await payout.markSettlementAsPaid(tenantId, payModalRow.settlement!.id, {
                    paymentMethod,
                    staffName: payModalRow.professionalName,
                });
                setToast({ message: 'Pagamento registrado.', type: 'success' });
                setPayModalRow(null);
                await fetchData();
            } catch (error) {
                console.error('Erro ao pagar:', error);
                setToast({ message: 'Erro ao registrar o pagamento.', type: 'error' });
            }
        });
    };

    const handleCancel = async () => {
        if (!payout || !tenantId || !cancelModalRow?.settlement) return;
        if (!cancelReason.trim()) return;
        await withBusy(cancelModalRow.staffId, async () => {
            try {
                const { result } = await payout.cancelSettlement(
                    tenantId,
                    cancelModalRow.settlement!.id,
                    cancelReason,
                );
                const liberado = result.unlinkedAdvances;
                setToast({
                    message:
                        liberado > 0
                            ? `Acerto cancelado. ${liberado} vale(s) voltaram a pendente.`
                            : 'Acerto cancelado.',
                    type: 'info',
                });
                setCancelModalRow(null);
                setCancelReason('');
                await fetchData();
            } catch (error) {
                console.error('Erro ao cancelar:', error);
                setToast({ message: 'Erro ao cancelar o acerto.', type: 'error' });
            }
        });
    };

    const dueCounts = useMemo(() => {
        let dueToday = 0;
        let duePeriod = 0;
        for (const row of rows) {
            const status = isPayoutConfigDueInPeriod(row.config, startDate, endDate);
            if (status.dueToday) dueToday += 1;
            if (status.dueInPeriod) duePeriod += 1;
        }
        return { dueToday, duePeriod };
    }, [rows, startDate, endDate]);

    const filteredRows = useMemo(
        () =>
            rows.filter((r) => {
                const matchesName = r.professionalName
                    .toLowerCase()
                    .includes(searchName.toLowerCase());
                if (!matchesName) return false;
                if (dueFilter === 'all') return true;
                const dueStatus = isPayoutConfigDueInPeriod(r.config, startDate, endDate);
                if (dueFilter === 'due_today') return dueStatus.dueToday;
                if (dueFilter === 'due_period') return dueStatus.dueInPeriod;
                return true;
            }),
        [rows, searchName, dueFilter, startDate, endDate],
    );

    /**
     * KPIs somam o que está PERSISTIDO. Quando não há acerto, a
     * pré-visualização entra — mas nunca como se fosse valor já apurado,
     * porque o gestor ainda precisa aprovar.
     */
    const kpis = useMemo(() => {
        const gross: number[] = [];
        const advances: number[] = [];
        const bonuses: number[] = [];
        const net: number[] = [];
        let payable = 0;
        let paid = 0;

        for (const row of filteredRows) {
            const base = row.settlement
                ? {
                      grossCommission: row.settlement.grossCommission,
                      advancesDeducted: row.settlement.advancesDeducted,
                      bonusesAdded: row.settlement.bonusesAdded,
                      netPayout: row.settlement.netPayout,
                  }
                : row.preview;

            gross.push(base.grossCommission);
            advances.push(base.advancesDeducted);
            bonuses.push(base.bonusesAdded);

            if (row.status !== 'cancelled') {
                net.push(base.netPayout);
            }

            if (row.status === 'paid') paid += base.netPayout;
            else if (row.status !== 'cancelled') payable += base.netPayout;
        }

        return {
            totalGross: sumCents(gross),
            totalAdvances: sumCents(advances),
            totalBonuses: sumCents(bonuses),
            totalNet: sumCents(net),
            totalToPay: sumCents([payable]),
            totalPaid: sumCents([paid]),
        };
    }, [filteredRows]);

    const renderActions = (row: PayrollRow) => {
        if (busyStaffId === row.staffId) {
            return <span className="text-xs text-slate-400">Processando...</span>;
        }

        switch (row.status) {
            case 'unsettled':
                return (
                    <div className="flex gap-2 justify-end items-center">
                        <button
                            onClick={() => setReceiptModalRow(row)}
                            className={btnGhost}
                            title="Visualizar prévia do recibo/demonstrativo"
                        >
                            <span className="material-symbols-outlined text-[16px]">visibility</span>
                            Prévia
                        </button>
                        <button onClick={() => openGenerateModal(row)} className={btnPrimary}>
                            GERAR ACERTO
                        </button>
                    </div>
                );
            case 'draft':
                return (
                    <div className="flex gap-2 justify-end items-center">
                        <button
                            onClick={() => setReceiptModalRow(row)}
                            className={btnGhost}
                            title="Visualizar prévia do recibo/demonstrativo"
                        >
                            <span className="material-symbols-outlined text-[16px]">visibility</span>
                            Prévia
                        </button>
                        <button onClick={() => handleApprove(row)} className={btnPrimary}>
                            APROVAR
                        </button>
                        <button
                            onClick={() => {
                                setCancelModalRow(row);
                                setCancelReason('');
                            }}
                            className={btnDanger}
                        >
                            CANCELAR
                        </button>
                    </div>
                );
            case 'approved':
                return (
                    <div className="flex gap-2 justify-end items-center">
                        <button
                            onClick={() => setReceiptModalRow(row)}
                            className={btnGhost}
                            title="Visualizar comprovante de conferência"
                        >
                            <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                            Voucher
                        </button>
                        <button onClick={() => setPayModalRow(row)} className={btnPrimary}>
                            REGISTRAR PAGAMENTO
                        </button>
                        <button
                            onClick={() => {
                                setCancelModalRow(row);
                                setCancelReason('');
                            }}
                            className={btnDanger}
                        >
                            CANCELAR
                        </button>
                    </div>
                );
            case 'paid':
                return (
                    <div className="flex gap-2 justify-end items-center">
                        <button
                            onClick={() => setReceiptModalRow(row)}
                            className="px-3 py-2 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
                            title="Visualizar e Imprimir Recibo Oficial de Quitação"
                        >
                            <span className="material-symbols-outlined text-[18px]">receipt_long</span>
                            Recibo
                        </button>
                    </div>
                );
            case 'cancelled':
                return (
                    <span className="text-xs text-slate-400 font-bold uppercase">
                        {STATUS_LABEL[row.status]}
                    </span>
                );
        }
    };

    return (
        <div className="space-y-6 animate-fade-in relative pb-10">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink dark:text-white tracking-tight">
                        Comissões &amp; Repasses
                    </h1>
                    <p className="text-sm text-ink-soft mt-0.5">
                        Fechamento de repasses de {startDate} até {endDate}, calculado sobre pagamentos já liquidados no caixa.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => {
                            setAdvanceModalStaffId(null);
                            setAdvanceModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-primary hover:bg-primary-dark text-night text-sm font-bold rounded-xl shadow-xs transition-colors"
                    >
                        <span className="material-symbols-outlined text-[18px]">payments</span>
                        Lançar Vale
                    </button>
                    <button onClick={fetchData} className={btnGhost}>
                        <span className="material-symbols-outlined text-[18px]">refresh</span>
                        Atualizar
                    </button>
                </div>
            </header>

            {/* Abas unificadas: Comissões (Produção) | Repasse & Folha */}
            <nav aria-label="Abas de comissões e repasse" className="inline-flex items-center gap-1 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-1">
                <button
                    type="button"
                    onClick={() => navigate('/commissions')}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white transition-colors cursor-pointer"
                >
                    Apuração de Comissões
                </button>
                <button
                    type="button"
                    aria-current="page"
                    className="px-4 py-2 rounded-lg text-xs font-bold bg-primary/15 text-primary-dark dark:text-primary border border-primary/30 cursor-pointer"
                >
                    Fechamento &amp; Repasse
                </button>
            </nav>

            {/* Bloco Dominante: Total Líquido a Repassar + Subordinados */}
            <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
                <div>
                    <span className="text-xs font-semibold text-ink-soft block">Total Líquido a Repassar</span>
                    <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-success">
                        {brl(kpis.totalNet)}
                    </div>
                    <p className="mt-2 text-xs text-ink-soft">
                        A pagar: <strong className="text-ink dark:text-white tabular-nums">{brl(kpis.totalToPay)}</strong> · Pago: <strong className="text-success tabular-nums">{brl(kpis.totalPaid)}</strong>
                    </p>
                </div>

                <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
                    <div>
                        <span className="text-xs text-ink-soft block">Total Apurado</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {brl(kpis.totalGross)}
                        </span>
                        <span className="text-xs text-ink-soft">
                            {kpis.totalBonuses > 0 ? `+ ${brl(kpis.totalBonuses)} em bônus` : 'Base liquidada'}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Vales Deduzidos</span>
                        <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${kpis.totalAdvances > 0 ? 'text-danger' : 'text-ink-soft'}`}>
                            {brl(kpis.totalAdvances)}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Profissionais Elegíveis</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {filteredRows.length}
                        </span>
                    </div>
                </div>
            </section>

            <div className="bg-white dark:bg-card-dark p-4 rounded-xl border border-slate-200 dark:border-border-dark space-y-4">
                <div className="flex flex-col md:flex-row gap-4">
                    <div className="w-full md:w-80">
                        <DateRangeFilter
                            startDate={startDate}
                            endDate={endDate}
                            onStartDateChange={setStartDate}
                            onEndDateChange={setEndDate}
                            showPresets={true}
                        />
                    </div>
                    <div className="flex-1 relative">
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 ml-1">
                            Buscar Profissional
                        </label>
                        <div className="relative">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                                search
                            </span>
                            <input
                                type="text"
                                placeholder="Nome do profissional..."
                                value={searchName}
                                onChange={(e) => setSearchName(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2 pl-10 pr-4 text-sm focus:ring-1 focus:ring-primary outline-none"
                            />
                        </div>
                    </div>
                </div>

                {/* Filtro de Vencimento de Ciclo (G2 — ADR-030) */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-border-dark">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Filtro de Vencimento Contratual:
                    </span>
                    <div className="inline-flex rounded-xl border border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/[0.02] p-1 gap-1">
                        <button
                            type="button"
                            onClick={() => setDueFilter('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                dueFilter === 'all'
                                    ? 'bg-white dark:bg-card-dark text-slate-900 dark:text-white shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                        >
                            Todos ({rows.length})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDueFilter('due_today')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                dueFilter === 'due_today'
                                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                        >
                            A Vencer Hoje ({dueCounts.dueToday})
                        </button>
                        <button
                            type="button"
                            onClick={() => setDueFilter('due_period')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                                dueFilter === 'due_period'
                                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                        >
                            A Vencer no Período ({dueCounts.duePeriod})
                        </button>
                    </div>
                </div>
            </div>

            <div className="bg-white dark:bg-card-dark rounded-2xl border border-slate-200 dark:border-border-dark overflow-hidden shadow-sm">
                <div className="sm:hidden px-4 py-2 border-b border-slate-100 dark:border-border-dark bg-slate-50/70 dark:bg-white/[0.02] text-[10px] font-bold uppercase tracking-wide text-slate-500">
                    Deslize para ver todos os campos
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[980px] text-left border-collapse">
                        <thead className="bg-slate-50 dark:bg-white/5 border-b border-slate-200 dark:border-border-dark">
                            <tr>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Profissional</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Taxa</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Base Liquidada</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Vales</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Liquido</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest">Status</th>
                                <th className="px-6 py-4 text-[11px] font-black text-slate-500 uppercase tracking-widest text-right">Acao</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-border-dark text-slate-900 dark:text-white">
                            {loading ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                                        Apurando...
                                    </td>
                                </tr>
                            ) : filteredRows.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500">
                                        <div className="max-w-md mx-auto space-y-2 py-4">
                                            <span className="material-symbols-outlined text-4xl text-slate-400">group_off</span>
                                            <p className="font-semibold text-slate-700 dark:text-slate-300">
                                                Nenhum profissional elegível encontrado
                                            </p>
                                            <p className="text-xs text-slate-400">
                                                {searchName
                                                    ? `Nenhum profissional corresponde à busca "${searchName}".`
                                                    : 'Certifique-se de que há membros com o perfil de Barbeiro ou Gerente ativos em Equipe.'}
                                            </p>
                                        </div>
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((row) => {
                                    const amounts = row.settlement
                                        ? {
                                              gross: row.settlement.grossCommission,
                                              advances: row.settlement.advancesDeducted,
                                              bonuses: row.settlement.bonusesAdded,
                                              net: row.settlement.netPayout,
                                          }
                                        : {
                                              gross: row.preview.grossCommission,
                                              advances: row.preview.advancesDeducted,
                                              bonuses: row.preview.bonusesAdded,
                                              net: row.preview.netPayout,
                                          };

                                    return (
                                        <tr
                                            key={row.staffId}
                                            className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors"
                                        >
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <div className="flex items-center gap-3">
                                                    <img
                                                        src={
                                                            row.avatar ||
                                                            `https://ui-avatars.com/api/?name=${encodeURIComponent(row.professionalName)}`
                                                        }
                                                        alt={row.professionalName}
                                                        className="w-10 h-10 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                                                    />
                                                    <div>
                                                        <span className="text-sm font-bold text-slate-800 dark:text-white block">
                                                            {row.professionalName}
                                                        </span>
                                                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                                            <span className="text-[10px] text-slate-500">{row.role}</span>
                                                            <span className="text-slate-300 dark:text-slate-600">•</span>
                                                            <button
                                                                type="button"
                                                                onClick={() => setConfigModalRow(row)}
                                                                title="Ajustar política de repasse e vales (Lei Salão-Parceiro)"
                                                                className="inline-flex items-center gap-1 rounded-md border border-amber-200 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 transition-colors"
                                                            >
                                                                <span>{formatPayoutCycleBadge(row.config)}</span>
                                                                <span className="material-symbols-outlined text-[12px]">
                                                                    settings
                                                                </span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-sm font-medium text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                                {(row.commissionRate * 100).toFixed(0)}%
                                            </td>
                                            <td className="px-6 py-4 text-sm font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                                                <span>{brl(amounts.gross)}</span>
                                                {row.preview.paymentCount > 0 && (
                                                    <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                                                        {row.preview.paymentCount} item(ns) apurado(s)
                                                    </span>
                                                )}
                                                {amounts.bonuses > 0 && (
                                                    <span className="block text-[10px] font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                                                        + {brl(amounts.bonuses)} (Bônus / Diária)
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <button
                                                    type="button"
                                                    onClick={() => setAdvancesDrawerRow(row)}
                                                    title="Conferir e estornar vales pendentes"
                                                    className={`group inline-flex flex-col items-start rounded-lg px-2 py-1 -mx-2 transition-colors hover:bg-slate-100 dark:hover:bg-white/5 ${
                                                        amounts.advances > 0
                                                            ? 'text-rose-500 font-bold'
                                                            : 'text-slate-400 font-bold'
                                                    }`}
                                                >
                                                    <span className="inline-flex items-center gap-1 text-sm">
                                                        {amounts.advances > 0 ? `- ${brl(amounts.advances)}` : brl(0)}
                                                        <span className="material-symbols-outlined text-[14px] opacity-60 group-hover:opacity-100 transition-opacity">
                                                            open_in_new
                                                        </span>
                                                    </span>
                                                    {row.preview.consumedAdvanceIds.length + row.preview.remainingAdvanceIds.length > 0 && (
                                                        <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400">
                                                            {row.preview.consumedAdvanceIds.length + row.preview.remainingAdvanceIds.length} vale(s) em aberto
                                                        </span>
                                                    )}
                                                </button>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span className="text-base font-black text-slate-900 dark:text-white">
                                                    {brl(amounts.net)}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap">
                                                <span
                                                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border ${STATUS_STYLE[row.status]}`}
                                                >
                                                    {STATUS_LABEL[row.status]}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 whitespace-nowrap text-right">
                                                {renderActions(row)}
                                            </td>
                                        </tr>
                                    );
                                })
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <Modal
                isOpen={generateModalRow !== null}
                onClose={() => setGenerateModalRow(null)}
                title="Gerar Acerto de Repasse"
                maxWidth="md"
            >
                {generateModalRow && (() => {
                    const activePreview = liveDraftPreview ?? generateModalRow.preview;
                    const isZeroBlocked =
                        activePreview.grossCommission <= 0 && activePreview.bonusesAdded <= 0;

                    return (
                        <div className="space-y-5">
                            <div className="flex items-center justify-between bg-slate-50 dark:bg-white/[0.02] p-3.5 rounded-xl border border-slate-200 dark:border-border-dark">
                                <div>
                                    <span className="text-xs font-bold text-slate-900 dark:text-white block">
                                        {generateModalRow.professionalName}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                        Período: {startDate} até {endDate} • Taxa: {(generateModalRow.commissionRate * 100).toFixed(0)}%
                                    </span>
                                </div>
                                {computingDraftPreview && (
                                    <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                                        Recalculando...
                                    </span>
                                )}
                            </div>

                            <div>
                                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 ml-1">
                                    Salário Fixo / Bônus / Diária Extra (R$)
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                                        R$
                                    </span>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={bonusInput}
                                        onChange={(e) => setBonusInput(e.target.value)}
                                        placeholder="0,00"
                                        className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2.5 pl-10 pr-4 text-sm font-bold text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none tabular-nums"
                                    />
                                </div>
                                <p className="text-[11px] text-slate-400 mt-1 ml-1">
                                    Salário base para colaboradores fixos, acréscimos, metas ou diárias garantidas somam à margem líquida do período.
                                </p>
                            </div>

                            <div className="bg-slate-50 dark:bg-white/[0.02] p-5 rounded-xl border border-slate-200 dark:border-border-dark space-y-3">
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-slate-500">Comissão Bruta ({activePreview.paymentCount} itens):</span>
                                    <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                                        {brl(activePreview.grossCommission)}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-slate-500">(+) Salário / Bônus / Adicionais:</span>
                                    <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                                        + {brl(activePreview.bonusesAdded)}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-slate-500">
                                        (-) Vales Deduzidos (FIFO • {activePreview.consumedAdvanceIds.length}):
                                    </span>
                                    <span className="font-bold text-red-500 tabular-nums">
                                        - {brl(activePreview.advancesDeducted)}
                                    </span>
                                </div>
                                <div className="pt-3 mt-3 border-t border-slate-200 dark:border-border-dark flex justify-between items-center">
                                    <span className="text-sm font-bold uppercase text-slate-900 dark:text-white tracking-wider">
                                        LÍQUIDO A PAGAR
                                    </span>
                                    <span className="text-2xl font-black text-primary tabular-nums">
                                        {brl(activePreview.netPayout)}
                                    </span>
                                </div>
                            </div>

                            {activePreview.remainingAdvanceIds.length > 0 && (
                                <div className="rounded-xl border border-amber-200 dark:border-amber-500/20 bg-amber-50 dark:bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
                                    <span className="material-symbols-outlined text-base shrink-0 mt-0.5">
                                        warning
                                    </span>
                                    <span>
                                        <strong>Corte estrito FIFO:</strong> {activePreview.remainingAdvanceIds.length} vale(s) pendente(s) excederam a capacidade líquida deste período e permanecerão pendentes para o próximo ciclo.
                                    </span>
                                </div>
                            )}

                            {isZeroBlocked && (
                                <div className="rounded-xl border border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/[0.02] p-3 text-xs text-slate-500">
                                    Não há comissões liquidadas neste período. Informe o <strong>Salário Fixo / Bônus / Diária Extra</strong> acima de R$ 0,00 para gerar o acerto.
                                </div>
                            )}

                            <div className="flex gap-3 pt-2">
                                <button
                                    onClick={() => setGenerateModalRow(null)}
                                    className="flex-1 py-3 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                                >
                                    Cancelar
                                </button>
                                <button
                                    onClick={handleConfirmGenerateDraft}
                                    disabled={
                                        isZeroBlocked ||
                                        computingDraftPreview ||
                                        busyStaffId === generateModalRow.staffId
                                    }
                                    className="flex-1 py-3 rounded-xl text-sm font-bold text-night bg-primary hover:bg-primary-dark shadow-lg shadow-primary/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed font-display"
                                >
                                    Confirmar e Gerar Acerto
                                </button>
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            <Modal
                isOpen={payModalRow !== null}
                onClose={() => setPayModalRow(null)}
                title="Registrar Pagamento"
                maxWidth="md"
            >
                {payModalRow?.settlement && (
                    <div className="space-y-6">
                        <div className="bg-slate-50 dark:bg-white/[0.02] p-5 rounded-xl border border-slate-200 dark:border-border-dark space-y-3">
                            <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-500">Base Liquidada:</span>
                                <span className="font-bold text-slate-900 dark:text-white">
                                    {brl(payModalRow.settlement.grossCommission)}
                                </span>
                            </div>
                            {payModalRow.settlement.bonusesAdded > 0 && (
                                <div className="flex justify-between items-center text-sm">
                                    <span className="text-slate-500">Bônus / Diária:</span>
                                    <span className="font-bold text-amber-600 dark:text-amber-400">
                                        + {brl(payModalRow.settlement.bonusesAdded)}
                                    </span>
                                </div>
                            )}
                            <div className="flex justify-between items-center text-sm">
                                <span className="text-slate-500">Vales Abatidos:</span>
                                <span className="font-bold text-red-500">
                                    - {brl(payModalRow.settlement.advancesDeducted)}
                                </span>
                            </div>
                            <div className="pt-3 mt-3 border-t border-slate-200 dark:border-border-dark flex justify-between items-center">
                                <span className="text-sm font-bold uppercase text-slate-900 dark:text-white tracking-wider">
                                    LIQUIDO A PAGAR
                                </span>
                                <span className="text-2xl font-black text-primary">
                                    {brl(payModalRow.settlement.netPayout)}
                                </span>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 ml-1">
                                Metodo de Quitacao
                            </label>
                            <select
                                value={paymentMethod}
                                onChange={(e) => setPaymentMethod(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none"
                            >
                                <option value="pix">Pix</option>
                                <option value="dinheiro">Dinheiro</option>
                                <option value="transferencia">Transferencia</option>
                            </select>
                        </div>

                        <div className="flex gap-3 pt-2">
                            <button
                                onClick={() => setPayModalRow(null)}
                                className="flex-1 py-3 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                            >
                                Voltar
                            </button>
                            <button
                                onClick={handleConfirmPayment}
                                className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-500/20 transition-all font-display"
                            >
                                Confirmar Pagamento
                            </button>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                isOpen={cancelModalRow !== null}
                onClose={() => setCancelModalRow(null)}
                title="Cancelar Acerto"
                maxWidth="md"
            >
                <div className="space-y-6">
                    <p className="text-sm text-slate-600 dark:text-slate-400">
                        Os vales vinculados a este acerto voltam a pendente e poderao ser abatidos
                        em um proximo ciclo. O motivo e obrigatorio e fica registrado no acerto.
                    </p>
                    <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 ml-1">
                            Motivo
                        </label>
                        <textarea
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            rows={3}
                            placeholder="Ex.: acerto gerado em duplicidade"
                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2 px-3 text-sm focus:ring-1 focus:ring-primary outline-none resize-none"
                        />
                    </div>
                    <div className="flex gap-3 pt-2">
                        <button
                            onClick={() => setCancelModalRow(null)}
                            className="flex-1 py-3 rounded-xl text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                        >
                            Voltar
                        </button>
                        <button
                            onClick={handleCancel}
                            disabled={!cancelReason.trim()}
                            className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-rose-600 hover:bg-rose-700 shadow-lg shadow-rose-500/20 transition-all disabled:opacity-50 font-display"
                        >
                            Cancelar Acerto
                        </button>
                    </div>
                </div>
            </Modal>

            {/* Modal Oficial de Recibo / Voucher de Comissões */}
            <PayoutReceiptModal
                isOpen={receiptModalRow !== null}
                onClose={() => setReceiptModalRow(null)}
                staff={
                    receiptModalRow
                        ? {
                              id: receiptModalRow.staffId,
                              name: receiptModalRow.professionalName,
                              role: receiptModalRow.role,
                              avatar: receiptModalRow.avatar,
                              commissionRate: receiptModalRow.commissionRate,
                              productCommissionRate: receiptModalRow.productCommissionRate,
                          }
                        : null
                }
                periodStart={startDate}
                periodEnd={endDate}
                settlement={receiptModalRow?.settlement ?? null}
                preview={receiptModalRow?.preview ?? null}
                status={receiptModalRow?.status ?? 'unsettled'}
            />

            {/* Modal de Lançamento de Vale / Adiantamento (G1) */}
            <BarberAdvanceModal
                isOpen={advanceModalOpen}
                onClose={() => {
                    setAdvanceModalOpen(false);
                    setAdvanceModalStaffId(null);
                }}
                defaultStaffId={advanceModalStaffId}
                defaultOrigin="bank"
                onSuccess={(info) => {
                    setToast({
                        message: `Vale de ${brl(info.amount)} lançado para ${info.staffName}.`,
                        type: 'success',
                    });
                    fetchData();
                }}
            />

            {/* Gaveta de Vales Pendentes & Estorno Atômico (G1) */}
            <PendingAdvancesDrawer
                isOpen={advancesDrawerRow !== null}
                onClose={() => setAdvancesDrawerRow(null)}
                staff={advancesDrawerRow ? { id: advancesDrawerRow.staffId, name: advancesDrawerRow.professionalName } : null}
                onChanged={() => {
                    setToast({
                        message: 'Vale estornado. Saldo de comissões recalculado.',
                        type: 'info',
                    });
                    fetchData();
                }}
                onNewAdvanceClick={(sid) => {
                    setAdvancesDrawerRow(null);
                    setAdvanceModalStaffId(sid);
                    setAdvanceModalOpen(true);
                }}
            />

            {/* Atalho Operacional de Configuração de Ciclo & Vales (G2) */}
            <PayoutCycleConfigModal
                isOpen={configModalRow !== null}
                onClose={() => setConfigModalRow(null)}
                staffId={configModalRow?.staffId ?? null}
                staffName={configModalRow?.professionalName ?? ''}
                initialConfig={configModalRow?.config ?? null}
                onSaved={() => {
                    setToast({
                        message: 'Política de repasse atualizada com sucesso.',
                        type: 'success',
                    });
                    fetchData();
                }}
            />
        </div>
    );
};

export default Payroll;