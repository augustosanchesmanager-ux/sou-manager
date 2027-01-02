import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
    ensureAppSupportsModule,
    getScopedClient,
    getSharedClient,
    requireTenantContext,
    supabase,
} from '../services/supabaseClient';
import { normalizePercentage } from '../shared/numbers/normalize';
import { getTodayDateKey, toLocalDateKey } from '../src/utils/dateTimezone';
import {
    checkoutApplicationService,
    CheckoutError,
    type FinishRequest,
    type DiscountAuditDraft,
} from '../application/checkout';
import { computeCheckoutFlags } from '../application/checkout/flags';
import { resolveMembershipContext, canApplyCredit } from '../application/chefClub';
import type { MembershipContext } from '../application/chefClub';
import {
    calculateParticipantPayout as domainCalculateParticipantPayout,
    calculateTotalPayouts as domainCalculateTotalPayouts,
} from '../domain/commission/calculate';
import { isSharedExecution as domainIsSharedExecution } from '../domain/commission/participants';
import { formatParticipantPayout as domainFormatParticipantPayout } from '../domain/commission/format';
import type { ParticipantRow } from '../domain/commission/types';
import Toast from '../components/Toast';
import Modal from '../components/ui/Modal';
import { useAuth, isManagerAccessRole } from '../context/AuthContext';
import {
    APPOINTMENT_DISCOUNT_REASON_OTHER,
    APPOINTMENT_DISCOUNT_REASON_PRESETS,
    resolveAppointmentDiscountReason,
    validateCheckoutAppointmentDiscountChange,
} from '../domain/appointment/discount';
import { settleCheckoutComanda, settleComandaSplit } from '../src/lib/finance/settlement';
import {
    buildCheckoutPaymentDateIso,
    resolveSafeCheckoutReturnPath,
} from '../src/lib/routing/checkoutReturn';
import {
    getTenantBusinessRules,
    DEFAULT_TENANT_BUSINESS_RULES,
    type TenantBusinessRules,
} from '../src/lib/finance/businessRules';
import { SplitPaymentPanel, type SplitPaymentDraft } from '../components/checkout/SplitPaymentPanel';
import {
    getComandaPaymentSummary,
    registerComandaPayment,
    type ComandaPaymentSummary,
} from '../src/lib/finance/payment';
import { usePaymentTerminals } from '../src/hooks/usePaymentTerminals';
import { supplyRepository } from '../domain/supply/repository';
import { promotionRepository } from '../domain/promotion/repository';
import { PaymentTerminalSelector, type CheckoutTerminalMethod } from '../components/checkout/PaymentTerminalSelector';
import {
    computePaymentFeeSnapshot,
    resolvePaymentTerms,
} from '../domain/paymentTerminal/paymentTerms';
import {
    CHECKOUT_SHORTCUTS,
    useCheckoutShortcuts,
} from '../src/hooks/useCheckoutShortcuts';
import type { TerminalRateMethod } from '../domain/paymentTerminal/types';
import { VoucherInput } from '../components/checkout/VoucherInput';
import type { CustomerVoucher, VoucherDiscountBearer } from '../src/types/vouchers';
import { QuickPayPresets, type QuickPayPresetType } from '../components/checkout/QuickPayPresets';
import { QuickCashCalculator } from '../components/checkout/QuickCashCalculator';
import { formatBrlCurrency } from '../src/utils/checkoutQuickPay';
import {
    playCheckoutSuccessChime,
    triggerHapticFeedback,
    isAudioFeedbackEnabled,
    setAudioFeedbackEnabled,
} from '../src/utils/feedbackSensory';
import {
    buildZeroCloseAuditNote,
    closeZeroAmountComanda,
    isManagerLikeRole,
    type ZeroCloseOrigin,
} from '../src/lib/finance/zeroClose';
import { unblockComanda, unblockComandaIfDue } from '../src/lib/finance/unblock';
import { receivesCommission, canPerformServices } from '../src/lib/staff/roles';
import {
    DISCOUNT_REASON_LABELS,
    DISCOUNT_TYPE_LABELS,
    type DiscountAuditType,
    type DiscountReasonType,
    formatDiscountAuditNote,
} from '../src/lib/finance/discountAudit';
import {
    getCatalogDisplayName,
    getCatalogDisplayDescription,
    getCatalogInternalName,
    getCatalogSearchText,
    usesCommercialName,
} from '../src/lib/catalog/display';
import { getBusinessLabels } from '../src/lib/apps/businessLabels';
import { clientRepository } from '../domain/client';
import { staffRepository } from '../domain/staff';
import { serviceRepository } from '../domain/service/repository';
import { comandaRepository } from '../domain/comanda';
import { comandaItemRepository } from '../domain/comanda/item-repository';
import { serviceExecutionParticipantRepository } from '../domain/comanda/participant-repository';
import { appointmentRepository } from '../domain/appointment';

import {
    type ExecutionRole,
    type PayoutType,
    type ClosureMode,
    type CartParticipant,
    type CartItem,
    type PendingCreditItem,
    type Client,
    type QuickOpenComanda,
    type Promotion,
    type Staff,
    type QuickProductForm,
    type QuickServiceForm,
    type CheckoutLocationState,
    type CheckoutEntryMode,
    generateIdempotencyKey,
    createInitialQuickProductForm,
    createInitialQuickServiceForm,
    toMonthInputValue,
    normalizePercentageValue,
    formatPayoutValue,
    isSharedExecution,
    getParticipantStaffId,
    getDirectSettlementBlockMessage,
    getQuickComandaClient,
    isBeforeTodayLocal,
    isCreatedAfterAppointmentDay,
    serviceCategories,
    getServiceCategoryDisplay,
} from './checkout/checkoutHelpers';

const Checkout: React.FC = () => {
    const { id: routeComandaId } = useParams<{ id: string }>();
    const location = useLocation();
    const navigate = useNavigate();
    const { appSlug, schema, tenantId, user, accessRole, canAccessSuperAdmin } = useAuth();
    const businessLabels = getBusinessLabels(appSlug);
    const isEsteticaApp = appSlug === 'estetica';
    const serviceLabel = businessLabels.service;
    const servicePluralLabel = businessLabels.servicePlural;
    const serviceLabelLower = serviceLabel.toLowerCase();
    const servicePluralLabelLower = servicePluralLabel.toLowerCase();
    const orderLabel = businessLabels.order;
    const orderLabelLower = orderLabel.toLowerCase();
    const orderPluralLabel = businessLabels.orderPlural;
    const professionalLabel = businessLabels.professional;
    const professionalLabelLower = professionalLabel.toLowerCase();
    const checkoutState = (location.state as CheckoutLocationState | null) || null;
    const searchParams = new URLSearchParams(location.search);
    const comandaId = routeComandaId || searchParams.get('comandaId') || undefined;
    const requestedMode = searchParams.get('mode');
    const checkoutEntryMode: CheckoutEntryMode = comandaId
        ? 'edit_comanda'
        : checkoutState?.fromAppointment || requestedMode === 'comanda'
            ? 'open_comanda'
            : 'pdv';
    const internalSettlementTitle = checkoutEntryMode === 'edit_comanda'
        ? 'Fechamento de Comanda'
        : checkoutEntryMode === 'open_comanda'
            ? 'Abrir Comanda'
            : 'Checkout / PDV';
    const checkoutCopy = React.useMemo(() => checkoutEntryMode === 'edit_comanda'
        ? {
            title: isEsteticaApp ? businessLabels.checkout : 'Fechamento de Comanda',
            subtitle: isEsteticaApp ? 'Revise os itens do atendimento, confira valores e conclua a finalização.' : 'Revise os itens, ajuste o consumo e conclua a cobrança.',
            orderLabel: isEsteticaApp ? orderLabel : 'Comanda',
            clientRequiredError: `Selecione o cliente vinculado ${isEsteticaApp ? 'a este atendimento' : 'a esta comanda'}.`,
            clientEmptyTitle: isEsteticaApp ? 'Cliente do atendimento' : 'Cliente da comanda',
            clientEmptyHelper: `Selecione o cliente responsável ${isEsteticaApp ? 'por este atendimento' : 'por esta comanda'}.`,
            itemSectionTitle: isEsteticaApp ? `Itens do ${orderLabelLower}` : 'Itens da Comanda',
            actionToggleLabel: isEsteticaApp ? `Ação do ${orderLabelLower}` : 'Ação da comanda',
            primaryPaidLabel: isEsteticaApp ? 'Finalizar agora' : 'Fechar agora',
            primaryOpenLabel: isEsteticaApp ? 'Manter aberto' : 'Manter aberta',
            successPaid: isEsteticaApp ? 'Atendimento finalizado com sucesso!' : 'Comanda fechada com sucesso!',
            successOpen: isEsteticaApp ? 'Atendimento atualizado e mantido em aberto!' : 'Comanda atualizada e mantida em aberto!',
            emptyCartMessage: isEsteticaApp ? `Nenhum item lançado no ${orderLabelLower}` : 'Nenhum item lançado na comanda',
            itemRequiredError: `Adicione pelo menos um item antes de finalizar ${isEsteticaApp ? `o ${orderLabelLower}` : 'a comanda'}.`,
            finalButtonPaidLabel: isEsteticaApp ? 'Finalizar atendimento' : 'Confirmar e fechar',
            finalButtonOpenLabel: isEsteticaApp ? 'Atualizar e manter aberto' : 'Atualizar e manter aberta',
            summaryTitle: isEsteticaApp ? `Resumo do ${orderLabelLower}` : 'Resumo da cobrança',
            redirectPath: '/comandas',
        }
        : checkoutEntryMode === 'open_comanda'
            ? {
                title: isEsteticaApp ? 'Abrir atendimento' : 'Abrir Comanda',
                subtitle: isEsteticaApp ? 'Inicie o atendimento operacional para acompanhar procedimentos, produtos e pagamento.' : 'Inicie uma comanda operacional para acompanhar consumo e fechar depois.',
                orderLabel: isEsteticaApp ? `Novo ${orderLabelLower}` : 'Nova comanda',
                clientRequiredError: `Selecione o cliente antes de abrir ${isEsteticaApp ? `o ${orderLabelLower}` : 'a comanda'}.`,
                clientEmptyTitle: isEsteticaApp ? 'Cliente do atendimento' : 'Cliente da comanda',
                clientEmptyHelper: `Obrigatório para abrir ${isEsteticaApp ? `o ${orderLabelLower}` : 'a comanda'}.`,
                itemSectionTitle: isEsteticaApp ? `Itens iniciais do ${orderLabelLower}` : 'Itens iniciais da Comanda',
                actionToggleLabel: isEsteticaApp ? `Destino do ${orderLabelLower}` : 'Destino da comanda',
                primaryPaidLabel: isEsteticaApp ? 'Finalizar agora' : 'Fechar agora',
                primaryOpenLabel: isEsteticaApp ? 'Salvar aberto' : 'Salvar aberta',
                successPaid: isEsteticaApp ? 'Atendimento finalizado com sucesso!' : 'Comanda fechada com sucesso!',
                successOpen: isEsteticaApp ? 'Atendimento aberto com sucesso!' : 'Comanda aberta com sucesso!',
                emptyCartMessage: isEsteticaApp ? `Adicione os primeiros itens para abrir o ${orderLabelLower}` : 'Adicione os primeiros itens para abrir a comanda',
                itemRequiredError: `Adicione pelo menos um item antes de salvar ${isEsteticaApp ? `o ${orderLabelLower}` : 'a comanda'}.`,
                finalButtonPaidLabel: isEsteticaApp ? 'Abrir e finalizar agora' : 'Abrir e fechar agora',
                finalButtonOpenLabel: isEsteticaApp ? 'Abrir atendimento' : 'Abrir comanda',
                summaryTitle: isEsteticaApp ? `Resumo do ${orderLabelLower}` : 'Resumo da comanda',
                redirectPath: '/comandas',
            }
            : {
                title: isEsteticaApp ? businessLabels.checkout : 'Checkout / PDV',
                subtitle: isEsteticaApp ? `Lance ${servicePluralLabelLower} e produtos para finalizar o atendimento ou mantê-lo em aberto.` : 'Lance produtos e serviços para uma venda imediata no caixa ou mantenha uma comanda aberta.',
                orderLabel: isEsteticaApp ? orderLabel : 'Operação',
                clientRequiredError: `Selecione um cliente para concluir ${isEsteticaApp ? `o ${orderLabelLower}` : 'a operação'}.`,
                clientEmptyTitle: 'Cliente não selecionado',
                clientEmptyHelper: `Obrigatório para concluir ${isEsteticaApp ? `o ${orderLabelLower}` : 'a operação'} no fluxo atual.`,
                itemSectionTitle: isEsteticaApp ? `Itens do ${orderLabelLower}` : 'Itens da Operação',
                actionToggleLabel: isEsteticaApp ? `Ação do ${orderLabelLower}` : 'Ação da operação',
                primaryPaidLabel: isEsteticaApp ? 'Finalizar atendimento' : 'Concluir venda',
                primaryOpenLabel: isEsteticaApp ? 'Manter atendimento aberto' : 'Manter aberta',
                successPaid: isEsteticaApp ? 'Atendimento finalizado com sucesso!' : 'Venda realizada com sucesso!',
                successOpen: isEsteticaApp ? 'Atendimento mantido em aberto!' : 'Operação mantida em aberto!',
                emptyCartMessage: isEsteticaApp ? `Nenhum item lançado no ${orderLabelLower}` : 'Nenhum item lançado na operação',
                itemRequiredError: `Adicione pelo menos um item antes de concluir ${isEsteticaApp ? `o ${orderLabelLower}` : 'a operação'}.`,
                finalButtonPaidLabel: isEsteticaApp ? 'Finalizar atendimento' : 'Concluir venda',
                finalButtonOpenLabel: isEsteticaApp ? 'Manter atendimento aberto' : 'Manter aberta',
                summaryTitle: isEsteticaApp ? `Resumo do ${orderLabelLower}` : 'Resumo financeiro',
                redirectPath: '/checkout?mode=pdv',
            },
        [checkoutEntryMode, isEsteticaApp, businessLabels, orderLabel, orderLabelLower, servicePluralLabelLower]);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

    // State
    const [selectedClient, setSelectedClient] = useState<Client | null>(null);
    const [cart, setCart] = useState<CartItem[]>([]);
    const [paymentStatus, setPaymentStatus] = useState<'paid' | 'pending'>('paid');
    const [paymentMethod, setPaymentMethod] = useState<'credit' | 'debit' | 'credit_installment' | 'cash' | 'pix' | 'payment_link' | 'other'>('credit');
    const [paymentDescription, setPaymentDescription] = useState<string>('');
    const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
    const [paymentDateInput, setPaymentDateInput] = useState('');
    const [retroactivePin, setRetroactivePin] = useState('');
    // ADR-059: Split Payment (múltiplas formas) + Regras de Negócio do tenant
    const [tenantRules, setTenantRules] = useState<TenantBusinessRules>(DEFAULT_TENANT_BUSINESS_RULES);
    const [isSplitMode, setIsSplitMode] = useState(false);
    const [splitPayments, setSplitPayments] = useState<SplitPaymentDraft[]>([]);
    // P7: registro de pagamento parcial/antecipado (comanda_payments)
    const [loadedComandaStatus, setLoadedComandaStatus] = useState<string | null>(null);
    const [isUnlockModalOpen, setIsUnlockModalOpen] = useState(false);
    const [unlockReason, setUnlockReason] = useState('');
    const [isUnlockingComanda, setIsUnlockingComanda] = useState(false);
    const [paymentSummary, setPaymentSummary] = useState<ComandaPaymentSummary | null>(null);
    const [paymentSummaryLoading, setPaymentSummaryLoading] = useState(false);
    const [isRegisterPaymentModalOpen, setIsRegisterPaymentModalOpen] = useState(false);
    const [registerPaymentType, setRegisterPaymentType] = useState<'anticipado' | 'parcial'>('parcial');
    const [registerAmount, setRegisterAmount] = useState('');
    const [registerPaymentMethod, setRegisterPaymentMethod] = useState<'credit' | 'debit' | 'credit_installment' | 'cash' | 'pix' | 'payment_link' | 'other'>('credit');
    const [registerPaymentDescription, setRegisterPaymentDescription] = useState('');
    const [registerMotivo, setRegisterMotivo] = useState('');
    const [isRegisteringPayment, setIsRegisteringPayment] = useState(false);

    // F-10 / ADR-036: Terminais de pagamento e taxas (PDV Avançado)
    const { terminals, defaultTerminal } = usePaymentTerminals();
    const [selectedTerminalId, setSelectedTerminalId] = useState<string | null>(null);
    const [registerTerminalId, setRegisterTerminalId] = useState<string | null>(null);

    // Pré-seleção inteligente do terminal padrão (1 clique)
    useEffect(() => {
        if (defaultTerminal && !selectedTerminalId) {
            setSelectedTerminalId(defaultTerminal.id);
        }
        if (defaultTerminal && !registerTerminalId) {
            setRegisterTerminalId(defaultTerminal.id);
        }
    }, [defaultTerminal, selectedTerminalId, registerTerminalId]);
    const [closureMode, setClosureMode] = useState<ClosureMode>('standard');
    const [closureNote, setClosureNote] = useState('');
    const [legacyReferenceMonth, setLegacyReferenceMonth] = useState('');
    const [zeroCloseOrigin, setZeroCloseOrigin] = useState<ZeroCloseOrigin>('club_credit');
    const [zeroCloseReason, setZeroCloseReason] = useState('');
    const [zeroClosePin, setZeroClosePin] = useState('');
    const [discount, setDiscount] = useState<string>('0');
    const [appliedVoucher, setAppliedVoucher] = useState<CustomerVoucher | null>(null);
    const [discountType, setDiscountType] = useState<DiscountAuditType>('barber_discount');
    const [discountReasonType, setDiscountReasonType] = useState<DiscountReasonType>('fidelizacao');
    const [discountReasonNote, setDiscountReasonNote] = useState('');
    const [discountResponsibleStaffId, setDiscountResponsibleStaffId] = useState('');
    const [appointmentDiscountInfo, setAppointmentDiscountInfo] = useState<{
        origin: 'appointment' | 'checkout' | null;
        reason: string | null;
        appliedBy: string | null;
        appliedAt: string | null;
        initialDiscount: number;
    } | null>(null);
    const [appointmentDiscountAdjustmentPreset, setAppointmentDiscountAdjustmentPreset] = useState('');
    const [appointmentDiscountAdjustmentDetail, setAppointmentDiscountAdjustmentDetail] = useState('');
    const resolvedAppointmentDiscountAdjustmentReason = resolveAppointmentDiscountReason(
        appointmentDiscountAdjustmentPreset,
        appointmentDiscountAdjustmentDetail,
    );
    const canManageAppointmentDiscount = isManagerAccessRole(accessRole);
    const [isClientModalOpen, setIsClientModalOpen] = useState(false);
    const [isItemModalOpen, setIsItemModalOpen] = useState(false);
    const [isSharedExecutionModalOpen, setIsSharedExecutionModalOpen] = useState(false);
    const [sharedExecutionItemId, setSharedExecutionItemId] = useState<string | null>(null);
    const [isQuickProductModalOpen, setIsQuickProductModalOpen] = useState(false);
    const [isQuickServiceModalOpen, setIsQuickServiceModalOpen] = useState(false);
    const [itemModalTab, setItemModalTab] = useState<'services' | 'products'>('services');
    const [searchTerm, setSearchTerm] = useState('');
    const [pendingCreditItem, setPendingCreditItem] = useState<PendingCreditItem | null>(null);
    const [quickProductForm, setQuickProductForm] = useState<QuickProductForm>(createInitialQuickProductForm);
    const [quickServiceForm, setQuickServiceForm] = useState<QuickServiceForm>(createInitialQuickServiceForm);
    const [isSavingQuickProduct, setIsSavingQuickProduct] = useState(false);
    const [isSavingQuickService, setIsSavingQuickService] = useState(false);

    // Duplicate comanda guard
    const [duplicateComanda, setDuplicateComanda] = useState<{ id: string; created_at: string } | null>(null);
    const [pendingClient, setPendingClient] = useState<Client | null>(null);
    const [showDuplicateModal, setShowDuplicateModal] = useState(false);
    const [isOpenComandaModalOpen, setIsOpenComandaModalOpen] = useState(false);
    const [openComandaSearchTerm, setOpenComandaSearchTerm] = useState('');
    const [quickOpenComandas, setQuickOpenComandas] = useState<QuickOpenComanda[]>([]);
    const [loadingQuickOpenComandas, setLoadingQuickOpenComandas] = useState(false);
    const [quickOpenComandaError, setQuickOpenComandaError] = useState<string | null>(null);

    // DB Data
    const [clients, setClients] = useState<Client[]>([]);
    const [staff, setStaff] = useState<Staff[]>([]);
    const [services, setServices] = useState<any[]>([]);
    const [products, setProducts] = useState<any[]>([]);
    const [activePromotions, setActivePromotions] = useState<Promotion[]>([]);
    const [checkoutBenefits, setCheckoutBenefits] = useState<MembershipContext | null>(null);
    const [pendingClubContext, setPendingClubContext] = useState<MembershipContext | null>(null);
    const [clubExceptionReason, setClubExceptionReason] = useState('');
    const [clubExceptionAuthorized, setClubExceptionAuthorized] = useState(false);

    const applyMembershipContext = React.useCallback((ctx: MembershipContext) => {
        setClubExceptionAuthorized(false);
        setClubExceptionReason('');
        if (ctx.hasMembership) {
            setCheckoutBenefits(ctx);
            setPendingClubContext(null);
            return;
        }
        setCheckoutBenefits(null);
        setPendingClubContext(ctx.paymentPending ? ctx : null);
    }, []);
    const [relatedAppointmentId, setRelatedAppointmentId] = useState<string | null>(checkoutState?.appointmentId || null);
    const [loading, setLoading] = useState(true);
    const finishLockRef = React.useRef(false);
    const registerPaymentLockRef = React.useRef(false);
    const unlockComandaLockRef = React.useRef(false);
    const comandaRequestKeyRef = React.useRef(generateIdempotencyKey('comanda'));
    const supportsOpenComandaState = true;
    const incomeCategory = checkoutEntryMode === 'pdv'
        ? 'Venda de Balcao'
        : checkoutEntryMode === 'open_comanda'
            ? 'Fechamento de Comanda'
            : 'Fechamento de Atendimento';
    const roundMoney = (val: number): number => Math.round((val + Number.EPSILON) * 100) / 100;
    const subtotal = React.useMemo(
        () => roundMoney(cart.reduce((acc, item) => acc + (item.price * item.quantity), 0)),
        [cart]
    );
    const discountValue = React.useMemo(() => roundMoney(parseFloat(discount) || 0), [discount]);
    const total = React.useMemo(() => roundMoney(Math.max(0, subtotal - discountValue)), [subtotal, discountValue]);
    const remainingToPay = React.useMemo(
        () => Math.max(0, roundMoney(total - (paymentSummary?.totalPaid || 0))),
        [total, paymentSummary?.totalPaid],
    );

    // ADR-059: carrega regras de negócio do tenant (allow_split_payment, etc.)
    useEffect(() => {
        if (!tenantId) return;
        let cancelled = false;
        void getTenantBusinessRules({ tenantId, supabase: getSharedClient() })
            .then((rules) => {
                if (!cancelled) setTenantRules(rules);
            })
            .catch(() => {
                // fallback seguro para DEFAULT_TENANT_BUSINESS_RULES
            });
        return () => {
            cancelled = true;
        };
    }, [tenantId]);
    const assignedStaffIds = useMemo(
        () => Array.from(new Set(cart.map(item => item.staff_id).filter(Boolean))) as string[],
        [cart],
    );
    const finishButtonRef = React.useRef<HTMLButtonElement | null>(null);
    const [cashTendered, setCashTendered] = useState<number>(0);
    const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isAudioFeedbackEnabled());

    const toggleSound = useCallback(() => {
        const nextState = !soundEnabled;
        setSoundEnabled(nextState);
        setAudioFeedbackEnabled(nextState);
        if (nextState) {
            playCheckoutSuccessChime();
        }
    }, [soundEnabled]);

    // Frente 1.D: Atualiza o valor em dinheiro entregue ao selecionar dinheiro ou alterar saldo restante
    useEffect(() => {
        if (paymentMethod === 'cash') {
            if (cashTendered === 0 || cashTendered < remainingToPay) {
                setCashTendered(remainingToPay);
            }
        }
    }, [paymentMethod, remainingToPay]);

    // Frente 1.D: Seleção em 1 toque de presets rápidos de pagamento com auto-focus consciente
    const handleSelectQuickPreset = useCallback((preset: QuickPayPresetType) => {
        setPaymentStatus('paid');
        if (preset === 'pix') {
            setPaymentMethod('pix');
        } else if (preset === 'cash_exact') {
            setPaymentMethod('cash');
            setCashTendered(remainingToPay);
        } else if (preset === 'debit') {
            setPaymentMethod('debit');
            if (!selectedTerminalId && terminals.length > 0) {
                setSelectedTerminalId(terminals[0].id);
            }
        } else if (preset === 'credit') {
            setPaymentMethod('credit');
            if (!selectedTerminalId && terminals.length > 0) {
                setSelectedTerminalId(terminals[0].id);
            }
        }

        // Foco imediato no botão de conclusão para confirmação em 2 passos rápidos (Enter ou clique)
        setTimeout(() => {
            finishButtonRef.current?.focus();
        }, 50);
    }, [total, selectedTerminalId, terminals]);
    const serviceStaff = useMemo(
        () => staff.filter(canPerformServices),
        [staff],
    );
    const assignedCommissionStaff = useMemo(
        () => staff.filter(pro => assignedStaffIds.includes(pro.id) && receivesCommission(pro)),
        [assignedStaffIds, staff],
    );
    const discountStaffOptions = assignedCommissionStaff.length > 0
        ? assignedCommissionStaff
        : staff.filter(pro => receivesCommission(pro));
    const discountResponsibleStaff = staff.find(pro => pro.id === discountResponsibleStaffId) || null;
    const visibleDiscountTypeLabels = React.useMemo<Record<DiscountAuditType, string>>(() => isEsteticaApp
        ? {
            ...DISCOUNT_TYPE_LABELS,
            barber_discount: `Desconto do ${professionalLabelLower}`,
            barbershop_discount: 'Desconto da unidade',
        }
        : DISCOUNT_TYPE_LABELS,
        [isEsteticaApp, professionalLabelLower]);
    const shouldCollectDiscountAudit = discountValue > 0;
    const creditItems = React.useMemo(() => cart.filter(item => item.usedCredit && item.type === 'service' && item.service_id), [cart]);
    const canCloseWithAdministrativeOrigin = isManagerLikeRole(accessRole, canAccessSuperAdmin);
    const safeReturnPath = React.useMemo(
        () => resolveSafeCheckoutReturnPath(searchParams.get('returnTo'), checkoutCopy.redirectPath),
        [location.search, checkoutCopy.redirectPath],
    );
    const hasCustomReturnPath = safeReturnPath !== checkoutCopy.redirectPath;
    const parsedPaymentDate = React.useMemo(
        () => buildCheckoutPaymentDateIso(paymentDateInput),
        [paymentDateInput],
    );
    // P7: apenas edição de comanda existente com status pagável e papel recepção/gestão
    const canRegisterComandaPayment = checkoutEntryMode === 'edit_comanda'
        && !!comandaId
        && !!loadedComandaStatus
        && loadedComandaStatus !== 'paid'
        && loadedComandaStatus !== 'cancelled'
        && (accessRole === 'receptionist' || isManagerLikeRole(accessRole, canAccessSuperAdmin));

    const checkoutFlags = React.useMemo(() => computeCheckoutFlags({
        paymentStatus,
        total,
        creditItemCount: creditItems.length,
        isClubMember: Boolean(checkoutBenefits),
        closureMode,
        zeroCloseOrigin,
        canCloseWithAdministrativeOrigin,
    }), [paymentStatus, total, creditItems.length, checkoutBenefits, closureMode, zeroCloseOrigin, canCloseWithAdministrativeOrigin]);

    const {
        isZeroPaidCheckout,
        canCloseWithClubCredit,
        isLegacyClubSettlement,
        shouldShowPaymentMethod,
        shouldSettleZeroWithAudit,
        shouldApplyFinancialEffects,
        shouldDeductMembershipCredits,
    } = checkoutFlags;

    const resetComandaRequestKey = () => {
        comandaRequestKeyRef.current = generateIdempotencyKey('comanda');
    };

    const resetOperationalState = useCallback(() => {
        if (comandaId) return;

        setSelectedClient(null);
        setCart([]);
        setDiscount('0');
        setDiscountType('barber_discount');
        setDiscountReasonType('fidelizacao');
        setDiscountReasonNote('');
        setDiscountResponsibleStaffId('');
        setAppointmentDiscountInfo(null);
        setAppointmentDiscountAdjustmentPreset('');
        setAppointmentDiscountAdjustmentDetail('');
        setPaymentMethod('credit');
        setPaymentDescription('');
        setCashTendered(0);
        setClosureMode('standard');
        setClosureNote('');
        setLegacyReferenceMonth('');
        setZeroCloseOrigin('club_credit');
        setZeroCloseReason('');
        setZeroClosePin('');
        setCheckoutBenefits(null);
        setDuplicateComanda(null);
        setPendingClient(null);
        setShowDuplicateModal(false);
        setSearchTerm('');
        setRelatedAppointmentId(null);
        setPaymentStatus(checkoutEntryMode === 'open_comanda' ? 'pending' : 'paid');
        resetComandaRequestKey();
    }, [checkoutEntryMode, comandaId]);

    // ─── ChefClub: replaced by resolveMembershipContext ─────────

    // Fetch initial data
    const fetchData = useCallback(async () => {
        if (!tenantId) {
            setClients([]);
            setStaff([]);
            setServices([]);
            setProducts([]);
            setActivePromotions([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const currentAppSlug = ensureAppSupportsModule(appSlug, 'checkout', ['barber']);
            const { tenantId: resolvedTenantId } = requireTenantContext({
                tenantId,
                appSlug: currentAppSlug,
                schema,
                table: 'comandas',
                operation: 'load checkout data',
            });
            const [clientsData, staffData, servicesData, productsData, promoData] = await Promise.all([
                clientRepository.list(resolvedTenantId),
                staffRepository.list(resolvedTenantId).then((rows) => rows.filter((s) => s.status === 'active')),
                serviceRepository.listFull(resolvedTenantId).then((rows) => rows.filter((s: any) => s.active !== false)),
                supplyRepository.listActiveProducts(resolvedTenantId),
                promotionRepository.listActive(resolvedTenantId),
            ]);

            setClients(clientsData as Client[]);
            setStaff(staffData as Staff[]);
            setServices(servicesData || []);
            setProducts(productsData || []);

            const todayKey = getTodayDateKey();
            const validPromos = (promoData || []).filter((p: any) => {
                const startKey = p.start_date ? toLocalDateKey(p.start_date) : '';
                const endKey = p.end_date ? toLocalDateKey(p.end_date) : '';
                if (!startKey || !endKey) return false;
                return todayKey >= startKey && todayKey <= endKey;
            });
            setActivePromotions(validPromos);

            if (comandaId) {
                const comanda = await comandaRepository.getDetail(
                    comandaId,
                    resolvedTenantId,
                    accessRole === 'barber' && user?.id ? { staffId: user.id } : undefined,
                );

                if (comanda) {
                    const [selectedClientData, comandaItems] = await Promise.all([
                        comanda.client_id
                            ? clientRepository.get(comanda.client_id, resolvedTenantId)
                            : Promise.resolve(null),
                        comandaItemRepository.list(comanda.id, resolvedTenantId),
                    ]);

                    let resolvedStatus = comanda.status || null;
                    if (comanda.status === 'blocked' && comanda.appointment_id) {
                        try {
                            const linkedAppointment = await appointmentRepository.get(
                                comanda.appointment_id,
                                resolvedTenantId,
                                'barber',
                            );

                            const unblockResult = await unblockComandaIfDue({
                                tenantId: resolvedTenantId,
                                comandaId: comanda.id,
                                status: comanda.status,
                                appointmentStartTime: linkedAppointment?.start_time || null,
                                supabase: getScopedClient('barber'),
                            });
                            if (unblockResult.unblocked) {
                                resolvedStatus = 'open';
                            }
                        } catch (unblockError) {
                            console.warn('[Checkout] Falha ao auto-desbloquear comanda:', unblockError);
                        }
                    }

                    setSelectedClient(selectedClientData || null);
                    setPaymentStatus(resolvedStatus === 'paid' ? 'paid' : 'pending');
                    setLoadedComandaStatus(resolvedStatus);
                    setPaymentMethod(comanda.payment_method || 'credit');
                    const loadedDiscount = Number(comanda.discount || 0);
                    setDiscount(String(loadedDiscount));
                    if (comanda.discount_origin === 'appointment' && loadedDiscount > 0) {
                        setAppointmentDiscountInfo({
                            origin: 'appointment',
                            reason: comanda.discount_reason || null,
                            appliedBy: comanda.discount_applied_by || null,
                            appliedAt: comanda.discount_applied_at || null,
                            initialDiscount: roundMoney(loadedDiscount),
                        });
                        setDiscountReasonNote(comanda.discount_reason || '');
                    } else {
                        setAppointmentDiscountInfo(null);
                    }
                    setAppointmentDiscountAdjustmentPreset('');
                    setAppointmentDiscountAdjustmentDetail('');
                    setClosureMode(comanda.closure_mode === 'legacy_membership' ? 'legacy_membership' : 'standard');
                    setClosureNote(comanda.closure_note || '');
                    setLegacyReferenceMonth(toMonthInputValue(comanda.legacy_reference_month));
                    setRelatedAppointmentId(comanda.appointment_id || null);

                    const itemIds = (comandaItems || []).map((item: any) => item.id);
                    const participantRows = itemIds.length > 0
                        ? await serviceExecutionParticipantRepository.listByComandaItemIds(itemIds, resolvedTenantId)
                        : [];

                    const participantProfessionalIds = Array.from(new Set(
                        ((participantRows || []) as any[])
                            .map(getParticipantStaffId)
                            .filter(Boolean),
                    ));
                    const participantStaffRows = participantProfessionalIds.length > 0
                        ? (await staffRepository.list(resolvedTenantId)).filter((professional) =>
                            participantProfessionalIds.includes(professional.id),
                        )
                        : [];
                    const participantStaffById = participantStaffRows.reduce((acc, professional) => {
                        acc[professional.id] = professional.name;
                        return acc;
                    }, {} as Record<string, string>);
                    const participantsByItemId = ((participantRows || []) as any[]).reduce((acc, participant) => {
                        if (!acc[participant.comanda_item_id]) acc[participant.comanda_item_id] = [];
                        const professionalId = getParticipantStaffId(participant);
                        acc[participant.comanda_item_id].push({
                            id: participant.id,
                            professional_id: professionalId,
                            professional_name: participantStaffById[professionalId],
                            role: participant.role,
                            payout_type: participant.payout_type,
                            payout_value: Number(participant.payout_value || 0),
                            affects_revenue: participant.affects_revenue !== false,
                            affects_commission: participant.affects_commission !== false,
                        });
                        return acc;
                    }, {} as Record<string, CartParticipant[]>);

                    const mappedItems: CartItem[] = (comandaItems || []).map((item: any) => ({
                        id: item.id,
                        dbId: item.id,
                        type: item.service_id ? 'service' : 'product',
                        name: item.product_name,
                        price: item.unit_price,
                        quantity: item.quantity,
                        service_id: item.service_id,
                        product_id: item.product_id,
                        staff_id: item.staff_id,
                        execution_participants: participantsByItemId[item.id] || undefined,
                    }));
                    setCart(mappedItems);

                    if (selectedClientData?.id) {
                        const ctx = await resolveMembershipContext(resolvedTenantId, selectedClientData.id);
                        applyMembershipContext(ctx);
                    } else {
                        setCheckoutBenefits(null);
                        setPendingClubContext(null);
                    }
                }
            }
        } catch (error) {
            console.error('Error loading checkout data:', error);
            setToast({ message: isEsteticaApp ? 'Erro ao carregar dados da finalização.' : 'Erro ao carregar dados do checkout.', type: 'error' });
            setClients([]);
            setStaff([]);
            setServices([]);
            setProducts([]);
            setActivePromotions([]);
        }
        setLoading(false);
    }, [accessRole, appSlug, comandaId, isEsteticaApp, schema, tenantId, user?.id]);

    const prevComandaIdRef = React.useRef<string | undefined>(comandaId);

    useEffect(() => {
        if (prevComandaIdRef.current !== comandaId) {
            prevComandaIdRef.current = comandaId;
            setLoadedComandaStatus(null);
            setPaymentSummary(null);
            setIsSplitMode(false);
            setSplitPayments([]);
            if (!comandaId && !checkoutState?.fromAppointment) {
                resetOperationalState();
            }
        }
    }, [checkoutState?.fromAppointment, comandaId, resetOperationalState]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    useEffect(() => {
        if (!canRegisterComandaPayment || !comandaId || !tenantId) {
            setPaymentSummary(null);
            return;
        }
        let cancelled = false;
        setPaymentSummaryLoading(true);
        getComandaPaymentSummary({
            tenantId,
            comandaId,
            supabase: getScopedClient('barber'),
        })
            .then((summary) => {
                if (!cancelled) setPaymentSummary(summary);
            })
            .catch((err) => {
                console.error('[checkout][p7] Falha ao carregar resumo de pagamentos:', err);
                if (!cancelled) setPaymentSummary(null);
            })
            .finally(() => {
                if (!cancelled) setPaymentSummaryLoading(false);
            });
        return () => { cancelled = true; };
    }, [canRegisterComandaPayment, comandaId, tenantId]);

    useEffect(() => {
        if (comandaId) return;
        setPaymentStatus(checkoutEntryMode === 'open_comanda' ? 'pending' : 'paid');
    }, [checkoutEntryMode, comandaId]);

    useEffect(() => {
        if (comandaId || checkoutBenefits || clubExceptionAuthorized || closureMode !== 'legacy_membership') return;
        setClosureMode('standard');
        setClosureNote('');
        setLegacyReferenceMonth('');
    }, [checkoutBenefits, closureMode, clubExceptionAuthorized, comandaId]);

    useEffect(() => {
        if (!shouldCollectDiscountAudit || discountType !== 'barber_discount') return;
        if (discountResponsibleStaffId) return;
        if (assignedCommissionStaff.length === 1) {
            setDiscountResponsibleStaffId(assignedCommissionStaff[0].id);
        }
    }, [assignedCommissionStaff, discountResponsibleStaffId, discountType, shouldCollectDiscountAudit]);

    useEffect(() => {
        if (comandaId || !checkoutState?.fromAppointment || loading) return;

        if (checkoutState.appointmentId) {
            setRelatedAppointmentId(checkoutState.appointmentId);
        }

        if (!selectedClient) {
            const matchedClient =
                clients.find((client) => client.id === checkoutState.clientId) ||
                clients.find((client) =>
                    (checkoutState.clientName && client.name.toLowerCase() === checkoutState.clientName.toLowerCase())
                ) ||
                null;

            if (matchedClient) {
                setSelectedClient(matchedClient);
            }
        }

        if (cart.length === 0 && checkoutState.serviceName) {
            const matchedService = services.find((service) =>
                service.name === checkoutState.serviceName ||
                getCatalogDisplayName(service) === checkoutState.serviceName
            );

            if (matchedService) {
                const finalPrice = typeof checkoutState.price === 'number' && checkoutState.price > 0
                    ? checkoutState.price
                    : calculateItemPrice(matchedService, 'service');

                setCart([{
                    id: Math.random().toString(36).substr(2, 9),
                    type: 'service',
                    name: getCatalogDisplayName(matchedService),
                    internal_name: getCatalogInternalName(matchedService),
                    display_name: getCatalogDisplayName(matchedService),
                    description: matchedService.description || '',
                    price: finalPrice,
                    quantity: 1,
                    service_id: matchedService.id,
                    staff_id: checkoutState.staffId || '',
                }]);
            }
        }
    }, [
        cart.length,
        checkoutState,
        clients,
        comandaId,
        loading,
        selectedClient,
        services,
    ]);

    // Calculations
    const appliedCreditsCount = React.useMemo(() => cart.filter(item => item.usedCredit).length, [cart]);

    // Duplicate client check
    const handleSelectClient = async (client: Client) => {
        setIsClientModalOpen(false);
        if (!tenantId) {
            setToast({ message: 'Tenant inválido para selecionar cliente.', type: 'error' });
            finishLockRef.current = false;
            return;
        }

        try {
            const currentAppSlug = ensureAppSupportsModule(appSlug, 'checkout', ['barber']);
            const { tenantId: resolvedTenantId } = requireTenantContext({
                tenantId,
                appSlug: currentAppSlug,
                schema,
                table: 'comandas',
                operation: 'select checkout client',
            });

            if (!comandaId && supportsOpenComandaState) {
                const clientComandas = await comandaRepository.getByClient(client.id, resolvedTenantId, undefined, 'barber');
                const openComandas = clientComandas
                    .filter((c) => c.status === 'open' || c.status === 'blocked')
                    .slice(0, 1);

                if (openComandas.length > 0) {
                    const existingComanda = openComandas[0];
                    if (existingComanda.status === 'blocked') {
                        setToast({ message: `Este cliente já tem ${isEsteticaApp ? 'um atendimento bloqueado' : 'uma comanda bloqueada'} para este dia.`, type: 'error' });
                        setPendingClient(null);
                        return;
                    }
                    setPendingClient(client);
                    setDuplicateComanda({
                        id: existingComanda.id,
                        created_at: existingComanda.created_at,
                    });
                    setShowDuplicateModal(true);
                    return;
                }
            }

            const targetClient = pendingClient || client;
            setSelectedClient(targetClient);
            const ctx = await resolveMembershipContext(resolvedTenantId, targetClient.id);
            applyMembershipContext(ctx);
        } catch (error) {
            console.error('Error selecting checkout client:', error);
            setToast({ message: 'Erro ao carregar dados do cliente.', type: 'error' });
        }
    };

    const handleConfirmDuplicate = async () => {
        // User chose to proceed anyway
        if (pendingClient) {
            setSelectedClient(pendingClient);
            if (tenantId) {
                try {
                    const currentAppSlug = ensureAppSupportsModule(appSlug, 'checkout', ['barber']);
                    const { tenantId: resolvedTenantId } = requireTenantContext({
                        tenantId,
                        appSlug: currentAppSlug,
                        schema,
                        table: 'comandas',
                        operation: 'confirm duplicate checkout client',
                    });
                    const ctx = await resolveMembershipContext(resolvedTenantId, pendingClient.id);
                    applyMembershipContext(ctx);
                } catch (error) {
                    console.error('Error loading duplicate client club info:', error);
                    setToast({ message: isEsteticaApp ? 'Cliente selecionado, mas não foi possível carregar créditos disponíveis.' : 'Cliente selecionado, mas não foi possível carregar créditos do Clube.', type: 'info' });
                }
            }
        }
        setShowDuplicateModal(false);
        setDuplicateComanda(null);
        setPendingClient(null);
    };

    const handleGoToExisting = () => {
        setShowDuplicateModal(false);
        setDuplicateComanda(null);
        setPendingClient(null);
        if (duplicateComanda) navigate(`/checkout/${duplicateComanda.id}`);
    };

    const fetchQuickOpenComandas = useCallback(async () => {
        if (!tenantId) {
            setQuickOpenComandaError(`Tenant inválido para buscar ${isEsteticaApp ? orderPluralLabel.toLowerCase() : 'comandas'} abertas.`);
            return;
        }

        setLoadingQuickOpenComandas(true);
        setQuickOpenComandaError(null);
        try {
            const currentAppSlug = ensureAppSupportsModule(appSlug, 'checkout', ['barber']);
            const { tenantId: resolvedTenantId } = requireTenantContext({
                tenantId,
                appSlug: currentAppSlug,
                schema,
                table: 'comandas',
                operation: 'quick search open comandas',
            });
            const staffFilter = accessRole === 'barber' && user?.id ? user.id : undefined;
            const [openList, blockedList] = await Promise.all([
                comandaRepository.list(resolvedTenantId, { status: 'open', staffId: staffFilter }, 'barber'),
                comandaRepository.list(resolvedTenantId, { status: 'blocked', staffId: staffFilter }, 'barber'),
            ]);
            const comandas: QuickOpenComanda[] = [...openList, ...blockedList]
                .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                .slice(0, 40)
                .map((c) => ({
                    id: c.id,
                    client_id: c.client_id,
                    created_at: c.created_at,
                    status: c.status,
                    total: c.total,
                }));

            const clientIds = Array.from(new Set(comandas.map((comanda) => comanda.client_id).filter(Boolean))) as string[];
            let clientsById: Record<string, { name: string; phone: string | null }> = {};
            if (clientIds.length > 0) {
                try {
                    const clientMap = await clientRepository.getByIds(clientIds, resolvedTenantId);
                    clientsById = Object.entries(clientMap).reduce((acc, [id, c]) => {
                        acc[id] = { name: c.name || 'Cliente não identificado', phone: c.phone || null };
                        return acc;
                    }, {} as Record<string, { name: string; phone: string | null }>);
                } catch (clientError) {
                    console.warn(`Não foi possível carregar clientes ${isEsteticaApp ? 'dos atendimentos abertos' : 'das comandas abertas'}:`, clientError);
                }
            }

            setQuickOpenComandas(comandas.map((comanda) => ({
                ...comanda,
                clients: comanda.client_id ? clientsById[comanda.client_id] || null : null,
            })));
        } catch (error) {
            console.error('Erro ao buscar comandas abertas no checkout:', error);
            setQuickOpenComandaError(`Não foi possível carregar ${isEsteticaApp ? 'os atendimentos abertos' : 'as comandas abertas'}. Tente novamente.`);
        } finally {
            setLoadingQuickOpenComandas(false);
        }
    }, [accessRole, appSlug, isEsteticaApp, orderPluralLabel, schema, tenantId, user?.id]);

    const openQuickComandaSearch = () => {
        setIsOpenComandaModalOpen(true);
        setOpenComandaSearchTerm('');
        void fetchQuickOpenComandas();
    };

    const filteredQuickOpenComandas = useMemo(() => {
        const query = openComandaSearchTerm.trim().toLowerCase();
        if (!query) return quickOpenComandas;

        return quickOpenComandas.filter((comanda) => {
            const client = getQuickComandaClient(comanda);
            const shortId = comanda.id.slice(0, 8).toLowerCase();
            return client.name.toLowerCase().includes(query)
                || (client.phone || '').toLowerCase().includes(query)
                || comanda.id.toLowerCase().includes(query)
                || shortId.includes(query)
                || comanda.status.toLowerCase().includes(query);
        });
    }, [openComandaSearchTerm, quickOpenComandas]);

    // Handlers
    // Reads the sale price from the catalog item.
    // Products use `sale_price` (schema: products.sale_price).
    // Services use `price` (schema: services.price).
    const calculateItemPrice = (item: any, type: 'service' | 'product') => {
        const rawPrice = type === 'product'
            ? (item.sale_price ?? item.price ?? null)
            : (item.price ?? item.sale_price ?? null);

        const basePrice = Number(rawPrice);
        if (rawPrice === null || rawPrice === undefined || isNaN(basePrice) || basePrice <= 0) {
            return 0;
        }

        // Find applicable promotion
        const promo = activePromotions.find(p =>
            (p.target_type === 'all') ||
            (p.target_type === 'service' && type === 'service' && p.target_id === item.id) ||
            (p.target_type === 'product' && type === 'product' && p.target_id === item.id)
        );

        if (promo) {
            if (promo.discount_type === 'fixed') {
                return roundMoney(Math.max(0, basePrice - promo.discount_value));
            } else {
                return roundMoney(Math.max(0, basePrice * (1 - (promo.discount_value / 100))));
            }
        }

        return basePrice;
    };

    const addCartItem = (item: any, type: 'service' | 'product', finalPrice: number, shouldUseCredit: boolean) => {
        const internalName = getCatalogInternalName(item);
        const displayName = getCatalogDisplayName(item);
        const newItem: CartItem = {
            id: Math.random().toString(36).substr(2, 9),
            type,
            name: displayName,
            internal_name: internalName,
            display_name: displayName,
            description: item.description || '',
            price: shouldUseCredit ? 0 : finalPrice,
            quantity: 1,
            service_id: type === 'service' ? item.id : undefined,
            product_id: type === 'product' ? item.id : undefined,
            staff_id: type === 'service' ? (serviceStaff[0]?.id || '') : (staff[0]?.id || ''),
            usedCredit: shouldUseCredit
        };

        if (shouldUseCredit) {
            setToast({ message: 'Crédito aplicado automaticamente neste item. Você pode ajustar manualmente se quiser.', type: 'info' });
        }

        setCart((currentCart) => [...currentCart, newItem]);
        setSearchTerm('');
        setIsItemModalOpen(false);
    };

    const handleAddItem = (item: any, type: 'service' | 'product') => {
        const finalPrice = calculateItemPrice(item, type);

        if (type === 'product' && finalPrice <= 0) {
            setToast({
                message: 'Este produto não possui preço de venda válido. Defina o preço antes de adicionar.',
                type: 'error',
            });
            return;
        }

        const canSuggestCredit = type === 'service' && !!checkoutBenefits;
        const usedCreditsForService = canSuggestCredit
            ? cart.filter((cartItem) => cartItem.usedCredit && cartItem.service_id === item.id).length
            : 0;
        const hasCreditsAvailable = canSuggestCredit && canApplyCredit(checkoutBenefits?.serviceBalances || [], item.id, usedCreditsForService);

        if (hasCreditsAvailable) {
            setPendingCreditItem({ item, type, finalPrice });
            return;
        }

        addCartItem(item, type, finalPrice, false);
    };

    const handleResolveCreditSuggestion = (shouldUseCredit: boolean) => {
        if (!pendingCreditItem) return;
        const { item, type, finalPrice } = pendingCreditItem;
        setPendingCreditItem(null);
        addCartItem(item, type, finalPrice, shouldUseCredit);
    };

    const handleRemoveItem = (id: string) => {
        setCart(cart.filter(item => item.id !== id));
    };

    const handleOpenQuickProductModal = () => {
        setQuickProductForm(createInitialQuickProductForm());
        setIsQuickProductModalOpen(true);
    };

    const handleOpenQuickServiceModal = () => {
        setQuickServiceForm(createInitialQuickServiceForm(searchTerm.trim()));
        setIsQuickServiceModalOpen(true);
    };

    const handleCloseQuickProductModal = () => {
        if (isSavingQuickProduct) return;
        setIsQuickProductModalOpen(false);
        setQuickProductForm(createInitialQuickProductForm());
    };

    const handleCloseQuickServiceModal = () => {
        if (isSavingQuickService) return;
        setIsQuickServiceModalOpen(false);
        setQuickServiceForm(createInitialQuickServiceForm());
    };

    const handleCreateProductDuringCheckout = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!tenantId) {
            setToast({ message: 'Tenant inválido para cadastrar produto.', type: 'error' });
            return;
        }

        setIsSavingQuickProduct(true);
        try {
            const currentAppSlug = ensureAppSupportsModule(appSlug, 'products', ['barber']);
            const { tenantId: resolvedTenantId } = requireTenantContext({
                tenantId,
                appSlug: currentAppSlug,
                schema,
                table: 'products',
                operation: 'create product during checkout',
            });
            const client = getScopedClient('barber');

            const payload = {
                tenant_id: resolvedTenantId,
                name: quickProductForm.name.trim(),
                commercial_name: quickProductForm.commercial_name.trim() || null,
                description: quickProductForm.description.trim(),
                cost_price: Number(quickProductForm.cost_price) || 0,
                sale_price: Number(quickProductForm.sale_price) || 0,
                stock_quantity: parseInt(quickProductForm.stock_quantity, 10) || 0,
                minimum_stock: parseInt(quickProductForm.minimum_stock, 10) || 0,
                auto_generate_purchase_order: quickProductForm.auto_generate_purchase_order,
                active: true,
            };

            const createdProduct = await supplyRepository.createProductAndReturn(payload);

            setProducts(prev => {
                const nextProducts = [...prev, createdProduct];
                nextProducts.sort((a, b) => getCatalogDisplayName(a).localeCompare(getCatalogDisplayName(b), 'pt-BR'));
                return nextProducts;
            });

            setToast({ message: `Produto criado e adicionado ${isEsteticaApp ? 'ao atendimento' : 'a venda'}.`, type: 'success' });
            handleAddItem(createdProduct, 'product');
            setQuickProductForm(createInitialQuickProductForm());
            setIsQuickProductModalOpen(false);
        } catch (error) {
            console.error('Error creating product during checkout:', error);
            setToast({ message: `Erro ao cadastrar produto durante ${isEsteticaApp ? 'o atendimento' : 'a venda'}.`, type: 'error' });
        } finally {
            setIsSavingQuickProduct(false);
        }
    };

    const handleCreateServiceDuringCheckout = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!tenantId) {
            setToast({ message: `Tenant inválido para cadastrar ${serviceLabelLower}.`, type: 'error' });
            return;
        }

        setIsSavingQuickService(true);
        try {
            const currentAppSlug = ensureAppSupportsModule(appSlug, 'services', ['barber']);
            const { tenantId: resolvedTenantId } = requireTenantContext({
                tenantId,
                appSlug: currentAppSlug,
                schema,
                table: 'services',
                operation: 'create service during checkout',
            });

            const payload = {
                tenant_id: resolvedTenantId,
                name: quickServiceForm.name.trim(),
                commercial_name: quickServiceForm.commercial_name.trim() || null,
                description: quickServiceForm.description.trim() || null,
                category: quickServiceForm.category,
                price: Number(quickServiceForm.price) || 0,
                duration: parseInt(quickServiceForm.duration, 10) || 30,
                active: quickServiceForm.active,
            };

            const createdService = await serviceRepository.createAndReturn(payload);

            setServices(prev => {
                const nextServices = [...prev, createdService];
                nextServices.sort((a, b) => getCatalogDisplayName(a).localeCompare(getCatalogDisplayName(b), 'pt-BR'));
                return nextServices;
            });

            setToast({ message: `${serviceLabel} criado e adicionado ${isEsteticaApp ? 'ao atendimento' : 'à venda'}.`, type: 'success' });
            handleAddItem(createdService, 'service');
            setQuickServiceForm(createInitialQuickServiceForm());
            setIsQuickServiceModalOpen(false);
        } catch (error) {
            console.error('Error creating service during checkout:', error);
            setToast({ message: `Erro ao cadastrar ${serviceLabelLower} durante ${isEsteticaApp ? 'o atendimento' : 'a venda'}.`, type: 'error' });
        } finally {
            setIsSavingQuickService(false);
        }
    };

    const handleStaffChange = (itemId: string, proId: string) => {
        setCart(cart.map(item => item.id === itemId ? { ...item, staff_id: proId } : item));
    };

    const handlePriceChange = (itemId: string, newPrice: string) => {
        const floatPrice = parseFloat(newPrice);
        setCart(cart.map(item => item.id === itemId ? { ...item, price: isNaN(floatPrice) ? 0 : floatPrice } : item));
    };

    const calculateParticipantPayout = (itemUnitPrice: number, participant: CartParticipant): number => {
        return domainCalculateParticipantPayout(itemUnitPrice, participant as unknown as ParticipantRow);
    };

    const calculateTotalPayouts = (itemUnitPrice: number, participants: CartParticipant[]): number => {
        return domainCalculateTotalPayouts(itemUnitPrice, participants as unknown as ParticipantRow[]);
    };

    const addParticipant = (itemId: string, professionalId: string, professionalName: string, role: ExecutionRole, payoutType: PayoutType, payoutValue: number) => {
        setCart(cart.map(item => {
            if (item.id !== itemId) return item;
            
            const existingParticipants = item.execution_participants || [];
            if (existingParticipants.some((participant) => participant.professional_id === professionalId)) {
                setToast({ message: `Este profissional já participa deste ${serviceLabelLower}.`, type: 'info' });
                return item;
            }
            const isPrimary = role === 'primary';
            
            const newParticipant: CartParticipant = {
                id: `temp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
                professional_id: professionalId,
                professional_name: professionalName,
                role,
                payout_type: payoutType,
                payout_value: payoutValue,
                affects_revenue: isPrimary,
                affects_commission: true,
            };
            
            if (isPrimary) {
                const updatedParticipants = existingParticipants.map(p => ({ ...p, affects_revenue: false, role: 'assistant' as ExecutionRole }));
                return { ...item, execution_participants: [...updatedParticipants, newParticipant] };
            }
            
            return { ...item, execution_participants: [...existingParticipants, newParticipant] };
        }));
    };

    const removeParticipant = (itemId: string, participantId: string) => {
        setCart(cart.map(item => {
            if (item.id !== itemId) return item;
            const participants = (item.execution_participants || []).filter(p => p.id !== participantId);
            
            if (participants.length === 0) {
                const { execution_participants: _, ...itemWithoutParticipants } = item;
                return itemWithoutParticipants;
            }
            
            return { ...item, execution_participants: participants };
        }));
    };

    const updateParticipant = (itemId: string, participantId: string, updates: Partial<CartParticipant>) => {
        setCart(cart.map(item => {
            if (item.id !== itemId) return item;
            return {
                ...item,
                execution_participants: (item.execution_participants || []).map(p => 
                    p.id === participantId ? { ...p, ...updates } : p
                )
            };
        }));
    };

    const handleManualUnlockComanda = async () => {
        if (unlockComandaLockRef.current) return;
        if (!comandaId || !tenantId) return;
        const trimmedReason = unlockReason.trim();
        if (!trimmedReason) {
            setToast({ message: 'Informe o motivo para desbloquear a comanda.', type: 'error' });
            return;
        }
        unlockComandaLockRef.current = true;
        setIsUnlockingComanda(true);
        try {
            await unblockComanda({
                tenantId,
                comandaId,
                mode: 'manual',
                reason: trimmedReason,
                operatorId: user?.id || null,
                supabase: getScopedClient('barber'),
            });
            setLoadedComandaStatus('open');
            setIsUnlockModalOpen(false);
            setUnlockReason('');
            setToast({ message: `${checkoutCopy.orderLabel} desbloqueada com sucesso.`, type: 'success' });
        } catch (err: any) {
            setToast({ message: err?.message || 'Não foi possível desbloquear a comanda.', type: 'error' });
        } finally {
            unlockComandaLockRef.current = false;
            setIsUnlockingComanda(false);
        }
    };

    const handleFinish = async () => {
        if (finishLockRef.current) return;
        if (appointmentDiscountInfo?.origin === 'appointment') {
            const discountChangeValidation = validateCheckoutAppointmentDiscountChange({
                role: accessRole,
                discountOrigin: appointmentDiscountInfo.origin,
                previousDiscount: appointmentDiscountInfo.initialDiscount,
                nextDiscount: discountValue,
                reason: resolvedAppointmentDiscountAdjustmentReason,
            });
            if (!discountChangeValidation.valid) {
                setToast({ message: discountChangeValidation.message, type: 'error' });
                return;
            }
        }
        if (loadedComandaStatus === 'blocked') {
            setToast({
                message: canCloseWithAdministrativeOrigin
                    ? 'Esta comanda está bloqueada. Desbloqueie-a antes de finalizar.'
                    : 'Esta comanda pertence a um agendamento futuro e está bloqueada. Solicite o desbloqueio a um gerente.',
                type: 'error',
            });
            return;
        }
        finishLockRef.current = true;

        // Build discount audit draft if needed
        let discountAuditDraft: DiscountAuditDraft | null = null;
        if (shouldCollectDiscountAudit) {
            discountAuditDraft = {
                amount: discountValue,
                type: discountType,
                reasonType: discountReasonType,
                reasonNote: discountReasonNote.trim(),
                responsibleStaffId: discountType === 'barber_discount' ? discountResponsibleStaffId : null,
                responsibleStaffName: discountType === 'barber_discount' ? discountResponsibleStaff?.name : null,
                commissionImpact: 'pending_review',
            };
        }

        // F-10 / ADR-036: Snapshot contábil de taxas e prazo D+N (imutável por venda)
        const isTerminalSupportedMethod = (
            m: string,
        ): m is CheckoutTerminalMethod =>
            m === 'credit' || m === 'debit' || m === 'credit_installment' || m === 'pix' || m === 'payment_link';

        const toRateMethod = (m: CheckoutTerminalMethod): TerminalRateMethod =>
            m === 'credit' ? 'credit_sight' : m;

        const chosenTerminal = isTerminalSupportedMethod(paymentMethod)
            ? terminals.find((t) => t.id === selectedTerminalId) || null
            : null;
        const resolvedTerms = chosenTerminal && isTerminalSupportedMethod(paymentMethod)
            ? resolvePaymentTerms(chosenTerminal, toRateMethod(paymentMethod))
            : null;
        const feeSnapshot = chosenTerminal && resolvedTerms
            ? computePaymentFeeSnapshot(remainingToPay, resolvedTerms, new Date())
            : null;

        const effectiveManualDiscount = appliedVoucher ? 0 : discountValue;
        const effectiveVoucherDiscount = appliedVoucher ? discountValue : 0;

        const resolvedPaymentDateIso =
            paymentStatus === 'paid' && !isLegacyClubSettlement && canCloseWithAdministrativeOrigin
                ? parsedPaymentDate.iso
                : undefined;

        if (
            paymentStatus === 'paid' &&
            !isLegacyClubSettlement &&
            canCloseWithAdministrativeOrigin &&
            paymentDateInput.trim() &&
            parsedPaymentDate.error
        ) {
            setToast({ message: parsedPaymentDate.error, type: 'error' });
            finishLockRef.current = false;
            return;
        }

        const terminalSnapshot = chosenTerminal && feeSnapshot
            ? {
                terminalId: chosenTerminal.id,
                terminalName: chosenTerminal.name,
                feePercentage: feeSnapshot.feePercent,
                feeAmount: feeSnapshot.feeAmount,
                netAmount: feeSnapshot.netAmount,
                estimatedSettlementDate: feeSnapshot.expectedSettlementDate,
            }
            : null;

        // ADR-059 D-2: Validação de parcelas quando em modo Split Payment (múltiplas formas)
        if (isSplitMode && paymentStatus === 'paid' && shouldShowPaymentMethod) {
            const parsedSplits = splitPayments.map((row) => ({
                amount: parseFloat(row.amount.replace(',', '.')) || 0,
                paymentMethod: row.paymentMethod === 'other' && row.description?.trim()
                    ? row.description.trim()
                    : row.paymentMethod,
                description: row.description?.trim() || null,
            }));
            if (parsedSplits.length < 2 || parsedSplits.some((p) => p.amount <= 0)) {
                setToast({ message: 'Informe ao menos 2 formas de pagamento com valores maiores que zero.', type: 'error' });
                finishLockRef.current = false;
                return;
            }
            const splitSum = parsedSplits.reduce((acc, p) => acc + p.amount, 0);
            if (splitSum > remainingToPay + 0.01) {
                setToast({
                    message: `Soma das parcelas (${formatBrlCurrency(splitSum)}) excede o saldo restante (${formatBrlCurrency(remainingToPay)}).`,
                    type: 'error',
                });
                finishLockRef.current = false;
                return;
            }

            setLoading(true);
            try {
                // Garante persistência da comanda + itens antes de liquidar as parcelas (funciona para venda nova e comanda existente)
                const baseOpenRequest: FinishRequest = {
                    tenantId: tenantId || '',
                    appSlug,
                    schema,
                    userId: user?.id || null,
                    comandaId,
                    cart: cart as any,
                    client: selectedClient as any,
                    total,
                    discountValue: effectiveManualDiscount,
                    paymentStatus: 'pending' as any,
                    paymentMethod: 'other',
                    paymentDescription: 'Split Payment (ADR-059)',
                    closureMode: closureMode as any,
                    closureNote,
                    relatedAppointmentId,
                    shouldApplyFinancialEffects: false,
                    shouldDeductMembershipCredits,
                    isLegacyClubSettlement: false,
                    legacyReferenceMonth,
                    canCloseWithAdministrativeOrigin: false,
                    shouldSettleZeroWithAudit: false,
                    zeroCloseOrigin: zeroCloseOrigin as any,
                    zeroCloseReason,
                    zeroClosePin,
                    creditItems: creditItems as any,
                    chefClubInfo: checkoutBenefits ? { id: checkoutBenefits.subscriptionId } : null,
                    shouldCollectDiscountAudit,
                    discountAuditDraft,
                    voucherId: appliedVoucher?.id || null,
                    voucherCode: appliedVoucher?.voucher_code || null,
                    voucherDiscount: effectiveVoucherDiscount,
                    discountBearer: appliedVoucher?.discount_bearer || (discountType === 'barber_discount' ? 'barber' : 'split'),
                    internalSettlementTitle,
                    incomeCategory,
                    terminalSnapshot: null,
                    cashAudit: null,
                };
                const saved = await checkoutApplicationService.finish(baseOpenRequest, comandaRequestKeyRef.current);
                const splitRes = await settleComandaSplit({
                    tenantId: tenantId || '',
                    comandaId: saved.comandaId,
                    supabase: getSharedClient(),
                    payments: parsedSplits,
                    paymentDateReal: resolvedPaymentDateIso,
                    source: 'checkout_split',
                    notes: closureNote || null,
                    idempotencyKey: `${comandaRequestKeyRef.current}::split`,
                });

                if (splitRes.status === 'paid') {
                    playCheckoutSuccessChime();
                    triggerHapticFeedback([40, 60, 40]);
                    setToast({ message: 'Comanda quitada com múltiplas formas de pagamento!', type: 'success' });
                    navigate('/operation-success', {
                        state: {
                            operationType: 'comanda',
                            comanda: {
                                id: saved.comandaId,
                                client: selectedClient?.name || '',
                                clientPhone: selectedClient?.phone || undefined,
                                total,
                                paymentMethod: 'split',
                                itemsCount: cart.length,
                                status: 'paid',
                            },
                        },
                        replace: true,
                    });
                } else {
                    setToast({
                        message: `Pagamento parcial registrado no Caixa! Saldo restante: ${formatBrlCurrency(splitRes.remaining)}.`,
                        type: 'success',
                    });
                    setIsSplitMode(false);
                    setSplitPayments([]);
                    navigate(safeReturnPath, { replace: true });
                }
            } catch (err: any) {
                console.error('Split settlement error:', err);
                setToast({ message: err?.message ? `Erro: ${err.message}` : 'Erro ao liquidar parcelas.', type: 'error' });
            } finally {
                finishLockRef.current = false;
                setLoading(false);
            }
            return;
        }

        // Frente 1.D + ADR-059: Bloqueio estrito de liquidação em dinheiro sobre o saldo restante
        if (paymentMethod === 'cash' && paymentStatus === 'paid' && cashTendered < remainingToPay) {
            setToast({
                message: `Valor em dinheiro insuficiente. Faltam ${formatBrlCurrency(remainingToPay - cashTendered)}.`,
                type: 'error',
            });
            finishLockRef.current = false;
            return;
        }

        // Delegate validation and execution to Application Service
        const finishRequest: FinishRequest = {
            tenantId: tenantId || '',
            appSlug,
            schema,
            userId: user?.id || null,
            comandaId,
            cart: cart as any,
            client: selectedClient as any,
            total,
            discountValue: effectiveManualDiscount,
            paymentStatus: paymentStatus as any,
            paymentMethod,
            paymentDescription,
            closureMode: closureMode as any,
            closureNote,
            relatedAppointmentId,
            shouldApplyFinancialEffects,
            shouldDeductMembershipCredits,
            isLegacyClubSettlement,
            legacyReferenceMonth,
            canCloseWithAdministrativeOrigin,
            shouldSettleZeroWithAudit,
            zeroCloseOrigin: zeroCloseOrigin as any,
            zeroCloseReason,
            zeroClosePin,
            creditItems: creditItems as any,
            chefClubInfo: checkoutBenefits ? { id: checkoutBenefits.subscriptionId } : null,
            shouldCollectDiscountAudit,
            discountAuditDraft,
            voucherId: appliedVoucher?.id || null,
            voucherCode: appliedVoucher?.voucher_code || null,
            voucherDiscount: effectiveVoucherDiscount,
            discountBearer: appliedVoucher?.discount_bearer || (discountType === 'barber_discount' ? 'barber' : 'split'),
            internalSettlementTitle,
            incomeCategory,
            terminalSnapshot,
            paymentDateReal: resolvedPaymentDateIso,
            auditPin:
                parsedPaymentDate.isRetroactive && retroactivePin.trim()
                    ? retroactivePin.trim()
                    : null,
            cashAudit: (paymentMethod === 'cash' && paymentStatus === 'paid' && cashTendered >= remainingToPay) ? {
                amountTendered: cashTendered,
                changeReturned: Math.max(0, roundMoney(cashTendered - remainingToPay)),
            } : null,
        };

        // Pre-validation by service (returns errors without side effects)
        const validationErrors = checkoutApplicationService.validateFinishRequest(finishRequest);
        if (validationErrors.length > 0) {
            setToast({ message: validationErrors[0], type: 'error' });
            finishLockRef.current = false;
            return;
        }

        setLoading(true);
        try {
            // Execute full checkout flow via Application Service
            const result = await checkoutApplicationService.finish(finishRequest, comandaRequestKeyRef.current);

            if (
                appointmentDiscountInfo?.origin === 'appointment' &&
                roundMoney(discountValue) !== appointmentDiscountInfo.initialDiscount &&
                result.comandaId &&
                tenantId
            ) {
                try {
                    await comandaRepository.update(
                        result.comandaId,
                        {
                            discount: discountValue,
                            discount_origin: discountValue > 0 ? 'appointment' : null,
                            discount_reason: resolvedAppointmentDiscountAdjustmentReason.trim() || null,
                            discount_applied_by: user?.id || null,
                            discount_applied_at: new Date().toISOString(),
                        },
                        tenantId,
                    );
                } catch (discountAuditErr) {
                    console.warn('[Checkout] Falha ao registrar auditoria de alteração do desconto do agendamento:', discountAuditErr);
                }
            }

            // Frente 1.F: Feedback sensorial nativo (som ascendente + vibração háptica no mobile)
            if (result.paymentStatus === 'paid' && !result.isLegacyClubSettlement) {
                playCheckoutSuccessChime();
                triggerHapticFeedback([40, 60, 40]);
            }

            // UI-only: toast and navigation
            setToast({
                message: result.isLegacyClubSettlement
                    ? (isEsteticaApp ? 'Atendimento baixado no modo administrativo sem impactar financeiro nem créditos atuais.' : 'Comanda baixada no modo administrativo do Clube sem impactar financeiro nem créditos atuais.')
                    : result.paymentStatus === 'paid'
                        ? checkoutCopy.successPaid
                        : checkoutCopy.successOpen,
                type: 'success'
            });

            if (result.paymentStatus === 'paid' && !result.isLegacyClubSettlement) {
                navigate('/operation-success', {
                    state: {
                        operationType: 'comanda',
                        comanda: {
                            id: result.comandaId,
                            client: selectedClient?.name || '',
                            clientPhone: selectedClient?.phone || undefined,
                            total,
                            paymentMethod,
                            itemsCount: cart.length,
                            status: 'paid',
                        },
                    },
                    replace: true,
                });
            } else {
                setTimeout(() => {
                    if (checkoutEntryMode === 'pdv' && !comandaId && !result.isLegacyClubSettlement) {
                        resetOperationalState();
                    }
                    navigate(safeReturnPath, { replace: true });
                }, 1500);
            }

        } catch (err: any) {
            console.error('Save error details:', err);
            setToast({ message: err?.message ? `Erro: ${err.message}` : 'Erro ao salvar operação.', type: 'error' });
        } finally {
            finishLockRef.current = false;
            setLoading(false);
        }
    };

    const handleRegisterComandaPayment = async () => {
        if (registerPaymentLockRef.current) return;
        const amount = parseFloat(registerAmount);
        if (!Number.isFinite(amount) || amount <= 0) {
            setToast({ message: 'Informe um valor maior que zero.', type: 'error' });
            return;
        }
        if (!comandaId || !tenantId) {
            setToast({ message: 'Comanda ou tenant inválido para registro de pagamento.', type: 'error' });
            return;
        }
        if (paymentSummary && amount > paymentSummary.remaining + 0.01) {
            setToast({ message: `Valor excede o restante da comanda (R$ ${paymentSummary.remaining.toFixed(2)}).`, type: 'error' });
            return;
        }
        if (registerPaymentMethod === 'other' && !registerPaymentDescription.trim()) {
            setToast({ message: 'Informe a descrição da forma de pagamento ao selecionar "Outros".', type: 'error' });
            return;
        }

        registerPaymentLockRef.current = true;
        setIsRegisteringPayment(true);
        try {
            // F-10 / ADR-036: Snapshot contábil da maquininha em pagamentos parciais/antecipados
            const isRegTerminalMethod =
                registerPaymentMethod === 'credit' ||
                registerPaymentMethod === 'debit' ||
                registerPaymentMethod === 'credit_installment' ||
                registerPaymentMethod === 'pix' ||
                registerPaymentMethod === 'payment_link';
            const chosenRegTerminal = isRegTerminalMethod
                ? terminals.find((t) => t.id === registerTerminalId) || null
                : null;
            const regRateMethod: TerminalRateMethod =
                registerPaymentMethod === 'credit' ? 'credit_sight' : (registerPaymentMethod as TerminalRateMethod);
            const regTerms = chosenRegTerminal && isRegTerminalMethod
                ? resolvePaymentTerms(chosenRegTerminal, regRateMethod)
                : null;
            const regSnapshot = chosenRegTerminal && regTerms
                ? computePaymentFeeSnapshot(amount, regTerms, new Date())
                : null;

            const result = await registerComandaPayment({
                tenantId,
                comandaId,
                paymentType: registerPaymentType,
                amount,
                paymentMethod: registerPaymentMethod === 'other'
                    ? registerPaymentDescription.trim()
                    : registerPaymentMethod,
                motivo: registerMotivo.trim() || null,
                terminalId: chosenRegTerminal?.id || null,
                feePercentage: regSnapshot?.feePercent ?? null,
                feeAmount: regSnapshot?.feeAmount ?? null,
                netAmount: regSnapshot?.netAmount ?? amount,
                estimatedSettlementDate: regSnapshot?.expectedSettlementDate ?? null,
                supabase: getScopedClient('barber'),
            });

            setToast({ message: result.message, type: 'success' });
            setIsRegisterPaymentModalOpen(false);
            setRegisterAmount('');
            setRegisterPaymentType('parcial');
            setRegisterPaymentMethod('credit');
            setRegisterPaymentDescription('');
            setRegisterMotivo('');

            const summary = await getComandaPaymentSummary({
                tenantId,
                comandaId,
                supabase: getScopedClient('barber'),
            });
            setPaymentSummary(summary);
        } catch (err: any) {
            console.error('Save error details:', err);
            setToast({ message: err?.message ? `Erro: ${err.message}` : 'Não foi possível registrar o pagamento.', type: 'error' });
        } finally {
            registerPaymentLockRef.current = false;
            setIsRegisteringPayment(false);
        }
    };

    const normalizedItemSearch = searchTerm.trim().toLowerCase();
    const filteredItems = React.useMemo(() => itemModalTab === 'services'
        ? services.filter(s => getCatalogSearchText(s).includes(normalizedItemSearch))
        : products.filter(p => getCatalogSearchText(p).includes(normalizedItemSearch)), [itemModalTab, services, products, normalizedItemSearch]);

    const isFinishDisabled =
        loadedComandaStatus === 'blocked' ||
        cart.length === 0 ||
        loading ||
        (paymentMethod === 'cash' && paymentStatus === 'paid' && cashTendered > 0 && cashTendered < total);

    useCheckoutShortcuts({
        enabled: true,
        onSelectMethod: (method) => {
            setPaymentStatus('paid');
            setPaymentMethod(method);
            if (
                (method === 'debit' ||
                    method === 'credit' ||
                    method === 'credit_installment' ||
                    method === 'pix' ||
                    method === 'payment_link') &&
                !selectedTerminalId &&
                terminals.length > 0
            ) {
                setSelectedTerminalId((defaultTerminal || terminals[0]).id);
            }
        },
        onCycleTerminal: () => {
            if (terminals.length <= 1) return;
            const currentIdx = terminals.findIndex((t) => t.id === selectedTerminalId);
            const nextTerminal = terminals[(currentIdx + 1) % terminals.length];
            if (nextTerminal) {
                setSelectedTerminalId(nextTerminal.id);
                setToast({ message: `Maquininha selecionada: ${nextTerminal.name}`, type: 'info' });
            }
        },
        onFocusClientSearch: () => {
            if (!comandaId) {
                setIsClientModalOpen(true);
            }
        },
        onConfirmPayment: () => {
            if (!isFinishDisabled && !finishLockRef.current) {
                void handleFinish();
            }
        },
        onEscape: () => {
            if (isShortcutsHelpOpen) {
                setIsShortcutsHelpOpen(false);
                return;
            }
            if (isClientModalOpen) setIsClientModalOpen(false);
            if (isItemModalOpen) setIsItemModalOpen(false);
            if (isRegisterPaymentModalOpen) setIsRegisterPaymentModalOpen(false);
            if (isSharedExecutionModalOpen) setIsSharedExecutionModalOpen(false);
        },
        onToggleHelp: () => {
            setIsShortcutsHelpOpen((prev) => !prev);
        },
    });

    return (
        <div className="max-w-7xl mx-auto w-full animate-fade-in pb-28 lg:pb-12 space-y-6">
            {/* Header limpo com linha subordinada (Total dominante fica apenas no Resumo Financeiro) */}
            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                            {checkoutCopy.title}
                        </h1>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Cliente: <strong className="text-ink dark:text-white">{selectedClient ? selectedClient.name : 'Não selecionado'}</strong> · Itens: <strong className="text-ink dark:text-white tabular-nums">{cart.length}</strong>
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                        {hasCustomReturnPath && (
                            <button
                                type="button"
                                onClick={() => navigate(safeReturnPath)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
                            >
                                <span className="material-symbols-outlined text-sm">arrow_back</span>
                                Voltar
                            </button>
                        )}
                        <span className="rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2 text-xs font-semibold text-ink dark:text-white">
                            {checkoutCopy.orderLabel}: #{comandaId ? comandaId.slice(0, 8) : 'NOVO'}
                        </span>
                        <button
                            type="button"
                            onClick={() => setIsShortcutsHelpOpen((prev) => !prev)}
                            title="Atalhos de teclado do Checkout (Alt+/)"
                            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors border border-line dark:border-border-dark bg-card dark:bg-surface-dark text-ink-soft hover:text-ink"
                            aria-label="Atalhos de teclado do checkout"
                        >
                            <span className="material-symbols-outlined text-base">keyboard</span>
                            <span>Atalhos</span>
                        </button>
                        <button
                            type="button"
                            onClick={toggleSound}
                            title={soundEnabled ? 'Som ligado (clique para silenciar)' : 'Som desligado (clique para ativar)'}
                            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors border ${
                                soundEnabled
                                    ? 'bg-success/10 text-success border-success/30'
                                    : 'bg-card dark:bg-surface-dark text-ink-soft border-line dark:border-border-dark'
                            }`}
                            aria-label={soundEnabled ? 'Desativar som do checkout' : 'Ativar som do checkout'}
                        >
                            <span className="material-symbols-outlined text-base">
                                {soundEnabled ? 'volume_up' : 'volume_off'}
                            </span>
                            <span className="hidden sm:inline">{soundEnabled ? 'Som ligado' : 'Som desligado'}</span>
                        </button>
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-8">

                {/* LEFT COLUMN: Client & Cart */}
                <div className="md:col-span-2 space-y-4 lg:space-y-6">

                    {/* 1. Client Selection */}
                    <div className="bg-white dark:bg-card-dark rounded-2xl border border-line p-4 shadow-sm flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-4 flex-1">
                            <div className="size-10 bg-primary/10 dark:bg-primary/15 rounded-xl flex items-center justify-center shrink-0 border border-primary/25">
                                <span className="material-symbols-outlined text-primary-dark">person</span>
                            </div>
                            {selectedClient ? (
                                <div className="flex-1 flex items-center gap-3">
                                    <img src={selectedClient.avatar} alt={selectedClient.name} className="size-10 rounded-full border border-slate-200 dark:border-slate-700" />
                                    <div>
                                        <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">{selectedClient.name}</p>
                                        <p className="text-xs text-slate-500">{selectedClient.phone || 'Sem telefone'}</p>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex-1">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white leading-tight">{checkoutCopy.clientEmptyTitle}</p>
                                    <p className="text-xs text-slate-500">{checkoutCopy.clientEmptyHelper}</p>
                                </div>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                            {!comandaId && (
                                <button
                                    onClick={openQuickComandaSearch}
                                    className="px-3 py-2 bg-card text-ink hover:bg-primary/10 border border-line rounded-lg text-xs font-bold transition-all flex items-center gap-1"
                                    title={isEsteticaApp ? 'Buscar um atendimento aberto sem sair da finalização' : 'Buscar uma comanda aberta sem sair do Checkout'}
                                >
                                    <span className="material-symbols-outlined text-sm">manage_search</span>
                                    {isEsteticaApp ? 'Atendimentos abertos' : 'Comandas abertas'}
                                </button>
                            )}
                            {!selectedClient ? (
                                <button
                                    onClick={() => setIsClientModalOpen(true)}
                                    className="px-4 py-2 bg-gradient-to-r from-primary to-primary-dark text-night hover:brightness-105 rounded-lg text-xs font-bold transition-all flex items-center gap-1 shadow-[0_8px_22px_rgba(217,154,43,0.20)]"
                                >
                                    <span className="material-symbols-outlined text-sm">search</span>
                                    Buscar
                                </button>
                            ) : (
                                !comandaId && (
                                    <button
                                        onClick={() => setSelectedClient(null)}
                                        className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors flex items-center justify-center"
                                        title="Remover cliente"
                                    >
                                        <span className="material-symbols-outlined text-lg">close</span>
                                    </button>
                                )
                            )}
                        </div>
                    </div>

                    {/* 2. Cart Items */}
                    <div className="bg-card dark:bg-card-dark rounded-xl border border-line dark:border-border-dark p-4 sm:p-6 shadow-xs flex flex-col">
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                                <span className="material-symbols-outlined text-primary-dark">shopping_cart</span>
                                {checkoutCopy.itemSectionTitle}
                            </h3>
                            {cart.length > 0 && (
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => { setItemModalTab('services'); setIsItemModalOpen(true); }}
                                        disabled={loading}
                                        className="flex items-center gap-1 px-3 py-1.5 bg-primary/10 text-primary-dark hover:bg-primary hover:text-night rounded-lg text-xs font-bold transition-all"
                                    >
                                        <span className="material-symbols-outlined text-sm">content_cut</span>
                                        + {serviceLabel}
                                    </button>
                                    <button
                                        onClick={() => { setItemModalTab('products'); setIsItemModalOpen(true); }}
                                        disabled={loading}
                                        className="flex items-center gap-1 px-3 py-1.5 bg-amber-500/10 text-amber-600 hover:bg-amber-500 hover:text-white rounded-lg text-xs font-bold transition-all"
                                    >
                                        <span className="material-symbols-outlined text-sm">shopping_bag</span>
                                        + Produto
                                    </button>
                                </div>
                            )}
                        </div>

                        <div className="flex-1">
                            {cart.length > 0 ? (
                                <div className="space-y-3">
                                    {cart.map((item) => (
                                        <div key={item.id} className="flex items-center gap-4 p-3 rounded-xl border border-slate-100 dark:border-border-dark bg-white dark:bg-background-dark group hover:border-primary/40 transition-all">
                                            {/* Icon */}
                                            <div className={`size-10 rounded-lg flex items-center justify-center shrink-0 ${item.type === 'service' ? 'bg-primary/10 text-primary-dark' : 'bg-amber-500/10 text-amber-500'}`}>
                                                <span className="material-symbols-outlined">{item.type === 'service' ? 'content_cut' : 'package_2'}</span>
                                            </div>

                                            {/* Details */}
                                            <div className="flex-1 min-w-0">
                                                <p className="font-bold text-slate-900 dark:text-white text-sm truncate">{item.display_name || item.name}</p>
                                                {!isEsteticaApp && item.internal_name && item.internal_name !== item.name && (
                                                    <p className="text-[10px] font-semibold text-slate-400 truncate">Interno: {item.internal_name}</p>
                                                )}

                                                {/* Professional Selector (Commission logic) */}
                                                <div className="flex items-center gap-1 mt-1">
                                                    <span className="text-[10px] text-slate-400 uppercase font-bold">Responsável:</span>
                                                    <select
                                                        value={item.staff_id || ''}
                                                        onChange={(e) => handleStaffChange(item.id, e.target.value)}
                                                        className="bg-transparent text-[10px] font-bold text-slate-600 dark:text-slate-300 border-none outline-none p-0 cursor-pointer hover:text-primary-dark [color-scheme:light] dark:[color-scheme:dark]"
                                                    >
                                                        <option value="" className="bg-white dark:bg-[#1A1A1A] text-slate-400">Nenhum</option>
                                                        {(item.type === 'service' ? serviceStaff : staff).map(pro => (
                                                            <option key={pro.id} value={pro.id} className="bg-white dark:bg-[#1A1A1A] text-slate-900 dark:text-white">{pro.name}</option>
                                                        ))}
                                                    </select>
                                                    {item.type === 'service' && (
                                                        <button
                                                            onClick={() => { setSharedExecutionItemId(item.id); setIsSharedExecutionModalOpen(true); }}
                                                            className={`ml-1 inline-flex items-center gap-1 rounded px-1.5 py-1 transition-all ${isSharedExecution(item) ? 'bg-primary/10 text-primary-dark' : 'text-slate-400 hover:text-primary-dark hover:bg-primary/10'}`}
                                                            title="Execução compartilhada"
                                                        >
                                                            <span className="material-symbols-outlined text-sm">group_add</span>
                                                            <span className="text-[10px] font-black uppercase">
                                                                {isSharedExecution(item) ? 'Compartilhado' : 'Compartilhar'}
                                                            </span>
                                                        </button>
                                                    )}
                                                </div>
                                                {/* Shared Execution Preview */}
                                                {(item.execution_participants?.length ?? 0) > 0 && (
                                                    <div className="mt-2 p-2 rounded bg-slate-50 dark:bg-white/5 space-y-1">
                                                        <p className="text-[9px] text-slate-500 uppercase font-bold">Rateio</p>
                                                        {item.execution_participants?.map(p => (
                                                            <div key={p.id} className="flex justify-between text-[10px]">
                                                                <span className="text-slate-600 dark:text-slate-300">
                                                                    {p.professional_name || 'Profissional'} ({p.role === 'primary' ? 'Principal' : p.role === 'assistant' ? 'Apoio' : 'Coexec.'})
                                                                </span>
                                                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                                                    R$ {calculateParticipantPayout(item.price, p).toFixed(2)}
                                                                    {p.payout_type === 'percentage' && ` (${formatPayoutValue(p)})`}
                                                                </span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>

                                            {/* Price */}
                                            <div className="text-right flex flex-col items-end gap-1">
                                                <div className="flex items-center gap-1">
                                                    {activePromotions.some(p =>
                                                        (p.target_type === 'all') ||
                                                        (p.target_type === 'service' && item.type === 'service' && p.target_id === item.service_id) ||
                                                        (p.target_type === 'product' && item.type === 'product' && p.target_id === item.product_id)
                                                    ) && (
                                                            <span className="bg-rose-500 text-white text-[9px] font-black px-1 rounded mr-1 animate-pulse">PROMO</span>
                                                        )}
                                                    <span className="text-sm font-bold text-slate-500">R$</span>
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        value={item.price}
                                                        onChange={(e) => handlePriceChange(item.id, e.target.value)}
                                                        className="w-20 text-right bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-border-dark rounded px-2 py-1 text-sm font-bold text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                                                    />
                                                </div>
                                                {item.quantity > 1 && <p className="text-xs text-slate-500">x{item.quantity}</p>}
                                                {(item as any).usedCredit && (
                                                    <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-700 dark:text-amber-300 uppercase">
                                                        <span className="material-symbols-outlined text-xs">verified</span>
                                                        Crédito do Clube • R$ 0,00
                                                    </span>
                                                )}
                                                {item.type === 'service' && checkoutBenefits && canApplyCredit(checkoutBenefits.serviceBalances, item.service_id, cart.filter(c => c.usedCredit && c.service_id === item.service_id && c.id !== item.id).length) && (
                                                    <button
                                                        onClick={() => {
                                                            const isUsed = !(item as any).usedCredit;
                                                            const currentUsedForService = cart.filter(c => c.usedCredit && c.service_id === item.service_id && c.id !== item.id).length;
                                                            if (isUsed && !canApplyCredit(checkoutBenefits.serviceBalances, item.service_id, currentUsedForService)) {
                                                                setToast({ message: `Sem créditos suficientes para aplicar em mais ${servicePluralLabelLower}.`, type: 'error' });
                                                                return;
                                                            }
                                                            setCart(cart.map(c => c.id === item.id ? { ...c, usedCredit: isUsed, price: isUsed ? 0 : calculateItemPrice(services.find(s => s.id === item.service_id), 'service') } : c));
                                                        }}
                                                        className={`mt-1 flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-black uppercase transition-all ${(item as any).usedCredit ? 'bg-amber-500 text-white shadow-sm' : 'bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'}`}
                                                    >
                                                        <span className="material-symbols-outlined text-xs">workspace_premium</span>
                                                        {(item as any).usedCredit ? 'Abatido via Clube' : 'Abater Crédito do Clube'}
                                                    </button>
                                                )}
                                            </div>

                                            {/* Remove Action */}
                                            <button
                                                onClick={() => handleRemoveItem(item.id)}
                                                className="p-2 text-slate-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                                            >
                                                <span className="material-symbols-outlined">delete</span>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-dashed border-line dark:border-border-dark bg-cream/40 dark:bg-surface-dark p-4">
                                    <div className="min-w-0">
                                        <p className="text-sm font-bold text-ink dark:text-white">{checkoutCopy.emptyCartMessage}</p>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {isEsteticaApp ? `Adicione ${servicePluralLabelLower} ou produtos para montar o atendimento.` : 'Adicione serviços ou produtos para montar o atendimento.'}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <button
                                            type="button"
                                            onClick={() => { setItemModalTab('services'); setIsItemModalOpen(true); }}
                                            disabled={loading}
                                            className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-night text-xs font-bold transition-colors"
                                        >
                                            + Adicionar {serviceLabel}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { setItemModalTab('products'); setIsItemModalOpen(true); }}
                                            disabled={loading}
                                            className="px-3 py-2 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark hover:border-primary/40 text-xs font-semibold text-ink dark:text-white transition-colors"
                                        >
                                            + Produto
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {!isEsteticaApp && checkoutBenefits && (
                        <div className="mt-4 p-4 bg-amber-500/10 rounded-2xl border border-amber-500/25 animate-fade-in space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="size-10 bg-amber-500 text-white rounded-xl flex items-center justify-center shadow-lg shadow-amber-500/20">
                                        <span className="material-symbols-outlined text-xl">workspace_premium</span>
                                    </div>
                                    <div>
                                        <p className="text-xs font-black text-amber-700 dark:text-amber-400 uppercase tracking-wider">Membro Clube dos Chefes • {checkoutBenefits.planName}</p>
                                        <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium">
                                            {checkoutBenefits.unpaidExceptionAuthorized
                                                ? 'Exceção pontual autorizada apenas para este atendimento (mensalidade pendente).'
                                                : 'Assinatura ativa com créditos vinculados ao cliente.'}
                                        </p>
                                    </div>
                                </div>
                                <div className="text-right">
                                    <p className="text-lg font-black text-amber-600 dark:text-amber-400">{checkoutBenefits.creditsRemaining}</p>
                                    <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest">Créditos Totais</p>
                                </div>
                            </div>

                            {/* Detalhamento de saldos por serviço e aplicados */}
                            <div className="pt-2 border-t border-amber-500/15 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {checkoutBenefits.serviceBalances && checkoutBenefits.serviceBalances.length > 0 ? (
                                        checkoutBenefits.serviceBalances.map((b) => (
                                            <span
                                                key={b.service_id}
                                                className="inline-flex items-center gap-1 rounded-lg bg-white/80 dark:bg-black/30 px-2 py-0.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 border border-amber-500/20"
                                            >
                                                <span>{b.service_name}:</span>
                                                <strong className="text-amber-700 dark:text-amber-300">{b.available} restantes</strong>
                                            </span>
                                        ))
                                    ) : (
                                        <span className="text-[11px] text-slate-500">{checkoutBenefits.creditsRemaining} créditos disponíveis</span>
                                    )}
                                </div>
                                {appliedCreditsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                                        <span className="material-symbols-outlined text-xs">check_circle</span>
                                        {appliedCreditsCount} {appliedCreditsCount === 1 ? 'crédito abatido' : 'créditos abatidos'}
                                    </span>
                                )}
                            </div>
                        </div>
                    )}

                    {!isEsteticaApp && !checkoutBenefits && pendingClubContext?.paymentPending && selectedClient && (
                        <div className="mt-4 p-4 bg-rose-500/10 rounded-2xl border border-rose-500/25 animate-fade-in space-y-3">
                            <div className="flex items-start gap-3">
                                <div className="size-10 bg-rose-500 text-white rounded-xl flex items-center justify-center shrink-0">
                                    <span className="material-symbols-outlined text-xl">lock_clock</span>
                                </div>
                                <div className="min-w-0 flex-1">
                                    <p className="text-xs font-black text-rose-700 dark:text-rose-300 uppercase tracking-wider">
                                        Clube dos Chefes • Mensalidade Pendente
                                    </p>
                                    <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">
                                        Os créditos do Clube ficam bloqueados enquanto o recebível do ciclo estiver em aberto.
                                        {clubExceptionAuthorized ? ' Exceção pontual registrada nesta comanda.' : ''}
                                    </p>
                                </div>
                            </div>

                            {canCloseWithAdministrativeOrigin && !clubExceptionAuthorized && (
                                <div className="pt-2 border-t border-rose-500/15 space-y-2">
                                    <input
                                        type="text"
                                        value={clubExceptionReason}
                                        onChange={(e) => setClubExceptionReason(e.target.value)}
                                        placeholder="Motivo da exceção pontual (ex: cliente acertará na sexta)"
                                        className="w-full rounded-xl border border-rose-300/60 dark:border-rose-500/30 bg-white dark:bg-black/30 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500/30"
                                    />
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            const reason = clubExceptionReason.trim();
                                            if (!reason) {
                                                setToast({ message: 'Informe o motivo para autorizar a exceção pontual.', type: 'error' });
                                                return;
                                            }
                                            if (!tenantId) return;
                                            const ctx = await resolveMembershipContext(tenantId, selectedClient.id, { allowUnpaidException: true });
                                            const auditTag = `[EXCEÇÃO CLUBE - MENSALIDADE PENDENTE] ${reason}`;
                                            setClosureNote((prev) => (prev ? `${prev} | ${auditTag}` : auditTag));
                                            setClubExceptionAuthorized(true);
                                            if (ctx.hasMembership && ctx.canUseCredits) {
                                                setCheckoutBenefits(ctx);
                                                setPendingClubContext(null);
                                                setToast({ message: 'Exceção pontual autorizada apenas para este atendimento.', type: 'info' });
                                            } else {
                                                setLegacyReferenceMonth((prev) => prev || new Date().toISOString().slice(0, 7));
                                                setClosureMode('legacy_membership');
                                                setPendingClubContext(null);
                                                setToast({ message: 'Exceção pontual registrada em modo administrativo para esta comanda (sem gerar créditos gratuitos no banco).', type: 'info' });
                                            }
                                        }}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-bold transition-colors"
                                    >
                                        <span className="material-symbols-outlined text-sm">verified_user</span>
                                        Autorizar este atendimento em confiança
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* RIGHT COLUMN: Payment */}
                <div className="space-y-4 md:col-span-1">
                    <div className="bg-card dark:bg-card-dark rounded-xl border border-line dark:border-border-dark p-5 shadow-xs sticky top-20">
                        <h3 className="font-display text-base font-bold text-ink dark:text-white mb-4 flex items-center gap-2">
                            <span className="material-symbols-outlined text-primary-dark">receipt_long</span>
                            {checkoutCopy.summaryTitle}
                        </h3>

                        {/* Modo da operação (controle segmentado neutro — ação principal fica apenas no botão final) */}
                        <div className="mb-4">
                            <div className="flex bg-cream dark:bg-background-dark p-1 rounded-xl border border-line dark:border-border-dark">
                                <button
                                    type="button"
                                    onClick={() => setPaymentStatus('paid')}
                                    className={`${supportsOpenComandaState ? 'flex-1' : 'w-full'} py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${paymentStatus === 'paid'
                                        ? 'bg-card dark:bg-card-dark text-ink dark:text-white border border-line dark:border-border-dark shadow-xs'
                                        : 'text-ink-soft hover:text-ink dark:hover:text-white'
                                        }`}
                                >
                                    <span className="material-symbols-outlined text-sm text-success">check_circle</span>
                                    Receber agora
                                </button>
                                {supportsOpenComandaState && (
                                    <button
                                        type="button"
                                        onClick={() => setPaymentStatus('pending')}
                                        className={`flex-1 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${paymentStatus === 'pending'
                                            ? 'bg-card dark:bg-card-dark text-ink dark:text-white border border-line dark:border-border-dark shadow-xs'
                                            : 'text-ink-soft hover:text-ink dark:hover:text-white'
                                            }`}
                                    >
                                        <span className="material-symbols-outlined text-sm text-amber-600 dark:text-amber-400">save</span>
                                        {checkoutCopy.primaryOpenLabel}
                                    </button>
                                )}
                            </div>
                        </div>

                        {paymentStatus === 'paid' && ((!isEsteticaApp && checkoutBenefits) || closureMode === 'legacy_membership') && (
                            <div className="mb-6 space-y-3 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4">
                                <div>
                                    <p className="text-[11px] font-black uppercase text-amber-700 dark:text-amber-300">Modo de fechamento</p>
                                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                                        {isEsteticaApp ? 'Use a baixa administrativa apenas para regularizações autorizadas deste atendimento.' : 'Use a baixa administrativa para comandas antigas de clientes do Clube que ja pagaram em outro ciclo.'}
                                    </p>
                                </div>

                                <div className="grid gap-2">
                                    <button
                                        onClick={() => setClosureMode('standard')}
                                        className={`rounded-xl border px-4 py-3 text-left transition-all ${closureMode === 'standard'
                                            ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                            : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-background-dark dark:text-slate-300'
                                            }`}
                                    >
                                        <p className="text-sm font-black">Fechamento padrão</p>
                                        <p className="mt-1 text-xs">Lança o financeiro normalmente e consome os créditos aplicados {isEsteticaApp ? `neste ${orderLabelLower}` : 'nesta comanda'}.</p>
                                    </button>
                                    <button
                                        onClick={() => setClosureMode('legacy_membership')}
                                        className={`rounded-xl border px-4 py-3 text-left transition-all ${closureMode === 'legacy_membership'
                                            ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                            : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-background-dark dark:text-slate-300'
                                            }`}
                                    >
                                        <p className="text-sm font-black">{isEsteticaApp ? 'Baixa administrativa' : 'Baixa administrativa do Clube'}</p>
                                        <p className="mt-1 text-xs">Fecha {isEsteticaApp ? `o ${orderLabelLower}` : 'a comanda'} sem gerar nova receita e sem afetar os créditos atuais.</p>
                                    </button>
                                </div>

                                {closureMode === 'legacy_membership' && (
                                    <div className="space-y-3 rounded-xl border border-amber-500/20 bg-white/80 p-3 dark:bg-white/5">
                                        <div className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                                            {isEsteticaApp ? 'Esse modo é indicado apenas para regularizações administrativas autorizadas.' : 'Esse modo e indicado para regularizar comandas abertas de clientes que ja estavam no Clube em um ciclo anterior.'}
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">Mes de referencia</label>
                                            <input
                                                type="month"
                                                value={legacyReferenceMonth}
                                                onChange={(e) => setLegacyReferenceMonth(e.target.value)}
                                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold outline-none focus:border-amber-400 dark:border-white/10 dark:bg-[#0f172a]"
                                            />
                                        </div>
                                        <div>
                                            <label className="mb-1 block text-[10px] font-black uppercase text-slate-500 dark:text-slate-400">Motivo obrigatório</label>
                                            <textarea
                                                value={closureNote}
                                                onChange={(e) => setClosureNote(e.target.value)}
                                                rows={3}
                                                placeholder="Ex.: baixa do plano do mes anterior"
                                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-amber-400 dark:border-white/10 dark:bg-[#0f172a]"
                                            />
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="space-y-4 mb-6">
                            <VoucherInput
                                tenantId={tenantId || ''}
                                customerId={selectedClient?.id || null}
                                subtotal={subtotal}
                                appliedVoucher={appliedVoucher}
                                onApplyVoucher={(voucher, discountAmount, bearer) => {
                                    setAppliedVoucher(voucher);
                                    setDiscount(discountAmount.toFixed(2));
                                    if (bearer === 'house') {
                                        setDiscountType('barbershop_discount');
                                    } else if (bearer === 'barber') {
                                        setDiscountType('barber_discount');
                                    }
                                }}
                                onRemoveVoucher={() => {
                                    setAppliedVoucher(null);
                                    setDiscount('0');
                                }}
                            />

                            <div className="flex justify-between text-sm text-ink-soft">
                                <span>Subtotal</span>
                                <span className="font-bold tabular-nums text-ink dark:text-white">{formatBrlCurrency(subtotal)}</span>
                            </div>
                            {appointmentDiscountInfo?.origin === 'appointment' && (
                                <div className="rounded-xl border border-amber-400/50 bg-amber-50/80 dark:border-amber-500/30 dark:bg-amber-500/10 p-3 text-xs space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                                            Desconto do agendamento
                                        </span>
                                        <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                            - R$ {appointmentDiscountInfo.initialDiscount.toFixed(2).replace('.', ',')}
                                        </span>
                                    </div>
                                    {appointmentDiscountInfo.reason && (
                                        <p className="text-slate-700 dark:text-slate-200">
                                            Motivo: <span className="font-semibold">{appointmentDiscountInfo.reason}</span>
                                        </p>
                                    )}
                                    {(appointmentDiscountInfo.appliedBy || appointmentDiscountInfo.appliedAt) && (
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Aplicado por {staff.find(pro => pro.id === appointmentDiscountInfo.appliedBy)?.name || 'Gestor'}
                                            {appointmentDiscountInfo.appliedAt
                                                ? ` em ${new Date(appointmentDiscountInfo.appliedAt).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
                                                : ''}
                                        </p>
                                    )}
                                    {!canManageAppointmentDiscount && (
                                        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                            Somente gestor pode alterar ou remover o desconto do agendamento.
                                        </p>
                                    )}
                                </div>
                            )}
                            <div className="flex justify-between items-center text-sm text-slate-600 dark:text-slate-400">
                                <span>{appointmentDiscountInfo?.origin === 'appointment' ? 'Desconto do agendamento (R$)' : 'Desconto (R$)'}</span>
                                <input
                                    type="number"
                                    value={discount}
                                    disabled={appointmentDiscountInfo?.origin === 'appointment' && !canManageAppointmentDiscount}
                                    onChange={(e) => setDiscount(e.target.value)}
                                    className="w-24 text-right bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-2 py-1 text-sm font-bold focus:ring-1 focus:ring-primary outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                                />
                            </div>
                            {appointmentDiscountInfo?.origin === 'appointment' &&
                                canManageAppointmentDiscount &&
                                roundMoney(discountValue) !== appointmentDiscountInfo.initialDiscount && (
                                    <div className="rounded-xl border border-amber-400/60 bg-amber-50/70 dark:bg-amber-500/10 p-3 text-xs space-y-2">
                                        <label className="block">
                                            <span className="font-bold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                                                Novo motivo para {discountValue === 0 ? 'remover' : 'alterar'} desconto *
                                            </span>
                                            <select
                                                value={appointmentDiscountAdjustmentPreset}
                                                onChange={(e) => {
                                                    const nextPreset = e.target.value;
                                                    setAppointmentDiscountAdjustmentPreset(nextPreset);
                                                    if (!nextPreset) setAppointmentDiscountAdjustmentDetail('');
                                                }}
                                                aria-label="Motivo da alteração do desconto"
                                                className="mt-1 w-full bg-white dark:bg-background-dark border border-amber-400/60 dark:border-amber-500/40 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-1 focus:ring-amber-500"
                                            >
                                                <option value="">Selecione o motivo...</option>
                                                {APPOINTMENT_DISCOUNT_REASON_PRESETS.map((preset) => (
                                                    <option key={preset} value={preset}>
                                                        {preset}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        {appointmentDiscountAdjustmentPreset === APPOINTMENT_DISCOUNT_REASON_OTHER ? (
                                            <input
                                                type="text"
                                                value={appointmentDiscountAdjustmentDetail}
                                                onChange={(e) => setAppointmentDiscountAdjustmentDetail(e.target.value)}
                                                placeholder="Descreva o motivo da alteração/remoção *"
                                                className="w-full bg-white dark:bg-background-dark border border-amber-400/60 dark:border-amber-500/40 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-1 focus:ring-amber-500"
                                            />
                                        ) : appointmentDiscountAdjustmentPreset ? (
                                            <input
                                                type="text"
                                                value={appointmentDiscountAdjustmentDetail}
                                                onChange={(e) => setAppointmentDiscountAdjustmentDetail(e.target.value)}
                                                placeholder="Detalhe opcional..."
                                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 outline-none focus:ring-1 focus:ring-primary"
                                            />
                                        ) : null}
                                    </div>
                                )}
                            {shouldCollectDiscountAudit && (
                                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-3 text-xs text-slate-700 dark:text-slate-200">
                                    <div>
                                        <p className="font-bold text-amber-700 dark:text-amber-300">Controle do desconto</p>
                                        <p className="mt-1 text-slate-500 dark:text-slate-400">
                                            {isEsteticaApp ? 'Registra a origem do desconto nas observações da baixa. A revisão financeira ainda não será recalculada automaticamente.' : 'Registra a origem do desconto nas observações da baixa. A comissão ainda não será recalculada automaticamente.'}
                                        </p>
                                    </div>

                                    <label className="block">
                                        <span className="font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Origem</span>
                                        <select
                                            value={discountType}
                                            onChange={(e) => {
                                                const nextType = e.target.value as DiscountAuditType;
                                                setDiscountType(nextType);
                                                if (nextType !== 'barber_discount') setDiscountResponsibleStaffId('');
                                            }}
                                            className="mt-1 w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                                        >
                                            {Object.entries(visibleDiscountTypeLabels).map(([value, label]) => (
                                                <option key={value} value={value}>{label}</option>
                                            ))}
                                        </select>
                                    </label>

                                    {discountType === 'barber_discount' && (
                                        <label className="block">
                                            <span className="font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{professionalLabel} responsável</span>
                                            <select
                                                value={discountResponsibleStaffId}
                                                onChange={(e) => setDiscountResponsibleStaffId(e.target.value)}
                                                className="mt-1 w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                                            >
                                                <option value="">Selecione o {professionalLabelLower}</option>
                                                {discountStaffOptions.map(pro => (
                                                    <option key={pro.id} value={pro.id}>{pro.name}</option>
                                                ))}
                                            </select>
                                        </label>
                                    )}

                                    <label className="block">
                                        <span className="font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Motivo</span>
                                        <select
                                            value={discountReasonType}
                                            onChange={(e) => setDiscountReasonType(e.target.value as DiscountReasonType)}
                                            className="mt-1 w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                                        >
                                            {Object.entries(DISCOUNT_REASON_LABELS).map(([value, label]) => (
                                                <option key={value} value={value}>{label}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label className="block">
                                        <span className="font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">Observação obrigatória</span>
                                        <textarea
                                            value={discountReasonNote}
                                            onChange={(e) => setDiscountReasonNote(e.target.value)}
                                            placeholder="Explique o contexto do desconto..."
                                            className="mt-1 min-h-20 w-full resize-none bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                                        />
                                    </label>
                                </div>
                            )}
                            <div className="h-px bg-line dark:bg-border-dark border-dashed"></div>
                            <div className="flex justify-between items-end pt-1">
                                <span className="text-sm font-semibold text-ink-soft">Total</span>
                                <span className="font-display font-extrabold text-3xl sm:text-4xl tabular-nums tracking-tight leading-none text-ink dark:text-white">
                                    {formatBrlCurrency(total)}
                                </span>
                            </div>
                        </div>

                        {canRegisterComandaPayment && (
                            <div className="mb-8 rounded-2xl border border-primary/25 bg-white dark:bg-background-dark p-4 text-sm shadow-sm">
                                <div className="mb-3 flex items-center justify-between gap-2">
                                    <p className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Pagamentos registrados</p>
                                    <button
                                        type="button"
                                        onClick={() => setIsRegisterPaymentModalOpen(true)}
                                        disabled={paymentSummaryLoading || isRegisteringPayment}
                                        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-night shadow transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {paymentSummaryLoading ? 'Carregando...' : '+ Registrar Pagamento'}
                                    </button>
                                </div>

                                {paymentSummaryLoading ? (
                                    <div className="flex items-center gap-2 text-xs text-slate-500">
                                        <div className="size-4 animate-spin rounded-full border-2 border-primary/30 border-t-primary"></div>
                                        Carregando pagamentos...
                                    </div>
                                ) : paymentSummary && paymentSummary.hasValidPayments ? (
                                    <div className="space-y-3">
                                        {paymentSummary.payments.map((payment) => (
                                            <div key={payment.id} className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-white/5 px-3 py-2 text-xs">
                                                <div className="flex items-center gap-2">
                                                    <span className="material-symbols-outlined text-base text-primary">payments</span>
                                                    <div>
                                                        <p className="font-bold capitalize text-slate-700 dark:text-slate-200">
                                                            {payment.paymentType} · {payment.paymentMethod || 'não informado'}
                                                        </p>
                                                        <p className="text-[10px] text-slate-500">
                                                            {new Date(payment.createdAt).toLocaleString('pt-BR')}
                                                        </p>
                                                    </div>
                                                </div>
                                                <span className="font-black tabular-nums text-emerald-600">{formatBrlCurrency(payment.amount)}</span>
                                            </div>
                                        ))}
                                        <div className="flex justify-between border-t border-slate-200 dark:border-white/10 pt-2 text-xs font-bold text-slate-600 dark:text-slate-300">
                                            <span>Total pago</span>
                                            <span className="tabular-nums text-emerald-600">{formatBrlCurrency(paymentSummary.totalPaid)}</span>
                                        </div>
                                        <div className="flex justify-between text-xs font-bold text-slate-600 dark:text-slate-300">
                                            <span>Restante</span>
                                            <span className="tabular-nums text-amber-600">{formatBrlCurrency(paymentSummary.remaining)}</span>
                                        </div>
                                    </div>
                                ) : (
                                    <p className="text-xs text-slate-500">Nenhum pagamento antecipado/parcial registrado nesta comanda.</p>
                                )}
                            </div>
                        )}

                        {cart.length > 0 && isZeroPaidCheckout && !isLegacyClubSettlement && (
                            <div className="mb-6 rounded-xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm">
                                <div className="mb-3">
                                    <p className="text-xs font-bold text-amber-800 dark:text-amber-300">Atendimento sem cobrança (R$ 0,00)</p>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        Informe a origem para encerrar sem entrada de caixa.
                                    </p>
                                </div>
                                <div className="grid gap-2">
                                    {selectedClient && (
                                        <button
                                            type="button"
                                            onClick={() => setZeroCloseOrigin('club_credit')}
                                            disabled={!canCloseWithClubCredit}
                                            className={`rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                                zeroCloseOrigin === 'club_credit'
                                                    ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                                    : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-background-dark dark:text-slate-300'
                                            }`}
                                        >
                                            <span className="block font-black">{isEsteticaApp ? 'Pagamento por crédito disponível' : 'Pagamento via Club dos Chefes'}</span>
                                            <span>Crédito será consumido e não gera nova entrada no caixa.</span>
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => setZeroCloseOrigin('house_courtesy')}
                                        className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                                            zeroCloseOrigin === 'house_courtesy'
                                                ? 'border-teal-500 bg-teal-500/10 text-teal-700 dark:text-teal-300'
                                                : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-background-dark dark:text-slate-300'
                                        }`}
                                    >
                                        <span className="block font-black">Cortesia da casa</span>
                                        <span>Exige motivo e fica registrada como fechamento sem pagamento real.</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setZeroCloseOrigin('administrative_adjustment')}
                                        disabled={!canCloseWithAdministrativeOrigin}
                                        className={`rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                            zeroCloseOrigin === 'administrative_adjustment'
                                                ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                                : 'border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-background-dark dark:text-slate-300'
                                        }`}
                                    >
                                        <span className="block font-black">Baixa administrativa auditada</span>
                                        <span>Restrita a gerente, admin ou superadmin, com motivo obrigatório.</span>
                                    </button>
                                </div>
                                {(zeroCloseOrigin === 'house_courtesy' || zeroCloseOrigin === 'administrative_adjustment') && (
                                    <div className="mt-3 space-y-3">
                                        <label className="block">
                                            <span className="text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Motivo obrigatório</span>
                                            <textarea
                                                value={zeroCloseReason}
                                                onChange={(event) => setZeroCloseReason(event.target.value)}
                                                rows={3}
                                                placeholder={`Explique quem autorizou e por que ${isEsteticaApp ? `o ${orderLabelLower} será finalizado` : 'a comanda será fechada'} sem pagamento.`}
                                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-400 dark:border-white/10 dark:bg-[#0f172a]"
                                            />
                                        </label>
                                        <label className="block">
                                            <span className="text-[10px] font-black uppercase tracking-wide text-amber-700 dark:text-amber-300">
                                                Senha / PIN de Gerência (6 a 8 dígitos)
                                            </span>
                                            <input
                                                type="password"
                                                inputMode="numeric"
                                                autoComplete="off"
                                                maxLength={8}
                                                value={zeroClosePin}
                                                onChange={(event) => setZeroClosePin(event.target.value.replace(/\D/g, '').slice(0, 8))}
                                                placeholder="Digite o PIN gerencial para autorizar"
                                                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm tracking-widest outline-none focus:border-amber-400 dark:border-white/10 dark:bg-[#0f172a]"
                                            />
                                            <span className="mt-1 block text-[11px] text-slate-500 dark:text-slate-400">
                                                Obrigatório para qualquer comanda zerada fora do Club dos Chefes.
                                            </span>
                                        </label>
                                    </div>
                                )}
                            </div>
                        )}

                        {shouldShowPaymentMethod && (
                            <div className="mb-5 animate-fade-in">
                                {!isSplitMode && (
                                    <>
                                        <label className="text-xs font-bold text-ink-soft uppercase mb-2.5 block">Forma de Pagamento</label>
                                        <div className="grid grid-cols-2 gap-2">
                                            {[
                                                { id: 'cash', icon: 'attach_money', label: 'Dinheiro', shortcut: 'Alt+1' },
                                                { id: 'pix', icon: 'qr_code_2', label: 'Pix', shortcut: 'Alt+2' },
                                                { id: 'debit', icon: 'payments', label: 'Débito', shortcut: 'Alt+3' },
                                                { id: 'credit', icon: 'credit_card', label: 'Crédito à Vista', shortcut: 'Alt+4' },
                                                { id: 'credit_installment', icon: 'credit_score', label: 'Crédito Parcelado', shortcut: 'Alt+5' },
                                                { id: 'payment_link', icon: 'link', label: 'Link de Pagamento', shortcut: 'Alt+6' },
                                                { id: 'other', icon: 'more_horiz', label: 'Outros', shortcut: null },
                                            ].map(method => (
                                                <button
                                                    key={method.id}
                                                    type="button"
                                                    onClick={() => setPaymentMethod(method.id as any)}
                                                    className={`relative p-3 rounded-xl border flex flex-col items-center gap-1.5 transition-all ${paymentMethod === method.id ? 'bg-primary text-night border-primary shadow-[0_10px_24px_rgba(217,154,43,0.22)]' : 'bg-slate-50 dark:bg-background-dark border-slate-200 dark:border-border-dark text-slate-500 hover:border-primary/50'}`}
                                                >
                                                    {method.shortcut && (
                                                        <kbd
                                                            className={`hidden lg:inline-flex absolute top-1.5 right-1.5 rounded px-1 py-0.5 text-[9px] font-mono font-bold ${
                                                                paymentMethod === method.id
                                                                    ? 'bg-black/15 text-night'
                                                                    : 'bg-slate-200/80 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                                                            }`}
                                                        >
                                                            {method.shortcut}
                                                        </kbd>
                                                    )}
                                                    <span className="material-symbols-outlined">{method.icon}</span>
                                                    <span className="text-xs font-bold text-center leading-tight">{method.label}</span>
                                                </button>
                                            ))}
                                        </div>

                                        {paymentMethod === 'other' && (
                                            <div className="mt-3 animate-fade-in">
                                                <input
                                                    type="text"
                                                    placeholder="Descreva a forma de pagamento..."
                                                    value={paymentDescription}
                                                    onChange={(e) => setPaymentDescription(e.target.value)}
                                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg px-4 py-2.5 text-sm focus:ring-1 focus:ring-primary outline-none"
                                                />
                                            </div>
                                        )}

                                        {/* F-10 / ADR-036: Seletor Rápido de Maquininha e Snapshot de Taxas/Prazo D+N */}
                                        {(paymentMethod === 'credit' ||
                                            paymentMethod === 'debit' ||
                                            paymentMethod === 'credit_installment' ||
                                            paymentMethod === 'pix' ||
                                            paymentMethod === 'payment_link') && (
                                            <PaymentTerminalSelector
                                                terminals={terminals}
                                                selectedTerminalId={selectedTerminalId}
                                                onSelectTerminal={setSelectedTerminalId}
                                                method={paymentMethod}
                                                amount={remainingToPay}
                                            />
                                        )}

                                        {/* Frente 1.D: Calculadora Inteligente de Cédulas e Troco para Dinheiro */}
                                        {paymentMethod === 'cash' && (
                                            <QuickCashCalculator
                                                total={remainingToPay}
                                                tenderedAmount={cashTendered > 0 ? cashTendered : remainingToPay}
                                                onTenderedChange={(val) => setCashTendered(val)}
                                            />
                                        )}
                                    </>
                                )}

                                {/* ADR-059 D-2: Múltiplas Formas de Pagamento (Split Payment) */}
                                <SplitPaymentPanel
                                    enabled={tenantRules.allow_split_payment}
                                    isSplitMode={isSplitMode}
                                    onToggleSplitMode={setIsSplitMode}
                                    remainingTotal={remainingToPay}
                                    splits={splitPayments}
                                    onChangeSplits={setSplitPayments}
                                    disabled={loading || cart.length === 0}
                                />

                                {canCloseWithAdministrativeOrigin && !isLegacyClubSettlement && (
                                    <div className="mt-4 rounded-xl border border-slate-200 dark:border-border-dark bg-slate-50/70 dark:bg-white/5 p-3 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <label className="text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                                Data do pagamento (opcional)
                                            </label>
                                            {paymentDateInput && (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setPaymentDateInput('');
                                                        setRetroactivePin('');
                                                    }}
                                                    className="text-[11px] font-bold text-amber-600 hover:underline dark:text-amber-300"
                                                >
                                                    Usar agora
                                                </button>
                                            )}
                                        </div>
                                        <input
                                            type="datetime-local"
                                            aria-label="Data do pagamento (opcional)"
                                            value={paymentDateInput}
                                            onChange={(e) => setPaymentDateInput(e.target.value)}
                                            className="w-full rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2 text-xs font-bold text-slate-900 dark:text-white outline-none focus:border-primary"
                                        />
                                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                            Em branco usa a data/hora atual. Para baixar em dia anterior, selecione a data real acima.
                                        </p>
                                        {parsedPaymentDate.error && paymentDateInput.trim() && (
                                            <p className="text-[11px] font-bold text-rose-500">
                                                {parsedPaymentDate.error}
                                            </p>
                                        )}
                                        {parsedPaymentDate.isRetroactive && !isSplitMode && (
                                            <label className="block pt-1">
                                                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                                    PIN de gerência (se o caixa desse dia já estiver fechado)
                                                </span>
                                                <input
                                                    type="password"
                                                    inputMode="numeric"
                                                    autoComplete="off"
                                                    maxLength={8}
                                                    value={retroactivePin}
                                                    onChange={(e) => setRetroactivePin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                                                    placeholder="6 a 8 dígitos (opcional se caixa aberto)"
                                                    className="mt-1 w-full rounded-lg border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2 text-xs tracking-widest outline-none focus:border-primary"
                                                />
                                            </label>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}

                        {isLegacyClubSettlement && (
                            <div className="mb-8 rounded-2xl border border-amber-500/20 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-100">
                                O fechamento será apenas operacional. Nenhum lançamento novo será enviado ao financeiro e nenhum crédito atual será abatido.
                            </div>
                        )}

                        {loadedComandaStatus === 'blocked' && (
                            <div className="mb-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-900 dark:text-amber-100 space-y-2">
                                <p className="font-bold flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-base">lock</span>
                                    {checkoutCopy.orderLabel} bloqueada (agendamento futuro)
                                </p>
                                <p>
                                    {canCloseWithAdministrativeOrigin
                                        ? 'Desbloqueie manualmente com motivo auditado para liberar o salvamento ou fechamento.'
                                        : 'Somente um gerente ou administrador pode desbloquear comandas de agendamentos futuros.'}
                                </p>
                                {canCloseWithAdministrativeOrigin && (
                                    <button
                                        type="button"
                                        onClick={() => setIsUnlockModalOpen(true)}
                                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold transition-colors"
                                    >
                                        Desbloquear com motivo (Gerente)
                                    </button>
                                )}
                            </div>
                        )}

                        {!selectedClient && cart.length > 0 && (
                            <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
                                <span>Selecione um cliente para fechar.</span>
                                <button
                                    type="button"
                                    onClick={() => setIsClientModalOpen(true)}
                                    className="font-bold underline shrink-0 cursor-pointer"
                                >
                                    Buscar
                                </button>
                            </div>
                        )}

                        <button
                            ref={finishButtonRef}
                            onClick={handleFinish}
                            disabled={!selectedClient || loadedComandaStatus === 'blocked' || cart.length === 0 || loading || (paymentMethod === 'cash' && paymentStatus === 'paid' && cashTendered > 0 && cashTendered < total)}
                            title={!selectedClient ? 'Selecione um cliente antes de concluir.' : paymentMethod === 'cash' && paymentStatus === 'paid' && cashTendered > 0 && cashTendered < total ? `Valor insuficiente. Faltam ${formatBrlCurrency(total - cashTendered)}.` : undefined}
                            className={`w-full py-3.5 text-white rounded-xl font-bold text-base shadow-sm transition-all flex items-center justify-center gap-2 group select-none ${
                                loading ? 'pointer-events-none opacity-80 cursor-wait' : 'disabled:opacity-50 disabled:cursor-not-allowed'
                            } ${paymentStatus === 'paid'
                                ? 'bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99]'
                                : 'bg-amber-600 hover:bg-amber-700 active:scale-[0.99]'
                            }`}
                        >
                            {loading ? (
                                <div className="flex items-center gap-2">
                                    <div className="animate-spin size-5 border-2 border-white/30 border-t-white rounded-full"></div>
                                    <span className="text-sm font-semibold tracking-wide">Processando fechamento...</span>
                                </div>
                            ) : (
                                <>
                                    <span>{paymentStatus === 'paid' ? checkoutCopy.finalButtonPaidLabel : checkoutCopy.finalButtonOpenLabel}</span>
                                    <kbd className="hidden lg:inline-flex rounded bg-black/20 px-1.5 py-0.5 text-[11px] font-mono font-bold text-white/90">
                                        Ctrl+↵
                                    </kbd>
                                    <span className="material-symbols-outlined group-hover:translate-x-1 transition-transform">
                                        {paymentStatus === 'paid' ? 'check_circle' : 'save_as'}
                                    </span>
                                </>
                            )}
                        </button>
                    </div>
                </div>
            </div> {/* END GRID */}

            {/* --- MODALS --- */}

            {/* Client Selection Modal */}
            <Modal
                isOpen={isClientModalOpen}
                onClose={() => setIsClientModalOpen(false)}
                title="Selecionar Cliente"
                maxWidth="md"
            >
                <div className="space-y-2">
                    <div className="relative mb-3">
                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                        <input
                            autoFocus
                            type="text"
                            placeholder="Buscar cliente..."
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 pl-10 pr-4 text-sm focus:ring-1 focus:ring-primary outline-none"
                        />
                    </div>
                    {clients.filter(c => c.name.toLowerCase().includes(searchTerm.toLowerCase())).map(client => (
                        <button
                            key={client.id}
                            onClick={() => handleSelectClient(client)}
                            className="w-full flex items-center gap-3 p-3 hover:bg-slate-50 dark:hover:bg-white/5 rounded-lg transition-colors text-left"
                        >
                            <img src={client.avatar} className="size-10 rounded-full" />
                            <div>
                                <p className="font-bold text-slate-900 dark:text-white text-sm">{client.name}</p>
                                <p className="text-xs text-slate-500">{client.phone || 'Sem telefone'}</p>
                            </div>
                        </button>
                    ))}
                </div>
            </Modal>

            <Modal
                isOpen={isOpenComandaModalOpen}
                onClose={() => setIsOpenComandaModalOpen(false)}
                title={isEsteticaApp ? 'Atendimentos abertos' : 'Comandas abertas'}
                maxWidth="lg"
            >
                <div className="space-y-4">
                    <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                        {isEsteticaApp ? 'Selecione um atendimento para continuar a finalização. Esta busca não altera status, pagamento ou financeiro.' : 'Selecione uma comanda para continuar o atendimento no Checkout. Esta busca não altera status, pagamento ou financeiro.'}
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                            <input
                                autoFocus
                                type="text"
                                value={openComandaSearchTerm}
                                placeholder={isEsteticaApp ? 'Buscar por cliente, telefone ou #atendimento...' : 'Buscar por cliente, telefone ou #comanda...'}
                                onChange={(event) => setOpenComandaSearchTerm(event.target.value)}
                                className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 pl-10 pr-4 text-sm focus:ring-1 focus:ring-primary outline-none"
                            />
                        </div>
                        <button
                            onClick={() => void fetchQuickOpenComandas()}
                            disabled={loadingQuickOpenComandas}
                            className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5"
                        >
                            {loadingQuickOpenComandas ? 'Atualizando...' : 'Atualizar'}
                        </button>
                    </div>

                    {quickOpenComandaError && (
                        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                            {quickOpenComandaError}
                        </div>
                    )}

                    <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                        {loadingQuickOpenComandas ? (
                            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-border-dark">
                                {isEsteticaApp ? 'Carregando atendimentos abertos...' : 'Carregando comandas abertas...'}
                            </div>
                        ) : filteredQuickOpenComandas.length === 0 ? (
                            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-border-dark">
                                {isEsteticaApp ? 'Nenhum atendimento aberto encontrado para a busca atual.' : 'Nenhuma comanda aberta encontrada para a busca atual.'}
                            </div>
                        ) : (
                            filteredQuickOpenComandas.map((comanda) => {
                                const client = getQuickComandaClient(comanda);
                                const isBlocked = comanda.status === 'blocked';
                                return (
                                    <button
                                        key={comanda.id}
                                        onClick={() => {
                                            setIsOpenComandaModalOpen(false);
                                            navigate(`/checkout/${comanda.id}`);
                                        }}
                                        className="w-full rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-primary hover:bg-primary/5 dark:border-border-dark dark:bg-card-dark dark:hover:bg-primary/10"
                                    >
                                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                            <div>
                                                <p className="text-sm font-black text-slate-900 dark:text-white">{client.name}</p>
                                                <p className="mt-0.5 text-xs text-slate-500">
                                                    {orderLabel} #{comanda.id.slice(0, 8)}
                                                    {client.phone ? ` · ${client.phone}` : ''}
                                                </p>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className={`rounded-full px-2.5 py-1 text-[11px] font-black uppercase ${isBlocked
                                                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200'
                                                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200'
                                                    }`}
                                                >
                                                    {isBlocked ? 'Bloqueada' : 'Aberta'}
                                                </span>
                                                <span className="text-xs font-bold text-slate-500">
                                                    {Number(comanda.total || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                                </span>
                                            </div>
                                        </div>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            </Modal>

            {/* Add Item Modal */}
            <Modal
                isOpen={isItemModalOpen}
                onClose={() => { setIsItemModalOpen(false); setSearchTerm(''); }}
                title="Adicionar Item"
                maxWidth="lg"
            >
                <div className="space-y-4">
                    {/* Tabs — switch between services and products INSIDE the modal */}
                    <div className="flex bg-slate-100 dark:bg-background-dark p-1 rounded-xl">
                        <button
                            onClick={() => { setItemModalTab('services'); setSearchTerm(''); }}
                            className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${itemModalTab === 'services'
                                ? 'bg-primary text-night shadow-md'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                        >
                            <span className="material-symbols-outlined text-sm">content_cut</span>
                            {servicePluralLabel}
                        </button>
                        <button
                            onClick={() => { setItemModalTab('products'); setSearchTerm(''); }}
                            className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition-all flex items-center justify-center gap-2 ${itemModalTab === 'products'
                                ? 'bg-amber-500 text-white shadow-md'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                                }`}
                        >
                            <span className="material-symbols-outlined text-sm">shopping_bag</span>
                            Produtos
                        </button>
                    </div>

                    {/* Search */}
                    <div className="relative">
                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">search</span>
                        <input
                            autoFocus
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder={`Buscar ${itemModalTab === 'services' ? serviceLabelLower : 'produto'}...`}
                            className="w-full bg-white dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 pl-10 pr-4 text-sm focus:ring-1 focus:ring-primary outline-none"
                        />
                    </div>

                    {itemModalTab === 'products' && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-amber-300 bg-amber-50/70 px-4 py-3 dark:border-amber-500/30 dark:bg-amber-500/5">
                            <div>
                                <p className="text-sm font-bold text-slate-900 dark:text-white">Não encontrou o produto?</p>
                                <p className="text-xs text-slate-500">Cadastre agora e ele já entra {isEsteticaApp ? 'no atendimento' : 'na venda'}.</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleOpenQuickProductModal}
                                className="shrink-0 rounded-lg bg-amber-500 px-3 py-2 text-xs font-bold text-white shadow-lg shadow-amber-500/20 transition hover:bg-amber-600"
                            >
                                + Novo Produto
                            </button>
                        </div>
                    )}

                    {itemModalTab === 'services' && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-primary/30 bg-primary/5 px-4 py-3">
                            <div>
                                <p className="text-sm font-bold text-slate-900 dark:text-white">Não encontrou o {serviceLabelLower}?</p>
                                <p className="text-xs text-slate-500">Cadastre agora e ele já entra {isEsteticaApp ? 'no atendimento' : 'na venda'}.</p>
                            </div>
                            <button
                                type="button"
                                onClick={handleOpenQuickServiceModal}
                                className="shrink-0 rounded-lg bg-primary px-3 py-2 text-xs font-bold text-night shadow-lg shadow-primary/20 transition hover:bg-primary/90"
                            >
                                + Novo {serviceLabel}
                            </button>
                        </div>
                    )}

                    {/* Items List */}
                    <div className="max-h-[350px] overflow-y-auto custom-scrollbar">
                        {filteredItems.length === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-slate-400">
                                <span className="material-symbols-outlined text-4xl mb-2">
                                    {itemModalTab === 'services' ? 'content_cut' : 'inventory_2'}
                                </span>
                                <p className="text-sm font-medium">
                                    {searchTerm
                                        ? 'Nenhum resultado encontrado.'
                                        : itemModalTab === 'services'
                                            ? `Nenhum ${serviceLabelLower} ativo cadastrado.`
                                            : 'Nenhum produto ativo cadastrado.'}
                                </p>
                                {itemModalTab === 'services' && (
                                    <button
                                        type="button"
                                        onClick={handleOpenQuickServiceModal}
                                        className="mt-4 rounded-lg bg-primary px-4 py-2 text-xs font-bold text-night transition hover:bg-primary/90"
                                    >
                                        Cadastrar {serviceLabelLower} agora
                                    </button>
                                )}
                                {itemModalTab === 'products' && (
                                    <button
                                        type="button"
                                        onClick={handleOpenQuickProductModal}
                                        className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-600"
                                    >
                                        Cadastrar produto agora
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div className="space-y-1">
                                {filteredItems.map((item: any) => {
                                    const displayName = getCatalogDisplayName(item);
                                    return (
                                        <button
                                            key={item.id}
                                            onClick={() => handleAddItem(item, itemModalTab === 'services' ? 'service' : 'product')}
                                            className="w-full flex items-center justify-between p-3 hover:bg-slate-100 dark:hover:bg-white/5 rounded-lg transition-colors group"
                                        >
                                            <div className="flex min-w-0 items-center gap-3">
                                                <div className={`size-9 rounded-lg flex items-center justify-center ${itemModalTab === 'services' ? 'bg-primary/10 text-primary' : 'bg-amber-500/10 text-amber-500'
                                                    }`}>
                                                    <span className="material-symbols-outlined text-lg">
                                                        {itemModalTab === 'services' ? 'content_cut' : 'package_2'}
                                                    </span>
                                                </div>
                                                <div className="min-w-0 text-left">
                                                    <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{displayName}</p>
                                                    {!isEsteticaApp && usesCommercialName(item) && (
                                                        <p className="truncate text-[10px] font-semibold text-slate-400">Interno: {item.name}</p>
                                                    )}
                                                    {getCatalogDisplayDescription(item) && <p className="text-xs text-slate-500 truncate max-w-[220px]">{getCatalogDisplayDescription(item)}</p>}
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <span className="font-bold text-slate-900 dark:text-white">
                                                    {(() => {
                                                        const displayPrice = itemModalTab === 'products'
                                                            ? Number(item.sale_price ?? item.price ?? 0)
                                                            : Number(item.price ?? item.sale_price ?? 0);
                                                        return `R$ ${displayPrice.toFixed(2)}`;
                                                    })()}
                                                </span>
                                            </div>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </Modal>

            {pendingCreditItem && (
                <Modal
                    isOpen={!!pendingCreditItem}
                    onClose={() => handleResolveCreditSuggestion(false)}
                    title={isEsteticaApp ? 'Aplicar crédito disponível?' : 'Aplicar crédito do Clube?'}
                    maxWidth="sm"
                    footer={
                        <>
                            <button
                                type="button"
                                onClick={() => handleResolveCreditSuggestion(false)}
                                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:bg-slate-100 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5"
                            >
                                Adicionar sem crédito
                            </button>
                            <button
                                type="button"
                                onClick={() => handleResolveCreditSuggestion(true)}
                                className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-amber-500/20 transition hover:bg-amber-600"
                            >
                                Aplicar crédito
                            </button>
                        </>
                    }
                >
                    <div className="space-y-4">
                        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
                            <span className="material-symbols-outlined mt-0.5 text-2xl">workspace_premium</span>
                            <div className="min-w-0">
                                <p className="text-sm font-black">Cliente assinante com crédito disponível.</p>
                                <p className="mt-1 text-xs font-semibold opacity-80">
                                    {isEsteticaApp ? `Use 1 crédito disponível para zerar este ${serviceLabelLower} no atendimento.` : 'Use 1 crédito do Club dos Chefes para zerar este serviço na comanda.'}
                                </p>
                            </div>
                        </div>

                        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-border-dark dark:bg-white/5">
                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{serviceLabel}</p>
                            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{getCatalogDisplayName(pendingCreditItem.item)}</p>
                            <p className="mt-1 text-xs text-slate-500">
                                Valor original: R$ {pendingCreditItem.finalPrice.toFixed(2)}
                            </p>
                        </div>
                    </div>
                </Modal>
            )}

            <Modal
                isOpen={isQuickProductModalOpen}
                onClose={handleCloseQuickProductModal}
                title="Cadastrar Produto"
                maxWidth="lg"
            >
                <form onSubmit={handleCreateProductDuringCheckout} className="space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Nome interno</label>
                        <input
                            autoFocus
                            required
                            type="text"
                            value={quickProductForm.name}
                            onChange={(e) => setQuickProductForm((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Nome comercial</label>
                        <input
                            type="text"
                            value={quickProductForm.commercial_name}
                            onChange={(e) => setQuickProductForm((prev) => ({ ...prev, commercial_name: e.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Descrição</label>
                        <textarea
                            rows={2}
                            value={quickProductForm.description}
                            onChange={(e) => setQuickProductForm((prev) => ({ ...prev, description: e.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Custo (R$)</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={quickProductForm.cost_price}
                                onChange={(e) => setQuickProductForm((prev) => ({ ...prev, cost_price: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">{isEsteticaApp ? 'Preço (R$)' : 'Venda (R$)'}</label>
                            <input
                                required
                                type="number"
                                step="0.01"
                                min="0"
                                value={quickProductForm.sale_price}
                                onChange={(e) => setQuickProductForm((prev) => ({ ...prev, sale_price: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Qtd em Estoque</label>
                            <input
                                type="number"
                                min="0"
                                value={quickProductForm.stock_quantity}
                                onChange={(e) => setQuickProductForm((prev) => ({ ...prev, stock_quantity: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Estoque Minimo</label>
                            <input
                                type="number"
                                min="0"
                                value={quickProductForm.minimum_stock}
                                onChange={(e) => setQuickProductForm((prev) => ({ ...prev, minimum_stock: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                    </div>
                    <label className="flex items-center gap-2 pt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
                        <input
                            type="checkbox"
                            checked={quickProductForm.auto_generate_purchase_order}
                            onChange={(e) => setQuickProductForm((prev) => ({ ...prev, auto_generate_purchase_order: e.target.checked }))}
                            className="size-4 accent-primary"
                        />
                        Gerar pedido de compra automaticamente
                    </label>
                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={handleCloseQuickProductModal}
                            disabled={isSavingQuickProduct}
                            className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isSavingQuickProduct}
                            className="flex-1 rounded-lg bg-amber-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-amber-500/20 transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {isSavingQuickProduct ? 'Salvando...' : 'Salvar e Adicionar'}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={isQuickServiceModalOpen}
                onClose={handleCloseQuickServiceModal}
                title={`Cadastrar ${serviceLabel}`}
                maxWidth="lg"
            >
                <form onSubmit={handleCreateServiceDuringCheckout} className="space-y-4">
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Nome interno</label>
                        <input
                            autoFocus
                            required
                            type="text"
                            value={quickServiceForm.name}
                            onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, name: e.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Nome comercial</label>
                        <input
                            type="text"
                            value={quickServiceForm.commercial_name}
                            onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, commercial_name: e.target.value }))}
                            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <label className="text-xs font-bold uppercase text-slate-500">Descrição comercial</label>
                        <textarea
                            rows={2}
                            value={quickServiceForm.description}
                            onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, description: e.target.value }))}
                            className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                        />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Categoria</label>
                            <select
                                value={quickServiceForm.category}
                                onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, category: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark dark:[color-scheme:dark]"
                            >
                                {serviceCategories.map((category) => (
                                    <option key={category} value={category}>
                                        {getServiceCategoryDisplay(category, isEsteticaApp)}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Preco (R$)</label>
                            <input
                                required
                                type="number"
                                step="0.01"
                                min="0"
                                value={quickServiceForm.price}
                                onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, price: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase text-slate-500">Duração (min)</label>
                            <input
                                required
                                type="number"
                                min="1"
                                value={quickServiceForm.duration}
                                onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, duration: e.target.value }))}
                                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm outline-none focus:ring-1 focus:ring-primary dark:border-border-dark dark:bg-background-dark"
                            />
                        </div>
                        <label className="flex items-center gap-2 pt-7 text-sm font-medium text-slate-600 dark:text-slate-400">
                            <input
                                type="checkbox"
                                checked={quickServiceForm.active}
                                onChange={(e) => setQuickServiceForm((prev) => ({ ...prev, active: e.target.checked }))}
                                className="size-4 accent-primary"
                            />
                            {serviceLabel} ativo
                        </label>
                    </div>
                    <div className="flex gap-3 pt-2">
                        <button
                            type="button"
                            onClick={handleCloseQuickServiceModal}
                            disabled={isSavingQuickService}
                            className="flex-1 rounded-lg border border-slate-200 px-4 py-3 text-sm font-bold text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-border-dark dark:text-slate-300 dark:hover:bg-white/5"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={isSavingQuickService}
                            className="flex-1 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-night shadow-lg shadow-primary/20 transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {isSavingQuickService ? 'Salvando...' : 'Salvar e Adicionar'}
                        </button>
                    </div>
                </form>
            </Modal>

            <Modal
                isOpen={isUnlockModalOpen}
                onClose={() => { if (!isUnlockingComanda) setIsUnlockModalOpen(false); }}
                title={`Desbloquear ${checkoutCopy.orderLabel}`}
                maxWidth="md"
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Informe o motivo gerencial para liberar esta {checkoutCopy.orderLabel.toLowerCase()} antes da data do agendamento. Essa ação fica registrada na auditoria.
                    </p>
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Motivo obrigatório
                        </label>
                        <textarea
                            rows={3}
                            value={unlockReason}
                            onChange={(e) => setUnlockReason(e.target.value)}
                            placeholder="Ex.: Cliente adiantou atendimento para hoje"
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] p-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            disabled={isUnlockingComanda}
                            onClick={() => setIsUnlockModalOpen(false)}
                            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={isUnlockingComanda || !unlockReason.trim()}
                            onClick={handleManualUnlockComanda}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-bold transition-colors"
                        >
                            {isUnlockingComanda ? 'Desbloqueando...' : 'Confirmar desbloqueio'}
                        </button>
                    </div>
                </div>
            </Modal>

            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            {/* === DUPLICATE CLIENT WARNING MODAL === */}
            <Modal
                isOpen={showDuplicateModal}
                onClose={() => { setShowDuplicateModal(false); setPendingClient(null); setDuplicateComanda(null); }}
                title={isEsteticaApp ? 'Atendimento em aberto detectado' : 'Comanda em Aberto Detectada'}
                maxWidth="sm"
            >
                <div className="space-y-5">
                    {/* Warning Banner */}
                    <div className="flex items-start gap-3 p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl">
                        <span className="material-symbols-outlined text-amber-500 text-2xl shrink-0 mt-0.5">warning</span>
                        <div>
                            <p className="text-sm font-bold text-amber-700 dark:text-amber-400">Atenção!</p>
                            <p className="text-xs text-amber-600 dark:text-amber-300 mt-0.5">
                                O cliente <strong>{pendingClient?.name}</strong> já possui {isEsteticaApp ? 'um atendimento em aberto' : 'uma comanda em aberto'}.
                                Revise antes de criar uma nova.
                            </p>
                        </div>
                    </div>

                    {/* Existing Comanda Info */}
                    {duplicateComanda && (
                        <div className="bg-slate-50 dark:bg-background-dark rounded-xl p-4 border border-slate-200 dark:border-border-dark">
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">{isEsteticaApp ? 'Atendimento existente' : 'Comanda Existente'}</p>
                            <div className="flex items-center justify-between">
                                <span className="font-mono font-bold text-primary">#{duplicateComanda.id.slice(0, 8)}</span>
                                <span className="text-xs text-slate-500">
                                    {new Date(duplicateComanda.created_at).toLocaleDateString('pt-BR')} às{' '}
                                    {new Date(duplicateComanda.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                                </span>
                            </div>
                        </div>
                    )}

                    {/* Action Buttons */}
                    <div className="flex flex-col gap-3">
                        <button
                            onClick={handleGoToExisting}
                            className="w-full py-3 rounded-xl text-sm font-bold bg-primary text-night hover:bg-primary/90 transition-colors flex items-center justify-center gap-2"
                        >
                            <span className="material-symbols-outlined text-sm">open_in_new</span>
                            Ir para {isEsteticaApp ? 'atendimento existente' : 'Comanda Existente'}
                        </button>
                        <button
                            onClick={handleConfirmDuplicate}
                            className="w-full py-3 rounded-xl text-sm font-bold bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
                        >
                            <span className="material-symbols-outlined text-sm">add_circle</span>
                            Criar {isEsteticaApp ? 'novo mesmo assim' : 'Nova Mesmo Assim'}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* === REGISTER COMMANDA PAYMENT MODAL (P7) === */}
            <Modal
                isOpen={isRegisterPaymentModalOpen}
                onClose={() => {
                    setIsRegisterPaymentModalOpen(false);
                    setRegisterAmount('');
                    setRegisterPaymentType('parcial');
                    setRegisterPaymentMethod('credit');
                    setRegisterPaymentDescription('');
                    setRegisterMotivo('');
                }}
                title="Registrar Pagamento"
                maxWidth="md"
            >
                <div className="space-y-4">
                    <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 text-xs text-slate-600 dark:text-slate-300">
                        <p className="mb-1">
                            Registra um pagamento <span className="font-bold">antecipado</span> ou <span className="font-bold">parcial</span> na comanda sem fechá-la. Não altera o status da comanda, o atendimento nem a comissão.
                        </p>
                    </div>

                    <div>
                        <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Tipo de pagamento</p>
                        <div className="grid grid-cols-2 gap-2">
                            {([
                                { value: 'anticipado', label: 'Antecipado' },
                                { value: 'parcial', label: 'Parcial' },
                            ] as const).map((type) => (
                                <button
                                    key={type.value}
                                    type="button"
                                    onClick={() => setRegisterPaymentType(type.value)}
                                    className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                                        registerPaymentType === type.value
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                                    }`}
                                >
                                    {type.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label className="block">
                            <span className="mb-2 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Valor (R$)</span>
                            <input
                                type="number"
                                min="0.01"
                                step="0.01"
                                value={registerAmount}
                                onChange={(e) => setRegisterAmount(e.target.value)}
                                placeholder="0,00"
                                className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-background-dark px-3 py-2.5 text-sm font-black text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-primary"
                            />
                        </label>
                        {paymentSummary && (
                            <p className="mt-1 text-[11px] text-slate-500">
                                Restante da comanda: <span className="font-bold text-amber-600">R$ {paymentSummary.remaining.toFixed(2)}</span>
                            </p>
                        )}
                    </div>

                    <div>
                        <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Forma de pagamento</p>
                        <div className="grid grid-cols-2 gap-2">
                            {([
                                { value: 'credit', label: 'Crédito' },
                                { value: 'debit', label: 'Débito' },
                                { value: 'pix', label: 'Pix' },
                                { value: 'cash', label: 'Dinheiro' },
                                { value: 'other', label: 'Outros' },
                            ] as const).map((method) => (
                                <button
                                    key={method.value}
                                    type="button"
                                    onClick={() => setRegisterPaymentMethod(method.value)}
                                    className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                                        registerPaymentMethod === method.value
                                            ? 'border-primary bg-primary/10 text-primary'
                                            : 'border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5'
                                    }`}
                                >
                                    {method.label}
                                </button>
                            ))}
                        </div>
                        {registerPaymentMethod === 'other' && (
                            <input
                                type="text"
                                value={registerPaymentDescription}
                                onChange={(e) => setRegisterPaymentDescription(e.target.value)}
                                placeholder="Descreva a forma de pagamento..."
                                className="mt-2 w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-background-dark px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                            />
                        )}

                        {/* F-10 / ADR-036: Seletor Rápido de Maquininha no Pagamento Parcial/Antecipado */}
                        {(registerPaymentMethod === 'credit' || registerPaymentMethod === 'debit') && (
                            <PaymentTerminalSelector
                                terminals={terminals}
                                selectedTerminalId={registerTerminalId}
                                onSelectTerminal={setRegisterTerminalId}
                                method={registerPaymentMethod}
                                amount={parseFloat(registerAmount) || 0}
                            />
                        )}
                    </div>

                    <div>
                        <label className="block">
                            <span className="mb-2 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">Motivo (opcional)</span>
                            <textarea
                                value={registerMotivo}
                                onChange={(e) => setRegisterMotivo(e.target.value)}
                                rows={2}
                                placeholder="Ex.: pagamento antecipado de pacote, sinal de reserva..."
                                className="w-full resize-none rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-background-dark px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary"
                            />
                        </label>
                    </div>

                    <div className="flex gap-3 pt-1">
                        <button
                            type="button"
                            onClick={() => {
                                setIsRegisterPaymentModalOpen(false);
                                setRegisterAmount('');
                                setRegisterPaymentType('parcial');
                                setRegisterPaymentMethod('credit');
                                setRegisterPaymentDescription('');
                                setRegisterMotivo('');
                            }}
                            disabled={isRegisteringPayment}
                            className="flex-1 rounded-xl border border-slate-200 dark:border-white/10 px-4 py-3 text-sm font-bold text-slate-600 dark:text-slate-300 transition hover:bg-slate-50 dark:hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={handleRegisterComandaPayment}
                            disabled={isRegisteringPayment}
                            className="flex-1 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {isRegisteringPayment ? 'Registrando...' : 'Registrar Pagamento'}
                        </button>
                    </div>
                </div>
            </Modal>

            {/* === SHARED EXECUTION MODAL === */}
            <Modal
                isOpen={isSharedExecutionModalOpen}
                onClose={() => { setIsSharedExecutionModalOpen(false); setSharedExecutionItemId(null); }}
                title="Execução Compartilhada"
                maxWidth="md"
            >
                {sharedExecutionItemId && (() => {
                    const item = cart.find(i => i.id === sharedExecutionItemId);
                    if (!item) return null;
                    return (
                        <div className="space-y-4">
                            <div className="bg-slate-50 dark:bg-white/5 rounded-lg p-3">
                                <p className="text-sm font-bold text-slate-900 dark:text-white">{item.display_name || item.name}</p>
                                <p className="text-xs text-slate-500">Valor: R$ {item.price.toFixed(2)}</p>
                            </div>

                            <div className="space-y-3">
                                <p className="text-xs font-bold text-slate-500 uppercase">Participantes</p>
                                
                                {item.execution_participants?.map(p => (
                                    <div key={p.id} className="flex items-center gap-2 p-2 bg-slate-50 dark:bg-white/5 rounded-lg">
                                        <div className="flex-1">
                                            <p className="text-sm font-bold text-slate-800 dark:text-white">{p.professional_name || 'Profissional'}</p>
                                            <p className="text-[10px] text-slate-500">{p.role === 'primary' ? 'Principal' : p.role === 'assistant' ? 'Apoio' : 'Coexecutor'} • {formatPayoutValue(p)}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="text-sm font-bold text-emerald-600">R$ {calculateParticipantPayout(item.price, p).toFixed(2)}</p>
                                        </div>
                                        <button
                                            onClick={() => removeParticipant(item.id, p.id)}
                                            className="p-1 text-slate-400 hover:text-red-500"
                                        >
                                            <span className="material-symbols-outlined text-sm">close</span>
                                        </button>
                                    </div>
                                ))}
                            </div>

                            <div className="border-t border-slate-200 dark:border-white/10 pt-4">
                                <p className="text-xs font-bold text-slate-500 uppercase mb-2">Adicionar Participante</p>
                                <div className="grid grid-cols-2 gap-2">
                                    <select
                                        id="newParticipantProfessional"
                                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-sm"
                                    >
                                        <option value="">Selecionar...</option>
                                        {serviceStaff.filter(s => s.id !== item.staff_id).map(s => (
                                            <option key={s.id} value={s.id}>{s.name}</option>
                                        ))}
                                    </select>
                                    <select
                                        id="newParticipantRole"
                                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-sm"
                                    >
                                        <option value="assistant">Apoio</option>
                                        <option value="co_executor">Coexecutor</option>
                                    </select>
                                    <select
                                        id="newParticipantPayoutType"
                                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-sm"
                                    >
                                        <option value="percentage">Porcentagem</option>
                                        <option value="fixed">Valor Fixo</option>
                                    </select>
                                    <input
                                        id="newParticipantPayoutValue"
                                        type="number"
                                        placeholder="Valor"
                                        className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-sm"
                                    />
                                </div>
                                <button
                                    onClick={() => {
                                        const proId = (document.getElementById('newParticipantProfessional') as HTMLSelectElement).value;
                                        const proName = staff.find(s => s.id === proId)?.name || 'Profissional';
                                        const role = (document.getElementById('newParticipantRole') as HTMLSelectElement).value as ExecutionRole;
                                        const payoutType = (document.getElementById('newParticipantPayoutType') as HTMLSelectElement).value as PayoutType;
                                        const payoutValue = parseFloat((document.getElementById('newParticipantPayoutValue') as HTMLInputElement).value) || 0;
                                        
                                        if (proId && payoutValue > 0) {
                                            addParticipant(item.id, proId, proName, role, payoutType, payoutValue);
                                        }
                                    }}
                                    className="w-full mt-3 py-2 bg-primary text-night rounded-lg text-sm font-bold hover:bg-primary/90"
                                >
                                    Adicionar
                                </button>
                            </div>

                            <div className="bg-emerald-50 dark:bg-emerald-500/10 rounded-lg p-3">
                                <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase mb-1">Resumo Financeiro</p>
                                <div className="space-y-1">
                                    <div className="flex justify-between text-sm">
                                        <span className="text-slate-600 dark:text-slate-300">Valor total do {serviceLabelLower}</span>
                                        <span className="font-bold text-slate-900 dark:text-white">R$ {item.price.toFixed(2)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm">
                                        <span className="text-slate-600 dark:text-slate-300">Total rateio</span>
                                        <span className="font-bold text-slate-900 dark:text-white">R$ {calculateTotalPayouts(item.price, item.execution_participants || []).toFixed(2)}</span>
                                    </div>
                                    {(item.execution_participants?.length ?? 0) > 0 && (
                                        <div className="flex justify-between text-sm border-t border-emerald-200 dark:border-emerald-500/20 pt-1 mt-1">
                                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">Receita única (sem duplicar)</span>
                                            <span className="font-bold text-emerald-600">R$ {item.price.toFixed(2)}</span>
                                        </div>
                                    )}
                                </div>
                            </div>

                            <button
                                onClick={() => { setIsSharedExecutionModalOpen(false); setSharedExecutionItemId(null); }}
                                className="w-full py-3 bg-slate-900 dark:bg-white text-white dark:text-slate-900 rounded-xl font-bold"
                            >
                                Fechar
                            </button>
                        </div>
                    );
                })()}
            </Modal>

            <Modal
                isOpen={isUnlockModalOpen}
                onClose={() => { if (!isUnlockingComanda) setIsUnlockModalOpen(false); }}
                title={`Desbloquear ${checkoutCopy.orderLabel}`}
                maxWidth="md"
            >
                <div className="space-y-4">
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                        Informe o motivo gerencial para liberar esta {checkoutCopy.orderLabel.toLowerCase()} antes da data do agendamento. Essa ação fica registrada na auditoria.
                    </p>
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Motivo obrigatório
                        </label>
                        <textarea
                            rows={3}
                            value={unlockReason}
                            onChange={(e) => setUnlockReason(e.target.value)}
                            placeholder="Ex.: Cliente adiantou atendimento para hoje"
                            className="w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] p-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
                        />
                    </div>
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            disabled={isUnlockingComanda}
                            onClick={() => setIsUnlockModalOpen(false)}
                            className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-sm font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={isUnlockingComanda || !unlockReason.trim()}
                            onClick={handleManualUnlockComanda}
                            className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-sm font-bold transition-colors"
                        >
                            {isUnlockingComanda ? 'Desbloqueando...' : 'Confirmar desbloqueio'}
                        </button>
                    </div>
                </div>
            </Modal>

            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

            <Modal
                isOpen={isShortcutsHelpOpen}
                onClose={() => setIsShortcutsHelpOpen(false)}
                title="Atalhos Rápidos do Checkout"
                maxWidth="md"
            >
                <div className="space-y-3">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                        Use os atalhos abaixo no desktop para operar o PDV sem tirar as mãos do teclado. Atalhos de letras/números são ignorados enquanto você digita em campos de texto.
                    </p>
                    <div className="divide-y divide-slate-100 dark:divide-white/5 rounded-xl border border-slate-200 dark:border-border-dark overflow-hidden">
                        {CHECKOUT_SHORTCUTS.map((sc) => (
                            <div
                                key={sc.combo}
                                className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white dark:bg-surface-dark text-xs"
                            >
                                <div>
                                    <span className="font-bold text-slate-800 dark:text-slate-200">{sc.label}</span>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{sc.description}</p>
                                </div>
                                <kbd className="shrink-0 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-white/5 px-2 py-1 font-mono text-[11px] font-bold text-slate-700 dark:text-slate-200">
                                    {sc.combo}
                                </kbd>
                            </div>
                        ))}
                    </div>
                </div>
            </Modal>
        </div>
    );
};

export default Checkout;
