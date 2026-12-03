import { useEffect } from 'react';

export type CheckoutPaymentShortcutMethod =
  | 'cash'
  | 'pix'
  | 'debit'
  | 'credit'
  | 'credit_installment'
  | 'payment_link';

export type CheckoutShortcutAction =
  | { type: 'select_method'; method: CheckoutPaymentShortcutMethod }
  | { type: 'cycle_terminal' }
  | { type: 'focus_client_search' }
  | { type: 'confirm_payment' }
  | { type: 'escape' }
  | { type: 'toggle_help' };

export interface CheckoutShortcutDefinition {
  combo: string;
  label: string;
  description: string;
}

export const CHECKOUT_SHORTCUTS: CheckoutShortcutDefinition[] = [
  { combo: 'Alt+1', label: 'Dinheiro', description: 'Selecionar pagamento em Dinheiro' },
  { combo: 'Alt+2', label: 'Pix', description: 'Selecionar pagamento via Pix' },
  { combo: 'Alt+3', label: 'Débito', description: 'Selecionar Cartão de Débito' },
  { combo: 'Alt+4', label: 'Crédito à Vista', description: 'Selecionar Crédito à Vista' },
  { combo: 'Alt+5', label: 'Crédito Parcelado', description: 'Selecionar Crédito Parcelado' },
  { combo: 'Alt+6', label: 'Link de Pagto', description: 'Selecionar Link de Pagamento' },
  { combo: 'Alt+M', label: 'Maquininha', description: 'Alternar maquininha ativa' },
  { combo: 'F2', label: 'Buscar Cliente', description: 'Focar busca de cliente no Checkout' },
  { combo: 'Ctrl+Enter', label: 'Confirmar', description: 'Confirmar e fechar pagamento' },
  { combo: 'Esc', label: 'Fechar', description: 'Fechar modal ou cola de atalhos ativa' },
  { combo: 'Alt+/', label: 'Atalhos', description: 'Abrir ou fechar cola rápida de atalhos' },
];

export interface KeyboardEventLike {
  key: string;
  code?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  target?: {
    tagName?: string;
    isContentEditable?: boolean;
  } | null;
}

const RESERVED_BROWSER_KEYS = new Set(['F5', 'F11', 'F12']);

const isEditableTarget = (target: KeyboardEventLike['target']): boolean => {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = String(target.tagName || '').toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
};

/**
 * Pure resolver for Checkout keyboard shortcuts.
 * - Never intercepts global Ctrl/Cmd+K, Ctrl/Cmd+W, Ctrl/Cmd+P, F5, F11, F12.
 * - Blocks shortcuts when focus is inside an editable field, except Esc and Ctrl/Cmd+Enter.
 */
export function resolveCheckoutShortcutAction(
  event: KeyboardEventLike,
): CheckoutShortcutAction | null {
  const key = String(event.key || '');
  const lowerKey = key.toLowerCase();
  const hasCtrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  const hasAlt = Boolean(event.altKey);

  // Never hijack browser or global CommandPalette shortcuts
  if (RESERVED_BROWSER_KEYS.has(key)) return null;
  if (hasCtrlOrMeta && (lowerKey === 'k' || lowerKey === 'w' || lowerKey === 'p')) {
    return null;
  }

  // Always allow Escape and Ctrl/Cmd+Enter even inside inputs
  if (key === 'Escape') {
    return { type: 'escape' };
  }
  if (hasCtrlOrMeta && key === 'Enter') {
    return { type: 'confirm_payment' };
  }

  // Block remaining shortcuts when typing inside inputs/textareas/selects
  if (isEditableTarget(event.target)) {
    return null;
  }

  if (key === 'F2' && !hasCtrlOrMeta && !hasAlt) {
    return { type: 'focus_client_search' };
  }

  if (hasAlt && !hasCtrlOrMeta) {
    if (key === '1' || event.code === 'Digit1') return { type: 'select_method', method: 'cash' };
    if (key === '2' || event.code === 'Digit2') return { type: 'select_method', method: 'pix' };
    if (key === '3' || event.code === 'Digit3') return { type: 'select_method', method: 'debit' };
    if (key === '4' || event.code === 'Digit4') return { type: 'select_method', method: 'credit' };
    if (key === '5' || event.code === 'Digit5') return { type: 'select_method', method: 'credit_installment' };
    if (key === '6' || event.code === 'Digit6') return { type: 'select_method', method: 'payment_link' };
    if (lowerKey === 'm') return { type: 'cycle_terminal' };
    if (key === '/' || key === '?' || event.code === 'Slash') return { type: 'toggle_help' };
  }

  return null;
}

export interface UseCheckoutShortcutsHandlers {
  enabled?: boolean;
  onSelectMethod: (method: CheckoutPaymentShortcutMethod) => void;
  onCycleTerminal: () => void;
  onFocusClientSearch: () => void;
  onConfirmPayment: () => void;
  onEscape: () => void;
  onToggleHelp: () => void;
}

export function useCheckoutShortcuts(handlers: UseCheckoutShortcutsHandlers): void {
  const {
    enabled = true,
    onSelectMethod,
    onCycleTerminal,
    onFocusClientSearch,
    onConfirmPayment,
    onEscape,
    onToggleHelp,
  } = handlers;

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const action = resolveCheckoutShortcutAction({
        key: e.key,
        code: e.code,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        shiftKey: e.shiftKey,
        target: e.target as KeyboardEventLike['target'],
      });

      if (!action) return;

      e.preventDefault();
      switch (action.type) {
        case 'select_method':
          onSelectMethod(action.method);
          break;
        case 'cycle_terminal':
          onCycleTerminal();
          break;
        case 'focus_client_search':
          onFocusClientSearch();
          break;
        case 'confirm_payment':
          onConfirmPayment();
          break;
        case 'escape':
          onEscape();
          break;
        case 'toggle_help':
          onToggleHelp();
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    enabled,
    onSelectMethod,
    onCycleTerminal,
    onFocusClientSearch,
    onConfirmPayment,
    onEscape,
    onToggleHelp,
  ]);
}
