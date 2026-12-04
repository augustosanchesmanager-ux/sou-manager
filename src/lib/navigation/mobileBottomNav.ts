import type { AccessRole } from '../../../context/AuthContext';
import type { AppModuleSlug } from '../../../domain/shared/app';
import { isAppModuleEnabled } from '../apps/modules';

export interface BottomNavItemConfig {
  key: string;
  label: string;
  icon: string;
  path?: string;
  isAction?: boolean;
  isMenu?: boolean;
  module?: AppModuleSlug;
  requiresManager?: boolean;
}

export interface MobileBottomNavConfig {
  leftItems: BottomNavItemConfig[];
  hasQuickAdd: boolean;
  rightItems: BottomNavItemConfig[];
  totalSlots: number;
}

const isManagerRole = (accessRole: AccessRole, canAccessSuperAdmin: boolean): boolean =>
  canAccessSuperAdmin || accessRole === 'manager' || accessRole === 'superadmin';

/**
 * Resolves MobileBottomNav items strictly by user role and RBAC route permissions:
 * - Admin / Manager / Superadmin: Agenda | Checkout | + | Financeiro | Relatórios | Menu
 * - Receptionist: Agenda | Checkout | + | Menu (Financeiro & Relatórios are gated by ManagerRoute)
 * - Barber: Agenda | Comandas | Menu (no + quick-add button)
 */
export function getMobileBottomNavConfig(params: {
  accessRole: AccessRole;
  canAccessSuperAdmin: boolean;
  appSlug?: string | null;
}): MobileBottomNavConfig {
  const { accessRole, canAccessSuperAdmin, appSlug } = params;
  const manager = isManagerRole(accessRole, canAccessSuperAdmin);
  const isBarber = !manager && accessRole === 'barber';

  const filterByAccess = (items: BottomNavItemConfig[]): BottomNavItemConfig[] =>
    items.filter((item) => {
      if (item.requiresManager && !manager) return false;
      if (item.module && !isAppModuleEnabled(appSlug, item.module)) return false;
      return true;
    });

  if (isBarber) {
    const barberItems = filterByAccess([
      { key: 'agenda', label: 'Agenda', icon: 'calendar_month', path: '/schedule', module: 'schedule' },
      { key: 'orders', label: 'Comandas', icon: 'receipt_long', path: '/comandas', module: 'comandas' },
      { key: 'menu', label: 'Menu', icon: 'menu', isMenu: true },
    ]);

    return {
      leftItems: barberItems,
      hasQuickAdd: false,
      rightItems: [],
      totalSlots: barberItems.length,
    };
  }

  // Admin / Manager / Receptionist
  const leftItems = filterByAccess([
    { key: 'agenda', label: 'Agenda', icon: 'calendar_month', path: '/schedule', module: 'schedule' },
    { key: 'checkout', label: 'Checkout', icon: 'point_of_sale', path: '/checkout', module: 'checkout' },
  ]);

  const rightItems = filterByAccess([
    {
      key: 'finance',
      label: 'Financeiro',
      icon: 'account_balance_wallet',
      path: '/cashflow',
      module: 'cashflow',
      requiresManager: true,
    },
    {
      key: 'reports',
      label: 'Relatórios',
      icon: 'bar_chart',
      path: '/reports',
      module: 'reports',
      requiresManager: true,
    },
    { key: 'menu', label: 'Menu', icon: 'menu', isMenu: true },
  ]);

  const hasQuickAdd = true;
  const totalSlots = leftItems.length + (hasQuickAdd ? 1 : 0) + rightItems.length;

  return {
    leftItems,
    hasQuickAdd,
    rightItems,
    totalSlots,
  };
}
