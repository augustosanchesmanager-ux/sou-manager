# `financeiro-fechamento-caixa` — Plano de Tarefas e Verificação

> Unit `10/36` (Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`

---

## 1. Pré-requisitos

- 🟢 Leitura completa de [requirements.md](requirements.md), [design.md](design.md) e [_reversa_sdd/adrs/002-commission-vs-settlement-separation.md](../adrs/002-commission-vs-settlement-separation.md).
- 🟢 Qualquer alteração em RPC SQL, regra de fechamento/reversão ou política financeira requer aprovação do PO, ADR correspondente e execução do harness `vitest.h2-8.config.ts` quando envolver reversão/comissão.

---

## 2. Tarefas

### 2.1 Detalhamento das Sub-units Filhas (Módulo 4)
- [ ] **T-M4-01 (🟢/🔴)**: Gerar especificação da sub-unit `financeiro-fechamento-caixa/fechamento-caixa-diario/` cobrindo `application/cashClosing/loaders.ts`, caudas de `operations.ts`/`summary.ts`/`cashCloseUtils.ts`, `pages/CashClosingPage.tsx`, `pages/DailySummary.tsx` e `services/dailySummaryService.ts`.
- [ ] **T-M4-02 (🟢/🔴)**: Gerar especificação da sub-unit `financeiro-fechamento-caixa/estorno-fiado-conciliacao/` cobrindo corpo integral de `20261105120000` (overload `finance_reverse_transaction`), `src/lib/banking/ofxParser.ts`, caudas de `reversal.ts`, `businessRules.ts`, `bankReconciliationService.ts`, `SimpleBankReconciliationModal.tsx` e páginas `Cashflow.tsx`, `CashLedger.tsx`, `Expenses.tsx`, `AccountsReceivable.tsx` e `BankReconciliation.tsx`.

### 2.2 Correções Críticas e Endurecimentos Identificados (🟡 Condicionado ao PO + ADR)
- [ ] **T-M4-03 (🟡 Crítico)**: Unificar a assinatura de `public.finance_reverse_transaction` no banco removendo a colisão entre 10 parâmetros (`20261105120000` com `p_audit_pin`) e 9 parâmetros (`20261127203500` com D-3), garantindo ambos os comportamentos na mesma função; além disso, estender `src/lib/finance/reversal.ts:145` para publicar `CheckoutReverted` (`H2-8`) também em reversões com `source_type === 'comanda_payment'`.
- [ ] **T-M4-04 (🟡)**: Corrigir `closeCashRegister` (`application/cashClosing/operations.ts:70-111`) para fazer `upsert` criando o registro `'confirmed'` mesmo quando `existing === null` e gravar `date` das sangrias/suprimentos alinhada à `business_date`; avaliar cálculo real de `dailyAudit.reaberturas` (`summary.ts:230`).
- [ ] **T-M4-05 (🟡)**: Alinhar os dois parsers OFX/CSV (`domain/expenses/bankReconciliation.ts` vs `src/lib/banking/ofxParser.ts`) e corrigir discrepância de comentário (`±3 dias`) vs default (`daysTolerance = 4`) em `bankReconciliationService.ts:155-160`, deixando claro na UI os limites exatos de extensão (`.ofx`/`.csv`, sem suporte a PDF/XLSX).

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`application/cashClosing/`, `components/financial/`, `domain/expenses/`, `src/lib/finance/`)
- [ ] **UT-M4-01 (🟢)**: `calculateTotals` e `validateCashClose` — testar `totalExpected` com sangrias/suprimentos positivos e validar tolerância `|diff| <= 0.01`.
- [ ] **UT-M4-02 (🟢)**: `buildBarberSummaries` — testar comandas simples, compartilhadas por múltiplos barbeiros (`itemShare`), retenção de fiado (`pendingTotal` fora de `totalReceived`) e fallback de taxa `40%`.
- [ ] **UT-M4-03 (🟢)**: `openCashRegister`, `closeBarberCash` e `closeCashRegister` — cobrir status `'closed'` vs `'discrepancy'`, atualização de `barber_closings_count`, eventos `cash_closing_events` e emissão de `CashClosingCompleted`.
- [ ] **UT-M4-04 (🟢)**: `resolveTenantBusinessRules` e `deriveComandaPaymentState` — cobrir clamp de percentuais/dias, virada BRT para `'pending_payment'`, `'partially_paid'` e precedência de `'fiado'`/`'paid'`.
- [ ] **UT-M4-05 (🟢)**: `parseBankStatementFile`, `matchBankEntriesToPayables` e `reconciliationLogRepository` — cobrir detecção OFX vs CSV (`,` e `;`), descarte de créditos, FNV-1a com `occurrenceIndex`, janela `±0.01`/`±3 dias` e fallback `localStorage` em erro `42P01`/`PGRST205`.

### 3.2 Testes de Homologação & Integração (`H2-8`, `SQL`, `E2E`)
- [ ] **H28-M4-01 (🟢 / 🟡)**: Executar e expandir harness `npx vitest run --config vitest.h2-8.config.ts tests/homologation/h2-8/` após corrigir overload e suporte a `comanda_payment` em **T-M4-03**.
- [ ] **E2E-M4-01 (🟡)**: Validar fluxos de fechamento diário, baixa de fiado em Contas a Receber e estorno no `/cashflow` em `tests/e2e/`.

---

## 4. Tarefas de Migração de Dados

- 🟢 **Nenhuma migration necessária para documentar o estado atual.**
- 🟡 **Condicional futura**: a resolução de **T-M4-03** (drop da sobrecarga antiga + unificação de `finance_reverse_transaction` com `p_audit_pin` + D-3) exige migration timestampada em `supabase/migrations/` com aprovação explícita do PO.

---

## 5. Ordem Sugerida

1. Executar sub-units **T-M4-01** (`fechamento-caixa-diario/`) e **T-M4-02** (`estorno-fiado-conciliacao/`) fechando todas as lacunas `🔴` de leitura do Módulo 4.
2. Cobrir testes unitários puros (**UT-M4-01** a **UT-M4-05**) sobre a base atual.
3. Propor ao PO ADR/migration corretiva para **T-M4-03** (crítico) e ajustes **T-M4-04** / **T-M4-05**, validando em seguida com a suíte `H2-8`.

---

## 6. Lacunas Pendentes (🔴)

- `application/cashClosing/loaders.ts` *(coberta em `fechamento-caixa-diario/`)*.
- Caudas não lidas de `operations.ts` (`261-310`), `summary.ts` (`261-412`), `cashCloseUtils.ts` (`1-224`, `366-737`), `reversal.ts` (`261-300`), `businessRules.ts` (`261-312`), `bankReconciliationService.ts` (`251-399`) e `SimpleBankReconciliationModal.tsx` (`261-500`).
- `src/lib/banking/ofxParser.ts` e corpo SQL completo de `20261105120000_add_audit_pin_and_retroactive_adjustment.sql` *(cobertas em `estorno-fiado-conciliacao/`)*.
- Páginas UI: `CashClosingPage.tsx`, `Cashflow.tsx`, `CashLedger.tsx`, `Expenses.tsx`, `AccountsReceivable.tsx`, `DailySummary.tsx` e `services/dailySummaryService.ts`.
