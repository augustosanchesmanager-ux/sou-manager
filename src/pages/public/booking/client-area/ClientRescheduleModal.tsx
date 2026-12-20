import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Clock, Loader2, User, X, Check } from 'lucide-react';
import { getPublicAvailableSlots } from '../hooks/bookingService';
import type { PublicSlot, PublicStaff } from '../hooks/types';
import type { ClientPortalAppointment } from './clientAreaService';

interface ClientRescheduleModalProps {
  appointment: ClientPortalAppointment | null;
  tenantSlug: string;
  timezone: string;
  horizonDays: number;
  staffList: PublicStaff[];
  submitting: boolean;
  onConfirm: (params: {
    appointmentId: string;
    newStartTime: string;
    newStaffId?: string | null;
    newStaffName?: string | null;
    notes?: string | null;
  }) => Promise<boolean>;
  onClose: () => void;
}

export const ClientRescheduleModal: React.FC<ClientRescheduleModalProps> = ({
  appointment,
  tenantSlug,
  timezone,
  horizonDays,
  staffList,
  submitting,
  onConfirm,
  onClose,
}) => {
  const dateOptions = useMemo(() => {
    const list: Array<{ value: string; label: string; weekday: string }> = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const maxDays = Math.min(Math.max(horizonDays || 14, 7), 30);

    for (let i = 0; i <= maxDays; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const value = `${y}-${m}-${day}`;
      const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
      list.push({
        value,
        label: i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : `${day}/${m}`,
        weekday,
      });
    }
    return list;
  }, [horizonDays]);

  const [selectedDate, setSelectedDate] = useState<string>(dateOptions[0]?.value || '');
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<PublicSlot | null>(null);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!appointment) return;
    setSelectedStaffId(appointment.staff_id || staffList[0]?.id || '');
    setNotes(appointment.notes || '');
    setSelectedSlot(null);
    if (dateOptions[0]?.value) {
      setSelectedDate(dateOptions[0].value);
    }
  }, [appointment, staffList, dateOptions]);

  useEffect(() => {
    if (!appointment || !selectedDate || !tenantSlug) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSelectedSlot(null);

    const serviceIds =
      appointment.service_ids && appointment.service_ids.length > 0
        ? appointment.service_ids
        : [];

    getPublicAvailableSlots(
      tenantSlug,
      selectedStaffId || null,
      serviceIds,
      selectedDate,
    )
      .then((res) => {
        if (!cancelled) {
          setSlots(res.slots || []);
        }
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });

    return () => {
      cancelled = true;
    };
  }, [appointment, selectedDate, selectedStaffId, tenantSlug]);

  if (!appointment || typeof document === 'undefined') return null;

  const formatSlotTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: timezone || 'America/Sao_Paulo',
    });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlot || submitting) return;
    const chosenStaff = staffList.find((s) => s.id === selectedSlot.staff_id);
    const ok = await onConfirm({
      appointmentId: appointment.id,
      newStartTime: selectedSlot.start_time,
      newStaffId: selectedSlot.staff_id,
      newStaffName: chosenStaff?.name || appointment.staff_name,
      notes: notes.trim() || null,
    });
    if (ok) onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Reagendar horário"
    >
      <div className="fixed inset-0 -z-10" onClick={onClose} aria-hidden="true" />
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-neutral-950 border-t sm:border border-neutral-800 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        <div className="p-5 border-b border-neutral-800 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Calendar size={17} className="text-amber-400" />
              <span>Reagendar Atendimento</span>
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">{appointment.service_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar reagendamento"
            className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-neutral-900 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* Profissional */}
          {staffList.length > 0 && (
            <fieldset className="space-y-1.5 border-0 p-0 m-0">
              <legend className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
                Profissional
              </legend>
              <div className="flex flex-wrap gap-2">
                {staffList.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStaffId(st.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      selectedStaffId === st.id
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                        : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white'
                    }`}
                  >
                    <User size={13} />
                    <span>{st.name}</span>
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          {/* Datas */}
          <fieldset className="space-y-1.5 border-0 p-0 m-0">
            <legend className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
              Nova Data
            </legend>
            <div className="flex gap-2 overflow-x-auto pb-1.5 [color-scheme:dark]">
              {dateOptions.map((d) => (
                <button
                  key={d.value}
                  type="button"
                  onClick={() => setSelectedDate(d.value)}
                  className={`px-3 py-2 rounded-xl border text-center shrink-0 transition-colors cursor-pointer ${
                    selectedDate === d.value
                      ? 'bg-amber-500 text-neutral-950 border-amber-400 font-extrabold'
                      : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white font-semibold'
                  }`}
                >
                  <span className="block text-[11px] uppercase">{d.weekday}</span>
                  <span className="block text-xs">{d.label}</span>
                </button>
              ))}
            </div>
          </fieldset>

          {/* Horários */}
          <fieldset className="space-y-1.5 border-0 p-0 m-0">
            <legend className="block text-xs font-bold uppercase tracking-wider text-neutral-400 mb-1.5">
              Horários Disponíveis
            </legend>
            {loadingSlots ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-neutral-400">
                <Loader2 size={16} className="animate-spin text-amber-400" />
                <span>Consultando horários livres...</span>
              </div>
            ) : slots.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-neutral-800 text-xs text-neutral-400">
                Sem horários livres nesta data. Tente outro dia ou barbeiro.
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1 [color-scheme:dark]">
                {slots.map((slot) => {
                  const isSelected = selectedSlot?.start_time === slot.start_time;
                  return (
                    <button
                      key={`${slot.staff_id}-${slot.start_time}`}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`py-2 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer tabular-nums ${
                        isSelected
                          ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-200 hover:border-amber-500/50'
                      }`}
                    >
                      <Clock size={12} />
                      <span>{formatSlotTime(slot.start_time)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </fieldset>

          {/* Observações */}
          <div className="space-y-1.5">
            <label
              htmlFor="reschedule-notes"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-400"
            >
              Observações para este horário
            </label>
            <textarea
              id="reschedule-notes"
              rows={2}
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferências de corte ou observações..."
              className="w-full rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 px-3 py-2 text-xs text-white placeholder:text-neutral-500 outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={!selectedSlot || submitting}
            className="w-full py-3.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Confirmando alteração...</span>
              </>
            ) : (
              <>
                <Check size={16} />
                <span>Confirmar Novo Horário</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>,
    document.body,
  );
};
