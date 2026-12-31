import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  Clock,
  Flag,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth, isManagerAccessRole } from '../context/AuthContext';
import { staffRepository } from '../domain/staff/repository';
import {
  SCHEDULE_BLOCK_CATEGORY_LIST,
  WEEKDAY_OPTIONS,
  blockAppliesToDatePure,
  getCategoryMeta,
  getNationalHolidaysBR,
  type ScheduleBlockCategory,
} from '../domain/scheduleBlock/categories';
import {
  scheduleBlocksApi,
  toDateKey,
  type ScheduleBlock,
} from '../services/scheduleBlocksApi';
import {
  scheduleBlockApplicationService,
  type PendingBlockConflictItem,
} from '../application/scheduleBlock';
import { fetchRolePermissions } from '../src/lib/permissions/service';
import Modal from '../components/ui/Modal';
import Toast from '../components/Toast';
import { CategoryIcon } from '../components/schedule/CategoryIcon';
import { ScheduleBlockFormModal } from '../components/schedule/ScheduleBlockFormModal';
import { ScheduleBlockDetailDrawer } from '../components/schedule/ScheduleBlockDetailDrawer';
import { TeamCoverageTimeline } from '../components/schedule/TeamCoverageTimeline';
import { BlockConflictQueue } from '../components/schedule/BlockConflictQueue';

type HubTab = 'timeline' | 'requests' | 'conflicts';

export const TimeOffHub: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, tenantId, tenantSlug, tenant, accessRole } = useAuth();
  const isManager = isManagerAccessRole(accessRole);

  const [staffList, setStaffList] = useState<Array<{ id: string; name: string; email: string; role: string }>>([]);
  const [blocks, setBlocks] = useState<ScheduleBlock[]>([]);
  const [conflicts, setConflicts] = useState<PendingBlockConflictItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [canRequestTimeOff, setCanRequestTimeOff] = useState(isManager);
  const [canViewTeam, setCanViewTeam] = useState(isManager);

  const initialTab = (searchParams.get('tab') as HubTab) || 'timeline';
  const [activeTab, setActiveTab] = useState<HubTab>(
    ['timeline', 'requests', 'conflicts'].includes(initialTab) ? initialTab : 'timeline',
  );
  const [monthDate, setMonthDate] = useState(() => new Date());

  // Filtros do histórico/solicitações
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ScheduleBlockCategory>('all');
  const [staffFilter, setStaffFilter] = useState<string>(searchParams.get('staffId') || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved' | 'rejected' | 'cancelled'>('all');

  // Modais
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<ScheduleBlock | null>(null);
  const [formInitialStaffId, setFormInitialStaffId] = useState<string | null>(searchParams.get('staffId'));
  const [formInitialDate, setFormInitialDate] = useState<string | null>(null);
  const [formInitialCategory, setFormInitialCategory] = useState<ScheduleBlockCategory | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<ScheduleBlock | null>(null);

  // Importador rápido de feriados
  const [isHolidayModalOpen, setIsHolidayModalOpen] = useState(false);
  const [holidayYear, setHolidayYear] = useState(() => new Date().getFullYear());
  const [selectedHolidayDates, setSelectedHolidayDates] = useState<string[]>([]);
  const [importingHolidays, setImportingHolidays] = useState(false);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const ownStaffMember = useMemo(() => {
    if (!user) return null;
    const emailLower = (user.email || '').toLowerCase();
    return (
      staffList.find((s) => s.id === user.id) ||
      staffList.find((s) => emailLower && (s.email || '').toLowerCase() === emailLower) ||
      null
    );
  }, [staffList, user]);

  const loadData = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [staffRows, historyRows] = await Promise.all([
        staffRepository.list(tenantId),
        scheduleBlocksApi.listHistory(tenantId, 250),
      ]);

      const activeStaff = staffRows
        .filter((s) => s.status === 'active')
        .map((s) => ({ id: s.id, name: s.name, email: s.email, role: s.role }));
      setStaffList(activeStaff);
      setBlocks(historyRows);

      const pendingConflicts = await scheduleBlockApplicationService.listPendingConflicts(
        tenantId,
        historyRows.filter((b) => b.status === 'active'),
      );
      setConflicts(pendingConflicts);

      if (!isManager) {
        const roleKey = accessRole === 'receptionist' ? 'Receptionist' : 'Barber';
        const perms = await fetchRolePermissions(tenantId, roleKey);
        const hasConfigured = Object.keys(perms).length > 0;
        setCanRequestTimeOff(hasConfigured ? Boolean(perms['team.request_time_off']) : true);
        setCanViewTeam(hasConfigured ? Boolean(perms['team.view_team_schedules']) : true);
      } else {
        setCanRequestTimeOff(true);
        setCanViewTeam(true);
      }
    } catch (err) {
      console.error('[SMG][TIME_OFF_HUB][LOAD_ERROR]', err);
      setToast({ message: 'Não foi possível carregar os dados de folgas.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [tenantId, isManager, accessRole]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleTabChange = (next: HubTab) => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  const todayKey = toDateKey(new Date());

  const visibleStaffForTimeline = useMemo(() => {
    if (isManager || canViewTeam) return staffList;
    return ownStaffMember ? [ownStaffMember] : staffList;
  }, [isManager, canViewTeam, staffList, ownStaffMember]);

  const pendingRequests = useMemo(
    () => blocks.filter((b) => b.status === 'active' && b.approval_status === 'pending'),
    [blocks],
  );

  const todayOffCount = useMemo(() => {
    const activeApproved = blocks.filter(
      (b) => b.status === 'active' && (b.approval_status || 'approved') === 'approved',
    );
    return staffList.filter((s) =>
      activeApproved.some(
        (b) => (!b.professional_id || b.professional_id === s.id) && blockAppliesToDatePure(b, todayKey),
      ),
    ).length;
  }, [blocks, staffList, todayKey]);

  const nextShopClosure = useMemo(() => {
    const futureClosures = blocks
      .filter(
        (b) =>
          b.status === 'active' &&
          (b.approval_status || 'approved') === 'approved' &&
          !b.professional_id &&
          b.end_date >= todayKey,
      )
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    return futureClosures[0] || null;
  }, [blocks, todayKey]);

  const filteredBlocks = useMemo(() => {
    return blocks.filter((b) => {
      if (!isManager && !canViewTeam && ownStaffMember && b.professional_id && b.professional_id !== ownStaffMember.id) {
        return false;
      }
      if (staffFilter !== 'all') {
        if (staffFilter === 'shop' && b.professional_id !== null) return false;
        if (staffFilter !== 'shop' && b.professional_id !== staffFilter) return false;
      }
      const meta = getCategoryMeta(b);
      if (categoryFilter !== 'all' && meta.id !== categoryFilter) return false;

      if (statusFilter === 'cancelled' && b.status !== 'cancelled') return false;
      if (statusFilter !== 'all' && statusFilter !== 'cancelled') {
        if (b.status !== 'active') return false;
        if ((b.approval_status || 'approved') !== statusFilter) return false;
      }

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const staffName = b.professional_id
          ? (staffList.find((s) => s.id === b.professional_id)?.name || '').toLowerCase()
          : 'toda barbearia unidade';
        const matchReason = (b.reason || '').toLowerCase().includes(term);
        const matchNotes = (b.notes || '').toLowerCase().includes(term);
        if (!matchReason && !matchNotes && !staffName.includes(term)) return false;
      }

      return true;
    });
  }, [blocks, isManager, canViewTeam, ownStaffMember, staffFilter, categoryFilter, statusFilter, searchTerm, staffList]);

  const handleOpenCreate = (staffId: string | null = null, dateKey: string | null = null, category: ScheduleBlockCategory | null = null) => {
    setEditingBlock(null);
    setFormInitialStaffId(staffId ?? (isManager ? null : ownStaffMember?.id || null));
    setFormInitialDate(dateKey);
    setFormInitialCategory(category);
    setIsFormOpen(true);
  };

  const handleApproveBlock = async (block: ScheduleBlock) => {
    if (!tenantId || !user?.id) return;
    try {
      await scheduleBlockApplicationService.approveRequest({
        tenantId,
        blockId: block.id,
        reviewerUserId: user.id,
        existingAppointmentsAction: block.existing_appointments_action || 'review',
      });
      await loadData();
      setToast({ message: `Folga "${block.reason}" aprovada!`, type: 'success' });
    } catch (err: unknown) {
      setToast({ message: err instanceof Error ? err.message : 'Erro ao aprovar solicitação.', type: 'error' });
    }
  };

  const handleRejectBlock = async (block: ScheduleBlock, reason?: string) => {
    if (!tenantId || !user?.id) return;
    try {
      await scheduleBlockApplicationService.rejectRequest({
        tenantId,
        blockId: block.id,
        reviewerUserId: user.id,
        rejectionReason: reason,
      });
      await loadData();
      setToast({ message: 'Solicitação recusada.', type: 'info' });
    } catch (err: unknown) {
      setToast({ message: err instanceof Error ? err.message : 'Erro ao recusar solicitação.', type: 'error' });
    }
  };

  const handleDeleteBlock = async (block: ScheduleBlock) => {
    if (!tenantId) return;
    try {
      await scheduleBlockApplicationService.deleteBlock({
        tenantId,
        blockId: block.id,
        userId: user?.id || '',
      });
      await loadData();
      setToast({ message: 'Registro removido da agenda.', type: 'success' });
    } catch (err: unknown) {
      setToast({ message: err instanceof Error ? err.message : 'Não foi possível remover.', type: 'error' });
    }
  };

  const holidaysForYear = useMemo(() => getNationalHolidaysBR(holidayYear), [holidayYear]);

  const handleImportSelectedHolidays = async () => {
    if (!tenantId || selectedHolidayDates.length === 0) return;
    setImportingHolidays(true);
    let createdCount = 0;
    try {
      for (const dateKey of selectedHolidayDates) {
        const holiday = holidaysForYear.find((h) => h.date === dateKey);
        if (!holiday) continue;

        const alreadyExists = blocks.some(
          (b) =>
            b.status === 'active' &&
            !b.professional_id &&
            b.start_date <= dateKey &&
            b.end_date >= dateKey,
        );
        if (alreadyExists) continue;

        await scheduleBlocksApi.create(tenantId, user?.id || null, {
          professional_id: null,
          block_type: 'full_day',
          category: 'feriado',
          start_date: dateKey,
          end_date: dateKey,
          reason: `Feriado - ${holiday.name}`,
          notes: 'Importado via calendário de feriados nacionais',
          recurrence_type: 'none',
          existing_appointments_action: 'review',
        });
        createdCount += 1;
      }
      setIsHolidayModalOpen(false);
      setSelectedHolidayDates([]);
      await loadData();
      setToast({
        message: createdCount > 0 ? `${createdCount} feriado(s) importado(s) com sucesso!` : 'Feriados selecionados já estavam cadastrados.',
        type: 'success',
      });
    } catch (err: unknown) {
      setToast({ message: err instanceof Error ? err.message : 'Erro ao importar feriados.', type: 'error' });
    } finally {
      setImportingHolidays(false);
    }
  };

  const resolveStaffLabel = (professionalId: string | null) => {
    if (!professionalId) return 'Toda a barbearia';
    return staffList.find((s) => s.id === professionalId)?.name || 'Profissional';
  };

  return (
    <div className="space-y-5 pb-24 animate-fade-in">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Cabeçalho */}
      <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-ink dark:text-white tracking-tight">
            Folgas e Fechamentos
          </h1>
          <p className="text-sm text-ink-soft mt-0.5">
            Folgas da equipe, férias e feriados com reflexo imediato na Agenda e no Agendamento Online.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/schedule')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-card dark:bg-card-dark text-ink dark:text-white border border-line dark:border-border-dark hover:border-primary/40 cursor-pointer transition-colors"
          >
            <CalendarDays size={14} className="text-ink-soft" />
            Ver Agenda
          </button>

          {isManager && (
            <button
              type="button"
              onClick={() => {
                setSelectedHolidayDates([]);
                setIsHolidayModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-card dark:bg-card-dark text-ink dark:text-white border border-line dark:border-border-dark hover:border-primary/40 cursor-pointer transition-colors"
            >
              <Flag size={14} className="text-ink-soft" />
              Importar Feriados
            </button>
          )}

          {(isManager || canRequestTimeOff) && (
            <button
              type="button"
              onClick={() => handleOpenCreate()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold bg-primary text-night hover:bg-primary-dark shadow-xs cursor-pointer transition-colors"
            >
              <Plus size={16} strokeWidth={2.5} />
              {isManager ? 'Nova Folga / Fechamento' : 'Solicitar Folga'}
            </button>
          )}
        </div>
      </header>

      {/* Bloco Dominante: Conflitos > Solicitações Pendentes > Ausentes Hoje */}
      {(() => {
        const hasConflicts = conflicts.length > 0;
        const hasPending = !hasConflicts && pendingRequests.length > 0;
        return (
          <section
            className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
              hasConflicts
                ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
                : hasPending
                  ? 'border-amber-500/40 bg-amber-500/[0.04] dark:bg-amber-500/10'
                  : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div>
                <span
                  className={`text-xs font-semibold block ${
                    hasConflicts ? 'text-danger' : hasPending ? 'text-amber-700 dark:text-amber-400' : 'text-ink-soft'
                  }`}
                >
                  {hasConflicts
                    ? 'Pendências de Remarcação (clientes impactados)'
                    : hasPending
                      ? 'Solicitações de folga aguardando aprovação'
                      : 'Ausentes Hoje'}
                </span>
                <div
                  className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                    hasConflicts
                      ? 'text-danger'
                      : hasPending
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-ink dark:text-white'
                  }`}
                >
                  {hasConflicts ? (
                    `${conflicts.length} remarcação(ões)`
                  ) : hasPending ? (
                    `${pendingRequests.length} pendente(s)`
                  ) : (
                    <>
                      {todayOffCount}
                      <span className="text-base font-semibold text-ink-soft ml-1.5">/ {staffList.length}</span>
                    </>
                  )}
                </div>
              </div>

              {(hasConflicts || hasPending) && (
                <button
                  type="button"
                  onClick={() => {
                    if (hasConflicts) {
                      handleTabChange('conflicts');
                    } else {
                      setStatusFilter('pending');
                      handleTabChange('requests');
                    }
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 cursor-pointer transition-colors ${
                    hasConflicts
                      ? 'bg-danger text-white hover:brightness-110'
                      : 'bg-primary text-night hover:bg-primary-dark'
                  }`}
                >
                  {hasConflicts ? 'Ver Remarcações' : 'Revisar Pedidos'}
                </button>
              )}
            </div>

            <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <span className="text-xs text-ink-soft block">
                  {hasConflicts || hasPending ? 'Ausentes hoje' : 'Solicitações pendentes'}
                </span>
                <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                  {hasConflicts || hasPending ? `${todayOffCount} / ${staffList.length}` : pendingRequests.length}
                </span>
              </div>
              <div>
                <span className="text-xs text-ink-soft block">Pendências de remarcação</span>
                <span className={`mt-1 block font-display text-lg font-bold tabular-nums ${conflicts.length > 0 ? 'text-danger' : 'text-ink-soft'}`}>
                  {conflicts.length}
                </span>
              </div>
              <div className="col-span-2 lg:col-span-1">
                <span className="text-xs text-ink-soft block">Próximo fechamento geral</span>
                <span className="mt-1 block text-sm font-bold text-ink dark:text-white truncate">
                  {nextShopClosure
                    ? `${new Date(`${nextShopClosure.start_date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })} — ${nextShopClosure.reason}`
                    : 'Nenhum agendado'}
                </span>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Navegação por Abas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark rounded-xl p-1 gap-1">
          {[
            { id: 'timeline' as HubTab, label: 'Escala & Cobertura', badge: 0 },
            { id: 'requests' as HubTab, label: 'Solicitações & Histórico', badge: pendingRequests.length },
            { id: 'conflicts' as HubTab, label: 'Pendências de Remarcação', badge: conflicts.length },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-primary text-night shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                    activeTab === tab.id
                      ? 'bg-night/20 text-night'
                      : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-slate-500">
          Dica: o expediente semanal padrão (entrada, saída e almoço) continua em{' '}
          <button
            type="button"
            onClick={() => navigate('/team')}
            className="font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
          >
            Profissionais
          </button>
          .
        </p>
      </div>

      {/* Conteúdo das Abas */}
      {loading ? (
        <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-12 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      ) : activeTab === 'timeline' ? (
        <TeamCoverageTimeline
          monthDate={monthDate}
          onChangeMonth={setMonthDate}
          staffList={visibleStaffForTimeline}
          blocks={blocks}
          canManage={isManager}
          canRequestOwn={canRequestTimeOff}
          ownStaffId={ownStaffMember?.id || null}
          onSelectBlock={(blk) => setSelectedBlock(blk)}
          onCreateOnCell={(staffId, dateKey) =>
            handleOpenCreate(staffId, dateKey, staffId === null ? 'agenda_fechada' : 'folga')
          }
        />
      ) : activeTab === 'conflicts' ? (
        <BlockConflictQueue
          tenantId={tenantId}
          tenantSlug={tenantSlug}
          shopName={tenant?.name}
          conflicts={conflicts}
          staffList={staffList}
          canManage={isManager}
          onUpdated={loadData}
          onToast={(msg, tp) => setToast({ message: msg, type: tp })}
        />
      ) : (
        <div className="space-y-4">
          {/* Fila de Aprovação Rápida (para Gestores quando houver pendentes) */}
          {isManager && pendingRequests.length > 0 && (
            <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50/70 dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-amber-600 dark:text-amber-400" />
                <h2 className="text-xs font-black uppercase tracking-wider text-amber-900 dark:text-amber-200">
                  Pedidos de Folga Aguardando Sua Aprovação ({pendingRequests.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="bg-white dark:bg-surface-dark rounded-xl border border-amber-200 dark:border-amber-500/30 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {resolveStaffLabel(req.professional_id)} — {req.reason}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {new Date(`${req.start_date}T12:00:00`).toLocaleDateString('pt-BR')}
                        {req.end_date !== req.start_date &&
                          ` até ${new Date(`${req.end_date}T12:00:00`).toLocaleDateString('pt-BR')}`}
                        {req.block_type === 'time_range'
                          ? ` (${(req.start_time || '').slice(0, 5)}-${(req.end_time || '').slice(0, 5)})`
                          : ' (Dia inteiro)'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApproveBlock(req)}
                        className="p-2 rounded-lg bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer"
                        title="Aprovar folga"
                      >
                        <Check size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBlock(req)}
                        className="p-2 rounded-lg bg-red-500/10 text-red-600 dark:text-red-300 hover:bg-red-500/20 cursor-pointer"
                        title="Revisar / Recusar"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Barra de Filtros */}
          <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar por motivo, observação ou profissional..."
                className="w-full bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ScheduleBlockCategory)}
              className="bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-semibold"
            >
              <option value="all">Todas as categorias</option>
              {SCHEDULE_BLOCK_CATEGORY_LIST.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>

            {(isManager || canViewTeam) && (
              <select
                value={staffFilter}
                onChange={(e) => setStaffFilter(e.target.value)}
                className="bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-semibold"
              >
                <option value="all">Toda a equipe + Unidade</option>
                <option value="shop">Somente Fechamentos Gerais</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'pending' | 'approved' | 'rejected' | 'cancelled')
              }
              className="bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-2 text-xs font-semibold"
            >
              <option value="all">Todos os status</option>
              <option value="approved">Aprovados / Ativos</option>
              <option value="pending">Pendentes</option>
              <option value="rejected">Recusados</option>
              <option value="cancelled">Removidos</option>
            </select>
          </div>

          {/* Lista de Registros */}
          <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark divide-y divide-slate-200 dark:divide-border-dark overflow-hidden">
            {filteredBlocks.length === 0 ? (
              <div className="p-10 text-center">
                <CalendarCheck2 size={28} className="mx-auto text-slate-400 mb-2" />
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  Nenhum registro encontrado com os filtros atuais
                </p>
              </div>
            ) : (
              filteredBlocks.map((block) => {
                const meta = getCategoryMeta(block);
                const isInactive = block.status !== 'active';
                const approval = block.approval_status || 'approved';
                const weekdayText = (block.recurrence_weekdays || [])
                  .map((d) => WEEKDAY_OPTIONS.find((w) => w.value === d)?.short)
                  .filter(Boolean)
                  .join(', ');

                return (
                  <div
                    key={block.id}
                    onClick={() => setSelectedBlock(block)}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-white/[0.02] cursor-pointer transition-colors ${
                      isInactive ? 'opacity-55' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <span className={`size-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${meta.badgeClass}`}>
                        <CategoryIcon iconName={meta.iconName} size={16} />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                            <UserCheck size={12} className="text-slate-400" />
                            {resolveStaffLabel(block.professional_id)}
                          </span>
                          {approval === 'pending' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              Pendente
                            </span>
                          )}
                          {approval === 'rejected' && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300">
                              Recusado
                            </span>
                          )}
                          {isInactive && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-zinc-800 text-slate-500">
                              Removido
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900 dark:text-white mt-1 truncate">
                          {block.reason}
                        </p>
                        <p className="text-xs text-slate-500">
                          {new Date(`${block.start_date}T12:00:00`).toLocaleDateString('pt-BR')}
                          {block.end_date !== block.start_date &&
                            ` até ${new Date(`${block.end_date}T12:00:00`).toLocaleDateString('pt-BR')}`}
                          {block.block_type === 'time_range'
                            ? ` · ${(block.start_time || '').slice(0, 5)} às ${(block.end_time || '').slice(0, 5)}`
                            : ' · Dia inteiro'}
                          {block.recurrence_type !== 'none' &&
                            ` · ${block.recurrence_type === 'biweekly' ? 'Quinzenal' : 'Semanal'}${weekdayText ? ` (${weekdayText})` : ''}`}
                        </p>
                      </div>
                    </div>

                    {isManager && !isInactive && (
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setEditingBlock(block);
                            setIsFormOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-100 dark:bg-white/5 hover:bg-primary/15 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlock(block)}
                          className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                          title="Remover"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Modal unificado de criação/edição/solicitação */}
      <ScheduleBlockFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingBlock(null);
        }}
        tenantId={tenantId}
        userId={user?.id || null}
        staffList={staffList}
        mode={isManager ? 'manager' : 'request'}
        lockedStaffId={isManager ? null : ownStaffMember?.id || null}
        initialStaffId={formInitialStaffId}
        initialDate={formInitialDate}
        initialCategory={formInitialCategory}
        editingBlock={editingBlock}
        onSaved={async (saved, impacted) => {
          await loadData();
          if (saved.approval_status === 'pending') {
            setToast({ message: 'Solicitação enviada para aprovação do gestor!', type: 'success' });
          } else if (impacted.length > 0 && saved.existing_appointments_action === 'review') {
            setToast({
              message: `Registrado! ${impacted.length} agendamento(s) enviado(s) para a aba Pendências de Remarcação.`,
              type: 'info',
            });
          } else {
            setToast({ message: 'Folga / fechamento salvo com sucesso!', type: 'success' });
          }
        }}
      />

      {/* Drawer de detalhe ao clicar */}
      <ScheduleBlockDetailDrawer
        block={selectedBlock}
        onClose={() => setSelectedBlock(null)}
        staffName={selectedBlock ? resolveStaffLabel(selectedBlock.professional_id) : ''}
        canManage={isManager}
        onEdit={(blk) => {
          setEditingBlock(blk);
          setIsFormOpen(true);
        }}
        onDelete={handleDeleteBlock}
        onApprove={handleApproveBlock}
        onReject={handleRejectBlock}
      />

      {/* Modal Importador de Feriados Nacionais */}
      <Modal
        isOpen={isHolidayModalOpen}
        onClose={() => setIsHolidayModalOpen(false)}
        title="Importar Feriados Nacionais"
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Selecione os feriados em que a barbearia não abrirá. Clientes existentes no dia irão para a Fila de Remarcação.
            </p>
            <select
              value={holidayYear}
              onChange={(e) => setHolidayYear(Number(e.target.value))}
              className="bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-bold"
            >
              {[new Date().getFullYear(), new Date().getFullYear() + 1].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[45vh] overflow-y-auto pr-1">
            {holidaysForYear.map((h) => {
              const checked = selectedHolidayDates.includes(h.date);
              const alreadyBlocked = blocks.some(
                (b) =>
                  b.status === 'active' &&
                  !b.professional_id &&
                  b.start_date <= h.date &&
                  b.end_date >= h.date,
              );
              return (
                <label
                  key={h.date}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                    alreadyBlocked
                      ? 'opacity-50 bg-slate-100 dark:bg-white/[0.02] border-slate-200 dark:border-white/5 cursor-not-allowed'
                      : checked
                        ? 'border-rose-400 bg-rose-500/10'
                        : 'border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      disabled={alreadyBlocked}
                      checked={checked || alreadyBlocked}
                      onChange={() => {
                        setSelectedHolidayDates((prev) =>
                          prev.includes(h.date) ? prev.filter((d) => d !== h.date) : [...prev, h.date],
                        );
                      }}
                      className="rounded border-slate-300 text-primary focus:ring-primary"
                    />
                    <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {h.name}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">
                    {new Date(`${h.date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-white/10">
            <button
              type="button"
              onClick={() => setIsHolidayModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={importingHolidays || selectedHolidayDates.length === 0}
              onClick={handleImportSelectedHolidays}
              className="px-5 py-2 rounded-xl text-xs font-black bg-primary text-night hover:bg-primary-dark disabled:opacity-50 cursor-pointer"
            >
              {importingHolidays
                ? 'Importando...'
                : `Fechar Agenda nos ${selectedHolidayDates.length} Feriado(s)`}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default TimeOffHub;
