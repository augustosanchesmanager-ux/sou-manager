import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ExternalLink, Minus, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import Modal from '../../components/ui/Modal';
import { formatCurrency } from '../../shared/format/currency';
import { buildCheckoutEditUrl } from '../../src/lib/routing/checkoutReturn';
import type { EditableComandaItemDraft } from '../../application/checkout/comandaEdit';
import type { ChefClubClientCredits } from '../../src/lib/supabase/chefClub';
import type {
    AREntry,
    OpenComandaDetail,
    PaymentMethod,
    SettlementMode,
} from './types';
import { getShortId } from './types';

export interface SettlementCatalogOption {
    id: string;
    type: 'service' | 'product';
    name: string;
    price: number;
}

export interface SettlementStaffOption {
    id: string;
    name: string;
}

export interface SettlementModalProps {
    isOpen: boolean;
    onClose: () => void;
    entry: AREntry | null;
    detail: OpenComandaDetail | null;
    settlementGross: number;
    settlementDiscount: number;
    settlementNet: number;
    settlementDifference: number;
    settlementMode: SettlementMode;
    onSettlementModeChange: (mode: SettlementMode) => void;
    settlementPaidAmount: string;
    onSettlementPaidAmountChange: (amount: string) => void;
    settlementPaymentMethod: PaymentMethod;
    onSettlementPaymentMethodChange: (method: PaymentMethod) => void;
    settlementPaymentDate: string;
    onSettlementPaymentDateChange: (date: string) => void;
    settlementNotes: string;
    onSettlementNotesChange: (notes: string) => void;
    settlementZeroReason: string;
    onSettlementZeroReasonChange: (reason: string) => void;
    settlementZeroPin?: string;
    onSettlementZeroPinChange?: (pin: string) => void;
    settlementClubCredits: ChefClubClientCredits | null;
    settlementClubCreditsLoading: boolean;
    settlementClubCanCover: boolean;
    canUseAdministrativeZeroClose: boolean;
    isSubmitting: boolean;
    onConfirm: () => void;
    draftItems?: EditableComandaItemDraft[];
    draftDiscount?: string;
    onDraftDiscountChange?: (value: string) => void;
    onAddDraftItem?: (option: SettlementCatalogOption, staffId: string | null) => void;
    onUpdateDraftItemQuantity?: (localKey: string, delta: number) => void;
    onRemoveDraftItem?: (localKey: string) => void;
    catalogOptions?: SettlementCatalogOption[];
    staffOptions?: SettlementStaffOption[];
    catalogLoading?: boolean;
    hasDraftChanges?: boolean;
    isSavingDraftOnly?: boolean;
    onSaveDraftOnly?: () => void;
}

const SettlementModal: React.FC<SettlementModalProps> = ({
    isOpen,
    onClose,
    entry,
    detail,
    settlementGross,
    settlementDiscount,
    settlementNet,
    settlementDifference,
    settlementMode,
    onSettlementModeChange,
    settlementPaidAmount,
    onSettlementPaidAmountChange,
    settlementPaymentMethod,
    onSettlementPaymentMethodChange,
    settlementPaymentDate,
    onSettlementPaymentDateChange,
    settlementNotes,
    onSettlementNotesChange,
    settlementZeroReason,
    onSettlementZeroReasonChange,
    settlementZeroPin = '',
    onSettlementZeroPinChange,
    settlementClubCredits,
    settlementClubCreditsLoading,
    settlementClubCanCover,
    canUseAdministrativeZeroClose,
    isSubmitting,
    onConfirm,
    draftItems,
    draftDiscount = '0',
    onDraftDiscountChange,
    onAddDraftItem,
    onUpdateDraftItemQuantity,
    onRemoveDraftItem,
    catalogOptions = [],
    staffOptions = [],
    catalogLoading = false,
    hasDraftChanges = false,
    isSavingDraftOnly = false,
    onSaveDraftOnly,
}) => {
    const navigate = useNavigate();
    const [isEditingItems, setIsEditingItems] = useState(false);
    const [catalogSearch, setCatalogSearch] = useState('');
    const [catalogTypeFilter, setCatalogTypeFilter] = useState<'service' | 'product'>('service');
    const [selectedCatalogStaffId, setSelectedCatalogStaffId] = useState<string>(detail?.mainStaffId || '');

    useEffect(() => {
        setIsEditingItems(false);
        setCatalogSearch('');
        setSelectedCatalogStaffId(detail?.mainStaffId || '');
    }, [entry?.id, isOpen, detail?.mainStaffId]);

    const filteredCatalog = useMemo(() => {
        const term = catalogSearch.trim().toLowerCase();
        return catalogOptions
            .filter((item) => item.type === catalogTypeFilter)
            .filter((item) => (!term ? true : item.name.toLowerCase().includes(term)))
            .slice(0, 12);
    }, [catalogOptions, catalogSearch, catalogTypeFilter]);

    if (!entry) return null;

    const canEditInline = Boolean(draftItems && onAddDraftItem && onUpdateDraftItemQuantity && onRemoveDraftItem);
    const effectiveStaffId = selectedCatalogStaffId || detail?.mainStaffId || staffOptions[0]?.id || null;
    const busy = isSubmitting || isSavingDraftOnly;

    const footer = (
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between w-full">
            <div>
                {hasDraftChanges && onSaveDraftOnly && (
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={onSaveDraftOnly}
                        isLoading={isSavingDraftOnly}
                        disabled={busy || (draftItems?.length ?? 0) === 0}
                    >
                        <Save className="size-3.5 mr-1.5 inline" />
                        {isSavingDraftOnly ? 'Salvando...' : 'Salvar ajustes (manter aberta)'}
                    </Button>
                )}
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
                <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
                    Cancelar
                </Button>
                <Button
                    type="button"
                    onClick={onConfirm}
                    isLoading={isSubmitting}
                    disabled={busy || (canEditInline && (draftItems?.length ?? 0) === 0)}
                >
                    {isSubmitting
                        ? 'Registrando...'
                        : hasDraftChanges
                            ? 'Salvar ajustes e dar baixa'
                            : 'Confirmar baixa'}
                </Button>
            </div>
        </div>
    );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title="Dar baixa financeira"
            maxWidth="3xl"
            footer={footer}
        >
            <div className="space-y-5">
                <p className="-mt-2 text-xs text-slate-500">
                    A baixa será registrada pela RPC financeira central.
                </p>

                <div className="rounded-xl bg-slate-50 p-4 text-sm dark:bg-white/5">
                    <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Cliente</p>
                            <strong className="mt-1 block text-base text-slate-900 dark:text-white">{entry.clientName}</strong>
                            {entry.clientPhone && (
                                <p className="mt-1 text-xs font-semibold text-slate-500">{entry.clientPhone}</p>
                            )}
                            <p className="mt-2 text-xs text-slate-500">
                                Comanda #{getShortId(entry.id)} · {detail?.status || entry.status}
                            </p>
                        </div>
                        <div className="text-left md:text-right">
                            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Abertura</p>
                            <p className="mt-1 font-semibold text-slate-900 dark:text-white">
                                {new Date(entry.dateValue).toLocaleString('pt-BR')}
                            </p>
                            <p className="mt-2 text-xs text-slate-500">
                                Profissional principal: {detail?.mainStaffName || 'Não informado'}
                            </p>
                        </div>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-4">
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-border-dark dark:bg-background-dark">
                            <p className="text-[11px] font-bold uppercase text-slate-400">Subtotal bruto</p>
                            <p className="mt-1 font-black text-slate-900 dark:text-white">{formatCurrency(settlementGross)}</p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-border-dark dark:bg-background-dark">
                            <p className="text-[11px] font-bold uppercase text-slate-400">Desconto</p>
                            <p className={`mt-1 font-black ${settlementDiscount > 0 ? 'text-amber-600 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
                                {formatCurrency(settlementDiscount)}
                            </p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-border-dark dark:bg-background-dark">
                            <p className="text-[11px] font-bold uppercase text-slate-400">Valor líquido</p>
                            <p className="mt-1 font-black text-emerald-600 dark:text-emerald-400">{formatCurrency(settlementNet)}</p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-border-dark dark:bg-background-dark">
                            <p className="text-[11px] font-bold uppercase text-slate-400">Diferença do pago</p>
                            <p className={`mt-1 font-black ${Math.abs(settlementDifference) > 0.009 ? 'text-amber-600 dark:text-amber-300' : 'text-slate-900 dark:text-white'}`}>
                                {formatCurrency(settlementDifference)}
                            </p>
                        </div>
                    </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-border-dark">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-border-dark">
                        <div>
                            <p className="text-sm font-black text-slate-900 dark:text-white">Itens da comanda</p>
                            <p className="text-xs text-slate-500">
                                {isEditingItems
                                    ? 'Adicione itens, ajuste quantidades ou desconto antes de baixar.'
                                    : 'Confira os itens ou edite aqui mesmo sem ir pro Checkout.'}
                            </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            {canEditInline && (
                                <button
                                    type="button"
                                    onClick={() => setIsEditingItems((prev) => !prev)}
                                    disabled={busy}
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold shadow-sm transition ${
                                        isEditingItems
                                            ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-200 dark:hover:bg-white/5'
                                    }`}
                                >
                                    <Pencil className="size-3.5" />
                                    {isEditingItems ? 'Concluir edição' : 'Editar itens / desconto'}
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => {
                                    onClose();
                                    navigate(
                                        entry?.id
                                            ? buildCheckoutEditUrl(entry.id, '/accounts-receivable?tab=comandas')
                                            : '/checkout',
                                    );
                                }}
                                title="Abrir esta comanda no Checkout completo (split, maquininha ou rateio avançado)."
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-border-dark dark:bg-card-dark dark:text-slate-200 dark:hover:bg-white/5"
                            >
                                <ExternalLink className="size-3.5" />
                                Checkout completo
                            </button>
                        </div>
                    </div>

                    {isEditingItems && canEditInline && (
                        <div className="space-y-3 border-b border-slate-200 bg-slate-50/70 p-4 dark:border-border-dark dark:bg-white/5">
                            <div className="grid gap-3 md:grid-cols-3">
                                <label className="grid gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                                    Desconto (R$)
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        inputMode="decimal"
                                        value={draftDiscount}
                                        onChange={(e) => onDraftDiscountChange?.(e.target.value)}
                                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-bold outline-none focus:border-primary dark:border-border-dark dark:bg-background-dark"
                                    />
                                </label>
                                <label className="grid gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                                    Profissional do novo item
                                    <select
                                        value={effectiveStaffId || ''}
                                        onChange={(e) => setSelectedCatalogStaffId(e.target.value)}
                                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary dark:border-border-dark dark:bg-background-dark"
                                    >
                                        <option value="">Sem profissional</option>
                                        {staffOptions.map((staff) => (
                                            <option key={staff.id} value={staff.id}>
                                                {staff.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <div className="grid gap-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                                    Adicionar item do catálogo
                                    <div className="flex gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setCatalogTypeFilter('service')}
                                            className={`flex-1 rounded-lg border px-2 py-2 text-xs font-bold transition ${
                                                catalogTypeFilter === 'service'
                                                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                    : 'border-slate-200 bg-white text-slate-600 dark:border-border-dark dark:bg-background-dark dark:text-slate-300'
                                            }`}
                                        >
                                            Serviços
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setCatalogTypeFilter('product')}
                                            className={`flex-1 rounded-lg border px-2 py-2 text-xs font-bold transition ${
                                                catalogTypeFilter === 'product'
                                                    ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                                    : 'border-slate-200 bg-white text-slate-600 dark:border-border-dark dark:bg-background-dark dark:text-slate-300'
                                            }`}
                                        >
                                            Produtos
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <input
                                type="search"
                                value={catalogSearch}
                                onChange={(e) => setCatalogSearch(e.target.value)}
                                placeholder={`Buscar ${catalogTypeFilter === 'service' ? 'serviço' : 'produto'} para adicionar...`}
                                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-primary dark:border-border-dark dark:bg-background-dark"
                            />

                            {catalogLoading ? (
                                <p className="text-xs text-slate-500">Carregando catálogo...</p>
                            ) : filteredCatalog.length > 0 ? (
                                <div className="flex flex-wrap gap-2">
                                    {filteredCatalog.map((option) => (
                                        <button
                                            key={`${option.type}-${option.id}`}
                                            type="button"
                                            onClick={() => onAddDraftItem?.(option, effectiveStaffId)}
                                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 shadow-sm transition hover:border-amber-500 hover:bg-amber-500/10 dark:border-border-dark dark:bg-background-dark dark:text-slate-200"
                                        >
                                            <Plus className="size-3.5 text-amber-600" />
                                            <span>{option.name}</span>
                                            <span className="text-emerald-600 dark:text-emerald-400">
                                                {formatCurrency(option.price)}
                                            </span>
                                        </button>
                                    ))}
                                </div>
                            ) : (
                                <p className="text-xs text-slate-500">Nenhum item encontrado no catálogo.</p>
                            )}
                        </div>
                    )}

                    {canEditInline && draftItems ? (
                        draftItems.length > 0 ? (
                            <div className="divide-y divide-slate-100 dark:divide-white/5">
                                {draftItems.map((item) => (
                                    <div key={item.localKey} className="p-4">
                                        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-500 dark:bg-white/5">
                                                        {item.type === 'service' ? 'Serviço' : 'Produto'}
                                                    </span>
                                                    {item.participants.length > 0 && (
                                                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">
                                                            Compartilhado
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">{item.name}</p>
                                                <p className="mt-1 text-xs text-slate-500">Responsável: {item.staffName}</p>
                                            </div>
                                            <div className="flex items-center justify-between gap-4 md:justify-end">
                                                {isEditingItems && (
                                                    <div className="flex items-center gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => onUpdateDraftItemQuantity?.(item.localKey, -1)}
                                                            aria-label={`Diminuir quantidade de ${item.name}`}
                                                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-border-dark dark:bg-background-dark dark:text-slate-200"
                                                        >
                                                            <Minus className="size-3.5" />
                                                        </button>
                                                        <span className="min-w-6 text-center text-xs font-black text-slate-900 dark:text-white">
                                                            {item.quantity}
                                                        </span>
                                                        <button
                                                            type="button"
                                                            onClick={() => onUpdateDraftItemQuantity?.(item.localKey, 1)}
                                                            aria-label={`Aumentar quantidade de ${item.name}`}
                                                            className="inline-flex size-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-border-dark dark:bg-background-dark dark:text-slate-200"
                                                        >
                                                            <Plus className="size-3.5" />
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => onRemoveDraftItem?.(item.localKey)}
                                                            disabled={draftItems.length <= 1}
                                                            title={draftItems.length <= 1 ? 'A comanda precisa de ao menos 1 item (ou use Cancelar comanda)' : 'Remover item'}
                                                            aria-label={`Remover ${item.name}`}
                                                            className="inline-flex size-7 items-center justify-center rounded-lg border border-rose-500/20 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                                                        >
                                                            <Trash2 className="size-3.5" />
                                                        </button>
                                                    </div>
                                                )}
                                                <div className="text-left md:text-right">
                                                    <p className="text-sm font-black text-slate-900 dark:text-white">
                                                        {formatCurrency(item.quantity * item.unitPrice)}
                                                    </p>
                                                    <p className="mt-1 text-xs text-slate-500">
                                                        {item.quantity} x {formatCurrency(item.unitPrice)}
                                                    </p>
                                                </div>
                                            </div>
                                        </div>

                                        {item.participants.length > 0 && (
                                            <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-white/5">
                                                <p className="text-[11px] font-black uppercase tracking-[0.14em] text-slate-400">Participação lançada</p>
                                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                                    {item.participants.map((participant) => (
                                                        <div key={participant.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-border-dark dark:bg-background-dark">
                                                            <p className="font-bold text-slate-900 dark:text-white">{participant.staffName}</p>
                                                            <p className="mt-1 text-slate-500">
                                                                {participant.payoutType} · {participant.payoutValue}
                                                            </p>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="p-4 text-sm text-rose-500 font-semibold">
                                Adicione ao menos um item antes de salvar ou confirmar a baixa.
                            </div>
                        )
                    ) : detail?.items.length ? (
                        <div className="divide-y divide-slate-100 dark:divide-white/5">
                            {detail.items.map((item) => (
                                <div key={item.id} className="p-4">
                                    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-500 dark:bg-white/5">
                                                    {item.typeLabel}
                                                </span>
                                                {item.participants.length > 0 && (
                                                    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">
                                                        Compartilhado
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mt-2 text-sm font-bold text-slate-900 dark:text-white">{item.name}</p>
                                            <p className="mt-1 text-xs text-slate-500">Responsável: {item.staffName}</p>
                                        </div>
                                        <div className="text-left md:text-right">
                                            <p className="text-sm font-black text-slate-900 dark:text-white">{formatCurrency(item.total)}</p>
                                            <p className="mt-1 text-xs text-slate-500">
                                                {item.quantity} x {formatCurrency(item.unitPrice)}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="p-4 text-sm text-slate-500">
                            Nenhum item encontrado para esta comanda.
                        </div>
                    )}
                </div>

                <div className="grid gap-4">
                    <div className="grid gap-2">
                        <span className="text-sm font-bold text-slate-700 dark:text-slate-200">Tipo de baixa</span>
                        <div className="grid gap-2 md:grid-cols-2">
                            {[
                                { value: 'payment' as SettlementMode, label: 'Baixar com pagamento', helper: 'Cria receita real na RPC financeira.' },
                                ...(entry?.clientId
                                    ? [{ value: 'club_credit' as SettlementMode, label: 'Consumir crédito do Clube', helper: settlementClubCreditsLoading ? 'Carregando créditos...' : `${settlementClubCredits?.availableCredits || 0} crédito(s) disponível(is).` }]
                                    : []),
                                { value: 'house_courtesy' as SettlementMode, label: 'Cortesia da casa', helper: 'Sem entrada financeira, com motivo obrigatório.' },
                                { value: 'administrative_adjustment' as SettlementMode, label: 'Baixa administrativa', helper: 'Restrita a gerente/admin/superadmin.' },
                            ].map((option) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onClick={() => onSettlementModeChange(option.value)}
                                    disabled={
                                        (option.value === 'club_credit' && !settlementClubCanCover) ||
                                        (option.value === 'administrative_adjustment' && !canUseAdministrativeZeroClose)
                                    }
                                    className={`rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-50 ${
                                        settlementMode === option.value
                                            ? 'border-amber-500 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                            : 'border-slate-200 bg-white text-slate-600 dark:border-border-dark dark:bg-background-dark dark:text-slate-300'
                                    }`}
                                >
                                    <span className="block font-black">{option.label}</span>
                                    <span>{option.helper}</span>
                                </button>
                            ))}
                        </div>
                        {settlementMode !== 'payment' && (
                            <p className="rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                                Fechamento sem pagamento real. Não será criada transaction de receita no caixa.
                            </p>
                        )}
                    </div>

                    {settlementMode === 'payment' && (
                        <>
                            <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                Valor pago
                                <input
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    inputMode="decimal"
                                    value={settlementPaidAmount}
                                    onChange={(event) => onSettlementPaidAmountChange(event.target.value)}
                                    className="rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm outline-none focus:border-primary"
                                    placeholder="0,00"
                                />
                                <span className="text-xs font-medium text-slate-500">
                                    Pode ser diferente do total; a diferença fica registrada na auditoria financeira.
                                </span>
                            </label>

                            <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                Forma de pagamento
                                <select
                                    value={settlementPaymentMethod}
                                    onChange={(event) => onSettlementPaymentMethodChange(event.target.value as PaymentMethod)}
                                    className="rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm outline-none focus:border-primary"
                                >
                                    <option value="pix">Pix</option>
                                    <option value="cash">Dinheiro</option>
                                    <option value="credit">Cartão de crédito</option>
                                    <option value="debit">Cartão de débito</option>
                                    <option value="other">Outro</option>
                                </select>
                            </label>
                        </>
                    )}

                    {(settlementMode === 'house_courtesy' || settlementMode === 'administrative_adjustment') && (
                        <>
                            <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                Motivo obrigatório
                                <textarea
                                    value={settlementZeroReason}
                                    onChange={(event) => onSettlementZeroReasonChange(event.target.value)}
                                    rows={3}
                                    className="rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm outline-none focus:border-primary"
                                    placeholder="Explique a autorização e o motivo da baixa sem pagamento."
                                />
                            </label>
                            {onSettlementZeroPinChange && (
                                <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                                    Senha / PIN de Gerência (6 a 8 dígitos)
                                    <input
                                        type="password"
                                        inputMode="numeric"
                                        autoComplete="off"
                                        maxLength={8}
                                        value={settlementZeroPin}
                                        onChange={(event) => onSettlementZeroPinChange(event.target.value.replace(/\D/g, '').slice(0, 8))}
                                        className="rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm tracking-widest outline-none focus:border-primary"
                                        placeholder="Digite o PIN gerencial para autorizar"
                                    />
                                    <span className="text-xs font-medium text-slate-500">
                                        Obrigatório para qualquer comanda zerada fora do Club dos Chefes.
                                    </span>
                                </label>
                            )}
                        </>
                    )}

                    <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                        Data real do pagamento
                        <input
                            type="datetime-local"
                            value={settlementPaymentDate}
                            onChange={(event) => onSettlementPaymentDateChange(event.target.value)}
                            className="rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm outline-none focus:border-primary"
                        />
                    </label>

                    <label className="grid gap-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
                        Observacao
                        <textarea
                            value={settlementNotes}
                            onChange={(event) => onSettlementNotesChange(event.target.value)}
                            rows={3}
                            className="resize-none rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-background-dark px-3 py-2.5 text-sm outline-none focus:border-primary"
                            placeholder="Opcional"
                        />
                    </label>
                </div>
            </div>
        </Modal>
    );
};

export default SettlementModal;
