import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

describe('Frente J — Refino de UX & Cadastros', () => {
  it('should_wire_filteredSearchKeys_through_AccessControl_ProfileColumn_and_ModuleSection', () => {
    const accessSrc = fs.readFileSync(path.join(ROOT, 'pages/AccessControl.tsx'), 'utf8');
    expect(accessSrc).toContain('searchKeys={filteredSearchKeys}');

    const colSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/access-control/ProfileColumn.tsx'),
      'utf8',
    );
    expect(colSrc).toContain('searchKeys?: string[] | null;');
    expect(colSrc).toContain('searchKeys={searchKeys}');

    const modSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/access-control/ModuleSection.tsx'),
      'utf8',
    );
    expect(modSrc).toContain('(!searchKeys || searchKeys.includes(p.key))');
  });

  it('should_apply_financial_and_blockedState_filters_and_reset_all_pages_in_SuperAdmin', () => {
    const saSrc = fs.readFileSync(path.join(ROOT, 'pages/SuperAdmin.tsx'), 'utf8');
    expect(saSrc).toContain('const matchesFinancial = (tenantId: string) =>');
    expect(saSrc).toContain('const matchesBlocked = (row: CompanyRow) =>');
    expect(saSrc).toContain('setAuditPage(1);');
    expect(saSrc).toContain('setEnterpriseAuditPage(1);');
    expect(saSrc).toContain('setExportPage(1);');
  });

  it('should_preserve_decimal_commission_rates_in_Team_and_bounds_in_Services', () => {
    const teamSrc = fs.readFileSync(path.join(ROOT, 'pages/Team.tsx'), 'utf8');
    expect(teamSrc).toContain('const parseCommissionRate = (raw: string): number =>');
    expect(teamSrc).toContain('commission_rate: parseCommissionRate(form.commission_rate)');

    const servicesSrc = fs.readFileSync(path.join(ROOT, 'pages/Services.tsx'), 'utf8');
    expect(servicesSrc).toContain('type="number" min="0" step="0.01"');
    expect(servicesSrc).toContain('type="number" min="1" required value={form.duration}');
  });

  it('should_fix_empty_table_cell_layout_and_typo_in_Orders', () => {
    const ordersSrc = fs.readFileSync(path.join(ROOT, 'pages/Orders.tsx'), 'utf8');
    expect(ordersSrc).not.toContain('CONTÊ:');
    expect(ordersSrc).toContain('CONTATO:');
    expect(ordersSrc).not.toContain('colSpan={6} className="px-6 py-12 text-center text-slate-500 flex');
  });
});
