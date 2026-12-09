import React, { useState, useEffect, useMemo } from 'react';
import {
    BarChart, Bar, PieChart, Pie, Cell, Legend,
    XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { useTheme } from '../context/ThemeContext';
import { useSearchParams } from 'react-router-dom';
import { useBusinessInsights } from '../src/hooks/useBusinessInsights';
import { useAuth } from '../context/AuthContext';
import { useTenantOptional } from '../src/context/TenantContext';
import { businessDateInTimeZone } from '../shared/dates/timezone';
import { RevenueAreaChart, ExpenseChart, StaffPerformanceCard, ProductSalesChart, AppointmentTimeline } from '../components/charts';
import MetricCard from '../components/ui/MetricCard';
import { biService } from '../services/biService';
import { staffRepository } from '../domain/staff/repository';
import { formatCurrency } from '../shared/format/currency';
import { getTodayDateKey } from '../src/utils/dateTimezone';

// Novos componentes dedicados de BI Avançado
import { BiExecutiveCockpit } from '../components/bi/BiExecutiveCockpit';
import { ScheduleHeatmap } from '../components/bi/ScheduleHeatmap';
import { StaffProfitabilityTable } from '../components/bi/StaffProfitabilityTable';
import { LiquidityWaterfallCard } from '../components/bi/LiquidityWaterfallCard';
import { StrategicForecastCard } from '../components/bi/StrategicForecastCard';
import { ServiceMatrixCard } from '../components/bi/ServiceMatrixCard';
import { AiIntelligencePanel } from '../components/bi/AiIntelligencePanel';
import { fetchBiCockpitData, type BiCockpitData, type BiPeriod } from '../src/modules/bi/biCockpitService';
import {
    filterProductiveStaff,
    isPaidCashTransaction,
    isPersonalCategory,
} from '../src/modules/bi/biAnalyticsHelpers';
import {
    ScheduleHeatmapCell,
    StaffProductivityDetail,
    LiquidityOverview,
} from '../src/types/business-insights';

const COLORS = ['#D99A2B', '#A96F14', '#178A50', '#F3D9A4', '#C92A2A', '#F7E7C2', '#E8DFC9', '#6B6252'];

const periodLabels: Record<string, string> = {
    today: 'Hoje',
    '7d': '7 Dias',
    '30d': '30 Dias',
    '90d': '90 Dias',
};

type ActiveBiTab = 'cockpit' | 'forecast' | 'executive' | 'staff' | 'heatmap' | 'legacy_charts';

const BusinessIntelligence: React.FC = () => {
    const { theme } = useTheme();
    const { tenantId } = useAuth();
    const tenantContext = useTenantOptional();
    const unitName = tenantContext?.tenant?.name || 'sua unidade';
    const [searchParams] = useSearchParams();

    const initialPeriod = (searchParams.get('period') as any) || '30d';
    const [period, setPeriod] = useState<string>(initialPeriod);
    const [activeTab, setActiveTab] = useState<ActiveBiTab>('cockpit');
    const [referenceDate, setReferenceDate] = useState<string>(getTodayDateKey);

    // Estado do Cockpit Executivo
    const [cockpitData, setCockpitData] = useState<BiCockpitData | null>(null);
    const [cockpitLoading, setCockpitLoading] = useState<boolean>(true);

    // Estados dos novos dados de inteligência
    const [heatmapCells, setHeatmapCells] = useState<ScheduleHeatmapCell[]>([]);
    const [staffDetails, setStaffDetails] = useState<StaffProductivityDetail[]>([]);
    const [forecastAppointments, setForecastAppointments] = useState<any[]>([]);
    const [staffList, setStaffList] = useState<{ id: string; name: string }[]>([]);
    const [recentDailyAverage, setRecentDailyAverage] = useState<number>(450);
    const [liquidity, setLiquidity] = useState<LiquidityOverview>({
        grossRevenue: 0,
        bankingFees: 0,
        staffCommissions: 0,
        operatingExpenses: 0,
        netOperatingCash: 0,
        netMarginPercent: 0,
        reconciledCount: 0,
        unreconciledCount: 0,
    });

    const [expenseData, setExpenseData] = useState<any[]>([]);
    const [productSales, setProductSales] = useState<any[]>([]);
    const [appointmentTimeline, setAppointmentTimeline] = useState<any[]>([]);
    const [cancellationData, setCancellationData] = useState<{
        byReason: { reason: string; count: number; label: string; percentage: number }[];
        total: number;
        recoveryRate: number;
        recoveryAttempts: number;
        recovered: number;
        timeline: { date: string; count: number }[];
    }>({
        byReason: [],
        total: 0,
        recoveryRate: 0,
        recoveryAttempts: 0,
        recovered: 0,
        timeline: [],
    });

    const { data, reload } = useBusinessInsights({ period: period as any });

    // 0. Carregar inteligência unificada para o Cockpit Executivo Atelier Tech
    useEffect(() => {
        if (!tenantId) return;
        let isCancelled = false;
        setCockpitLoading(true);

        fetchBiCockpitData(tenantId, (period as BiPeriod) || '30d')
            .then((res) => {
                if (!isCancelled) {
                    setCockpitData(res);
                    setCockpitLoading(false);
                }
            })
            .catch((err) => {
                console.error('Erro ao carregar dados do Cockpit:', err);
                if (!isCancelled) setCockpitLoading(false);
            });

        return () => {
            isCancelled = true;
        };
    }, [tenantId, period]);

    // Carregar e agregar dados de inteligência avançada (Heatmap, Staff e Liquidez Real)
    useEffect(() => {
        if (!tenantId) return;

        const fetchAdvancedBI = async () => {
            try {
                // Determinar filtro de datas com base no período
                const now = new Date();
                let fromDate = new Date();
                if (period === 'today') {
                    fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                } else if (period === '7d') {
                    fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                } else if (period === '30d') {
                    fromDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                } else if (period === '90d') {
                    fromDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
                }
                const fromIso = fromDate.toISOString();

                // 1. Heatmap e Produtividade via Appointments
                const futureHorizonIso = new Date(now.getTime() + 45 * 24 * 60 * 60 * 1000).toISOString();
                const appointments = await biService.fetchBiAppointments(tenantId, fromIso, futureHorizonIso);

                // Lista de profissionais produtivos (bancada) para projeção via Repository
                const staffMembers = await staffRepository.list(tenantId);
                const productiveStaff = filterProductiveStaff(staffMembers || []);
                setStaffList(productiveStaff.map((s) => ({ id: s.id, name: s.name })));

                // Calcular média diária histórica real recente para o modelo de previsão
                const pastAppts = appointments.filter((a: any) => {
                    if (!a.start_time) return false;
                    const t = new Date(a.start_time).getTime();
                    return t <= now.getTime() && (a.status === 'completed' || a.status === 'confirmed');
                });
                const daysCount = Math.max(1, Math.round((now.getTime() - fromDate.getTime()) / (24 * 60 * 60 * 1000)));
                const totalPastRevenue = pastAppts.reduce((sum: number, a: any) => sum + (Number(a.price) || 0), 0);
                const dailyAvg = Math.round(totalPastRevenue / daysCount);
                setRecentDailyAverage(dailyAvg > 0 ? dailyAvg : 450);
                setForecastAppointments(appointments);

                // Isolar estritamente o período realizado (<= now) para Heatmap, Produtividade e DRE,
                // evitando contaminação pelos agendamentos futuros (+45 dias) usados na previsão.
                const periodAppointments = appointments.filter((apt: any) => {
                    if (!apt.start_time) return false;
                    return new Date(apt.start_time).getTime() <= now.getTime();
                });

                // Agregar Heatmap (Dia x Hora)
                const matrixCount: Record<string, { count: number; revenue: number }> = {};
                periodAppointments.forEach((apt: any) => {
                    if (apt.start_time) {
                        const d = new Date(apt.start_time);
                        const dayOfWeek = d.getDay(); // 0 a 6
                        const hour = d.getHours();    // 0 a 23
                        if (hour >= 8 && hour <= 20) {
                            const key = `${dayOfWeek}-${hour}`;
                            if (!matrixCount[key]) {
                                matrixCount[key] = { count: 0, revenue: 0 };
                            }
                            matrixCount[key].count++;
                            if (apt.status === 'completed' || apt.status === 'confirmed') {
                                matrixCount[key].revenue += Number(apt.price) || 0;
                            }
                        }
                    }
                });

                const daysList = [
                    { day: 1, label: 'Segunda' },
                    { day: 2, label: 'Terça' },
                    { day: 3, label: 'Quarta' },
                    { day: 4, label: 'Quinta' },
                    { day: 5, label: 'Sexta' },
                    { day: 6, label: 'Sábado' },
                    { day: 0, label: 'Domingo' },
                ];

                const cells: ScheduleHeatmapCell[] = [];
                daysList.forEach((d) => {
                    for (let h = 8; h <= 20; h++) {
                        const key = `${d.day}-${h}`;
                        const found = matrixCount[key] || { count: 0, revenue: 0 };
                        // Estimativa baseada em capacidade de 4 cortes/hora no salão
                        const occupancy = Math.min(Math.round((found.count / 4) * 100), 100);

                        cells.push({
                            dayOfWeek: d.day,
                            dayLabel: d.label,
                            hour: h,
                            hourLabel: `${String(h).padStart(2, '0')}:00`,
                            appointmentsCount: found.count,
                            occupancyRate: occupancy,
                            revenue: found.revenue,
                        });
                    }
                });
                setHeatmapCells(cells);

                // 2. Produtividade real por profissional (somente período realizado, sem agendamentos futuros)
                const staffMap: Record<
                    string,
                    { name: string; appointments: number; revenue: number }
                > = {};

                periodAppointments.forEach((apt: any) => {
                    const sId = apt.staff_id || 'unknown';
                    const sName = apt.staff_name || 'Profissional';
                    if (!staffMap[sId]) {
                        staffMap[sId] = { name: sName, appointments: 0, revenue: 0 };
                    }
                    if (apt.status !== 'cancelled' && apt.status !== 'canceled') {
                        staffMap[sId].appointments++;
                        staffMap[sId].revenue += Number(apt.price) || 0;
                    }
                });

                const staffRows = await staffRepository.list(tenantId).catch(() => []);
                const commissionRateByStaff = new Map<string, number>();
                staffRows.forEach((st: any) => {
                    commissionRateByStaff.set(st.id, Number(st.commission_rate) || 0);
                });

                const staffProductivityList: StaffProductivityDetail[] = Object.entries(staffMap).map(
                    ([staffId, info]) => {
                        const totalGrossRevenue = info.revenue;
                        const avgTicket = info.appointments > 0 ? totalGrossRevenue / info.appointments : 0;
                        const rate = (commissionRateByStaff.get(staffId) ?? 0) / 100;
                        const totalCommission = totalGrossRevenue * rate;
                        const netShopMargin = totalGrossRevenue - totalCommission;
                        const netMarginPercent = totalGrossRevenue > 0 ? (netShopMargin / totalGrossRevenue) * 100 : 0;

                        return {
                            staffId,
                            name: info.name,
                            appointmentsCount: info.appointments,
                            totalGrossRevenue,
                            avgTicket,
                            totalCommission,
                            netShopMargin,
                            netMarginPercent,
                        };
                    }
                );
                setStaffDetails(staffProductivityList);

                // 3. Liquidez Real e Conciliação Bancária
                const txData = await biService.fetchBiTransactions(tenantId, businessDateInTimeZone(fromDate));

                let totalGross = 0;
                let bankingFees = 0;
                let otherExpenses = 0;

                txData.forEach((t: any) => {
                    if (!isPaidCashTransaction(t)) return;
                    const amt = Math.abs(Number(t.amount) || 0);
                    if (t.type === 'income') {
                        totalGross += amt;
                    } else if (t.type === 'expense') {
                        if (isPersonalCategory(t.category)) return;
                        const cat = (t.category || '').toLowerCase();
                        if (cat.includes('taxa') || cat.includes('tarifa') || cat.includes('banco') || cat.includes('cartao')) {
                            bankingFees += amt;
                        } else {
                            otherExpenses += amt;
                        }
                    }
                });

                const effectiveGross = totalGross;
                const totalCommissions = staffProductivityList.reduce((acc, s) => acc + s.totalCommission, 0);

                // Buscar contagem de transações conciliadas
                const stmtTxs = await biService.fetchBankStatementStatuses(tenantId);

                const reconciledCount = stmtTxs.filter((s) => s.status === 'reconciled').length;
                const unreconciledCount = stmtTxs.filter((s) => s.status === 'pending').length;

                const effectiveBankingFees = bankingFees;
                const netOperatingCash = effectiveGross - totalCommissions - effectiveBankingFees - otherExpenses;
                const netMarginPercent = effectiveGross > 0 ? (netOperatingCash / effectiveGross) * 100 : 0;

                setLiquidity({
                    grossRevenue: effectiveGross,
                    bankingFees: effectiveBankingFees,
                    staffCommissions: totalCommissions,
                    operatingExpenses: otherExpenses,
                    netOperatingCash,
                    netMarginPercent,
                    reconciledCount,
                    unreconciledCount,
                });
            } catch (err) {
                console.warn('Erro ao carregar inteligência avançada:', err);
            }
        };

        fetchAdvancedBI();
    }, [tenantId, period]);

    // Fetch legados para gráficos tradicionais
    useEffect(() => {
        if (!tenantId) return;

        const fetchAll = async () => {
            try {
                try {
                    const expenses = await biService.fetchBiExpenses(tenantId);

                    if (expenses && expenses.length > 0) {
                        const categoryTotals: Record<string, number> = {};
                        expenses.forEach((e: any) => {
                            if (!isPaidCashTransaction(e) || isPersonalCategory(e.category)) return;
                            const cat = e.category || 'Outros';
                            categoryTotals[cat] = (categoryTotals[cat] || 0) + Math.abs(e.amount || 0);
                        });
                        setExpenseData(
                            Object.entries(categoryTotals).map(([category, amount]) => ({
                                category,
                                amount,
                                color: '#B88A44',
                            }))
                        );
                    }
                } catch (err) {
                    console.warn('Erro ao carregar despesas:', err);
                }
            } catch (err) {
                console.warn('Erro ao carregar dados dos gráficos:', err);
            }
        };

        fetchAll();
    }, [tenantId, period]);

    const tooltipStyle = {
        backgroundColor: '#fff',
        borderColor: '#E8DFC9',
        borderRadius: '8px',
        fontSize: '12px',
        color: '#191611',
    };

    return (
        <div className="min-h-screen bg-cream space-y-6 animate-fade-in pb-12 p-6 max-w-7xl mx-auto">
            {/* Header Executivo & Filtros */}
            <div className="rounded-2xl border border-line bg-card p-6 shadow-sm">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                    <div className="max-w-3xl">
                        <div className="mb-2 inline-flex items-center gap-2 rounded-full bg-gold-soft px-3 py-1 text-[11px] font-bold text-gold-deep">
                            <span className="material-symbols-outlined text-sm">monitoring</span>
                            SMG BARBER • BUSINESS INTELLIGENCE
                        </div>
                        <h1 className="text-2xl font-black text-ink">
                            Painel de Decisão Estratégica
                        </h1>
                        <p className="mt-1 max-w-2xl text-xs sm:text-sm text-ink-soft">
                            DRE gerencial de liquidez, produtividade da equipe e mapas de calor de ociosidade da grade da {unitName}.
                        </p>
                    </div>

                    {/* Filtros de Período */}
                    <div className="flex items-center gap-1.5 rounded-xl border border-line bg-card p-1 shadow-sm">
                        {(['today', '7d', '30d', '90d'] as const).map((p) => (
                            <button
                                key={p}
                                onClick={() => setPeriod(p)}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                                    period === p
                                        ? 'bg-gold text-night shadow-sm'
                                        : 'text-ink-soft hover:bg-gold-pale hover:text-ink'
                                }`}
                            >
                                {periodLabels[p]}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Abas de Navegação Analítica */}
                <div className="flex items-center gap-2 mt-6 pt-4 border-t border-line overflow-x-auto scrollbar-none [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                    {[
                        { key: 'cockpit', label: '1. Cockpit Executivo', icon: 'dashboard' },
                        { key: 'forecast', label: '2. Previsão Estratégica', icon: 'trending_up' },
                        { key: 'executive', label: '3. Liquidez & DRE', icon: 'payments' },
                        { key: 'staff', label: '4. Produtividade da Equipe', icon: 'badge' },
                        { key: 'heatmap', label: '5. Mapa de Ocupação', icon: 'calendar_month' },
                        { key: 'legacy_charts', label: '6. Visão Operacional', icon: 'insights' },
                    ].map((tab) => (
                        <button
                            key={tab.key}
                            onClick={() => setActiveTab(tab.key as ActiveBiTab)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-all ${
                                activeTab === tab.key
                                    ? 'bg-night text-white dark:bg-gold dark:text-night shadow-sm'
                                    : 'bg-gold-pale/40 text-ink-soft hover:text-ink hover:bg-gold-pale'
                            }`}
                        >
                            <span className="material-symbols-outlined text-sm">{tab.icon}</span>
                            <span>{tab.label}</span>
                        </button>
                    ))}
                </div>
            </div>

            {/* ABA 0: Cockpit Executivo Atelier Tech (Visão Geral) */}
            {activeTab === 'cockpit' && (
                <div className="space-y-6">
                    <AiIntelligencePanel
                        unitName={unitName}
                        biContext={{
                            revenue: data.financial.revenue,
                            avgTicket: data.financial.avgTicket,
                            profitMargin: data.financial.profitMargin,
                            inactiveClients60Days: data.clients.inactiveClients60Days,
                            retentionRate: data.clients.retentionRate,
                            topServices: data.analytics.topServices.slice(0, 6),
                            staffCount: staffList.length,
                        }}
                    />
                    {cockpitData ? (
                        <BiExecutiveCockpit data={cockpitData} loading={cockpitLoading} />
                    ) : (
                        <div className="py-20 text-center text-xs text-stone-400">
                            Carregando indicadores do Cockpit Executivo...
                        </div>
                    )}
                </div>
            )}

            {/* ABA 1: Previsão Estratégica Atelier Tech (Semanal, Quinzenal, Mensal) */}
            {activeTab === 'forecast' && (
                <div className="space-y-6">
                    <StrategicForecastCard
                        referenceDate={referenceDate}
                        onReferenceDateChange={setReferenceDate}
                        appointments={forecastAppointments}
                        recentDailyAverage={recentDailyAverage}
                        staffList={staffList}
                    />
                </div>
            )}

            {/* ABA 2: DRE Gerencial de Liquidez e Indicadores Financeiros */}
            {activeTab === 'executive' && (
                <div className="space-y-6">
                    <LiquidityWaterfallCard liquidity={liquidity} />

                    {/* KPIs Rápidos */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                        <MetricCard
                            label="Faturamento Bruto"
                            value={formatCurrency(liquidity.grossRevenue)}
                            trend={{
                                direction: data.financial.revenueGrowth >= 0 ? 'up' : 'down',
                                label: `${data.financial.revenueGrowth >= 0 ? '+' : ''}${data.financial.revenueGrowth.toFixed(1)}%`,
                            }}
                            helper="período selecionado"
                            icon="payments"
                            tone="info"
                        />
                        <MetricCard
                            label="Comissões Pagas"
                            value={formatCurrency(liquidity.staffCommissions)}
                            helper="repasse aos barbeiros"
                            icon="group"
                            tone="warning"
                        />
                        <MetricCard
                            label="Taxas de Maquininha"
                            value={formatCurrency(liquidity.bankingFees)}
                            helper="adquirência & tarifas"
                            icon="credit_card"
                            tone="negative"
                        />
                        <MetricCard
                            label="Lucro Líquido Real"
                            value={formatCurrency(liquidity.netOperatingCash)}
                            helper={`Margem ${liquidity.netMarginPercent.toFixed(1)}%`}
                            icon="savings"
                            tone={liquidity.netOperatingCash >= 0 ? 'positive' : 'negative'}
                        />
                    </div>
                </div>
            )}

            {/* ABA 2: Produtividade da Equipe */}
            {activeTab === 'staff' && (
                <div className="space-y-6">
                    <StaffProfitabilityTable staffDetails={staffDetails} />
                </div>
            )}

            {/* ABA 3: Mapa de Calor da Grade (Ociosidade e Campanhas) */}
            {activeTab === 'heatmap' && (
                <div className="space-y-6">
                    <ScheduleHeatmap cells={heatmapCells} />
                </div>
            )}

            {/* ABA 4: Visão Operacional e Clientes */}
            {activeTab === 'legacy_charts' && (
                <div className="space-y-6">
                    {/* Charts Row */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="bg-card p-6 rounded-xl border border-line shadow-sm space-y-4">
                            <div className="flex justify-between items-start gap-3">
                                <div>
                                    <h3 className="text-base font-bold text-ink flex items-center gap-2">
                                        <span className="material-symbols-outlined text-primary-dark dark:text-primary text-base bg-gold-soft p-1.5 rounded-lg">show_chart</span>
                                        Evolução do Faturamento (Últimos 6 Meses)
                                    </h3>
                                    <p className="text-xs text-ink-soft mt-1">
                                        Compara entradas reais vs despesas mês a mês no fuso de Brasília, sem somar anos diferentes.
                                    </p>
                                </div>
                                <span className="text-[10px] font-bold text-ink-soft uppercase shrink-0">Receita × Despesa</span>
                            </div>
                            <div className="h-[280px] w-full min-w-0">
                                <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={0}>
                                    <BarChart data={data.analytics.revenueEvolution}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E8DFC9" />
                                        <XAxis dataKey="month" stroke="#6B6252" fontSize={11} tickLine={false} />
                                        <YAxis
                                            stroke="#6B6252"
                                            fontSize={11}
                                            tickLine={false}
                                            tickFormatter={(v) => {
                                                const n = Number(v) || 0;
                                                return n >= 1000 ? `R$${(n / 1000).toFixed(0)}k` : `R$${n}`;
                                            }}
                                        />
                                        <Tooltip
                                            formatter={(value: number | string) => formatCurrency(Number(value) || 0)}
                                            contentStyle={tooltipStyle}
                                        />
                                        <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                                        <Bar dataKey="income" name="Receita" fill="#D99A2B" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="expense" name="Despesa" fill="#C92A2A" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            </div>
                        </div>

                        {/* Matriz Estratégica 2×2 de Serviços (ADR-057) */}
                        <ServiceMatrixCard services={data.analytics.topServices} />
                    </div>
                </div>
            )}
        </div>
    );
};

export default BusinessIntelligence;
