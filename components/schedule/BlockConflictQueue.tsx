import React, { useState } from 'react';
import { CalendarClock, CheckCircle2, MessageCircle, ArrowRightLeft } from 'lucide-react';
import Modal from '../ui/Modal';
import DatePickerInput from '../ui/DatePickerInput';
import {
  buildPublicBookingUrl,
  generateWhatsAppLink,
  getFirstName,
} from '../../src/utils/whatsappHub';
import { toLocalDateKey } from '../../src/utils/dateTimezone';
import {
  scheduleBlockApplicationService,
  type PendingBlockConflictItem,
} from '../../application/scheduleBlock';

interface BlockConflictQueueProps {
  tenantId: string;
  tenantSlug?: string | null;
  shopName?: string | null;
  conflicts: PendingBlockConflictItem[];
  staffList: Array<{ id: string; name: string }>;
  canManage: boolean;
  onUpdated: () => Promise<void> | void;
  onToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

export const BlockConflictQueue: React.FC<BlockConflictQueueProps> = ({
  tenantId,
  tenantSlug,
  shopName,
  conflicts,
  staffList,
  canManage,
  onUpdated,
  onToast,
}) => {
  const [rescheduleTarget, setRescheduleTarget] = useState<PendingBlockConflictItem | null>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('10:00');
  const [newStaffId, setNewStaffId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const openRescheduleModal = (item: PendingBlockConflictItem) => {
    const start = new Date(item.appointment.startTime);
    const localTime = start.toLocaleTimeString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    setRescheduleTarget(item);
    setNewDate(toLocalDateKey(item.appointment.startTime));
    setNewTime(localTime.slice(0, 5));
    setNewStaffId(item.appointment.staffId || staffList[0]?.id || '');
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !tenantId || !newDate || !newTime) return;
    setBusyId(rescheduleTarget.appointment.id);
    try {
      const startIso = `${newDate}T${newTime}:00-03:00`;
      const durationMs = Math.max(rescheduleTarget.appointment.duration || 0.5, 0.25) * 3600 * 1000;
      const endIso = new Date(new Date(startIso).getTime() + durationMs).toISOString();
      const targetStaff = staffList.find((s) => s.id === newStaffId);

      await scheduleBlockApplicationService.rescheduleImpactedAppointment({
        tenantId,
        block: rescheduleTarget.block,
        appointmentId: rescheduleTarget.appointment.id,
        newStaffId: newStaffId || null,
        newStaffName: targetStaff?.name || rescheduleTarget.appointment.staffName || 'Profissional',
        newStartTimeIso: startIso,
        newEndTimeIso: endIso,
      });

      setRescheduleTarget(null);
      await onUpdated();
      onToast?.('Agendamento remarcado e pendência concluída!', 'success');
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Erro ao remarcar agendamento.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (item: PendingBlockConflictItem) => {
    if (!tenantId) return;
    setBusyId(item.appointment.id);
    try {
      await scheduleBlockApplicationService.dismissConflictAppointment({
        tenantId,
        block: item.block,
        appointmentId: item.appointment.id,
      });
      await onUpdated();
      onToast?.('Pendência marcada como resolvida.', 'success');
    } catch (err: unknown) {
      onToast?.(err instanceof Error ? err.message : 'Falha ao atualizar pendência.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenWhatsApp = (item: PendingBlockConflictItem) => {
    const firstName = getFirstName(item.appointment.clientName);
    const dateLabel = new Date(item.appointment.startTime).toLocaleDateString('pt-BR');
    const timeLabel = new Date(item.appointment.startTime).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const bookingUrl = buildPublicBookingUrl(tenantSlug);
    const msg =
      `Olá *${firstName}*, tudo bem? Aqui é da *${shopName || 'barbearia'}*.\n\n` +
      `Precisamos ajustar seu horário de *${item.appointment.serviceName || 'atendimento'}* do dia *${dateLabel}* às *${timeLabel}* ` +
      `(${item.block.reason}).\n\n` +
      `Podemos te encaixar com outro barbeiro no mesmo horário ou escolher um novo horário por aqui: ${bookingUrl}`;

    const url = generateWhatsAppLink(item.appointment.clientPhone, msg);
    if (!url) {
      onToast?.('Cliente sem telefone válido para WhatsApp.', 'info');
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  if (conflicts.length === 0) {
    return (
      <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark p-10 text-center">
        <div className="size-12 rounded-2xl bg-emerald-500/10 text-emerald-500 flex items-center justify-center mx-auto mb-3">
          <CheckCircle2 size={24} />
        </div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Nenhuma pendência de remarcação
        </h3>
        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
          Todos os bloqueios e folgas estão alinhados com os agendamentos existentes.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="space-y-3">
        {conflicts.map((item) => {
          const isBusy = busyId === item.appointment.id;
          const dateLabel = new Date(item.appointment.startTime).toLocaleDateString('pt-BR', {
            weekday: 'short',
            day: '2-digit',
            month: '2-digit',
          });
          const timeLabel = new Date(item.appointment.startTime).toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <div
              key={`${item.block.id}:${item.appointment.id}`}
              className="bg-white dark:bg-surface-dark rounded-2xl border border-amber-300/70 dark:border-amber-500/30 p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-amber-500/15 text-amber-800 dark:text-amber-300">
                    <CalendarClock size={11} />
                    {dateLabel} · {timeLabel}
                  </span>
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    Motivo: {item.block.reason}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {item.appointment.clientName} — {item.appointment.serviceName || 'Serviço'}
                </p>
                <p className="text-xs text-slate-500">
                  Profissional atual: <strong>{item.appointment.staffName || 'Não definido'}</strong>
                  {item.appointment.clientPhone ? ` · Tel: ${item.appointment.clientPhone}` : ''}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenWhatsApp(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors cursor-pointer"
                >
                  <MessageCircle size={14} />
                  WhatsApp
                </button>

                {canManage && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openRescheduleModal(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-primary text-night hover:bg-primary-dark transition-colors cursor-pointer"
                    >
                      <ArrowRightLeft size={14} />
                      Remarcar / Transferir
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDismiss(item)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      Resolvido
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Remarcar ou Transferir Cliente"
        maxWidth="md"
      >
        {rescheduleTarget && (
          <form onSubmit={handleConfirmReschedule} className="space-y-4">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#161616] border border-slate-200 dark:border-white/10 text-xs space-y-1">
              <p className="font-bold text-slate-900 dark:text-white">
                {rescheduleTarget.appointment.clientName}
              </p>
              <p className="text-slate-500">
                {rescheduleTarget.appointment.serviceName || 'Atendimento'} · Conflito: {rescheduleTarget.block.reason}
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                Barbeiro responsável
              </label>
              <select
                value={newStaffId}
                onChange={(e) => setNewStaffId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
              >
                {staffList.map((staff) => (
                  <option key={staff.id} value={staff.id}>
                    {staff.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Nova Data
                </label>
                <DatePickerInput
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Novo Horário
                </label>
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-sm"
                />
              </div>
            </div>

            <div className="pt-3 flex justify-end gap-2 border-t border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busyId === rescheduleTarget.appointment.id}
                className="px-5 py-2 rounded-xl text-xs font-black bg-primary text-night hover:bg-primary-dark cursor-pointer"
              >
                {busyId === rescheduleTarget.appointment.id ? 'Salvando...' : 'Confirmar Remarcação'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
};
