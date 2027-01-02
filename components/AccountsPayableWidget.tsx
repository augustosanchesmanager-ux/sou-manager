import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAccountsPayable } from '@/hooks/useAccountsPayable';
import { AccountPayableWithOverdue, RecurringBill } from '@/domain/accountsPayable/types';
import Modal from './ui/Modal';
import Toast from './Toast';
import { businessDateInTimeZone } from '@/shared/dates/timezone';
import {
  ExpenseScopeFilter,
  computeMonthlyExpensesComparison,
  isPersonalExpenseCategory,
  matchesExpenseScopeFilter,
} from '@/domain/expenses/expensesAnalytics';
import MonthlyComparisonCard from './expenses/MonthlyComparisonCard';
import SimpleBankReconciliationModal from './expenses/SimpleBankReconciliationModal';

type TabType = 'pending' | 'paid' | 'cancelled' | 'recurring';

export interface AccountsPayableWidgetProps {
  scopeFilter?: ExpenseScopeFilter;
  onCreateExpenseTransaction?: (input: {
    description: string;
    amount: number;
    date: string;
    category: string;
  }) => Promise<{ id?: string } | void>;
  onReconciled?: () => void;
}

const AccountsPayableWidget: React.FC<AccountsPayableWidgetProps> = ({
  scopeFilter,
  onCreateExpenseTransaction,
  onReconciled,
}) => {
  const {
    loading,
    error,
    recurringBills,
    accountsPayable,
    fetchAccountsPayable,
    createRecurringBill,
    updateRecurringBill,
    deactivateRecurringBill,
    createOneTimeAccountPayable,
    editAccountPayable,
    payAccountPayable,
    payAccountsPayableBatch,
    listAccountsPayableByCompetence,
    cancelAccountPayable,
    generateRecurringForMonth,
  } = useAccountsPayable();

  const [activeTab, setActiveTab] = useState<TabType>('pending');
  const [isRecurringModalOpen, setIsRecurringModalOpen] = useState(false);
  const [isOneTimeModalOpen, setIsOneTimeModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<RecurringBill | null>(null);
  const [editingAP, setEditingAP] = useState<AccountPayableWithOverdue | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [isRecurringSubmitting, setIsRecurringSubmitting] = useState(false);
  const [recurringIdempotencyKey, setRecurringIdempotencyKey] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Pay Modal State
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payingAP, setPayingAP] = useState<AccountPayableWithOverdue | null>(null);
  const [isPaying, setIsPaying] = useState(false);
  const [payForm, setPayForm] = useState({
    paid_at: businessDateInTimeZone(),
    payment_method: 'Dinheiro',
  });

  // Batch Pay State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBatchPayModalOpen, setIsBatchPayModalOpen] = useState(false);
  const [isBatchPaying, setIsBatchPaying] = useState(false);
  const batchPayLockRef = useRef(false);
  const [batchPayForm, setBatchPayForm] = useState({
    paid_at: businessDateInTimeZone(),
    payment_method: 'PIX',
  });

  // Bank Reconciliation Modal State
  const [isReconcileModalOpen, setIsReconcileModalOpen] = useState(false);
  const [internalScopeFilter] = useState<ExpenseScopeFilter>('all');
  const effectiveScope = scopeFilter ?? internalScopeFilter;

  // Previous Month Comparison State
  const [prevMonthAP, setPrevMonthAP] = useState<AccountPayableWithOverdue[]>([]);
  const [loadingComparison, setLoadingComparison] = useState(false);

  // Recurring Bill Form
  const [billForm, setBillForm] = useState({
    name: '',
    amount: '',
    due_day: '10',
    category: 'Outros',
    notes: '',
  });

  // One-time AP Form
  const [apForm, setApForm] = useState({
    name: '',
    amount: '',
    due_date: businessDateInTimeZone(),
    category: 'Outros',
    notes: '',
  });

  // Competence State
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());

  const monthNames = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
  ];
  const currentMonthLabel = `${monthNames[selectedMonth - 1]} ${selectedYear}`;
  const isCurrentMonth = selectedMonth === (now.getMonth() + 1) && selectedYear === now.getFullYear();

  const handlePrevMonth = () => {
    if (selectedMonth === 1) {
      setSelectedMonth(12);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 12) {
      setSelectedMonth(1);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const handleResetToCurrentMonth = () => {
    setSelectedMonth(now.getMonth() + 1);
    setSelectedYear(now.getFullYear());
  };

  useEffect(() => {
    fetchAccountsPayable({ competence_month: selectedMonth, competence_year: selectedYear });
  }, [fetchAccountsPayable, selectedMonth, selectedYear]);

  const prevCompetence = useMemo(() => {
    if (selectedMonth === 1) return { month: 12, year: selectedYear - 1 };
    return { month: selectedMonth - 1, year: selectedYear };
  }, [selectedMonth, selectedYear]);

  const previousMonthLabel = `${monthNames[prevCompetence.month - 1]} ${prevCompetence.year}`;

  useEffect(() => {
    let cancelled = false;
    setLoadingComparison(true);
    listAccountsPayableByCompetence(prevCompetence.month, prevCompetence.year)
      .then((items) => {
        if (!cancelled) setPrevMonthAP(items);
      })
      .catch(() => {
        if (!cancelled) setPrevMonthAP([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingComparison(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listAccountsPayableByCompetence, prevCompetence.month, prevCompetence.year]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activeTab, selectedMonth, selectedYear, effectiveScope]);

  const scopedAP = useMemo(
    () => accountsPayable.filter((ap) => matchesExpenseScopeFilter(ap.category, effectiveScope)),
    [accountsPayable, effectiveScope]
  );

  const scopedRecurring = useMemo(
    () => recurringBills.filter((bill) => matchesExpenseScopeFilter(bill.category, effectiveScope)),
    [recurringBills, effectiveScope]
  );

  const monthlyComparison = useMemo(
    () => computeMonthlyExpensesComparison(accountsPayable, prevMonthAP, 5),
    [accountsPayable, prevMonthAP]
  );

  // Filter by tab
  const filteredAP = scopedAP.filter((ap) => {
    if (activeTab === 'pending') return ap.status === 'pending';
    if (activeTab === 'paid') return ap.status === 'paid';
    if (activeTab === 'cancelled') return ap.status === 'cancelled';
    return false;
  });

  // KPIs
  const pendingTotal = scopedAP
    .filter((ap) => ap.status === 'pending')
    .reduce((sum, ap) => sum + ap.amount, 0);
  const pendingCount = scopedAP.filter((ap) => ap.status === 'pending').length;

  const paidTotal = scopedAP
    .filter((ap) => ap.status === 'paid')
    .reduce((sum, ap) => sum + ap.amount, 0);
  const paidCount = scopedAP.filter((ap) => ap.status === 'paid').length;

  const overdueBills = scopedAP.filter((ap) => ap.is_overdue);
  const overdueTotal = overdueBills.reduce((sum, ap) => sum + ap.amount, 0);
  const overdueCount = overdueBills.length;

  const visiblePendingIds = useMemo(
    () => (activeTab === 'pending' ? filteredAP.map((ap) => ap.id) : []),
    [activeTab, filteredAP]
  );

  const selectedPendingItems = useMemo(
    () => filteredAP.filter((ap) => selectedIds.has(ap.id)),
    [filteredAP, selectedIds]
  );

  const selectedTotal = useMemo(
    () => selectedPendingItems.reduce((sum, ap) => sum + ap.amount, 0),
    [selectedPendingItems]
  );

  const allVisibleSelected =
    visiblePendingIds.length > 0 && visiblePendingIds.every((id) => selectedIds.has(id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visiblePendingIds));
    }
  };

  const getDaysDiff = (dateStr: string) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const [year, month, day] = dateStr.split('T')[0].split('-').map(Number);
    const target = new Date(year, month - 1, day);
    target.setHours(0, 0, 0, 0);
    const diffTime = today.getTime() - target.getTime();
    return Math.round(diffTime / (1000 * 60 * 60 * 24));
  };

  const handleCreateRecurringBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const key = recurringIdempotencyKey || crypto.randomUUID();
    setRecurringIdempotencyKey(key);
    setIsRecurringSubmitting(true);
    try {
      const result = await createRecurringBill({
        name: billForm.name,
        amount: parseFloat(billForm.amount),
        due_day: parseInt(billForm.due_day, 10),
        category: billForm.category,
        notes: billForm.notes || undefined,
        idempotency_key: key,
      });
      if (result.created) {
        setToast({ message: 'Recorrência criada!', type: 'success' });
      } else {
        setToast({ message: 'Recorrência já existe', type: 'info' });
      }
      setIsRecurringModalOpen(false);
      setBillForm({ name: '', amount: '', due_day: '10', category: 'Outros', notes: '' });
      setRecurringIdempotencyKey(null);
    } catch {
      setToast({ message: 'Erro ao criar recorrência', type: 'error' });
    } finally {
      setIsRecurringSubmitting(false);
    }
  };

  const handleEditRecurringBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBill) return;
    try {
      await updateRecurringBill(editingBill.id, {
        name: billForm.name,
        amount: parseFloat(billForm.amount),
        due_day: parseInt(billForm.due_day, 10),
        category: billForm.category,
        notes: billForm.notes || null,
      });
      setToast({ message: 'Recorrência atualizada!', type: 'success' });
      setIsRecurringModalOpen(false);
      setEditingBill(null);
    } catch {
      setToast({ message: 'Erro ao atualizar recorrência', type: 'error' });
    }
  };

  const handleDeactivateRecurringBill = async (id: string) => {
    try {
      await deactivateRecurringBill(id);
      setToast({ message: 'Recorrência desativada.', type: 'info' });
    } catch {
      setToast({ message: 'Erro ao desativar recorrência', type: 'error' });
    }
  };

  const handleCreateOneTimeAP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      await createOneTimeAccountPayable({
        name: apForm.name,
        amount: parseFloat(apForm.amount),
        due_date: apForm.due_date,
        category: apForm.category,
        notes: apForm.notes || undefined,
        idempotency_key: key,
      });
      setToast({ message: 'Conta avulsa criada!', type: 'success' });
      setIsOneTimeModalOpen(false);
      setApForm({ name: '', amount: '', due_date: businessDateInTimeZone(), category: 'Outros', notes: '' });
      setIdempotencyKey(null);
    } catch {
      setToast({ message: 'Erro ao criar conta avulsa', type: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEditAP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAP) return;
    try {
      await editAccountPayable(editingAP.id, {
        amount: parseFloat(apForm.amount),
        due_date: apForm.due_date,
        category: apForm.category,
        notes: apForm.notes || null,
      });
      setToast({ message: 'Conta atualizada!', type: 'success' });
      setIsOneTimeModalOpen(false);
      setEditingAP(null);
    } catch {
      setToast({ message: 'Erro ao editar conta', type: 'error' });
    }
  };

  const openPayModal = (ap: AccountPayableWithOverdue) => {
    setPayingAP(ap);
    setPayForm({
      paid_at: businessDateInTimeZone(),
      payment_method: 'Dinheiro',
    });
    setIsPayModalOpen(true);
  };

  const handleConfirmPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingAP) return;
    setIsPaying(true);
    try {
      const paidAtIso = payForm.paid_at
        ? new Date(`${payForm.paid_at}T12:00:00Z`).toISOString()
        : new Date().toISOString();
      const result = await payAccountPayable(payingAP.id, payForm.payment_method, paidAtIso);
      setToast({ message: result.message || 'Baixa realizada com sucesso!', type: 'success' });
      setIsPayModalOpen(false);
      setPayingAP(null);
    } catch {
      setToast({ message: 'Erro ao dar baixa na conta', type: 'error' });
    } finally {
      setIsPaying(false);
    }
  };

  const handleConfirmBatchPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.size === 0 || batchPayLockRef.current) return;
    batchPayLockRef.current = true;
    setIsBatchPaying(true);

    try {
      const paidAtIso = batchPayForm.paid_at
        ? new Date(`${batchPayForm.paid_at}T12:00:00Z`).toISOString()
        : new Date().toISOString();

      const result = await payAccountsPayableBatch(
        Array.from(selectedIds),
        batchPayForm.payment_method,
        paidAtIso
      );

      if (result.failed.length === 0) {
        setToast({
          message: `${result.succeeded.length} conta(s) baixada(s) em lote com sucesso!`,
          type: 'success',
        });
        setSelectedIds(new Set());
        setIsBatchPayModalOpen(false);
      } else if (result.succeeded.length > 0) {
        setToast({
          message: `${result.succeeded.length} baixada(s), ${result.failed.length} falha(s).`,
          type: 'info',
        });
        setSelectedIds(new Set(result.failed.map((f) => f.id)));
        setIsBatchPayModalOpen(false);
      } else {
        setToast({
          message: 'Não foi possível dar baixa nas contas selecionadas.',
          type: 'error',
        });
      }
    } catch {
      setToast({ message: 'Erro ao processar baixa em lote.', type: 'error' });
    } finally {
      batchPayLockRef.current = false;
      setIsBatchPaying(false);
    }
  };

  const handleCancel = async (apId: string) => {
    try {
      const result = await cancelAccountPayable(apId);
      setToast({ message: result.message || 'Conta cancelada.', type: 'info' });
    } catch {
      setToast({ message: 'Erro ao cancelar conta', type: 'error' });
    }
  };

  const handleGenerateRecurring = async () => {
    setIsGenerating(true);
    try {
      const result = await generateRecurringForMonth(selectedMonth, selectedYear);
      if (result.created > 0) {
        setToast({
          message: `${result.created} conta(s) recorrente(s) gerada(s) para ${currentMonthLabel}!`,
          type: 'success',
        });
      } else {
        setToast({
          message: `As contas fixas de ${currentMonthLabel} já foram geradas anteriormente.`,
          type: 'info',
        });
      }
    } catch {
      setToast({ message: 'Erro ao gerar contas recorrentes do mês.', type: 'error' });
    } finally {
      setIsGenerating(false);
    }
  };

  const openEditBillModal = (bill: RecurringBill) => {
    setEditingBill(bill);
    setBillForm({
      name: bill.name,
      amount: bill.amount.toString(),
      due_day: bill.due_day.toString(),
      category: bill.category,
      notes: bill.notes || '',
    });
    setIsRecurringModalOpen(true);
  };

  const openEditAPModal = (ap: AccountPayableWithOverdue) => {
    setEditingAP(ap);
    setApForm({
      name: ap.name,
      amount: ap.amount.toString(),
      due_date: ap.due_date.split('T')[0],
      category: ap.category,
      notes: ap.notes || '',
    });
    setIsOneTimeModalOpen(true);
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr + 'T00:00:00').toLocaleDateString('pt-BR');
  };

  const getStatusBadge = (ap: AccountPayableWithOverdue) => {
    if (ap.status === 'paid') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-emerald-500/10 text-emerald-500 border-emerald-500/20">
          <span className="size-1.5 rounded-full bg-emerald-500"></span>
          Pago
        </span>
      );
    }
    if (ap.status === 'cancelled') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-slate-500/10 text-slate-500 border-slate-500/20">
          <span className="size-1.5 rounded-full bg-slate-500"></span>
          Cancelado
        </span>
      );
    }
    const daysDiff = getDaysDiff(ap.due_date);
    if (ap.is_overdue || daysDiff > 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wide border bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30">
          <span className="size-1.5 rounded-full bg-rose-500 animate-pulse"></span>
          {daysDiff > 0 ? `Vencida há ${daysDiff} ${daysDiff === 1 ? 'dia' : 'dias'}` : 'Vencida'}
        </span>
      );
    }
    if (daysDiff === 0) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30">
          <span className="size-1.5 rounded-full bg-amber-500"></span>
          Vence hoje
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide border bg-amber-500/10 text-amber-500 border-amber-500/20">
        <span className="size-1.5 rounded-full bg-amber-500"></span>
        Pendente
      </span>
    );
  };

  if (loading && accountsPayable.length === 0) {
    return (
      <div className="bg-white dark:bg-card-dark p-6 rounded-xl border border-slate-200 dark:border-border-dark shadow-sm">
        <div className="flex items-center gap-2 mb-4">
          <span className="material-symbols-outlined text-primary">account_balance</span>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">Contas a Pagar</h3>
        </div>
        <p className="text-sm text-slate-500">Carregando...</p>
      </div>
    );
  }

  const hasOverduePayables = overdueCount > 0 && overdueTotal > 0;
  const openOneTimeModal = () => {
    setEditingAP(null);
    setApForm({ name: '', amount: '', due_date: businessDateInTimeZone(), category: 'Outros', notes: '' });
    setIsOneTimeModalOpen(true);
  };
  const openNewRecurringModal = () => {
    setEditingBill(null);
    setBillForm({ name: '', amount: '', due_day: '10', category: 'Outros', notes: '' });
    setRecurringIdempotencyKey(crypto.randomUUID());
    setIsRecurringModalOpen(true);
  };

  return (
    <div className="space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {error && (
        <div className="p-4 rounded-xl bg-danger/10 border border-danger/30">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-sm text-danger">error</span>
            <p className="text-xs font-bold text-danger" data-testid="widget-error">{error}</p>
          </div>
        </div>
      )}

      {/* Bloco Dominante: Vencidas grita quando > 0; senão Em Aberto (A Pagar) lidera */}
      <section
        className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 transition-colors ${
          hasOverduePayables
            ? 'border-danger/40 bg-danger/[0.04] dark:bg-danger/10'
            : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
        }`}
      >
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className={`text-xs font-semibold ${hasOverduePayables ? 'text-danger' : 'text-ink-soft'}`}>
                {hasOverduePayables ? 'Vencido (em atraso)' : 'A pagar nesta competência'}
              </span>
              {hasOverduePayables && (
                <span className="inline-flex items-center gap-1 rounded-xl bg-danger/15 border border-danger/30 px-2 py-0.5 text-xs font-bold text-danger">
                  Ação imediata
                </span>
              )}
            </div>
            <p
              className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                hasOverduePayables ? 'text-danger' : 'text-ink dark:text-white'
              }`}
            >
              R$ {(hasOverduePayables ? overdueTotal : pendingTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
            </p>
            <p className="mt-2 text-xs text-ink-soft">
              {hasOverduePayables
                ? `${overdueCount} conta(s) vencida(s) em ${currentMonthLabel}`
                : `${pendingCount} conta(s) pendente(s) em ${currentMonthLabel}`}
            </p>
          </div>

          {/* 1 Ação Primária + Secundárias discretas */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openOneTimeModal}
              className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary-dark px-4 py-2.5 text-sm font-bold text-night shadow-xs transition-colors"
            >
              <span className="material-symbols-outlined text-base">add_circle</span>
              Nova Conta
            </button>
            <button
              type="button"
              onClick={openNewRecurringModal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors"
            >
              <span className="material-symbols-outlined text-sm text-ink-soft">repeat</span>
              Recorrência
            </button>
            <button
              type="button"
              disabled={isGenerating}
              onClick={handleGenerateRecurring}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white disabled:opacity-50 transition-colors"
              title={`Gerar contas fixas para ${currentMonthLabel}`}
            >
              <span className={`material-symbols-outlined text-sm ${isGenerating ? 'animate-spin' : ''}`}>
                autorenew
              </span>
              {isGenerating ? 'Gerando...' : 'Gerar Fixas'}
            </button>
            <button
              type="button"
              onClick={() => setIsReconcileModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-surface-dark px-3 py-2.5 text-xs font-semibold text-ink-soft hover:text-ink dark:hover:text-white transition-colors"
              title="Conciliar extrato bancário OFX ou CSV"
            >
              <span className="material-symbols-outlined text-sm">account_balance_wallet</span>
              Conciliar Extrato
            </button>
          </div>
        </div>

        {/* Subordinados em linha compacta + Seletor de Competência */}
        <div className="border-t border-line dark:border-border-dark pt-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 flex-1">
            <div>
              <span className="text-xs text-ink-soft block">
                {hasOverduePayables ? 'Total em aberto' : 'Vencido'}
              </span>
              <span
                className={`mt-1 block font-display text-lg font-bold tabular-nums ${
                  hasOverduePayables ? 'text-ink dark:text-white' : 'text-success'
                }`}
              >
                R$ {(hasOverduePayables ? pendingTotal : overdueTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
              <span className="text-xs text-ink-soft">
                {hasOverduePayables ? `${pendingCount} pendente(s)` : 'Em dia · 0 vencidas'}
              </span>
            </div>

            <div>
              <span className="text-xs text-ink-soft block">Pago na competência</span>
              <span className="mt-1 block font-display text-lg font-bold tabular-nums text-success">
                R$ {paidTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
              <span className="text-xs text-ink-soft">{paidCount} liquidada(s)</span>
            </div>

            <div className="col-span-2 sm:col-span-1 flex items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark hover:border-primary/40 text-ink-soft hover:text-ink transition-colors"
                title="Mês anterior"
                aria-label="Mês anterior"
              >
                <span className="material-symbols-outlined text-sm">chevron_left</span>
              </button>
              <span className="text-sm font-bold text-ink dark:text-white px-2 min-w-[128px] text-center">
                {currentMonthLabel}
              </span>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark hover:border-primary/40 text-ink-soft hover:text-ink transition-colors"
                title="Próximo mês"
                aria-label="Próximo mês"
              >
                <span className="material-symbols-outlined text-sm">chevron_right</span>
              </button>
              {!isCurrentMonth && (
                <button
                  type="button"
                  onClick={handleResetToCurrentMonth}
                  className="text-xs font-semibold text-primary-dark dark:text-primary hover:underline ml-1"
                >
                  Hoje
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Card da Listagem com Abas + Estado Vazio Compacto */}
      <div className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs space-y-4">
        {/* Tabs */}
        <div className="flex gap-1 bg-cream/60 dark:bg-surface-dark p-1 rounded-xl border border-line dark:border-border-dark overflow-x-auto">
          {([
            { key: 'pending', label: 'Pendentes', count: scopedAP.filter((ap) => ap.status === 'pending').length },
            { key: 'paid', label: 'Pagas', count: scopedAP.filter((ap) => ap.status === 'paid').length },
            { key: 'cancelled', label: 'Canceladas', count: scopedAP.filter((ap) => ap.status === 'cancelled').length },
            { key: 'recurring', label: 'Recorrências', count: scopedRecurring.length },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors ${
                activeTab === tab.key
                  ? 'bg-card dark:bg-card-dark text-ink dark:text-white border border-line dark:border-border-dark shadow-xs'
                  : 'text-ink-soft hover:text-ink border border-transparent'
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        {/* Content */}
        {activeTab === 'recurring' ? (
          <div className="space-y-2">
            {scopedRecurring.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line dark:border-border-dark bg-cream/40 dark:bg-surface-dark p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-sm text-ink-soft">
                  Nenhuma conta fixa/recorrente cadastrada ainda.
                </p>
                <button
                  type="button"
                  onClick={openNewRecurringModal}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-2 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors shrink-0"
                >
                  <span className="material-symbols-outlined text-sm">repeat</span>
                  Cadastrar Recorrência
                </button>
              </div>
            ) : (
              scopedRecurring.map((bill) => (
                <div key={bill.id} className="flex items-center justify-between p-3 bg-cream/50 dark:bg-surface-dark rounded-xl border border-line/70 dark:border-border-dark">
                  <div className="flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-ink dark:text-white">{bill.name}</p>
                      {isPersonalExpenseCategory(bill.category) && (
                        <span className="px-2 py-0.5 rounded-xl text-[11px] font-semibold bg-line/60 dark:bg-white/10 text-ink-soft">
                          Pessoal
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-soft">
                      Dia {bill.due_day} · {bill.category} · {bill.is_active ? 'Ativa' : 'Inativa'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold tabular-nums text-ink dark:text-white">
                      R$ {bill.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                    <button onClick={() => openEditBillModal(bill)} className="text-ink-soft hover:text-primary p-1" title="Editar">
                      <span className="material-symbols-outlined text-sm">edit</span>
                    </button>
                    {bill.is_active && (
                      <button onClick={() => handleDeactivateRecurringBill(bill.id)} className="text-ink-soft hover:text-danger p-1" title="Desativar">
                        <span className="material-symbols-outlined text-sm">pause_circle</span>
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="space-y-2">
            {activeTab === 'pending' && filteredAP.length > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-cream/60 dark:bg-surface-dark border border-line/70 dark:border-border-dark">
                <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-ink-soft">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    className="rounded border-line text-primary focus:ring-primary"
                  />
                  Selecionar todas visíveis ({filteredAP.length})
                </label>
                {selectedIds.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set())}
                    className="text-xs font-semibold text-ink-soft hover:text-ink"
                  >
                    Limpar seleção
                  </button>
                )}
              </div>
            )}

            {filteredAP.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line dark:border-border-dark bg-cream/40 dark:bg-surface-dark p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <p className="text-sm text-ink-soft">
                  Nenhuma conta {activeTab === 'pending' ? 'pendente' : activeTab === 'paid' ? 'paga' : 'cancelada'} em {currentMonthLabel}.
                </p>
                {activeTab === 'pending' && (
                  <button
                    type="button"
                    onClick={openOneTimeModal}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark px-3 py-2 text-xs font-semibold text-ink dark:text-white hover:border-primary/40 transition-colors shrink-0"
                  >
                    <span className="material-symbols-outlined text-sm">add_circle</span>
                    Nova Conta
                  </button>
                )}
              </div>
            ) : (
            filteredAP.map((ap) => {
              const isSelected = selectedIds.has(ap.id);
              return (
                <div
                  key={ap.id}
                  className={`flex items-center justify-between p-3 rounded-lg border transition-colors ${
                    isSelected
                      ? 'bg-primary/5 border-primary/40 dark:bg-primary/10'
                      : 'bg-slate-50 dark:bg-white/[0.02] border-slate-100 dark:border-border-dark'
                  }`}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    {ap.status === 'pending' && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(ap.id)}
                        aria-label={`Selecionar ${ap.name}`}
                        className="rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{ap.name}</p>
                        {getStatusBadge(ap)}
                        {isPersonalExpenseCategory(ap.category) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/80 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                            Pessoal
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {formatDate(ap.due_date)} · {ap.category} · Competência {ap.competence_month}/{ap.competence_year}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      R$ {ap.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </span>
                    {ap.status === 'pending' && (
                      <>
                        <button onClick={() => openPayModal(ap)} className="bg-emerald-500 hover:bg-emerald-600 text-white px-2 py-1 rounded text-[10px] font-bold transition-colors" title="Dar baixa">
                          BAIXAR
                        </button>
                        <button onClick={() => openEditAPModal(ap)} className="text-slate-400 hover:text-primary p-1" title="Editar">
                          <span className="material-symbols-outlined text-sm">edit</span>
                        </button>
                        <button onClick={() => handleCancel(ap.id)} className="text-slate-400 hover:text-red-500 p-1" title="Cancelar">
                          <span className="material-symbols-outlined text-sm">cancel</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Floating / Sticky Batch Action Bar */}
          {activeTab === 'pending' && selectedIds.size > 0 && (
            <div className="sticky bottom-3 z-20 mt-3 p-3 rounded-xl bg-slate-900 dark:bg-slate-800 text-white shadow-xl border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <span className="material-symbols-outlined text-emerald-400 text-base">checklist</span>
                <span>
                  {selectedIds.size} conta(s) selecionada(s) • Total R${' '}
                  {selectedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-white/10 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBatchPayForm({
                      paid_at: businessDateInTimeZone(),
                      payment_method: 'PIX',
                    });
                    setIsBatchPayModalOpen(true);
                  }}
                  className="flex-1 sm:flex-initial bg-emerald-500 hover:bg-emerald-600 text-white px-4 py-1.5 rounded-lg text-xs font-bold transition-colors"
                >
                  Dar Baixa em Lote
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Comparativo Mensal — exibido apenas quando houver base para comparar */}
      {(monthlyComparison.currentOperationalTotal > 0 ||
        monthlyComparison.previousOperationalTotal > 0 ||
        monthlyComparison.currentPersonalTotal > 0) && (
        <MonthlyComparisonCard
          currentMonthLabel={currentMonthLabel}
          previousMonthLabel={previousMonthLabel}
          comparison={monthlyComparison}
          loading={loadingComparison}
        />
      )}

      {/* Recurring Bill Modal */}
      <Modal
        isOpen={isRecurringModalOpen}
        onClose={() => { setIsRecurringModalOpen(false); setEditingBill(null); }}
        title={editingBill ? 'Editar Recorrência' : 'Nova Recorrência'}
        maxWidth="md"
      >
        <form onSubmit={editingBill ? handleEditRecurringBill : handleCreateRecurringBill} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Nome</label>
            <input
              type="text"
              required
              placeholder="Ex: Aluguel"
              value={billForm.name}
              onChange={(e) => setBillForm({ ...billForm, name: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="0.00"
                value={billForm.amount}
                onChange={(e) => setBillForm({ ...billForm, amount: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Dia de Vencimento</label>
              <input
                type="number"
                min="1"
                max="31"
                required
                value={billForm.due_day}
                onChange={(e) => setBillForm({ ...billForm, due_day: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Categoria</label>
            <select
              value={billForm.category}
              onChange={(e) => setBillForm({ ...billForm, category: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white outline-none"
            >
              <option value="Infraestrutura">Infraestrutura</option>
              <option value="Utilidades">Utilidades</option>
              <option value="Estoque">Estoque</option>
              <option value="Manutenção">Manutenção</option>
              <option value="Marketing">Marketing</option>
              <option value="Pessoal">Pessoal</option>
              <option value="Impostos">Impostos</option>
              <option value="Outros">Outros</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Observações</label>
            <textarea
              value={billForm.notes}
              onChange={(e) => setBillForm({ ...billForm, notes: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              rows={2}
            />
          </div>
          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => { setIsRecurringModalOpen(false); setEditingBill(null); }}
              className="flex-1 py-3 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isRecurringSubmitting}
              data-testid="recurring-submit"
              className="flex-1 py-3 rounded-lg text-sm font-bold text-night bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isRecurringSubmitting ? 'Criando...' : editingBill ? 'Atualizar' : 'Criar Recorrência'}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-time AP Modal */}
      <Modal
        isOpen={isOneTimeModalOpen}
              onClose={() => { setIsOneTimeModalOpen(false); setEditingAP(null); setIdempotencyKey(null); }}
        title={editingAP ? 'Editar Conta' : 'Nova Conta Avulsa'}
        maxWidth="md"
      >
        <form onSubmit={editingAP ? handleEditAP : handleCreateOneTimeAP} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Nome</label>
            <input
              type="text"
              required
              placeholder="Ex: Compra de Material"
              value={apForm.name}
              onChange={(e) => setApForm({ ...apForm, name: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                required
                placeholder="0.00"
                value={apForm.amount}
                onChange={(e) => setApForm({ ...apForm, amount: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Data de Vencimento</label>
              <input
                type="date"
                required
                value={apForm.due_date}
                onChange={(e) => setApForm({ ...apForm, due_date: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Categoria</label>
            <select
              value={apForm.category}
              onChange={(e) => setApForm({ ...apForm, category: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white outline-none"
            >
              <option value="Infraestrutura">Infraestrutura</option>
              <option value="Utilidades">Utilidades</option>
              <option value="Estoque">Estoque</option>
              <option value="Manutenção">Manutenção</option>
              <option value="Marketing">Marketing</option>
              <option value="Pessoal">Pessoal</option>
              <option value="Impostos">Impostos</option>
              <option value="Outros">Outros</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Observações</label>
            <textarea
              value={apForm.notes}
              onChange={(e) => setApForm({ ...apForm, notes: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              rows={2}
            />
          </div>
          <div className="pt-4 flex gap-3">
            <button
              type="button"
              onClick={() => { setIsOneTimeModalOpen(false); setEditingAP(null); setIdempotencyKey(null); }}
              className="flex-1 py-3 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 py-3 rounded-lg text-sm font-bold text-night bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? 'Criando...' : editingAP ? 'Atualizar' : 'Criar Conta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Pay Modal */}
      <Modal
        isOpen={isPayModalOpen}
        onClose={() => { if (!isPaying) { setIsPayModalOpen(false); setPayingAP(null); } }}
        title="Confirmar Pagamento"
        maxWidth="sm"
      >
        {payingAP && (
          <form onSubmit={handleConfirmPay} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/10">
              <p className="text-xs text-slate-500 uppercase font-bold">Despesa</p>
              <p className="text-base font-bold text-slate-900 dark:text-white mt-0.5">{payingAP.name}</p>
              <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-200/60 dark:border-white/10">
                <span className="text-xs text-slate-500">Valor a liquidar</span>
                <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  R$ {payingAP.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Data do Pagamento</label>
              <input
                type="date"
                required
                value={payForm.paid_at}
                onChange={(e) => setPayForm({ ...payForm, paid_at: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Forma de Pagamento</label>
              <select
                value={payForm.payment_method}
                onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="Dinheiro">Dinheiro (Caixa Físico)</option>
                <option value="PIX">PIX</option>
                <option value="Cartão de Débito">Cartão de Débito</option>
                <option value="Cartão de Crédito">Cartão de Crédito</option>
                <option value="Boleto">Boleto Bancário</option>
                <option value="Transferência">Transferência / TED</option>
                <option value="Outro">Outro</option>
              </select>
            </div>

            {payForm.payment_method === 'Dinheiro' && (
              <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg text-xs text-amber-700 dark:text-amber-400 flex items-start gap-2">
                <span className="material-symbols-outlined text-sm mt-0.5">info</span>
                <span>Esta despesa será registrada como saída no <strong>Fechamento de Caixa Físico</strong> da data informada.</span>
              </div>
            )}

            <div className="pt-2 flex gap-3">
              <button
                type="button"
                disabled={isPaying}
                onClick={() => { setIsPayModalOpen(false); setPayingAP(null); }}
                className="flex-1 py-3 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isPaying}
                className="flex-1 py-3 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPaying ? 'Processando...' : 'Confirmar Baixa'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Batch Pay Modal */}
      <Modal
        isOpen={isBatchPayModalOpen}
        onClose={() => { if (!isBatchPaying) setIsBatchPayModalOpen(false); }}
        title={`Baixa em Lote (${selectedIds.size} conta(s))`}
        maxWidth="sm"
      >
        <form onSubmit={handleConfirmBatchPay} className="space-y-4">
          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-white/[0.03] border border-slate-100 dark:border-white/10">
            <p className="text-xs text-slate-500 uppercase font-bold">Resumo da Seleção</p>
            <div className="flex items-center justify-between mt-2">
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {selectedIds.size} conta(s) selecionada(s)
              </span>
              <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                R$ {selectedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
              Data do Pagamento
            </label>
            <input
              type="date"
              required
              value={batchPayForm.paid_at}
              onChange={(e) => setBatchPayForm({ ...batchPayForm, paid_at: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
              Forma de Pagamento
            </label>
            <select
              value={batchPayForm.payment_method}
              onChange={(e) => setBatchPayForm({ ...batchPayForm, payment_method: e.target.value })}
              className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white outline-none"
            >
              <option value="PIX">PIX</option>
              <option value="Transferência">Transferência / TED</option>
              <option value="Boleto">Boleto Bancário</option>
              <option value="Cartão de Débito">Cartão de Débito</option>
              <option value="Cartão de Crédito">Cartão de Crédito</option>
              <option value="Dinheiro">Dinheiro (Caixa Físico)</option>
              <option value="Outro">Outro</option>
            </select>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              disabled={isBatchPaying}
              onClick={() => setIsBatchPayModalOpen(false)}
              className="flex-1 py-3 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isBatchPaying}
              className="flex-1 py-3 rounded-lg text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isBatchPaying ? 'Processando lote...' : 'Confirmar Baixa em Lote'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bank Reconciliation Modal */}
      <SimpleBankReconciliationModal
        isOpen={isReconcileModalOpen}
        onClose={() => setIsReconcileModalOpen(false)}
        pendingPayables={accountsPayable.filter((ap) => ap.status === 'pending')}
        onPayPayable={payAccountPayable}
        onCreateExpenseTransaction={
          onCreateExpenseTransaction ??
          (async (input) => {
            await createOneTimeAccountPayable({
              name: input.description,
              amount: input.amount,
              due_date: input.date,
              category: input.category,
              idempotency_key: crypto.randomUUID(),
            });
          })
        }
        onNotify={(message, type) => setToast({ message, type })}
        onReconciled={onReconciled}
      />
    </div>
  );
};

export default AccountsPayableWidget;
