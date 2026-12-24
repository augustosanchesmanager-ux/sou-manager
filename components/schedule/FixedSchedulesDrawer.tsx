import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PreferredFrequency } from '../../domain/client/types';
import { FREQUENCY_LABELS, WEEKDAY_LABELS } from '../../src/utils/clientProfile';
import {
  addDaysYmd,
  buildFixedScheduleEntries,
  findOverduePendingFixedAppointments,
  getMondayOfWeekYmd,
  planWeekFixedGeneration,
  type EngineAppointmentInput,
  type EngineScheduleBlockInput,
  type FixedClientInput,
  type FixedScheduleEntry,
} from '../../src/utils/fixedScheduleEngine';
import {
  canManageFixedSchedules,
  getFixedExpirationHours,
  recurringScheduleService,
  setFixedExpirationHours,
} from '../../src/modules/schedule/recurringScheduleService';

export interface FixedSchedulesDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string | null | undefined;
  userRole?: string | null;
  currentUserStaffId?: string | null;
  clients: FixedClientInput[];
  staffList: Array<{ id: string; name: string }>;
  servicesList: Array<{ id: string; name: string; price?: number; duration?: number }>;
  appointments: EngineAppointmentInput[];
  scheduleBlocks: EngineScheduleBlockInput[];
  onClientsChanged: (updatedClient: FixedClientInput) => void;
  onAppointmentsChanged: () => Promise<void> | void;
  onToast: (toast: { message: string; type: 'success' | 'error' | 'info' }) => void;
}

const formatYmdBr = (ymd: string): string => {
  const [y, m, d] = ymd.split('-');
  return d && m && y ? `${d}/${m}/${y}` : ymd;
};

const getTodayYmd = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const FixedSchedulesDrawer: React.FC<FixedSchedulesDrawerProps> = ({
  isOpen,
  onClose,
  tenantId,
  userRole,
  currentUserStaffId,
  clients,
  staffList,
  servicesList,
  appointments,
  scheduleBlocks,
  onClientsChanged,
  onAppointmentsChanged,
  onToast,
}) => {
  const canManage = canManageFixedSchedules(userRole);
  const isBarber = !canManage && Boolean(currentUserStaffId);

  const [weekStartYmd, setWeekStartYmd] = useState<string>(() => getMondayOfWeekYmd(getTodayYmd()));
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStaffId, setFilterStaffId] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'paused'>('all');
  const [expirationHours, setExpirationHoursState] = useState<number>(() =>
    getFixedExpirationHours(tenantId)
  );

  // Create / Edit inline form
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingClientId, setEditingClientId] = useState<string>('');
  const [formFrequency, setFormFrequency] = useState<PreferredFrequency>('weekly');
  const [formWeekday, setFormWeekday] = useState<number>(5);
  const [formTime, setFormTime] = useState<string>('18:00');
  const [formStaffId, setFormStaffId] = useState<string>('');
  const [formServiceId, setFormServiceId] = useState<string>('');
  const [formIsActive, setFormIsActive] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState(false);

  // Generation preview modal state
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExpiring, setIsExpiring] = useState(false);

  const allEntries = useMemo(
    () => buildFixedScheduleEntries(clients, staffList, servicesList),
    [clients, staffList, servicesList]
  );

  const visibleEntries = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (isBarber && currentUserStaffId && entry.staffId !== currentUserStaffId) {
        return false;
      }
      if (filterStaffId !== 'all' && entry.staffId !== filterStaffId) return false;
      if (filterStatus === 'active' && !entry.isActive) return false;
      if (filterStatus === 'paused' && entry.isActive) return false;
      if (
        term &&
        !entry.clientName.toLowerCase().includes(term) &&
        !entry.clientPhone.includes(term)
      ) {
        return false;
      }
      return true;
    });
  }, [allEntries, isBarber, currentUserStaffId, filterStaffId, filterStatus, searchTerm]);

  const weekPlan = useMemo(
    () =>
      planWeekFixedGeneration({
        entries: allEntries,
        weekStartYmd,
        appointments,
        scheduleBlocks,
      }),
    [allEntries, weekStartYmd, appointments, scheduleBlocks]
  );

  const overduePending = useMemo(
    () => findOverduePendingFixedAppointments(appointments, expirationHours),
    [appointments, expirationHours]
  );

  const servicesLookup = useMemo(
    () => new Map(servicesList.map((s) => [s.id, s])),
    [servicesList]
  );

  const clientsWithoutFixed = useMemo(() => {
    const fixedIds = new Set(allEntries.map((e) => e.clientId));
    return clients.filter((c) => !fixedIds.has(c.id));
  }, [clients, allEntries]);

  if (!isOpen) return null;

  const openNewForm = () => {
    setEditingClientId(clientsWithoutFixed[0]?.id || clients[0]?.id || '');
    setFormFrequency('weekly');
    setFormWeekday(5);
    setFormTime('18:00');
    setFormStaffId(staffList[0]?.id || '');
    setFormServiceId(servicesList[0]?.id || '');
    setFormIsActive(true);
    setIsFormOpen(true);
  };

  const openEditForm = (entry: FixedScheduleEntry) => {
    setEditingClientId(entry.clientId);
    setFormFrequency(entry.frequency);
    setFormWeekday(entry.weekday);
    setFormTime(entry.time);
    setFormStaffId(entry.staffId || '');
    setFormServiceId(entry.serviceId || '');
    setFormIsActive(entry.isActive);
    setIsFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !editingClientId) return;
    const targetClient = clients.find((c) => c.id === editingClientId);
    if (!targetClient) return;

    setIsSaving(true);
    try {
      const updated = await recurringScheduleService.saveClientFixedSchedule(
        tenantId,
        {
          client: targetClient,
          frequency: formFrequency,
          weekday: formWeekday,
          time: formTime,
          staffId: formStaffId || null,
          serviceId: formServiceId || null,
          isActive: formIsActive,
        },
        userRole
      );
      onClientsChanged(updated);
      setIsFormOpen(false);
      onToast({ message: `Horário fixo salvo para ${targetClient.name}.`, type: 'success' });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Erro ao salvar horário fixo.',
        type: 'error',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePause = async (entry: FixedScheduleEntry) => {
    if (!tenantId) return;
    const targetClient = clients.find((c) => c.id === entry.clientId);
    if (!targetClient) return;
    try {
      const updated = await recurringScheduleService.saveClientFixedSchedule(
        tenantId,
        {
          client: targetClient,
          frequency: entry.frequency,
          weekday: entry.weekday,
          time: entry.time,
          staffId: entry.staffId,
          serviceId: entry.serviceId,
          isActive: !entry.isActive,
          anchorDate: entry.anchorDate,
        },
        userRole
      );
      onClientsChanged(updated);
      onToast({
        message: entry.isActive
          ? `Horário fixo de ${entry.clientName} pausado.`
          : `Horário fixo de ${entry.clientName} reativado.`,
        type: 'info',
      });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Erro ao atualizar status.',
        type: 'error',
      });
    }
  };

  const handleRemoveFixed = async (entry: FixedScheduleEntry) => {
    if (!tenantId) return;
    const targetClient = clients.find((c) => c.id === entry.clientId);
    if (!targetClient) return;
    try {
      const updated = await recurringScheduleService.saveClientFixedSchedule(
        tenantId,
        {
          client: targetClient,
          frequency: null,
          weekday: null,
          time: null,
          staffId: null,
          serviceId: null,
          isActive: false,
          anchorDate: null,
        },
        userRole
      );
      onClientsChanged(updated);
      onToast({ message: `Horário fixo de ${entry.clientName} encerrado.`, type: 'success' });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Erro ao encerrar horário fixo.',
        type: 'error',
      });
    }
  };

  const handleConfirmGeneration = async () => {
    if (!tenantId) return;
    setIsGenerating(true);
    try {
      const created = await recurringScheduleService.generateWeekFixedAppointments(
        tenantId,
        weekPlan.readyToGenerate,
        servicesLookup,
        userRole
      );
      await onAppointmentsChanged();
      setIsPreviewOpen(false);
      onToast({
        message:
          created > 0
            ? `${created} horário(s) fixo(s) gerado(s) como pendentes de confirmação.`
            : 'Nenhum novo horário pendente para gerar nesta semana.',
        type: 'success',
      });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Erro ao gerar fixos da semana.',
        type: 'error',
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleExpireOverdue = async () => {
    if (!tenantId || overduePending.length === 0) return;
    setIsExpiring(true);
    try {
      const count = await recurringScheduleService.expireOverduePendingFixedAppointments(
        tenantId,
        overduePending.map((a) => a.id),
        userRole
      );
      await onAppointmentsChanged();
      onToast({
        message: `${count} pendente(s) vencido(s) liberado(s) na agenda.`,
        type: 'success',
      });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Erro ao expirar pendentes.',
        type: 'error',
      });
    } finally {
      setIsExpiring(false);
    }
  };

  const handleChangeExpirationHours = (hours: number) => {
    try {
      const saved = setFixedExpirationHours(tenantId, hours, userRole);
      setExpirationHoursState(saved);
      onToast({ message: `Prazo de expiração ajustado para ${saved}h antes.`, type: 'info' });
    } catch (err) {
      onToast({
        message: err instanceof Error ? err.message : 'Sem permissão para alterar prazo.',
        type: 'error',
      });
    }
  };

  const weekEndYmd = addDaysYmd(weekStartYmd, 6);

  return createPortal(
    <div className="fixed inset-0 z-[95] overflow-hidden font-sans">
      <div className="fixed inset-0 bg-night/80 transition-opacity" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 flex max-w-full w-full lg:w-[760px]">
        <section className="w-full h-screen bg-cream text-ink flex flex-col border-l border-line shadow-2xl">
          {/* Header */}
          <div className="shrink-0 p-5 border-b border-line bg-card flex items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-warning text-2xl">event_repeat</span>
                <h2 className="text-lg font-black text-ink">Horários Fixos / Cadeira Cativa</h2>
              </div>
              <p className="text-xs text-ink-soft mt-0.5">
                {allEntries.filter((e) => e.isActive).length} ativo(s) ·{' '}
                {allEntries.filter((e) => !e.isActive).length} pausado(s)
                {isBarber && ' · Visualização restrita à sua cadeira'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg border border-line text-ink-soft hover:text-ink hover:bg-ink/5 transition-colors"
              aria-label="Fechar painel de horários fixos"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          {/* Barra de Semana & Ações em Lote */}
          <div className="shrink-0 p-4 border-b border-line bg-cream space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setWeekStartYmd((w) => addDaysYmd(w, -7))}
                  className="px-2.5 py-1.5 rounded-lg border border-line bg-card text-xs font-bold hover:bg-ink/5"
                >
                  ‹ Semana ant.
                </button>
                <div className="px-3 py-1.5 rounded-lg border border-line bg-card text-xs font-bold text-ink">
                  {formatYmdBr(weekStartYmd)} – {formatYmdBr(weekEndYmd)}
                </div>
                <button
                  type="button"
                  onClick={() => setWeekStartYmd((w) => addDaysYmd(w, 7))}
                  className="px-2.5 py-1.5 rounded-lg border border-line bg-card text-xs font-bold hover:bg-ink/5"
                >
                  Próx. semana ›
                </button>
              </div>

              {canManage && (
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold text-ink-soft">Expirar sem confirmação:</label>
                  <select
                    value={expirationHours}
                    onChange={(e) => handleChangeExpirationHours(Number(e.target.value))}
                    className="px-2 py-1.5 rounded-lg border border-line bg-card text-xs font-bold text-ink"
                  >
                    <option value={12}>12h antes</option>
                    <option value={24}>24h antes</option>
                    <option value={48}>48h antes</option>
                    <option value={72}>72h antes</option>
                  </select>
                </div>
              )}
            </div>

            {canManage && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openNewForm}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-line bg-card text-xs font-bold text-ink hover:bg-ink/5"
                >
                  <span className="material-symbols-outlined text-sm">add</span>
                  Novo Horário Fixo
                </button>
                <button
                  type="button"
                  onClick={() => setIsPreviewOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-night text-xs font-black hover:bg-primary/90 shadow-sm"
                >
                  <span className="material-symbols-outlined text-sm">auto_awesome</span>
                  Gerar fixos da semana ({weekPlan.readyToGenerate.length})
                </button>
                <button
                  type="button"
                  disabled={overduePending.length === 0 || isExpiring}
                  onClick={handleExpireOverdue}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold disabled:opacity-40"
                >
                  <span className="material-symbols-outlined text-sm">event_busy</span>
                  {isExpiring
                    ? 'Expirando...'
                    : `Expirar pendentes vencidos (${overduePending.length})`}
                </button>
              </div>
            )}

            {/* Filtros */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar cliente ou telefone..."
                className="px-3 py-2 rounded-lg border border-line bg-card text-xs text-ink"
              />
              {!isBarber && (
                <select
                  value={filterStaffId}
                  onChange={(e) => setFilterStaffId(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-line bg-card text-xs text-ink"
                >
                  <option value="all">Todos os barbeiros</option>
                  {staffList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as 'all' | 'active' | 'paused')}
                className="px-3 py-2 rounded-lg border border-line bg-card text-xs text-ink"
              >
                <option value="all">Todos os status</option>
                <option value="active">Somente ativos</option>
                <option value="paused">Somente pausados</option>
              </select>
            </div>
          </div>

          {/* Conteúdo */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {isFormOpen && canManage && (
              <form
                onSubmit={handleSaveForm}
                className="p-4 rounded-xl border border-primary/40 bg-card space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-ink">
                    {clients.find((c) => c.id === editingClientId)?.preferred_frequency
                      ? 'Editar Horário Fixo'
                      : 'Novo Horário Fixo'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    className="text-xs font-bold text-ink-soft hover:text-ink"
                  >
                    Cancelar
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Cliente
                    </label>
                    <select
                      value={editingClientId}
                      onChange={(e) => setEditingClientId(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    >
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Barbeiro
                    </label>
                    <select
                      value={formStaffId}
                      onChange={(e) => setFormStaffId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    >
                      <option value="">Qualquer profissional</option>
                      {staffList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Serviço
                    </label>
                    <select
                      value={formServiceId}
                      onChange={(e) => setFormServiceId(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    >
                      <option value="">Serviço padrão</option>
                      {servicesList.map((srv) => (
                        <option key={srv.id} value={srv.id}>
                          {srv.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Frequência
                    </label>
                    <select
                      value={formFrequency}
                      onChange={(e) => setFormFrequency(e.target.value as PreferredFrequency)}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    >
                      <option value="weekly">Semanal</option>
                      <option value="biweekly">Quinzenal</option>
                      <option value="monthly">Mensal</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Dia da semana
                    </label>
                    <select
                      value={formWeekday}
                      onChange={(e) => setFormWeekday(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    >
                      {Object.entries(WEEKDAY_LABELS).map(([num, label]) => (
                        <option key={num} value={num}>
                          {label.full}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-ink-soft mb-1">
                      Hora
                    </label>
                    <input
                      type="time"
                      value={formTime}
                      onChange={(e) => setFormTime(e.target.value)}
                      required
                      className="w-full px-3 py-2 rounded-lg border border-line bg-cream text-xs text-ink"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formIsActive}
                      onChange={(e) => setFormIsActive(e.target.checked)}
                      className="rounded border-line"
                    />
                    Ativo para geração semanal
                  </label>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-4 py-2 rounded-xl bg-primary text-night text-xs font-black hover:bg-primary/90 disabled:opacity-50"
                  >
                    {isSaving ? 'Salvando...' : 'Salvar Horário Fixo'}
                  </button>
                </div>
              </form>
            )}

            {/* Prévia de Geração com Alertas de Exceção */}
            {isPreviewOpen && canManage && (
              <div className="p-4 rounded-xl border border-amber-500/40 bg-card space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black text-ink">
                    Prévia da Semana ({formatYmdBr(weekStartYmd)} – {formatYmdBr(weekEndYmd)})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsPreviewOpen(false)}
                    className="text-xs font-bold text-ink-soft hover:text-ink"
                  >
                    Fechar prévia
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                      {weekPlan.readyToGenerate.length}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-ink-soft">Aptos a gerar</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20">
                    <div className="text-base font-black text-amber-600 dark:text-amber-400">
                      {weekPlan.exceptions.length}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-ink-soft">Exceções</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-ink/5 border border-line">
                    <div className="text-base font-black text-ink">
                      {weekPlan.alreadyGenerated.length}
                    </div>
                    <div className="text-[10px] font-bold uppercase text-ink-soft">Já gerados</div>
                  </div>
                </div>

                {weekPlan.exceptions.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-black uppercase text-amber-600 dark:text-amber-400">
                      Alertas de exceção (não serão sobrescritos):
                    </p>
                    <ul className="space-y-1 max-h-40 overflow-y-auto">
                      {weekPlan.exceptions.map((ex) => (
                        <li
                          key={`${ex.entry.clientId}-${ex.dateYmd}`}
                          className="text-xs p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-ink"
                        >
                          <strong>{ex.entry.clientName}</strong> ({formatYmdBr(ex.dateYmd)} às{' '}
                          {ex.entry.time}): {ex.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setIsPreviewOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-ink-soft"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating || weekPlan.readyToGenerate.length === 0}
                    onClick={handleConfirmGeneration}
                    className="px-4 py-2 rounded-xl bg-primary text-night text-xs font-black hover:bg-primary/90 disabled:opacity-50"
                  >
                    {isGenerating
                      ? 'Gerando...'
                      : `Confirmar geração (${weekPlan.readyToGenerate.length})`}
                  </button>
                </div>
              </div>
            )}

            {/* Lista Central */}
            {visibleEntries.length === 0 ? (
              <div className="p-8 text-center rounded-xl border border-dashed border-line bg-card">
                <p className="text-sm font-bold text-ink">Nenhum horário fixo encontrado</p>
                <p className="text-xs text-ink-soft mt-1">
                  {canManage
                    ? 'Clique em "Novo Horário Fixo" para cadastrar sem precisar abrir o perfil do cliente.'
                    : 'Nenhum horário fixo vinculado à sua cadeira.'}
                </p>
              </div>
            ) : (
              visibleEntries.map((entry) => (
                <div
                  key={entry.clientId}
                  className={`p-3.5 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    entry.isActive ? 'border-line' : 'border-line opacity-65'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-ink">{entry.clientName}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          entry.isActive
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-500/15 text-slate-500'
                        }`}
                      >
                        {entry.isActive ? 'Ativo' : 'Pausado'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400">
                        {FREQUENCY_LABELS[entry.frequency]}
                      </span>
                    </div>
                    <p className="text-xs text-ink-soft">
                      <strong>{WEEKDAY_LABELS[entry.weekday]?.full}</strong> às{' '}
                      <strong>{entry.time}</strong> · {entry.staffName} · {entry.serviceName}
                    </p>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(entry)}
                        className="px-2.5 py-1.5 rounded-lg border border-line text-xs font-bold hover:bg-ink/5"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePause(entry)}
                        className="px-2.5 py-1.5 rounded-lg border border-line text-xs font-bold hover:bg-ink/5"
                      >
                        {entry.isActive ? 'Pausar' : 'Reativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveFixed(entry)}
                        className="px-2.5 py-1.5 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-500/10"
                      >
                        Encerrar
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>,
    document.body
  );
};

export default FixedSchedulesDrawer;
