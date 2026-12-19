import React, { useEffect, useMemo, useState } from 'react';
import Modal from '../ui/Modal';
import DatePickerInput from '../ui/DatePickerInput';
import { CategoryIcon } from './CategoryIcon';
import {
  SCHEDULE_BLOCK_CATEGORIES,
  SCHEDULE_BLOCK_CATEGORY_LIST,
  WEEKDAY_OPTIONS,
  getNationalHolidaysBR,
  inferBlockCategory,
  type ScheduleBlockCategory,
} from '../../domain/scheduleBlock/categories';
import {
  type ExistingAppointmentsAction,
  type ScheduleBlock,
  type ScheduleBlockInput,
  type ScheduleBlockRecurrence,
  toDateKey,
} from '../../services/scheduleBlocksApi';
import {
  QUICK_BLOCK_PRESETS,
  calculatePresetTimes,
  type QuickBlockPresetId,
} from '../../services/scheduleQuickBlocks';
import {
  scheduleBlockApplicationService,
  type ImpactedAppointmentItem,
} from '../../application/scheduleBlock';

export interface ScheduleBlockStaffOption {
  id: string;
  name: string;
}

export interface ScheduleBlockFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  userId: string | null;
  staffList: ScheduleBlockStaffOption[];
  mode: 'manager' | 'request';
  lockedStaffId?: string | null;
  initialStaffId?: string | null;
  initialDate?: string | null;
  initialCategory?: ScheduleBlockCategory | null;
  editingBlock?: ScheduleBlock | null;
  onSaved: (saved: ScheduleBlock, impacted: ImpactedAppointmentItem[]) => Promise<void> | void;
}

interface FormState {
  category: ScheduleBlockCategory;
  blockType: 'full_day' | 'time_range';
  professionalScope: 'all' | 'specific';
  professionalId: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  reason: string;
  notes: string;
  recurrence: ScheduleBlockRecurrence;
  recurrenceUntil: string;
  recurrenceWeekdays: number[];
  actionForExisting: ExistingAppointmentsAction;
}

const buildInitialFormState = (params: {
  mode: 'manager' | 'request';
  lockedStaffId?: string | null;
  initialStaffId?: string | null;
  initialDate?: string | null;
  initialCategory?: ScheduleBlockCategory | null;
  editingBlock?: ScheduleBlock | null;
  staffList: ScheduleBlockStaffOption[];
}): FormState => {
  const { mode, lockedStaffId, initialStaffId, initialDate, initialCategory, editingBlock, staffList } = params;
  const today = initialDate || toDateKey(new Date());

  if (editingBlock) {
    const category = inferBlockCategory(editingBlock);
    const startDow = new Date(`${editingBlock.start_date}T12:00:00`).getDay();
    return {
      category,
      blockType: editingBlock.block_type,
      professionalScope: editingBlock.professional_id ? 'specific' : 'all',
      professionalId: editingBlock.professional_id || staffList[0]?.id || '',
      startDate: editingBlock.start_date,
      endDate: editingBlock.end_date,
      startTime: (editingBlock.start_time || '12:00').slice(0, 5),
      endTime: (editingBlock.end_time || '13:00').slice(0, 5),
      reason: editingBlock.reason,
      notes: editingBlock.notes || '',
      recurrence: editingBlock.recurrence_type || 'none',
      recurrenceUntil: editingBlock.recurrence_until || '',
      recurrenceWeekdays:
        Array.isArray(editingBlock.recurrence_weekdays) && editingBlock.recurrence_weekdays.length > 0
          ? editingBlock.recurrence_weekdays
          : [startDow],
      actionForExisting: editingBlock.existing_appointments_action || 'review',
    };
  }

  const defaultCat: ScheduleBlockCategory = initialCategory || (mode === 'request' ? 'folga' : 'folga');
  const meta = SCHEDULE_BLOCK_CATEGORIES[defaultCat];
  const resolvedStaffId = lockedStaffId || initialStaffId || staffList[0]?.id || '';
  const shouldScopeAll = mode === 'manager' && !lockedStaffId && !initialStaffId && meta.allowAllProfessionals && defaultCat !== 'folga';
  const startDow = new Date(`${today}T12:00:00`).getDay();

  return {
    category: defaultCat,
    blockType: meta.defaultBlockType,
    professionalScope: shouldScopeAll ? 'all' : 'specific',
    professionalId: resolvedStaffId,
    startDate: today,
    endDate: today,
    startTime: '12:00',
    endTime: '13:00',
    reason: meta.defaultReason,
    notes: '',
    recurrence: 'none',
    recurrenceUntil: '',
    recurrenceWeekdays: [startDow],
    actionForExisting: 'review',
  };
};

export const ScheduleBlockFormModal: React.FC<ScheduleBlockFormModalProps> = ({
  isOpen,
  onClose,
  tenantId,
  userId,
  staffList,
  mode,
  lockedStaffId,
  initialStaffId,
  initialDate,
  initialCategory,
  editingBlock,
  onSaved,
}) => {
  const [form, setForm] = useState<FormState>(() =>
    buildInitialFormState({ mode, lockedStaffId, initialStaffId, initialDate, initialCategory, editingBlock, staffList }),
  );
  const [impacted, setImpacted] = useState<ImpactedAppointmentItem[]>([]);
  const [checkingImpact, setCheckingImpact] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHolidayPicker, setShowHolidayPicker] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setForm(
      buildInitialFormState({ mode, lockedStaffId, initialStaffId, initialDate, initialCategory, editingBlock, staffList }),
    );
    setImpacted([]);
    setError(null);
    setShowHolidayPicker(false);
  }, [isOpen, mode, lockedStaffId, initialStaffId, initialDate, initialCategory, editingBlock, staffList]);

  const availableCategories = useMemo(() => {
    if (mode === 'request') {
      return SCHEDULE_BLOCK_CATEGORY_LIST.filter((c) => c.id === 'folga' || c.id === 'ferias' || c.id === 'pausa');
    }
    return SCHEDULE_BLOCK_CATEGORY_LIST;
  }, [mode]);

  const holidays = useMemo(() => {
    const year = Number((form.startDate || '').slice(0, 4)) || new Date().getFullYear();
    return getNationalHolidaysBR(year);
  }, [form.startDate]);

  const draftPayload: ScheduleBlockInput = useMemo(() => {
    const profId =
      mode === 'request'
        ? (lockedStaffId || form.professionalId || null)
        : form.professionalScope === 'all'
          ? null
          : (form.professionalId || null);

    return {
      professional_id: profId,
      block_type: form.blockType,
      category: form.category,
      start_date: form.startDate,
      end_date: form.recurrence === 'none' ? form.endDate : form.startDate,
      start_time: form.blockType === 'time_range' ? form.startTime : null,
      end_time: form.blockType === 'time_range' ? form.endTime : null,
      reason: form.reason.trim(),
      notes: form.notes.trim() || null,
      recurrence_type: form.recurrence,
      recurrence_until: form.recurrence !== 'none' ? (form.recurrenceUntil || null) : null,
      recurrence_weekdays: form.recurrence !== 'none' ? form.recurrenceWeekdays : null,
      recurrence_interval_weeks: form.recurrence === 'biweekly' ? 2 : 1,
      existing_appointments_action: form.actionForExisting,
    };
  }, [form, lockedStaffId, mode]);

  // Verifica automaticamente agendamentos impactados quando datas/horários são válidos
  useEffect(() => {
    if (!isOpen || !tenantId || !form.startDate || !form.endDate) return;
    if (form.endDate < form.startDate) return;
    if (form.blockType === 'time_range' && (!form.startTime || !form.endTime || form.endTime <= form.startTime)) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setCheckingImpact(true);
      try {
        const res = await scheduleBlockApplicationService.findImpactedAppointments(tenantId, draftPayload);
        if (!cancelled) setImpacted(res.appointments);
      } catch {
        if (!cancelled) setImpacted([]);
      } finally {
        if (!cancelled) setCheckingImpact(false);
      }
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, tenantId, draftPayload, form.startDate, form.endDate, form.blockType, form.startTime, form.endTime]);

  const handleSelectCategory = (cat: ScheduleBlockCategory) => {
    const meta = SCHEDULE_BLOCK_CATEGORIES[cat];
    setForm((prev) => {
      const prevDefaultReason = SCHEDULE_BLOCK_CATEGORIES[prev.category].defaultReason;
      const shouldReplaceReason = !prev.reason.trim() || prev.reason.trim() === prevDefaultReason;
      const nextScope =
        mode === 'request'
          ? 'specific'
          : !meta.allowAllProfessionals
            ? 'specific'
            : cat === 'feriado' || cat === 'agenda_fechada'
              ? 'all'
              : prev.professionalScope;

      return {
        ...prev,
        category: cat,
        blockType: meta.defaultBlockType,
        professionalScope: nextScope,
        reason: shouldReplaceReason ? meta.defaultReason : prev.reason,
      };
    });
    setShowHolidayPicker(cat === 'feriado');
    setError(null);
  };

  const handleApplyQuickPreset = (presetId: QuickBlockPresetId) => {
    try {
      const calculated = calculatePresetTimes(presetId, form.startTime || undefined);
      setForm((prev) => ({
        ...prev,
        category: presetId === 'folga_hoje' ? 'folga' : 'pausa',
        blockType: calculated.blockType === 'full_day' ? 'full_day' : 'time_range',
        startTime: calculated.startTime,
        endTime: calculated.endTime,
        reason: calculated.reason,
      }));
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erro ao aplicar preset.');
    }
  };

  const handleToggleWeekday = (dayValue: number) => {
    setForm((prev) => {
      const exists = prev.recurrenceWeekdays.includes(dayValue);
      const next = exists
        ? prev.recurrenceWeekdays.filter((d) => d !== dayValue)
        : [...prev.recurrenceWeekdays, dayValue].sort((a, b) => a - b);
      return { ...prev, recurrenceWeekdays: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) {
      setError('Tenant inválido.');
      return;
    }

    const validationErrors = scheduleBlockApplicationService.validateBlock({
      reason: form.reason,
      startDate: form.startDate,
      endDate: form.recurrence === 'none' ? form.endDate : form.startDate,
      startTime: form.startTime,
      endTime: form.endTime,
      blockType: form.blockType,
      category: form.category,
      recurrenceType: form.recurrence,
      recurrenceUntil: form.recurrenceUntil || null,
      recurrenceWeekdays: form.recurrence !== 'none' ? form.recurrenceWeekdays : null,
      professionalId: draftPayload.professional_id,
    });

    if (validationErrors.length > 0) {
      setError(validationErrors[0]);
      return;
    }

    if (draftPayload.professional_id === null && !SCHEDULE_BLOCK_CATEGORIES[form.category].allowAllProfessionals) {
      setError('Selecione um profissional para este tipo de folga.');
      return;
    }

    if (form.professionalScope === 'specific' && !draftPayload.professional_id) {
      setError('Selecione um profissional.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const conflictCheck = await scheduleBlockApplicationService.checkConflicts(
        tenantId,
        {
          ...draftPayload,
          approval_status: mode === 'request' ? 'pending' : 'approved',
        },
        editingBlock?.id,
      );

      if (conflictCheck.hasConflicts) {
        setError(
          `Já existe um bloqueio conflitante neste período (${conflictCheck.conflictingBlocks[0]?.reason || 'Bloqueio ativo'}). Ajuste as datas ou edite o bloqueio existente.`,
        );
        return;
      }

      let saved: ScheduleBlock;
      if (mode === 'request' && !editingBlock) {
        saved = await scheduleBlockApplicationService.requestTimeOff({
          tenantId,
          userId: userId || '',
          payload: draftPayload,
        });
      } else {
        saved = await scheduleBlockApplicationService.saveBlock({
          tenantId,
          userId: userId || '',
          editingBlockId: editingBlock?.id,
          payload: draftPayload,
          existingAppointmentsAction: form.actionForExisting,
        });
      }

      await onSaved(saved, impacted);
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'object' && err !== null && 'message' in err && typeof (err as { message?: unknown }).message === 'string'
            ? (err as { message: string }).message
            : 'Não foi possível salvar.';
      setError(msg);
    } finally {
      setSaving(false);
    }
  };

  const title = editingBlock
    ? 'Editar Folga / Bloqueio'
    : mode === 'request'
      ? 'Solicitar Folga ou Ausência'
      : 'Nova Folga ou Fechamento';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      maxWidth="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="schedule-block-form"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl text-xs font-black bg-primary text-night hover:bg-primary-dark disabled:opacity-60 transition-all shadow-sm cursor-pointer"
          >
            {saving
              ? 'Salvando...'
              : editingBlock
                ? 'Salvar Alterações'
                : mode === 'request'
                  ? 'Enviar Solicitação'
                  : 'Confirmar Registro'}
          </button>
        </>
      }
    >
      <form id="schedule-block-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-900/20 text-xs font-semibold text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {/* Seletor visual de categoria */}
        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Tipo de Registro
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {availableCategories.map((cat) => {
              const selected = form.category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? `${cat.badgeClass} ring-2 ring-amber-500/40 shadow-xs`
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161616] hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className={`size-8 rounded-lg flex items-center justify-center shrink-0 ${cat.badgeClass}`}>
                    <CategoryIcon iconName={cat.iconName} size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{cat.label}</p>
                    <p className="text-[10px] opacity-75 truncate">{cat.defaultBlockType === 'full_day' ? 'Dia(s)' : 'Horário'}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Presets rápidos de 1 clique (visível para gestor) */}
        {mode === 'manager' && !editingBlock && (
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Atalhos Rápidos
              </span>
              {form.category === 'feriado' && (
                <button
                  type="button"
                  onClick={() => setShowHolidayPicker((prev) => !prev)}
                  className="text-xs font-bold text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
                >
                  {showHolidayPicker ? 'Ocultar lista de feriados' : 'Escolher feriado nacional'}
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUICK_BLOCK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyQuickPreset(preset.id)}
                  className="px-2.5 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#181818] hover:border-amber-500/40 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-all cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Lista rápida de feriados nacionais */}
        {showHolidayPicker && form.category === 'feriado' && (
          <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/60 dark:bg-rose-950/20 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300">
              Feriados Nacionais ({form.startDate.slice(0, 4)})
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
              {holidays.map((h) => (
                <button
                  key={h.date}
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({
                      ...prev,
                      startDate: h.date,
                      endDate: h.date,
                      reason: `Feriado - ${h.name}`,
                      blockType: 'full_day',
                      professionalScope: 'all',
                      recurrence: 'none',
                    }));
                    setShowHolidayPicker(false);
                  }}
                  className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-rose-200/70 dark:border-rose-500/20 hover:border-rose-400 text-left text-xs cursor-pointer"
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{h.name}</span>
                  <span className="text-[10px] font-mono text-slate-500 shrink-0 ml-2">
                    {new Date(`${h.date}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Escopo: Profissional ou Toda a Barbearia + Dia Inteiro / Intervalo */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Quem será bloqueado
            </label>
            {mode === 'request' && lockedStaffId ? (
              <div className="w-full bg-slate-100 dark:bg-[#161616] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200">
                {staffList.find((s) => s.id === lockedStaffId)?.name || 'Minha Agenda'}
              </div>
            ) : (
              <select
                value={form.professionalScope === 'all' ? 'all' : form.professionalId}
                onChange={(e) => {
                  if (e.target.value === 'all') {
                    setForm((prev) => ({ ...prev, professionalScope: 'all', professionalId: '' }));
                  } else {
                    setForm((prev) => ({ ...prev, professionalScope: 'specific', professionalId: e.target.value }));
                  }
                }}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              >
                {SCHEDULE_BLOCK_CATEGORIES[form.category].allowAllProfessionals && (
                  <option value="all">Toda a barbearia (Fechamento Geral)</option>
                )}
                {staffList.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Duração no dia
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, blockType: 'full_day' }))}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  form.blockType === 'full_day'
                    ? 'bg-primary text-night border-primary shadow-xs'
                    : 'bg-slate-50 dark:bg-[#1A1A1A] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                Dia Inteiro
              </button>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, blockType: 'time_range' }))}
                className={`py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                  form.blockType === 'time_range'
                    ? 'bg-primary text-night border-primary shadow-xs'
                    : 'bg-slate-50 dark:bg-[#1A1A1A] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300'
                }`}
              >
                Horário Específico
              </button>
            </div>
          </div>
        </div>

        {/* Datas e Recorrência */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              {form.recurrence === 'none' ? 'Data inicial' : 'A partir de'}
            </label>
            <DatePickerInput
              value={form.startDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                setForm((prev) => ({
                  ...prev,
                  startDate: nextStart,
                  endDate: prev.endDate < nextStart ? nextStart : prev.endDate,
                }));
              }}
              className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
            />
          </div>

          {form.recurrence === 'none' ? (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Data final
              </label>
              <DatePickerInput
                value={form.endDate}
                onChange={(e) => setForm((prev) => ({ ...prev, endDate: e.target.value }))}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Repetir até (opcional)
              </label>
              <DatePickerInput
                value={form.recurrenceUntil}
                onChange={(e) => setForm((prev) => ({ ...prev, recurrenceUntil: e.target.value }))}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              />
            </div>
          )}
        </div>

        {/* Horário específico */}
        {form.blockType === 'time_range' && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Hora inicial
              </label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm((prev) => ({ ...prev, startTime: e.target.value }))}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Hora final
              </label>
              <input
                type="time"
                value={form.endTime}
                onChange={(e) => setForm((prev) => ({ ...prev, endTime: e.target.value }))}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              />
            </div>
          </div>
        )}

        {/* Recorrência */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Repetição / Escala
            </label>
            <div className="flex gap-1.5">
              {[
                { id: 'none', label: 'Única vez' },
                { id: 'weekly', label: 'Semanal' },
                { id: 'biweekly', label: 'Quinzenal' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, recurrence: opt.id as ScheduleBlockRecurrence }))}
                  className={`px-3 py-1 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                    form.recurrence === opt.id
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40'
                      : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {form.recurrence !== 'none' && (
            <div>
              <p className="text-[11px] text-slate-500 mb-1.5">Dias da semana que se repetem:</p>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_OPTIONS.map((day) => {
                  const active = form.recurrenceWeekdays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => handleToggleWeekday(day.value)}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        active
                          ? 'bg-primary text-night border-primary'
                          : 'bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Motivo & Ação para agendamentos existentes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Motivo visível na Agenda *
            </label>
            <input
              type="text"
              value={form.reason}
              onChange={(e) => setForm((prev) => ({ ...prev, reason: e.target.value }))}
              placeholder="Ex: Folga de segunda, Feriado, Consulta médica..."
              className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
            />
          </div>

          {mode === 'manager' && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Se já houver clientes agendados
              </label>
              <select
                value={form.actionForExisting}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    actionForExisting: e.target.value as ExistingAppointmentsAction,
                  }))
                }
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              >
                <option value="review">Enviar para Fila de Remarcação (Recomendado)</option>
                <option value="keep">Manter já marcados e bloquear apenas novos</option>
                <option value="cancel">Cancelar agendamentos impactados</option>
              </select>
            </div>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
            Observação interna (opcional)
          </label>
          <textarea
            value={form.notes}
            onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
            rows={2}
            placeholder="Detalhes para a equipe ou recepção..."
            className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
          />
        </div>

        {/* Prévia de agendamentos impactados */}
        {checkingImpact ? (
          <p className="text-xs text-slate-400">Verificando agendamentos existentes no período...</p>
        ) : impacted.length > 0 ? (
          <div className="p-3 rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 space-y-1.5">
            <p className="text-xs font-black uppercase tracking-wide text-amber-800 dark:text-amber-300">
              {impacted.length} agendamento(s) já marcado(s) neste período
            </p>
            <div className="max-h-24 overflow-y-auto space-y-1">
              {impacted.slice(0, 8).map((apt) => (
                <p key={apt.id} className="text-xs text-amber-900 dark:text-amber-200">
                  • {new Date(apt.startTime).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}{' '}
                  às {new Date(apt.startTime).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} —{' '}
                  <strong>{apt.clientName}</strong> ({apt.serviceName || 'Serviço'})
                </p>
              ))}
              {impacted.length > 8 && (
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  + {impacted.length - 8} outro(s) agendamento(s)
                </p>
              )}
            </div>
          </div>
        ) : null}

      </form>
    </Modal>
  );
};
