import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

describe('Frente F — Operações, Estoque, CRM & Recibos', () => {
  it('should_pass_service_id_and_execution_participants_in_Operations_checkout_handoff', () => {
    const opsSrc = fs.readFileSync(path.join(ROOT, 'pages/Operations.tsx'), 'utf8');
    expect(opsSrc).not.toContain('service_id: selectedAppointment.id');
    expect(opsSrc).not.toContain('service_id: selectedAppointment!.id');
    expect(opsSrc).toContain('service_id: selectedAppointment.service_id || undefined');
    expect(opsSrc).toContain('service_id: selectedAppointment!.service_id || undefined');
    expect(opsSrc).not.toContain('execution_participants: []');
  });

  it('should_remove_demo_tenant_fallback_fix_stock_kpis_and_enforce_6_digit_pin_in_Products', () => {
    const prodSrc = fs.readFileSync(path.join(ROOT, 'hooks/useProductsController.ts'), 'utf8');
    expect(prodSrc).not.toContain("'demo-tenant'");
    expect(prodSrc).toContain('const physicalActiveProducts = useMemo(');
    expect(prodSrc).toContain('p.active !== false && !p.is_combo');
    expect(prodSrc).toContain('if (!/^\\d{6}$/.test(managerPin.trim()))');
  });

  it('should_remove_hardcoded_cnpj_and_address_in_Orders', () => {
    const ordersSrc = fs.readFileSync(path.join(ROOT, 'pages/Orders.tsx'), 'utf8');
    expect(ordersSrc).not.toContain('12.345.678/0001-90');
    expect(ordersSrc).not.toContain('Rua Exemplo, 123');
  });

  it('should_fix_receipt_type_filter_brt_period_and_remove_placeholders_in_Receipts', () => {
    const receiptsSrc = fs.readFileSync(path.join(ROOT, 'pages/Receipts.tsx'), 'utf8');
    expect(receiptsSrc).toContain("filterType === 'Receita' && receipt.transactionType === 'income'");
    expect(receiptsSrc).toContain('const toReceiptDateKey = (value: string): string =>');
    expect(receiptsSrc).not.toContain('(valor por extenso)');
    expect(receiptsSrc).not.toContain('IP: 192.168.1.1');
    expect(receiptsSrc).toContain('formatDateOnlyPtBr(receipt.date)');
  });

  it('should_use_formatDateOnlyPtBr_in_Clients_and_guard_future_appointments_in_SmartReturn', () => {
    const clientsSrc = fs.readFileSync(path.join(ROOT, 'pages/Clients.tsx'), 'utf8');
    expect(clientsSrc).toContain('return formatDateOnlyPtBr(d);');

    const srSrc = fs.readFileSync(
      path.join(ROOT, 'src/modules/smartReturn/smartReturnService.ts'),
      'utf8',
    );
    expect(srSrc).toContain('new Date(a.start_time).getTime() <= now.getTime()');
    expect(srSrc).toContain('const totalVisits = rfmStats.visitsCount;');
    expect(srSrc).toContain('if (queryError)');
  });
});
