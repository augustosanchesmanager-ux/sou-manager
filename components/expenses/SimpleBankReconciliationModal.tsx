import React, { useState, useRef, useMemo } from 'react';
import Modal from '../ui/Modal';
import { AccountPayableWithOverdue } from '@/domain/accountsPayable/types';
import {
  ReconciliationItem,
  matchBankEntriesToPayables,
  parseBankStatementFile,
} from '@/domain/expenses/bankReconciliation';
import {
  listReconciledExternalKeys,
  recordReconciliationLog,
} from '@/domain/expenses/reconciliationLogRepository';
import { useAuth } from '@/context/AuthContext';
import { useResolvedClient } from '@/src/hooks/useResolvedClient';

interface SimpleBankReconciliationModalProps {
  isOpen: boolean;
  onClose: () => void;
  pendingPayables: AccountPayableWithOverdue[];
  onPayPayable: (apId: string, paymentMethod: string, paidAtIso: string) => Promise<unknown>;
  onCreateExpenseTransaction: (input: {
    description: string;
    amount: number;
    date: string;
    category: string;
  }) => Promise<{ id?: string } | void>;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
  onReconciled?: () => void;
}

const EXPENSE_CATEGORIES = [
  'Infraestrutura',
  'Utilidades',
  'Estoque',
  'Manutenção',
  'Marketing',
  'Pessoal',
  'Impostos',
  'Outros',
];

const formatBRL = (value: number) =>
  `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const formatDateBR = (iso: string) =>
  new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('pt-BR');

const SimpleBankReconciliationModal: React.FC<SimpleBankReconciliationModalProps> = ({
  isOpen,
  onClose,
  pendingPayables,
  onPayPayable,
  onCreateExpenseTransaction,
  onNotify,
  onReconciled,
}) => {
  const { tenantId, user } = useAuth();
  const supabase = useResolvedClient();

  const [filename, setFilename] = useState<string | null>(null);
  const [items, setItems] = useState<ReconciliationItem[]>([]);
  const [ignoredCreditsCount, setIgnoredCreditsCount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Transferência');
  const [categoryByKey, setCategoryByKey] = useState<Record<string, string>>({});
  const [processingKeys, setProcessingKeys] = useState<Record<string, boolean>>({});
  const [isBatchConfirming, setIsBatchConfirming] = useState(false);

  const lockRef = useRef<Set<string>>(new Set());
  const batchLockRef = useRef(false);

  const summary = useMemo(() => {
    let suggested = 0;
    let unmatched = 0;
    let alreadyReconciled = 0;
    for (const item of items) {
      if (item.status === 'suggested') suggested++;
      else if (item.status === 'unmatched') unmatched++;
      else alreadyReconciled++;
    }
    return { suggested, unmatched, alreadyReconciled };
  }, [items]);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const content = await file.text();
      const parsed = parseBankStatementFile(file.name, content);
      const reconciledKeys = tenantId
        ? await listReconciledExternalKeys(supabase, tenantId)
        : new Set<string>();

      const matched = matchBankEntriesToPayables(
        parsed.entries,
        pendingPayables,
        reconciledKeys
      );

      setFilename(file.name);
      setItems(matched);
      setIgnoredCreditsCount(parsed.ignoredCreditsCount);

      if (parsed.entries.length === 0) {
        onNotify('Nenhuma saída/débito encontrada neste arquivo.', 'info');
      }
    } catch {
      onNotify('Não foi possível ler o extrato. Verifique se é um OFX ou CSV válido.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const markItemDone = (externalKey: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.entry.externalKey === externalKey
          ? { ...item, status: 'already_reconciled', suggestion: null }
          : item
      )
    );
  };

  const setKeyProcessing = (key: string, value: boolean) => {
    setProcessingKeys((prev) => ({ ...prev, [key]: value }));
  };

  const handleConfirmMatch = async (item: ReconciliationItem) => {
    const key = item.entry.externalKey;
    if (!item.suggestion || lockRef.current.has(key)) return;
    lockRef.current.add(key);
    setKeyProcessing(key, true);

    try {
      const paidAtIso = new Date(`${item.entry.postedAt}T12:00:00Z`).toISOString();
      await onPayPayable(item.suggestion.payable.id, paymentMethod, paidAtIso);

      if (tenantId) {
        await recordReconciliationLog(supabase, {
          tenantId,
          externalKey: key,
          sourceFormat: item.entry.sourceFormat,
          postedAt: item.entry.postedAt,
          amount: item.entry.amount,
          description: item.entry.description,
          action: 'matched_payable',
          accountPayableId: item.suggestion.payable.id,
          reconciledBy: user?.id ?? null,
        });
      }

      markItemDone(key);
      onNotify(`Baixa confirmada: ${item.suggestion.payable.name}`, 'success');
      onReconciled?.();
    } catch {
      onNotify('Erro ao confirmar baixa da conta sugerida.', 'error');
    } finally {
      lockRef.current.delete(key);
      setKeyProcessing(key, false);
    }
  };

  const handleCreateNewExpense = async (item: ReconciliationItem) => {
    const key = item.entry.externalKey;
    if (lockRef.current.has(key)) return;
    lockRef.current.add(key);
    setKeyProcessing(key, true);

    try {
      const category = categoryByKey[key] || 'Outros';
      const created = await onCreateExpenseTransaction({
        description: item.entry.description,
        amount: item.entry.amount,
        date: item.entry.postedAt,
        category,
      });

      if (tenantId) {
        await recordReconciliationLog(supabase, {
          tenantId,
          externalKey: key,
          sourceFormat: item.entry.sourceFormat,
          postedAt: item.entry.postedAt,
          amount: item.entry.amount,
          description: item.entry.description,
          action: 'created_expense',
          transactionId: created && typeof created === 'object' ? created.id ?? null : null,
          reconciledBy: user?.id ?? null,
        });
      }

      markItemDone(key);
      onNotify(`Despesa lançada no Livro-Caixa: ${item.entry.description}`, 'success');
      onReconciled?.();
    } catch {
      onNotify('Erro ao lançar nova despesa.', 'error');
    } finally {
      lockRef.current.delete(key);
      setKeyProcessing(key, false);
    }
  };

  const handleIgnoreEntry = async (item: ReconciliationItem) => {
    const key = item.entry.externalKey;
    if (lockRef.current.has(key)) return;
    lockRef.current.add(key);
    setKeyProcessing(key, true);

    try {
      if (tenantId) {
        await recordReconciliationLog(supabase, {
          tenantId,
          externalKey: key,
          sourceFormat: item.entry.sourceFormat,
          postedAt: item.entry.postedAt,
          amount: item.entry.amount,
          description: item.entry.description,
          action: 'ignored',
          reconciledBy: user?.id ?? null,
        });
      }
      markItemDone(key);
    } catch {
      onNotify('Erro ao ignorar lançamento.', 'error');
    } finally {
      lockRef.current.delete(key);
      setKeyProcessing(key, false);
    }
  };

  const handleConfirmAllSuggested = async () => {
    const highSuggested = items.filter(
      (i) => i.status === 'suggested' && i.suggestion !== null
    );
    if (highSuggested.length === 0 || batchLockRef.current) return;

    batchLockRef.current = true;
    setIsBatchConfirming(true);
    let confirmed = 0;

    try {
      for (const item of highSuggested) {
        if (!item.suggestion) continue;
        const key = item.entry.externalKey;
        if (lockRef.current.has(key)) continue;
        lockRef.current.add(key);

        try {
          const paidAtIso = new Date(`${item.entry.postedAt}T12:00:00Z`).toISOString();
          await onPayPayable(item.suggestion.payable.id, paymentMethod, paidAtIso);
          if (tenantId) {
            await recordReconciliationLog(supabase, {
              tenantId,
              externalKey: key,
              sourceFormat: item.entry.sourceFormat,
              postedAt: item.entry.postedAt,
              amount: item.entry.amount,
              description: item.entry.description,
              action: 'matched_payable',
              accountPayableId: item.suggestion.payable.id,
              reconciledBy: user?.id ?? null,
            });
          }
          markItemDone(key);
          confirmed++;
        } catch {
          // Continue remaining items
        } finally {
          lockRef.current.delete(key);
        }
      }

      if (confirmed > 0) {
        onNotify(`${confirmed} conta(s) conciliada(s) com sucesso!`, 'success');
        onReconciled?.();
      } else {
        onNotify('Não foi possível conciliar as contas sugeridas.', 'error');
      }
    } finally {
      batchLockRef.current = false;
      setIsBatchConfirming(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Conciliação Bancária Simples (OFX / CSV)"
      maxWidth="xl"
    >
      <div className="space-y-4">
        {/* Upload & Method Header */}
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              {filename ? `Arquivo: ${filename}` : 'Envie o extrato do banco (.OFX ou .CSV)'}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Cruzamento automático por valor exato e janela de ±3 dias com contas pendentes.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="bg-white dark:bg-card-dark border border-slate-200 dark:border-white/10 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none"
              title="Forma de pagamento para baixas"
            >
              <option value="Transferência">Transferência / TED</option>
              <option value="PIX">PIX</option>
              <option value="Boleto">Boleto Bancário</option>
              <option value="Cartão de Débito">Cartão de Débito</option>
              <option value="Dinheiro">Dinheiro</option>
            </select>
            <label className="cursor-pointer bg-primary hover:bg-primary/90 text-night px-3.5 py-2 rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5">
              <span className="material-symbols-outlined text-sm">upload_file</span>
              {filename ? 'Trocar Extrato' : 'Selecionar Arquivo'}
              <input
                type="file"
                accept=".ofx,.csv,.txt"
                onChange={handleFileSelected}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Summary Counters */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                {summary.suggested} sugestão(ões)
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                {summary.unmatched} sem vínculo
              </span>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                {summary.alreadyReconciled} já conciliada(s)
              </span>
              {ignoredCreditsCount > 0 && (
                <span className="text-[11px] text-slate-400">
                  · {ignoredCreditsCount} entrada(s)/crédito(s) ignorada(s)
                </span>
              )}
            </div>

            {summary.suggested > 0 && (
              <button
                type="button"
                disabled={isBatchConfirming}
                onClick={handleConfirmAllSuggested}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
              >
                {isBatchConfirming
                  ? 'Confirmando...'
                  : `Confirmar todas as sugeridas (${summary.suggested})`}
              </button>
            )}
          </div>
        )}

        {/* 2-Column Reconciliation List */}
        {items.length === 0 ? (
          <div className="py-10 text-center border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
            <span className="material-symbols-outlined text-3xl text-slate-400">receipt_long</span>
            <p className="text-sm font-medium text-slate-500 mt-2">
              Selecione um arquivo OFX ou CSV para iniciar a conciliação.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
            {items.map((item) => {
              const key = item.entry.externalKey;
              const isBusy = Boolean(processingKeys[key]);

              return (
                <div
                  key={key}
                  className="grid grid-cols-1 lg:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.02] border border-slate-200/80 dark:border-white/10"
                >
                  {/* Left: Bank Statement */}
                  <div className="flex flex-col justify-between gap-1.5 lg:pr-3 lg:border-r border-slate-200/70 dark:border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Extrato ({item.entry.sourceFormat.toUpperCase()}) · {formatDateBR(item.entry.postedAt)}
                      </span>
                      <span className="text-sm font-black text-rose-600 dark:text-rose-400">
                        -{formatBRL(item.entry.amount)}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                      {item.entry.description}
                    </p>
                  </div>

                  {/* Right: SMG Suggestion */}
                  <div className="flex flex-col justify-between gap-2">
                    {item.status === 'already_reconciled' ? (
                      <div className="flex items-center justify-between h-full">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                          <span className="material-symbols-outlined text-sm text-emerald-500">
                            verified
                          </span>
                          Já conciliado
                        </span>
                      </div>
                    ) : item.status === 'suggested' && item.suggestion ? (
                      <>
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400">
                              Sugestão do SMG · {item.suggestion.confidence === 'high' ? 'Alta confiança' : 'Média confiança'}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ±{item.suggestion.dateDiffDays} dia(s)
                            </span>
                          </div>
                          <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                            {item.suggestion.payable.name}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Vence {formatDateBR(item.suggestion.payable.due_date)} ·{' '}
                            {item.suggestion.payable.category}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy || isBatchConfirming}
                            onClick={() => handleConfirmMatch(item)}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            {isBusy ? 'Baixando...' : 'Confirmar Baixa'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || isBatchConfirming}
                            onClick={() => handleIgnoreEntry(item)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
                          >
                            Ignorar
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400">
                            Sem conta pendente correspondente
                          </span>
                          <div className="mt-1.5 flex items-center gap-2">
                            <select
                              value={categoryByKey[key] || 'Outros'}
                              onChange={(e) =>
                                setCategoryByKey((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              className="flex-1 bg-white dark:bg-card-dark border border-slate-200 dark:border-white/10 rounded-lg px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200 outline-none"
                            >
                              {EXPENSE_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isBusy || isBatchConfirming}
                            onClick={() => handleCreateNewExpense(item)}
                            className="flex-1 bg-primary hover:bg-primary/90 text-night px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                          >
                            {isBusy ? 'Lançando...' : 'Lançar Nova Despesa'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || isBatchConfirming}
                            onClick={() => handleIgnoreEntry(item)}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-200/70 dark:hover:bg-white/10 transition-colors"
                          >
                            Ignorar
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default SimpleBankReconciliationModal;
