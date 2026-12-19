import React, { useState } from 'react';
import Modal from '../ui/Modal';
import { CategoryIcon } from './CategoryIcon';
import { getCategoryMeta, WEEKDAY_OPTIONS } from '../../domain/scheduleBlock/categories';
import type { ScheduleBlock } from '../../services/scheduleBlocksApi';

interface ScheduleBlockDetailDrawerProps {
  block: ScheduleBlock | null;
  onClose: () => void;
  staffName: string;
  canManage: boolean;
  onEdit?: (block: ScheduleBlock) => void;
  onDelete?: (block: ScheduleBlock) => void;
  onApprove?: (block: ScheduleBlock) => Promise<void> | void;
  onReject?: (block: ScheduleBlock, reason?: string) => Promise<void> | void;
}

export const ScheduleBlockDetailDrawer: React.FC<ScheduleBlockDetailDrawerProps> = ({
  block,
  onClose,
  staffName,
  canManage,
  onEdit,
  onDelete,
  onApprove,
  onReject,
}) => {
  const [busy, setBusy] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  if (!block) return null;

  const meta = getCategoryMeta(block);
  const approval = block.approval_status || 'approved';
  const formatBrDate = (dateStr: string) =>
    new Date(`${dateStr}T12:00:00`).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

  const recurrenceLabel = (() => {
    if (block.recurrence_type === 'none') return 'Ocorrência única';
    const prefix = block.recurrence_type === 'biweekly' ? 'A cada 2 semanas' : 'Toda semana';
    const days = (block.recurrence_weekdays || [])
      .map((d) => WEEKDAY_OPTIONS.find((w) => w.value === d)?.short)
      .filter(Boolean)
      .join(', ');
    const until = block.recurrence_until ? ` até ${formatBrDate(block.recurrence_until)}` : ' (contínuo)';
    return `${prefix}${days ? ` (${days})` : ''}${until}`;
  })();

  const handleApprove = async () => {
    if (!onApprove) return;
    setBusy(true);
    try {
      await onApprove(block);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!onReject) return;
    setBusy(true);
    try {
      await onReject(block, rejectReason);
      setShowRejectBox(false);
      setRejectReason('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={Boolean(block)} onClose={onClose} title="Detalhes da Folga / Bloqueio" maxWidth="md">
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className={`size-10 rounded-xl border flex items-center justify-center shrink-0 ${meta.badgeClass}`}>
              <CategoryIcon iconName={meta.iconName} size={18} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                  {meta.label}
                </span>
                {approval === 'pending' && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    Aguardando Aprovação
                  </span>
                )}
                {approval === 'rejected' && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-red-500/15 text-red-700 dark:text-red-300 border border-red-500/30">
                    Recusado
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white mt-1 truncate">
                {block.reason}
              </h3>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#161616] p-3.5 space-y-2 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Profissional:</span>
            <span className="font-bold text-slate-900 dark:text-white">{staffName}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Período:</span>
            <span className="font-bold text-slate-900 dark:text-white">
              {block.start_date === block.end_date
                ? formatBrDate(block.start_date)
                : `${formatBrDate(block.start_date)} até ${formatBrDate(block.end_date)}`}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Horário:</span>
            <span className="font-bold text-slate-900 dark:text-white">
              {block.block_type === 'full_day'
                ? 'Dia inteiro'
                : `${(block.start_time || '').slice(0, 5)} às ${(block.end_time || '').slice(0, 5)}`}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Repetição:</span>
            <span className="font-semibold text-slate-700 dark:text-slate-200 text-right">{recurrenceLabel}</span>
          </div>
          {block.notes && (
            <div className="pt-2 border-t border-slate-200 dark:border-white/10">
              <span className="text-slate-500 block mb-0.5">Observações:</span>
              <p className="text-slate-700 dark:text-slate-300">{block.notes}</p>
            </div>
          )}
          {block.rejection_reason && (
            <div className="pt-2 border-t border-red-200 dark:border-red-800/40">
              <span className="text-red-600 dark:text-red-400 font-bold block mb-0.5">Motivo da recusa:</span>
              <p className="text-red-700 dark:text-red-300">{block.rejection_reason}</p>
            </div>
          )}
        </div>

        {canManage && approval === 'pending' && showRejectBox && (
          <div className="space-y-2">
            <input
              type="text"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Motivo da recusa (opcional)..."
              className="w-full bg-slate-50 dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl p-2.5 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRejectBox(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-600 cursor-pointer"
              >
                Confirmar Recusa
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            Fechar
          </button>

          {canManage && block.status === 'active' && (
            <div className="flex flex-wrap items-center gap-2">
              {approval === 'pending' && onApprove && onReject && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowRejectBox(true)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold border border-red-300 dark:border-red-500/40 text-red-600 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 cursor-pointer"
                  >
                    Recusar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleApprove}
                    className="px-4 py-2 rounded-xl text-xs font-black bg-emerald-500 text-white hover:bg-emerald-600 cursor-pointer"
                  >
                    Aprovar Folga
                  </button>
                </>
              )}
              {onEdit && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onEdit(block);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-primary/15 text-amber-800 dark:text-primary hover:bg-primary/25 cursor-pointer"
                >
                  Editar
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onDelete(block);
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold bg-red-500/10 text-red-600 dark:text-red-300 hover:bg-red-500/20 cursor-pointer"
                >
                  Remover
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
