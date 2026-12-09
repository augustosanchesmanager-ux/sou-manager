# Plano de Tarefas e Verificação — Fechamento de Caixa Diário (`fechamento-caixa-diario`)

> **Módulo:** [financeiro-fechamento-caixa](../tasks.md)
> **Unit:** `11/36` (Sub-unit `1/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`

---

## 1. Pré-requisitos

- 🟢 Leitura completa de [requirements.md](requirements.md), [design.md](design.md) e do módulo pai [financeiro-fechamento-caixa/requirements.md](../requirements.md).
- 🟢 Qualquer ajuste em regras de rateio/comissão ou impacto sobre `barber_closings` / `cash_closings` deve preservar integralmente a separação **ADR-001** e receber validação do PO.

---

## 2. Tarefas

### 2.1 Endurecimentos Identificados no Código (🟡)
- [ ] **T-FCD-01 (🟡 Prioritário)**: Atualizar `loadDailySnapshot` (`application/cashClosing/loaders.ts:306-310`) para incluir na lista `extraComandaIds` os IDs de comanda provenientes de transações `source_type === 'comanda_payment'` (`metadata?.comanda_id`), contemplando pagamentos parciais/split `ADR-059` de comandas de dias anteriores.
- [ ] **T-FCD-02 (🟡)**: Corrigir `computeDaySummary` (`application/cashClosing/summary.ts:322-389`):
  - Preservar o estado real `'discrepancy'` em `barberClosingDetails` ao mapear `barberClosingRecords` (em vez de degradar para `'open'` quando `recordStatus !== 'closed'`);
  - Unificar a classificação de `produtosVendidos` e `servicosVendidos` nos indicadores usando `isProductItem` (em vez de `serviceName.includes('Produto')`);
  - Alinhar junto ao PO se `advances` deve ser subtraído de `balance` no cálculo exibido e se indicadores estáticos (`45` min / zeros) terão cálculo real.
- [ ] **T-FCD-03 (🟡)**: Corrigir `closeCashRegister` (`application/cashClosing/operations.ts:70-111`) para executar `upsert` criando registro `'confirmed'` mesmo quando `existing === null` (sem abertura prévia) e gravar `date` das sangrias/suprimentos compatível com a `business_date` selecionada.
- [ ] **T-FCD-04 (🟡)**: Corrigir filtros e mapeamentos de `dailySummaryService.getDailySummary` (`services/dailySummaryService.ts:104-154`):
  - Alinhar `expensesRes` ao intervalo ISO `[startIso, endIso]` (ou confirmar formato persistido na tabela);
  - Mapear `payment_method` para `'credit'`, `'debit'` e `'split'` (além de `'credit_card'` / `'debit_card'` / `'money'`);
  - Excluir registros com status `'reversed'` e `'reversal'` ao somar `commission_records`.

### 2.2 Auditoria de Lacunas Pendentes (🔴)
- [ ] **T-FCD-05 (🔴)**: Ler as caudas não inspecionadas (`loaders.ts:351-358`, `cashCloseUtils.ts:1-224` e `366-737`, `dailySummaryService.ts:261-658`) e as páginas `pages/CashClosingPage.tsx` e `pages/DailySummary.tsx` para mapear fluxos visuais de conferência e disparo de mensagens.

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`application/cashClosing/`, `services/dailySummaryService.ts`)
- [ ] **UT-FCD-01 (🟢)**: `loadDailySnapshot` — testar comportamento *fail-closed* quando `comandaPaymentRepository.getPaymentsByComandaIds` rejeita, carregamento paralelo com fallback de `loadReversals`/`loadDayBarberAdvances` e extração de `extraComandaIds` (incluindo regressão de **T-FCD-01** para `source_type === 'comanda_payment'`).
- [ ] **UT-FCD-02 (🟢)**: `buildComandaDetails` — cobrir precedência de `comanda_payments` sem `reversed_at`, cálculo de `pendingAmount` e distinção produto vs serviço (`product_id`, `serviceMap`, `product_name`).
- [ ] **UT-FCD-03 (🟢)**: `computeDaySummary` — validar dedução de `productsSoldTotal` antes da comissão de serviços, isolamento de `pendingReceived` (fiado), fallback de `productCommissionRate` e exibição correta do status `'discrepancy'` (**T-FCD-02**).
- [ ] **UT-FCD-04 (🟢)**: `openCashRegister`, `saveDraftConference`, `closeBarberCash` e `closeCashRegister` — cobrir criação de evento `'opening'`, classificação `'closed'` vs `'discrepancy'` (`±0.01` BRL), persistência de sangrias/suprimentos e fechamento sem abertura prévia (**T-FCD-03**).
- [ ] **UT-FCD-05 (🟢)**: `dailySummaryService.getDailySummary` — cobrir cálculo de ocupação com `DAILY_SLOT_CAPACITY_PER_STAFF = 10`, fallback `localStorage` de settings/logs e reconhecimento de `'credit'`/`'debit'`/`'split'` (**T-FCD-04**).

---

## 4. Tarefas de Migração de Dados

- 🟢 **Nenhuma migration requerida pelo fechamento diário no escopo atual.**

---

## 5. Ordem Sugerida

1. Fechar leitura das lacunas **T-FCD-05** (`CashClosingPage.tsx`, `DailySummary.tsx` e resto de `dailySummaryService.ts` / `cashCloseUtils.ts`).
2. Implementar bateria de caracterização unitária (**UT-FCD-01** a **UT-FCD-05**).
3. Aplicar correções **T-FCD-01**, **T-FCD-02**, **T-FCD-03** e **T-FCD-04** mediante validação das regras visuais/contábeis com o PO.

---

## 6. Lacunas Pendentes (🔴)

- `application/cashClosing/loaders.ts`: linhas `351–358`.
- `components/financial/cashCloseUtils.ts`: linhas `1–224` e `366–737`.
- `services/dailySummaryService.ts`: linhas `261–658` (formatação de envio, previews e logs).
- `pages/CashClosingPage.tsx` e `pages/DailySummary.tsx`.
