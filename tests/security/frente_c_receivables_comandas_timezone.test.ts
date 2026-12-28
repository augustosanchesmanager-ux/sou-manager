import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatDateOnlyPtBr } from '../../shared/dates/timezone';

const ROOT = process.cwd();

describe('Frente C — Contas a Receber, Comandas, Despesas & Timezone UTC-3', () => {
  it('should_format_date_only_strings_without_utc_minus_one_day_shift', () => {
    expect(formatDateOnlyPtBr('2026-12-09')).toBe('09/12/2026');
    expect(formatDateOnlyPtBr('2026-01-01')).toBe('01/01/2026');
    expect(formatDateOnlyPtBr('2026-12-09T01:30:00Z', 'America/Sao_Paulo')).toBe('08/12/2026');
    expect(formatDateOnlyPtBr('2026-12-09T15:00:00Z', 'America/Sao_Paulo')).toBe('09/12/2026');
    expect(formatDateOnlyPtBr(null)).toBe('—');
    expect(formatDateOnlyPtBr('')).toBe('—');
    expect(formatDateOnlyPtBr('invalid-date')).toBe('—');
  });

  it('should_select_is_fiado_in_listOpenWithClients', () => {
    const repoSrc = fs.readFileSync(path.join(ROOT, 'domain/comanda/repository.ts'), 'utf8');
    const idx = repoSrc.indexOf('async listOpenWithClients(');
    expect(idx).toBeGreaterThan(-1);
    const slice = repoSrc.slice(idx, idx + 900);
    expect(slice).toContain('is_fiado');
    expect(slice).toContain('appointments(id, start_time)');
    expect(slice).not.toContain('appointments(id, start_time, date, time)');
  });

  it('should_unify_totals_open_with_remaining_amount_and_use_formatDateOnlyPtBr_in_AccountsReceivable', () => {
    const arSrc = fs.readFileSync(path.join(ROOT, 'pages/AccountsReceivable.tsx'), 'utf8');
    const helpersSrc = fs.readFileSync(path.join(ROOT, 'pages/AccountsReceivable/receivablesHelpers.ts'), 'utf8');
    expect(arSrc).toContain("import { formatDateOnlyPtBr } from '../shared/dates/timezone';");
    expect(arSrc).toContain('const alreadyPaid = paidByComandaId[c.id] || 0;');
    expect(arSrc).toContain('const clubSummary = computeClubReceivablesSummary(clubReceivables);');
    expect(helpersSrc).toContain('export const computeClubReceivablesSummary');
    expect(arSrc).toContain('formatDateOnlyPtBr(entry.dateValue)');
    expect(arSrc).toContain('formatDateOnlyPtBr(client.oldestDate)');
    expect(arSrc).toContain('formatDateOnlyPtBr(group.lastDate)');
  });

  it('should_multiply_quantity_in_Comandas_CSV_serviceValue_and_participantBase', () => {
    const comandasSrc = fs.readFileSync(path.join(ROOT, 'pages/Comandas.tsx'), 'utf8');
    expect(comandasSrc).toContain(
      'const serviceValue = services.reduce((sum, item) => sum + Number(item.unit_price || 0) * Number(item.quantity || 1), 0);',
    );
    expect(comandasSrc).toContain(
      'const itemGross = Number(item.unit_price || 0) * Number(item.quantity || 1);',
    );
  });

  it('should_render_visible_error_state_and_safe_dates_in_Expenses_and_Promotions', () => {
    const expensesSrc = fs.readFileSync(path.join(ROOT, 'pages/Expenses.tsx'), 'utf8');
    expect(expensesSrc).toContain('const [loadError, setLoadError] = useState<string | null>(null);');
    expect(expensesSrc).toContain('formatDateOnlyPtBr(expense.date)');
    expect(expensesSrc).toContain('Tentar novamente');

    const promosSrc = fs.readFileSync(path.join(ROOT, 'pages/Promotions.tsx'), 'utf8');
    expect(promosSrc).toContain('formatDateOnlyPtBr(promo.start_date)');
    expect(promosSrc).toContain('formatDateOnlyPtBr(promo.end_date)');
  });
});
