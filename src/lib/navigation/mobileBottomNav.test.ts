import { describe, it, expect } from 'vitest';
import { getMobileBottomNavConfig } from './mobileBottomNav';

describe('src/lib/navigation/mobileBottomNav', () => {
  it('should_return_full_6_slot_bar_for_manager_and_superadmin', () => {
    for (const role of ['manager', 'superadmin'] as const) {
      const cfg = getMobileBottomNavConfig({
        accessRole: role,
        canAccessSuperAdmin: role === 'superadmin',
        appSlug: 'barber',
      });

      expect(cfg.hasQuickAdd).toBe(true);
      expect(cfg.leftItems.map((i) => i.label)).toEqual(['Agenda', 'Checkout']);
      expect(cfg.rightItems.map((i) => i.label)).toEqual(['Financeiro', 'Relatórios', 'Menu']);
      expect(cfg.totalSlots).toBe(6);
    }
  });

  it('should_respect_rbac_for_receptionist_omitting_manager_only_routes', () => {
    const cfg = getMobileBottomNavConfig({
      accessRole: 'receptionist',
      canAccessSuperAdmin: false,
      appSlug: 'barber',
    });

    expect(cfg.hasQuickAdd).toBe(true);
    expect(cfg.leftItems.map((i) => i.label)).toEqual(['Agenda', 'Checkout']);
    expect(cfg.rightItems.map((i) => i.label)).toEqual(['Menu']);
    expect(cfg.totalSlots).toBe(4);
  });

  it('should_return_agenda_comandas_menu_without_quick_add_for_barber', () => {
    const cfg = getMobileBottomNavConfig({
      accessRole: 'barber',
      canAccessSuperAdmin: false,
      appSlug: 'barber',
    });

    expect(cfg.hasQuickAdd).toBe(false);
    expect(cfg.leftItems.map((i) => i.label)).toEqual(['Agenda', 'Comandas', 'Menu']);
    expect(cfg.rightItems).toEqual([]);
    expect(cfg.totalSlots).toBe(3);
  });
});
