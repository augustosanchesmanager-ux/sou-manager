import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle, XCircle, ExternalLink, Wallet, MessageCircle, Clock, AlertTriangle } from 'lucide-react';
import Toast from '../components/Toast';
import Button from '../components/ui/Button';
import Modal from '../components/ui/Modal';
import EmptyStateFinance from '../components/financial/EmptyStateFinance';
import { QuickClubSettlementModal } from '../components/financial/QuickClubSettlementModal';
import { AuditAdjustmentButton } from '../components/audit';
import { settleReceivableWithDetails } from '../application/chefClub';
import { useAuth } from '../context/AuthContext';
import { useTenantOptional } from '../src/context/TenantContext';
import { supabase, getScopedClient } from '../services/supabaseClient';
import { formatCurrency } from '../shared/format/currency';
import { formatDateOnlyPtBr } from '../shared/dates/timezone';
import { getSaoPauloMonthBounds } from '../src/utils/financial/receiptFilters';
import { getTodayDateKey } from '../src/utils/dateTimezone';
import {
    settleCheckoutComanda,
    settleCheckoutComandaAndEnqueue,
} from '../src/lib/finance/settlement';
import { clientWalletRepository } from '../domain/clientWallet/walletRepository';
import type { ClientWallet } from '../domain/clientWallet/types';
import { comandaRepository } from '../domain/comanda/repository';
import { comandaPaymentRepository } from '../domain/comanda/comandaPaymentRepository';
import { deriveComandaPaymentState } from '../src/lib/finance/businessRules';
import { comandaItemRepository } from '../domain/comanda/item-repository';
import { serviceExecutionParticipantRepository } from '../domain/comanda/participant-repository';
import { receivableRepository } from '../domain/receivable/repository';
import { transactionRepository } from '../domain/transaction/repository';
import { clientRepository } from '../domain/client/repository';
import { staffRepository } from '../domain/staff/repository';
import { serviceRepository } from '../domain/service/repository';
import { supplyRepository } from '../domain/supply/repository';
import { getCatalogDisplayName } from '../src/lib/catalog/display';
import { buildCheckoutEditUrl } from '../src/lib/routing/checkoutReturn';
import {
    computeEditableComandaTotals,
    persistOpenComandaEdits,
    type EditableComandaItemDraft,
} from '../application/checkout/comandaEdit';
import { financialReversalRepository } from '../domain/financial/reversal-repository';
import { chefClubPlanRepository } from '../domain/chefClub/plan-repository';
import {
    closeZeroAmountComanda,
    isManagerLikeRole,
    type ZeroCloseOrigin,
} from '../src/lib/finance/zeroClose';
import { fetchChefClubCreditsByClient, type ChefClubClientCredits } from '../src/lib/supabase/chefClub';
import { getAvailableCreditsForService } from '../src/utils/chefClubCredits';
import {
    AccountsReceivableKPIs,
    AccountsReceivableFilters,
    SettlementModal,
    type SettlementCatalogOption,
    type SettlementStaffOption,
    CancelComandaModal,
    DepositWalletModal,
    LimitWalletModal,
    type ARFilters,
    type AREntry,
    type ARSource,
    type ARStatus,
    type CancelReasonType,
    type ComandaItemDetail,
    type OpenComandaDetail,
    type PaidComandaSettlement,
    type PaymentMethod,
    type ReversalStatus,
    type ReversalSummary,
    type SettlementMode,
    type SortKey,
    type SourceFilter,
    type StatusFilter,
    type ViewMode,
    CANCEL_REASON_OPTIONS,
    DEFAULT_AR_FILTERS,
    SORT_OPTIONS,
    getShortId,
} from './AccountsReceivable/index';

import {
    type ComandaRecord,
    type ClientLookupRecord,
    type ComandaItemRecord,
    type ExecutionParticipantRecord,
    type ClubReceivableRecord,
    type ReceiptRecord,
    type ActiveTab,
    type AgingFilter,
    type ARListEntry,
    type FinancialReversalRecord,
    CLIENT_FALLBACK_LABEL,
    SOURCE_LABELS,
    EMPTY_STATE_COPY,
    getAppointmentStartTime,
    toDateTimeInputValue,
    createSettlementKey,
    createFiadoOutboxData,
    normalizePaymentMethod,
    getClientData,
    getDaysOverdue,
    matchesAgingFilter,
    extractClientNameFromTransactionDescription,
    isOpenOrOverdueComandaStatus,
    isSettleableComandaEntry,
    computeClubReceivablesSummary,
} from './AccountsReceivable/receivablesHelpers';

const AccountsReceivable: React.FC = () => {
    const { tenantId, accessRole, canAccessSuperAdmin, user } = useAuth();
    const tenantContext = useTenantOptional();
    const hasTenantContext = Boolean(tenantId);
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();

    const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
        const param = searchParams.get('tab');
        if (param && ['fiado', 'creditos', 'todos', 'comandas', 'clube', 'recibos', 'historico'].includes(param)) {
            return param as ActiveTab;
        }
        return 'fiado';
    });
    const [wallets, setWallets] = useState<ClientWallet[]>([]);
    const [depositWallet, setDepositWallet] = useState<ClientWallet | null>(null);
    const [depositAmount, setDepositAmount] = useState('');
    const [limitWallet, setLimitWallet] = useState<ClientWallet | null>(null);
    const [limitInput, setLimitInput] = useState('');
    const [savingWalletAction, setSavingWalletAction] = useState(false);
    const [pixKey, setPixKey] = useState<string>(() => {
        if (tenantId) {
            return localStorage.getItem(`smg_pix_key_${tenantId}`) || '';
        }
        return '';
    });
    const [consolidatedModalGroup, setConsolidatedModalGroup] = useState<null | {
        groupId: string;
        clientId?: string | null;
        clientName: string;
        clientPhone: string | null;
        total: number;
        walletDebt?: number;
        oldestDate: string;
        entries: ARListEntry[];
    }>(null);
    const [consolidatedMethod, setConsolidatedMethod] = useState<PaymentMethod>('pix');
    const [consolidatedPaymentDate, setConsolidatedPaymentDate] = useState(() => toDateTimeInputValue(new Date()));
    const [consolidatedNotes, setConsolidatedNotes] = useState('');
    const [isConsolidating, setIsConsolidating] = useState(false);
    const [filterMonth, setFilterMonth] = useState(() => {
        const d = new Date();
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    });
    const [sortKey, setSortKey] = useState<SortKey>('date_desc');
    const [showFilters, setShowFilters] = useState(false);
    const [listFilters, setListFilters] = useState<ARFilters>(DEFAULT_AR_FILTERS);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);

    const [openComandas, setOpenComandas] = useState<ComandaRecord[]>([]);
    const [paidByComandaId, setPaidByComandaId] = useState<Record<string, number>>({});
    const [openComandaDetails, setOpenComandaDetails] = useState<Record<string, OpenComandaDetail>>({});
    const [markingPaid, setMarkingPaid] = useState<string | null>(null);
    const [settlementEntry, setSettlementEntry] = useState<AREntry | null>(null);
    const [settlementPaymentMethod, setSettlementPaymentMethod] = useState<PaymentMethod>('pix');
    const [settlementPaymentDate, setSettlementPaymentDate] = useState(() => toDateTimeInputValue(new Date()));
    const [settlementPaidAmount, setSettlementPaidAmount] = useState('');
    const [settlementNotes, setSettlementNotes] = useState('');
    const [settlementIdempotencyKey, setSettlementIdempotencyKey] = useState<string | null>(null);
    const [settlementMode, setSettlementMode] = useState<SettlementMode>('payment');
    const [settlementZeroReason, setSettlementZeroReason] = useState('');
    const [settlementZeroPin, setSettlementZeroPin] = useState('');
    const [settlementClubCredits, setSettlementClubCredits] = useState<ChefClubClientCredits | null>(null);
    const [settlementClubCreditsLoading, setSettlementClubCreditsLoading] = useState(false);
    const [draftItems, setDraftItems] = useState<EditableComandaItemDraft[]>([]);
    const [draftDiscountInput, setDraftDiscountInput] = useState<string>('0');
    const [draftItemsDirty, setDraftItemsDirty] = useState(false);
    const [paidAmountTouched, setPaidAmountTouched] = useState(false);
    const [isSavingDraftOnly, setIsSavingDraftOnly] = useState(false);
    const [catalogOptions, setCatalogOptions] = useState<SettlementCatalogOption[]>([]);
    const [staffOptions, setStaffOptions] = useState<SettlementStaffOption[]>([]);
    const [catalogLoading, setCatalogLoading] = useState(false);
    const settlementLockRef = React.useRef(false);
    const [cancelEntry, setCancelEntry] = useState<AREntry | null>(null);
    const [cancelReasonType, setCancelReasonType] = useState<CancelReasonType | ''>('');
    const [cancelReasonNote, setCancelReasonNote] = useState('');
    const [cancellingId, setCancellingId] = useState<string | null>(null);
    const cancelLockRef = React.useRef(false);
    const [paidComandaSettlements, setPaidComandaSettlements] = useState<PaidComandaSettlement[]>([]);
    const [clubReceivables, setClubReceivables] = useState<ClubReceivableRecord[]>([]);
    const [pendingReceipts, setPendingReceipts] = useState<ReceiptRecord[]>([]);
    const [agingFilter, setAgingFilter] = useState<AgingFilter>('all');
    const [quickClubEntry, setQuickClubEntry] = useState<AREntry | null>(null);
    const [clubSettling, setClubSettling] = useState(false);
    const clubSettlementLockRef = React.useRef(false);

    const [clubClients, setClubClients] = useState<Record<string, { name: string; phone?: string | null }>>({});
    const [clubPlans, setClubPlans] = useState<Record<string, { name: string }>>({});
    const canRequestFinancialReversal =
        canAccessSuperAdmin || ['owner', 'admin', 'manager', 'superadmin'].includes(accessRole);
    const canUseAdministrativeZeroClose = isManagerLikeRole(accessRole, canAccessSuperAdmin);

    const fetchData = useCallback(async () => {
        if (!tenantId || !filterMonth) {
            setLoadError(null);
            setOpenComandas([]);
            setOpenComandaDetails({});
            setPaidComandaSettlements([]);
            setClubReceivables([]);
            setPendingReceipts([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        setLoadError(null);

        const {
            dateFrom: startOfMonth,
            dateTo: endOfMonth,
            startMs,
            endMs,
        } = getSaoPauloMonthBounds(filterMonth);

        try {
            const [
                rawComandasList,
                clubReceivablesList,
                txData,
                walletsData,
            ] = await Promise.all([
                comandaRepository.listOpenWithClients(tenantId),
                receivableRepository.generateAndListPending(tenantId),
                transactionRepository.list(tenantId, {
                    type: 'income',
                    status: 'paid',
                    dateFrom: startOfMonth,
                    dateTo: endOfMonth,
                    orderAscending: false,
                }),
                clientWalletRepository.listWallets(tenantId).catch(() => [] as ClientWallet[]),
            ]);
            setWallets(walletsData);

            const rawComandas = rawComandasList as unknown as ComandaRecord[];

            // Filtragem temporal por competência: prioriza start_time do agendamento, com fallback para created_at (walk-in)
            const comandasData = rawComandas.filter((comanda) => {
                const targetDate = getAppointmentStartTime(comanda.appointments) || comanda.created_at;
                const targetMs = new Date(targetDate).getTime();
                return Number.isFinite(targetMs) && targetMs >= startMs && targetMs <= endMs;
            });
            setOpenComandas(comandasData);

            const comandaIds = comandasData.map((comanda) => comanda.id).filter(Boolean);
            // ADR-059 D-1/D-4: carrega pagamentos parciais válidos (comanda_payments) para exibir Saldo Restante real
            const partialPayments = comandaIds.length > 0
                ? await comandaPaymentRepository.getPaymentsByComandaIds(comandaIds, tenantId).catch(() => [])
                : [];
            const paidMap: Record<string, number> = {};
            for (const p of partialPayments) {
                paidMap[p.comanda_id] = (paidMap[p.comanda_id] || 0) + Number(p.amount || 0);
            }
            setPaidByComandaId(paidMap);
            const clientIds = Array.from(new Set(comandasData.map((comanda) => comanda.client_id).filter(Boolean))) as string[];
            let clientById: Record<string, { name: string; phone: string | null }> = {};
            if (clientIds.length > 0) {
                try {
                    const clientsMap = await clientRepository.getByIds(clientIds, tenantId);
                    clientById = Object.entries(clientsMap).reduce((acc, [id, client]) => {
                        acc[id] = {
                            name: client.name || CLIENT_FALLBACK_LABEL,
                            phone: client.phone || null,
                        };
                        return acc;
                    }, {} as Record<string, { name: string; phone: string | null }>);
                } catch (clientRowsError) {
                    console.warn('Não foi possível carregar os clientes das comandas em aberto:', clientRowsError);
                }
            }

            const comandaItems = (await comandaItemRepository.listByComandaIds(comandaIds, tenantId)) as ComandaItemRecord[];
            const itemIds = comandaItems.map((item) => item.id).filter(Boolean);
            const participantRows = (await serviceExecutionParticipantRepository.listByComandaItemIds(itemIds, tenantId)) as ExecutionParticipantRecord[];
            const staffIds = Array.from(new Set([
                ...comandasData.map((comanda) => comanda.staff_id).filter(Boolean),
                ...comandaItems.map((item) => item.staff_id).filter(Boolean),
                ...participantRows.map((participant) => participant.staff_id).filter(Boolean),
            ])) as string[];
            const staffRowsData = staffIds.length > 0
                ? await staffRepository.list(tenantId)
                : [];

            const staffNameById = staffRowsData.reduce((acc, staff) => {
                acc[staff.id] = staff.name;
                return acc;
            }, {} as Record<string, string>);
            const participantsByItemId = participantRows.reduce((acc, participant) => {
                if (!acc[participant.comanda_item_id]) acc[participant.comanda_item_id] = [];
                acc[participant.comanda_item_id].push(participant);
                return acc;
            }, {} as Record<string, ExecutionParticipantRecord[]>);
            const itemsByComandaId = comandaItems.reduce((acc, item) => {
                if (!acc[item.comanda_id]) acc[item.comanda_id] = [];
                acc[item.comanda_id].push(item);
                return acc;
            }, {} as Record<string, ComandaItemRecord[]>);

            const detailsByComandaId = comandasData.reduce((acc, comanda) => {
                const client = comanda.client_id && clientById[comanda.client_id]
                    ? clientById[comanda.client_id]
                    : getClientData(comanda.clients);
                const items = (itemsByComandaId[comanda.id] || []).map((item) => {
                    const quantity = Number(item.quantity || 0);
                    const unitPrice = Number(item.unit_price || 0);
                    const itemParticipants = (participantsByItemId[item.id] || []).map((participant) => ({
                        id: participant.id,
                        staffId: participant.staff_id || null,
                        staffName: participant.staff_id ? staffNameById[participant.staff_id] || 'Profissional não encontrado' : 'Profissional não informado',
                        payoutType: participant.payout_type || 'percentage',
                        payoutValue: Number(participant.payout_value || 0),
                        role: participant.role || 'participante',
                    }));

                    return {
                        id: item.id,
                        serviceId: item.service_id || null,
                        productId: item.product_id || null,
                        name: item.product_name || (item.service_id ? 'Serviço sem nome' : 'Produto sem nome'),
                        typeLabel: item.service_id ? 'Serviço' : item.product_id ? 'Produto' : 'Item',
                        quantity,
                        unitPrice,
                        total: quantity * unitPrice,
                        staffId: item.staff_id || null,
                        staffName: item.staff_id ? staffNameById[item.staff_id] || 'Profissional não encontrado' : 'Sem profissional',
                        participants: itemParticipants,
                    };
                });
                const grossSubtotal = items.reduce((sum, item) => sum + item.total, 0);

                acc[comanda.id] = {
                    id: comanda.id,
                    shortId: getShortId(comanda.id),
                    clientName: client.name,
                    clientPhone: client.phone,
                    status: comanda.status,
                    createdAt: comanda.created_at,
                    mainStaffId: comanda.staff_id || null,
                    mainStaffName: comanda.staff_id ? staffNameById[comanda.staff_id] || 'Profissional não encontrado' : 'Sem profissional principal',
                    grossSubtotal,
                    discount: Number(comanda.discount || 0),
                    netTotal: Number(comanda.total || 0),
                    items,
                };
                return acc;
            }, {} as Record<string, OpenComandaDetail>);
            setOpenComandaDetails(detailsByComandaId);

            const clubData = (clubReceivablesList || []) as ClubReceivableRecord[];
            setClubReceivables(clubData);

            const paidComandaTransactions = (txData || []).filter((tx: any) => {
                const normalizedStatus = tx.status || 'paid';
                return (tx.source_type === 'comanda' || tx.source_type === 'comanda_payment')
                    && tx.type === 'income'
                    && (normalizedStatus === 'paid' || normalizedStatus === 'Pago' || !tx.status)
                    && Number(tx.amount || 0) > 0;
            });
            const paidComandaTransactionIds = paidComandaTransactions.map((tx: any) => tx.id).filter(Boolean);
            const paidComandaSourceIds = Array.from(new Set(paidComandaTransactions.map((tx: any) => tx.source_id).filter(Boolean))) as string[];
            let paidClientBySourceId: Record<string, { name: string; phone?: string | null }> = {};
            const reversedByTransactionId = new Map<string, number>();
            const reversalsByTransactionId = new Map<string, ReversalSummary[]>();

            if (paidComandaSourceIds.length > 0) {
                try {
                    const paidComandas = await comandaRepository.list(tenantId, { ids: paidComandaSourceIds });
                    const paidClientIds = Array.from(new Set(paidComandas.map((comanda) => comanda.client_id).filter(Boolean))) as string[];
                    let paidClientById: Record<string, { name: string; phone?: string | null }> = {};

                    if (paidClientIds.length > 0) {
                        try {
                            const clientsMap = await clientRepository.getByIds(paidClientIds, tenantId);
                            paidClientById = Object.entries(clientsMap).reduce((acc, [id, client]) => {
                                acc[id] = {
                                    name: client.name || CLIENT_FALLBACK_LABEL,
                                    phone: client.phone || null,
                                };
                                return acc;
                            }, {} as Record<string, { name: string; phone?: string | null }>);
                        } catch (paidClientRowsError) {
                            console.warn('Não foi possível carregar clientes vinculados às baixas recentes:', paidClientRowsError);
                        }
                    }

                    paidClientBySourceId = paidComandas.reduce((acc, comanda) => {
                        const relatedClient = comanda.client_id ? paidClientById[comanda.client_id] : null;
                        acc[comanda.id] = relatedClient || getClientData(undefined);
                        return acc;
                    }, {} as Record<string, { name: string; phone?: string | null }>);
                } catch (paidComandasError) {
                    console.warn('Não foi possível carregar clientes das baixas recentes:', paidComandasError);
                }
            }

            if (paidComandaTransactionIds.length > 0) {
                try {
                    const paidTransactionIdSet = new Set(paidComandaTransactionIds);
                    const reversals = await financialReversalRepository.listByOriginalOrReversalIds(paidComandaTransactionIds, tenantId);
                    (reversals || []).forEach((reversal) => {
                        if (!reversal.original_transaction_id || !paidTransactionIdSet.has(reversal.original_transaction_id)) return;
                        const amount = Math.abs(Number(reversal.amount || 0));
                        reversedByTransactionId.set(
                            reversal.original_transaction_id,
                            (reversedByTransactionId.get(reversal.original_transaction_id) || 0) + amount,
                        );
                        const current = reversalsByTransactionId.get(reversal.original_transaction_id) || [];
                        current.push({
                            reversalTransactionId: reversal.reversal_transaction_id || null,
                            reversalType: reversal.reversal_type || 'reversal',
                            amount,
                            reasonType: reversal.reason_type || 'Sem motivo informado',
                            createdAt: reversal.created_at || null,
                        });
                        reversalsByTransactionId.set(reversal.original_transaction_id, current);
                    });
                } catch (reversalsError) {
                    console.warn('Não foi possível carregar reversões de contas a receber:', reversalsError);
                }
            }

            const paidSettlements: PaidComandaSettlement[] = paidComandaTransactions.map((tx: any) => {
                const amount = Number(tx.amount || 0);
                const reversedAmount = Math.min(amount, reversedByTransactionId.get(tx.id) || 0);
                const reversibleAmount = Math.max(amount - reversedAmount, 0);
                const reversalStatus: ReversalStatus = reversedAmount <= 0
                    ? 'none'
                    : reversibleAmount <= 0
                        ? 'full'
                        : 'partial';

                return {
                    id: tx.id,
                    tenantId: tx.tenant_id || tenantId,
                    sourceId: tx.source_id || null,
                    clientName: paidClientBySourceId[tx.source_id]?.name || extractClientNameFromTransactionDescription(tx.description),
                    clientPhone: paidClientBySourceId[tx.source_id]?.phone || null,
                    description: tx.category || 'Receita de Comanda',
                    dateValue: tx.date || new Date().toISOString(),
                    amount,
                    paymentMethod: normalizePaymentMethod(tx.payment_method),
                    transactionStatus: tx.status || null,
                    reversedAmount,
                    reversibleAmount,
                    reversalStatus,
                    reversals: reversalsByTransactionId.get(tx.id) || [],
                };
            });
            setPaidComandaSettlements(paidSettlements);

            const normalizedReceipts: ReceiptRecord[] = txData.map((tx: any) => {
                let status: any = tx.status || 'Pago';
                if (status !== 'Pago' && status !== 'Pendente' && status !== 'Cancelado') {
                    status = status === 'paid' ? 'Pago' : (status === 'pending' ? 'Pendente' : 'Pago');
                }
                const safeType = tx.category || (tx.type === 'income' ? 'Receita' : 'Despesa');
                const shortId = tx.id ? tx.id.substring(0, 6) : String(Math.floor(Math.random() * 999999));
                const recYear = new Date(tx.date || new Date()).getFullYear();
                return {
                    id: tx.id,
                    number: `REC-${recYear}-${shortId.toUpperCase()}`,
                    date: tx.date || new Date().toISOString(),
                    type: safeType,
                    name: tx.description || 'Transação',
                    amount: Number(tx.amount || 0),
                    paymentMethod: tx.payment_method || 'Dinheiro',
                    status,
                };
            });
            const pendentes = normalizedReceipts.filter(r => r.status === 'Pendente');
            setPendingReceipts(pendentes);

            const customerIds = Array.from(new Set(clubData.map(r => r.customer_id).filter(Boolean)));
            const planIds = Array.from(new Set(clubData.map(r => r.plan_id).filter(Boolean)));
            const [clientsMapResult, plansListResult] = await Promise.all([
                clientRepository.getByIds(customerIds, tenantId).catch((err) => {
                    console.error('Error loading club clients:', err);
                    return {} as Record<string, { id: string; name: string; phone: string }>;
                }),
                chefClubPlanRepository.getByIds(planIds, tenantId).catch((err) => {
                    console.error('Error loading club plans:', err);
                    return [] as Array<{ id: string; name: string }>;
                }),
            ]);
            const clientsMap: Record<string, { name: string; phone?: string | null }> = {};
            const plansMap: Record<string, { name: string }> = {};
            Object.values(clientsMapResult).forEach((c) => { clientsMap[c.id] = c; });
            plansListResult.forEach((p) => { plansMap[p.id] = p; });
            setClubClients(clientsMap);
            setClubPlans(plansMap);

        } catch (error: any) {
            console.error('Erro ao carregar contas a receber:', error);
            const message = 'Não foi possível carregar as contas a receber. Verifique a conexão e tente atualizar.';
            setLoadError(message);
            setToast({ message, type: 'error' });
        } finally {
            setLoading(false);
        }
    }, [tenantId, filterMonth]);

    const openSettlementModal = async (entry: AREntry) => {
        const detail = openComandaDetails[entry.id];
        const initialDraftItems: EditableComandaItemDraft[] = (detail?.items || []).map((item, idx) => ({
            localKey: item.id || `item-${idx}`,
            dbId: item.id,
            type: item.productId && !item.serviceId ? 'product' : 'service',
            serviceId: item.serviceId || null,
            productId: item.productId || null,
            name: item.name,
            quantity: Math.max(1, Number(item.quantity || 1)),
            unitPrice: Number(item.unitPrice || 0),
            staffId: item.staffId || detail?.mainStaffId || null,
            staffName: item.staffName || 'Sem profissional',
            participants: (item.participants || []).map((participant) => ({
                id: participant.id,
                staffId: participant.staffId || null,
                staffName: participant.staffName,
                payoutType: participant.payoutType,
                payoutValue: participant.payoutValue,
                role: participant.role,
            })),
        }));

        setSettlementEntry(entry);
        setSettlementPaymentMethod('pix');
        setSettlementPaymentDate(toDateTimeInputValue(new Date()));
        setSettlementPaidAmount(Number(entry.amount || 0).toFixed(2));
        setSettlementNotes('');
        setSettlementIdempotencyKey(createSettlementKey(entry.id));
        setSettlementMode('payment');
        setSettlementZeroReason('');
        setSettlementClubCredits(null);
        setDraftItems(initialDraftItems);
        setDraftDiscountInput(String(Number(detail?.discount || 0)));
        setDraftItemsDirty(false);
        setPaidAmountTouched(false);

        if (tenantId && catalogOptions.length === 0 && !catalogLoading) {
            setCatalogLoading(true);
            Promise.all([
                serviceRepository.listFull(tenantId).then((rows) => rows.filter((s: any) => s.active !== false)).catch(() => []),
                supplyRepository.listActiveProducts(tenantId).catch(() => []),
                staffRepository.list(tenantId).catch(() => []),
            ])
                .then(([serviceRows, productRows, staffRows]) => {
                    const mappedCatalog: SettlementCatalogOption[] = [
                        ...(serviceRows || []).map((service: any) => ({
                            id: service.id,
                            type: 'service' as const,
                            name: getCatalogDisplayName(service),
                            price: Number(service.price || 0),
                        })),
                        ...(productRows || []).map((product: any) => ({
                            id: product.id,
                            type: 'product' as const,
                            name: getCatalogDisplayName(product),
                            price: Number(product.price || 0),
                        })),
                    ];
                    setCatalogOptions(mappedCatalog);
                    setStaffOptions(
                        (staffRows || [])
                            .filter((staff: any) => staff.active !== false)
                            .map((staff: any) => ({ id: staff.id, name: staff.name })),
                    );
                })
                .finally(() => {
                    setCatalogLoading(false);
                });
        }

        if (entry.clientId && tenantId) {
            setSettlementClubCreditsLoading(true);
            try {
                const credits = await fetchChefClubCreditsByClient(entry.clientId, tenantId);
                setSettlementClubCredits(credits);
                if (Number(entry.amount || 0) <= 0 && credits?.availableCredits) {
                    setSettlementMode('club_credit');
                }
            } catch (error) {
                console.warn('Não foi possível carregar créditos do Clube para baixa:', error);
            } finally {
                setSettlementClubCreditsLoading(false);
            }
        }
    };

    const closeSettlementModal = () => {
        if (markingPaid || isSavingDraftOnly) return;
        setSettlementEntry(null);
        setSettlementPaidAmount('');
        setSettlementNotes('');
        setSettlementIdempotencyKey(null);
        setSettlementMode('payment');
        setSettlementZeroReason('');
        setSettlementZeroPin('');
        setSettlementClubCredits(null);
        setSettlementClubCreditsLoading(false);
        setDraftItems([]);
        setDraftDiscountInput('0');
        setDraftItemsDirty(false);
        setPaidAmountTouched(false);
    };

    const syncAutoPaidAmountFromDraft = (nextItems: EditableComandaItemDraft[], nextDiscount: string) => {
        if (paidAmountTouched || !settlementEntry) return;
        const { netTotal } = computeEditableComandaTotals(nextItems, nextDiscount);
        const alreadyPaid = paidByComandaId[settlementEntry.id] || 0;
        const remaining = Math.max(0, Math.round((netTotal - alreadyPaid) * 100) / 100);
        setSettlementPaidAmount(remaining.toFixed(2));
    };

    const handleAddDraftItem = (option: SettlementCatalogOption, staffId: string | null) => {
        const staffName =
            staffOptions.find((s) => s.id === staffId)?.name || 'Sem profissional';
        const nextItems: EditableComandaItemDraft[] = [
            ...draftItems,
            {
                localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                dbId: null,
                type: option.type,
                serviceId: option.type === 'service' ? option.id : null,
                productId: option.type === 'product' ? option.id : null,
                name: option.name,
                quantity: 1,
                unitPrice: option.price,
                staffId,
                staffName,
                participants: [],
            },
        ];
        setDraftItems(nextItems);
        setDraftItemsDirty(true);
        syncAutoPaidAmountFromDraft(nextItems, draftDiscountInput);
    };

    const handleUpdateDraftItemQuantity = (localKey: string, delta: number) => {
        const nextItems = draftItems
            .map((item) => {
                if (item.localKey !== localKey) return item;
                const nextQty = item.quantity + delta;
                return nextQty > 0 ? { ...item, quantity: nextQty } : item;
            });
        setDraftItems(nextItems);
        setDraftItemsDirty(true);
        syncAutoPaidAmountFromDraft(nextItems, draftDiscountInput);
    };

    const handleRemoveDraftItem = (localKey: string) => {
        if (draftItems.length <= 1) return;
        const nextItems = draftItems.filter((item) => item.localKey !== localKey);
        setDraftItems(nextItems);
        setDraftItemsDirty(true);
        syncAutoPaidAmountFromDraft(nextItems, draftDiscountInput);
    };

    const handleDraftDiscountChange = (nextDiscount: string) => {
        setDraftDiscountInput(nextDiscount);
        syncAutoPaidAmountFromDraft(draftItems, nextDiscount);
    };

    const handlePaidAmountChange = (value: string) => {
        setPaidAmountTouched(true);
        setSettlementPaidAmount(value);
    };

    const handleSaveDraftOnly = async () => {
        if (settlementLockRef.current || isSavingDraftOnly) return;
        if (!tenantId || !settlementEntry) return;
        if (draftItems.length === 0) {
            setToast({ message: 'A comanda precisa de pelo menos um item.', type: 'error' });
            return;
        }

        setIsSavingDraftOnly(true);
        try {
            await persistOpenComandaEdits({
                tenantId,
                comandaId: settlementEntry.id,
                items: draftItems,
                discount: draftDiscountInput,
                itemsChanged: draftItemsDirty,
            });
            setToast({ message: 'Comanda atualizada e mantida em aberto!', type: 'success' });
            setDraftItemsDirty(false);
            closeSettlementModal();
            await fetchData();
        } catch (err: any) {
            console.error('Erro ao salvar edição da comanda:', err);
            setToast({ message: err?.message || 'Não foi possível salvar os ajustes da comanda.', type: 'error' });
        } finally {
            setIsSavingDraftOnly(false);
        }
    };

    const handleConfirmSettlement = async () => {
        if (settlementLockRef.current) return;
        if (!tenantId || !settlementEntry) {
            setToast({ message: 'Contexto invalido para baixa financeira. Atualize a pagina e tente novamente.', type: 'error' });
            return;
        }

        const paidAmount = Number(String(settlementPaidAmount).replace(',', '.'));
        if (settlementMode === 'payment' && (!settlementPaymentMethod || !settlementPaymentDate || !Number.isFinite(paidAmount) || paidAmount <= 0)) {
            setToast({ message: 'Informe forma de pagamento, data real e valor valido para dar baixa.', type: 'error' });
            return;
        }
        if (settlementMode === 'club_credit' && !settlementClubCanCover) {
            setToast({ message: 'Crédito do Clube indisponível ou insuficiente para esta comanda.', type: 'error' });
            return;
        }
        if (settlementMode === 'administrative_adjustment' && !canUseAdministrativeZeroClose) {
            setToast({ message: 'Baixa administrativa zero exige gerente, admin ou superadmin.', type: 'error' });
            return;
        }
        if ((settlementMode === 'house_courtesy' || settlementMode === 'administrative_adjustment') && !settlementZeroReason.trim()) {
            setToast({ message: 'Informe o motivo obrigatório para fechamento zero.', type: 'error' });
            return;
        }
        if ((settlementMode === 'house_courtesy' || settlementMode === 'administrative_adjustment') && !/^\d{6,8}$/.test(settlementZeroPin.replace(/\D/g, '').trim())) {
            setToast({ message: 'Informe a senha/PIN de gerência (6 a 8 dígitos) para autorizar o fechamento zero.', type: 'error' });
            return;
        }

        settlementLockRef.current = true;
        setMarkingPaid(settlementEntry.id);
        setToast({ message: settlementMode === 'payment' ? 'Registrando baixa financeira...' : 'Registrando fechamento zero auditado...', type: 'info' });
        try {
            const barberSupabase = getScopedClient('barber');
            const detail = openComandaDetails[settlementEntry.id];
            if (hasSettlementDraftChanges) {
                await persistOpenComandaEdits({
                    tenantId,
                    comandaId: settlementEntry.id,
                    items: draftItems,
                    discount: draftDiscountInput,
                    itemsChanged: draftItemsDirty,
                });
            }
            const firstStaffId =
                draftItems[0]?.participants?.[0]?.staffId ||
                draftItems[0]?.staffId ||
                detail?.items?.[0]?.participants?.[0]?.id ||
                null;
            const noteParts = [
                `Origem: accounts_receivable`,
                `Comanda: #${getShortId(settlementEntry.id)}`,
                settlementDiscount > 0 ? `Desconto atual: ${formatCurrency(settlementDiscount)}` : null,
                settlementNotes.trim() ? `Observação: ${settlementNotes.trim()}` : null,
            ].filter(Boolean);
            if (settlementMode === 'payment') {
                const outbox = createFiadoOutboxData(
                    tenantId,
                    settlementEntry.id,
                    settlementEntry.clientId,
                    firstStaffId,
                    paidAmount,
                    settlementPaymentMethod,
                    'fiado_single_settlement',
                );
                await settleCheckoutComandaAndEnqueue({
                    comandaId: settlementEntry.id,
                    tenantId,
                    supabase: barberSupabase,
                    paymentMethod: settlementPaymentMethod,
                    paidAmount,
                    paymentDateReal: new Date(settlementPaymentDate).toISOString(),
                    source: 'accounts_receivable',
                    notes: noteParts.join('\n') || null,
                    idempotencyKey: settlementIdempotencyKey || createSettlementKey(settlementEntry.id),
                    recordComandaPayment: true,
                    outbox,
                });
            } else {
                await closeZeroAmountComanda({
                    comandaId: settlementEntry.id,
                    tenantId,
                    supabase: barberSupabase,
                    origin: settlementMode,
                    source: 'financial_admin',
                    authorizedBy: user?.id || (canAccessSuperAdmin ? 'superadmin' : accessRole),
                    userId: user?.id || null,
                    reason: settlementMode === 'club_credit'
                        ? `Crédito do Clube consumido pela baixa financeira: ${settlementRequiredClubCredits} crédito(s).`
                        : settlementZeroReason.trim(),
                    auditPin: settlementMode === 'club_credit' ? null : settlementZeroPin,
                });
            }
            setToast({ message: settlementMode === 'payment' ? 'Baixa realizada com sucesso.' : 'Comanda fechada sem lançamento financeiro duplicado.', type: 'success' });
            setSettlementEntry(null);
            setSettlementPaidAmount('');
            setSettlementNotes('');
            setSettlementIdempotencyKey(null);
            setSettlementMode('payment');
            setSettlementZeroReason('');
            setSettlementZeroPin('');
            setSettlementClubCredits(null);
            await fetchData();
        } catch (error: any) {
            console.error('Erro ao dar baixa via RPC:', error);
            const message = error?.message?.includes('Nenhuma alteração foi aplicada')
                ? error.message
                : 'Não foi possível registrar a baixa financeira. Nenhuma alteração foi aplicada.';
            setToast({ message, type: 'error' });
        } finally {
            settlementLockRef.current = false;
            setMarkingPaid(null);
        }
    };

    const openCancelModal = (entry: AREntry) => {
        if (!isSettleableComandaEntry(entry)) {
            setToast({ message: 'Somente comandas abertas podem ser canceladas por esta visão.', type: 'error' });
            return;
        }
        setCancelEntry(entry);
        setCancelReasonType('');
        setCancelReasonNote('');
    };

    const closeCancelModal = () => {
        if (cancellingId) return;
        setCancelEntry(null);
        setCancelReasonType('');
        setCancelReasonNote('');
    };

    const handleConfirmCancel = async () => {
        if (cancelLockRef.current) return;
        if (!tenantId || !cancelEntry) {
            setToast({ message: 'Contexto inválido para cancelar a comanda. Atualize a página e tente novamente.', type: 'error' });
            return;
        }
        if (!isSettleableComandaEntry(cancelEntry)) {
            setToast({ message: 'Não é permitido cancelar comanda já baixada ou já cancelada.', type: 'error' });
            return;
        }
        if (!cancelReasonType) {
            setToast({ message: 'Selecione o motivo do cancelamento.', type: 'error' });
            return;
        }

        const selectedReason = CANCEL_REASON_OPTIONS.find((option) => option.value === cancelReasonType);
        const note = cancelReasonNote.trim();
        if (selectedReason?.requiresNote && !note) {
            setToast({ message: 'Descreva o motivo quando selecionar Outro.', type: 'error' });
            return;
        }

        cancelLockRef.current = true;
        setCancellingId(cancelEntry.id);
        setToast({ message: 'Cancelando comanda aberta...', type: 'info' });

        try {
            const hiddenFromFinancial = ['duplicate', 'test', 'operational_error'].includes(cancelReasonType);
            const reasonText = selectedReason
                ? `${selectedReason.label}${note ? `: ${note}` : ''}`
                : note;

            const cancelled = await comandaRepository.cancelIfOpen(
                cancelEntry.id,
                {
                    cancellation_type: cancelReasonType,
                    closure_note: reasonText,
                    cancelled_at: new Date().toISOString(),
                    cancelled_by_user_id: user?.id || null,
                    hidden_from_financial: hiddenFromFinancial,
                },
                tenantId,
            );

            if (!cancelled) {
                setToast({
                    message: 'A comanda ja foi alterada ou nao esta mais em aberto. A lista sera atualizada.',
                    type: 'error',
                });
                await fetchData();
                return;
            }

            setToast({ message: 'Comanda cancelada com auditoria. Nenhuma baixa financeira foi criada.', type: 'success' });
            setCancelEntry(null);
            setCancelReasonType('');
            setCancelReasonNote('');
            await fetchData();
        } catch (error: any) {
            console.error('Erro ao cancelar comanda em contas a receber:', error);
            setToast({
                message: `Não foi possível cancelar a comanda. Nenhuma baixa ou transaction foi criada. ${error?.message || ''}`.trim(),
                type: 'error',
            });
        } finally {
            cancelLockRef.current = false;
            setCancellingId(null);
        }
    };

    const isReversalEligible = (entry: PaidComandaSettlement) => (
        canRequestFinancialReversal
        && Boolean(entry.tenantId)
        && Boolean(entry.id)
        && entry.reversibleAmount > 0
        && (entry.transactionStatus === 'paid' || entry.transactionStatus === 'Pago' || !entry.transactionStatus)
    );

    const handleOpenReversalInCashflow = (entry: PaidComandaSettlement) => {
        navigate(`/cashflow?tx=${encodeURIComponent(entry.id)}&action=reverse`);
    };

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const allEntries: AREntry[] = useMemo(() => {
        const entries: AREntry[] = [];

        const todayBrt = getTodayDateKey();
        openComandas.forEach(c => {
            const detail = openComandaDetails[c.id];
            const client = detail ? { name: detail.clientName, phone: detail.clientPhone } : getClientData(c.clients);
            const targetDate = getAppointmentStartTime(c.appointments) || c.created_at;
            const totalAmount = Number(c.total || 0);
            const alreadyPaid = paidByComandaId[c.id] || 0;
            const remainingAmount = Math.max(0, Math.round((totalAmount - alreadyPaid) * 100) / 100);
            const derivedState = deriveComandaPaymentState({
                status: c.status,
                isFiado: (c as any).is_fiado,
                total: totalAmount,
                totalPaid: alreadyPaid,
                serviceDate: targetDate,
                todayDateKeyBrt: todayBrt,
                paymentPendingSince: (c as any).payment_pending_since,
            });
            const stateTag =
                derivedState === 'pending_payment'
                    ? 'Pagamento Pendente'
                    : derivedState === 'partially_paid'
                        ? 'Parcialmente Pago'
                        : derivedState === 'fiado'
                            ? 'Fiado'
                            : 'Em aberto';
            const partialInfo = alreadyPaid > 0.01
                ? ` · Pago ${formatCurrency(alreadyPaid)} de ${formatCurrency(totalAmount)}`
                : '';
            const missingClientWarning = !c.client_id && derivedState === 'pending_payment'
                ? ' · ⚠ Sem cliente identificado'
                : '';
            entries.push({
                id: c.id,
                source: 'comanda',
                clientId: c.client_id || null,
                clientName: client.name,
                clientPhone: client.phone,
                description: `Comanda #${getShortId(c.id)} · ${stateTag}${partialInfo}${missingClientWarning}`,
                dateValue: targetDate,
                amount: remainingAmount,
                status: derivedState === 'pending_payment' ? 'overdue' : 'open',
                originPath: '/comandas',
            });
        });

        const today = getTodayDateKey();
        clubReceivables.forEach(r => {
            if (r.transaction_id) return;
            const displayStatus = r.status === 'pending' && r.due_date < today ? 'overdue' : r.status;
            entries.push({
                id: r.id,
                source: 'clube',
                clientName: clubClients[r.customer_id]?.name || CLIENT_FALLBACK_LABEL,
                clientPhone: clubClients[r.customer_id]?.phone || null,
                description: `Plano: ${clubPlans[r.plan_id]?.name || 'N/D'}`,
                dateValue: r.due_date,
                amount: Number(r.amount || 0),
                status: displayStatus,
                originPath: '/chef-club-receivables',
            });
        });

        pendingReceipts.forEach(r => {
            entries.push({
                id: r.id,
                source: 'recibo',
                clientName: r.name || CLIENT_FALLBACK_LABEL,
                description: r.type || 'Receita',
                dateValue: r.date,
                amount: r.amount,
                status: 'pending',
                originPath: '/receipts',
            });
        });

        return entries;
    }, [openComandas, openComandaDetails, paidByComandaId, clubReceivables, pendingReceipts, clubClients, clubPlans]);

    const receivables = useMemo<ARListEntry[]>(() => {
        return allEntries.map((entry): ARListEntry => ({
            ...entry,
            listId: `receivable-${entry.source}-${entry.id}`,
            reference: `${SOURCE_LABELS[entry.source]} ${getShortId(entry.id)} ${entry.description}`,
            receivable: entry,
            actionKind: isSettleableComandaEntry(entry) ? 'settle' : 'none',
        }));
    }, [allEntries]);

    const settledComandas = useMemo<ARListEntry[]>(() => {
        return paidComandaSettlements.map((entry): ARListEntry => {
            const referenceId = entry.sourceId || entry.id;
            const hasReversal = entry.reversalStatus !== 'none';
            return {
                id: entry.id,
                source: 'comanda',
                clientName: entry.clientName || CLIENT_FALLBACK_LABEL,
                clientPhone: entry.clientPhone || null,
                description: `Baixa de comanda #${getShortId(referenceId)}`,
                dateValue: entry.dateValue,
                amount: entry.amount,
                status: hasReversal ? 'reversed' : 'settled',
                originPath: '/comandas',
                listId: `settlement-comanda-${entry.id}`,
                reference: `Comanda ${getShortId(referenceId)} baixa ${getShortId(entry.id)} ${entry.description}`,
                settlement: entry,
                actionKind: 'reverse',
                reversalStatus: entry.reversalStatus,
            };
        });
    }, [paidComandaSettlements]);

    const [walletSearch, setWalletSearch] = useState('');

    useEffect(() => {
        const param = searchParams.get('tab');
        if (param && ['fiado', 'creditos', 'todos', 'comandas', 'clube', 'recibos', 'historico'].includes(param)) {
            setActiveTab(param as ActiveTab);
        }
    }, [searchParams]);

    const handleTabSelect = (tab: ActiveTab) => {
        setActiveTab(tab);
        if (tab === 'fiado') {
            setSearchParams({});
        } else {
            setSearchParams({ tab });
        }
    };

    const tabbedEntries = useMemo(() => {
        if (activeTab === 'historico') {
            return settledComandas;
        }
        if (activeTab === 'fiado') {
            return receivables.filter(isSettleableComandaEntry);
        }
        if (activeTab === 'creditos') {
            return [];
        }
        if (activeTab === 'todos') {
            return receivables;
        }
        if (activeTab === 'comandas') {
            return receivables.filter(e => e.source === 'comanda');
        }
        if (activeTab === 'clube') {
            return receivables.filter(e => e.source === 'clube');
        }
        if (activeTab === 'recibos') {
            return receivables.filter(e => e.source === 'recibo');
        }
        return receivables;
    }, [receivables, settledComandas, activeTab]);

    const filteredEntries = useMemo(() => {
        const amountMin = Number(String(listFilters.amountMin || '').replace(',', '.'));
        const amountMax = Number(String(listFilters.amountMax || '').replace(',', '.'));
        const hasMin = listFilters.amountMin.trim() !== '' && Number.isFinite(amountMin);
        const hasMax = listFilters.amountMax.trim() !== '' && Number.isFinite(amountMax);
        const searchTerm = listFilters.search.trim().toLowerCase();

        const filtered = tabbedEntries.filter((entry) => {
            if (listFilters.source !== 'todos' && entry.source !== listFilters.source) return false;
            if (listFilters.status !== 'todos' && entry.status !== listFilters.status) return false;

            const entryDate = String(entry.dateValue || '').slice(0, 10);
            if (listFilters.dateFrom && entryDate < listFilters.dateFrom) return false;
            if (listFilters.dateTo && entryDate > listFilters.dateTo) return false;
            if (hasMin && entry.amount < amountMin) return false;
            if (hasMax && entry.amount > amountMax) return false;

            if (searchTerm) {
                const haystack = [
                    entry.clientName,
                    entry.clientPhone,
                    entry.description,
                    entry.reference,
                    entry.id,
                    entry.settlement?.sourceId,
                ].filter(Boolean).join(' ').toLowerCase();
                if (!haystack.includes(searchTerm)) return false;
            }

            if (!matchesAgingFilter(entry.dateValue, agingFilter)) {
                return false;
            }

            return true;
        });

        return [...filtered].sort((first, second) => {
            if (sortKey === 'client_az') return first.clientName.localeCompare(second.clientName, 'pt-BR');
            if (sortKey === 'client_za') return second.clientName.localeCompare(first.clientName, 'pt-BR');
            if (sortKey === 'amount_asc') return first.amount - second.amount;
            if (sortKey === 'amount_desc') return second.amount - first.amount;
            const firstDate = new Date(first.dateValue).getTime() || 0;
            const secondDate = new Date(second.dateValue).getTime() || 0;
            if (sortKey === 'date_asc') return firstDate - secondDate;
            return secondDate - firstDate;
        });
    }, [tabbedEntries, listFilters, sortKey, agingFilter]);

    const buildWhatsAppChargeLink = (
        phone: string | null | undefined,
        clientName: string,
        amount: number,
        description: string
    ): string | null => {
        if (!phone) return null;
        const digits = phone.replace(/\D/g, '');
        if (!digits) return null;
        const fullPhone = digits.startsWith('55') ? digits : `55${digits}`;
        const msg = `Olá, ${clientName}! Passando para lembrar sobre sua cobrança em aberto (${description}) no valor de ${formatCurrency(amount)}. Qualquer dúvida estamos à disposição!`;
        return `https://wa.me/${fullPhone}?text=${encodeURIComponent(msg)}`;
    };

    const handleConfirmClubQuickSettlement = async (params: {
        paymentMethod: string;
        paidAt: string;
        notes: string | null;
    }) => {
        if (clubSettlementLockRef.current || !quickClubEntry || !tenantId) return;
        clubSettlementLockRef.current = true;
        setClubSettling(true);
        try {
            // Preserva 100% a regra P0.2: libera créditos apenas via RPC pay_club_receivable
            await settleReceivableWithDetails({
                receivableId: quickClubEntry.id,
                paymentMethod: params.paymentMethod,
                paidAt: params.paidAt,
                notes: params.notes,
            });
            setToast({
                message: 'Recebimento do Clube confirmado! Os créditos da assinatura foram liberados automaticamente.',
                type: 'success',
            });
            setQuickClubEntry(null);
            await fetchData();
        } catch (err: any) {
            console.error('Erro na baixa rápida do Clube (P0.2):', err);
            setToast({
                message: err?.message || 'Não foi possível confirmar o recebimento do Clube.',
                type: 'error',
            });
        } finally {
            clubSettlementLockRef.current = false;
            setClubSettling(false);
        }
    };

    const executiveCards = useMemo(() => {
        const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
        let dueTodaySum = 0;
        let dueTodayCount = 0;
        let overdueSum = 0;
        let overdueCount = 0;
        let openSum = 0;
        let openCount = 0;

        allEntries.forEach((e) => {
            if (e.status === 'paid' || e.status === 'cancelled') return;
            const dStr = String(e.dateValue || '').slice(0, 10);
            const days = getDaysOverdue(e.dateValue);
            openSum += Number(e.amount || 0);
            openCount += 1;

            if (dStr === todayStr) {
                dueTodaySum += Number(e.amount || 0);
                dueTodayCount += 1;
            } else if (days > 0 || e.status === 'overdue') {
                overdueSum += Number(e.amount || 0);
                overdueCount += 1;
            }
        });

        const settledSum = paidComandaSettlements.reduce((sum, s) => sum + Number(s.amount || 0), 0);

        return {
            dueTodaySum,
            dueTodayCount,
            overdueSum,
            overdueCount,
            openSum,
            openCount,
            settledSum,
            settledCount: paidComandaSettlements.length,
        };
    }, [allEntries, paidComandaSettlements]);

    const totals = useMemo(() => {
        const openComandaTotal = openComandas.reduce((sum, c) => {
            const totalAmount = Number(c.total || 0);
            const alreadyPaid = paidByComandaId[c.id] || 0;
            return sum + Math.max(0, Math.round((totalAmount - alreadyPaid) * 100) / 100);
        }, 0);
        const clubSummary = computeClubReceivablesSummary(clubReceivables);
        const receiptTotal = pendingReceipts.reduce((sum, r) => sum + r.amount, 0);
        return {
            open: Math.round((openComandaTotal + clubSummary.total + receiptTotal) * 100) / 100,
            comandas: { count: openComandas.length, total: openComandaTotal },
            clube: clubSummary,
            recibos: { count: pendingReceipts.length, total: receiptTotal },
        };
    }, [openComandas, paidByComandaId, clubReceivables, pendingReceipts]);

    const groupedEntries = useMemo(() => {
        const groups = new Map<string, {
            groupId: string;
            clientName: string;
            clientPhone: string | null;
            count: number;
            total: number;
            lastDate: string;
            oldestDate: string;
            entries: ARListEntry[];
        }>();

        filteredEntries.forEach((entry) => {
            const groupKey = `${entry.clientName || CLIENT_FALLBACK_LABEL}|${entry.clientPhone || ''}`;
            const current = groups.get(groupKey);
            const createdAt = entry.dateValue || new Date().toISOString();

            if (!current) {
                groups.set(groupKey, {
                    groupId: groupKey,
                    clientName: entry.clientName || CLIENT_FALLBACK_LABEL,
                    clientPhone: entry.clientPhone || null,
                    count: 1,
                    total: Number(entry.amount || 0),
                    lastDate: createdAt,
                    oldestDate: createdAt,
                    entries: [entry],
                });
                return;
            }

            current.count += 1;
            current.total += Number(entry.amount || 0);
            current.entries.push(entry);
            if (new Date(createdAt).getTime() > new Date(current.lastDate).getTime()) {
                current.lastDate = createdAt;
            }
            if (new Date(createdAt).getTime() < new Date(current.oldestDate).getTime()) {
                current.oldestDate = createdAt;
            }
        });

        return Array.from(groups.values())
            .sort((first, second) => {
                if (sortKey === 'client_za') return second.clientName.localeCompare(first.clientName, 'pt-BR');
                if (sortKey === 'amount_asc') return first.total - second.total;
                if (sortKey === 'amount_desc') return second.total - first.total;
                if (sortKey === 'date_asc') return new Date(first.lastDate).getTime() - new Date(second.lastDate).getTime();
                if (sortKey === 'date_desc') return new Date(second.lastDate).getTime() - new Date(first.lastDate).getTime();
                return first.clientName.localeCompare(second.clientName, 'pt-BR');
            });
    }, [filteredEntries, sortKey]);

    // Regra de ouro: aba Fiados exibe EXCLUSIVAMENTE clientes devedores (comandas abertas ou saldo negativo de carteira).
    // Saldos positivos (créditos pré-pagos) pertencem exclusivamente à aba Créditos / Carteira.
    const positiveCreditWallets = useMemo(() => {
        return wallets.filter((w) => Number(w.balance || 0) > 0);
    }, [wallets]);

    const filteredCreditWallets = useMemo(() => {
        const term = (walletSearch || listFilters.search).trim().toLowerCase();
        return wallets
            .filter((w) => Number(w.balance || 0) >= 0 && (Number(w.balance || 0) > 0 || Number(w.credit_limit || 0) > 0 || term.length > 0))
            .filter((w) => {
                if (!term) return true;
                return (
                    (w.client_name || '').toLowerCase().includes(term) ||
                    (w.client_phone || '').includes(term)
                );
            })
            .sort((a, b) => Number(b.balance || 0) - Number(a.balance || 0));
    }, [wallets, walletSearch, listFilters.search]);

    const totalPositiveCredits = useMemo(() => {
        return positiveCreditWallets.reduce((sum, w) => sum + Number(w.balance || 0), 0);
    }, [positiveCreditWallets]);

    const fiadoDebtorClients = useMemo(() => {
        const negativeWalletByClientId = new Map<string, ClientWallet>();
        wallets.forEach((w) => {
            if (Number(w.balance || 0) < 0) {
                negativeWalletByClientId.set(w.client_id, w);
            }
        });

        const groups = new Map<string, {
            groupId: string;
            clientId?: string | null;
            clientName: string;
            clientPhone: string | null;
            count: number;
            total: number;
            walletDebt: number;
            lastDate: string;
            oldestDate: string;
            entries: ARListEntry[];
        }>();

        receivables.filter(isSettleableComandaEntry).forEach((entry) => {
            const groupKey = entry.clientId || `${entry.clientName || CLIENT_FALLBACK_LABEL}|${entry.clientPhone || ''}`;
            const current = groups.get(groupKey);
            const createdAt = entry.dateValue || new Date().toISOString();

            if (!current) {
                groups.set(groupKey, {
                    groupId: groupKey,
                    clientId: entry.clientId || null,
                    clientName: entry.clientName || CLIENT_FALLBACK_LABEL,
                    clientPhone: entry.clientPhone || null,
                    count: 1,
                    total: Number(entry.amount || 0),
                    walletDebt: 0,
                    lastDate: createdAt,
                    oldestDate: createdAt,
                    entries: [entry],
                });
                return;
            }

            current.count += 1;
            current.total += Number(entry.amount || 0);
            current.entries.push(entry);
            if (new Date(createdAt).getTime() > new Date(current.lastDate).getTime()) {
                current.lastDate = createdAt;
            }
            if (new Date(createdAt).getTime() < new Date(current.oldestDate).getTime()) {
                current.oldestDate = createdAt;
            }
        });

        negativeWalletByClientId.forEach((wallet, clientId) => {
            const debtAmount = Math.abs(Number(wallet.balance || 0));
            const existing = groups.get(clientId);
            if (existing) {
                existing.walletDebt = debtAmount;
                return;
            }
            const movedAt = wallet.last_movement_at || new Date().toISOString();
            groups.set(clientId, {
                groupId: clientId,
                clientId,
                clientName: wallet.client_name || CLIENT_FALLBACK_LABEL,
                clientPhone: wallet.client_phone || null,
                count: 0,
                total: debtAmount,
                walletDebt: debtAmount,
                lastDate: movedAt,
                oldestDate: movedAt,
                entries: [],
            });
        });

        return Array.from(groups.values())
            .filter((g) => g.total > 0)
            .sort((a, b) => b.total - a.total);
    }, [receivables, wallets]);

    const totalFiadoDebt = useMemo(() => {
        return fiadoDebtorClients.reduce((sum, c) => sum + c.total, 0);
    }, [fiadoDebtorClients]);

    const tabs: { key: ActiveTab; label: string; count?: number }[] = [
        { key: 'fiado', label: 'Fiados (Devedores)', count: fiadoDebtorClients.length },
        { key: 'creditos', label: 'Créditos / Carteira', count: positiveCreditWallets.length },
        { key: 'todos', label: 'Pendentes (Todos)', count: allEntries.length },
        { key: 'comandas', label: 'Comandas Abertas', count: openComandas.length },
        { key: 'clube', label: 'Club dos Chefes', count: clubReceivables.filter(r => !r.transaction_id).length },
        { key: 'recibos', label: 'Recibos', count: pendingReceipts.length },
        { key: 'historico', label: 'Histórico / Baixadas', count: paidComandaSettlements.length },
    ];

    const getUrgencyBadge = (days: number) => {
        if (days >= 15) {
            return {
                label: `${days}d em atraso (Crítico)`,
                classes: 'bg-rose-500/10 text-rose-600 border-rose-500/30 dark:bg-rose-500/20 dark:text-rose-400 font-extrabold',
            };
        }
        if (days >= 7) {
            return {
                label: `${days}d em atraso (Atenção)`,
                classes: 'bg-amber-500/10 text-amber-600 border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-400 font-bold',
            };
        }
        if (days > 0) {
            return {
                label: `${days}d pendente`,
                classes: 'bg-sky-500/10 text-sky-600 border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-400 font-semibold',
            };
        }
        return {
            label: 'Hoje',
            classes: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-400 font-semibold',
        };
    };

    const handleSendWhatsAppCharge = (group: { clientName: string; clientPhone: string | null; total: number; entries: ARListEntry[] }) => {
        if (!group.clientPhone) {
            setToast({ message: 'Cliente não possui telefone cadastrado para cobrança via WhatsApp.', type: 'error' });
            return;
        }
        const cleanPhone = group.clientPhone.replace(/\D/g, '');
        const phoneWithCountry = cleanPhone.length <= 11 ? `55${cleanPhone}` : cleanPhone;
        const firstName = group.clientName.trim().split(' ')[0] || 'Cliente';
        const formattedTotal = formatCurrency(group.total);
        const shop = tenantContext?.tenant?.name || 'sua barbearia';
        const openComandasCount = group.entries.filter(e => isOpenOrOverdueComandaStatus(e.status)).length;

        let msg = `Olá, *${firstName}*! Tudo bem? 💈\n\n`;
        msg += `Passando para enviar o resumo da sua conta em aberto na *${shop}*.\n`;
        msg += `📋 Comandas pendentes: *${openComandasCount}*\n`;
        msg += `💰 Saldo total em aberto: *${formattedTotal}*\n\n`;

        if (pixKey.trim()) {
            msg += `Você pode efetuar o acerto via PIX através da chave:\n`;
            msg += `🔑 Chave PIX: *${pixKey.trim()}*\n\n`;
            msg += `Assim que realizar o pagamento, por gentileza nos envie o comprovante por aqui. `;
        }

        msg += `Agradecemos a confiança e estamos à disposição! 🤝`;

        const url = `https://wa.me/${phoneWithCountry}?text=${encodeURIComponent(msg)}`;
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    const handleConsolidatedSettlement = async () => {
        if (!consolidatedModalGroup || !tenantId) return;
        const openComandasToSettle = consolidatedModalGroup.entries.filter(isSettleableComandaEntry);
        const parsedDate = new Date(consolidatedPaymentDate);
        if (!consolidatedPaymentDate || Number.isNaN(parsedDate.getTime())) {
            setToast({ message: 'Informe uma data real de recebimento válida.', type: 'error' });
            return;
        }
        const walletDebt = Number(consolidatedModalGroup.walletDebt || 0);
        if (openComandasToSettle.length === 0 && walletDebt <= 0) {
            setToast({ message: 'Nenhuma comanda aberta elegível para baixa.', type: 'info' });
            setConsolidatedModalGroup(null);
            return;
        }

        setIsConsolidating(true);
        setToast({ message: `Liquidando pendências de ${consolidatedModalGroup.clientName} no caixa...`, type: 'info' });

        try {
            let settledCount = 0;
            const paymentIso = parsedDate.toISOString();
            for (const entry of openComandasToSettle) {
                const entryAmount = Number(entry.amount || 0);
                const outbox = createFiadoOutboxData(
                    tenantId,
                    entry.id,
                    consolidatedModalGroup.clientId || entry.clientId,
                    null,
                    entryAmount,
                    consolidatedMethod,
                    'fiado_consolidated_settlement',
                );
                await settleCheckoutComandaAndEnqueue({
                    comandaId: entry.id,
                    tenantId,
                    supabase,
                    paymentMethod: consolidatedMethod,
                    paidAmount: entryAmount,
                    paymentDateReal: paymentIso,
                    source: 'accounts_receivable',
                    notes: `Liquidação consolidada fiado · Cliente: ${consolidatedModalGroup.clientName}${consolidatedNotes ? ` · ${consolidatedNotes}` : ''}`,
                    idempotencyKey: createSettlementKey(entry.id),
                    recordComandaPayment: true,
                    outbox,
                });
                settledCount++;
            }

            if (walletDebt > 0 && consolidatedModalGroup.clientId) {
                await clientWalletRepository.recordTransaction({
                    tenantId,
                    clientId: consolidatedModalGroup.clientId,
                    type: 'payment_settlement',
                    amount: walletDebt,
                    description: `Quitação de fiado via ${consolidatedMethod.toUpperCase()}`,
                    paymentMethod: consolidatedMethod,
                    createdBy: user?.id || null,
                });
            }

            setToast({
                message: settledCount > 0
                    ? `Liquidação concluída! ${settledCount} comanda(s) baixada(s) na data real do recebimento.`
                    : `Quitação de fiado registrada com sucesso!`,
                type: 'success',
            });
            setConsolidatedModalGroup(null);
            setConsolidatedNotes('');
            await fetchData();
        } catch (err: any) {
            setToast({
                message: err?.message || 'Erro ao realizar liquidação consolidada.',
                type: 'error',
            });
        } finally {
            setIsConsolidating(false);
        }
    };

    const handleSaveDepositCredit = async () => {
        if (!tenantId || !depositWallet) return;
        const amount = Number(String(depositAmount).replace(',', '.'));
        if (!Number.isFinite(amount) || amount <= 0) {
            setToast({ message: 'Informe um valor positivo para recarga de crédito.', type: 'error' });
            return;
        }
        setSavingWalletAction(true);
        try {
            await clientWalletRepository.recordTransaction({
                tenantId,
                clientId: depositWallet.client_id,
                type: 'credit_deposit',
                amount,
                description: 'Recarga de crédito pré-pago em carteira',
                paymentMethod: 'pix',
                createdBy: user?.id || null,
            });
            setToast({ message: `Crédito de ${formatCurrency(amount)} adicionado para ${depositWallet.client_name || 'cliente'}.`, type: 'success' });
            setDepositWallet(null);
            setDepositAmount('');
            await fetchData();
        } catch (err: any) {
            setToast({ message: err?.message || 'Erro ao registrar recarga de crédito.', type: 'error' });
        } finally {
            setSavingWalletAction(false);
        }
    };

    const handleSaveWalletLimit = async () => {
        if (!tenantId || !limitWallet) return;
        const parsedLimit = Number(String(limitInput).replace(',', '.'));
        if (!Number.isFinite(parsedLimit) || parsedLimit < 0) {
            setToast({ message: 'Informe um limite de fiado válido (maior ou igual a zero).', type: 'error' });
            return;
        }
        setSavingWalletAction(true);
        try {
            await clientWalletRepository.updateCreditLimit(tenantId, limitWallet.client_id, parsedLimit);
            setToast({ message: `Limite de fiado atualizado para ${formatCurrency(parsedLimit)}.`, type: 'success' });
            setLimitWallet(null);
            setLimitInput('');
            await fetchData();
        } catch (err: any) {
            setToast({ message: err?.message || 'Erro ao atualizar limite de fiado.', type: 'error' });
        } finally {
            setSavingWalletAction(false);
        }
    };

    const getStatusBadge = (status: string) => {
        if (status === 'overdue') return 'bg-red-500/10 text-red-600 border-red-500/20';
        if (status === 'open') return 'bg-teal-500/10 text-teal-700 border-teal-500/20';
        if (status === 'pending') return 'bg-amber-500/10 text-amber-600 border-amber-500/20';
        if (status === 'settled') return 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20';
        if (status === 'reversed') return 'bg-slate-500/10 text-slate-600 border-slate-500/20';
        return 'bg-slate-500/10 text-slate-600 border-slate-500/20';
    };

    const getStatusLabel = (status: string) => {
        if (status === 'overdue') return 'Atrasado';
        if (status === 'open') return 'Em aberto';
        if (status === 'pending') return 'Pendente';
        if (status === 'settled') return 'Baixada';
        if (status === 'reversed') return 'Estornada';
        return status;
    };

    const selectedSortLabel = SORT_OPTIONS.find(option => option.key === sortKey)?.label || 'Data recente';
    const selectedPeriodLabel = useMemo(() => {
        const [year, month] = filterMonth.split('-').map(Number);
        if (!year || !month) return filterMonth;
        return new Date(year, month - 1, 1).toLocaleDateString('pt-BR', {
            month: 'long',
            year: 'numeric',
        });
    }, [filterMonth]);
    const activeFilterCount = [
        listFilters.source !== 'todos',
        listFilters.status !== 'todos',
        Boolean(listFilters.dateFrom),
        Boolean(listFilters.dateTo),
        Boolean(listFilters.amountMin),
        Boolean(listFilters.amountMax),
        Boolean(listFilters.search.trim()),
        listFilters.viewMode !== 'list',
    ].filter(Boolean).length;
    const listScopeLabel = activeFilterCount > 0
        ? `${filteredEntries.length} de ${tabbedEntries.length} registro(s) na visão atual`
        : `${filteredEntries.length} registro(s) no período carregado`;
    const dateScopeLabel = listFilters.dateFrom || listFilters.dateTo
        ? `Datas filtradas dentro de ${selectedPeriodLabel}`
        : `Período carregado: ${selectedPeriodLabel}`;

    const resetListFilters = () => setListFilters({ ...DEFAULT_AR_FILTERS });

    const settlementDetail = settlementEntry ? openComandaDetails[settlementEntry.id] : null;
    const draftTotals = useMemo(() => {
        if (draftItems.length > 0) {
            return computeEditableComandaTotals(draftItems, draftDiscountInput);
        }
        return {
            grossSubtotal: settlementDetail?.grossSubtotal || settlementEntry?.amount || 0,
            discount: settlementDetail?.discount || 0,
            netTotal: settlementDetail?.netTotal || settlementEntry?.amount || 0,
        };
    }, [draftItems, draftDiscountInput, settlementDetail, settlementEntry]);
    const settlementGross = draftTotals.grossSubtotal;
    const settlementDiscount = draftTotals.discount;
    const settlementNet = draftTotals.netTotal;
    const hasSettlementDraftChanges = Boolean(
        settlementEntry &&
        (
            draftItemsDirty ||
            Math.abs(settlementDiscount - Number(settlementDetail?.discount || 0)) > 0.009
        ),
    );
    const settlementRequiredClubCredits = useMemo(() => {
        if (draftItems.length > 0) {
            return draftItems.reduce((total, item) => (
                item.serviceId ? total + Math.max(0, Number(item.quantity || 0)) : total
            ), 0);
        }
        if (!settlementDetail) return 0;
        return settlementDetail.items.reduce((total, item) => (
            item.serviceId ? total + Math.max(0, Number(item.quantity || 0)) : total
        ), 0);
    }, [draftItems, settlementDetail]);
    const settlementClubCanCover = useMemo(() => {
        const sourceItems = draftItems.length > 0
            ? draftItems
            : (settlementDetail?.items || []);
        if (!sourceItems.length || !settlementClubCredits || settlementRequiredClubCredits <= 0) return false;
        const requiredByService = sourceItems.reduce((acc, item) => {
            if (!item.serviceId) return acc;
            acc[item.serviceId] = (acc[item.serviceId] || 0) + Math.max(0, Number(item.quantity || 0));
            return acc;
        }, {} as Record<string, number>);

        return Object.entries(requiredByService).every(([serviceId, required]) =>
            getAvailableCreditsForService(settlementClubCredits.serviceBalances, serviceId) >= Number(required || 0),
        );
    }, [draftItems, settlementClubCredits, settlementDetail, settlementRequiredClubCredits]);
    const parsedSettlementPaidAmount = Number(String(settlementPaidAmount || 0).replace(',', '.'));
    const settlementDifference = Number.isFinite(parsedSettlementPaidAmount)
        ? parsedSettlementPaidAmount - settlementNet
        : 0;
    const selectedCancelReason = CANCEL_REASON_OPTIONS.find((option) => option.value === cancelReasonType);
    const cancelRequiresNote = Boolean(selectedCancelReason?.requiresNote);
    const canConfirmCancel = Boolean(cancelEntry && cancelReasonType && (!cancelRequiresNote || cancelReasonNote.trim()));
    const emptyStateCopy = hasTenantContext
        ? EMPTY_STATE_COPY[activeTab]
        : {
            title: 'Sem contexto de barbearia',
            description: 'Selecione uma barbearia/tenant valido para carregar contas a receber.',
        };

    const hasOverdueRisk = executiveCards.overdueSum > 0;

    return (
        <div className="space-y-6 animate-fade-in pb-16">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* Cabeçalho: Título + 1 Ação Principal + Secundárias */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                        Contas a Receber
                    </h2>
                    <p className="text-sm text-ink-soft mt-1">
                        Valores a receber de comandas, Club dos Chefes e recibos.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
                    {hasOverdueRisk ? (
                        <button
                            type="button"
                            onClick={() => {
                                handleTabSelect('todos');
                                setAgingFilter('all');
                            }}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-danger hover:brightness-105 text-white shadow-xs transition-all"
                        >
                            <AlertTriangle className="w-4 h-4" />
                            Cobrar Vencidos ({executiveCards.overdueCount})
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={() => navigate('/comandas')}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-primary hover:bg-primary-dark text-night shadow-xs transition-colors"
                        >
                            <Wallet className="w-4 h-4" />
                            Abrir Comandas
                        </button>
                    )}

                    <AuditAdjustmentButton
                        context={{
                            sourceType: 'accounts_receivable',
                            sourceLabel: 'Contas a Receber',
                            beforeSnapshot: {
                                total_em_aberto: totals.open,
                                comandas_abertas: totals.comandas.count,
                                recibos_pendentes: totals.recibos.count,
                                clube_pendente_ou_atrasado: totals.clube.count,
                                mes: filterMonth,
                            },
                            financialImpactLabel: 'Impacto potencial em baixa, recebíveis e fluxo de caixa',
                            allowedAdjustmentTypes: [
                                'payment_date_correction',
                                'payment_method_correction',
                                'settlement_reversal',
                                'wrong_charge_cancellation',
                                'mark_for_review',
                            ],
                        }}
                        defaultAdjustmentType="mark_for_review"
                    />
                    <Button variant="secondary" leftIcon="sync" onClick={fetchData}>
                        Atualizar
                    </Button>
                </div>
            </div>

            {/* Bloco Dominante: Vencido grita quando > 0; senão Aberto lidera */}
            <section
                className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 transition-colors ${
                    hasOverdueRisk
                        ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
                        : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
                }`}
            >
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2">
                            <span
                                className={`text-xs font-semibold ${
                                    hasOverdueRisk ? 'text-danger' : 'text-ink-soft'
                                }`}
                            >
                                {hasOverdueRisk ? 'Vencido (em atraso)' : 'Em aberto no período'}
                            </span>
                            {hasOverdueRisk && (
                                <span className="inline-flex items-center gap-1 rounded-xl bg-danger/15 border border-danger/30 px-2 py-0.5 text-xs font-bold text-danger">
                                    <AlertTriangle className="w-3 h-3" />
                                    Ação imediata
                                </span>
                            )}
                        </div>
                        <div
                            className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                                hasOverdueRisk ? 'text-danger' : 'text-ink dark:text-white'
                            }`}
                        >
                            {formatCurrency(hasOverdueRisk ? executiveCards.overdueSum : executiveCards.openSum)}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            {hasOverdueRisk
                                ? `${executiveCards.overdueCount} título(s) vencido(s) aguardando cobrança ou baixa`
                                : `${executiveCards.openCount} título(s) pendente(s) em ${selectedPeriodLabel}`}
                        </p>
                    </div>
                </div>

                {/* Métricas subordinadas em linha compacta */}
                <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
                    <div>
                        <span className="text-xs text-ink-soft block">
                            {hasOverdueRisk ? 'Em aberto no período' : 'Vencido'}
                        </span>
                        <span
                            className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                                hasOverdueRisk ? 'text-ink dark:text-white' : 'text-success'
                            }`}
                        >
                            {formatCurrency(hasOverdueRisk ? executiveCards.openSum : executiveCards.overdueSum)}
                        </span>
                        <span className="text-xs text-ink-soft">
                            {hasOverdueRisk
                                ? `${executiveCards.openCount} título(s)`
                                : 'Em dia · 0 vencidos'}
                        </span>
                    </div>

                    <div>
                        <span className="text-xs text-ink-soft block">Recebido no período</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                            {formatCurrency(executiveCards.settledSum)}
                        </span>
                        <span className="text-xs text-ink-soft">
                            {executiveCards.settledCount} baixa(s)
                        </span>
                    </div>

                    <div>
                        <span className="text-xs text-ink-soft block">Vencendo hoje</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {formatCurrency(executiveCards.dueTodaySum)}
                        </span>
                        <span className="text-xs text-ink-soft">
                            {executiveCards.dueTodayCount} título(s)
                        </span>
                    </div>
                </div>
            </section>

            {loadError && (
                <section className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <AlertCircle className="mt-0.5 size-5 flex-none" />
                            <div>
                                <p className="font-bold">Falha ao carregar contas a receber</p>
                                <p className="mt-1 text-xs">{loadError}</p>
                            </div>
                        </div>
                        <Button type="button" variant="secondary" onClick={fetchData}>
                            Tentar novamente
                        </Button>
                    </div>
                </section>
            )}

            <div className="flex flex-col gap-3">
                <div className="flex items-center gap-1 p-1 bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-x-auto custom-scrollbar">
                    {tabs.map(tab => (
                        <button
                            key={tab.key}
                            type="button"
                            onClick={() => handleTabSelect(tab.key)}
                            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                                activeTab === tab.key
                                    ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                                    : 'text-ink-soft hover:text-ink border border-transparent'
                            }`}
                        >
                            <span>{tab.label}</span>
                            {typeof tab.count === 'number' && (
                                <span
                                    className={`rounded-xl px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                                        activeTab === tab.key
                                            ? 'bg-primary/20 text-primary-dark dark:text-primary'
                                            : 'bg-cream dark:bg-surface-dark text-ink-soft'
                                    }`}
                                >
                                    {tab.count}
                                </span>
                            )}
                        </button>
                    ))}
                </div>

                {/* Sub-filtro de Faixas de Atraso (Aging) */}
                {executiveCards.overdueCount > 0 && activeTab !== 'creditos' && activeTab !== 'historico' && (
                    <div className="flex flex-wrap items-center gap-1.5 bg-card border border-line rounded-xl p-1 w-fit">
                        <span className="text-xs font-semibold text-ink-soft px-2">
                            Atrasos:
                        </span>
                        {(
                            [
                                { key: 'all', label: 'Todos Atrasos' },
                                { key: '1_7', label: '1 a 7 dias' },
                                { key: '8_30', label: '8 a 30 dias' },
                                { key: '30_plus', label: '+30 dias (Crítico)' },
                            ] as const
                        ).map((ag) => (
                            <button
                                key={ag.key}
                                type="button"
                                onClick={() => setAgingFilter(ag.key)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                                    agingFilter === ag.key
                                        ? 'bg-danger/15 text-danger dark:text-red-300 border border-danger/40'
                                        : 'text-ink-soft hover:text-ink'
                                }`}
                            >
                                {ag.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <AccountsReceivableFilters
                filterMonth={filterMonth}
                onFilterMonthChange={setFilterMonth}
                sortKey={sortKey}
                onSortKeyChange={setSortKey}
                showFilters={showFilters}
                onToggleShowFilters={() => setShowFilters((current) => !current)}
                listFilters={listFilters}
                onListFiltersChange={setListFilters}
                activeFilterCount={activeFilterCount}
                listScopeLabel={listScopeLabel}
                dateScopeLabel={dateScopeLabel}
                selectedSortLabel={selectedSortLabel}
                onResetFilters={resetListFilters}
            />

            {loading ? (
                <section className="rounded-2xl border border-slate-200 dark:border-border-dark bg-white dark:bg-card-dark p-10 text-center">
                    <div className="mx-auto size-8 animate-spin rounded-full border-2 border-primary border-t-transparent"></div>
                    <h3 className="mt-4 text-base font-black text-slate-950 dark:text-white">Carregando contas a receber</h3>
                    <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
                        Buscando comandas abertas, recebíveis do Clube e recibos pendentes do período selecionado.
                    </p>
                </section>
            ) : activeTab === 'creditos' ? (
                <section className="rounded-2xl border border-slate-200/80 dark:border-border-dark bg-white dark:bg-card-dark overflow-hidden">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-border-dark px-5 py-4">
                        <div>
                            <h3 className="text-base font-bold text-slate-950 dark:text-white flex items-center gap-2">
                                <Wallet className="size-4 text-emerald-500" />
                                Créditos Pré-Pagos &amp; Limites (Carteiras)
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                Clientes com saldo positivo ou limite configurado ficam aqui, separados da lista de devedores (Fiados).
                            </p>
                        </div>
                        <div className="flex items-center gap-3">
                            <input
                                type="text"
                                value={walletSearch}
                                onChange={(e) => setWalletSearch(e.target.value)}
                                placeholder="Buscar cliente..."
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white focus:outline-none focus:border-primary"
                            />
                            <div className="rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                Total em Créditos: {formatCurrency(totalPositiveCredits)}
                            </div>
                        </div>
                    </div>

                    {filteredCreditWallets.length === 0 ? (
                        <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="flex items-center gap-3 min-w-0">
                                <Wallet className="size-4 text-ink-soft shrink-0" />
                                <p className="text-sm text-ink-soft">
                                    <strong className="text-ink dark:text-white">{EMPTY_STATE_COPY.creditos.title}</strong> — {EMPTY_STATE_COPY.creditos.description}
                                </p>
                            </div>
                            <Button type="button" variant="secondary" onClick={() => navigate('/clients')}>
                                Ver Clientes
                            </Button>
                        </div>
                    ) : (
                        <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-3">
                            {filteredCreditWallets.map((wallet) => (
                                <div
                                    key={wallet.client_id}
                                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-border-dark dark:bg-card-dark flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                                                    {wallet.client_name || CLIENT_FALLBACK_LABEL}
                                                </p>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {wallet.client_phone || 'Sem telefone'}
                                                </p>
                                            </div>
                                            {wallet.balance > 0 ? (
                                                <span className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">
                                                    Crédito positivo
                                                </span>
                                            ) : (
                                                <span className="rounded-full bg-slate-100 dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:text-slate-300">
                                                    Limite ativo
                                                </span>
                                            )}
                                        </div>

                                        <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-white/5 space-y-1.5 text-xs">
                                            <div className="flex justify-between items-center">
                                                <span className="text-slate-500">Saldo disponível:</span>
                                                <span className={`font-black text-sm ${wallet.balance > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-200'}`}>
                                                    {formatCurrency(wallet.balance)}
                                                </span>
                                            </div>
                                            <div className="flex justify-between items-center text-slate-500">
                                                <span>Limite de fiado:</span>
                                                <span className="font-bold text-slate-700 dark:text-slate-300">
                                                    {formatCurrency(wallet.credit_limit)}
                                                </span>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setDepositWallet(wallet);
                                                setDepositAmount('');
                                            }}
                                            className="flex-1 py-2 px-2.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                                        >
                                            + Crédito
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLimitWallet(wallet);
                                                setLimitInput(String(wallet.credit_limit || 0));
                                            }}
                                            className="py-2 px-3 rounded-lg text-xs font-bold border border-slate-200 dark:border-border-dark text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
                                        >
                                            Ajustar Limite
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </section>
            ) : (activeTab !== 'fiado' && filteredEntries.length === 0) || (activeTab === 'fiado' && fiadoDebtorClients.length === 0) ? (
                <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                        <div className="size-10 shrink-0 rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark flex items-center justify-center text-ink-soft">
                            <AlertCircle className="size-5" />
                        </div>
                        <div className="min-w-0">
                            <h3 className="text-sm font-bold text-ink dark:text-white">{emptyStateCopy.title}</h3>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                {emptyStateCopy.description}
                            </p>
                        </div>
                    </div>
                    {hasTenantContext && activeTab !== 'todos' ? (
                        <Button type="button" variant="secondary" onClick={() => handleTabSelect('todos')}>
                            Ver todas as origens
                        </Button>
                    ) : (
                        <Button type="button" variant="secondary" onClick={() => navigate('/comandas')}>
                            Ir para Comandas
                        </Button>
                    )}
                </section>
            ) : (
                <section className="rounded-2xl border border-slate-200/80 dark:border-border-dark bg-white dark:bg-card-dark overflow-hidden">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-border-dark px-5 py-4">
                        <div>
                            <h3 className="text-base font-bold text-slate-950 dark:text-white">
                                {tabs.find(t => t.key === activeTab)?.label}
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                                {activeTab === 'historico'
                                    ? `Comandas baixadas e estornos registrados em ${selectedPeriodLabel}.`
                                    : `Contas a receber pendentes de liquidação em ${selectedPeriodLabel}.`}
                            </p>
                        </div>
                        <div className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-bold text-slate-600 dark:bg-white/5 dark:text-slate-300">
                            {filteredEntries.length} registros
                        </div>
                    </div>

                    {activeTab === 'fiado' ? (
                        <div className="p-4 space-y-4">
                            {/* Banner de Controle de Fiado e Chave PIX */}
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-border-dark bg-slate-50/50 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div>
                                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500">Total em Aberto na Carteira (Fiado)</p>
                                    <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-0.5">
                                        {formatCurrency(totalFiadoDebt)}
                                    </p>
                                    <p className="text-xs text-slate-500 mt-0.5">
                                        {fiadoDebtorClients.length} cliente(s) com débitos pendentes de pagamento.
                                    </p>
                                </div>
                                <div className="flex flex-col sm:items-end gap-1">
                                    <label className="text-[11px] font-bold text-slate-500 uppercase">
                                        Chave PIX da Barbearia (Cobrança WhatsApp)
                                    </label>
                                    <div className="flex items-center gap-1.5 w-full sm:w-auto">
                                        <input
                                            type="text"
                                            value={pixKey}
                                            onChange={(e) => {
                                                const val = e.target.value;
                                                setPixKey(val);
                                                if (tenantId) localStorage.setItem(`smg_pix_key_${tenantId}`, val);
                                            }}
                                            placeholder="Ex: CNPJ, celular, e-mail ou aleatória"
                                            className="px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-card-dark text-slate-900 dark:text-white w-full sm:w-64 focus:outline-none focus:border-primary"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Grid de Cartões Consolidados por Cliente Devedor */}
                            {fiadoDebtorClients.length === 0 ? (
                                <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-border-dark">
                                    <CheckCircle className="size-8 text-emerald-500 mx-auto mb-2" />
                                    <p className="text-sm font-bold text-slate-900 dark:text-white">Nenhum cliente com fiado em aberto</p>
                                    <p className="text-xs text-slate-500 mt-0.5">Todas as contas a receber dos clientes estão em dia!</p>
                                </div>
                            ) : (
                                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                                    {fiadoDebtorClients.map((client) => {
                                        const days = getDaysOverdue(client.oldestDate);
                                        const urgency = getUrgencyBadge(days);
                                        const openComandasCount = client.entries.filter(e => isOpenOrOverdueComandaStatus(e.status)).length;

                                        return (
                                            <div
                                                key={client.groupId}
                                                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-border-dark dark:bg-card-dark flex flex-col justify-between hover:border-slate-300 dark:hover:border-slate-700 transition-all"
                                            >
                                                <div>
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="min-w-0">
                                                            <p className="text-sm font-black text-slate-900 dark:text-white truncate">
                                                                {client.clientName}
                                                            </p>
                                                            {client.clientPhone ? (
                                                                <p className="text-xs text-slate-500 mt-0.5">{client.clientPhone}</p>
                                                            ) : (
                                                                <span className="text-[10px] text-amber-600 font-semibold">Sem telefone</span>
                                                            )}
                                                        </div>
                                                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase border shrink-0 ${urgency.classes}`}>
                                                            {urgency.label}
                                                        </span>
                                                    </div>

                                                    <div className="mt-3.5 p-3 rounded-xl bg-slate-50 dark:bg-white/5 space-y-1.5">
                                                        <div className="flex justify-between items-center text-xs">
                                                            <span className="text-slate-500 font-semibold">Saldo Devedor:</span>
                                                            <span className="font-black text-sm text-rose-600 dark:text-rose-400">
                                                                {formatCurrency(client.total)}
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between items-center text-xs text-slate-500">
                                                            <span>Comandas pendentes:</span>
                                                            <span className="font-bold text-slate-700 dark:text-slate-300">
                                                                {openComandasCount}
                                                            </span>
                                                        </div>
                                                        <div className="flex justify-between items-center text-[11px] text-slate-400">
                                                            <span>Desde:</span>
                                                            <span>{formatDateOnlyPtBr(client.oldestDate)}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleSendWhatsAppCharge(client)}
                                                        disabled={!client.clientPhone}
                                                        title={client.clientPhone ? "Cobrar via WhatsApp com Chave PIX" : "Cliente sem telefone cadastrado"}
                                                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
                                                    >
                                                        <ExternalLink className="size-3.5" />
                                                        Cobrar WhatsApp
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setConsolidatedPaymentDate(toDateTimeInputValue(new Date()));
                                                            setConsolidatedModalGroup(client);
                                                        }}
                                                        title="Liquidar todas as comandas pendentes deste cliente com baixa no caixa"
                                                        className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg text-xs font-bold bg-primary hover:brightness-105 text-night transition-all shadow-sm"
                                                    >
                                                        <CheckCircle className="size-3.5" />
                                                        Baixar no Caixa
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    ) : listFilters.viewMode === 'grouped' ? (
                        <div className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-3">
                            {groupedEntries.map((group) => (
                                <div key={group.groupId} className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-white/5">
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-black text-slate-900 dark:text-white">{group.clientName}</p>
                                            {group.clientPhone && <p className="mt-1 text-xs text-slate-500">{group.clientPhone}</p>}
                                        </div>
                                        <span className="rounded-full bg-slate-200/70 px-2.5 py-1 text-[11px] font-black text-slate-600 dark:bg-white/10 dark:text-slate-300">
                                            {group.count} itens
                                        </span>
                                    </div>
                                    <div className="mt-4 flex items-end justify-between gap-3">
                                        <div>
                                            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">Total filtrado</p>
                                            <p className="mt-1 text-lg font-black text-slate-950 dark:text-white">
                                                {formatCurrency(group.total)}
                                            </p>
                                        </div>
                                        <p className="text-xs font-semibold text-slate-500">
                                            Última: {formatDateOnlyPtBr(group.lastDate)}
                                        </p>
                                    </div>
                                    <div className="mt-4 space-y-2">
                                        {group.entries.slice(0, 4).map((entry) => (
                                            <div key={entry.listId} className="rounded-xl bg-white px-3 py-2 text-xs dark:bg-card-dark">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <p className="truncate font-bold text-slate-800 dark:text-slate-100">{entry.description}</p>
                                                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-slate-500">
                                                            <span>{SOURCE_LABELS[entry.source]} · {getStatusLabel(entry.status)}</span>
                                                            {entry.status !== 'paid' && entry.status !== 'cancelled' && (() => {
                                                                const days = getDaysOverdue(entry.dateValue);
                                                                if (days > 0) {
                                                                    return (
                                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/30">
                                                                            Atrasado há {days} {days === 1 ? 'dia' : 'dias'}
                                                                        </span>
                                                                    );
                                                                }
                                                                if (days === 0) {
                                                                    return (
                                                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#B88A44]/20 text-[#B88A44] border border-[#B88A44]/40">
                                                                            Vence Hoje
                                                                        </span>
                                                                    );
                                                                }
                                                                return null;
                                                            })()}
                                                        </div>
                                                    </div>
                                                    <p className="shrink-0 font-black text-slate-900 dark:text-white">{formatCurrency(entry.amount)}</p>
                                                </div>
                                                {entry.status !== 'paid' && entry.status !== 'cancelled' && (
                                                    <div className="mt-2 flex flex-wrap justify-end gap-2">
                                                        {(() => {
                                                            const waLink = buildWhatsAppChargeLink(entry.clientPhone, entry.clientName, entry.amount, entry.description);
                                                            if (!waLink) return null;
                                                            return (
                                                                <a
                                                                    href={waLink}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    title="Cobrar via WhatsApp"
                                                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-400 transition hover:bg-emerald-500/20"
                                                                >
                                                                    <MessageCircle className="size-3" />
                                                                    WhatsApp
                                                                </a>
                                                            );
                                                        })()}
                                                        {entry.actionKind === 'settle' && entry.receivable && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => navigate(buildCheckoutEditUrl(entry.id, '/accounts-receivable?tab=comandas'))}
                                                                    title="Abrir comanda no Checkout completo"
                                                                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                                >
                                                                    <ExternalLink className="size-3" />
                                                                    Checkout
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openSettlementModal(entry.receivable!)}
                                                                    disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                    title="A baixa sera registrada pela RPC financeira central."
                                                                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#B88A44] px-2.5 py-1.5 text-[11px] font-black text-[#0E0C0A] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                                                                >
                                                                    {markingPaid === entry.id ? (
                                                                        <span className="size-3 rounded-full border-2 border-[#0E0C0A]/30 border-t-[#0E0C0A] animate-spin"></span>
                                                                    ) : (
                                                                        <CheckCircle className="size-3.5" />
                                                                    )}
                                                                    Dar Baixa
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openCancelModal(entry.receivable!)}
                                                                    disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                    title="Cancelar somente comanda aberta, com motivo obrigatório e auditoria."
                                                                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-black text-rose-700 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-rose-300"
                                                                >
                                                                    {cancellingId === entry.id ? (
                                                                        <span className="size-3 rounded-full border-2 border-rose-600/30 border-t-rose-600 animate-spin"></span>
                                                                    ) : (
                                                                        <XCircle className="size-3.5" />
                                                                    )}
                                                                    Cancelar
                                                                </button>
                                                            </>
                                                        )}
                                                        {entry.source === 'clube' && entry.receivable && (
                                                            <>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setQuickClubEntry(entry.receivable!)}
                                                                    disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                    title="Dar baixa rápida no recebível do Clube (P0.2)"
                                                                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[#B88A44] px-2.5 py-1.5 text-[11px] font-black text-[#0E0C0A] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
                                                                >
                                                                    <CheckCircle className="size-3.5" />
                                                                    Dar Baixa
                                                                </button>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => navigate('/chef-club-receivables')}
                                                                    title="Gerenciar cobranças no Clube dos Chefes"
                                                                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                                >
                                                                    <ExternalLink className="size-3" />
                                                                    Ver no Clube
                                                                </button>
                                                            </>
                                                        )}
                                                        {entry.source === 'recibo' && (
                                                            <button
                                                                type="button"
                                                                onClick={() => navigate('/receipts')}
                                                                title="Ver no módulo de Recibos"
                                                                className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                            >
                                                                <ExternalLink className="size-3" />
                                                                Ver Recibo
                                                            </button>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                        {group.entries.length > 4 && (
                                            <p className="text-xs font-semibold text-slate-500">+ {group.entries.length - 4} item(ns) no mesmo cliente</p>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="min-w-full text-left">
                                <thead className="bg-slate-50/90 dark:bg-white/5">
                                    <tr>
                                        {['Origem', 'Cliente', 'Descrição', 'Data / Vencimento', 'Valor', 'Status', ''].map(col => (
                                            <th key={col} className="px-5 py-3 text-[11px] font-black uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                                                {col}
                                            </th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                    {filteredEntries.map(entry => (
                                        <tr key={entry.listId} className="hover:bg-slate-50/80 dark:hover:bg-white/5">
                                            <td className="px-5 py-4">
                                                <span className="text-xs font-bold text-slate-500 uppercase">
                                                    {SOURCE_LABELS[entry.source]}
                                                </span>
                                            </td>
                                            <td className="px-5 py-4">
                                                <p className="text-sm font-semibold text-slate-900 dark:text-white">{entry.clientName || CLIENT_FALLBACK_LABEL}</p>
                                                {entry.clientPhone && (
                                                    <p className="mt-1 text-xs text-slate-500">{entry.clientPhone}</p>
                                                )}
                                            </td>
                                            <td className="px-5 py-4">
                                                <p className="text-sm text-slate-700 dark:text-slate-200">{entry.description}</p>
                                                {entry.source === 'comanda' && (
                                                    <p className="mt-1 text-[11px] text-slate-400">Referência: {entry.settlement?.sourceId ? getShortId(entry.settlement.sourceId) : getShortId(entry.id)}</p>
                                                )}
                                                {entry.reversalStatus && entry.reversalStatus !== 'none' && (
                                                    <p className="mt-1 text-[11px] font-bold text-amber-600 dark:text-amber-300">
                                                        {entry.reversalStatus === 'full' ? 'Estorno total registrado' : 'Estorno parcial registrado'}
                                                    </p>
                                                )}
                                            </td>
                                            <td className="px-5 py-4 text-sm text-slate-700 dark:text-slate-200">
                                                <div>{formatDateOnlyPtBr(entry.dateValue)}</div>
                                                {entry.status !== 'paid' && entry.status !== 'cancelled' && (() => {
                                                    const days = getDaysOverdue(entry.dateValue);
                                                    if (days > 0) {
                                                        return (
                                                            <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/30">
                                                                Atrasado há {days} {days === 1 ? 'dia' : 'dias'}
                                                            </span>
                                                        );
                                                    }
                                                    if (days === 0) {
                                                        return (
                                                            <span className="mt-1 inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#B88A44]/20 text-[#B88A44] border border-[#B88A44]/40">
                                                                Vence Hoje
                                                            </span>
                                                        );
                                                    }
                                                    return null;
                                                })()}
                                            </td>
                                            <td className="px-5 py-4 text-sm font-bold text-slate-900 dark:text-white">
                                                {formatCurrency(entry.amount)}
                                            </td>
                                            <td className="px-5 py-4">
                                                <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold uppercase border ${getStatusBadge(entry.status)}`}>
                                                    {getStatusLabel(entry.status)}
                                                </span>
                                            </td>
                                            <td className="px-5 py-4 text-right">
                                                <div className="flex items-center justify-end gap-2">
                                                    {entry.status !== 'paid' && entry.status !== 'cancelled' && (() => {
                                                        const waLink = buildWhatsAppChargeLink(entry.clientPhone, entry.clientName, entry.amount, entry.description);
                                                        if (!waLink) return null;
                                                        return (
                                                            <a
                                                                href={waLink}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                title="Cobrar via WhatsApp"
                                                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-400 transition hover:bg-emerald-500/20"
                                                            >
                                                                <MessageCircle className="size-3" />
                                                                WhatsApp
                                                            </a>
                                                        );
                                                    })()}
                                                    {entry.actionKind === 'settle' && entry.receivable && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => navigate(buildCheckoutEditUrl(entry.id, '/accounts-receivable?tab=comandas'))}
                                                                title="Abrir comanda no Checkout completo"
                                                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                            >
                                                                <ExternalLink className="size-3" />
                                                                Checkout
                                                            </button>
                                                            <button
                                                                onClick={() => openSettlementModal(entry.receivable!)}
                                                                disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                title="A baixa sera registrada pela RPC financeira central."
                                                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B88A44] px-3 py-1.5 text-[11px] font-black text-[#0E0C0A] transition hover:brightness-110 disabled:opacity-50"
                                                            >
                                                                {markingPaid === entry.id ? (
                                                                    <span className="size-3 rounded-full border-2 border-[#0E0C0A]/30 border-t-[#0E0C0A] animate-spin"></span>
                                                                ) : (
                                                                    <CheckCircle className="size-3.5" />
                                                                )}
                                                                Dar Baixa
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => openCancelModal(entry.receivable!)}
                                                                disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                title="Cancelar somente comanda aberta, com motivo obrigatório e auditoria."
                                                                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300"
                                                            >
                                                                {cancellingId === entry.id ? (
                                                                    <span className="size-3 rounded-full border-2 border-rose-600/30 border-t-rose-600 animate-spin"></span>
                                                                ) : (
                                                                    <XCircle className="size-3.5" />
                                                                )}
                                                                Cancelar
                                                            </button>
                                                        </>
                                                    )}
                                                    {entry.source === 'clube' && entry.receivable && entry.status !== 'paid' && entry.status !== 'cancelled' && (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => setQuickClubEntry(entry.receivable!)}
                                                                disabled={Boolean(markingPaid || cancellingId || clubSettling)}
                                                                title="Dar baixa rápida no recebível do Clube (P0.2)"
                                                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B88A44] px-3 py-1.5 text-[11px] font-black text-[#0E0C0A] transition hover:brightness-110 disabled:opacity-50"
                                                            >
                                                                <CheckCircle className="size-3.5" />
                                                                Dar Baixa
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => navigate('/chef-club-receivables')}
                                                                title="Gerenciar cobranças no Clube dos Chefes"
                                                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                            >
                                                                <ExternalLink className="size-3" />
                                                                Ver no Clube
                                                            </button>
                                                        </>
                                                    )}
                                                    {entry.source === 'recibo' && (
                                                        <button
                                                            type="button"
                                                            onClick={() => navigate('/receipts')}
                                                            title="Visualizar no módulo de Recibos"
                                                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-300 dark:hover:bg-white/5"
                                                        >
                                                            <ExternalLink className="size-3" />
                                                            Ver Recibo
                                                        </button>
                                                    )}
                                                    {entry.actionKind === 'reverse' && entry.settlement && isReversalEligible(entry.settlement) && (
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        className="rounded-xl text-amber-700 dark:text-amber-300"
                                                        onClick={() => handleOpenReversalInCashflow(entry.settlement!)}
                                                        title="Estornos são executados exclusivamente no Fluxo de Caixa."
                                                    >
                                                        Estornar no Fluxo
                                                    </Button>
                                                )}
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </section>
            )}

            <QuickClubSettlementModal
                isOpen={Boolean(quickClubEntry)}
                onClose={() => !clubSettling && setQuickClubEntry(null)}
                clientName={quickClubEntry?.clientName || CLIENT_FALLBACK_LABEL}
                description={quickClubEntry?.description || 'Mensalidade Clube dos Chefes'}
                amount={quickClubEntry?.amount || 0}
                dueDate={quickClubEntry?.dateValue || ''}
                isSubmitting={clubSettling}
                onConfirm={handleConfirmClubQuickSettlement}
            />

            <SettlementModal
                isOpen={Boolean(settlementEntry)}
                onClose={closeSettlementModal}
                entry={settlementEntry}
                detail={settlementDetail}
                settlementGross={settlementGross}
                settlementDiscount={settlementDiscount}
                settlementNet={settlementNet}
                settlementDifference={settlementDifference}
                settlementMode={settlementMode}
                onSettlementModeChange={setSettlementMode}
                settlementPaidAmount={settlementPaidAmount}
                onSettlementPaidAmountChange={handlePaidAmountChange}
                settlementPaymentMethod={settlementPaymentMethod}
                onSettlementPaymentMethodChange={setSettlementPaymentMethod}
                settlementPaymentDate={settlementPaymentDate}
                onSettlementPaymentDateChange={setSettlementPaymentDate}
                settlementNotes={settlementNotes}
                onSettlementNotesChange={setSettlementNotes}
                settlementZeroReason={settlementZeroReason}
                onSettlementZeroReasonChange={setSettlementZeroReason}
                settlementZeroPin={settlementZeroPin}
                onSettlementZeroPinChange={setSettlementZeroPin}
                settlementClubCredits={settlementClubCredits}
                settlementClubCreditsLoading={settlementClubCreditsLoading}
                settlementClubCanCover={settlementClubCanCover}
                canUseAdministrativeZeroClose={canUseAdministrativeZeroClose}
                isSubmitting={markingPaid === settlementEntry?.id}
                onConfirm={handleConfirmSettlement}
                draftItems={settlementDetail ? draftItems : undefined}
                draftDiscount={draftDiscountInput}
                onDraftDiscountChange={handleDraftDiscountChange}
                onAddDraftItem={handleAddDraftItem}
                onUpdateDraftItemQuantity={handleUpdateDraftItemQuantity}
                onRemoveDraftItem={handleRemoveDraftItem}
                catalogOptions={catalogOptions}
                staffOptions={staffOptions}
                catalogLoading={catalogLoading}
                hasDraftChanges={hasSettlementDraftChanges}
                isSavingDraftOnly={isSavingDraftOnly}
                onSaveDraftOnly={handleSaveDraftOnly}
            />

            <CancelComandaModal
                isOpen={Boolean(cancelEntry)}
                onClose={closeCancelModal}
                entry={cancelEntry}
                cancelReasonType={cancelReasonType}
                onCancelReasonTypeChange={setCancelReasonType}
                cancelReasonNote={cancelReasonNote}
                onCancelReasonNoteChange={setCancelReasonNote}
                cancelRequiresNote={cancelRequiresNote}
                canConfirmCancel={canConfirmCancel}
                isSubmitting={cancellingId === cancelEntry?.id}
                onConfirm={handleConfirmCancel}
            />

            {consolidatedModalGroup && (
                <Modal
                    isOpen={Boolean(consolidatedModalGroup)}
                    onClose={() => !isConsolidating && setConsolidatedModalGroup(null)}
                    title="Liquidação Consolidada no Caixa"
                    maxWidth="sm"
                >
                    <div className="space-y-4">
                        <div className="p-4 rounded-xl border border-slate-200 dark:border-border-dark bg-slate-50 dark:bg-white/5 space-y-2">
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-500">Cliente:</span>
                                <span className="font-bold text-slate-900 dark:text-white">{consolidatedModalGroup.clientName}</span>
                            </div>
                            <div className="flex justify-between items-center text-xs">
                                <span className="text-slate-500">Comandas a Baixar:</span>
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                    {consolidatedModalGroup.entries.filter(isSettleableComandaEntry).length} comanda(s)
                                </span>
                            </div>
                            <div className="flex justify-between items-center text-sm pt-2 border-t border-slate-200 dark:border-white/10">
                                <span className="font-bold text-slate-700 dark:text-slate-300">Valor Total a Quitar:</span>
                                <span className="font-black text-rose-600 dark:text-rose-400 text-base">
                                    {formatCurrency(consolidatedModalGroup.total)}
                                </span>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                                Forma de Pagamento Recebida
                            </label>
                            <select
                                value={consolidatedMethod}
                                onChange={(e) => setConsolidatedMethod(e.target.value as PaymentMethod)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-card-dark text-sm font-semibold text-slate-900 dark:text-white"
                            >
                                <option value="pix">PIX</option>
                                <option value="cash">Dinheiro</option>
                                <option value="debit">Cartão de Débito</option>
                                <option value="credit">Cartão de Crédito</option>
                                <option value="other">Outro</option>
                            </select>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                                Data Real do Recebimento
                            </label>
                            <input
                                type="datetime-local"
                                value={consolidatedPaymentDate}
                                onChange={(e) => setConsolidatedPaymentDate(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-card-dark text-sm font-semibold text-slate-900 dark:text-white [color-scheme:light] dark:[color-scheme:dark]"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                                Observação no Caixa (Opcional)
                            </label>
                            <input
                                type="text"
                                value={consolidatedNotes}
                                onChange={(e) => setConsolidatedNotes(e.target.value)}
                                placeholder="Ex: Quitação total de fiado no balcão"
                                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-card-dark text-sm text-slate-900 dark:text-white"
                            />
                        </div>

                        <div className="flex gap-2 pt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                className="flex-1"
                                disabled={isConsolidating}
                                onClick={() => setConsolidatedModalGroup(null)}
                            >
                                Cancelar
                            </Button>
                            <Button
                                type="button"
                                variant="primary"
                                className="flex-1"
                                disabled={isConsolidating}
                                onClick={handleConsolidatedSettlement}
                            >
                                {isConsolidating ? 'Baixando...' : 'Confirmar Baixa'}
                            </Button>
                        </div>
                    </div>
                </Modal>
            )}

            <DepositWalletModal
                isOpen={Boolean(depositWallet)}
                onClose={() => setDepositWallet(null)}
                wallet={depositWallet}
                depositAmount={depositAmount}
                onDepositAmountChange={setDepositAmount}
                isSaving={savingWalletAction}
                onConfirm={handleSaveDepositCredit}
            />

            <LimitWalletModal
                isOpen={Boolean(limitWallet)}
                onClose={() => setLimitWallet(null)}
                wallet={limitWallet}
                limitInput={limitInput}
                onLimitInputChange={setLimitInput}
                isSaving={savingWalletAction}
                onConfirm={handleSaveWalletLimit}
            />
        </div>
    );
};

export default AccountsReceivable;
