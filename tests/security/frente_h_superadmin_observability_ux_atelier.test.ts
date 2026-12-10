import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCommandPaletteItems } from '../../components/CommandPalette';

const ROOT = process.cwd();

describe('Frente H — SuperAdmin, Observability, UX & Atelier Tech', () => {
  it('should_not_mutate_alertHistory_in_place_and_refresh_on_resolve_in_Observability', () => {
    const obsSrc = fs.readFileSync(path.join(ROOT, 'pages/Observability.tsx'), 'utf8');
    expect(obsSrc).toContain('{[...alertHistory].reverse().map((alert, i) => (');
    expect(obsSrc).not.toContain('{alertHistory.reverse().map(');
    expect(obsSrc).toContain('alerts.resolve(alert.rule.name);');
  });

  it('should_handle_hashrouter_footer_anchors_in_Landing', () => {
    const landingSrc = fs.readFileSync(path.join(ROOT, 'pages/Landing.tsx'), 'utf8');
    expect(landingSrc).toContain("onClick={(e) => handleNavClick(e, '#conteudo', 'SISTEMA')}");
    expect(landingSrc).toContain("onClick={(e) => handleNavClick(e, '#planos', 'PLANOS')}");
  });

  it('should_fix_utf8_mojibake_in_OfflineSync_and_sky_color_in_DashboardHeader', () => {
    const offlineSrc = fs.readFileSync(path.join(ROOT, 'pages/OfflineSync.tsx'), 'utf8');
    expect(offlineSrc).not.toContain('NÃ£o');
    expect(offlineSrc).toContain('Não foi possível carregar pendências offline.');
    expect(offlineSrc).toContain('Não foi possível atualizar o cache offline.');

    const headerSrc = fs.readFileSync(
      path.join(ROOT, 'components/dashboard/DashboardHeader.tsx'),
      'utf8',
    );
    expect(headerSrc).not.toContain('text-sky-500');
  });

  it('should_limit_and_order_desc_usage_logs_in_biService', () => {
    const biSrc = fs.readFileSync(path.join(ROOT, 'services/biService.ts'), 'utf8');
    expect(biSrc).toContain(".limit(500)");
    expect(biSrc).toContain('data: [...usageLogsRes.data].reverse()');
  });

  it('should_index_operations_orders_suppliers_categories_and_smart_return_in_CommandPalette', () => {
    const managerItems = buildCommandPaletteItems('demo', { accessRole: 'manager', appSlug: 'barber' });
    const paths = new Set(managerItems.map((i) => i.path));
    expect(paths.has('/operations')).toBe(true);
    expect(paths.has('/orders')).toBe(true);
    expect(paths.has('/suppliers')).toBe(true);
    expect(paths.has('/categories')).toBe(true);
    expect(paths.has('/smart-return')).toBe(true);

    const barberItems = buildCommandPaletteItems('demo', { accessRole: 'barber', appSlug: 'barber' });
    const barberPaths = new Set(barberItems.map((i) => i.path));
    expect(barberPaths.has('/operations')).toBe(false);
    expect(barberPaths.has('/orders')).toBe(false);
    expect(barberPaths.has('/smart-return')).toBe(false);
  });
});
