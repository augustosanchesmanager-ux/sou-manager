import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCommandPaletteItems } from '../../components/CommandPalette';

const ROOT = process.cwd();

describe('Frente D — Navegação, Role Guards & Atelier Tech', () => {
  it('should_include_kiosk_admin_in_Sidebar_and_CommandPalette_with_manager_guard', () => {
    const sidebarSrc = fs.readFileSync(path.join(ROOT, 'components/Sidebar.tsx'), 'utf8');
    expect(sidebarSrc).toContain("path: '/kiosk-admin'");

    const managerItems = buildCommandPaletteItems('demo', { accessRole: 'manager', appSlug: 'barber' });
    expect(managerItems.some((item) => item.path === '/kiosk-admin')).toBe(true);
    expect(managerItems.some((item) => item.path === '/goals')).toBe(true);
    expect(managerItems.some((item) => item.path === '/legal')).toBe(true);

    const barberItems = buildCommandPaletteItems('demo', { accessRole: 'barber', appSlug: 'barber' });
    expect(barberItems.some((item) => item.path === '/kiosk-admin')).toBe(false);
  });

  it('should_navigate_to_goals_from_Performance_and_provide_back_button_in_LegalCenter', () => {
    const perfSrc = fs.readFileSync(path.join(ROOT, 'pages/Performance.tsx'), 'utf8');
    expect(perfSrc).toContain("onManageGoals={() => navigate('/goals')}");

    const legalSrc = fs.readFileSync(path.join(ROOT, 'pages/LegalCenter.tsx'), 'utf8');
    expect(legalSrc).toContain('navigate(-1)');
    expect(legalSrc).toContain('Voltar');
  });

  it('should_guard_manager_actions_in_Layout_and_SupportWidget', () => {
    const layoutSrc = fs.readFileSync(path.join(ROOT, 'components/Layout.tsx'), 'utf8');
    expect(layoutSrc).toContain('const canManageSettings = isManagerAccessRole(accessRole);');

    const supportSrc = fs.readFileSync(path.join(ROOT, 'components/SupportWidget.tsx'), 'utf8');
    expect(supportSrc).toContain('const isManager = isManagerAccessRole(accessRole);');
    expect(supportSrc).toContain('rawFastActions.filter((action) => !action.managerOnly || isManager)');
  });

  it('should_not_use_forbidden_blue_indigo_purple_hex_in_ErrorBoundary_and_Kiosk', () => {
    const files = [
      'src/components/ErrorBoundary.tsx',
      'pages/KioskAdmin.tsx',
      'pages/kiosk/KioskThemeProvider.tsx',
      'pages/kiosk/KioskClientPage.tsx',
      'pages/kiosk/KioskPage.tsx',
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      expect(content, `${rel} must not contain #3b82f6`).not.toContain('#3b82f6');
      expect(content, `${rel} must not contain #6366f1`).not.toContain('#6366f1');
      expect(content, `${rel} must not contain #8b5cf6`).not.toContain('#8b5cf6');
    }
  });
});
