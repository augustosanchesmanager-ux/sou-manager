import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { appointmentRepository } from '../domain/appointment';
import { stockRepository } from '../domain/stock/stockRepository';
import { staffRepository } from '../domain/staff';
import { comandaRepository } from '../domain/comanda';
import { useAuth } from '../context/AuthContext';
import Modal from '../components/ui/Modal';
import DatePickerInput from '../components/ui/DatePickerInput';
import { getTodayDateKey } from '../src/utils/dateTimezone';

interface Appointment {
    id: string;
    service_id?: string | null;
    client_name: string;
    service_name: string;
    staff_name: string;
    staff_id: string | null;
    start_time: string;
    status: string;
    avatar?: string;
    price?: number;
    execution_participants?: ExecutionParticipant[];
    is_walk_in?: boolean;
    source?: string;
    channel?: string;
}

interface ExecutionParticipant {
    id: string;
    professional_id: string;
    professional_name: string;
    role: 'primary' | 'assistant' | 'co_executor';
    payout_type: 'percentage' | 'fixed';
    payout_value: number;
}

type ExecutionRole = 'assistant' | 'co_executor';
type PayoutType = 'percentage' | 'fixed';

interface Product {
    id: string;
    name: string;
    stock_quantity: number;
    minimum_stock: number;
}

const Operations: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { tenantId, user } = useAuth();
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [lowStockItems, setLowStockItems] = useState<Product[]>([]);
    const [staffList, setStaffList] = useState<{id: string; name: string}[]>([]);
    const [stats, setStats] = useState({ attended: 0, avgTicket: 0, total: 0, confirmed: 0, pending: 0, inProgress: 0, cancelled: 0, revenue: 0 });
    const [loading, setLoading] = useState(true);
    const [selectedDate, setSelectedDate] = useState<string>(getTodayDateKey);
    
    // Modal states
    const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null);
    const [showDetailsModal, setShowDetailsModal] = useState(false);
    const [showSharedExecutionModal, setShowSharedExecutionModal] = useState(false);
    const [sharedExecutionParticipants, setSharedExecutionParticipants] = useState<ExecutionParticipant[]>([]);

    const fetchData = useCallback(async () => {
        if (!tenantId) {
            setAppointments([]);
            setLowStockItems([]);
            setStats({ attended: 0, avgTicket: 0, total: 0, confirmed: 0, pending: 0, inProgress: 0, cancelled: 0, revenue: 0 });
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const [year, month, day] = selectedDate.split('-').map(Number);
        const startOfDay = new Date(year, month - 1, day, 0, 0, 0, 0).toISOString();
        const endOfDay = new Date(year, month - 1, day, 23, 59, 59, 999).toISOString();

        // Fetch today's appointments
        const appts = (
            await appointmentRepository.list(tenantId, {
                startTimeFrom: startOfDay,
                startTimeTo: endOfDay,
            })
        ).sort((a, b) => a.start_time.localeCompare(b.start_time));

        // Fetch low stock items respecting each product's configured minimum_stock
        const allProducts = await stockRepository.listProducts(tenantId);
        const products = allProducts
            .filter((p) => {
                const threshold = Number(p.minimum_stock) > 0 ? Number(p.minimum_stock) : 5;
                return p.stock_quantity <= threshold;
            })
            .slice(0, 5)
            .map((p) => ({
                id: p.id,
                name: p.name,
                stock_quantity: p.stock_quantity,
                minimum_stock: p.minimum_stock,
            }));

        // Fetch staff for execution participants (case-insensitive role match)
        const allStaff = await staffRepository.list(tenantId);
        const staff = allStaff
            .filter(
                (s) =>
                    String(s.status || '').toLowerCase() === 'active' &&
                    ['barber', 'manager', 'owner', 'admin'].includes(String(s.role || '').toLowerCase()),
            )
            .map((s) => ({ id: s.id, name: s.name }));

        setAppointments(appts);
        setLowStockItems(products);
        setStaffList(staff);

        // Calculate appointment KPIs
        const appointmentStats = (appts || []).reduce((acc, apt) => {
            acc.total++;
            if (apt.status === 'confirmed') acc.confirmed++;
            else if (apt.status === 'pending') acc.pending++;
            else if (apt.status === 'in_progress') acc.inProgress++;
            else if (apt.status === 'completed') acc.attended++;
            else if (apt.status === 'cancelled' || apt.status === 'no_show') acc.cancelled++;
            return acc;
        }, { total: 0, confirmed: 0, pending: 0, inProgress: 0, attended: 0, cancelled: 0 });

        const completedAppointmentIds = (appts || [])
            .filter((appointment) => appointment.status === 'completed')
            .map((appointment) => appointment.id);

        if (completedAppointmentIds.length > 0) {
            const comandaSummaryMap = await comandaRepository.getComandaStatusesByAppointmentIds(
                completedAppointmentIds,
                tenantId,
            );

            const attendedCount = completedAppointmentIds.length;
            const totalRevenue = Object.values(comandaSummaryMap)
                .filter((item) => item.status === 'paid' || item.status === 'closed')
                .reduce((sum, item) => sum + (Number(item.total) || 0), 0);
            const avg = attendedCount > 0 ? totalRevenue / attendedCount : 0;
            setStats({ 
                attended: attendedCount, 
                avgTicket: avg,
                total: appointmentStats.total,
                confirmed: appointmentStats.confirmed,
                pending: appointmentStats.pending,
                inProgress: appointmentStats.inProgress,
                cancelled: appointmentStats.cancelled,
                revenue: totalRevenue
            });
        } else {
            setStats({ 
                attended: 0, 
                avgTicket: 0,
                total: appointmentStats.total,
                confirmed: appointmentStats.confirmed,
                pending: appointmentStats.pending,
                inProgress: appointmentStats.inProgress,
                cancelled: appointmentStats.cancelled,
                revenue: 0
            });
        }
        } catch (err) {
            console.error('Error loading operations data:', err);
        } finally {
            setLoading(false);
        }
    }, [tenantId, selectedDate]);

    useEffect(() => {
        fetchData();
    }, [fetchData, selectedDate]);

    const formatTime = (isoString: string) => {
        return new Date(isoString).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    };

    const getStatusLabel = (status: string) => {
        const labels: Record<string, string> = {
            'confirmed': 'Confirmado',
            'waiting': 'Aguardando',
            'pending': 'Pendente',
            'completed': 'Concluído',
            'in_progress': 'Em Atendimento'
        };
        return labels[status] || status;
    };

    const selectedDateLabel = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
    });

    const activeFlowCount = stats.confirmed + stats.pending + stats.inProgress;

    const getStatusClasses = (status: string) => {
        if (status === 'confirmed') return 'border-sched-confirmed/20 bg-sched-confirmed/10 text-sched-confirmed-strong';
        if (status === 'pending' || status === 'waiting') return 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300';
        if (status === 'in_progress') return 'border-sched-in-progress/25 bg-sched-in-progress/10 text-sched-in-progress-strong';
        if (status === 'completed') return 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
        if (status === 'cancelled' || status === 'no_show') return 'border-red-500/20 bg-red-500/10 text-red-700 dark:text-red-300';
        return 'border-slate-200 bg-slate-100 text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-300';
    };

    return (
        <div className="mx-auto w-full max-w-7xl space-y-6 pb-10 animate-fade-in">
            {/* Cabeçalho */}
            <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-ink dark:text-white">
                        Monitor do Dia
                    </h1>
                    <p className="text-sm text-ink-soft capitalize mt-0.5">{selectedDateLabel}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <DatePickerInput
                        value={selectedDate}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        max={getTodayDateKey()}
                        className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-2 text-sm font-semibold text-ink dark:text-white cursor-pointer"
                    />
                    <button
                        type="button"
                        onClick={() => navigate('/comandas')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-2 text-sm font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
                    >
                        <span className="material-symbols-outlined text-base text-ink-soft">receipt_long</span>
                        Comandas
                    </button>
                    <button
                        type="button"
                        onClick={() => navigate('/schedule')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2 text-sm font-bold text-night transition-colors"
                    >
                        <span className="material-symbols-outlined text-base">calendar_add_on</span>
                        Novo Atendimento
                    </button>
                </div>
            </header>

            {/* Bloco Dominante: No fluxo agora + Subordinados */}
            <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <span className="text-xs font-semibold text-ink-soft block">
                            Atendimentos no fluxo do dia
                        </span>
                        <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
                            {loading ? '—' : activeFlowCount}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            {stats.inProgress > 0
                                ? `${stats.inProgress} em cadeira agora · ${stats.confirmed + stats.pending} aguardando.`
                                : stats.total > 0
                                ? `${stats.attended} concluído(s) de ${stats.total} na agenda de hoje.`
                                : 'Nenhum atendimento em andamento nesta data.'}
                        </p>
                    </div>
                    {lowStockItems.length > 0 && (
                        <button
                            type="button"
                            onClick={() => navigate('/products')}
                            className="inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 self-start sm:self-end"
                        >
                            <span className="material-symbols-outlined text-base">inventory_2</span>
                            {lowStockItems.length} item(ns) com estoque crítico
                        </button>
                    )}
                </div>

                <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div>
                        <span className="text-xs text-ink-soft block">Agenda do dia</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {loading ? '—' : stats.total}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Confirmados</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {loading ? '—' : stats.confirmed}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Em atendimento</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-primary-dark dark:text-primary">
                            {loading ? '—' : stats.inProgress}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Finalizados</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                            {loading ? '—' : stats.attended}
                        </span>
                    </div>
                </div>
            </section>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
                {/* Timeline: Fila operacional */}
                <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-lg font-bold text-ink dark:text-white">Fila operacional</h2>
                        <button
                            type="button"
                            onClick={() => navigate('/schedule')}
                            className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-1.5 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
                        >
                            Ver agenda completa
                        </button>
                    </div>
                    <div className={appointments.length > 0 ? 'space-y-3 relative before:absolute before:left-5 before:top-2 before:bottom-2 before:w-px before:bg-line dark:before:bg-border-dark' : ''}>
                        {loading ? (
                            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-6 text-center text-sm text-ink-soft">
                                Carregando operação do dia...
                            </div>
                        ) : appointments.length === 0 ? (
                            <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                                <div>
                                    <p className="text-sm font-bold text-ink dark:text-white">Sem atendimentos para esta data.</p>
                                    <p className="text-xs text-ink-soft mt-0.5">A fila aparece aqui assim que um horário entra na agenda.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => navigate('/schedule')}
                                    className="px-4 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark hover:border-primary/40 text-xs font-bold text-ink dark:text-white shrink-0"
                                >
                                    Abrir Agenda
                                </button>
                            </div>
                        ) : (
                            appointments.map((apt) => (
                                <div key={apt.id} className="relative pl-12">
                                    <div className="absolute left-0 top-5 z-10 flex size-10 items-center justify-center rounded-full border-4 border-background-light bg-night shadow-sm dark:border-background-dark">
                                        <span className="text-xs font-bold text-white">{formatTime(apt.start_time)}</span>
                                    </div>
                                    <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 shadow-xs transition-all hover:border-primary/40">
                                        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                            <div className="flex min-w-0 items-center gap-3">
                                                <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark">
                                                    {apt.avatar ? (
                                                        <img className="h-full w-full object-cover" alt={apt.client_name} src={apt.avatar} />
                                                    ) : (
                                                        <span className="material-symbols-outlined text-ink-soft">person</span>
                                                    )}
                                                </div>
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <h3 className="truncate text-sm font-bold text-ink dark:text-white">{apt.client_name || 'Cliente não informado'}</h3>
                                                        {apt.is_walk_in && (
                                                            <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">Encaixe</span>
                                                        )}
                                                    </div>
                                                    <p className="truncate text-xs font-medium text-ink-soft">{apt.service_name || 'Serviço não informado'}</p>
                                                    <p className="mt-0.5 text-xs text-ink-soft">Cadeira: {apt.staff_name || 'Profissional não informado'}</p>
                                                </div>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                                                <span className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${getStatusClasses(apt.status)}`}>
                                                    {getStatusLabel(apt.status)}
                                                </span>
                                                {apt.status !== 'completed' && apt.status !== 'cancelled' && (
                                                    <>
                                                        <button 
                                                            onClick={() => {
                                                                setSelectedAppointment(apt);
                                                                setShowDetailsModal(true);
                                                            }}
                                                            className="rounded-xl bg-primary hover:bg-primary-dark px-3 py-1.5 text-xs font-bold text-night transition-colors"
                                                        >
                                                            Atender
                                                        </button>
                                                        <button 
                                                            onClick={() => {
                                                                setSelectedAppointment(apt);
                                                                setSharedExecutionParticipants(apt.execution_participants || []);
                                                                setShowSharedExecutionModal(true);
                                                            }}
                                                            className="flex items-center gap-1 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-1.5 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
                                                        >
                                                            <span className="material-symbols-outlined text-sm">group</span>
                                                            Compartilhar
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </section>

                {/* Estoque crítico (compacto) */}
                <aside className="space-y-4">
                    <div className="bg-card dark:bg-card-dark rounded-xl border border-line dark:border-border-dark overflow-hidden shadow-xs">
                        <div className="p-4 border-b border-line dark:border-border-dark flex items-center justify-between">
                            <h3 className="font-display text-sm font-bold flex items-center gap-2 text-ink dark:text-white">
                                <span className="material-symbols-outlined text-base text-amber-600 dark:text-amber-400">inventory_2</span>
                                Estoque crítico
                            </h3>
                            <button onClick={() => navigate('/products')} className="text-xs font-semibold text-primary-dark dark:text-primary hover:underline">
                                Ver estoque
                            </button>
                        </div>
                        <div className="p-4">
                            {lowStockItems.length === 0 ? (
                                <div className="flex items-center gap-2 text-xs text-ink-soft">
                                    <span className="material-symbols-outlined text-base text-success">check_circle</span>
                                    <span>Estoque em dia — nenhum item abaixo do mínimo.</span>
                                </div>
                            ) : (
                                <div className="space-y-2">
                                    {lowStockItems.map(item => (
                                        <div key={item.id} className="p-2.5 rounded-xl bg-cream/50 dark:bg-surface-dark border border-line dark:border-border-dark flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="truncate text-xs font-bold text-ink dark:text-white">{item.name}</p>
                                                <p className="text-[11px] text-ink-soft tabular-nums">Qtd atual: {item.stock_quantity.toString().padStart(2, '0')}</p>
                                            </div>
                                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase shrink-0 ${item.stock_quantity <= 0 ? 'bg-danger/10 text-danger' : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'}`}>
                                                {item.stock_quantity <= 0 ? 'Zerado' : 'Baixo'}
                                            </span>
                                        </div>
                                    ))}
                                    <button onClick={() => navigate('/products')} className="w-full mt-2 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark hover:border-primary/40 text-xs font-bold text-ink dark:text-white transition-colors">
                                        Repor Estoque
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </aside>
            </div>

            {/* Modal de Detalhes do Agendamento */}
            <Modal
                isOpen={showDetailsModal}
                onClose={() => { setShowDetailsModal(false); setSelectedAppointment(null); }}
                title="Detalhes do Agendamento"
                maxWidth="md"
            >
                {selectedAppointment && (
                    <div className="space-y-4">
                        <div className="bg-slate-50 dark:bg-white/5 rounded-lg p-4">
                            <div className="flex items-center gap-4">
                                <div className="size-12 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center">
                                    <span className="material-symbols-outlined text-slate-400">person</span>
                                </div>
                                <div>
                                    <h3 className="font-bold text-slate-900 dark:text-white">{selectedAppointment.client_name}</h3>
                                    <p className="text-sm text-slate-500">{selectedAppointment.service_name}</p>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-xs text-slate-500 uppercase font-bold">Horário</p>
                                <p className="font-bold text-slate-900 dark:text-white">{formatTime(selectedAppointment.start_time)}</p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500 uppercase font-bold">Profissional</p>
                                <p className="font-bold text-slate-900 dark:text-white">{selectedAppointment.staff_name}</p>
                            </div>
                            <div>
                                <p className="text-xs text-slate-500 uppercase font-bold">Status</p>
                                <span className={`inline-block px-2 py-1 rounded-full text-xs font-bold ${selectedAppointment.status === 'confirmed' ? 'bg-sched-confirmed/15 text-sched-confirmed-strong' : selectedAppointment.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                                    {getStatusLabel(selectedAppointment.status)}
                                </span>
                            </div>
                        </div>

                        {sharedExecutionParticipants.length > 0 && (
                            <div className="bg-teal-50 dark:bg-teal-900/20 rounded-lg p-4">
                                <p className="text-xs font-bold text-teal-600 dark:text-teal-400 uppercase mb-2">Execução Compartilhada</p>
                                {sharedExecutionParticipants.map((p, idx) => (
                                    <div key={idx} className="flex justify-between text-sm">
                                        <span className="text-slate-700 dark:text-slate-200">{p.professional_name}</span>
                                        <span className="text-slate-500">{p.role === 'primary' ? 'Principal' : p.role === 'assistant' ? 'Apoio' : 'Coexecutor'}</span>
                                    </div>
                                ))}
                            </div>
                        )}

                        <div className="flex gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                            <button
                                onClick={() => {
                                    const cartWithParticipants = [{
                                        id: selectedAppointment.id,
                                        service_id: selectedAppointment.service_id || undefined,
                                        name: selectedAppointment.service_name,
                                        price: selectedAppointment.price || 0,
                                        quantity: 1,
                                        staff_id: selectedAppointment.staff_id,
                                        execution_participants: sharedExecutionParticipants
                                    }];

                                    setShowDetailsModal(false);
                                    navigate('/checkout', { 
                                        state: { 
                                            fromAppointment: true, 
                                            appointmentId: selectedAppointment.id,
                                            clientName: selectedAppointment.client_name,
                                            staffId: selectedAppointment.staff_id,
                                            cart: cartWithParticipants
                                        } 
                                    });
                                }}
                                className="flex-1 py-2.5 bg-primary text-night rounded-lg font-bold text-sm"
                            >
                                Iniciar Atendimento
                            </button>
                            <button
                                onClick={() => setShowDetailsModal(false)}
                                className="px-4 py-2.5 border border-slate-200 dark:border-white/10 rounded-lg font-bold text-sm text-slate-600 dark:text-slate-300"
                            >
                                Fechar
                            </button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* Modal de Execução Compartilhada */}
            <Modal
                isOpen={showSharedExecutionModal}
                onClose={() => { setShowSharedExecutionModal(false); setSharedExecutionParticipants([]); }}
                title="Execução Compartilhada"
                maxWidth="md"
            >
                {selectedAppointment && (
                    <div className="space-y-4">
                        <div className="bg-slate-50 dark:bg-white/5 rounded-lg p-3">
                            <p className="text-sm font-bold text-slate-900 dark:text-white">{selectedAppointment.client_name}</p>
                            <p className="text-xs text-slate-500">{selectedAppointment.service_name}</p>
                        </div>

                        <div className="space-y-2">
                            <p className="text-xs font-bold text-slate-500 uppercase">Participantes Atuais</p>
                            {sharedExecutionParticipants.length === 0 ? (
                                <p className="text-sm text-slate-400 italic">Nenhum participante adicionado</p>
                            ) : (
                                sharedExecutionParticipants.map((p, idx) => (
                                    <div key={idx} className="flex items-center justify-between p-2 bg-slate-50 dark:bg-white/5 rounded-lg">
                                        <div>
                                            <p className="text-sm font-bold text-slate-800 dark:text-white">{p.professional_name}</p>
                                            <p className="text-xs text-slate-500">{p.role === 'primary' ? 'Principal' : p.role === 'assistant' ? 'Apoio' : 'Coexecutor'}</p>
                                        </div>
                                        <button 
                                            onClick={() => setSharedExecutionParticipants(prev => prev.filter((_, i) => i !== idx))}
                                            className="p-1 text-slate-400 hover:text-red-500"
                                        >
                                            <span className="material-symbols-outlined text-sm">close</span>
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>

                        <div className="border-t border-slate-200 dark:border-white/10 pt-4">
                            <p className="text-xs font-bold text-slate-500 uppercase mb-2">Adicionar Participante</p>
                            <div className="grid grid-cols-2 gap-2">
                                <select
                                    id="newParticipantProfessional"
                                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A] text-sm"
                                >
                                    <option value="">Selecionar...</option>
                                    {staffList.filter(s => s.id !== selectedAppointment.staff_id).map(s => (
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
                                onClick={async () => {
                                    const proId = (document.getElementById('newParticipantProfessional') as HTMLSelectElement)?.value;
                                    const proName = staffList.find(s => s.id === proId)?.name || 'Profissional';
                                    const role = (document.getElementById('newParticipantRole') as HTMLSelectElement)?.value as ExecutionRole;
                                    const payoutType = (document.getElementById('newParticipantPayoutType') as HTMLSelectElement)?.value as PayoutType;
                                    const payoutValue = parseFloat((document.getElementById('newParticipantPayoutValue') as HTMLInputElement)?.value) || 0;

                                    if (!proId || payoutValue <= 0) {
                                        return;
                                    }

                                    const newParticipant: ExecutionParticipant = {
                                        id: Date.now().toString(),
                                        professional_id: proId,
                                        professional_name: proName,
                                        role,
                                        payout_type: payoutType,
                                        payout_value: payoutValue
                                    };

                                    setSharedExecutionParticipants(prev => [...prev, newParticipant]);
                                }}
                                className="w-full mt-2 py-2 bg-teal-100 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400 rounded-lg text-sm font-bold hover:bg-teal-200 dark:hover:bg-teal-900/50"
                            >
                                + Adicionar Participante
                            </button>
                        </div>

                        <div className="flex gap-3 pt-4 border-t border-slate-200 dark:border-white/10">
                            <button
                                onClick={() => {
                                    const cartWithParticipants = [{
                                        id: selectedAppointment!.id,
                                        service_id: selectedAppointment!.service_id || undefined,
                                        name: selectedAppointment!.service_name,
                                        price: selectedAppointment!.price || 0,
                                        quantity: 1,
                                        staff_id: selectedAppointment!.staff_id,
                                        execution_participants: sharedExecutionParticipants
                                    }];

                                    setShowSharedExecutionModal(false);
                                    setShowDetailsModal(false);
                                    
                                    navigate('/checkout', {
                                        state: {
                                            fromAppointment: true,
                                            appointmentId: selectedAppointment!.id,
                                            clientName: selectedAppointment!.client_name,
                                            staffId: selectedAppointment!.staff_id,
                                            cart: cartWithParticipants
                                        }
                                    });
                                }}
                                className="flex-1 py-2.5 bg-teal-500 text-night rounded-lg font-bold text-sm"
                            >
                                Ir para Checkout ({sharedExecutionParticipants.length} participante{sharedExecutionParticipants.length !== 1 ? 's' : ''})
                            </button>
                            <button
                                onClick={() => setShowSharedExecutionModal(false)}
                                className="px-4 py-2.5 border border-slate-200 dark:border-white/10 rounded-lg font-bold text-sm text-slate-600 dark:text-slate-300"
                            >
                                Cancelar
                            </button>
                        </div>
                    </div>
                )}
            </Modal>
        </div>
    );
};

export default Operations;
