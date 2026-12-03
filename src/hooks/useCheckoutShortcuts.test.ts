import { describe, it, expect } from 'vitest';
import { resolveCheckoutShortcutAction } from './useCheckoutShortcuts';

describe('src/hooks/useCheckoutShortcuts', () => {
  it('should_map_alt_1_through_6_and_alt_m_and_f2_when_not_in_input', () => {
    expect(resolveCheckoutShortcutAction({ key: '1', altKey: true })).toEqual({ type: 'select_method', method: 'cash' });
    expect(resolveCheckoutShortcutAction({ key: '2', altKey: true })).toEqual({ type: 'select_method', method: 'pix' });
    expect(resolveCheckoutShortcutAction({ key: '3', altKey: true })).toEqual({ type: 'select_method', method: 'debit' });
    expect(resolveCheckoutShortcutAction({ key: '4', altKey: true })).toEqual({ type: 'select_method', method: 'credit' });
    expect(resolveCheckoutShortcutAction({ key: '5', altKey: true })).toEqual({ type: 'select_method', method: 'credit_installment' });
    expect(resolveCheckoutShortcutAction({ key: '6', altKey: true })).toEqual({ type: 'select_method', method: 'payment_link' });
    expect(resolveCheckoutShortcutAction({ key: 'm', altKey: true })).toEqual({ type: 'cycle_terminal' });
    expect(resolveCheckoutShortcutAction({ key: 'F2' })).toEqual({ type: 'focus_client_search' });
    expect(resolveCheckoutShortcutAction({ key: '/', altKey: true })).toEqual({ type: 'toggle_help' });
  });

  it('should_block_shortcuts_inside_editable_fields_except_escape_and_ctrl_enter', () => {
    const inputTarget = { tagName: 'INPUT' };
    const textareaTarget = { tagName: 'TEXTAREA' };
    const editableTarget = { tagName: 'DIV', isContentEditable: true };

    expect(resolveCheckoutShortcutAction({ key: '1', altKey: true, target: inputTarget })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'm', altKey: true, target: textareaTarget })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'F2', target: editableTarget })).toBeNull();

    expect(resolveCheckoutShortcutAction({ key: 'Escape', target: inputTarget })).toEqual({ type: 'escape' });
    expect(resolveCheckoutShortcutAction({ key: 'Enter', ctrlKey: true, target: inputTarget })).toEqual({ type: 'confirm_payment' });
    expect(resolveCheckoutShortcutAction({ key: 'Enter', metaKey: true, target: textareaTarget })).toEqual({ type: 'confirm_payment' });
  });

  it('should_never_intercept_global_ctrl_k_or_browser_reserved_keys', () => {
    expect(resolveCheckoutShortcutAction({ key: 'k', ctrlKey: true })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'k', metaKey: true })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'w', ctrlKey: true })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'p', ctrlKey: true })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'F5' })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'F11' })).toBeNull();
    expect(resolveCheckoutShortcutAction({ key: 'F12' })).toBeNull();
  });
});
