# Requisitos — Estorno, Fiado, Carteira e Conciliação Bancária (`estorno-fiado-conciliacao`)

> **Módulo:** [financeiro-fechamento-caixa](../requirements.md)
> **Unit:** `12/36` (Sub-unit `2/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Escopo:** Reversão financeira com competência e PIN (`src/lib/finance/reversal.ts`, `20261105120000:171-398` vs `20261127203500:481-650`), configuração de reembolso e regras do tenant (`refundConfig.ts`, `businessRules.ts:253-312`), motor de carteira do cliente (`domain/clientWallet/walletEngine.ts`), conciliação simples de despesas (`domain/expenses/{bankReconciliation,reconciliationLogRepository}.ts`, `SimpleBankReconciliationModal.tsx`) e conciliação bancária completa (`src/lib/banking/ofxParser.ts`, `services/bankReconciliationService.ts`, `pages/BankReconciliation.tsx`).

---

## 1. Visão Geral

🟢 A sub-unit `estorno-fiado-conciliacao` detalha os fluxos financeiros pós-atendimento e de conciliação externa no SMG Barber: estorno imutável com bloqueio de caixa fechado por PIN (`R-02`) e emissão `CheckoutReverted` (`H2-8`), gestão de métodos de reembolso e regras centrais por tenant, cálculo de margem e saldo na Carteira do Cliente (*pré-pago + fiado*), conciliação simples de saídas OFX/CSV/TXT em Contas a Pagar e conciliação bancária completa por conta em `bank_statement_transactions`.

---

## 2. Responsabilidades

- 🟢 **Reversão Financeira Auditada (`src/lib/finance/reversal.ts`, `finance_reverse_transaction`)**: validar origem/valor/motivo, impor `p_audit_pin` em competência com `cash_closings.status = 'confirmed'`, gravar despesa compensatória + `financial_reversals`, e publicar `CheckoutReverted` (`H2-8`).
- 🟢 **Configuração de Reembolso & Regras (`src/lib/finance/refundConfig.ts`, `businessRules.ts`)**: ler e atualizar `refund_method` e `business_rules` em `tenants.settings` com timeouts de `30s` e fallback resiliente para defaults canônicos.
- 🟢 **Motor de Carteira e Fiado (`domain/clientWallet/walletEngine.ts`)**: calcular margem disponível (`currentBalance + creditLimit`), validar cobranças na conta, projetar saldos em `'debit_comanda' | 'credit_deposit' | 'payment_settlement' | 'adjustment'`, consolidar resumo de dívidas/créditos e formatar mensagem WhatsApp de cobrança.
- 🟢 **Conciliação de Despesas (`domain/expenses/bankReconciliation.ts`, `reconciliationLogRepository.ts`, `SimpleBankReconciliationModal.tsx`)**: filtrar débitos OFX/CSV/TXT, impedir duplicidade em `expense_reconciliation_logs` + `localStorage` e sugerir baixas de contas a pagar `'pending'`.
- 🟢 **Conciliação Bancária Completa (`src/lib/banking/ofxParser.ts`, `services/bankReconciliationService.ts`, `pages/BankReconciliation.tsx`)**: gerenciar contas bancárias, importar entradas e saídas em `bank_statement_transactions`, ranquear candidatos em `transactions`, conciliar/desfazer e criar lançamentos vinculados.
- 🔴 **Telas e Auditorias Adjuntas (`pages/{Cashflow,CashLedger,Expenses,AccountsReceivable}.tsx`, `src/lib/finance/discountAudit.ts`, `domain/expenses/expensesAnalytics.ts`)**: ainda não inspecionados linha a linha nesta sub-unit.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-EFC-01** | 🟢 | **Reversão financeira com competência e enforcement de PIN (`R-02`):** `20261105120000:173-387` remove explicitamente a versão de 9 args e cria `finance_reverse_transaction` com **10 parâmetros** (`p_audit_pin TEXT DEFAULT NULL`), rejeita datas futuras no fuso do tenant (`tenant_settings.timezone` ou `'America/Sao_Paulo'`), verifica `cash_closings.status = 'confirmed'` para `v_business_date` exigindo `p_audit_pin` validado via `verify_audit_pin` (validando o PIN sempre que enviado, mesmo fora de caixa fechado), grava `retroactive_adjustment = true` e usa `pg_advisory_xact_lock` + idempotência em `financial_reversals`. | `20261105120000:173-387` |
| **RN-EFC-02** | 🟢 | **Publicação observável `CheckoutReverted` (`H2-8`):** após sucesso da RPC em `reverseFinancialTransaction`, quando `originalTx.source_type === 'comanda'`, lê `comandas`, `comanda_items`, `service_execution_participants` (`.select('*')` por compatibilidade staging/PROD) e `staff` verificando `{ data, error }` em cada leitura, recalcula `originalCommission` via `domain/commission/calculate` e publica `CheckoutReverted` no `appEventBus`. Falhas na publicação emitem `console.error('[REVERSAL][EVENT-PUBLISH-FAILED]...')` sem reverter o estorno no banco. | `src/lib/finance/reversal.ts:135-299` |
| **RN-EFC-03** | 🟢 | **Configuração de reembolso e regras por tenant:** `refundConfig.ts` aceita `'internal_credit' \| 'pix' \| 'cash' \| 'card_reversal' \| 'store_credit'` (`DEFAULT_REFUND_METHOD = 'internal_credit'`) via `get_tenant_refund_method` / `upsert_tenant_refund_method` (timeout `30s`). `businessRules.ts` encapsula `get_tenant_business_rules` (retornando `DEFAULT_TENANT_BUSINESS_RULES` em `PGRST202` / função ausente) e `upsert_tenant_business_rules`. | `src/lib/finance/refundConfig.ts:22-120`; `src/lib/finance/businessRules.ts:253-312` |
| **RN-EFC-04** | 🟢 | **Motor de Carteira e validação de limite (`walletEngine`):** `validateChargeToAccount` computa `availableLimit = currentBalance + creditLimit` (somando saldo pré-pago positivo ou descontando saldo devedor negativo). Se `amountToCharge <= 0`, recusa; se `currentBalance >= amountToCharge`, aprova mesmo com `creditLimit = 0`; caso contrário, exige `creditLimit > 0` e `availableLimit >= amountToCharge`. `calculateNewBalance` subtrai em `'debit_comanda'`, soma em `'credit_deposit'` / `'payment_settlement'` e soma com sinal em `'adjustment'`. | `domain/clientWallet/walletEngine.ts:25-112` |
| **RN-EFC-05** | 🟢 | **Resumo de carteiras e cobrança WhatsApp:** `calculateWalletSummary` consolida `totalDebt` (soma absoluta de saldos `< 0`), `totalCredit` (saldos `> 0`), `netBalance = totalCredit - totalDebt`, `debtorsCount` e `creditorsCount`; `generateWhatsAppDebtMessage` gera texto de cobrança com formatação BRL e chave PIX opcional. | `domain/clientWallet/walletEngine.ts:117-160` |
| **RN-EFC-06** | 🟢 | **Conciliação Simples de Contas a Pagar (`F5`):** aceita `.ofx`, `.csv` e `.txt` (`SimpleBankReconciliationModal.tsx:321`), processa **apenas débitos** (`ignoredCreditsCount` conta entradas), deduplica via `expense_reconciliation_logs` + `localStorage` (`smg.f5.reconciled.<tenantId>`), sugere contas `'pending'` dentro de `±0,01` BRL e `±3` dias com ações `matched_payable`, `created_expense` ou `ignored`. | `domain/expenses/bankReconciliation.ts:1-400`; `domain/expenses/reconciliationLogRepository.ts:1-130`; `SimpleBankReconciliationModal.tsx:1-260,321` |
| **RN-EFC-07** | 🟢 | **Conciliação Bancária Completa (`bankReconciliationService`):** lista/cria contas (`checking \| savings \| payment`), importa transações via `import_bank_statement_transactions`, lista extratos com join em `transactions` (`pending \| reconciled \| ignored`), ranqueia candidatos em `transactions` (`daysTolerance = 4`, score `0..100`), concilia/desfaz via RPCs `reconcile_bank_transaction` / `unreconcile_bank_transaction`, alterna status e executa `createAndReconcile` (`source_type: 'bank_statement'`). | `services/bankReconciliationService.ts:14-351`; `pages/BankReconciliation.tsx:40-180,1025` |
| **RN-EFC-08** | 🟢 | **Colisão de Overload em `finance_reverse_transaction` e omissão H2-8 (`CRITICAL`):** `20261105120000:173-188` removeu a assinatura de 9 params para exigir PIN R-02 na assinatura de 10 params, porém `20261127203500:481-491` (`ADR-059 D-3`) recriou um `CREATE OR REPLACE` de **9 params** (sem `p_audit_pin`). Consequentemente: (a) chamadas de `reversal.ts:95-106` (10 args) caem na versão `20261105` **sem** a propagação D-3 para `comanda_payments`; (b) a função de 9 args permanece exposta a `authenticated` permitindo reversão em caixa fechado **sem** `p_audit_pin`; e (c) `reversal.ts:145` ignora `source_type === 'comanda_payment'` para publicação de `CheckoutReverted`. | `20261105120000:173-188`; `20261127203500:481-650`; `src/lib/finance/reversal.ts:95-106,145` |
| **RN-EFC-09** | 🟢 | **Bugs confirmados em `src/lib/banking/ofxParser.ts`:** (a) linha `60` exige `fitid` no OFX (`if (fitid && trnAmtRaw)`), descartando lançamentos OFX sem `<FITID>`; (b) linha `115` aplica `.replace(/\./g, '').replace(',', '.')` em todo CSV, multiplicando valores decimais com ponto (`-150.50` → `-15050`, inflação `100x`); (c) linha `133` monta `fitid` CSV sem índice de ocorrência, colidindo dois débitos idênticos no mesmo dia; (d) linhas `167-171` envolvem `parseOfxContent` em `try/catch` para cair em `parseCsvContent`, porém `parseOfxContent` retorna objeto vazio em vez de lançar erro, tornando o fallback morto. | `src/lib/banking/ofxParser.ts:54-75,115,133,166-171` |
| **RN-EFC-10** | 🟢 | **Resumo estático e operação não-atômica em `bankReconciliationService`:** `getSummary` calcula `reconciledStatementSum` sem utilizá-lo (`381`), fixa `systemBalance: bankBalance` e `difference: 0` (`390-391`), e `reconciliationPercentage` assume `100` quando `totalCount === 0`; `createAndReconcile` (`316-351`) insere em `transactions` e chama `reconcile_bank_transaction` em chamadas distintas (risco de transação órfã). | `services/bankReconciliationService.ts:316-351,356-398` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-EFC-01** | 🟢 | Reverter receitas de caixa de forma auditada (`finance_reverse_transaction`) com controle de competência, PIN em caixa fechado e emissão `CheckoutReverted` (`H2-8`). | RN-EFC-01, RN-EFC-02, RN-EFC-08 |
| **RF-EFC-02** | 🟢 | Consultar e persistir o método padrão de reembolso e as regras financeiras do tenant com defaults resilientes. | RN-EFC-03 |
| **RF-EFC-03** | 🟢 | Validar consumo/crédito na Carteira do Cliente considerando saldo pré-pago + limite de fiado, atualizar saldo e consolidar totais/cobrança. | RN-EFC-04, RN-EFC-05 |
| **RF-EFC-04** | 🟢 | Importar extratos `.ofx`/`.csv`/`.txt` no modal de Contas a Pagar para baixar títulos pendentes, criar despesas ou ignorar sem duplicar registros. | RN-EFC-06 |
| **RF-EFC-05** | 🟢 | Gerenciar contas bancárias e conciliar lançamentos `.ofx`/`.csv` completos contra `transactions` (vincular, desvincular, ignorar, criar e conciliar). | RN-EFC-07, RN-EFC-09, RN-EFC-10 |
| **RF-EFC-06** | 🟡 | Corrigir colisão de overload em `finance_reverse_transaction`, propagação `H2-8` em `comanda_payment`, bugs do `ofxParser.ts` e cálculo real de saldo em `getSummary`. | RN-EFC-08, RN-EFC-09, RN-EFC-10 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Segurança e Atomicidade SQL (`R-02`):** `finance_reverse_transaction` (`20261105120000`) serializa concorrência com `pg_advisory_xact_lock` e `SELECT ... FOR UPDATE`, validando `verify_audit_pin` no servidor SQL antes de qualquer escrita — porém comprometido enquanto existir o overload paralelo de 9 args (`RN-EFC-08`).
- 🟢 **Timeouts de RPC:** `reversal.ts` e `refundConfig.ts` impõem limite explícito de `30.000 ms` (`30s`).
- 🟢 **Compatibilidade Staging vs PROD:** `reversal.ts:190-195` usa `.select('*')` em `service_execution_participants` para evitar `PGRST204` devido à divergência `staff_id` vs `professional_id`.

---

## 6. Critérios de Aceitação

### Cenário 1: Enforcement de PIN R-02 na reversão de caixa confirmado (🟢 / 🟡)
```gherkin
Dado uma transação paga cuja competência cai em uma "business_date" com "cash_closings.status = 'confirmed'"
Quando "reverseFinancialTransaction" envia os 10 parâmetros incluindo "auditPin = null"
Então "finance_reverse_transaction" (10 args) bloqueia com "Ajuste retroativo em caixa fechado exige PIN de gerente"
E após correção da colisão RN-EFC-08 (removendo a sobrecarga de 9 args), nenhum cliente consegue burlar o PIN omitindo o 10o argumento
```

### Cenário 2: Cobrança na carteira combina saldo negativo e limite de fiado (🟢)
```gherkin
Dado um cliente com "currentBalance = -50.00" e "creditLimit = 100.00"
Quando "validateChargeToAccount(wallet, 40.00)" é executado
Então "availableLimit" resulta em R$ 50,00 e "allowed = true"
E quando "amountToCharge = 60.00", retorna "allowed = false" com mensagem de limite insuficiente (Faltam R$ 10.00)
```

### Cenário 3: Parser CSV bancário não pode inflar valores decimais com ponto (🟢 / 🟡)
```gherkin
Dado um arquivo CSV contendo uma coluna de valor "-150.50" (ponto decimal)
Quando "parseCsvContent" ("src/lib/banking/ofxParser.ts:115") processa a linha após a correção RN-EFC-09
Então o valor interpretado deve ser "-150.50" (e não "-15050")
```

### Cenário 4: Resumo de conciliação bancária deve refletir saldo real conciliado (🟢 / 🟡)
```gherkin
Dado uma conta bancária com "bank_statement_transactions" nos status "reconciled", "pending" e "ignored"
Quando "bankReconciliationService.getSummary" calcula os totais após a correção RN-EFC-10
Então "systemBalance" e "difference" refletem os valores conciliados calculados em vez de retornarem "difference = 0" fixo
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-EFC-01, RF-EFC-06 (Overload + `H2-8` + `ofxParser` decimal 100x) | **Must** | Elimina regressão de segurança R-02, garante propagação D-3/`H2-8` e impede erro financeiro `100x` em CSV. |
| RF-EFC-02, RF-EFC-03 | **Must** | Governa regras de reembolso e limites de crédito/fiado por cliente. |
| RF-EFC-04, RF-EFC-05 | **Should** | Automação e controle de conciliação bancária simples e completa. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `supabase/migrations/20261105120000_add_audit_pin_and_retroactive_adjustment.sql` | Drop 9-args + `finance_reverse_transaction` 10-args (`173-395`) | 🟢 (`170-398`) |
| `supabase/migrations/20261127203500_adr059_fase_a_split_payment_mirror_and_business_rules.sql` | Sobrecarga 9-args `finance_reverse_transaction` com propagação D-3 (`481-650`) | 🟢 |
| `src/lib/finance/reversal.ts` | `reverseFinancialTransaction` e publicação `CheckoutReverted` `H2-8` (`1-300`) | 🟢 (`1-300`) |
| `src/lib/finance/refundConfig.ts` | `REFUND_METHODS`, `getTenantRefundMethod`, `upsertTenantRefundMethod` (`1-120`); linhas `121-125` não lidas | 🟢 (`1-120`) / 🔴 (`121-125`) |
| `src/lib/finance/businessRules.ts` | `getTenantBusinessRules`, `upsertTenantBusinessRules` (`253-312`) | 🟢 (`1-312`) |
| `domain/clientWallet/walletEngine.ts` | `validateChargeToAccount`, `calculateNewBalance`, `calculateWalletSummary`, `generateWhatsAppDebtMessage` (`1-160`); linhas `161-177` não lidas | 🟢 (`1-160`) / 🔴 (`161-177`) |
| `domain/expenses/{bankReconciliation,reconciliationLogRepository}.ts` | Parsing OFX/CSV débitos, match `±0.01`/`±3d`, logs + `localStorage` | 🟢 |
| `src/lib/banking/ofxParser.ts` | `parseOfxContent` (`36-86`), `parseCsvContent` (`88-152`), `parseBankStatementFile` (`154-172`) | 🟢 (`1-172`) |
| `services/bankReconciliationService.ts` | `listBankAccounts`..`getSummary` (`1-399`) | 🟢 (`1-399`) |
| `pages/{Cashflow,CashLedger,Expenses,AccountsReceivable}.tsx`, `src/lib/finance/discountAudit.ts`, `domain/expenses/expensesAnalytics.ts` | Camada visual e análises financeiras não inspecionadas diretamente | 🔴 |
