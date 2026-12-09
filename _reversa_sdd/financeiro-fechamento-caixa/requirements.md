# `financeiro-fechamento-caixa` — Requisitos

> Unit `10/36` (Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação do módulo pai derivada de `application/cashClosing/{operations,summary}.ts`, `components/financial/cashCloseUtils.ts`, `src/lib/finance/{reversal,businessRules}.ts`, `domain/expenses/{bankReconciliation,reconciliationLogRepository}.ts`, `components/expenses/SimpleBankReconciliationModal.tsx`, `pages/BankReconciliation.tsx`, `services/bankReconciliationService.ts`, `_reversa_sdd/code-analysis.md` e `_reversa_sdd/adrs/002-commission-vs-settlement-separation.md`.
> **Sub-units filhas:** `fechamento-caixa-diario/` (conferência física, loaders e resumo diário) e `estorno-fiado-conciliacao/` (reversões, contas a receber/despesas e conciliação bancária completa).

---

## 1. Visão Geral

🟢 O módulo `financeiro-fechamento-caixa` concentra a apuração de **Settlement** (liquidação efetiva de caixa diário e individual por profissional — estritamente separada do motor teórico de comissão por `ADR-001` / `ADR-002` retroativo), sangrias e suprimentos, parametrização das regras financeiras centrais do tenant (`ADR-059 D-4/D-5`), reversões auditadas de transações com publicação `CheckoutReverted` (`H2-8`), gestão de contas a pagar/fiado e conciliação bancária via arquivos **OFX/CSV**.

---

## 2. Responsabilidades

- 🟢 **Ciclo de Caixa Diário e por Profissional (`application/cashClosing/operations.ts`, `summary.ts`, `components/financial/cashCloseUtils.ts`)**: abrir caixa (`draft`), salvar conferência parcial, calcular saldo esperado e breakdown por forma de pagamento, registrar sangrias/suprimentos (`source_type = 'cash_closing'`), fechar caixas individuais (`closed` vs `discrepancy`), segregar fiado retido (`pendingTotal`) de liquidação recebida (`totalReceived`), confirmar o fechamento diário (`confirmed`) e emitir `CashClosingCompleted`.
- 🟢 **Reversão Financeira Auditada (`src/lib/finance/reversal.ts`)**: validar parâmetros e executar `finance_reverse_transaction` com timeout de `30s` e `p_audit_pin`, recalculando comissão original proporcional em transações de comanda para publicar `CheckoutReverted` (`H2-8`).
- 🟢 **Central de Regras e Estado Financeiro (`src/lib/finance/businessRules.ts`)**: sanitizar parâmetros financeiros do tenant (`ADR-059 D-5`) com defaults seguros e derivar o estado financeiro da comanda (`open`, `partially_paid`, `pending_payment`, `fiado`, `paid`, `cancelled`, `blocked`) preservando o enum operacional (`ADR-059 D-4`).
- 🟢 **Conciliação de Contas a Pagar / Despesas (`domain/expenses/{bankReconciliation,reconciliationLogRepository}.ts`, `SimpleBankReconciliationModal.tsx`)**: processar extratos `.ofx`, `.csv` e `.txt` filtrando apenas débitos/saídas, prevenir duplicidade por `expense_reconciliation_logs` + `localStorage` e sugerir baixas de contas `'pending'` (`±0,01` BRL, `±3` dias).
- 🟢 **Conciliação Bancária Completa (`pages/BankReconciliation.tsx`, `services/bankReconciliationService.ts`, `src/lib/banking/ofxParser.ts`)**: importar extratos `.ofx` e `.csv` com entradas e saídas em `bank_statement_transactions` (`import_bank_statement_transactions`) e pontuar candidatos em `transactions`.
- 🔴 **Frentes Aprofundadas nas Sub-units / Lacunas**: `application/cashClosing/loaders.ts`, páginas `CashClosingPage.tsx`, `Cashflow.tsx`, `CashLedger.tsx`, `Expenses.tsx`, `AccountsReceivable.tsx`, `DailySummary.tsx`, `services/dailySummaryService.ts` e corpos parciais não lidos de `operations.ts` (`261-310`), `summary.ts` (`261-412`), `cashCloseUtils.ts` (`1-224`, `366-737`), `reversal.ts` (`261-300`), `businessRules.ts` (`261-312`), `bankReconciliationService.ts` (`251-399`) e `ofxParser.ts`.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-01** | 🟢 | **Separação estrita *Settlement* × *Commission* (`ADR-001`):** o módulo `application/cashClosing/` apura liquidação efetiva ajustada por descontos, adiantamentos/vales, fiado retido e reversões, e intencionalmente **não** reutiliza o motor teórico `domain/commission/`. | `application/cashClosing/summary.ts:4-11`; `_reversa_sdd/adrs/002-commission-vs-settlement-separation.md` |
| **RN-02** | 🟢 | **Equação canônica do caixa e tolerância de conferência:** `saldoAtual = totalEntradas - totalSaidas` e `totalExpected = saldoAtual + totalExtrasSuprimento - totalExtrasSangria`. `validateCashClose` considera a conferência válida quando `\|totalReceived - totalExpected\| <= 0.01` BRL. | `application/cashClosing/summary.ts:34-66`; `components/financial/cashCloseUtils.ts:233-240` |
| **RN-03** | 🟢 | **Ciclo de abertura, rascunho e confirmação do caixa diário:** `openCashRegister` cria/atualiza `cash_closings` com `status = 'draft'` e registra `'opening'` em `cash_closing_events`. `closeCashRegister` grava sangrias (`expense`, `'Sangria - Fechamento'`) e suprimentos (`income`, `'Suprimento - Fechamento'`) em `transactions` (`source_type = 'cash_closing'`), atualiza o registro existente para `'confirmed'`, registra evento `'closing'` e publica `CashClosingCompleted` (`hasDiscrepancy = \|countedCash - totalExpected\| > 0.01`). | `application/cashClosing/operations.ts:27-146` |
| **RN-04** | 🟢 | **Fechamento por barbeiro e rateio de comandas compartilhadas:** `closeBarberCash` define `'discrepancy'` se `\|countedCash - expectedCash\| > 0.01`, senão `'closed'`, atualiza `barber_closings_count` e `barber_closings_complete` em `cash_closings` e grava evento `'barber_closing'`. `buildBarberSummaries` retém fiado em `pendingTotal` (fora de `totalReceived`), rateia itens compartilhados via `itemShare = cmd.total > 0 ? itemValue / cmd.total : 1` e usa `commissionRate = 40` como fallback sem cadastro em `staffMap`. | `application/cashClosing/operations.ts:150-228`; `components/financial/cashCloseUtils.ts:286-365` |
| **RN-05** | 🟢 | **Reversão financeira auditada e publicação H2-8 (`CheckoutReverted`):** `reverseFinancialTransaction` valida `tenantId`, `originalTransactionId`, `reversalType`, `reasonType`, `reasonNote` não vazio e `amount > 0`; chama `finance_reverse_transaction` (timeout `30s`, envio opcional de `p_audit_pin`). Quando `originalTx.source_type === 'comanda'`, lê `comandas`, `comanda_items`, `service_execution_participants` (via `.select('*')` por compatibilidade staging/PROD) e `staff` (verificando explicitamente `{ data, error }`), recalcula `originalCommission` e publica `CheckoutReverted`. | `src/lib/finance/reversal.ts:60-260` |
| **RN-06** | 🟢 | **Central de Regras Financeiras por Tenant (`ADR-059 D-5`):** `resolveTenantBusinessRules` saneia limites numéricos (`default_product_commission_rate` `0..100`, `default_fiado_due_days` `1..365`, `discount_above_pct` `0..100`) e aplica defaults: comissão parcial `'proportional_cash'`, base `'net_after_discount'`, split habilitado, gate `'reception_and_management'`, cliente obrigatório para parcial/fiado (`true`), atraso `'auto_pending_payment'` com vencimento fiado padrão `15` dias e política `'warn'`, PIN exigido em `refund` e `zero_close` (`true`) e desconto acima de `20%`. | `src/lib/finance/businessRules.ts:36-163` |
| **RN-07** | 🟢 | **Estado financeiro derivado sem quebrar enum operacional (`ADR-059 D-4`):** `deriveComandaPaymentState` mapeia `'paid' \| 'closed' -> 'paid'`, `'cancelled'`, `'blocked'`, `isFiado -> 'fiado'`; para saldos `balance > 0.01`, se houver `paymentPendingSince` ou `(policy === 'auto_pending_payment' && serviceDayKey < todayDateKeyBrt)` em `America/Sao_Paulo`, retorna `'pending_payment'`; se `paid > 0.01`, retorna `'partially_paid'`; senão `'open'`. | `src/lib/finance/businessRules.ts:167-235` |
| **RN-08** | 🟢 | **Conciliação de Contas a Pagar / Despesas — formatos e match (`F5`):** o modal aceita apenas **`.ofx`, `.csv` e `.txt`** (`accept=".ofx,.csv,.txt"`), rejeitando PDF/XLSX/imagens; `parseBankStatementFile` detecta OFX (`<OFX>`/`<STMTTRN>`) ou CSV (`;` vs `,`), ignora créditos (`ignoredCreditsCount`) e gera `externalKey` (`ofx:<FITID>` ou hash FNV-1a). `listReconciledExternalKeys` lê `expense_reconciliation_logs` + `localStorage` (`smg.f5.reconciled.<tenantId>`). `matchBankEntriesToPayables` casa débitos contra contas `'pending'` em `±0.01` BRL e `±3` dias ranqueando por `(3 - dateDiffDays) * 10 + tokenSimilarity * 20` (`high` quando `dateDiffDays <= 1` ou candidato único nos `3` dias) com ações `matched_payable` (individual/lote), `created_expense` ou `ignored`. | `domain/expenses/bankReconciliation.ts:35-400`; `domain/expenses/reconciliationLogRepository.ts:18-130`; `SimpleBankReconciliationModal.tsx:83-260,321` |
| **RN-09** | 🟢 | **Conciliação Bancária Completa por Conta (`pages/BankReconciliation.tsx`):** aceita estritamente **`.ofx` e `.csv`** (`accept=".ofx,.csv"`), importa débitos e créditos para `bank_statement_transactions` via RPC `import_bank_statement_transactions` e sugere lançamentos de `transactions` (`findCandidates`) em janela padrão de `daysTolerance = 4` dias com pontuação até `100` (`60` valor idêntico / `50` `< 0.05`, `25`/`20`/`10` por data e `15` por palavra similar `> 3` chars). | `pages/BankReconciliation.tsx:40-180,1025`; `services/bankReconciliationService.ts:76-250` |
| **RN-10** | 🟡 | **Risco Crítico — Colisão de Overload em `finance_reverse_transaction` e omissão H2-8 em `comanda_payment`:** `20261105120000:177-187` define `finance_reverse_transaction` com **10 parâmetros** (`p_audit_pin`), enquanto `20261127203500:481-491` cria sobrecarga de **9 parâmetros** (sem `p_audit_pin`) com a propagação D-3 para `comanda_payments`. Como `src/lib/finance/reversal.ts:95-106` envia sempre 10 parâmetros, o PostgreSQL resolve para a versão antiga de 2026-11-05 (sem D-3). Adicionalmente, `reversal.ts:145` só publica `CheckoutReverted` para `source_type === 'comanda'`, ignorando `source_type === 'comanda_payment'`. | `src/lib/finance/reversal.ts:95-106,145`; `20261105120000:177-187`; `20261127203500:481-650` |
| **RN-11** | 🟡 | **Riscos em `closeCashRegister` e `computeDaySummary`:** em `operations.ts:70-111`, extras lançados gravam `date: new Date().toISOString()` em vez da `business_date` fechada e, se `existing` for `null` (fechar sem `openCashRegister` prévio), `cash_closings` não recebe `upsert` `'confirmed'` embora emita evento e `CashClosingCompleted` (`closingId: ''`). Em `summary.ts:114,230`, `computeDaySummary` valida `totalExpected` contra si próprio e fixa `dailyAudit.reaberturas = 0`. | `application/cashClosing/operations.ts:70-145`; `application/cashClosing/summary.ts:114,230` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-01** | 🟢 | Orquestrar ciclo diário do caixa (`openCashRegister`, `saveDraftConference`, `closeCashRegister`) lançando sangrias/suprimentos no Ledger e emitindo `CashClosingCompleted`. | RN-02, RN-03, RN-11 |
| **RF-02** | 🟢 | Fechar caixa individual por profissional (`closeBarberCash`) comparando esperado vs contado (`±0,01` BRL) com status `closed` ou `discrepancy` e atualização agregada no caixa do dia. | RN-01, RN-04 |
| **RF-03** | 🟢 | Consolidar resumo diário (`computeDaySummary`, `buildBarberSummaries`) separando valor liquidado (`totalReceived`) de fiado (`pendingTotal`) com rateio proporcional em comandas compartilhadas. | RN-01, RN-02, RN-04 |
| **RF-04** | 🟢 | Executar reversão financeira auditada (`reverseFinancialTransaction`) via RPC `finance_reverse_transaction` com suporte a PIN e emissão `CheckoutReverted` (`H2-8`). | RN-05, RN-10 |
| **RF-05** | 🟢 | Parametrizar e sanear regras financeiras do tenant (`resolveTenantBusinessRules`) e derivar o estado financeiro da comanda no fuso BRT (`deriveComandaPaymentState`). | RN-06, RN-07 |
| **RF-06** | 🟢 | Conciliar extratos bancários **OFX/CSV** no modal de Contas a Pagar (`SimpleBankReconciliationModal`) com filtro de débitos, trava anti-duplicidade e ações `matched_payable` / `created_expense` / `ignored`. | RN-08 |
| **RF-07** | 🟢 | Importar extratos bancários **OFX/CSV** completos por conta (`BankReconciliation`) conciliando entradas e saídas contra `transactions` via pontuação multicritério. | RN-09 |
| **RF-08** | 🟡 | Unificar sobrecargas 9 vs 10 params de `finance_reverse_transaction` garantindo coexistência de `p_audit_pin` + `D-3` e propagação `H2-8` em `comanda_payment`. | RN-10 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Precisão Monetária:** conferência física de caixa (`validateCashClose`, `closeBarberCash`) e casamento de conciliação bancária (`AMOUNT_TOLERANCE`) aplicam tolerância explícita de `0,01` BRL.
- 🟢 **Timeout & Confiabilidade RPC:** `reverseFinancialTransaction` impõe `REVERSAL_TIMEOUT_MS = 30000` (`30s`) via `Promise.race`.
- 🟢 **Degradação Graciosa de Armazenamento:** `reconciliationLogRepository` faz fallback transparente para `localStorage` (`smg.f5.reconciled.<tenantId>`) caso a tabela `expense_reconciliation_logs` não exista (`42P01` / `PGRST205`).
- 🟡 **Consistência Staging vs PROD:** leitura de `service_execution_participants` em `reversal.ts:190-192` usa `.select('*')` propositalmente para evitar erro `PGRST204` devido à diferença de colunas (`staff_id` vs `professional_id`) entre ambientes.

---

## 6. Critérios de Aceitação

### Cenário 1: Conferência física de caixa diário e por barbeiro com tolerância `±0,01` BRL (🟢)
```gherkin
Dado um caixa com "totalExpected = 500.00" (calculado como entradas - saídas + suprimentos - sangrias)
Quando "validateCashClose(500.00, 499.99)" ou "closeBarberCash" é executado com diferença absoluta <= 0.01
Então a conferência é considerada válida e "closeBarberCash" grava status "closed"
E se a diferença absoluta exceder 0.01, grava status "discrepancy" e sinaliza "hasDiscrepancy = true" no evento "CashClosingCompleted"
```

### Cenário 2: Segregação de fiado e rateio compartilhado no fechamento (🟢)
```gherkin
Dado uma comanda compartilhada paga parcialmente (R$ 60,00 pagos, R$ 40,00 em fiado/pendente) com itens de 2 barbeiros
Quando "buildBarberSummaries" processa a lista
Então cada profissional recebe em "totalReceived" sua fração proporcional dos R$ 60,00 e em "pendingTotal" sua fração dos R$ 40,00 retidos
```

### Cenário 3: Reversão financeira publica `CheckoutReverted` com cálculo H2-8 (🟢 / 🟡)
```gherkin
Dado uma transação paga vinculada a uma comanda ("source_type = 'comanda'")
Quando "reverseFinancialTransaction" conclui a RPC "finance_reverse_transaction" com sucesso
Então lê comanda, itens, participantes e staff verificando "{ data, error }" explicitamente
E publica "CheckoutReverted" no "appEventBus" com a comissão original recalculada
```

### Cenário 4: Conciliação simples de Contas a Pagar filtra apenas débitos OFX/CSV e trava duplicatas (🟢)
```gherkin
Dado um extrato ".ofx" ou ".csv" contendo créditos e débitos
Quando "parseBankStatementFile" e "matchBankEntriesToPayables" processam o arquivo
Então apenas saídas/débitos são considerados (créditos entram em "ignoredCreditsCount")
E chaves já presentes em "expense_reconciliation_logs" ou "localStorage" recebem status "already_reconciled"
E débitos inéditos casam com contas "pending" apenas dentro de "+-0.01" BRL e "+-3" dias
```

### Cenário 5: Derivação de pagamento pendente em BRT sem alterar enum SQL (🟢)
```gherkin
Dado uma comanda "open" com saldo devedor > 0.01 e "serviceDate" anterior a hoje em "America/Sao_Paulo"
Quando "deriveComandaPaymentState" avalia com "overduePolicy = 'auto_pending_payment'"
Então retorna "'pending_payment'" mesmo sem que "comandas.status" tenha deixado de ser "'open'"
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-01, RF-02, RF-03, RF-04 | **Must** | Integridade do fechamento diário de caixa, conferência individual e estorno auditado com `H2-8`. |
| RF-05, RF-08 | **Must** | Governança central de regras financeiras e resolução urgente da colisão de overload na RPC de estorno. |
| RF-06, RF-07 | **Should** | Automação e controle de baixas bancárias OFX/CSV em contas a pagar e contas bancárias. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `application/cashClosing/operations.ts` | `openCashRegister` (`27-63`), `closeCashRegister` (`67-146`), `closeBarberCash` (`150-228`), `saveDraftConference` (`232-260`); linhas `261-310` não lidas | 🟢 (`1-260`) / 🔴 (`261-310`) |
| `application/cashClosing/summary.ts` | Cabeçalho ADR-001 (`1-13`), `calculateTotals` (`34-66`), `validate` (`70-75`), `computeDaySummary` (`79-260`); linhas `261-412` não lidas | 🟢 (`1-260`) / 🔴 (`261-412`) |
| `components/financial/cashCloseUtils.ts` | `validateCashClose` (`233-240`), `buildPaymentMethodRows` (`244-263`), `buildBarberSettlementLines` (`276-284`), `buildBarberSummaries` (`286-365`); restante não lido nesta unit | 🟢 (`225-365`) / 🔴 (`1-224`, `366-737`) |
| `src/lib/finance/reversal.ts` | `REVERSAL_TIMEOUT_MS` (`8`), `reverseFinancialTransaction` (`60-260`); linhas `261-300` não lidas | 🟢 (`1-260`) / 🔴 (`261-300`) |
| `src/lib/finance/businessRules.ts` | `DEFAULT_TENANT_BUSINESS_RULES` (`36-52`), `resolveTenantBusinessRules` (`86-163`), `deriveComandaPaymentState` (`208-235`); wrappers RPC (`261-312`) não lidos | 🟢 (`1-260`) / 🔴 (`261-312`) |
| `domain/expenses/bankReconciliation.ts` | `buildDeterministicExternalKey` (`57-68`), `parseLocalizedAmount` (`70-111`), `parseOfxStatement` (`147-194`), `parseCsvStatement` (`221-311`), `parseBankStatementFile` (`313-322`), `matchBankEntriesToPayables` (`343-400`) | 🟢 |
| `domain/expenses/reconciliationLogRepository.ts` | `listReconciledExternalKeys` (`59-86`), `recordReconciliationLog` (`88-130`), fallback `localStorage` | 🟢 |
| `components/expenses/SimpleBankReconciliationModal.tsx` | Handlers de importação/confirmação/despesa/ignorar/lote (`1-260`) e `accept=".ofx,.csv,.txt"` (`321`); JSX completo `261-500` não lido | 🟢 (`1-260,321`) / 🔴 (`261-500`) |
| `pages/BankReconciliation.tsx`, `services/bankReconciliationService.ts`, `src/lib/banking/ofxParser.ts` | Conta bancária, `importStatement`, `listStatementTransactions`, `findCandidates` (`1-250`) e `accept=".ofx,.csv"` (`1025`) | 🟢 (observado) / 🔴 (caudas) |
| `application/cashClosing/loaders.ts`, `pages/{CashClosingPage,Cashflow,CashLedger,Expenses,AccountsReceivable,DailySummary}.tsx`, `services/dailySummaryService.ts` | Frentes cobertas nas sub-units `fechamento-caixa-diario/` e `estorno-fiado-conciliacao/` | 🔴 |
