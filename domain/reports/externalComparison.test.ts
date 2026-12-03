import { describe, expect, it } from 'vitest';
import {
  buildComparisonCsv,
  compareSystemVsExternal,
  parseExternalAmount,
  parseExternalDate,
  parseExternalScheduleInput,
  sanitizeCsvCell,
  toBrtDateKey,
  type SystemComparisonRecord,
} from './externalComparison';

function makeSystemRecord(
  overrides: Partial<SystemComparisonRecord> = {}
): SystemComparisonRecord {
  return {
    id: 'sys-1',
    date: '2026-11-15',
    clientName: 'João Silva',
    serviceName: 'Corte Masculino',
    barberId: 'barber-1',
    barberName: 'Heron',
    amount: 45,
    commissionAmount: 22.5,
    ...overrides,
  };
}

describe('externalComparison', () => {
  it('should_parse_csv_semicolon_and_comma_with_br_currency_and_dates', () => {
    const csvSemicolon =
      '\uFEFFData;Cliente;Serviço;Valor\n' +
      '15/11/2026;João Silva;Corte;R$ 1.250,50\n' +
      '16/11/2026;Pedro Lima;Barba;45,00\n';

    const resSemi = parseExternalScheduleInput(csvSemicolon, { referenceYear: 2026 });
    expect(resSemi.invalidRows).toHaveLength(0);
    expect(resSemi.records).toHaveLength(2);
    expect(resSemi.records[0]).toMatchObject({
      date: '2026-11-15',
      clientName: 'João Silva',
      serviceName: 'Corte',
      amount: 1250.5,
    });
    expect(resSemi.records[1]).toMatchObject({
      date: '2026-11-16',
      clientName: 'Pedro Lima',
      amount: 45,
    });

    const csvComma =
      'Date,Client,Service,Amount\n' +
      '2026-11-15,Carlos Souza,Combo,85.00\n';
    const resComma = parseExternalScheduleInput(csvComma, { referenceYear: 2026 });
    expect(resComma.invalidRows).toHaveLength(0);
    expect(resComma.records).toHaveLength(1);
    expect(resComma.records[0]).toMatchObject({
      date: '2026-11-15',
      clientName: 'Carlos Souza',
      serviceName: 'Combo',
      amount: 85,
    });
  });

  it('should_parse_tsv_pasted_from_excel_and_whatsapp_dash_lists', () => {
    const tsv =
      'Data\tCliente\tServiço\tValor\n' +
      '15/11\tLucas Mendes\tCorte Degradê\t50,00\n';
    const resTsv = parseExternalScheduleInput(tsv, { referenceYear: 2026 });
    expect(resTsv.records).toHaveLength(1);
    expect(resTsv.records[0]).toMatchObject({
      date: '2026-11-15',
      clientName: 'Lucas Mendes',
      serviceName: 'Corte Degradê',
      amount: 50,
    });

    const whatsapp =
      '15/11 - João Silva - Corte - 45,00\n' +
      '16/11 - Marcos Paulo - Barba - 35,00\n';
    const resWpp = parseExternalScheduleInput(whatsapp, { referenceYear: 2026 });
    expect(resWpp.invalidRows).toHaveLength(0);
    expect(resWpp.records).toHaveLength(2);
    expect(resWpp.records[0]).toMatchObject({
      date: '2026-11-15',
      clientName: 'João Silva',
      serviceName: 'Corte',
      amount: 45,
    });
    expect(resWpp.records[1]).toMatchObject({
      date: '2026-11-16',
      clientName: 'Marcos Paulo',
      amount: 35,
    });
  });

  it('should_match_strictly_one_to_one_with_multiple_same_day_same_value_items', () => {
    const systemItems = [
      makeSystemRecord({ id: 'sys-1', clientName: 'João Silva', amount: 45 }),
      makeSystemRecord({ id: 'sys-2', clientName: 'Pedro Costa', amount: 45 }),
    ];
    const parsed = parseExternalScheduleInput(
      '15/11 - Pedro Costa - Corte - 45,00\n' +
        '15/11 - Joao Silva - Corte - 45,00\n' +
        '15/11 - Extra Sem Par - Corte - 45,00\n',
      { referenceYear: 2026 }
    );

    const result = compareSystemVsExternal(systemItems, parsed.records);

    expect(result.matched).toHaveLength(2);
    expect(result.onlyInSmg).toHaveLength(0);
    expect(result.onlyInExternal).toHaveLength(1);
    expect(result.onlyInExternal[0].externalItem?.clientName).toBe('Extra Sem Par');

    // Verify accent-insensitive best pairing
    const joaoMatch = result.matched.find((m) => m.systemItem?.id === 'sys-1');
    expect(joaoMatch?.externalItem?.clientName).toBe('Joao Silva');
  });

  it('should_detect_matched_value_divergence_only_in_smg_and_only_in_external', () => {
    const systemItems = [
      makeSystemRecord({ id: 's1', date: '2026-11-15', clientName: 'André Souza', amount: 50, commissionAmount: 25 }),
      makeSystemRecord({ id: 's2', date: '2026-11-15', clientName: 'Bruno Dias', amount: 60, commissionAmount: 30 }),
      makeSystemRecord({ id: 's3', date: '2026-11-16', clientName: 'Rafael Gomes', amount: 40, commissionAmount: 20 }),
    ];

    const parsed = parseExternalScheduleInput(
      '15/11 - Andre Souza - Corte - 50,00\n' +
        '15/11 - Bruno Dias - Corte - 75,00\n' +
        '17/11 - Cliente Externo - Barba - 30,00\n',
      { referenceYear: 2026 }
    );

    const result = compareSystemVsExternal(systemItems, parsed.records);

    expect(result.matched).toHaveLength(1);
    expect(result.valueDivergences).toHaveLength(1);
    expect(result.valueDivergences[0]).toMatchObject({
      systemAmount: 60,
      externalAmount: 75,
      deltaAmount: 15,
    });
    expect(result.onlyInSmg).toHaveLength(1);
    expect(result.onlyInSmg[0].systemItem?.id).toBe('s3');
    expect(result.onlyInExternal).toHaveLength(1);
    expect(result.onlyInExternal[0].externalItem?.clientName).toBe('Cliente Externo');

    expect(result.summary).toMatchObject({
      systemCount: 3,
      systemTotal: 150,
      systemCommissionTotal: 75,
      externalCount: 3,
      externalTotal: 155,
      deltaAmount: 5,
      deltaCount: 0,
      matchedCount: 1,
      valueDivergenceCount: 1,
      onlyInSmgCount: 1,
      onlyInExternalCount: 1,
    });
  });

  it('should_export_csv_with_bom_semicolon_and_csv_injection_protection', () => {
    const systemItems = [
      makeSystemRecord({
        id: 's1',
        clientName: '=SUM(A1:A10)',
        serviceName: '+CMD|calc',
        amount: 50,
        commissionAmount: 25,
      }),
    ];
    const parsed = parseExternalScheduleInput(
      '15/11;@HYPERLINK("http://evil.com");-1+1;50,00',
      { referenceYear: 2026 }
    );

    const result = compareSystemVsExternal(systemItems, parsed.records);
    const csv = buildComparisonCsv(result, { barberName: 'Heron' });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(';');
    expect(csv).toContain(`"'=SUM(A1:A10)"`);
    expect(csv).toContain(`"'+CMD|calc"`);
    expect(sanitizeCsvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
    expect(sanitizeCsvCell('-1+1')).toBe(`"'-1+1"`);
  });

  it('should_handle_empty_input_invalid_rows_and_brt_date_conversion_without_crash', () => {
    const empty = parseExternalScheduleInput('   \n  ');
    expect(empty.records).toHaveLength(0);
    expect(empty.invalidRows).toHaveLength(0);

    const mixed = parseExternalScheduleInput(
      'Data;Cliente;Valor\n' +
        '99/99/2026;Data Ruim;50,00\n' +
        '15/11/2026;Valor Ruim;abc\n' +
        '15/11/2026;Linha Boa;50,00\n',
      { referenceYear: 2026 }
    );
    expect(mixed.records).toHaveLength(1);
    expect(mixed.invalidRows).toHaveLength(2);
    expect(mixed.invalidRows[0].rowIndex).toBe(2);
    expect(mixed.invalidRows[1].rowIndex).toBe(3);

    // 2026-11-16T01:30:00Z is 2026-11-15 22:30 in America/Sao_Paulo (-03:00)
    expect(toBrtDateKey('2026-11-16T01:30:00Z')).toBe('2026-11-15');
    expect(parseExternalDate('15/11/26', 2026)).toBe('2026-11-15');
    expect(parseExternalAmount('R$ 1.234,56')).toBe(1234.56);
  });
});
