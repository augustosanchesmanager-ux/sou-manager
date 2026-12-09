# `financeiro-fechamento-caixa` — Design Técnico

> Unit `10/36` (Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Visão arquitetural da camada de fechamento de caixa (*Settlement*), reversões imutáveis (`H2-8`), motor de regras financeiras e conciliação bancária OFX/CSV.

---

## 1. Interface e Contratos Internos

### 1.1 Fechamento de Caixa (`application/cashClosing/` & `cashCloseUtils.ts`) — `🟢 CONFIRMADO`
- **`openCashRegister(params: OpenCashParams): Promise<void>`** (`operations.ts:27-63`)
- **`closeCashRegister(params: CloseCashParams): Promise<void>`** (`operations.ts:67-146`)
- **`closeBarberCash(params: CloseBarberCashParams): Promise<void>`** (`operations.ts:150-228`)
- **`saveDraftConference(params: SaveConferenceParams): Promise<void>`** (`operations.ts:232-260+`)
- **`calculateTotals(entries, extras): TotalsData`** (`summary.ts:34-66`) — função pura síncrona.
- **`computeDaySummary(params): DaySummaryResult`** (`summary.ts:79-260+`) — função pura consolidadora.
- **`validateCashClose(totalExpected, totalReceived): CashCloseValidation`** / **`buildBarberSummaries(comandas, staffMap): BarberSummary[]`** (`cashCloseUtils.ts:233-365`).

### 1.2 Reversões e Regras Financeiras (`src/lib/finance/`) — `🟢 CONFIRMADO`
- **`reverseFinancialTransaction(input: ReverseFinancialTransactionInput): Promise<ReverseFinancialTransactionResult>`** (`reversal.ts:60-260`): valida inputs, gera chave `finance-reversal-${originalTransactionId}-...` caso omitida, aciona `finance_reverse_transaction` com `p_audit_pin` e publica `CheckoutReverted` para `source_type === 'comanda'`.
- **`resolveTenantBusinessRules(raw?, fallbackRefundMethod?): TenantBusinessRules`** (`businessRules.ts:86-163`).
- **`deriveComandaPaymentState(input: DeriveComandaPaymentStateInput): DerivedComandaPaymentState`** (`businessRules.ts:208-235`).

### 1.3 Conciliação Bancária (`domain/expenses/`, `services/bankReconciliationService.ts`) — `🟢 CONFIRMADO`
- **`parseBankStatementFile(filename, content): ParsedBankStatementResult`** (`domain/expenses/bankReconciliation.ts:313-322`) e **`matchBankEntriesToPayables(entries, pendingPayables, alreadyReconciledKeys): ReconciliationItem[]`** (`343-400`).
- **`listReconciledExternalKeys(supabase, tenantId): Promise<Set<string>>`** / **`recordReconciliationLog(supabase, input): Promise<{ persistedToDb, duplicate }>`** (`reconciliationLogRepository.ts:59-130`).
- **`bankReconciliationService`** (`services/bankReconciliationService.ts:14-250+`): `listBankAccounts`, `createBankAccount`, `importStatement`, `listStatementTransactions`, `findCandidates`.

---

## 2. Fluxo Principal e Estados

### 2.1 Fluxo Integrado: Fechamento de Caixa, Reversão H2-8 e Conciliação OFX/CSV (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    Open["openCashRegister(tenantId, date, userId)"] --> Draft["Upsert cash_closings (status = 'draft') + event 'opening'"]
    Draft --> Barber["closeBarberCash(barberId, countedCash, expectedCash)"]
    Barber --> BarberDiff{"|counted - expected| <= 0.01?"}
    BarberDiff -->|"Sim"| StClosed["barber_closings = 'closed'"]
    BarberDiff -->|"Nao"| StDisc["barber_closings = 'discrepancy'"]
    StClosed --> CloseDay["closeCashRegister(countedCash, extras, totals)"]
    StDisc --> CloseDay
    CloseDay -->|"extras > 0"| TxExtras["transactionRepository.createBulk (source_type = 'cash_closing')"]
    CloseDay -->|"sem extras"| UpsertConf
    TxExtras --> UpsertConf["Atualiza cash_closings existente para 'confirmed' + event 'closing'"]
    UpsertConf --> PubCash["appEventBus.publish('CashClosingCompleted')"]

    BankUp["Upload extrato (.ofx / .csv / .txt) no modal Despesas"] --> ParseExp["parseBankStatementFile -> extrai apenas debitos"]
    ParseExp --> Dedupe["Cruza com expense_reconciliation_logs + localStorage"]
    Dedupe --> MatchPay["matchBankEntriesToPayables (+-0.01 BRL, +-3 dias)"]
    MatchPay -->|"already_reconciled"| Skip["Ja baixado anteriormente"]
    MatchPay -->|"suggested"| ConfirmPay["onPayPayable + recordReconciliationLog ('matched_payable')"]
    MatchPay -->|"unmatched"| NewExp["onCreateExpenseTransaction + recordReconciliationLog ('created_expense')"]
```

### 2.2 Máquina de Estados de Caixa (`_reversa_sdd/state-machines.md:132-151`) — `🟢 CONFIRMADO`

```mermaid
stateDiagram-v2
    state "Caixa Diario (cash_closings)" as Caixa {
        [*] --> draft : openCashRegister ('opening')
        draft --> confirmed : closeCashRegister ('closing')
        confirmed --> adjusted : ajuste / auditoria (inferido)
    }
    state "Caixa por Barbeiro (barber_closings)" as Barbeiro {
        [*] --> open : abertura do expediente
        open --> closed : closeBarberCash (|diff| <= 0.01)
        open --> discrepancy : closeBarberCash (|diff| > 0.01)
        discrepancy --> closed : conferencia / ajuste gerencial (inferido)
    }
```

---

## 3. Fluxos Alternativos

- 🟢 **Conciliação de Conta Bancária Completa (`pages/BankReconciliation.tsx`) vs Modal Simples de Despesas (`SimpleBankReconciliationModal.tsx`)**:
  - O **Modal Simples de Despesas** aceita `.ofx`, `.csv` e `.txt` (`321`), processa **somente saídas** em memória e cruza contra **Contas a Pagar `'pending'`** (`±0,01` BRL, `±3` dias), registrando apenas chaves externas em `expense_reconciliation_logs` (com fallback `localStorage`).
  - A **Tela Completa `BankReconciliation`** aceita estritamente `.ofx` e `.csv` (`1025`), persiste todas as linhas (entradas **e** saídas) no banco via `import_bank_statement_transactions` em `bank_statement_transactions`, e cruza contra `transactions` (`findCandidates` em `±4` dias com score `0–100`).
- 🟢 **Fallback sem tabela `expense_reconciliation_logs`**: se a tabela não estiver criada no schema (`42P01` ou `PGRST205`), `reconciliationLogRepository` continua operando em modo resiliente usando apenas a lista em `localStorage` (`smg.f5.reconciled.<tenantId>`).
- 🟢 **Reversão de transação que não vem de comanda**: em `reverseFinancialTransaction` (`reversal.ts:145`), caso `originalTx.source_type !== 'comanda'`, retorna `ReverseFinancialTransactionResult` normalmente após a RPC sem tentar ler itens ou emitir `CheckoutReverted`.

---

## 4. Dependências

| Camada / Módulo | Artefatos | Uso |
|---|---|---|
| **Domínio Financeiro & Eventos** | `cashClosingRepository`, `barberClosingRepository`, `cashClosingEventRepository`, `transactionRepository`, `appEventBus` | Persistência de caixas/eventos e publicação de `CashClosingCompleted` / `CheckoutReverted`. |
| **Motor de Comissões (H2-8)** | `domain/commission/calculate.ts` (`resolveFinancialBase`, `calculateCommissionValue`), `src/lib/staff/roles.ts` | Apenas dentro do pós-processamento de `reverseFinancialTransaction` para recompor `originalCommission` no evento `CheckoutReverted`. |
| **Comandas & Rótulos (`M3`)** | `getPaymentMethodLabelFromString`, `refundConfig.ts` (`REFUND_METHODS`), `comanda_items`, `service_execution_participants` | Tradução de métodos e base de cálculo de estorno proporcional. |
| **Banco / RPCs PostgreSQL** | `finance_reverse_transaction`, `import_bank_statement_transactions`, `get_tenant_business_rules`, `upsert_tenant_business_rules` | Execução transacional e persistência auditada. |

---

## 5. Decisões de Design Identificadas

- 🟢 **`ADR-001` / `ADR-002` (Retroativo)**: separação absoluta entre comissão teórica (`domain/commission/`) e fechamento de caixa (`application/cashClosing/`), onde fiado permanece retido em `pendingTotal` e nunca entra no cálculo de repasse disponível do caixa.
- 🟢 **`ADR-030` / `H2-8`**: na reversão financeira de comanda, `reversal.ts` re-executa a fórmula canônica item-a-item sobre `comanda_items` e `service_execution_participants` (com `.select('*')` resistente à divergência de coluna entre staging e PROD) para emitir `CheckoutReverted`.
- 🟢 **Deduplicação Determinística de Extrato**: quando um lançamento OFX não possui `FITID` ou vem em CSV sem ID nativo, `bankReconciliation.ts` gera chave estável via FNV-1a incorporando `occurrenceIndex` para suportar dois pagamentos idênticos no mesmo dia sem colisão nem falso duplicado em re-upload.

---

## 6. Estado Interno

- 🟢 **`summary.ts` (`calculateTotals`, `computeDaySummary`)** e **`domain/expenses/bankReconciliation.ts`**: 100% puros e *stateless*.
- 🟢 **`SimpleBankReconciliationModal.tsx`**: usa `lockRef` (conjunto de `externalKey` em processamento) e `batchLockRef` contra duplo clique no processamento individual e em lote (`handleConfirmAllSuggested`).
- 🟢 **`reconciliationLogRepository`**: mantém estado secundário persistente no cliente em `localStorage` (`smg.f5.reconciled.${tenantId}`).

---

## 7. Observabilidade

- 🟢 **Eventos de Domínio**: `CashClosingCompleted` (`operations.ts:127-145`) e `CheckoutReverted` (`reversal.ts:258-260`).
- 🟢 **Trilha em Banco**: `cash_closing_events` (`'opening'`, `'barber_closing'`, `'closing'`), `financial_reversals`, `expense_reconciliation_logs` e `cash_closings` (`total_difference`, `barber_closings_count`).
- 🟢 **Logs**: `[SMG][CASH_CLOSING]`, `[reversal]`, `[reversal][H2-8]` e `[reconciliationLogRepository]`.

---

## 8. Riscos e Lacunas

- 🟡 **Risco Crítico 1 — Colisão de Overload em `finance_reverse_transaction` (`20261105120000` vs `20261127203500`)**:
  - `20261105120000:177-187` cria `public.finance_reverse_transaction` com **10 parâmetros** (`p_audit_pin TEXT DEFAULT NULL`);
  - `20261127203500:481-491` cria outra sobrecarga com **9 parâmetros** (sem `p_audit_pin`), onde foi adicionada a lógica D-3 de propagar `reversed_at` para `comanda_payments` e reabrir comanda `paid -> open`;
  - Como `src/lib/finance/reversal.ts:95-106` envia os **10 parâmetros**, o PostgreSQL resolve sempre para a sobrecarga de `20261105120000`, deixando a propagação D-3 inativa nesse fluxo! Além disso, `reversal.ts:145` verifica apenas `originalTx?.source_type === 'comanda'`, deixando reversões de `source_type = 'comanda_payment'` sem emissão de `CheckoutReverted`.
- 🟡 **Risco 2 — `closeCashRegister` sem `existing` e data de sangria/suprimento (`operations.ts:70-111`)**:
  - Se `openCashRegister` não tiver sido chamado para `date` (`existing === null`), `closeCashRegister` não insere `cash_closings` (`status = 'confirmed'`), mas ainda assim grava evento `'closing'` e publica `CashClosingCompleted` com `closingId: ''`.
  - Extras (`sangria`/`suprimento`) são gravados com `date: new Date().toISOString()` mesmo quando fechando caixa de data anterior.
- 🟡 **Risco 3 — Métricas parciais em `computeDaySummary` (`summary.ts:114,230`)**: `validation` executa `validateCashClose(totalExpected, totalExpected)` (diferença sempre zero) e `dailyAudit.reaberturas` é constante `0`.
- 🟡 **Divergência entre os 2 parsers OFX/CSV**: existem dois parsers distintos (`domain/expenses/bankReconciliation.ts` para o modal de Despesas e `src/lib/banking/ofxParser.ts` para a tela completa), e a tela `pages/BankReconciliation.tsx` exibe comentário no serviço mencionando `±3 dias` (`services/bankReconciliationService.ts:155`), mas o default em código é `daysTolerance = 4` (`line 160`).
- 🔴 **Lacunas Reservadas para Units `11/36` e `12/36`**: `application/cashClosing/loaders.ts`, `pages/{CashClosingPage,Cashflow,CashLedger,Expenses,AccountsReceivable,DailySummary}.tsx`, `services/dailySummaryService.ts`, caudas de `operations.ts`, `summary.ts`, `cashCloseUtils.ts`, `reversal.ts`, `businessRules.ts`, `bankReconciliationService.ts` e corpo completo de `src/lib/banking/ofxParser.ts` e `20261105120000`.
