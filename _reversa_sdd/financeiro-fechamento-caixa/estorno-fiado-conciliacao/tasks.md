# Plano de Tarefas e Verificação — Estorno, Fiado, Carteira e Conciliação (`estorno-fiado-conciliacao`)

> **Módulo:** [financeiro-fechamento-caixa](../tasks.md)
> **Unit:** `12/36` (Sub-unit `2/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`

---

## 1. Pré-requisitos

- 🟢 Leitura integral de [requirements.md](requirements.md), [design.md](design.md) e [financeiro-fechamento-caixa/requirements.md](../requirements.md).
- 🟢 Qualquer correção em `finance_reverse_transaction` requer **aprovação explícita do PO**, ADR correspondente e validação obrigatória no harness `vitest.h2-8.config.ts`.

---

## 2. Tarefas

### 2.1 Correções Críticas Identificadas (🟡 Condicionado ao PO + ADR)
- [ ] **T-EFC-01 (🟡 Crítico Segurança + Integridade)**: Criar migration corretiva executando `DROP FUNCTION IF EXISTS public.finance_reverse_transaction(UUID, UUID, TEXT, NUMERIC, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT);` e unificando a função única de **10 parâmetros** combinando enforcement `R-02` (`p_audit_pin` + `cash_closings` + `retroactive_adjustment`) com propagação `ADR-059 D-3` (`comanda_payments.reversed_at` + reabertura `'paid' -> 'open'`), e atualizar `src/lib/finance/reversal.ts:145` para recalcular/emitir `CheckoutReverted` (`H2-8`) também para `source_type === 'comanda_payment'`.
- [ ] **T-EFC-02 (🟡 Crítico Parser)**: Corrigir os 4 bugs de `src/lib/banking/ofxParser.ts` (ou reutilizar `parseLocalizedAmount` e chave FNV-1a de `domain/expenses/bankReconciliation.ts`):
  - Suportar lançamentos OFX sem `<FITID>` usando chave determinística;
  - Substituir `.replace(/\./g, '').replace(',', '.')` por parser consciente de separador decimal/milhar para evitar inflação `100x` em valores com ponto (ex.: `-150.50`);
  - Incluir índice de ocorrência no `fitid` CSV evitando colisões idênticas no mesmo dia;
  - Corrigir o fallback `parseOfxContent -> parseCsvContent` quando o conteúdo não possuir tags `<STMTTRN>`.
- [ ] **T-EFC-03 (🟡)**: Corrigir `bankReconciliationService.getSummary` (`services/bankReconciliationService.ts:356-398`) para calcular `systemBalance` e `difference` reais a partir das transações conciliadas/pendentes (removendo retorno `difference: 0` fixo) e encapsular `createAndReconcile` (`316-351`) em RPC transacional para impedir transação órfã.

### 2.2 Auditoria de Lacunas Pendentes (🔴)
- [ ] **T-EFC-04 (🔴)**: Ler `pages/{Cashflow,CashLedger,Expenses,AccountsReceivable}.tsx`, `src/lib/finance/discountAudit.ts`, `domain/expenses/expensesAnalytics.ts`, caudas finais de `refundConfig.ts` (`121-125`) e `walletEngine.ts` (`161-177`) e as migrations SQL de `import_bank_statement_transactions`, `reconcile_bank_transaction` e `unreconcile_bank_transaction`.

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`walletEngine`, `ofxParser`, `bankReconciliationService`, `refundConfig`, `businessRules`)
- [ ] **UT-EFC-01 (🟢)**: `walletEngine` — testar `validateChargeToAccount` (saldo positivo pré-pago sem limite, saldo negativo + limite positivo, erro de limite insuficiente), `calculateNewBalance` (`debit_comanda`, `credit_deposit`, `payment_settlement`, `adjustment`) e `calculateWalletSummary`.
- [ ] **UT-EFC-02 (🟢 / 🟡)**: `src/lib/banking/ofxParser.ts` — testes de regressão pós **T-EFC-02** cobrindo valor CSV americano `"-150.50"`, OFX sem `<FITID>`, duas transações CSV idênticas no mesmo dia e arquivo `.txt`/desconhecido com conteúdo CSV.
- [ ] **UT-EFC-03 (🟢)**: `bankReconciliationService` — testar cálculo de pontuação de `findCandidates` (60/50 valor, 25/20/10 data, 15 tokens), e regressão de `getSummary` pós **T-EFC-03** verificando `difference !== 0` quando há pendências.
- [ ] **UT-EFC-04 (🟢)**: `refundConfig` e `businessRules` — validar rejeição de `refundMethod` inválido, timeout de `30s` e fallback para `DEFAULT_TENANT_BUSINESS_RULES` em erro `PGRST202`.

### 3.2 Testes de Homologação `H2-8` & Contrato SQL
- [ ] **H28-EFC-01 (🟢 / 🟡)**: Expandir `tests/homologation/h2-8/` e rodar `npx vitest run --config vitest.h2-8.config.ts` validando após **T-EFC-01**:
  - Ausência de sobrecarga de 9 args no schema `public`;
  - Exigência real de `p_audit_pin` em caixa `confirmed` junto com propagação D-3 em `comanda_payments.reversed_at` e reabertura `'paid' -> 'open'`;
  - Emissão completa de `CheckoutReverted` tanto em `source_type = 'comanda'` quanto em `source_type = 'comanda_payment'`.

---

## 4. Tarefas de Migração de Dados

- 🟢 **Nenhuma migration executada na fase documental.**
- 🟡 **Obrigatória para correção **T-EFC-01****: migration timestampada em `supabase/migrations/` dropando a assinatura de 9 params e unificando `finance_reverse_transaction` em 10 params com R-02 + D-3, mediante aprovação explícita do PO.

---

## 5. Ordem Sugerida

1. Submeter proposta de ADR e migration **T-EFC-01** ao PO (prioridade máxima de segurança e integridade D-3/`H2-8`), validando em seguida com **H28-EFC-01**.
2. Implementar correção **T-EFC-02** (`ofxParser.ts`) com bateria de regressão **UT-EFC-02**.
3. Implementar **T-EFC-03** (`bankReconciliationService`), cobrir **UT-EFC-01/03/04** e fechar as leituras **T-EFC-04**.

---

## 6. Lacunas Pendentes (🔴)

- `pages/{Cashflow,CashLedger,Expenses,AccountsReceivable}.tsx`.
- `src/lib/finance/discountAudit.ts` e `domain/expenses/expensesAnalytics.ts`.
- Linhas finais de `src/lib/finance/refundConfig.ts` (`121–125`) e `domain/clientWallet/walletEngine.ts` (`161–177`).
- Definições SQL em `supabase/migrations/` de `import_bank_statement_transactions`, `reconcile_bank_transaction` e `unreconcile_bank_transaction`.
