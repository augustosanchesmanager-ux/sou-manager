import React, { useMemo } from 'react';
import type { PaymentTerminalWithRates, TerminalRateMethod } from '../../domain/paymentTerminal/types';
import { computePaymentFeeSnapshot, resolvePaymentTerms } from '../../domain/paymentTerminal/paymentTerms';

export type CheckoutTerminalMethod = 'credit' | 'debit' | 'credit_installment' | 'pix' | 'payment_link';

interface PaymentTerminalSelectorProps {
  terminals: PaymentTerminalWithRates[];
  selectedTerminalId: string | null;
  onSelectTerminal: (terminalId: string | null) => void;
  method: CheckoutTerminalMethod;
  amount: number;
  className?: string;
}

const toRateMethod = (method: CheckoutTerminalMethod): TerminalRateMethod => {
  if (method === 'credit') return 'credit_sight';
  return method;
};

export const PaymentTerminalSelector: React.FC<PaymentTerminalSelectorProps> = ({
  terminals,
  selectedTerminalId,
  onSelectTerminal,
  method,
  amount,
  className = '',
}) => {
  // Se não houver maquininhas cadastradas, degradação graciosa para PDV Simples
  if (!terminals || terminals.length === 0) {
    return null;
  }

  const rateMethod = toRateMethod(method);

  const selectedTerminal = useMemo(() => {
    return terminals.find((t) => t.id === selectedTerminalId) || null;
  }, [terminals, selectedTerminalId]);

  const feeSnapshot = useMemo(() => {
    if (!selectedTerminal) return null;
    const terms = resolvePaymentTerms(selectedTerminal, rateMethod);
    return computePaymentFeeSnapshot(amount, terms, new Date());
  }, [selectedTerminal, rateMethod, amount]);

  return (
    <div className={`mt-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200 dark:border-border-dark animate-fade-in ${className}`}>
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-primary text-base">point_of_sale</span>
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Maquininha de Cartão
          </span>
        </div>
        {selectedTerminalId && (
          <button
            type="button"
            onClick={() => onSelectTerminal(null)}
            className="text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 font-bold"
          >
            Sem maquininha
          </button>
        )}
      </div>

      {/* Chips largos para seleção rápida em 1 clique */}
      <div className="flex flex-wrap gap-2">
        {terminals.map((terminal) => {
          const isSelected = selectedTerminalId === terminal.id;
          const terms = resolvePaymentTerms(terminal, rateMethod);

          return (
            <button
              key={terminal.id}
              type="button"
              onClick={() => onSelectTerminal(terminal.id)}
              className={`flex-1 min-w-[120px] p-2.5 rounded-xl border text-left transition-all flex flex-col gap-1 ${
                isSelected
                  ? 'bg-primary text-night border-primary shadow-sm shadow-primary/20'
                  : 'bg-white dark:bg-card-dark border-slate-200 dark:border-border-dark text-slate-700 dark:text-slate-200 hover:border-primary/50'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold truncate">{terminal.name}</span>
                <span
                  className={`text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider ${
                    isSelected
                      ? 'bg-black/15 text-night'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {terminal.acquirer}
                </span>
              </div>

              <div
                className={`text-[10px] font-medium ${
                  isSelected ? 'text-night/80' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Taxa {terms.feePercent}% (D+{terms.settlementDays})
              </div>
            </button>
          );
        })}
      </div>

      {/* Snapshot informativo de cálculo de taxas e líquido previsto */}
      {selectedTerminal && feeSnapshot && (
        <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-500 dark:text-slate-400">
            <span>Taxa ({feeSnapshot.feePercent}% · D+{feeSnapshot.settlementDays}): </span>
            <span className={`font-bold ${feeSnapshot.feeAmount > 0 ? 'text-rose-500' : 'text-slate-600 dark:text-slate-300'}`}>
              {feeSnapshot.feeAmount > 0
                ? `-${feeSnapshot.feeAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                : 'R$ 0,00'}
            </span>
          </div>
          <div className="text-right">
            <span className="text-slate-500 dark:text-slate-400">Líquido previsto: </span>
            <span className="font-bold text-emerald-600 dark:text-emerald-400">
              {feeSnapshot.netAmount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
