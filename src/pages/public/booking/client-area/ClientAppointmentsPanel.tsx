import React, { useState } from 'react';
import { Calendar, Clock, Star, XCircle, CalendarClock, User, MessageSquare } from 'lucide-react';
import type { ClientPortalAppointment } from './clientAreaService';

interface ClientAppointmentsPanelProps {
  upcomingAppointments: ClientPortalAppointment[];
  pastAppointments: ClientPortalAppointment[];
  timezone: string;
  actionLoading: boolean;
  whatsappUrl: string | null;
  formatPriceBRL: (price: number) => string;
  onRescheduleClick: (appointment: ClientPortalAppointment) => void;
  onCancelClick: (appointmentId: string) => Promise<boolean>;
  onReviewClick: (appointment: ClientPortalAppointment) => void;
  onNewBooking: () => void;
}

const STATUS_BADGES: Record<string, { label: string; className: string }> = {
  confirmed: {
    label: 'Confirmado',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  pending: {
    label: 'Pendente',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  completed: {
    label: 'Concluído',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  cancelled: {
    label: 'Cancelado',
    className: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
  no_show: {
    label: 'Não compareceu',
    className: 'bg-neutral-800 text-neutral-300 border-neutral-700',
  },
};

export const ClientAppointmentsPanel: React.FC<ClientAppointmentsPanelProps> = ({
  upcomingAppointments,
  pastAppointments,
  timezone,
  actionLoading,
  whatsappUrl,
  formatPriceBRL,
  onRescheduleClick,
  onCancelClick,
  onReviewClick,
  onNewBooking,
}) => {
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const formatDateTime = (iso: string) => {
    const d = new Date(iso);
    const tz = timezone || 'America/Sao_Paulo';
    const dateLabel = d.toLocaleDateString('pt-BR', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      timeZone: tz,
    });
    const timeLabel = d.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: tz,
    });
    return `${dateLabel} às ${timeLabel}`;
  };

  return (
    <div className="space-y-6">
      {/* Próximos Agendamentos */}
      <section className="space-y-3" aria-label="Próximos agendamentos">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
            <Calendar size={15} className="text-amber-400" />
            <span>Próximos Horários</span>
          </h3>
          <button
            type="button"
            onClick={onNewBooking}
            className="text-xs font-bold text-amber-400 hover:text-amber-300 cursor-pointer"
          >
            + Novo Agendamento
          </button>
        </div>

        {upcomingAppointments.length === 0 ? (
          <div className="rounded-2xl border border-neutral-800 bg-neutral-950/70 p-6 text-center space-y-3">
            <p className="text-xs text-neutral-400">Você não possui horários futuros agendados.</p>
            <button
              type="button"
              onClick={onNewBooking}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-extrabold cursor-pointer transition-colors"
            >
              Agendar Horário
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {upcomingAppointments.map((apt) => {
              const badge = STATUS_BADGES[apt.status?.toLowerCase()] || STATUS_BADGES.pending;
              const isConfirmingCancel = confirmCancelId === apt.id;

              return (
                <article
                  key={apt.id}
                  className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 space-y-3.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-extrabold text-white truncate">
                          {apt.service_name}
                        </h4>
                        <p className="text-xs text-neutral-400 flex items-center gap-1.5 mt-0.5">
                          <User size={12} className="text-amber-400" />
                          <span>{apt.staff_name}</span>
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="rounded-xl bg-neutral-900 border border-neutral-800 px-3 py-2 flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-semibold text-neutral-200">
                        <Clock size={13} className="text-amber-400" />
                        {formatDateTime(apt.start_time)}
                      </span>
                      <span className="font-extrabold text-amber-400 tabular-nums">
                        {formatPriceBRL(apt.price)}
                      </span>
                    </div>

                    {apt.notes && (
                      <p className="text-[11px] text-neutral-300 bg-neutral-900/60 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                        <MessageSquare size={12} className="text-amber-400 shrink-0 mt-0.5" />
                        <span>{apt.notes}</span>
                      </p>
                    )}
                  </div>

                  {isConfirmingCancel ? (
                    <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 space-y-2">
                      <p className="text-xs text-red-200 font-semibold">
                        Confirmar cancelamento deste horário?
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelId(null)}
                          className="flex-1 py-2 rounded-lg bg-neutral-900 text-xs font-bold text-neutral-300 cursor-pointer"
                        >
                          Voltar
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={async () => {
                            const ok = await onCancelClick(apt.id);
                            if (ok) setConfirmCancelId(null);
                          }}
                          className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                        >
                          {actionLoading ? 'Cancelando...' : 'Sim, Cancelar'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!apt.can_reschedule || actionLoading}
                          onClick={() => onRescheduleClick(apt)}
                          className="flex-1 py-2 px-3 rounded-xl bg-neutral-900 border border-neutral-700 hover:border-amber-500/60 text-xs font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <CalendarClock size={14} className="text-amber-400" />
                          <span>Reagendar</span>
                        </button>
                        <button
                          type="button"
                          disabled={!apt.can_cancel || actionLoading}
                          onClick={() => setConfirmCancelId(apt.id)}
                          className="flex-1 py-2 px-3 rounded-xl border border-red-500/30 text-red-300 hover:bg-red-500/10 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <XCircle size={14} />
                          <span>Cancelar</span>
                        </button>
                      </div>
                      {(!apt.can_cancel || !apt.can_reschedule) && (
                        <p className="text-[11px] text-neutral-400">
                          Prazo online encerrado.{' '}
                          {whatsappUrl ? (
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-amber-400 underline"
                            >
                              Fale pelo WhatsApp
                            </a>
                          ) : (
                            'Entre em contato com a recepção.'
                          )}
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Histórico de Atendimentos */}
      <section className="space-y-3" aria-label="Histórico de atendimentos">
        <h3 className="text-sm font-extrabold uppercase tracking-wider text-white">
          Histórico de Atendimentos
        </h3>

        {pastAppointments.length === 0 ? (
          <div className="rounded-2xl border border-neutral-800 bg-neutral-950/60 p-6 text-center text-xs text-neutral-400">
            Nenhum atendimento anterior registrado ainda.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pastAppointments.map((apt) => {
              const badge = STATUS_BADGES[apt.status?.toLowerCase()] || STATUS_BADGES.completed;
              return (
                <article
                  key={apt.id}
                  className="rounded-2xl border border-neutral-800 bg-neutral-950/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center flex-wrap gap-2">
                      <h4 className="text-sm font-bold text-white truncate">{apt.service_name}</h4>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-400">
                      {apt.staff_name} · {formatDateTime(apt.start_time)}
                    </p>
                    {apt.has_review && apt.review_rating && (
                      <div className="flex items-center gap-1.5 pt-0.5 text-xs text-amber-300">
                        <span className="inline-flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              size={12}
                              className={
                                (apt.review_rating || 0) >= s
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-neutral-700'
                              }
                            />
                          ))}
                        </span>
                        {apt.review_comment && (
                          <span className="text-[11px] text-neutral-300 truncate max-w-xs">
                            "{apt.review_comment}"
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-sm font-extrabold text-neutral-200 tabular-nums">
                      {formatPriceBRL(apt.price)}
                    </span>
                    {apt.can_review && (
                      <button
                        type="button"
                        onClick={() => onReviewClick(apt)}
                        className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 hover:bg-amber-500/25 text-amber-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <Star size={13} />
                        <span>Avaliar</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
