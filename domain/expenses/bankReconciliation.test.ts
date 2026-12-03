import { describe, expect, it } from 'vitest';
import { AccountPayableWithOverdue } from '@/domain/accountsPayable/types';
import {
  matchBankEntriesToPayables,
  parseBankStatementFile,
  parseCsvStatement,
  parseLocalizedAmount,
  parseOfxStatement,
} from './bankReconciliation';

function makePayable(overrides: Partial<AccountPayableWithOverdue> = {}): AccountPayableWithOverdue {
  return {
    id: 'ap-1',
    tenant_id: 'tenant-1',
    recurring_bill_id: null,
    name: 'Aluguel Barbearia',
    amount: 2500,
    due_date: '2026-11-10',
    competence_month: 11,
    competence_year: 2026,
    category: 'Infraestrutura',
    status: 'pending',
    paid_at: null,
    cancelled_at: null,
    cancelled_by: null,
    paid_by: null,
    transaction_id: null,
    created_by: null,
    notes: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    is_overdue: false,
    ...overrides,
  };
}

describe('bankReconciliation', () => {
  it('should_parse_localized_amounts_from_br_and_us_formats', () => {
    expect(parseLocalizedAmount('-1.234,56')).toBe(-1234.56);
    expect(parseLocalizedAmount('R$ -150,00')).toBe(-150);
    expect(parseLocalizedAmount('-150.00')).toBe(-150);
    expect(parseLocalizedAmount('(89,90)')).toBe(-89.9);
    expect(parseLocalizedAmount('2500')).toBe(2500);
  });

  it('should_parse_ofx_debits_and_ignore_credits_with_fallback_key', () => {
    const ofx = `
      <OFX>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20261110120000
            <TRNAMT>-2500.00
            <FITID>FIT-001
            <MEMO>PGTO ALUGUEL
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>CREDIT
            <DTPOSTED>20261110120000
            <TRNAMT>500.00
            <FITID>FIT-002
            <MEMO>PIX RECEBIDO
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT
            <DTPOSTED>20261112
            <TRNAMT>-120,50
            <MEMO>CONTA ENERGIA
          </STMTTRN>
        </BANKTRANLIST>
      </OFX>
    `;

    const parsed = parseOfxStatement(ofx);
    expect(parsed.format).toBe('ofx');
    expect(parsed.ignoredCreditsCount).toBe(1);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0]).toMatchObject({
      externalKey: 'ofx:FIT-001',
      postedAt: '2026-11-10',
      amount: 2500,
      description: 'PGTO ALUGUEL',
    });
    expect(parsed.entries[1]).toMatchObject({
      postedAt: '2026-11-12',
      amount: 120.5,
      description: 'CONTA ENERGIA',
    });
    expect(parsed.entries[1].externalKey).toMatch(/^ofx-2026-11-12-12050-0-/);
  });

  it('should_parse_br_csv_with_bom_semicolon_and_duplicate_same_day_rows', () => {
    const csv =
      '\uFEFFData;Descrição;Valor\n' +
      '10/11/2026;Compra Insumos;-150,00\n' +
      '10/11/2026;Compra Insumos;-150,00\n' +
      '11/11/2026;Recebimento Cliente;300,00\n';

    const parsed = parseCsvStatement(csv);
    expect(parsed.format).toBe('csv');
    expect(parsed.ignoredCreditsCount).toBe(1);
    expect(parsed.entries).toHaveLength(2);
    expect(parsed.entries[0].amount).toBe(150);
    expect(parsed.entries[0].postedAt).toBe('2026-11-10');
    expect(parsed.entries[0].externalKey).not.toBe(parsed.entries[1].externalKey);
  });

  it('should_auto_detect_format_and_match_pending_payable_within_3_days', () => {
    const csv = 'Data,Descrição,Valor\n2026-11-12,TED ALUGUEL BARBEARIA,-2500.00\n';
    const parsed = parseBankStatementFile('extrato.csv', csv);
    const payables = [makePayable({ id: 'ap-rent', due_date: '2026-11-10', amount: 2500 })];

    const matched = matchBankEntriesToPayables(parsed.entries, payables);
    expect(matched).toHaveLength(1);
    expect(matched[0].status).toBe('suggested');
    expect(matched[0].suggestion?.payable.id).toBe('ap-rent');
    expect(matched[0].suggestion?.dateDiffDays).toBe(2);
  });

  it('should_not_double_match_same_payable_to_two_identical_entries', () => {
    const csv =
      'Data;Descrição;Valor\n' +
      '10/11/2026;PGTO FORNECEDOR;-150,00\n' +
      '10/11/2026;PGTO FORNECEDOR;-150,00\n';
    const parsed = parseCsvStatement(csv);
    const payables = [makePayable({ id: 'ap-only-one', name: 'Fornecedor', amount: 150, due_date: '2026-11-10' })];

    const matched = matchBankEntriesToPayables(parsed.entries, payables);
    expect(matched[0].status).toBe('suggested');
    expect(matched[1].status).toBe('unmatched');
  });

  it('should_mark_already_reconciled_keys_without_suggesting_duplicate_action', () => {
    const parsed = parseOfxStatement(
      '<OFX><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261110<TRNAMT>-2500.00<FITID>DUP-1<MEMO>ALUGUEL</STMTTRN></OFX>'
    );
    const payables = [makePayable({ id: 'ap-rent', amount: 2500, due_date: '2026-11-10' })];
    const matched = matchBankEntriesToPayables(
      parsed.entries,
      payables,
      new Set(['ofx:DUP-1'])
    );

    expect(matched[0].status).toBe('already_reconciled');
    expect(matched[0].suggestion).toBeNull();
  });
});
