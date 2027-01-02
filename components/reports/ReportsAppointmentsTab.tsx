import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { AppointmentReportRow } from '../../src/modules/reports/reportsDataService';

const fmtDateTime = (d?: string | null) =>
  d
    ? new Date(d).toLocaleString('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-';

const fmtHourKey = (d?: string | null) => {
  if (!d) return null;
  const parsed = new Date(d);
  if (Number.isNaN(parsed.getTime())) return null;
  const hourStr = parsed.toLocaleTimeString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    hour12: false,
  });
  return `${hourStr}h`;
};

export type AppointmentStatusFilter = 'all' | 'completed' | 'scheduled' | 'cancelled' | 'no_show';

interface ReportsAppointmentsTabProps {
  appointments: AppointmentReportRow[];
  loading: boolean;
  selectedStaff: string;
  onSelectStaff: (staff: string) => void;
  selectedStatus: AppointmentStatusFilter;
  onSelectStatus: (status: AppointmentStatusFilter) => void;
  availableStaff: string[];
}

export const ReportsAppointmentsTab: React.FC<ReportsAppointmentsTabProps> = ({
  appointments,
  loading,
  selectedStaff,
  onSelectStaff,
  selectedStatus,
  onSelectStatus,
  availableStaff,
}) => {
  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (selectedStaff !== 'all' && a.staffName !== selectedStaff) return false;
      if (selectedStatus !== 'all' && a.statusCategory !== selectedStatus) return false;
      return true;
    });
  }, [appointments, selectedStaff, selectedStatus]);

  const metrics = useMemo(() => {
    const total = filteredAppointments.length;
    const completed = filteredAppointments.filter((a) => a.statusCategory === 'completed');
    const cancelledAndNoShow = filteredAppointments.filter(
      (a) => a.statusCategory === 'cancelled' || a.statusCategory === 'no_show'
    );

    const completionRate = total > 0 ? Math.round((completed.length / total) * 1000) / 10 : 0;
    const gapRate = total > 0 ? Math.round((cancelledAndNoShow.length / total) * 1000) / 10 : 0;

    const totalMinutesCompleted = completed.reduce((acc, a) => acc + a.durationMinutes, 0);
    const hours = Math.floor(totalMinutesCompleted / 60);
    const mins = totalMinutesCompleted % 60;
    const hoursFormatted = `${hours}h ${String(mins).padStart(2, '0')}m`;

    return {
      total,
      completedCount: completed.length,
      completionRate,
      gapsCount: cancelledAndNoShow.length,
      gapRate,
      hoursFormatted,
    };
  }, [filteredAppointments]);

  const staffSummary = useMemo(() => {
    const map = new Map<
      string,
      { staffName: string; total: number; completed: number; gaps: number; minutes: number }
    >();

    for (const a of filteredAppointments) {
      const existing = map.get(a.staffName) || {
        staffName: a.staffName,
        total: 0,
        completed: 0,
        gaps: 0,
        minutes: 0,
      };
      existing.total += 1;
      if (a.statusCategory === 'completed') {
        existing.completed += 1;
        existing.minutes += a.durationMinutes;
      }
      if (a.statusCategory === 'cancelled' || a.statusCategory === 'no_show') {
        existing.gaps += 1;
      }
      map.set(a.staffName, existing);
    }

    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredAppointments]);

  const hourSummary = useMemo(() => {
    const map = new Map<string, { label: string; total: number }>();
    for (const a of filteredAppointments) {
      const hour = fmtHourKey(a.startTime);
      if (!hour) continue;
      const curr = map.get(hour) || { label: hour, total: 0 };
      curr.total += 1;
      map.set(hour, curr);
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [filteredAppointments]);

  const renderStatusBadge = (cat: AppointmentReportRow['statusCategory']) => {
    switch (cat) {
      case 'completed':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-success/15 text-success border border-success/30">
            Concluído
          </span>
        );
      case 'scheduled':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-primary/15 text-primary-dark dark:text-primary border border-primary/30">
            Agendado
          </span>
        );
      case 'cancelled':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-cream dark:bg-surface-dark text-ink-soft border border-line dark:border-border-dark">
            Cancelado
          </span>
        );
      case 'no_show':
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-danger/15 text-danger border border-danger/30">
            Falta
          </span>
        );
    }
  };

  const hasData = filteredAppointments.length > 0;

  return (
    <div className="space-y-6">
      {/* Bloco Dominante: Total de Atendimentos + Subordinados + Filtros Inline */}
      <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <span className="text-xs font-semibold text-ink-soft block">
              Total de Agendamentos
            </span>
            <div className="mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none text-ink dark:text-white">
              {metrics.total}
            </div>
            <p className="mt-2 text-xs text-ink-soft">
              Ocupação operacional da cadeira no período (independente do caixa).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar atendimentos por profissional"
              value={selectedStaff}
              onChange={(e) => onSelectStaff(e.target.value)}
              className="bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none"
            >
              <option value="all">Todos os profissionais</option>
              {availableStaff.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar atendimentos por status"
              value={selectedStatus}
              onChange={(e) => onSelectStatus(e.target.value as AppointmentStatusFilter)}
              className="bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl px-3 py-2 text-xs font-semibold text-ink dark:text-white focus:border-primary focus:outline-none"
            >
              <option value="all">Todos os status</option>
              <option value="completed">Concluídos</option>
              <option value="scheduled">Agendados / Confirmados</option>
              <option value="cancelled">Cancelados</option>
              <option value="no_show">No-Show / Falta</option>
            </select>
          </div>
        </div>

        <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
          <div>
            <span className="text-xs text-ink-soft block">Taxa de conclusão</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
              {metrics.completionRate}%
            </span>
            <span className="text-xs text-ink-soft">{metrics.completedCount} concluído(s)</span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Furos de agenda</span>
            <span
              className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                metrics.gapsCount > 0 ? 'text-danger' : 'text-ink dark:text-white'
              }`}
            >
              {metrics.gapsCount} <span className="text-xs font-medium text-ink-soft">({metrics.gapRate}%)</span>
            </span>
            <span className="text-xs text-ink-soft">Cancelamentos + faltas</span>
          </div>

          <div>
            <span className="text-xs text-ink-soft block">Horas em cadeira</span>
            <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
              {metrics.hoursFormatted}
            </span>
            <span className="text-xs text-ink-soft">Em serviços concluídos</span>
          </div>
        </div>
      </section>

      {/* Estado vazio em UMA linha */}
      {loading ? (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft">
          Carregando agendamentos do período...
        </div>
      ) : !hasData ? (
        <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-4 py-3 text-sm text-ink-soft flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>Nenhum agendamento encontrado para o período e filtros selecionados.</span>
          {(selectedStaff !== 'all' || selectedStatus !== 'all') && (
            <button
              type="button"
              onClick={() => {
                onSelectStaff('all');
                onSelectStatus('all');
              }}
              className="text-xs font-semibold text-primary-dark dark:text-primary hover:underline self-start sm:self-auto"
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Gráficos de Barra: Por Profissional e Por Horário */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {staffSummary.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Atendimentos por profissional
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={staffSummary.slice(0, 8)} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis type="category" dataKey="staffName" width={104} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="completed" name="Concluídos" fill="#178A50" radius={[0, 6, 6, 0]} />
                      <Bar dataKey="gaps" name="Furos" fill="#C92A2A" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {hourSummary.length > 0 && (
              <div className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 space-y-3">
                <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                  Atendimentos por horário
                </h3>
                <div className="h-52 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={hourSummary} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--color-ink-soft)' }} width={40} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--color-card)',
                          borderColor: 'var(--color-line)',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="total" name="Agendamentos" fill="#D99A2B" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>

          {/* Tabela Analítica */}
          <div className="bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-line dark:border-border-dark flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-ink dark:text-white">
                Detalhamento de Atendimentos
              </h3>
              <span className="text-xs text-ink-soft">{filteredAppointments.length} registro(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-line dark:border-border-dark bg-cream dark:bg-surface-dark text-xs text-ink-soft">
                    <th className="py-3 px-4 font-semibold">Data / Hora</th>
                    <th className="py-3 px-4 font-semibold">Cliente</th>
                    <th className="py-3 px-4 font-semibold">Telefone</th>
                    <th className="py-3 px-4 font-semibold">Profissional</th>
                    <th className="py-3 px-4 font-semibold">Serviço(s)</th>
                    <th className="py-3 px-4 font-semibold text-right">Duração</th>
                    <th className="py-3 px-4 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60 dark:divide-border-dark text-xs text-ink dark:text-white">
                  {filteredAppointments.map((a) => (
                    <tr key={a.id} className="hover:bg-cream/60 dark:hover:bg-white/5 transition-colors">
                      <td className="py-3 px-4 tabular-nums whitespace-nowrap">{fmtDateTime(a.startTime)}</td>
                      <td className="py-3 px-4 font-medium">{a.clientName}</td>
                      <td className="py-3 px-4 text-ink-soft font-mono text-[11px]">{a.clientPhone || '-'}</td>
                      <td className="py-3 px-4">{a.staffName}</td>
                      <td className="py-3 px-4 text-ink-soft">{a.serviceNames}</td>
                      <td className="py-3 px-4 text-right tabular-nums text-ink-soft">{a.durationMinutes} min</td>
                      <td className="py-3 px-4 text-center">{renderStatusBadge(a.statusCategory)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
