import React, { useMemo } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  SCHEDULE_BLOCK_CATEGORY_LIST,
  blockAppliesToDatePure,
  calculateDailyTeamCoverage,
  getCategoryMeta,
} from '../../domain/scheduleBlock/categories';
import { toDateKey, type ScheduleBlock } from '../../services/scheduleBlocksApi';

export interface TimelineStaffMember {
  id: string;
  name: string;
  role?: string;
}

interface TeamCoverageTimelineProps {
  monthDate: Date;
  onChangeMonth: (next: Date) => void;
  staffList: TimelineStaffMember[];
  blocks: ScheduleBlock[];
  canManage: boolean;
  canRequestOwn: boolean;
  ownStaffId: string | null;
  onSelectBlock: (block: ScheduleBlock) => void;
  onCreateOnCell: (staffId: string | null, dateKey: string) => void;
}

export const TeamCoverageTimeline: React.FC<TeamCoverageTimelineProps> = ({
  monthDate,
  onChangeMonth,
  staffList,
  blocks,
  canManage,
  canRequestOwn,
  ownStaffId,
  onSelectBlock,
  onCreateOnCell,
}) => {
  const year = monthDate.getFullYear();
  const month = monthDate.getMonth();
  const todayKey = toDateKey(new Date());

  const daysInMonth = useMemo(() => {
    const total = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: total }, (_, idx) => {
      const date = new Date(year, month, idx + 1, 12, 0, 0);
      return {
        dateKey: toDateKey(date),
        dayNum: idx + 1,
        weekdayShort: date.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''),
        isWeekend: date.getDay() === 0 || date.getDay() === 6,
      };
    });
  }, [year, month]);

  const monthLabel = monthDate.toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  });

  const handlePrevMonth = () => onChangeMonth(new Date(year, month - 1, 1, 12, 0, 0));
  const handleNextMonth = () => onChangeMonth(new Date(year, month + 1, 1, 12, 0, 0));

  const coverages = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateDailyTeamCoverage>>();
    for (const day of daysInMonth) {
      map.set(
        day.dateKey,
        calculateDailyTeamCoverage({
          dateKey: day.dateKey,
          staffList,
          blocks,
        }),
      );
    }
    return map;
  }, [daysInMonth, staffList, blocks]);

  return (
    <div className="bg-white dark:bg-surface-dark rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm overflow-hidden">
      {/* Toolbar da Timeline */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-border-dark">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Mês anterior"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-sm font-black uppercase tracking-wide text-slate-900 dark:text-white min-w-[160px] text-center">
            {monthLabel}
          </span>
          <button
            type="button"
            onClick={handleNextMonth}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-600 dark:text-slate-300 cursor-pointer"
            title="Próximo mês"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            onClick={() => onChangeMonth(new Date())}
            className="ml-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer"
          >
            Hoje
          </button>
        </div>

        {/* Legenda */}
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          {SCHEDULE_BLOCK_CATEGORY_LIST.map((cat) => (
            <span
              key={cat.id}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.03] text-slate-600 dark:text-slate-300 font-semibold"
            >
              <span className={`size-2 rounded-full ${cat.dotClass}`} />
              {cat.shortLabel}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-dashed border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300 font-semibold">
            Pendente
          </span>
        </div>
      </div>

      {/* Grade horizontal */}
      <div className="overflow-x-auto custom-scrollbar">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 dark:bg-[#141414] border-b border-slate-200 dark:border-border-dark">
              <th className="sticky left-0 z-20 min-w-[170px] bg-slate-50 dark:bg-[#141414] text-left px-3 py-2.5 font-black uppercase tracking-wider text-[10px] text-slate-500 border-r border-slate-200 dark:border-border-dark">
                Equipe / Unidade
              </th>
              {daysInMonth.map((day) => {
                const isToday = day.dateKey === todayKey;
                const cov = coverages.get(day.dateKey);
                return (
                  <th
                    key={day.dateKey}
                    className={`min-w-[42px] px-1 py-2 text-center border-r border-slate-200/70 dark:border-border-dark/60 ${
                      isToday
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : cov?.isShopClosed
                          ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                          : day.isWeekend
                            ? 'bg-slate-100/70 dark:bg-white/[0.02] text-slate-500'
                            : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-[9px] font-bold uppercase opacity-75">{day.weekdayShort}</div>
                    <div className="text-xs font-black tabular-nums">{day.dayNum}</div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {/* Linha da Unidade (Fechamentos Gerais / Feriados) */}
            <tr className="border-b border-slate-200 dark:border-border-dark bg-slate-50/50 dark:bg-white/[0.015]">
              <td className="sticky left-0 z-10 bg-slate-50 dark:bg-[#161616] px-3 py-2.5 font-bold text-slate-800 dark:text-slate-100 border-r border-slate-200 dark:border-border-dark">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate">Unidade (Todos)</span>
                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-300">
                    Loja
                  </span>
                </div>
              </td>
              {daysInMonth.map((day) => {
                const globalBlocks = blocks.filter(
                  (b) =>
                    !b.professional_id &&
                    blockAppliesToDatePure(b, day.dateKey, { includePending: true }),
                );
                const firstBlock = globalBlocks[0];
                const meta = firstBlock ? getCategoryMeta(firstBlock) : null;

                return (
                  <td
                    key={day.dateKey}
                    onClick={() => {
                      if (firstBlock) {
                        onSelectBlock(firstBlock);
                      } else if (canManage) {
                        onCreateOnCell(null, day.dateKey);
                      }
                    }}
                    title={
                      firstBlock
                        ? `${meta?.label}: ${firstBlock.reason}`
                        : canManage
                          ? `Clique para fechar a unidade em ${day.dayNum}/${month + 1}`
                          : undefined
                    }
                    className={`p-1 text-center border-r border-slate-200/70 dark:border-border-dark/60 transition-colors ${
                      firstBlock || canManage ? 'cursor-pointer hover:bg-amber-500/10' : ''
                    }`}
                  >
                    {firstBlock && meta ? (
                      <div
                        className={`h-7 rounded-md border flex items-center justify-center px-1 text-[9px] font-black uppercase truncate ${meta.chipClass}`}
                      >
                        {firstBlock.block_type === 'full_day' ? meta.shortLabel.slice(0, 3) : 'PAR'}
                      </div>
                    ) : (
                      <div className="h-7 rounded-md" />
                    )}
                  </td>
                );
              })}
            </tr>

            {/* Linhas dos Profissionais */}
            {staffList.map((staff) => {
              const canEditRow = canManage || (canRequestOwn && ownStaffId === staff.id);
              return (
                <tr
                  key={staff.id}
                  className="border-b border-slate-200/70 dark:border-border-dark/60 hover:bg-slate-50/70 dark:hover:bg-white/[0.02]"
                >
                  <td className="sticky left-0 z-10 bg-white dark:bg-surface-dark px-3 py-2.5 font-semibold text-slate-800 dark:text-slate-100 border-r border-slate-200 dark:border-border-dark">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="size-6 rounded-full bg-primary/15 text-amber-800 dark:text-primary font-black text-[10px] flex items-center justify-center shrink-0">
                        {staff.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className="truncate">{staff.name}</span>
                    </div>
                  </td>

                  {daysInMonth.map((day) => {
                    const cov = coverages.get(day.dateKey);
                    const staffDayBlocks = blocks.filter(
                      (b) =>
                        b.professional_id === staff.id &&
                        blockAppliesToDatePure(b, day.dateKey, { includePending: true }),
                    );
                    const firstBlock = staffDayBlocks[0];
                    const meta = firstBlock ? getCategoryMeta(firstBlock) : null;
                    const isPending = firstBlock?.approval_status === 'pending';

                    return (
                      <td
                        key={day.dateKey}
                        onClick={() => {
                          if (firstBlock) {
                            onSelectBlock(firstBlock);
                          } else if (canEditRow) {
                            onCreateOnCell(staff.id, day.dateKey);
                          }
                        }}
                        title={
                          firstBlock
                            ? `${meta?.label}${isPending ? ' (Pendente)' : ''}: ${firstBlock.reason}`
                            : cov?.isShopClosed
                              ? 'Unidade fechada neste dia'
                              : canEditRow
                                ? `Clique para registrar folga de ${staff.name} em ${day.dayNum}/${month + 1}`
                                : undefined
                        }
                        className={`p-1 text-center border-r border-slate-200/70 dark:border-border-dark/60 transition-colors ${
                          cov?.isShopClosed ? 'bg-rose-500/5' : ''
                        } ${firstBlock || canEditRow ? 'cursor-pointer hover:bg-amber-500/10' : ''}`}
                      >
                        {firstBlock && meta ? (
                          <div
                            className={`h-7 rounded-md border flex items-center justify-center text-[9px] font-black uppercase ${
                              isPending
                                ? 'border-dashed border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                : meta.chipClass
                            }`}
                          >
                            {isPending
                              ? 'SOL'
                              : firstBlock.block_type === 'full_day'
                                ? meta.shortLabel.slice(0, 3)
                                : 'HOR'}
                          </div>
                        ) : cov?.isShopClosed ? (
                          <div className="h-7 rounded-md bg-rose-500/10 border border-rose-500/20" />
                        ) : (
                          <div className="h-7 rounded-md" />
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}

            {/* Rodapé de Cobertura Diária */}
            <tr className="bg-slate-50 dark:bg-[#141414]">
              <td className="sticky left-0 z-10 bg-slate-50 dark:bg-[#141414] px-3 py-2 font-black uppercase tracking-wider text-[10px] text-slate-500 border-r border-slate-200 dark:border-border-dark">
                Barbeiros Disponíveis
              </td>
              {daysInMonth.map((day) => {
                const cov = coverages.get(day.dateKey);
                if (!cov) return <td key={day.dateKey} />;
                return (
                  <td
                    key={day.dateKey}
                    className={`px-1 py-2 text-center border-r border-slate-200/70 dark:border-border-dark/60 font-mono text-[10px] font-bold ${
                      cov.isShopClosed
                        ? 'text-rose-500'
                        : cov.lowCoverageWarning
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                    title={
                      cov.isShopClosed
                        ? 'Barbearia fechada'
                        : cov.lowCoverageWarning
                          ? `Atenção: apenas ${cov.availableStaffCount} de ${cov.totalStaff} disponíveis`
                          : `${cov.availableStaffCount} de ${cov.totalStaff} disponíveis`
                    }
                  >
                    <div className="inline-flex items-center justify-center gap-0.5">
                      {cov.lowCoverageWarning && <AlertTriangle size={10} />}
                      <span>{cov.isShopClosed ? '0' : cov.availableStaffCount}</span>
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
