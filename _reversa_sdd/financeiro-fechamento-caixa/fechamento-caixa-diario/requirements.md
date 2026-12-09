# Requisitos — Fechamento de Caixa Diário (`fechamento-caixa-diario`)

> **Módulo:** [financeiro-fechamento-caixa](../requirements.md)
> **Unit:** `11/36` (Sub-unit `1/2` do Módulo `4/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Escopo:** Carregamento do snapshot diário (*Settlement* em regime *fail-closed* — `application/cashClosing/loaders.ts`), consolidação e rateio por profissional (`application/cashClosing/summary.ts`, `components/financial/cashCloseUtils.ts`), ciclo de abertura/conferência/fechamento (`application/cashClosing/operations.ts`) e resumo executivo diário (`services/dailySummaryService.ts`).

---

## 1. Visão Geral

🟢 A sub-unit `fechamento-caixa-diario` documenta toda a engrenagem operacional de fechamento de turno da barbearia: coleta paralela das movimentações do dia (`loadDailySnapshot`), leitura estrita da base liquidada em `comanda_payments` (`fail-closed`), separação entre comissão de serviços e produtos, segregação de fiado retido (`pendingTotal`), conferência individual por barbeiro (`closeBarberCash`), confirmação final do caixa com sangrias e suprimentos (`closeCashRegister`) e geração do resumo executivo diário (`dailySummaryService`).

---

## 2. Responsabilidades

- 🟢 **Carregamento do Snapshot Diário (`application/cashClosing/loaders.ts`)**: buscar transações, agendamentos, recebíveis pendentes, dados de referência (`staff`, `clients`, `services`), fechamentos/eventos e vales ativos em paralelo; compor detalhes de comandas combinando itens e pagamentos válidos (`reversed_at IS NULL`).
- 🟢 **Cálculos de Consolidação e Rateio (`application/cashClosing/summary.ts`, `components/financial/cashCloseUtils.ts`)**: calcular totais (`calculateTotals`), validar diferença física (`validateCashClose`), sintetizar timeline cronológica, indicadores diários e resumos por barbeiro (`buildBarberSummaries`, `computeDaySummary`) respeitando `ADR-001`.
- 🟢 **Operações de Mutação de Caixa (`application/cashClosing/operations.ts`)**: abrir caixa (`openCashRegister`), salvar rascunho de conferência (`saveDraftConference`), fechar caixa individual por barbeiro (`closeBarberCash`), confirmar fechamento diário com sangrias/suprimentos (`closeCashRegister`) e registrar eventos auditáveis (`recordEvent`).
- 🟢 **Resumo Diário Executivo (`services/dailySummaryService.ts`)**: apurar métricas operacionais (capacidade nominal, taxa de ocupação, projeção vs realizado), meios de pagamento, clientes de clube, alertas de despesas e fechamento da equipe via `commission_records`.
- 🔴 **Camada Visual de Caixa e Relatório Diário (`pages/CashClosingPage.tsx`, `pages/DailySummary.tsx`)**: componentes de tela ainda não inspecionados linha a linha nesta unit.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-FCD-01** | 🟢 | **Janela temporal e carregamento paralelo do snapshot diário:** `getDayRange(dateStr)` constrói `[dateStr + 'T00:00:00', +24h - 1ms]` em ISO. `loadDailySnapshot` busca em paralelo transações, agendamentos, recebíveis, equipe/clientes/serviços, fechamentos/eventos e vales (`PayoutRepository.listActiveAdvancesByDateRange`), depois carrega comandas da data acrescidas de `extraComandaIds` (originadas de `transactions` com `source_type === 'comanda'`). | `application/cashClosing/loaders.ts:47-147,280-315` |
| **RN-FCD-02** | 🟢 | **Base liquidada *fail-closed* e tipificação serviço vs produto:** `loadDailySnapshot` exige leitura bem-sucedida de `comandaPaymentRepository.getPaymentsByComandaIds` (propositalmente sem `catch` silencioso) para impedir queda no fallback legado que comissionaria fiado como integral. Em `buildComandaDetails`, pagamentos em `comanda_payments` sem `reversed_at` comandam `paidAmount` (sem pagamentos, apenas `status === 'paid'` assume `cmdTotal`), deixando o restante em `pendingAmount`. Itens são classificados como `'product'` quando possuem `product_id` explícito ou quando não há `service_id` válido mas existe `product_name`. | `application/cashClosing/loaders.ts:163-240,318-333` |
| **RN-FCD-03** | 🟢 | **Dedução de produtos antes da comissão de serviços no Settlement:** em `computeDaySummary`, `productsSoldTotal` é deduzido de `barber.totalReceived` (`servicesReceived = Math.max(0, barber.totalReceived - productsSoldTotal)`) antes de aplicar `commissionRate`, incidindo `productCommissionRate` (fallback `commissionRate`) exclusivamente sobre `productsSoldTotal`. Valores em fiado (`pendingReceived`) não integram `totalReceived` e são destacados em `pendingCommission`. | `application/cashClosing/summary.ts:262-295` |
| **RN-FCD-04** | 🟢 | **Produção bruta, repasse e checklist do profissional:** `computeDaySummary` exclui comandas `'open'` (`openTotal`) de `totalProduced`, calculando `totalProduced = barber.totalReceived + pendingReceived`, `repasse = barber.totalReceived - totalCommissionForBarber`, `expectedCash = paymentMethods['Dinheiro'] || 0`, `checklist.allCommandsClosed = barberOpenComandas.length === 0`, e preenche `advances` a partir de `barberAdvancesByStaff`. | `application/cashClosing/summary.ts:295,326-368` |
| **RN-FCD-05** | 🟢 | **Abertura, conferência em rascunho e fechamento diário:** `openCashRegister` grava `cash_closings` (`status = 'draft'`) e evento `'opening'`. `saveDraftConference` salva contadores de agenda e `financial_summary` em JSON. `closeCashRegister` cria `transactions` (`source_type: 'cash_closing'`, `status: 'completed'`, `payment_method: 'Dinheiro'`) para sangrias (`expense`) e suprimentos (`income`), atualiza o `cash_closings` existente para `'confirmed'`, insere evento `'closing'` e publica `CashClosingCompleted`. `recordEvent` utiliza `businessDateInTimeZone()` (`America/Sao_Paulo`) com log de alerta não-bloqueante (`[SMG][CASH_CLOSING][EVENT]`). | `application/cashClosing/operations.ts:27-146,232-310` |
| **RN-FCD-06** | 🟢 | **Fechamento individual por barbeiro e progresso no dia:** `closeBarberCash` classifica o registro como `'discrepancy'` se `\|countedCash - expectedCash\| > 0.01`, senão `'closed'`, atualiza `barber_closings`, recalcula `barber_closings_count` e `barber_closings_complete` em `cash_closings` e registra evento `'barber_closing'`. | `application/cashClosing/operations.ts:150-228` |
| **RN-FCD-07** | 🟢 | **Resumo Diário Executivo (`dailySummaryService`):** utiliza janela `-03:00` (`startIso`/`endIso`), capacidade nominal fixa `DAILY_SLOT_CAPACITY_PER_STAFF = 10` slots para cada membro retornado por `shouldAppearOnSchedule`, configurações padrão em `localStorage` (`morningTime: '07:30'`, `eveningTime: '21:30'`, `sendIndividualBarber: true`), comandas fechadas (`['paid', 'closed']` por `closed_at`), abertas (`created_at`) e comissões da equipe diretamente via `commission_records` (`status <> 'cancelled'`). | `services/dailySummaryService.ts:12-260` |
| **RN-FCD-08** | 🟡 | **Lacuna `ADR-059` em `loadDailySnapshot`:** `loaders.ts:306-310` só extrai `transactionComandaIds` de transações com `source_type === 'comanda'`, omitindo transações `source_type === 'comanda_payment'` (criadas pelo `register_comanda_payment` e `finance_settle_comanda_split`, cujo ID de comanda reside em `metadata.comanda_id`). Comandas abertas em dia anterior e quitadas hoje via split/parcial ficam de fora de `extraComandaIds`. | `application/cashClosing/loaders.ts:306-314` |
| **RN-FCD-09** | 🟡 | **Mapeamento de `'discrepancy'`, indicadores estáticos e `advances` em `summary.ts`:** (a) `summary.ts:322-330,364` testa `isClosed = recordStatus === 'closed'`, exibindo profissionais já fechados com `'discrepancy'` como `status: 'open'` e `conferenceDone: false`; (b) linhas `375-376` identificam produtos/serviços nos indicadores por `serviceName.includes('Produto')` em vez de `isProductItem`; (c) linhas `382-388` fixam `novosClientes = 0`, `tempoMedioAtendimento = 45` (se houver concluídos), `metaDoDia = 0`, `percentualMeta = 0`, e linhas `338-341` mantêm `discounts = 0` e `balance = totalReceived - totalCommission` sem abater `advances`. | `application/cashClosing/summary.ts:322-389` |
| **RN-FCD-10** | 🟡 | **Riscos em `closeCashRegister`:** `operations.ts:70-111` persiste extras com `date: new Date().toISOString()` mesmo no fechamento de data passada e só faz `upsert` de `'confirmed'` se `existing` não for `null` (embora ainda publique `CashClosingCompleted` e insira evento `'closing'`). | `application/cashClosing/operations.ts:70-145` |
| **RN-FCD-11** | 🟡 | **Divergências de filtro em `dailySummaryService.ts`:** (a) `expensesRes` (`104-110`) compara `transactions.date` contra `targetDateStr` (`YYYY-MM-DD`) sem `[startIso, endIso]`; (b) `closedComandas` (`148-153`) computa `'credit_card' \| 'debit_card'` e `'cash' \| 'money'`, desconsiderando `'credit'`, `'debit'` e `'split'` gravados pelo checkout; (c) leitura de `commission_records` (`118`) exclui apenas `'cancelled'`, mantendo eventual registro `'reversed'`/`'reversal'`. | `services/dailySummaryService.ts:104-154` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-FCD-01** | 🟢 | Carregar o snapshot financeiro completo do dia em paralelo garantindo leitura *fail-closed* de `comanda_payments` válidos (`reversed_at IS NULL`). | RN-FCD-01, RN-FCD-02, RN-FCD-08 |
| **RF-FCD-02** | 🟢 | Calcular fechamento por profissional segregando serviços, produtos (sem bitributação de comissão), fiado retido e vales do dia. | RN-FCD-03, RN-FCD-04, RN-FCD-09 |
| **RF-FCD-03** | 🟢 | Gerenciar ciclo completo de caixa diário e individual (`openCashRegister`, `saveDraftConference`, `closeBarberCash`, `closeCashRegister`, `recordEvent`) com emissão de `CashClosingCompleted`. | RN-FCD-05, RN-FCD-06, RN-FCD-10 |
| **RF-FCD-04** | 🟢 | Gerar o resumo diário executivo com taxa de ocupação, mix de pagamentos, alertas de despesas e fechamento canônico via `commission_records`. | RN-FCD-07, RN-FCD-11 |
| **RF-FCD-05** | 🟡 | Alinhar `loaders.ts`, `summary.ts`, `operations.ts` e `dailySummaryService.ts` aos contratos `ADR-059` (`comanda_payment`, métodos `'credit'/'debit'/'split'`), status `'discrepancy'` e consistência de datas/reversões. | RN-FCD-08, RN-FCD-09, RN-FCD-10, RN-FCD-11 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Paralelismo de Leitura:** `loadDailySnapshot` (`loaders.ts:283-297, 316-325`) e `dailySummaryService.getDailySummary` (`72-119`) paralelizam consultas independentes via `Promise.all`.
- 🟢 **Fuso Horário Operacional:** `recordEvent` emprega `businessDateInTimeZone()` (`America/Sao_Paulo`); `dailySummaryService` fixa offset `-03:00` (`startIso`/`endIso`). *(Atenção: `getDayRange` em `loaders.ts:47-52` usa `new Date(dateStr + 'T00:00:00')` no fuso local da máquina).*
- 🟢 **Segurança Contábil *Fail-Closed*:** falha ao consultar `comandaPaymentRepository.getPaymentsByComandaIds` aborta o `loadDailySnapshot` em vez de mascarar pendências financeiras.

---

## 6. Critérios de Aceitação

### Cenário 1: Abortamento *fail-closed* quando falha a consulta da base liquidada (🟢)
```gherkin
Dado uma chamada para "loadDailySnapshot(tenantId, date)" onde existem comandas no dia
Quando "comandaPaymentRepository.getPaymentsByComandaIds" lança um erro de banco
Então "loadDailySnapshot" propaga a exceção sem retornar snapshot parcial
E não utiliza o status da comanda como substituto para presumir recebimento integral de fiado
```

### Cenário 2: Segregação de produtos evita comissão dupla no fechamento (🟢)
```gherkin
Dado uma comanda recebida de R$ 150,00 composta por R$ 100,00 em serviço (comissão 50%) e R$ 50,00 em produto (comissão 10%)
Quando "computeDaySummary" calcula a comissão do barbeiro
Então "servicesReceived" resulta em R$ 100,00 (R$ 150,00 - R$ 50,00), gerando R$ 50,00 de comissão de serviços
E "commissionProducts" resulta em R$ 5,00, totalizando R$ 55,00 (e não R$ 80,00)
```

### Cenário 3: Fechamento de barbeiro com diferença acima de R$ 0,01 marca discrepância (🟢)
```gherkin
Dado um caixa esperado em dinheiro de R$ 200,00 para um profissional
Quando "closeBarberCash" é executado informando "countedCash = 195.00"
Então grava o registro em "barber_closings" com "status = 'discrepancy'" e "cash_difference = -5.00"
E atualiza os contadores agregados do "cash_closings" do dia e grava evento "barber_closing"
```

### Cenário 4: Resumo diário executivo calcula ocupação por capacidade nominal de 10 slots (🟢)
```gherkin
Dado uma barbearia com 2 barbeiros visíveis na agenda ("shouldAppearOnSchedule = true") e 10 agendamentos ativos no dia
Quando "dailySummaryService.getDailySummary" apura os indicadores operacionais
Então "totalCapacity" resulta em 20 slots e "occupancyRate" em 50%
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-FCD-01, RF-FCD-02, RF-FCD-03 | **Must** | Núcleo crítico de conferência financeira diária e blindagem contra repasse indevido de fiado. |
| RF-FCD-04 | **Should** | Painel gerencial de acompanhamento diário e disparo de resumos. |
| RF-FCD-05 (Endurecimentos `ADR-059`, `discrepancy` e filtros) | **Must** | Elimina pontos cegos com comandas quitadas via `comanda_payment`, barbeiros em divergência e métodos atuais do checkout. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `application/cashClosing/loaders.ts` | `getDayRange` (`47-52`), `loadTransactions`/`Appointments`/`Receivables`/`ReferenceData`/`Closings`/`Reversals`/`DayBarberAdvances` (`56-147`), `buildComandaDetails` (`163-240`), `loadComandasWithDetails` (`242-276`), `loadDailySnapshot` (`280-350`); linhas `351-358` não lidas | 🟢 (`1-350`) / 🔴 (`351-358`) |
| `application/cashClosing/summary.ts` | `calculateTotals` (`34-66`), `validate` (`70-75`), `computeDaySummary` (`79-412`, incluindo rateio de produtos `262-295`, `barberClosingDetails` `243-368` e `indicators` `370-390`) | 🟢 (`1-412`) |
| `application/cashClosing/operations.ts` | `openCashRegister` (`27-63`), `closeCashRegister` (`67-146`), `closeBarberCash` (`150-228`), `saveDraftConference` (`232-279`), `recordEvent` (`283-310`) | 🟢 (`1-310`) |
| `components/financial/cashCloseUtils.ts` | `validateCashClose` (`233-240`), `buildPaymentMethodRows` (`244-263`), `buildBarberSummaries` (`286-365`); restante não lido | 🟢 (`225-365`) / 🔴 (`1-224`, `366-737`) |
| `services/dailySummaryService.ts` | `getDailySummary` (`49-260`, queries paralelas, capacidade `10` slots, `commission_records`); linhas `261-658` não lidas | 🟢 (`1-260`) / 🔴 (`261-658`) |
| `pages/CashClosingPage.tsx`, `pages/DailySummary.tsx` | Telas React de fechamento de caixa e resumo diário | 🔴 |
