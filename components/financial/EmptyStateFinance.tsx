import React from 'react';
import { WalletCards } from 'lucide-react';

interface EmptyStateFinanceProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

const EmptyStateFinance: React.FC<EmptyStateFinanceProps> = ({ title, description, actionLabel, onAction }) => {
  return (
    <section className="rounded-xl border border-line dark:border-border-dark bg-card dark:bg-card-dark p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-center gap-4 min-w-0">
        <div className="size-10 shrink-0 rounded-xl border border-line dark:border-border-dark bg-cream dark:bg-surface-dark grid place-items-center text-ink-soft">
          <WalletCards size={18} />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-ink dark:text-white">{title}</h3>
          <p className="mt-0.5 text-xs text-ink-soft">{description}</p>
        </div>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="px-4 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-ink dark:text-white text-xs font-semibold hover:border-primary/40 transition-colors shrink-0"
        >
          {actionLabel}
        </button>
      )}
    </section>
  );
};

export default EmptyStateFinance;
