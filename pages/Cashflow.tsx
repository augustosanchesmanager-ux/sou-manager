import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
    PlusCircle,
    Loader2,
    Tag,
    RefreshCw,
} from 'lucide-react';
import Toast from '../components/Toast';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import DateRangeFilter from '../components/ui/DateRangeFilter';
import ExportActionsDropdown from '../src/components/common/ExportActionsDropdown';
import type { ExportPayload } from '../src/utils/export/types';
import { useTenantOptional } from '../src/context/TenantContext';
import EmptyStateFinance from '../components/financial/EmptyStateFinance';
import CashFlowChart from '../components/financial/CashFlowChart';
import { AuditAdjustmentButton } from '../components/audit';
import { EnrichedCashFlowEntry } from '../components/financial/types';
import { useAuth } from '../context/AuthContext';
import { getSharedClient, supabase } from '../services/supabaseClient';
import { transactionRepository } from '../domain/transaction/repository';
import { financialReversalRepository } from '../domain/financial/reversal-repository';
import { formatCurrency } from '../shared/format/currency';
import {
    DEFAULT_TENANT_BUSINESS_RULES,
    getTenantBusinessRules,
    upsertTenantBusinessRules,
} from '../src/lib/finance/businessRules';
import {
    computePreviousCashflowBalance,
    matchesPaymentOriginFilter,
    roundCashflowCurrency,
    type CashflowBalanceAmountRow,
    type PaymentOriginFilter,
} from '../src/lib/finance/cashflowBalance';
import {
    createReversalKey,
    reverseFinancialTransaction,
    type FinancialReversalType,
} from '../src/lib/finance/reversal';
import { isAuditPinFormatValid, normalizeAuditPin } from '../src/lib/audit/competence';
import CashLedger from './CashLedger';

type ActiveTab = 'all' | 'income' | 'expense' | 'ledger';

const formatCashflowDate = (rawDate: string): string => {
    const trimmed = String(rawDate || '').trim();
    if (!trimmed) return '-';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed) || /^\d{4}-\d{2}-\d{2}[T ]00:00:00(?:\.\d+)?(?:Z|\+00(?::00)?)?$/.test(trimmed)) {
        const [y, m, d] = trimmed.slice(0, 10).split('-');
        return `${d}/${m}/${y}`;
    }
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toLocaleDateString('pt-BR');
};

interface TransactionRecord {
    id: string;
    tenant_id?: string | null;
    type: string;
    category: string | null;
    amount: number | string | null;
    description: string | null;
    payment_method: string | null;
    date: string | null;
    created_at?: string | null;
    status?: string | null;
    source_type?: string | null;
    source_id?: string | null;
}

interface FinancialReversalRecord {
    original_transaction_id: string | null;
    reversal_transaction_id?: string | null;
    reversal_type?: string | null;
    amount: number | string | null;
    reason_type?: string | null;
    created_at?: string | null;
}

type CashflowReversalSummary = {
    reversalTransactionId: string | null;
    reversalType: string;
    amount: number;
    reasonType: string;
    createdAt: string | null;
};

type CashflowReversalSource = CashflowReversalSummary & {
    originalTransactionId: string | null;
};

type CashflowEntry = EnrichedCashFlowEntry & {
    transactionType: string;
    transactionStatus: string | null;
    sourceType: string | null;
    sourceId: string | null;
    tenantId: string | null;
    reversedAmount: number;
    reversibleAmount: number;
    reversalStatus: 'none' | 'partial' | 'full';
    reversals: CashflowReversalSummary[];
    isReversalTransaction: boolean;
    reversalSource: CashflowReversalSource | null;
};

type ReversalReason =
    | 'baixa_indevida'
    | 'cobranca_duplicada'
    | 'devolucao_ao_cliente'
    | 'erro_forma_pagamento'
    | 'erro_operacional'
    | 'cancelamento_administrativo'
    | 'cliente_duplicado'
    | 'outro';

type RefundMethod = 'pix' | 'cash' | 'credit' | 'debit' | 'other';

const CASHFLOW_EMPTY_COPY: Record<ActiveTab, { title: string; description: string }> = {
    all: {
        title: 'Nenhuma movimentação encontrada',
        description: 'Não há transações registradas para o período selecionado.',
    },
    income: {
        title: 'Nenhuma entrada encontrada',
        description: 'Entradas registradas no período aparecerão aqui.',
    },
    expense: {
        title: 'Nenhuma saída encontrada',
        description: 'Saídas, estornos e devoluções registradas no período aparecerão aqui.',
    },
    ledger: {
        title: 'Livro Operacional & Vales',
        description: 'Consulte e liquide despesas operacionais e vales.',
    },
};

const toDateTimeInputValue = (date: Date) => {
    const offsetMs = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
};

const normalizeRefundMethod = (value?: string | null): RefundMethod => {
    const normalized = String(value || '').trim().toLowerCase();

    if (['pix', 'cash', 'credit', 'debit', 'other'].includes(normalized)) {
        return normalized as RefundMethod;
    }
    if (normalized.includes('dinheiro') || normalized.includes('cash')) return 'cash';
    if (normalized.includes('credito') || normalized.includes('credit')) return 'credit';
    if (normalized.includes('debito') || normalized.includes('debit')) return 'debit';
    if (normalized.includes('pix')) return 'pix';

    return 'pix';
};

const getReversalTypeLabel = (value?: string | null) => {
    if (value === 'wrong_settlement') return 'Estorno';
    if (value === 'full_refund') return 'Devolucao total';
    if (value === 'partial_refund') return 'Devolucao parcial';
    return 'Reversao';
};

const Cashflow: React.FC = () => {
    const navigate = useNavigate();
    const { tenantId, accessRole, canAccessSuperAdmin } = useAuth();
    const tenantCtx = useTenantOptional();
    const tenantName = tenantCtx?.tenant?.name || 'Unidade SMG Barber';
    const hasTenantContext = Boolean(tenantId);
    const [searchParams, setSearchParams] = useSearchParams();
    const txParam = searchParams.get('tx');
    const actionParam = searchParams.get('action');
    const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
        const view = searchParams.get('view');
        if (view === 'ledger') return 'ledger';
        const type = searchParams.get('type');
        if (type === 'income' || type === 'expense' || type === 'ledger') return type;
        return 'all';
    });
    const [highlightedTxId, setHighlightedTxId] = useState<string | null>(txParam);
    const handledTxParamRef = React.useRef<string | null>(null);

    const [dateFrom, setDateFrom] = useState(() => {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}-01`;
    });
    const [dateTo, setDateTo] = useState(() => {
        const now = new Date();
        const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        const y = last.getFullYear();
        const m = String(last.getMonth() + 1).padStart(2, '0');
        const d = String(last.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    });
    const filterMonth = dateFrom.slice(0, 7);

    const [openingBalanceDate, setOpeningBalanceDate] = useState<string | null>(null);
    const [openingBalanceAmount, setOpeningBalanceAmount] = useState(0);
    const [prevRowsSinceCutoff, setPrevRowsSinceCutoff] = useState<CashflowBalanceAmountRow[]>([]);
    const [cutoffModalOpen, setCutoffModalOpen] = useState(false);
    const [cutoffDateInput, setCutoffDateInput] = useState('');
    const [cutoffAmountInput, setCutoffAmountInput] = useState('0');
    const [cutoffSaving, setCutoffSaving] = useState(false);
    const [paymentOriginFilter, setPaymentOriginFilter] = useState<PaymentOriginFilter>('all');
    const [manualModalType, setManualModalType] = useState<'income' | 'expense' | null>(null);
    const [manualAmount, setManualAmount] = useState('');
    const [manualDescription, setManualDescription] = useState('');
    const [manualMethod, setManualMethod] = useState<'cash' | 'pix' | 'debit' | 'credit'>('cash');
    const [manualCategory, setManualCategory] = useState('');
    const [manualSubmitting, setManualSubmitting] = useState(false);

    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [entries, setEntries] = useState<CashflowEntry[]>([]);
    const [selectedEntry, setSelectedEntry] = useState<CashflowEntry | null>(null);
    const [reversalEntry, setReversalEntry] = useState<CashflowEntry | null>(null);
    const [reversalType, setReversalType] = useState<FinancialReversalType>('full_refund');
    const [reversalAmount, setReversalAmount] = useState('');
    const [refundMethod, setRefundMethod] = useState<RefundMethod>('pix');
    const [reversalDate, setReversalDate] = useState(() => toDateTimeInputValue(new Date()));
    const [reasonType, setReasonType] = useState<ReversalReason>('devolucao_ao_cliente');
    const [reasonNote, setReasonNote] = useState('');
    const [reversalAuditPin, setReversalAuditPin] = useState('');
    const [reversalConfirmed, setReversalConfirmed] = useState(false);
    const [reversalIdempotencyKey, setReversalIdempotencyKey] = useState<string | null>(null);
    const [reversingId, setReversingId] = useState<string | null>(null);

    const canRequestFinancialReversal =
        canAccessSuperAdmin || ['owner', 'admin', 'manager', 'superadmin'].includes(accessRole);

    const handleTabChange = (tab: ActiveTab) => {
        setActiveTab(tab);
        if (tab === 'all') {
            setSearchParams({});
        } else if (tab === 'ledger') {
            setSearchParams({ view: 'ledger' });
        } else {
            setSearchParams({ type: tab });
        }
    };

    const fetchData = useCallback(async () => {
        if (!tenantId || !dateFrom || !dateTo) {
            setEntries([]);
            setOpeningBalanceDate(null);
            setOpeningBalanceAmount(0);
            setPrevRowsSinceCutoff([]);
            setLoadError(null);
            setLoading(false);
            return;
        }

        setLoading(true);
        setLoadError(null);

        const startIso = `${dateFrom}T00:00:00.000-03:00`;
        const endIso = `${dateTo}T23:59:59.999-03:00`;

        try {
            const [rules, periodTransactions] = await Promise.all([
                getTenantBusinessRules({ tenantId, supabase: getSharedClient() }).catch((rulesErr) => {
                    console.warn('Não foi possível carregar ponto de corte do Fluxo de Caixa:', rulesErr);
                    return { ...DEFAULT_TENANT_BUSINESS_RULES };
                }),
                transactionRepository.list(tenantId, {
                    dateFrom: startIso,
                    dateTo: endIso,
                    status: 'paid',
                    orderAscending: true,
                }),
            ]);

            const cutoffDate = rules.cashflow_opening_balance_date;
            const cutoffAmount = rules.cashflow_opening_balance_amount;
            setOpeningBalanceDate(cutoffDate);
            setOpeningBalanceAmount(cutoffAmount);

            let rowsSinceCutoff: CashflowBalanceAmountRow[] = [];
            if (cutoffDate && dateFrom > cutoffDate) {
                const cutoffIso = `${cutoffDate}T00:00:00.000-03:00`;
                rowsSinceCutoff = await transactionRepository.listTypeAmountsBefore(
                    tenantId,
                    startIso,
                    'paid',
                    cutoffIso,
                );
            }
            setPrevRowsSinceCutoff(rowsSinceCutoff);

            const transactions = periodTransactions as TransactionRecord[];
            const transactionIds = transactions.map((transaction) => transaction.id).filter(Boolean);
            const reversedByTransactionId = new Map<string, number>();
            const reversalsByTransactionId = new Map<string, CashflowReversalSummary[]>();
            const reversalSourceByTransactionId = new Map<string, CashflowReversalSource>();

            if (transactionIds.length > 0) {
                const transactionIdSet = new Set(transactionIds);
                try {
                    const allReversals = await financialReversalRepository.listByOriginalOrReversalIds(
                        transactionIds,
                        tenantId,
                    );
                    allReversals.forEach((reversal) => {
                        if (reversal.original_transaction_id && transactionIdSet.has(reversal.original_transaction_id)) {
                            const amount = Math.abs(Number(reversal.amount || 0));
                            reversedByTransactionId.set(
                                reversal.original_transaction_id,
                                (reversedByTransactionId.get(reversal.original_transaction_id) || 0) + amount,
                            );
                            const currentReversals = reversalsByTransactionId.get(reversal.original_transaction_id) || [];
                            currentReversals.push({
                                reversalTransactionId: reversal.reversal_transaction_id || null,
                                reversalType: reversal.reversal_type || 'reversal',
                                amount,
                                reasonType: reversal.reason_type || 'Sem motivo informado',
                                createdAt: reversal.created_at || null,
                            });
                            reversalsByTransactionId.set(reversal.original_transaction_id, currentReversals);
                        }
                        if (reversal.reversal_transaction_id && transactionIdSet.has(reversal.reversal_transaction_id)) {
                            reversalSourceByTransactionId.set(reversal.reversal_transaction_id, {
                                originalTransactionId: reversal.original_transaction_id || null,
                                reversalTransactionId: reversal.reversal_transaction_id,
                                reversalType: reversal.reversal_type || 'reversal',
                                amount: Math.abs(Number(reversal.amount || 0)),
                                reasonType: reversal.reason_type || 'Sem motivo informado',
                                createdAt: reversal.created_at || null,
                            });
                        }
                    });
                } catch (reversalsError) {
                    console.warn('Não foi possível carregar reversões financeiras:', reversalsError);
                }
            }

            let runningBalance = 0;
            const mappedEntries: CashflowEntry[] = transactions.map((transaction) => {
                const type = transaction.type === 'income' ? 'entrada' : 'saida';
                const value = Number(transaction.amount || 0);
                const reversals = reversalsByTransactionId.get(transaction.id) || [];
                const reversalSource = reversalSourceByTransactionId.get(transaction.id) || null;
                const reversedAmount = Math.min(value, reversedByTransactionId.get(transaction.id) || 0);
                const reversibleAmount = Math.max(value - reversedAmount, 0);
                const reversalStatus = reversedAmount <= 0
                    ? 'none'
                    : reversibleAmount <= 0
                        ? 'full'
                        : 'partial';
                runningBalance += type === 'entrada' ? value : -value;

                return {
                    id: transaction.id,
                    date: transaction.date || transaction.created_at || new Date().toISOString(),
                    description: transaction.description || transaction.category || 'Lançamento sem descrição',
                    category: transaction.category || 'Sem categoria',
                    accountId: transaction.payment_method || 'nao-informado',
                    accountName: transaction.payment_method || 'Não informado',
                    costCenter: transaction.category || 'Sem centro',
                    type,
                    paymentMethod: transaction.payment_method || 'Não informado',
                    status: 'realizado',
                    value,
                    runningBalance,
                    transactionType: transaction.type,
                    transactionStatus: transaction.status || null,
                    sourceType: transaction.source_type || null,
                    sourceId: transaction.source_id || null,
                    tenantId: transaction.tenant_id || tenantId,
                    reversedAmount,
                    reversibleAmount,
                    reversalStatus,
                    reversals,
                    isReversalTransaction: Boolean(reversalSource),
                    reversalSource,
                };
            });

            setEntries(mappedEntries);
        } catch (error: any) {
            console.error('Erro ao carregar fluxo de caixa:', error);
            const message = 'Não foi possível carregar o fluxo de caixa. Nenhuma movimentação foi alterada.';
            setLoadError(message);
            setToast({ message, type: 'error' });
            setEntries([]);
        } finally {
            setLoading(false);
        }
    }, [dateFrom, dateTo, tenantId]);

    useEffect(() => {
        const view = searchParams.get('view');
        const type = searchParams.get('type');
        if (view === 'ledger') {
            setActiveTab('ledger');
        } else if (type === 'income' || type === 'expense') {
            setActiveTab(type);
        }
    }, [searchParams]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const isReversalEligible = useCallback((entry: CashflowEntry) => (
        canRequestFinancialReversal
        && entry.transactionType === 'income'
        && (entry.transactionStatus === 'paid' || entry.transactionStatus === 'Pago' || !entry.transactionStatus)
        && entry.sourceType === 'comanda'
        && Boolean(entry.tenantId)
        && Boolean(entry.id)
        && entry.reversibleAmount > 0
    ), [canRequestFinancialReversal]);

    const openReversalModal = useCallback((entry: CashflowEntry, presetWrongSettlement = false) => {
        setReversalEntry(entry);
        setReversalType(presetWrongSettlement ? 'wrong_settlement' : 'full_refund');
        setReversalAmount(entry.reversibleAmount.toFixed(2));
        setRefundMethod(normalizeRefundMethod(entry.paymentMethod));
        setReversalDate(toDateTimeInputValue(new Date()));
        setReasonType(presetWrongSettlement ? 'baixa_indevida' : 'devolucao_ao_cliente');
        setReasonNote('');
        setReversalAuditPin('');
        setReversalConfirmed(false);
        setReversalIdempotencyKey(createReversalKey(entry.id));
    }, []);

    useEffect(() => {
        if (!txParam || !tenantId || loading) return;
        const targetKey = `${txParam}:${actionParam || 'default'}`;
        if (handledTxParamRef.current === targetKey) return;

        const found = entries.find((entry) => entry.id === txParam);
        if (found) {
            handledTxParamRef.current = targetKey;
            setHighlightedTxId(found.id);
            if (isReversalEligible(found) && (actionParam === 'reverse' || actionParam === 'wrong_settlement')) {
                openReversalModal(found, actionParam === 'wrong_settlement');
            } else {
                setSelectedEntry(found);
            }
            return;
        }

        // Busca mês da transação caso pertença a outro período
        let cancelled = false;
        (async () => {
            try {
                const data = await transactionRepository.get(txParam, tenantId);

                if (cancelled || !data) return;
                const rawDate = data.date || data.created_at;
                if (!rawDate) return;
                const d = new Date(rawDate);
                if (Number.isNaN(d.getTime())) return;
                const targetMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                if (targetMonth !== filterMonth) {
                    const startYmd = `${targetMonth}-01`;
                    const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
                    const endYmd = `${targetMonth}-${String(lastDay.getDate()).padStart(2, '0')}`;
                    setDateFrom(startYmd);
                    setDateTo(endYmd);
                }
            } catch {
                // ignore lookup errors when resolving transaction period
            }
        })();

        return () => {
            cancelled = true;
        };
    }, [txParam, actionParam, tenantId, loading, entries, filterMonth, isReversalEligible, openReversalModal]);

    const handleOpenManualModal = (type: 'income' | 'expense') => {
        setManualModalType(type);
        setManualAmount('');
        setManualDescription('');
        setManualMethod('cash');
        setManualCategory(type === 'income' ? 'Suprimento de Caixa' : 'Sangria / Retirada');
    };

    const handleConfirmManualEntry = async (e: React.FormEvent) => {
        e.preventDefault();
        if (manualSubmitting || !tenantId || !manualModalType) return;
        const parsedAmount = Number(String(manualAmount).replace(',', '.'));
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
            setToast({ message: 'Informe um valor válido maior que zero.', type: 'error' });
            return;
        }
        if (!manualDescription.trim()) {
            setToast({ message: 'Informe uma descrição para a movimentação.', type: 'error' });
            return;
        }

        setManualSubmitting(true);
        try {
            await transactionRepository.create(
                {
                    type: manualModalType,
                    amount: parsedAmount,
                    description: manualDescription.trim(),
                    category: manualCategory.trim() || (manualModalType === 'income' ? 'Suprimento' : 'Sangria'),
                    payment_method: manualMethod,
                    date: new Date().toISOString(),
                    status: 'paid',
                    source_type: 'manual_cashflow',
                },
                tenantId,
            );

            setToast({
                message:
                    manualModalType === 'income'
                        ? 'Suprimento / Entrada registrado com sucesso!'
                        : 'Sangria / Saída registrada com sucesso!',
                type: 'success',
            });
            setManualModalType(null);
            await fetchData();
        } catch (err: any) {
            console.error('Erro ao lançar movimentação manual:', err);
            setToast({
                message: err?.message || 'Não foi possível registrar a movimentação.',
                type: 'error',
            });
        } finally {
            setManualSubmitting(false);
        }
    };

    const previousBalance = useMemo(
        () =>
            computePreviousCashflowBalance({
                openingBalanceDate,
                openingBalanceAmount,
                filterStartDate: dateFrom,
                paymentOriginFilter,
                rowsBetweenCutoffAndPeriod: prevRowsSinceCutoff,
            }),
        [openingBalanceDate, openingBalanceAmount, dateFrom, paymentOriginFilter, prevRowsSinceCutoff],
    );

    const originScopedEntries = useMemo(() => {
        let runningBalance = previousBalance;
        return entries
            .filter((entry) => matchesPaymentOriginFilter(entry.paymentMethod, paymentOriginFilter))
            .map((entry) => {
                runningBalance = roundCashflowCurrency(
                    runningBalance + (entry.type === 'entrada' ? entry.value : -entry.value),
                );
                return {
                    ...entry,
                    runningBalance,
                };
            });
    }, [entries, paymentOriginFilter, previousBalance]);

    const entradasScoped = originScopedEntries.filter((entry) => entry.type === 'entrada');
    const saidasScoped = originScopedEntries.filter((entry) => entry.type === 'saida');

    const totalEntradas = roundCashflowCurrency(
        entradasScoped.reduce((sum, entry) => sum + entry.value, 0),
    );
    const totalSaidas = roundCashflowCurrency(
        saidasScoped.reduce((sum, entry) => sum + entry.value, 0),
    );
    const saldoAtual = roundCashflowCurrency(totalEntradas - totalSaidas);
    const saldoFinal = roundCashflowCurrency(previousBalance + totalEntradas - totalSaidas);

    const filteredEntries = originScopedEntries.filter((entry) => {
        if (activeTab === 'income' && entry.type !== 'entrada') return false;
        if (activeTab === 'expense' && entry.type !== 'saida') return false;
        return true;
    });

    const handleOpenCutoffModal = () => {
        setCutoffDateInput(openingBalanceDate || dateFrom);
        setCutoffAmountInput(String(openingBalanceAmount ?? 0));
        setCutoffModalOpen(true);
    };

    const handleSaveCutoff = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tenantId || !cutoffDateInput) return;
        const parsedAmount = Number(String(cutoffAmountInput).replace(',', '.'));
        if (!Number.isFinite(parsedAmount)) {
            setToast({ message: 'Informe um saldo inicial válido.', type: 'error' });
            return;
        }
        setCutoffSaving(true);
        try {
            await upsertTenantBusinessRules({
                tenantId,
                rules: {
                    cashflow_opening_balance_date: cutoffDateInput,
                    cashflow_opening_balance_amount: roundCashflowCurrency(parsedAmount),
                },
                supabase: getSharedClient(),
            });
            setCutoffModalOpen(false);
            setToast({ message: 'Ponto de corte do Fluxo de Caixa atualizado.', type: 'success' });
            await fetchData();
        } catch (err: any) {
            setToast({
                message: err?.message || 'Não foi possível salvar o ponto de corte.',
                type: 'error',
            });
        } finally {
            setCutoffSaving(false);
        }
    };

    const handleClearCutoff = async () => {
        if (!tenantId) return;
        setCutoffSaving(true);
        try {
            await upsertTenantBusinessRules({
                tenantId,
                rules: {
                    cashflow_opening_balance_date: null,
                    cashflow_opening_balance_amount: 0,
                },
                supabase: getSharedClient(),
            });
            setCutoffModalOpen(false);
            setToast({ message: 'Ponto de corte removido. Exibindo saldo apenas do período.', type: 'success' });
            await fetchData();
        } catch (err: any) {
            setToast({
                message: err?.message || 'Não foi possível limpar o ponto de corte.',
                type: 'error',
            });
        } finally {
            setCutoffSaving(false);
        }
    };

    const getCashflowExportPayload = (): ExportPayload<CashflowEntry> => ({
        metadata: {
            title: 'Extrato de Fluxo de Caixa',
            tenantName,
            periodLabel: `${dateFrom.split('-').reverse().join('/')} a ${dateTo.split('-').reverse().join('/')}`,
            generatedAt: new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
            summaryCards: [
                { label: 'Saldo Anterior', value: formatCurrency(previousBalance) },
                { label: 'Entradas (+)', value: formatCurrency(totalEntradas) },
                { label: 'Saídas (-)', value: formatCurrency(totalSaidas) },
                { label: 'Saldo Final (=)', value: formatCurrency(saldoFinal) },
            ],
        },
        orientation: 'landscape',
        columns: [
            { header: 'Data', key: 'date', format: (v) => formatCashflowDate(v) },
            { header: 'Tipo', key: 'type', format: (v) => (v === 'entrada' ? 'Entrada' : 'Saída') },
            { header: 'Meio Pgto', key: 'paymentMethod' },
            { header: 'Descrição / Origem', key: 'description' },
            { header: 'Categoria', key: 'category' },
            {
                header: 'Valor',
                key: 'value',
                format: (v, row) => `${row.type === 'entrada' ? '+' : '-'} ${formatCurrency(v)}`,
            },
            { header: 'Saldo Acumulado', key: 'runningBalance', format: (v) => formatCurrency(v) },
        ],
        data: filteredEntries,
    });

    const closeReversalModal = () => {
        if (reversingId) return;
        setReversalEntry(null);
        setReasonNote('');
        setReversalAuditPin('');
        setReversalConfirmed(false);
        setReversalIdempotencyKey(null);
    };

    const handleConfirmReversal = async () => {
        if (!tenantId || !reversalEntry) {
            setToast({ message: 'Contexto inválido para reversão financeira.', type: 'error' });
            return;
        }

        const amount = Number(String(reversalAmount).replace(',', '.'));
        const requiresRefundMethod = reversalType === 'full_refund' || reversalType === 'partial_refund';
        const parsedReversalDate = new Date(reversalDate);

        if (!Number.isFinite(amount) || amount <= 0 || amount > reversalEntry.reversibleAmount) {
            setToast({ message: 'Informe um valor de reversão válido.', type: 'error' });
            return;
        }
        if (!reversalDate || Number.isNaN(parsedReversalDate.getTime())) {
            setToast({ message: 'Informe uma data real de reversão válida.', type: 'error' });
            return;
        }
        if (requiresRefundMethod && !refundMethod) {
            setToast({ message: 'Informe a forma de devolução.', type: 'error' });
            return;
        }
        if (!reasonType || !reasonNote.trim()) {
            setToast({ message: 'Informe motivo e observação para continuar.', type: 'error' });
            return;
        }
        if (!reversalConfirmed) {
            setToast({ message: 'Confirme que a transaction original sera preservada.', type: 'error' });
            return;
        }
        if (reversalAuditPin.trim() && !isAuditPinFormatValid(reversalAuditPin)) {
            setToast({ message: 'O PIN gerencial deve conter de 6 a 8 dígitos.', type: 'error' });
            return;
        }

        setReversingId(reversalEntry.id);
        setToast({ message: 'Registrando reversão financeira...', type: 'info' });
        try {
            await reverseFinancialTransaction({
                tenantId,
                originalTransactionId: reversalEntry.id,
                supabase,
                reversalType,
                amount,
                reasonType,
                reasonNote,
                refundMethod: requiresRefundMethod ? refundMethod : null,
                reversalDate: parsedReversalDate.toISOString(),
                idempotencyKey: reversalIdempotencyKey || createReversalKey(reversalEntry.id),
                auditPin: reversalAuditPin.trim() || null,
            });
            setToast({ message: 'Reversão financeira registrada com sucesso.', type: 'success' });
            setReversalEntry(null);
            setReasonNote('');
            setReversalAuditPin('');
            setReversalConfirmed(false);
            setReversalIdempotencyKey(null);
            await fetchData();
        } catch (error: any) {
            console.error('Erro ao registrar reversão financeira:', error);
            const message = error?.message?.includes('Nenhuma alteração foi aplicada')
                ? error.message
                : 'Não foi possível registrar a reversão financeira. Nenhuma alteração foi aplicada.';
            setToast({ message, type: 'error' });
        } finally {
            setReversingId(null);
        }
    };

    const tabTitles: Record<ActiveTab, string> = {
        all: 'Fluxo de Caixa',
        income: 'Entradas',
        expense: 'Saídas',
        ledger: 'Livro Operacional & Vales',
    };

    const emptyStateCopy = hasTenantContext
        ? CASHFLOW_EMPTY_COPY[activeTab]
        : {
            title: 'Sem contexto de barbearia',
            description: 'Selecione uma barbearia/tenant valido para consultar o fluxo de caixa.',
        };

    const chartData = useMemo(() => {
        const formatShortDayLabel = (rawDate: string): string => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                const [, m, d] = rawDate.split('-');
                return `${d}/${m}`;
            }
            const parsed = new Date(rawDate);
            if (Number.isNaN(parsed.getTime())) return rawDate;
            return parsed.toLocaleDateString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                timeZone: 'America/Sao_Paulo',
            });
        };

        const grouped = filteredEntries.reduce<Record<string, { entradas: number; saidas: number; saldo: number }>>((acc, entry) => {
            const label = formatShortDayLabel(entry.date);

            if (!acc[label]) {
                acc[label] = { entradas: 0, saidas: 0, saldo: 0 };
            }

            if (entry.type === 'entrada') {
                acc[label].entradas += entry.value;
                acc[label].saldo += entry.value;
            } else {
                acc[label].saidas += entry.value;
                acc[label].saldo -= entry.value;
            }

            return acc;
        }, {});

        const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
        let runningBalance = previousBalance;
        const entriesData = Object.entries(grouped) as [string, { entradas: number; saidas: number; saldo: number }][];
        return entriesData.map(([label, value]) => {
            runningBalance = round2(runningBalance + value.saldo);
            return {
                label,
                entradas: round2(value.entradas),
                saidas: round2(value.saidas),
                saldo: runningBalance,
            };
        });
    }, [filteredEntries, previousBalance]);

    const handleExport = () => {
        if (filteredEntries.length === 0) {
            setToast({ message: 'Não há dados para exportar neste período.', type: 'info' });
            return;
        }

        const headers = [
            'Data',
            'Descrição',
            'Categoria',
            'Forma de pagamento',
            'Tipo',
            'Valor',
            'Saldo acumulado',
            'Status de reversão',
            'Valor revertido',
            'Saldo reversível',
            'Origem',
            'Histórico de reversões',
            'Movimentação reversa',
            'Transaction original',
        ];
        const rows = filteredEntries.map((entry) => [
            formatCashflowDate(entry.date),
            entry.description,
            entry.category,
            entry.paymentMethod,
            entry.type,
            entry.value.toFixed(2).replace('.', ','),
            entry.runningBalance.toFixed(2).replace('.', ','),
            entry.reversalStatus === 'full'
                ? 'Estornado total'
                : entry.reversalStatus === 'partial'
                    ? 'Estornado parcial'
                    : 'Sem reversão',
            entry.reversedAmount.toFixed(2).replace('.', ','),
            entry.reversibleAmount.toFixed(2).replace('.', ','),
            entry.sourceType || 'Não informado',
            entry.reversals.length > 0
                ? entry.reversals
                    .map((reversal) => {
                        const date = reversal.createdAt
                            ? new Date(reversal.createdAt).toLocaleDateString('pt-BR')
                            : 'data não informada';
                        return `${reversal.amount.toFixed(2).replace('.', ',')} em ${date} (${reversal.reversalType} / ${reversal.reasonType})`;
                    })
                    .join(' | ')
                : 'Sem reversões',
            entry.isReversalTransaction ? 'Sim' : 'Não',
            entry.reversalSource?.originalTransactionId || '',
        ]);

        const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(';'), ...rows.map((row) => row.join(';'))].join('\n');
        const link = document.createElement('a');
        link.setAttribute('href', encodeURI(csvContent));
        link.setAttribute('download', `fluxo-caixa-${filterMonth}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setToast({ message: 'Fluxo exportado com sucesso.', type: 'success' });
    };

    const periodNetBalance = roundCashflowCurrency(totalEntradas - totalSaidas);

    return (
        <div className="space-y-6 animate-fade-in pb-16">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* Cabeçalho: Título + 1 Ação Primária + Secundárias discretas */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                        {tabTitles[activeTab]}
                    </h2>
                    <p className="text-sm text-ink-soft mt-1">
                        Movimentações liquidadas (pagas). Títulos pendentes ficam em Receber e Pagar até a baixa.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    <button
                        type="button"
                        onClick={() => handleOpenManualModal(activeTab === 'expense' ? 'expense' : 'income')}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-primary hover:bg-primary-dark text-night shadow-xs transition-colors"
                    >
                        <PlusCircle className="w-4 h-4" />
                        Novo Lançamento
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/categories')}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-card border border-line dark:border-border-dark text-ink-soft hover:text-ink dark:hover:text-white hover:border-primary/40 transition-colors"
                    >
                        <Tag className="w-3.5 h-3.5" />
                        Categorias
                    </button>
                    <ExportActionsDropdown
                        getPayload={getCashflowExportPayload}
                        baseFilename={`fluxo-caixa-${dateFrom}-a-${dateTo}`}
                        disabled={loading}
                        variant="secondary"
                    />
                    <AuditAdjustmentButton
                        context={{
                            sourceType: 'cashflow',
                            sourceLabel: 'Fluxo de Caixa',
                            beforeSnapshot: {
                                entradas: totalEntradas,
                                saidas: totalSaidas,
                                saldo: saldoFinal,
                                registros: filteredEntries.length,
                                mes: filterMonth,
                                aba: activeTab,
                            },
                            financialImpactLabel: 'Impacto potencial em classificação, caixa e relatórios',
                            allowedAdjustmentTypes: [
                                'transaction_reclassification',
                                'payment_date_correction',
                                'payment_method_correction',
                                'hide_from_financial_with_reason',
                                'mark_for_review',
                            ],
                        }}
                        defaultAdjustmentType="transaction_reclassification"
                    />
                    <button
                        type="button"
                        onClick={fetchData}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold bg-card border border-line dark:border-border-dark text-ink-soft hover:text-ink dark:hover:text-white hover:border-primary/40 transition-colors disabled:opacity-50"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                        Atualizar
                    </button>
                </div>
            </div>

            {activeTab !== 'ledger' && (
                /* Bloco Dominante: Saldo em Conta (Real) + Receitas, Despesas e Saldo do Período subordinados */
                <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
                        <div>
                            <span className="text-xs font-semibold text-ink-soft block">
                                Saldo em Conta (Real)
                            </span>
                            <div
                                className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                                    saldoFinal >= 0 ? 'text-ink dark:text-white' : 'text-danger'
                                }`}
                            >
                                {formatCurrency(saldoFinal)}
                            </div>
                            <p className="mt-2 text-xs text-ink-soft">
                                {openingBalanceDate
                                    ? `Acumulado a partir do corte em ${formatCashflowDate(openingBalanceDate)} (Saldo Anterior + Receitas − Despesas)`
                                    : 'Sem ponto de corte definido — equivale ao resultado líquido do período selecionado.'}
                            </p>
                        </div>

                        {canRequestFinancialReversal && (
                            <button
                                type="button"
                                onClick={handleOpenCutoffModal}
                                className="inline-flex items-center gap-1.5 self-start lg:self-end px-3 py-2 rounded-xl text-xs font-semibold border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-primary-dark dark:text-primary hover:border-primary/40 transition-colors"
                            >
                                {openingBalanceDate ? 'Ajustar corte inicial' : 'Definir saldo de corte'}
                            </button>
                        )}
                    </div>

                    <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
                        <div>
                            <span className="text-xs text-ink-soft block">Receitas do período (+)</span>
                            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                                + {formatCurrency(totalEntradas)}
                            </span>
                            <span className="text-xs text-ink-soft">{entradasScoped.length} lançamento(s)</span>
                        </div>

                        <div>
                            <span className="text-xs text-ink-soft block">Despesas do período (-)</span>
                            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-danger">
                                - {formatCurrency(totalSaidas)}
                            </span>
                            <span className="text-xs text-ink-soft">{saidasScoped.length} lançamento(s)</span>
                        </div>

                        <div>
                            <span className="text-xs text-ink-soft block">Resultado líquido do período</span>
                            <span
                                className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                                    periodNetBalance >= 0 ? 'text-ink dark:text-white' : 'text-danger'
                                }`}
                            >
                                {periodNetBalance >= 0 ? '+' : ''} {formatCurrency(periodNetBalance)}
                            </span>
                            <span className="text-xs text-ink-soft">Receitas − Despesas só deste recorte</span>
                        </div>

                        <div>
                            <span className="text-xs text-ink-soft block">Saldo anterior ao período</span>
                            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                                {formatCurrency(previousBalance)}
                            </span>
                            <span className="text-xs text-ink-soft">
                                {!openingBalanceDate
                                    ? 'Sem corte definido'
                                    : dateFrom < openingBalanceDate
                                        ? `Antes do corte (${formatCashflowDate(openingBalanceDate)})`
                                        : paymentOriginFilter !== 'all'
                                            ? `Meio após ${formatCashflowDate(openingBalanceDate)}`
                                            : `Corte ${formatCashflowDate(openingBalanceDate)}`}
                            </span>
                        </div>
                    </div>
                </section>
            )}

            {/* Barra de Controles: Período, Meio/Origem e Abas */}
            <div className="space-y-4">
                <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <DateRangeFilter
                        startDate={dateFrom}
                        endDate={dateTo}
                        onStartDateChange={setDateFrom}
                        onEndDateChange={setDateTo}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-ink-soft mr-1">
                            Meio:
                        </span>
                        {[
                            { key: 'all', label: 'Todos' },
                            { key: 'cash', label: 'Dinheiro' },
                            { key: 'pix', label: 'PIX / Banco' },
                            { key: 'cards', label: 'Cartões' },
                        ].map((opt) => (
                            <button
                                key={opt.key}
                                type="button"
                                onClick={() => setPaymentOriginFilter(opt.key as any)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${
                                    paymentOriginFilter === opt.key
                                        ? 'bg-primary/15 text-primary-dark dark:text-primary border-primary/40'
                                        : 'bg-cream/60 dark:bg-surface-dark text-ink-soft border-line dark:border-border-dark hover:text-ink'
                                }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                </div>

                <div className="flex flex-wrap gap-1 p-1 bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl w-fit">
                    <button
                        type="button"
                        onClick={() => handleTabChange('all')}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                            activeTab === 'all'
                                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        Todos
                    </button>
                    <button
                        type="button"
                        onClick={() => handleTabChange('income')}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                            activeTab === 'income'
                                ? 'bg-success/15 text-success border border-success/30'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        Receitas
                    </button>
                    <button
                        type="button"
                        onClick={() => handleTabChange('expense')}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                            activeTab === 'expense'
                                ? 'bg-danger/15 text-danger border border-danger/30'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        Despesas
                    </button>
                    <button
                        type="button"
                        onClick={() => handleTabChange('ledger')}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                            activeTab === 'ledger'
                                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        Livro Operacional &amp; Vales
                    </button>
                </div>
            </div>

            {activeTab === 'ledger' ? (
                <CashLedger />
            ) : (
                <>

            {loadError && (
                <section className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <p className="font-bold">Falha ao carregar fluxo de caixa</p>
                            <p className="mt-1 text-xs">{loadError}</p>
                        </div>
                        <Button type="button" variant="secondary" onClick={fetchData}>
                            Tentar novamente
                        </Button>
                    </div>
                </section>
            )}

            {loading ? (
                <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-6 text-center">
                    <div className="mx-auto size-6 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
                    <p className="mt-3 text-sm font-semibold text-ink dark:text-white">Carregando fluxo de caixa...</p>
                </section>
            ) : filteredEntries.length === 0 ? (
                <EmptyStateFinance
                    title={emptyStateCopy.title}
                    description={emptyStateCopy.description}
                    actionLabel="Novo Lançamento"
                    onAction={() => handleOpenManualModal(activeTab === 'expense' ? 'expense' : 'income')}
                />
            ) : (
                <>
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                        <CashFlowChart
                            title="Entradas x saídas"
                            subtitle="Comparativo diário das transações registradas"
                            variant="bar"
                            data={chartData}
                        />
                        <CashFlowChart
                            title="Saldo acumulado"
                            subtitle="Evolução real do saldo ao longo do período"
                            variant="area"
                            data={chartData}
                        />
                    </div>

                    <section className="rounded-2xl border border-slate-200/80 dark:border-border-dark bg-white dark:bg-card-dark overflow-hidden">
                        <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-border-dark px-5 py-4">
                            <div>
                                <h3 className="text-base font-bold text-slate-950 dark:text-white">Lançamentos do período</h3>
                                <p className="text-xs text-slate-500 dark:text-slate-400">Tabela somente leitura com dados reais do financeiro.</p>
                            </div>
                            <div className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600 dark:bg-white/5 dark:text-slate-300">
                                {filteredEntries.length} registros
                            </div>
                        </div>

                        <div className="overflow-x-auto">
                            <table className="min-w-full text-left">
                                <thead className="bg-slate-50/90 dark:bg-white/5">
                                    <tr>
                                        {['Data', 'Descrição', 'Categoria', 'Forma de pagamento', 'Tipo', 'Valor', 'Saldo', 'Ação'].map((column) => (
                                            <th key={column} className="px-5 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                                                {column}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                    {filteredEntries.map((entry) => (
                                        <tr
                                            key={entry.id}
                                            className={entry.id === highlightedTxId
                                                ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-400/50 dark:bg-amber-500/10'
                                                : 'hover:bg-slate-50/80 dark:hover:bg-white/5'}
                                        >
                                            <td className="px-5 py-4 text-sm text-slate-700 dark:text-slate-200">{formatCashflowDate(entry.date)}</td>
                                            <td className="px-5 py-4 text-sm font-semibold text-slate-900 dark:text-white">{entry.description}</td>
                                            <td className="px-5 py-4 text-sm text-slate-700 dark:text-slate-200">{entry.category}</td>
                                            <td className="px-5 py-4 text-sm text-slate-700 dark:text-slate-200">{entry.paymentMethod}</td>
                                            <td className="px-5 py-4">
                                                <div className="flex flex-wrap gap-1.5">
                                                    <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold uppercase ${entry.type === 'entrada' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600'}`}>
                                                        {entry.type}
                                                    </span>
                                                    {entry.isReversalTransaction && (
                                                        <span className="inline-flex rounded-full bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold uppercase text-rose-600 dark:text-rose-300">
                                                            {getReversalTypeLabel(entry.reversalSource?.reversalType)}
                                                        </span>
                                                    )}
                                                    {entry.reversalStatus !== 'none' && (
                                                        <span className="inline-flex rounded-full bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold uppercase text-amber-700 dark:text-amber-300">
                                                            Original {entry.reversalStatus === 'full' ? 'revertida' : 'parcial'}
                                                        </span>
                                                    )}
                                                </div>
                                            </td>
                                            <td className={`px-5 py-4 text-sm font-bold ${entry.type === 'entrada' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                                {entry.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                {entry.reversalStatus !== 'none' && (
                                                    <span className="mt-1 block text-[11px] font-bold text-amber-600 dark:text-amber-300">
                                                        {entry.reversalStatus === 'full' ? 'Estornado total' : 'Estornado parcial'}
                                                    </span>
                                                )}
                                                {entry.isReversalTransaction && (
                                                    <span className="mt-1 block text-[11px] font-bold text-rose-600 dark:text-rose-300">
                                                        Movimentação reversa auditada
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-5 py-4 text-sm font-semibold text-slate-900 dark:text-white">
                                                {entry.runningBalance.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                            </td>
                                            <td className="px-5 py-4">
                                                <div className="flex flex-wrap gap-2">
                                                    {isReversalEligible(entry) && (
                                                        <Button
                                                            variant="secondary"
                                                            size="sm"
                                                            className="rounded-xl text-amber-700 dark:text-amber-300"
                                                            onClick={() => openReversalModal(entry)}
                                                            disabled={Boolean(reversingId)}
                                                            title="A reversão será registrada pela RPC financeira; a transaction original será preservada."
                                                        >
                                                            Estornar
                                                        </Button>
                                                    )}
                                                    <Button variant="secondary" size="sm" className="rounded-xl" onClick={() => setSelectedEntry(entry)}>
                                                        Ver detalhes
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                </>
            )}
                </>
            )}

            <Modal
                isOpen={!!reversalEntry}
                onClose={closeReversalModal}
                title="Estorno / devolução auditada"
                maxWidth="lg"
            >
                {reversalEntry && (
                    <div className="space-y-5">
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                            <p className="font-bold">A transaction original não será apagada. O sistema criará uma movimentação reversa auditada.</p>
                            <p className="mt-2">Use estorno apenas quando houver erro de baixa, devolução ao cliente ou correção financeira autorizada.</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Transaction original</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{reversalEntry.description}</p>
                                <p className="mt-1 text-xs text-slate-500">{reversalEntry.id}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Valor original</p>
                                <p className="mt-2 text-lg font-black text-emerald-600 dark:text-emerald-400">
                                    {reversalEntry.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </p>
                                {reversalEntry.reversedAmount > 0 && (
                                    <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-300">
                                        Já revertido: {reversalEntry.reversedAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                    </p>
                                )}
                                <p className="mt-1 text-xs font-semibold text-slate-500">
                                    Saldo reversível: {reversalEntry.reversibleAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </p>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <label className="space-y-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Tipo de reversão</span>
                                <select
                                    value={reversalType}
                                    onChange={(event) => setReversalType(event.target.value as FinancialReversalType)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                >
                                    <option value="wrong_settlement">Baixa indevida</option>
                                    <option value="full_refund">Devolução total</option>
                                    <option value="partial_refund">Devolução parcial</option>
                                </select>
                            </label>

                            <label className="space-y-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Valor a reverter</span>
                                <input
                                    type="number"
                                    min="0.01"
                                    max={reversalEntry.reversibleAmount}
                                    step="0.01"
                                    value={reversalAmount}
                                    onChange={(event) => setReversalAmount(event.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                />
                            </label>

                            <label className="space-y-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Forma de devolução</span>
                                <select
                                    value={refundMethod}
                                    onChange={(event) => setRefundMethod(event.target.value as RefundMethod)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                >
                                    <option value="pix">Pix</option>
                                    <option value="cash">Dinheiro</option>
                                    <option value="credit">Cartão de crédito</option>
                                    <option value="debit">Cartão de débito</option>
                                    <option value="other">Outro</option>
                                </select>
                            </label>

                            <label className="space-y-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Data real da reversão</span>
                                <input
                                    type="datetime-local"
                                    value={reversalDate}
                                    onChange={(event) => setReversalDate(event.target.value)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
                                />
                            </label>

                            <label className="space-y-2 md:col-span-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Motivo</span>
                                <select
                                    value={reasonType}
                                    onChange={(event) => setReasonType(event.target.value as ReversalReason)}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                >
                                    <option value="baixa_indevida">Baixa indevida</option>
                                    <option value="cobranca_duplicada">Cobrança duplicada</option>
                                    <option value="devolucao_ao_cliente">Devolução ao cliente</option>
                                    <option value="erro_forma_pagamento">Erro de forma de pagamento</option>
                                    <option value="erro_operacional">Erro operacional</option>
                                    <option value="cancelamento_administrativo">Cancelamento administrativo</option>
                                    <option value="cliente_duplicado">Cliente duplicado</option>
                                    <option value="outro">Outro</option>
                                </select>
                            </label>

                            <label className="space-y-2 md:col-span-2">
                                <span className="text-xs font-bold uppercase text-slate-500">Observação obrigatória</span>
                                <textarea
                                    value={reasonNote}
                                    onChange={(event) => setReasonNote(event.target.value)}
                                    rows={3}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                    placeholder="Descreva o contexto do estorno/devolução para auditoria."
                                />
                            </label>

                            <label className="space-y-2 md:col-span-2">
                                <span className="text-xs font-bold uppercase text-slate-500">
                                    PIN gerencial (obrigatório quando a data estiver em caixa fechado)
                                </span>
                                <input
                                    type="password"
                                    inputMode="numeric"
                                    maxLength={8}
                                    value={reversalAuditPin}
                                    onChange={(event) => setReversalAuditPin(normalizeAuditPin(event.target.value))}
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none focus:border-primary dark:border-border-dark dark:bg-card-dark dark:text-white"
                                    placeholder="Digite seu PIN de 6 a 8 dígitos (se aplicável)"
                                />
                            </label>
                        </div>

                        <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-sm text-slate-600 dark:border-border-dark dark:text-slate-300">
                            <input
                                type="checkbox"
                                checked={reversalConfirmed}
                                onChange={(event) => setReversalConfirmed(event.target.checked)}
                                className="mt-1 size-4 rounded border-slate-300 text-primary focus:ring-primary"
                            />
                            <span>
                                Confirmo que esta ação criará uma movimentação reversa auditada e preservará a transaction original.
                            </span>
                        </label>

                        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 border-t border-slate-200 pt-4 dark:border-border-dark">
                            <Button variant="secondary" onClick={closeReversalModal} disabled={Boolean(reversingId)}>
                                Cancelar
                            </Button>
                            <Button onClick={handleConfirmReversal} disabled={reversingId === reversalEntry.id}>
                                {reversingId === reversalEntry.id ? 'Registrando...' : 'Confirmar estorno auditado'}
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>

            <Modal
                isOpen={!!selectedEntry}
                onClose={() => setSelectedEntry(null)}
                title={selectedEntry ? `Lançamento ${selectedEntry.type}` : 'Detalhes do lançamento'}
                maxWidth="lg"
            >
                {selectedEntry && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Descrição</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{selectedEntry.description}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Data</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{new Date(selectedEntry.date).toLocaleString('pt-BR')}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Categoria</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{selectedEntry.category}</p>
                            </div>
                            <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                                <p className="text-xs font-bold uppercase text-slate-500">Forma de pagamento</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">{selectedEntry.paymentMethod}</p>
                            </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 dark:border-border-dark p-4">
                            <p className="text-xs font-bold uppercase text-slate-500">Valor</p>
                            <p className={`mt-2 text-2xl font-black ${selectedEntry.type === 'entrada' ? 'text-emerald-500' : 'text-rose-500'}`}>
                                {selectedEntry.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                            </p>
                            {selectedEntry.reversalStatus !== 'none' && (
                                <p className="mt-2 text-sm font-semibold text-amber-600 dark:text-amber-300">
                                    Revertido: {selectedEntry.reversedAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </p>
                            )}
                        </div>

                        {selectedEntry.reversalSource && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 dark:border-rose-500/30 dark:bg-rose-500/10">
                                <p className="text-xs font-bold uppercase text-rose-700 dark:text-rose-200">Movimentação reversa auditada</p>
                                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                                    Esta saída preserva a transaction original e registra a correção financeira.
                                </p>
                                <div className="mt-3 grid grid-cols-1 gap-2 text-xs text-slate-600 dark:text-slate-300 sm:grid-cols-2">
                                    <p>Original: {selectedEntry.reversalSource.originalTransactionId || 'Não informado'}</p>
                                    <p>Tipo: {selectedEntry.reversalSource.reversalType}</p>
                                    <p>Motivo: {selectedEntry.reversalSource.reasonType}</p>
                                    <p>Data: {selectedEntry.reversalSource.createdAt ? new Date(selectedEntry.reversalSource.createdAt).toLocaleString('pt-BR') : 'Não informada'}</p>
                                </div>
                            </div>
                        )}

                        {selectedEntry.reversals.length > 0 && (
                            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-500/30 dark:bg-amber-500/10">
                                <p className="text-xs font-bold uppercase text-amber-700 dark:text-amber-200">Histórico de reversões</p>
                                <div className="mt-3 space-y-3">
                                    {selectedEntry.reversals.map((reversal, index) => (
                                        <div
                                            key={`${reversal.reversalTransactionId || selectedEntry.id}-${index}`}
                                            className="rounded-lg border border-amber-200 bg-white/70 p-3 text-sm dark:border-amber-500/20 dark:bg-black/10"
                                        >
                                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                                                <p className="font-bold text-slate-900 dark:text-white">
                                                    {reversal.amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </p>
                                                <p className="text-xs font-semibold text-slate-500">
                                                    {reversal.createdAt ? new Date(reversal.createdAt).toLocaleString('pt-BR') : 'Data não informada'}
                                                </p>
                                            </div>
                                            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                                                Tipo: {reversal.reversalType} | Motivo: {reversal.reasonType}
                                            </p>
                                            {reversal.reversalTransactionId && (
                                                <p className="mt-1 text-[11px] text-slate-500">
                                                    Transaction reversa: {reversal.reversalTransactionId}
                                                </p>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </Modal>

            {/* Modal Rápido de Novo Lançamento (Entrada ou Saída) */}
            <Modal
                isOpen={Boolean(manualModalType)}
                onClose={() => !manualSubmitting && setManualModalType(null)}
                title="Novo Lançamento no Caixa"
                maxWidth="sm"
            >
                <form onSubmit={handleConfirmManualEntry} className="space-y-4">
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark">
                        <button
                            type="button"
                            disabled={manualSubmitting}
                            onClick={() => {
                                setManualModalType('income');
                                setManualCategory('Suprimento de Caixa');
                            }}
                            className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                                manualModalType === 'income'
                                    ? 'bg-success text-white shadow-xs'
                                    : 'text-ink-soft hover:text-ink'
                            }`}
                        >
                            Entrada / Suprimento
                        </button>
                        <button
                            type="button"
                            disabled={manualSubmitting}
                            onClick={() => {
                                setManualModalType('expense');
                                setManualCategory('Sangria de Caixa');
                            }}
                            className={`py-2 rounded-xl text-xs font-bold transition-colors ${
                                manualModalType === 'expense'
                                    ? 'bg-danger text-white shadow-xs'
                                    : 'text-ink-soft hover:text-ink'
                            }`}
                        >
                            Saída / Sangria
                        </button>
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-ink-soft mb-1">
                            Valor (R$) *
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            disabled={manualSubmitting}
                            value={manualAmount}
                            onChange={(e) => setManualAmount(e.target.value)}
                            placeholder="0,00"
                            className="w-full rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark px-3 py-2 text-sm font-bold text-ink dark:text-white focus:border-primary focus:outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-semibold text-ink-soft mb-1">
                            Descrição / Motivo *
                        </label>
                        <input
                            type="text"
                            required
                            disabled={manualSubmitting}
                            value={manualDescription}
                            onChange={(e) => setManualDescription(e.target.value)}
                            placeholder={manualModalType === 'income' ? 'Ex: Troco inicial da gaveta' : 'Ex: Retirada para pagamento motoboy'}
                            className="w-full rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark px-3 py-2 text-xs text-ink dark:text-white focus:border-primary focus:outline-none"
                        />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-xs font-semibold text-ink-soft mb-1">
                                Meio
                            </label>
                            <select
                                disabled={manualSubmitting}
                                value={manualMethod}
                                onChange={(e) => setManualMethod(e.target.value as any)}
                                className="w-full rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark px-3 py-2 text-xs text-ink dark:text-white focus:border-primary focus:outline-none"
                            >
                                <option value="cash">Dinheiro (Gaveta)</option>
                                <option value="pix">PIX / Banco</option>
                                <option value="debit">Débito</option>
                                <option value="credit">Crédito</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-ink-soft mb-1">
                                Categoria
                            </label>
                            <input
                                type="text"
                                disabled={manualSubmitting}
                                value={manualCategory}
                                onChange={(e) => setManualCategory(e.target.value)}
                                className="w-full rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark px-3 py-2 text-xs text-ink dark:text-white focus:border-primary focus:outline-none"
                            />
                        </div>
                    </div>
                    <div className="flex justify-end gap-2 pt-3 border-t border-line dark:border-border-dark">
                        <button
                            type="button"
                            disabled={manualSubmitting}
                            onClick={() => setManualModalType(null)}
                            className="px-4 py-2 rounded-xl text-xs font-semibold text-ink-soft bg-cream dark:bg-surface-dark border border-line dark:border-border-dark hover:text-ink disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={manualSubmitting}
                            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all disabled:opacity-50 ${
                                manualModalType === 'income'
                                    ? 'bg-success text-white hover:brightness-105'
                                    : 'bg-danger text-white hover:brightness-105'
                            }`}
                        >
                            {manualSubmitting ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Salvando...
                                </>
                            ) : manualModalType === 'income' ? (
                                'Confirmar Entrada'
                            ) : (
                                'Confirmar Saída'
                            )}
                        </button>
                    </div>
                </form>
            </Modal>

            {/* Modal de Ponto de Corte / Saldo Inicial do Fluxo de Caixa */}
            <Modal
                isOpen={cutoffModalOpen}
                onClose={() => !cutoffSaving && setCutoffModalOpen(false)}
                title="Ponto de Corte do Saldo Anterior"
                maxWidth="sm"
            >
                <form onSubmit={handleSaveCutoff} className="space-y-4">
                    <p className="text-xs text-stone-300">
                        Defina a partir de qual data e com qual saldo inicial o Fluxo de Caixa deve acumular o Saldo Anterior. Sem ponto de corte, o painel mostra apenas o saldo líquido do período filtrado.
                    </p>
                    <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                            Data de corte *
                        </label>
                        <input
                            type="date"
                            required
                            disabled={cutoffSaving}
                            value={cutoffDateInput}
                            onChange={(e) => setCutoffDateInput(e.target.value)}
                            className="w-full rounded-lg border border-[#2D2A26] bg-[#0E0C0A] px-3 py-2 text-xs text-[#F5F5F0] focus:border-[#B88A44] focus:outline-none"
                        />
                    </div>
                    <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                            Saldo inicial na data de corte (R$)
                        </label>
                        <input
                            type="number"
                            step="0.01"
                            required
                            disabled={cutoffSaving}
                            value={cutoffAmountInput}
                            onChange={(e) => setCutoffAmountInput(e.target.value)}
                            className="w-full rounded-lg border border-[#2D2A26] bg-[#0E0C0A] px-3 py-2 text-sm font-bold text-[#F5F5F0] focus:border-[#B88A44] focus:outline-none"
                        />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2D2A26]">
                        {openingBalanceDate ? (
                            <button
                                type="button"
                                disabled={cutoffSaving}
                                onClick={handleClearCutoff}
                                className="px-3 py-2 rounded-lg text-xs font-semibold text-red-400 border border-red-500/30 hover:bg-red-500/10 disabled:opacity-50"
                            >
                                Limpar corte
                            </button>
                        ) : (
                            <span />
                        )}
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                disabled={cutoffSaving}
                                onClick={() => setCutoffModalOpen(false)}
                                className="px-4 py-2 rounded-lg text-xs font-semibold text-stone-300 bg-[#141210] border border-[#2D2A26] hover:bg-[#1E1B18] disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={cutoffSaving}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold bg-[#B88A44] text-[#0E0C0A] hover:brightness-110 disabled:opacity-50"
                            >
                                {cutoffSaving ? 'Salvando...' : 'Salvar Corte'}
                            </button>
                        </div>
                    </div>
                </form>
            </Modal>
        </div>
    );
};

export default Cashflow;
