# Design Técnico — Estorno, Fiado, Carteira e Conciliação Bancária (`estorno-fiado-conciliacao`)

> **Módulo:** [financeiro-fechamento-caixa](../design.md)
> **Unit:** `12/36` (Sub-unit `2/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Foco técnico:** Anatomia da colisão SQL em `finance_reverse_transaction`, motor da Carteira do Cliente (`walletEngine.ts`), contratos de reembolso (`refundConfig.ts`) e pipeline de conciliação bancária (`ofxParser.ts` + `bankReconciliationService.ts`).

---

## 1. Interface e Contratos

### 1.1 Reversão Financeira e Configurações (`src/lib/finance/`) — `🟢 CONFIRMADO`
- **`reverseFinancialTransaction(input)`** (`reversal.ts:60-300`): chama `finance_reverse_transaction` com **10 parâmetros** (`p_tenant_id`, `p_original_transaction_id`, `p_reversal_type`, `p_amount`, `p_reason_type`, `p_reason_note`, `p_refund_method`, `p_reversal_date`, `p_idempotency_key`, `p_audit_pin`).
- **`getTenantRefundMethod` / `upsertTenantRefundMethod`** (`refundConfig.ts:46-120`): consome `get_tenant_refund_method` / `upsert_tenant_refund_method` (`'internal_credit' | 'pix' | 'cash' | 'card_reversal' | 'store_credit'`).
- **`getTenantBusinessRules` / `upsertTenantBusinessRules`** (`businessRules.ts:253-312`): consome `get_tenant_business_rules` (fallback para `DEFAULT_TENANT_BUSINESS_RULES` em `PGRST202`) / `upsert_tenant_business_rules`.

### 1.2 Carteira do Cliente (`domain/clientWallet/walletEngine.ts:25-160`) — `🟢 CONFIRMADO`
- **`validateChargeToAccount(wallet, amountToCharge): ChargeToAccountValidation`**
- **`calculateNewBalance(currentBalance, type, amount): number`**
- **`calculateWalletSummary(wallets): ClientWalletSummary`**
- **`generateWhatsAppDebtMessage({ clientName, debtAmount, pixKey?, shopName? }): string`**

### 1.3 Conciliação Bancária Completa (`ofxParser.ts`, `bankReconciliationService.ts`) — `🟢 CONFIRMADO`
- **`parseOfxContent(content): ParsedStatement`**, **`parseCsvContent(content): ParsedStatement`**, **`parseBankStatementFile(file): Promise<ParsedStatement>`** (`src/lib/banking/ofxParser.ts:36-172`).
- **`bankReconciliationService`** (`services/bankReconciliationService.ts:14-399`):
  - Contas: `listBankAccounts`, `createBankAccount`
  - Importação e listagem: `importStatement`, `listStatementTransactions`
  - Match e ações: `findCandidates(tenantId, statementTx, daysTolerance = 4)`, `reconcile`, `unreconcile`, `setStatus`, `createAndReconcile`, `getSummary`.

---

## 2. Fluxo Principal

### 2.1 Desvio de Overload no Estorno + Pipeline de Conciliação Bancária Completa (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    RevCall["reverseFinancialTransaction (envia 10 params com p_audit_pin)"] --> PgResolve{"PostgreSQL escolhe overload"}
    PgResolve -->|"10 params -> 20261105120000"| Legacy10["Valida PIN R-02 em caixa confirmado, mas NAO executa D-3 em comanda_payments"]
    PgResolve -->|"9 params -> 20261127203500 (chamada externa)"| Adr59_9["Executa D-3 em comanda_payments, mas NAO exige p_audit_pin R-02"]
    Legacy10 --> BusCheck{"originalTx.source_type == 'comanda'?"}
    BusCheck -->|"Sim"| PubH28["Recalcula comissao e publica CheckoutReverted (H2-8)"]
    BusCheck -->|"Nao (ex.: comanda_payment)"| NoH28["Retorna sem publicar CheckoutReverted"]

    UpBank["Upload .ofx/.csv em BankReconciliation.tsx"] --> ParseFull["parseBankStatementFile (ofxParser.ts)"]
    ParseFull --> ImpRpc["RPC import_bank_statement_transactions -> bank_statement_transactions"]
    ImpRpc --> FindCand["findCandidates(daysTolerance = 4) -> score 0..100 em transactions"]
    FindCand -->|"Match existente"| RpcRec["RPC reconcile_bank_transaction"]
    FindCand -->|"Sem match"| CreateRec["createAndReconcile: INSERT transactions + RPC reconcile_bank_transaction"]
```

---

## 3. Fluxos Alternativos

- 🟢 **Fallback de regras em ambiente sem migration (`businessRules.ts:268-271`)**: se `get_tenant_business_rules` devolver `PGRST202` ou `'does not exist'`, retorna cópia de `DEFAULT_TENANT_BUSINESS_RULES` evitando travar checkout/PDV.
- 🟢 **Consumo pré-pago vs fiado na Carteira (`walletEngine.ts:47-84`)**: saldo positivo pré-pago suficiente (`currentBalance >= amountToCharge`) aprova a operação mesmo quando `creditLimit === 0`.
- 🟢 **Falha não-bloqueante na publicação `CheckoutReverted` (`reversal.ts:285-290`)**: erros de leitura ou barramento após a confirmação da RPC são logados em `console.error('[REVERSAL][EVENT-PUBLISH-FAILED]...')` e não invalidam o retorno `success: true`.

---

## 4. Dependências

| Camada | Artefatos | Uso |
|---|---|---|
| **RPCs PostgreSQL** | `finance_reverse_transaction` (2 sobrecargas), `verify_audit_pin`, `get/upsert_tenant_refund_method`, `get/upsert_tenant_business_rules`, `import_bank_statement_transactions`, `reconcile_bank_transaction`, `unreconcile_bank_transaction` | Execução server-side auditada e isolamento por `tenant_id`. |
| **Motor de Comissão (`H2-8`)** | `domain/commission/calculate.ts`, `src/lib/staff/roles.ts`, `appEventBus` | Import dinâmico no pós-estorno para compor `CheckoutReverted`. |
| **Contas e Ledger** | `bank_accounts`, `bank_statement_transactions`, `transactions`, `financial_reversals`, `comanda_payments`, `cash_closings`, `expense_reconciliation_logs` | Armazenamento de extratos, despesas de estorno e trilhas de auditoria. |

---

## 5. Decisões de Design Identificadas

- 🟢 **Enforcement R-02 Server-Side (`20261105120000:275-288`)**: checagem de caixa confirmado (`cash_closings.status = 'confirmed'`) e validação `verify_audit_pin` residem dentro da transação SQL para impedir bypass por cliente modificado (premissa quebrada pela reintrodução posterior da sobrecarga de 9 args).
- 🟢 **Observabilidade Explícita em Falhas de Pós-Estorno (`reversal.ts:131-145,285-290`)**: todas as consultas de `CheckoutReverted` checam `{ data, error }` explicitamente com logs `[reversal][H2-8]` e `[REVERSAL][EVENT-PUBLISH-FAILED]`.
- 🟢 **Dupla Camada de Deduplicação em Despesas (`reconciliationLogRepository.ts`)**: combina tabela `expense_reconciliation_logs` com cache `localStorage` mantendo resiliência mesmo sem migration aplicada.

---

## 6. Estado Interno

- 🟢 **`walletEngine.ts` e `ofxParser.ts`**: funções puras sem estado persistente.
- 🟢 **`bankReconciliationService.ts`**: módulo de serviço *stateless*; mantém estado apenas em tabelas PostgreSQL (`bank_accounts`, `bank_statement_transactions`, `transactions`).

---

## 7. Observabilidade

- 🟢 **Logs Estruturados**: `finance_reverse_transaction request:` (`reversal.ts:83`), `[reversal]`, `[reversal][H2-8]`, `[REVERSAL][EVENT-PUBLISH-FAILED]`, `[refundConfig]`, `[businessRules]` e erros de console do `bankReconciliationService`.
- 🟢 **Eventos**: `CheckoutReverted` (`eventType: 'CheckoutReverted'`, `aggregateType: 'comanda'`, `source: 'reverseFinancialTransaction'`).

---

## 8. Riscos e Lacunas

- 🟢 **Risco Crítico 1 — Colisão de Overload em `finance_reverse_transaction` (`20261105120000:173-188` vs `20261127203500:481-650`)**:
  - Coexistem duas assinaturas no schema `public`: 10 parâmetros (`20261105` com `p_audit_pin` e `retroactive_adjustment`, **sem** D-3) e 9 parâmetros (`20261127` com D-3 em `comanda_payments`, **sem** `p_audit_pin`).
  - O client `reversal.ts:95-106` chama 10 args → perde D-3; chamadores com 9 args → contornam o PIN R-02; e `reversal.ts:145` não publica `CheckoutReverted` para `source_type === 'comanda_payment'`.
- 🟢 **Risco Crítico 2 — 4 Bugs Confirmados em `src/lib/banking/ofxParser.ts`**:
  1. OFX sem `<FITID>` é silenciosamente descartado (`linha 60`);
  2. `.replace(/\./g, '').replace(',', '.')` (`linha 115`) corrompe qualquer CSV em notação americana com ponto decimal (`-150.50` vira `-15050`, **100x maior**);
  3. `fitid` CSV não usa contador de ocorrência (`linha 133`), colidindo lançamentos iguais no mesmo dia;
  4. `try { return parseOfxContent(text) } catch { return parseCsvContent(text) }` (`167-171`) nunca aciona o `catch` porque `parseOfxContent` não lança exceção em texto não-OFX.
- 🟢 **Risco 3 — `bankReconciliationService.ts` (`316-351, 356-398`)**: `getSummary` calcula `reconciledStatementSum` sem usar e devolve `systemBalance: bankBalance` e `difference: 0` estáticos; `createAndReconcile` realiza `INSERT transactions` + RPC `reconcile_bank_transaction` sem atomicidade.
- 🔴 **Lacunas Pendentes**: `pages/{Cashflow,CashLedger,Expenses,AccountsReceivable}.tsx`, `src/lib/finance/discountAudit.ts`, `domain/expenses/expensesAnalytics.ts`, cauda de `refundConfig.ts` (`121-125`), cauda de `walletEngine.ts` (`161-177`) e SQL original de `import_bank_statement_transactions`, `reconcile_bank_transaction` e `unreconcile_bank_transaction`.
