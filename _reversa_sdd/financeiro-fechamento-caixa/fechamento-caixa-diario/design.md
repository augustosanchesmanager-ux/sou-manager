# Design Técnico — Fechamento de Caixa Diário (`fechamento-caixa-diario`)

> **Módulo:** [financeiro-fechamento-caixa](../design.md)
> **Unit:** `11/36` (Sub-unit `1/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Foco técnico:** Arquitetura de carregamento de snapshot, cálculo de *Settlement* por profissional, operações transacionais de abertura/fechamento e agregação do resumo diário.

---

## 1. Interface e Contratos

### 1.1 Loaders (`application/cashClosing/loaders.ts:47-350`) — `🟢 CONFIRMADO`
- **`getDayRange(dateStr): { start, end }`**
- **`loadTransactions(tenantId, start, end)`**, **`loadAppointments(tenantId, start, end)`** (lança `CashClosingError` código `'LOAD_APPOINTMENTS'`), **`loadReceivables(tenantId)`**, **`loadReferenceData(tenantId)`**
- **`loadClosings(tenantId, date)`**: retorna `{ cashClosing, barberClosings, events }`
- **`loadReversals(tenantId, transactionIds)`** e **`loadDayBarberAdvances(tenantId, start, end)`**: retornam fallback vazio (`[]` / `{}`) com `console.warn` em falha
- **`loadComandasWithDetails(tenantId, start, end, staffMap, clientMap, serviceMap, payments?, extraComandaIds?)`**
- **`loadDailySnapshot(tenantId, date): Promise<CashClosingSnapshot>`**

### 1.2 Operações e Consolidação (`operations.ts`, `summary.ts`, `cashCloseUtils.ts`) — `🟢 CONFIRMADO`
- **Operações (`operations.ts:27-310`)**: `openCashRegister`, `closeCashRegister`, `closeBarberCash`, `saveDraftConference`, `recordEvent`.
- **Consolidação (`summary.ts:34-412`)**: `calculateTotals(entries, extras)`, `validate(totalExpected, countedCash)`, `computeDaySummary(params)`.
- **Utilitários (`cashCloseUtils.ts:233-365`)**: `validateCashClose`, `buildPaymentMethodRows`, `buildBarberSettlementLines`, `buildBarberSummaries`.

### 1.3 Resumo Diário (`services/dailySummaryService.ts:44-260`) — `🟢 CONFIRMADO`
- **`dailySummaryService.getDailySummary(tenantId, targetDateStr, tenantName?)`**: retorna `DailySummaryPayload` parcial/completo com métricas operacionais, `staffOccupancy`, `clubClients`, `financialAlerts`, `staffClosing` e `openComandasFormatted`.

---

## 2. Fluxo Principal

### 2.1 Pipeline de Snapshot Diário e Fechamento (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    Req["loadDailySnapshot(tenantId, date)"] --> Range["getDayRange(date) -> start / end ISO"]
    Range --> P1["Promise.all: transactions, appointments, receivables, staff/clients/services, closings, advances"]
    P1 --> ExtraIds["Extrai IDs com source_type == 'comanda'"]
    ExtraIds --> LoadCmd["loadComandasWithDetails (comandas do dia + extraComandaIds + itens)"]
    LoadCmd --> P2["Promise.all: loadReversals e comandaPaymentRepository.getPaymentsByComandaIds (fail-closed)"]
    P2 --> BuildDet["buildComandaDetails -> paidAmount vs pendingAmount por comanda"]
    BuildDet --> Summarize["buildBarberSummaries + computeDaySummary (deduz productsSoldTotal de servicesReceived)"]
    Summarize --> CloseBarber["closeBarberCash -> status 'closed' ou 'discrepancy' (+-0.01)"]
    CloseBarber --> CloseDay["closeCashRegister -> extras 'cash_closing' + 'confirmed' + CashClosingCompleted"]
```

---

## 3. Fluxos Alternativos

- 🟢 **Fallback legado quando não existem linhas em `comanda_payments` (`loaders.ts:217-219`)**: se `cmdPayments.length === 0`, apenas comandas com `cmd.status === 'paid'` assumem `paidAmount = cmdTotal`; todos os demais status assumem `paidAmount = 0` e `pendingAmount = cmdTotal`.
- 🟢 **Degradação parcial de dados auxiliares (`loaders.ts:121-146`, `operations.ts:307-309`)**: falhas ao carregar estornos (`loadReversals`), vales do dia (`loadDayBarberAdvances`) ou gravar evento avulso (`recordEvent`) geram apenas `console.warn` sem abortar o fechamento, enquanto `loadAppointments` lança `CashClosingError` e `comandaPaymentRepository.getPaymentsByComandaIds` opera estritamente *fail-closed*.
- 🟢 **Configurações de disparo offline/local (`dailySummaryService.ts:24-42`)**: `getStoredSettings` e `getStoredLogs` lêem/recorrem ao `localStorage` (`smg_daily_summary_settings_<tenantId>` e `smg_daily_summary_logs_<tenantId>`).

---

## 4. Dependências

| Camada | Artefatos | Uso |
|---|---|---|
| **Repositórios de Domínio** | `cashClosingRepository`, `barberClosingRepository`, `cashClosingEventRepository`, `transactionRepository`, `comandaRepository`, `comandaItemRepository`, `comandaPaymentRepository`, `receivableRepository`, `staffRepository`, `clientRepository`, `serviceRepository`, `appointmentRepository`, `financialReversalRepository`, `PayoutRepository` | Montagem do snapshot diário e persistência de fechamentos/extras. |
| **Eventos & Datas** | `appEventBus` (`CashClosingCompleted`), `businessDateInTimeZone`, `shouldAppearOnSchedule` | Emissão do fechamento e regra de fuso/exibição na agenda. |
| **Tabelas (`dailySummaryService`)** | `appointments`, `comandas`, `staff`, `transactions`, `commission_records` | Leitura direta via `supabase` client para montar o painel executivo. |

---

## 5. Decisões de Design Identificadas

- 🟢 **Contrato *Fail-Closed* em `loadDailySnapshot`**: `comandaPaymentRepository.getPaymentsByComandaIds` é chamada propositalmente fora de blocos `try/catch` tolerantes porque qualquer silenciamento reverteria ao fallback legado (`cmd.status === 'paid'`), mascarando recebimentos parciais ou fiado.
- 🟢 **Separação *Expand and Contract* na Liquidação por Item**: `productsSoldTotal` é sempre subtraído de `totalReceived` antes do cálculo de comissão de serviços (`summary.ts:291-294`) evitando pagamento duplicado sobre vendas mistas no balcão.
- 🟢 **Fonte Canônica de Comissões no Resumo Executivo**: ao contrário do fechamento de caixa (*Settlement* `ADR-001`), a seção de fechamento da equipe em `dailySummaryService.ts:210-236` consulta `commission_records` reais (`status <> 'cancelled'`).

---

## 6. Estado Interno

- 🟢 **`loaders.ts` e `summary.ts`**: funções puras ou *loaders stateless* operando sobre `Map`/`Set` transitórios (`itemsByComanda`, `paymentsByComanda`, `byBarber`, `commissionByStaff`).
- 🟢 **`dailySummaryService.ts`**: utiliza `localStorage` para configurações e histórico de logs de resumo por `tenantId`.

---

## 7. Observabilidade

- 🟢 **Eventos & Barramento**: evento `'opening'`, `'barber_closing'` e `'closing'` em `cash_closing_events`; evento de domínio `CashClosingCompleted` (`operations.ts:127-145`) com `expectedBalance`, `countedBalance`, `difference`, `extrasCount` e `hasDiscrepancy`.
- 🟢 **Logs Estruturados**: `[SMG][CASH_CLOSING]`, `[SMG][CASH_CLOSING][EVENT]`, `[SMG][CASH_CLOSING][REVERSALS]` e `[SMG][CASH_CLOSING][ADVANCES]`.

---

## 8. Riscos e Lacunas

- 🟡 **Risco 1 — Cegueira de `loadDailySnapshot` para transações `source_type = 'comanda_payment'` (`loaders.ts:306-310`)**: ao buscar `extraComandaIds` somente onde `t.source_type === 'comanda'`, comandas abertas em datas passadas que receberam pagamento parcial/split hoje (`source_type === 'comanda_payment'` criado pelo `ADR-059`) ficam ausentes caso não tenham `created_at` dentro do intervalo `[start, end]`.
- 🟡 **Risco 2 — Barbeiros em `'discrepancy'` exibidos como `'open'` (`summary.ts:322-330,364`)**: `const isClosed = recordStatus === 'closed'` trata `'discrepancy'` como não fechado (`status: 'open'`, `conferenceDone: false`) no resumo visual da equipe.
- 🟡 **Risco 3 — Heurística e campos fixos em `summary.ts` (`338-389`)**: contagem de indicadores usa `i.serviceName.includes('Produto')` em vez de `isProductItem`; `novosClientes`, `metaDoDia`, `percentualMeta` e `discounts` são `0`; `tempoMedioAtendimento` retorna `45` fixo; e `balance` iguala `repasse` sem deduzir `advances`.
- 🟡 **Risco 4 — `closeCashRegister` sem registro prévio e data das sangrias (`operations.ts:70-111`)**: ignora gravação de `cash_closings` se `existing === null` e grava `transactions.date = new Date().toISOString()` para extras de fechamentos retroativos.
- 🟡 **Risco 5 — Filtros legados em `dailySummaryService.ts` (`104-154`)**: filtro de despesas compara `date` por string curta `YYYY-MM-DD`; breakdown por meio não reconhece `'credit'`, `'debit'` e `'split'` atuais do checkout; query de `commission_records` não filtra `'reversed'`/`'reversal'`.
- 🔴 **Lacunas Não Inspecionadas**: linhas `351-358` de `loaders.ts`, `1-224` e `366-737` de `cashCloseUtils.ts`, `261-658` de `dailySummaryService.ts`, além de `pages/CashClosingPage.tsx` e `pages/DailySummary.tsx`.
