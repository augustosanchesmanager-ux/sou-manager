import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Modal from '../components/ui/Modal';
import { useAuth } from '../context/AuthContext';
import { fetchSmartReturnData } from '../src/modules/smartReturn/smartReturnService';
import type {
    RfmSegment,
    SmartReturnData,
    SmartReturnFilterTab,
    SmartReturnInactivityStatus,
    SmartReturnKPIs,
    SmartReturnRecord,
} from '../src/modules/smartReturn/types';
import { buildWhatsAppUrl } from '../src/lib/utils/phone';

const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);

/* ─── Badge Components ───────────────────────────────────────── */
const RfmBadge: React.FC<{ segment: RfmSegment; label: string }> = ({ segment, label }) => {
    const config: Record<RfmSegment, { icon: string; cls: string }> = {
        champion: {
            icon: 'hotel_class',
            cls: 'bg-[#B88A44]/15 text-[#9A6F2D] dark:text-[#E3C382] border border-[#B88A44]/35',
        },
        loyal: {
            icon: 'verified',
            cls: 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25',
        },
        promising: {
            icon: 'trending_up',
            cls: 'bg-teal-50 dark:bg-teal-950/25 text-teal-700 dark:text-teal-400 border border-teal-500/25',
        },
        at_risk: {
            icon: 'fmd_bad',
            cls: 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-400 border border-amber-500/30',
        },
        hibernating: {
            icon: 'bedtime',
            cls: 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-white/10',
        },
    };

    const current = config[segment] || config.hibernating;

    return (
        <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${current.cls}`}
            title={`Segmentação RFM: ${label}`}
        >
            <span className="material-symbols-outlined text-xs">{current.icon}</span>
            {label}
        </span>
    );
};

const InactivityBadge: React.FC<{ status: SmartReturnInactivityStatus }> = ({ status }) => {
    const map = {
        up_to_date: {
            label: 'No Prazo',
            icon: 'check_circle',
            cls: 'bg-emerald-50 dark:bg-emerald-950/25 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25',
        },
        attention: {
            label: 'Janela de Retorno',
            icon: 'schedule',
            cls: 'bg-teal-50 dark:bg-teal-950/25 text-teal-700 dark:text-teal-400 border border-teal-500/25',
        },
        risk: {
            label: 'Em Risco',
            icon: 'warning',
            cls: 'bg-[#FFF6E5] dark:bg-[#2B2110] text-[#9A6F2D] dark:text-[#E3C382] border border-[#B88A44]/30',
        },
        inactive: {
            label: 'Inativo',
            icon: 'person_off',
            cls: 'bg-rose-50 dark:bg-rose-950/25 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50',
        },
    };
    const { label, icon, cls } = map[status] || map.inactive;
    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap ${cls}`}>
            <span className="material-symbols-outlined text-sm">{icon}</span>
            {label}
        </span>
    );
};

/* ─── Main Component ─────────────────────────────────────────── */
const SmartReturn: React.FC = () => {
    const navigate = useNavigate();
    const { tenantId, tenant } = useAuth();

    const [data, setData] = useState<SmartReturnData>({
        records: [],
        kpis: { totalClients: 0, upToDate: 0, attention: 0, risk: 0, inactive: 0, championsCount: 0, atRiskRevenue: 0 },
        publicBookingUrl: null,
        shopName: tenant?.name?.trim() || 'Barbearia',
    });
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState<SmartReturnFilterTab>('attention');
    const [selectedRfm, setSelectedRfm] = useState<'all' | RfmSegment>('all');
    const [sortBy, setSortBy] = useState<'days_desc' | 'spent_desc' | 'visits_desc' | 'name_asc'>('days_desc');
    const [search, setSearch] = useState('');

    const [selectedClient, setSelectedClient] = useState<SmartReturnRecord | null>(null);
    const [whatsappMessage, setWhatsappMessage] = useState('');

    /* ─── Fetch Data (via SmartReturnService - Zero .from() in UI) ─ */
    const loadSmartReturn = useCallback(async () => {
        setLoading(true);
        if (!tenantId) {
            setData({
                records: [],
                kpis: {
                    totalClients: 0,
                    upToDate: 0,
                    attention: 0,
                    risk: 0,
                    inactive: 0,
                    championsCount: 0,
                    atRiskRevenue: 0,
                },
                publicBookingUrl: null,
                shopName: '',
            });
            setLoading(false);
            return;
        }

        try {
            const res = await fetchSmartReturnData({
                tenantId,
                tenantSlug: tenant?.slug,
                shopName: tenant?.name?.trim(),
            });
            setData(res);
        } catch (error) {
            console.error('Erro ao carregar dados do Motor de Retorno:', error);
        } finally {
            setLoading(false);
        }
    }, [tenantId, tenant?.slug, tenant?.name]);

    useEffect(() => {
        loadSmartReturn();
    }, [loadSmartReturn]);

    /* ─── Derived Records ───────────────────────────────────────── */
    const filteredRecords = useMemo(() => {
        const query = search.trim().toLowerCase();
        return data.records
            .filter((c) => activeTab === 'all' || c.status === activeTab)
            .filter((c) => selectedRfm === 'all' || c.rfmSegment === selectedRfm)
            .filter((c) => {
                if (!query) return true;
                return (
                    c.name.toLowerCase().includes(query) ||
                    c.rawPhone.includes(query) ||
                    c.phone.toLowerCase().includes(query) ||
                    (c.lastStaffName && c.lastStaffName.toLowerCase().includes(query))
                );
            })
            .sort((a, b) => {
                if (sortBy === 'spent_desc') return b.totalSpent - a.totalSpent;
                if (sortBy === 'visits_desc') return b.totalVisits - a.totalVisits;
                if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
                return b.daysSinceLastVisit - a.daysSinceLastVisit;
            });
    }, [data.records, activeTab, selectedRfm, sortBy, search]);

    /* ─── Modal Actions ─────────────────────────────────────────── */
    const handleOpenWhatsAppModal = (client: SmartReturnRecord) => {
        setSelectedClient(client);
        setWhatsappMessage(client.suggestedMessage);
    };

    const finalWhatsAppUrl = useMemo(() => {
        if (!selectedClient) return null;
        return buildWhatsAppUrl(selectedClient.name, selectedClient.rawPhone, whatsappMessage);
    }, [selectedClient, whatsappMessage]);

    return (
        <div className="space-y-6 animate-fade-in pb-12">
            {/* Cabeçalho */}
            <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink dark:text-white">
                        Motor de Retorno
                    </h1>
                    <p className="text-sm text-ink-soft mt-0.5">
                        Clientes no ciclo ideal de retorno e ausentes para reativação via WhatsApp.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={loadSmartReturn}
                    disabled={loading}
                    className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark hover:border-primary/40 text-sm font-semibold text-ink dark:text-white transition-colors disabled:opacity-50 self-start sm:self-auto"
                >
                    <span className={`material-symbols-outlined text-base text-ink-soft ${loading ? 'animate-spin' : ''}`}>
                        refresh
                    </span>
                    Atualizar
                </button>
            </header>

            {/* Bloco Dominante: Receita em Risco (ou Clientes para Chamar) + 4 faixas subordinadas clicáveis */}
            <section
                className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
                    data.kpis.atRiskRevenue > 0
                        ? 'border-amber-500/40 bg-amber-500/[0.04] dark:bg-amber-500/10'
                        : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
                }`}
            >
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <span className={`text-xs font-semibold block ${data.kpis.atRiskRevenue > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-ink-soft'}`}>
                            {data.kpis.atRiskRevenue > 0 ? 'Receita em risco de retorno' : 'Clientes na janela de retorno'}
                        </span>
                        <p className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
                            {data.kpis.atRiskRevenue > 0
                                ? formatCurrency(data.kpis.atRiskRevenue)
                                : String(data.kpis.attention + data.kpis.risk)}
                        </p>
                        <p className="mt-2 text-xs text-ink-soft">
                            {data.kpis.attention + data.kpis.risk} cliente(s) prioritário(s) para acionar · {data.kpis.championsCount} VIP(s) na base
                        </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab(data.kpis.risk > 0 ? 'risk' : 'attention');
                                setSelectedRfm('all');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-bold text-night bg-primary hover:bg-primary-dark rounded-xl shadow-xs transition-colors"
                        >
                            {data.kpis.risk > 0 ? `Resgatar Em Risco (${data.kpis.risk})` : 'Ver Janela de Retorno'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab('all');
                                setSelectedRfm('champion');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-ink dark:text-white bg-cream/60 dark:bg-surface-dark border border-line dark:border-border-dark hover:border-primary/40 rounded-xl transition-colors"
                        >
                            VIPs ({data.kpis.championsCount})
                        </button>
                    </div>
                </div>

                <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 md:grid-cols-4 gap-4">
                    {[
                        { key: 'attention' as SmartReturnFilterTab, label: 'Janela de retorno', value: data.kpis.attention, sub: '20 a 35 dias', tone: 'text-primary-dark dark:text-primary' },
                        { key: 'risk' as SmartReturnFilterTab, label: 'Em risco', value: data.kpis.risk, sub: '36 a 60 dias', tone: data.kpis.risk > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-ink dark:text-white' },
                        { key: 'inactive' as SmartReturnFilterTab, label: 'Inativos', value: data.kpis.inactive, sub: '> 60 dias', tone: data.kpis.inactive > 0 ? 'text-danger' : 'text-ink-soft' },
                        { key: 'up_to_date' as SmartReturnFilterTab, label: 'No prazo', value: data.kpis.upToDate, sub: '< 20 dias', tone: 'text-success' },
                    ].map((item) => (
                        <button
                            key={item.key}
                            type="button"
                            onClick={() => setActiveTab(item.key)}
                            className={`text-left rounded-xl p-2 -m-2 transition-colors hover:bg-cream/60 dark:hover:bg-white/5 ${
                                activeTab === item.key ? 'ring-1 ring-primary/40 bg-primary/5' : ''
                            }`}
                        >
                            <span className="text-xs text-ink-soft block">{item.label}</span>
                            <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${item.tone}`}>
                                {item.value}
                            </span>
                            <span className="text-xs text-ink-soft">{item.sub}</span>
                        </button>
                    ))}
                </div>
            </section>

            {/* Filter Tabs + RFM Selector + Sort + Search */}
            <div className="card-boutique p-5 space-y-4">
                <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-2">
                        {([
                            { key: 'attention' as SmartReturnFilterTab, label: 'Janela de Retorno', count: data.kpis.attention, highlight: 'text-teal-700 dark:text-teal-400' },
                            { key: 'risk' as SmartReturnFilterTab, label: 'Em Risco', count: data.kpis.risk, highlight: 'text-[#9A6F2D] dark:text-[#E3C382]' },
                            { key: 'inactive' as SmartReturnFilterTab, label: 'Inativos', count: data.kpis.inactive, highlight: 'text-rose-500 dark:text-rose-400' },
                            { key: 'up_to_date' as SmartReturnFilterTab, label: 'No Prazo', count: data.kpis.upToDate, highlight: 'text-emerald-500' },
                            { key: 'all' as SmartReturnFilterTab, label: 'Todos', count: data.records.length, highlight: 'text-slate-400' },
                        ] as const).map((tab) => (
                            <button
                                key={tab.key}
                                onClick={() => setActiveTab(tab.key)}
                                className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                                    activeTab === tab.key
                                        ? 'bg-primary text-night shadow-md shadow-primary/20'
                                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-white/10'
                                }`}
                            >
                                {tab.label}
                                <span
                                    className={`size-5 inline-flex items-center justify-center rounded-full text-[10px] font-black ${
                                        activeTab === tab.key ? 'bg-white/20 text-white' : 'bg-slate-200 dark:bg-white/10'
                                    }`}
                                >
                                    {tab.count}
                                </span>
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full md:max-w-xs">
                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg">search</span>
                        <input
                            type="text"
                            placeholder="Buscar cliente, telefone, barbeiro..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-primary"
                        />
                    </div>
                </div>

                {/* Sub-bar: RFM Segment filter and Sort */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-400 font-bold uppercase tracking-wider text-[10px] flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs">tune</span>
                            Segmento RFM:
                        </span>
                        {([
                            { key: 'all', label: 'Todos os Segmentos' },
                            { key: 'champion', label: 'VIP / Campeão' },
                            { key: 'loyal', label: 'Leal' },
                            { key: 'promising', label: 'Promissor' },
                            { key: 'at_risk', label: 'Em Risco' },
                            { key: 'hibernating', label: 'Hibernando' },
                        ] as const).map((rfm) => (
                            <button
                                key={rfm.key}
                                onClick={() => setSelectedRfm(rfm.key as any)}
                                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all whitespace-nowrap ${
                                    selectedRfm === rfm.key
                                        ? 'bg-[#B88A44]/20 text-[#9A6F2D] dark:text-[#E3C382] border border-[#B88A44]/40 font-black'
                                        : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                }`}
                            >
                                {rfm.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex items-center gap-2 ml-auto">
                        <span className="text-slate-400 text-[10px] font-bold uppercase tracking-wider">Ordenar por:</span>
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value as any)}
                            className="bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none focus:ring-1 focus:ring-primary"
                        >
                            <option value="days_desc">Mais dias sem visita</option>
                            <option value="spent_desc">Maior LTV (Total Gasto)</option>
                            <option value="visits_desc">Mais Visitas</option>
                            <option value="name_asc">Nome (A-Z)</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Records Table */}
            <div className="card-boutique overflow-hidden">
                {loading ? (
                    <div className="flex flex-col items-center justify-center py-20 gap-4">
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-dark" />
                        <p className="text-sm text-slate-500 font-medium">Analisando ciclo de retorno e histórico de atendimentos...</p>
                    </div>
                ) : filteredRecords.length === 0 ? (
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                        <p className="text-sm text-ink-soft">
                            <strong className="text-ink dark:text-white">Nenhum cliente encontrado</strong> — {search ? 'nenhum resultado corresponde à busca.' : 'não há clientes nesta faixa de retorno.'}
                        </p>
                        {(activeTab !== 'all' || selectedRfm !== 'all' || search) && (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('all');
                                    setSelectedRfm('all');
                                    setSearch('');
                                }}
                                className="px-3 py-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs font-semibold text-ink dark:text-white hover:border-primary/40 shrink-0"
                            >
                                Ver todos os clientes
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full">
                            <thead>
                                <tr className="text-left text-[11px] font-black text-slate-500 bg-slate-50 dark:bg-white/[0.03] border-b border-slate-100 dark:border-white/5 uppercase tracking-wider">
                                    <th className="px-6 py-4">Cliente &amp; RFM</th>
                                    <th className="px-6 py-4">Última Visita</th>
                                    <th className="px-6 py-4">Ciclo de Retorno</th>
                                    <th className="px-6 py-4">Histórico &amp; LTV</th>
                                    <th className="px-6 py-4 text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                                {filteredRecords.map((client) => (
                                    <tr key={client.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02] transition-colors group">
                                        {/* Client Info + RFM */}
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                {client.avatar ? (
                                                    <img
                                                        src={client.avatar}
                                                        alt={client.name}
                                                        className="size-10 rounded-full object-cover shrink-0 border border-slate-200 dark:border-white/10"
                                                    />
                                                ) : (
                                                    <div className="size-10 rounded-full bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center font-black text-slate-600 dark:text-slate-300 text-sm">
                                                        {client.name[0]?.toUpperCase() || 'C'}
                                                    </div>
                                                )}
                                                <div className="space-y-1">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <p className="text-sm font-bold text-slate-900 dark:text-white">{client.name}</p>
                                                        {client.isClubMember && (
                                                            <span
                                                                title={client.clubPlanName || 'Membro do Clube dos Chefes'}
                                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-black bg-[#B88A44]/15 text-[#9A6F2D] dark:text-[#E3C382] border border-[#B88A44]/30"
                                                            >
                                                                <span className="material-symbols-outlined text-xs">workspace_premium</span>
                                                                {client.clubPlanName || 'Clube'}
                                                            </span>
                                                        )}
                                                        <RfmBadge segment={client.rfmSegment} label={client.rfmSegmentLabel} />
                                                    </div>
                                                    <p className="text-xs text-slate-500 font-mono">
                                                        {client.phone || 'Sem telefone cadastrado'}
                                                    </p>
                                                </div>
                                            </div>
                                        </td>

                                        {/* Last Visit */}
                                        <td className="px-6 py-4">
                                            <div className="space-y-0.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                                                        {client.daysSinceLastVisit === 0 ? 'Hoje' : `${client.daysSinceLastVisit} dias atrás`}
                                                    </span>
                                                    {client.hasUpcomingAppointment && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                                                            <span className="material-symbols-outlined text-[11px]">event_available</span>
                                                            Agendado
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="text-[11px] text-slate-500">
                                                    Data: {client.lastVisitFormatted}
                                                </p>
                                                {client.lastStaffName && (
                                                    <p className="text-[11px] text-slate-400 dark:text-slate-500 flex items-center gap-1">
                                                        <span className="material-symbols-outlined text-xs">content_cut</span>
                                                        {client.lastStaffName}
                                                    </p>
                                                )}
                                            </div>
                                        </td>

                                        {/* Inactivity Status */}
                                        <td className="px-6 py-4">
                                            <InactivityBadge status={client.status} />
                                        </td>

                                        {/* Historical LTV & RFM Metrics */}
                                        <td className="px-6 py-4">
                                            <div className="space-y-0.5">
                                                <p className="text-sm font-black text-slate-900 dark:text-slate-100">
                                                    {formatCurrency(client.totalSpent)}
                                                </p>
                                                <p className="text-[11px] text-slate-500">
                                                    {client.totalVisits} {client.totalVisits === 1 ? 'visita' : 'visitas'} · Ticket Médio: {formatCurrency(client.avgTicket)}
                                                </p>
                                            </div>
                                        </td>

                                        {/* Actions */}
                                        <td className="px-6 py-4 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <button
                                                    onClick={() =>
                                                        navigate(
                                                            `/schedule?clientId=${client.id}&clientName=${encodeURIComponent(
                                                                client.name
                                                            )}`
                                                        )
                                                    }
                                                    title="Agendar horário na agenda"
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-lg transition-colors"
                                                >
                                                    <span className="material-symbols-outlined text-base">calendar_add_on</span>
                                                    <span className="hidden sm:inline">Agendar</span>
                                                </button>

                                                {client.isPhoneValid ? (
                                                    <>
                                                        <button
                                                            onClick={() => handleOpenWhatsAppModal(client)}
                                                            title="Personalizar e Enviar WhatsApp"
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 border border-emerald-500/25 rounded-lg transition-colors"
                                                        >
                                                            <span className="material-symbols-outlined text-base">chat</span>
                                                            <span className="hidden sm:inline">WhatsApp</span>
                                                        </button>
                                                        {client.whatsAppUrl && (
                                                            <a
                                                                href={client.whatsAppUrl}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                title="Envio Rápido via WhatsApp"
                                                                className="p-1.5 text-slate-400 hover:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-lg transition-colors"
                                                            >
                                                                <span className="material-symbols-outlined text-base">open_in_new</span>
                                                            </a>
                                                        )}
                                                    </>
                                                ) : (
                                                    <span
                                                        title="Telefone não informado ou inválido"
                                                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-400 bg-slate-100 dark:bg-white/5 rounded-lg cursor-not-allowed"
                                                    >
                                                        <span className="material-symbols-outlined text-sm">phone_disabled</span>
                                                        Sem WhatsApp
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* WhatsApp Recall Modal */}
            <Modal
                isOpen={!!selectedClient}
                onClose={() => setSelectedClient(null)}
                title="Mensagem de Retorno Inteligente"
                maxWidth="md"
            >
                {selectedClient && (
                    <div className="space-y-5">
                        {/* Client Summary Box */}
                        <div className="p-4 bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5 space-y-3">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-3">
                                    <div className="size-11 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-black text-slate-600 dark:text-slate-300 text-base">
                                        {selectedClient.name[0]?.toUpperCase()}
                                    </div>
                                    <div>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <h4 className="font-black text-slate-900 dark:text-white text-base">{selectedClient.name}</h4>
                                            {selectedClient.isClubMember && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-[#B88A44]/15 text-[#9A6F2D] dark:text-[#E3C382] border border-[#B88A44]/30">
                                                    Clube
                                                </span>
                                            )}
                                            <RfmBadge segment={selectedClient.rfmSegment} label={selectedClient.rfmSegmentLabel} />
                                        </div>
                                        <p className="text-xs text-slate-500 font-mono">{selectedClient.phone}</p>
                                    </div>
                                </div>
                                <InactivityBadge status={selectedClient.status} />
                            </div>

                            <div className="pt-2 border-t border-slate-200/50 dark:border-white/5 flex items-center justify-between text-xs">
                                <span className="text-slate-500">
                                    Total Gasto: <strong className="text-slate-900 dark:text-white font-black">{formatCurrency(selectedClient.totalSpent)}</strong>
                                </span>
                                <span className="text-slate-500">
                                    Visitas: <strong className="text-slate-900 dark:text-white font-black">{selectedClient.totalVisits}</strong>
                                </span>
                                <span className="text-slate-500">
                                    Ticket Médio: <strong className="text-slate-900 dark:text-white font-black">{formatCurrency(selectedClient.avgTicket)}</strong>
                                </span>
                            </div>
                        </div>

                        {/* Message Preview and Editor */}
                        <div className="space-y-1.5">
                            <label className="text-xs font-black text-slate-500 flex items-center justify-between">
                                <span className="flex items-center gap-1">
                                    <span className="material-symbols-outlined text-sm">edit_note</span> Mensagem Personalizada
                                </span>
                                <span className="text-[11px] text-slate-400 font-normal">
                                    {whatsappMessage.length} caracteres
                                </span>
                            </label>
                            <textarea
                                value={whatsappMessage}
                                onChange={(e) => setWhatsappMessage(e.target.value)}
                                rows={4}
                                className="w-full p-3.5 text-sm bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white outline-none focus:ring-1 focus:ring-emerald-500 resize-none font-medium leading-relaxed"
                            />
                        </div>

                        {/* Quick Tips */}
                        <div className="p-3 bg-primary/5 border border-primary/20 rounded-xl text-xs text-slate-600 dark:text-slate-300 space-y-1">
                            <p className="font-bold text-primary-dark flex items-center gap-1">
                                <span className="material-symbols-outlined text-sm">info</span> Dica de Retenção
                            </p>
                            <p className="text-[11px] leading-relaxed">
                                {selectedClient.status === 'attention' && 'Cliente na janela ideal de retorno. Um lembrete gentil converte em média 35% mais rápido.'}
                                {selectedClient.status === 'risk' && 'Cliente ausente há mais de 35 dias. Mostre que sente falta dele e ofereça os horários mais disputados.'}
                                {selectedClient.status === 'inactive' && 'Cliente inativo há mais de 60 dias. Vale a pena apresentar novidades do espaço ou uma condição especial.'}
                                {selectedClient.status === 'up_to_date' && 'Cliente realizou atendimento recentemente.'}
                            </p>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex items-center gap-3 pt-2">
                            <button
                                type="button"
                                onClick={() => setSelectedClient(null)}
                                className="w-1/3 py-3 text-sm font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 rounded-xl transition-colors"
                            >
                                Cancelar
                            </button>
                            {finalWhatsAppUrl ? (
                                <a
                                    href={finalWhatsAppUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setSelectedClient(null)}
                                    className="w-2/3 flex items-center justify-center gap-2 py-3 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl font-bold text-sm transition-all shadow-lg shadow-emerald-500/20"
                                >
                                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                                        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
                                    </svg>
                                    Abrir no WhatsApp
                                </a>
                            ) : (
                                <button
                                    disabled
                                    className="w-2/3 py-3 bg-slate-300 dark:bg-white/10 text-slate-500 rounded-xl font-bold text-sm cursor-not-allowed"
                                >
                                    Telefone Inválido
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default SmartReturn;
