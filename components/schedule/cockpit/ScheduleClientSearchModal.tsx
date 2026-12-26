import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  Phone,
  Search,
  User,
  X,
} from 'lucide-react';
import Modal from '../../ui/Modal';
import type { Client } from '../../../domain/client/types';
import {
  fetchBatchClientAppointments,
  getCockpitClientsForTenant,
} from '../../../src/services/scheduleCockpitService';
import {
  filterClientsForCockpit,
  getCockpitAppointmentStatusBadge,
  type CockpitAppointmentSummary,
  type CockpitClientAppointmentMatch,
} from '../../../src/utils/scheduleCockpitSearch';
import { formatWhatsAppPhone } from '../../../services/whatsappInboxService';

export interface ScheduleClientSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string | null;
  clientsHint?: readonly Client[];
  onOpenClientProfile: (client: Client) => void;
  onOpenAppointment: (appointment: CockpitAppointmentSummary) => void;
  onNavigateFullClient: (client: Client) => void;
}

function formatDateTimePtBr(iso: string): { dayLabel: string; timeLabel: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { dayLabel: '', timeLabel: '' };
  }
  const dayLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
  const timeLabel = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return { dayLabel, timeLabel };
}

function formatVisitDate(raw: string): string {
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return raw;
  }
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export const ScheduleClientSearchModal: React.FC<ScheduleClientSearchModalProps> = ({
  isOpen,
  onClose,
  tenantId,
  clientsHint,
  onOpenClientProfile,
  onOpenAppointment,
  onNavigateFullClient,
}) => {
  const [query, setQuery] = useState('');
  const [clients, setClients] = useState<Client[]>([]);
  const [exceedsSafetyCeiling, setExceedsSafetyCeiling] = useState(false);
  const [loadingClients, setLoadingClients] = useState(false);
  const [appointmentsByClientId, setAppointmentsByClientId] = useState<
    Record<string, CockpitClientAppointmentMatch>
  >({});
  const [loadingAppointments, setLoadingAppointments] = useState(false);
  const [selectedResultClient, setSelectedResultClient] = useState<Client | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const clientsHintRef = useRef(clientsHint);
  clientsHintRef.current = clientsHint;

  useEffect(() => {
    if (!isOpen) {
      setSelectedResultClient(null);
      return;
    }

    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 60);

    const cleanTenantId = tenantId?.trim();
    if (!cleanTenantId) return () => window.clearTimeout(focusTimer);

    const hint = clientsHintRef.current;
    if (hint && hint.length > 0) {
      setClients([...hint]);
    }

    let cancelled = false;
    setLoadingClients(true);
    void getCockpitClientsForTenant(cleanTenantId)
      .then((res) => {
        if (!cancelled) {
          setClients(res.clients);
          setExceedsSafetyCeiling(res.exceedsSafetyCeiling);
        }
      })
      .catch(() => {
        // Fallback para clientsHint se houver
      })
      .finally(() => {
        if (!cancelled) setLoadingClients(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, tenantId]);

  const matchedClients = useMemo(
    () => filterClientsForCockpit(clients, query, 10),
    [clients, query],
  );

  const matchedIdsKey = useMemo(
    () => matchedClients.map((c) => c.id).join(','),
    [matchedClients],
  );

  useEffect(() => {
    const cleanTenantId = tenantId?.trim();
    if (!isOpen || !cleanTenantId || matchedClients.length === 0) {
      setAppointmentsByClientId({});
      return;
    }

    let cancelled = false;
    setLoadingAppointments(true);
    void fetchBatchClientAppointments(
      cleanTenantId,
      matchedClients.map((c) => c.id),
    )
      .then((map) => {
        if (!cancelled) setAppointmentsByClientId(map);
      })
      .catch(() => {
        if (!cancelled) setAppointmentsByClientId({});
      })
      .finally(() => {
        if (!cancelled) setLoadingAppointments(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, tenantId, matchedIdsKey]);

  const selectedMatch = selectedResultClient
    ? appointmentsByClientId[selectedResultClient.id]
    : undefined;
  const targetAppointment =
    selectedMatch?.nextAppointment ?? selectedMatch?.lastAppointment ?? null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Busca rápida de cliente"
      maxWidth="lg"
    >
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedResultClient(null);
            }}
            placeholder="Digite nome (sem acento) ou telefone..."
            aria-label="Buscar cliente por nome ou telefone"
            className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2.5 pl-10 pr-9 text-sm text-zinc-900 dark:text-stone-100 placeholder:text-stone-400 focus:border-[#B88A44] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setSelectedResultClient(null);
                inputRef.current?.focus();
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-stone-400 hover:text-stone-200"
              aria-label="Limpar busca"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {exceedsSafetyCeiling && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            Base extensa detectada. Considere solicitar ao PO a ativação de índice server-side.
          </p>
        )}

        {/* Drawer interno de ação rápida ao tocar em um resultado */}
        {selectedResultClient ? (
          <div className="rounded-xl border border-[#B88A44]/40 bg-zinc-50 dark:bg-zinc-900/80 p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-zinc-900 dark:text-stone-100">
                  {selectedResultClient.name}
                </h4>
                <p className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5 mt-0.5">
                  <Phone className="h-3.5 w-3.5" />
                  {selectedResultClient.phone
                    ? formatWhatsAppPhone(selectedResultClient.phone)
                    : 'Sem telefone cadastrado'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedResultClient(null)}
                className="text-xs font-semibold text-stone-400 hover:text-stone-200"
              >
                Voltar aos resultados
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const client = selectedResultClient;
                  onClose();
                  onOpenClientProfile(client);
                }}
                className="flex items-center justify-center gap-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2.5 text-sm font-semibold text-zinc-900 dark:text-stone-100 hover:border-[#B88A44]"
              >
                <User className="h-4 w-4 text-[#B88A44]" />
                Ver cadastro
              </button>

              {targetAppointment ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAppointment(targetAppointment);
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#B88A44] px-3 py-2.5 text-sm font-bold text-zinc-950 hover:bg-[#c99a53]"
                >
                  <CalendarClock className="h-4 w-4" />
                  Ver agendamento
                </button>
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 px-3 py-2.5 text-xs text-stone-400">
                  Sem agendamento para abrir
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-zinc-200 dark:border-zinc-800 pt-2.5">
              <button
                type="button"
                onClick={() => {
                  const client = selectedResultClient;
                  onClose();
                  onNavigateFullClient(client);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-400 hover:text-[#B88A44]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Abrir cadastro completo
              </button>
            </div>
          </div>
        ) : !query.trim() ? (
          <div className="py-8 text-center text-xs text-stone-400">
            {loadingClients
              ? 'Carregando base de clientes...'
              : 'Digite o nome (parcial ou sem acento) ou telefone para conferir o agendamento em segundos.'}
          </div>
        ) : matchedClients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 py-8 text-center">
            <p className="text-sm font-semibold text-zinc-700 dark:text-stone-300">
              Nenhum cliente encontrado
            </p>
            <p className="mt-1 text-xs text-stone-400">
              Tente outro nome parcial ou os últimos dígitos do telefone.
            </p>
          </div>
        ) : (
          <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
            {matchedClients.map((client) => {
              const match = appointmentsByClientId[client.id];
              const nextApt = match?.nextAppointment ?? null;
              const lastApt = match?.lastAppointment ?? null;
              const badge = nextApt
                ? getCockpitAppointmentStatusBadge(nextApt.status)
                : null;
              const nextFormatted = nextApt
                ? formatDateTimePtBr(nextApt.start_time)
                : null;
              const lastFormatted = lastApt
                ? formatDateTimePtBr(lastApt.start_time)
                : null;

              return (
                <button
                  key={client.id}
                  type="button"
                  onClick={() => setSelectedResultClient(client)}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 text-left transition hover:border-[#B88A44] focus:outline-none"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-900 dark:text-stone-100">
                        {client.name}
                      </p>
                      <p className="text-xs text-stone-400">
                        {client.phone ? formatWhatsAppPhone(client.phone) : 'Sem telefone'}
                      </p>
                    </div>

                    {loadingAppointments && !match ? (
                      <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] text-stone-400">
                        Verificando...
                      </span>
                    ) : badge ? (
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          badge.tone === 'confirmed'
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {badge.tone === 'confirmed' ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        {badge.label}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center rounded-full border border-zinc-700 bg-zinc-800/80 px-2.5 py-0.5 text-[11px] font-semibold text-stone-300">
                        Sem agendamento futuro
                      </span>
                    )}
                  </div>

                  {nextApt && nextFormatted ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-300">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#B88A44]">
                        <Calendar className="h-3.5 w-3.5" />
                        {nextFormatted.dayLabel} às {nextFormatted.timeLabel}
                      </span>
                      {nextApt.service_name && (
                        <span className="truncate text-stone-300">• {nextApt.service_name}</span>
                      )}
                      {nextApt.staff_name && (
                        <span className="truncate text-stone-400">• {nextApt.staff_name}</span>
                      )}
                    </div>
                  ) : lastApt && lastFormatted ? (
                    <p className="mt-2 text-xs text-stone-400">
                      Último atendimento: {lastFormatted.dayLabel}
                      {lastApt.service_name ? ` — ${lastApt.service_name}` : ''}
                    </p>
                  ) : client.last_visit ? (
                    <p className="mt-2 text-xs text-stone-400">
                      Último atendimento: {formatVisitDate(client.last_visit)}
                      {client.last_service && client.last_service !== '-' ? ` — ${client.last_service}` : ''}
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
