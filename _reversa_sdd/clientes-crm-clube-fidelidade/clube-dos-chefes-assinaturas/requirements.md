# Requisitos — Clube dos Chefes: Planos, Assinaturas, Recebíveis e Créditos (`clube-dos-chefes-assinaturas`)

> **Subunidade:** `17/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration lidos) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / pendente em PROD)

---

## 1. Visão Geral e Propósito (`🟢 CONFIRMADO`)

Esta subunidade especifica integralmente o domínio **Club dos Chefes** (`domain/chefClub/`, `application/chefClub/`, RPCs transacionais e migrations `20260510160820`, `20260903000002`, `20261114230000` e `20261119200000`): gestão de planos recorrentes (`customer_plans`), ciclo de vida de assinaturas (`customer_subscriptions`), faturamento mensal de recebíveis com auditoria de cancelamento (`customer_subscription_receivables`, `receivable_cancel_audit`), normalização e consumo de créditos por serviço com herança familiar para dependentes (`customer_credits`, `clientCreditCheck`, `deduct_chef_club_credits`) e agenda recorrente com *yield management* (`ADR-038`).

Conforme `AGENTS.md` e `_reversa_sdd/permissions.md:23,36,122`, o módulo Club dos Chefes é um módulo interno do `SMG Barber` (não um SaaS isolado), restrito à vertical `'barber'` (bloqueado em `'estetica'`) e habilitado somente a partir do plano `'pro'` (`ModuleRoute(chef_club)` + `ManagerRoute` + `FeatureRoute(chef_club)`).

---

## 2. Regras de Negócio (`RN-CCA-001` a `RN-CCA-014`) (`🟢 CONFIRMADO`)

- **`RN-CCA-001` — Máquina de Estados de Assinatura (`domain/chefClub/types.ts:11`, `validation.ts:13-63`):**
  - Estados suportados: `'active' | 'past_due' | 'paused' | 'canceled'`;
  - Transições válidas em `validateStatusTransition`:
    - `'active'` → `['paused', 'canceled']`
    - `'past_due'` → `['active', 'paused', 'canceled']`
    - `'paused'` → `['active', 'canceled']`
    - `'canceled'` → `[]` (estado **terminal**: nenhuma transição de saída é aceita, exceto autopermutação no mesmo estado);
  - Operações de crédito só ocorrem em `'active' | 'past_due'` (`isCreditOperableStatus`); geração de recebíveis exige `'active' | 'past_due' | 'paused'` (`isReceivableGenerableStatus`).
- **`RN-CCA-002` — Planos com Créditos por Serviço (`domain/chefClub/plan-repository.ts:18-30`, `credits.ts:48-118`):**
  - Planos suportam configuração por `service_credit_map` / `service_credits` em formato array, dicionário por `service_id`, ou fallback legado numérico (`'Credito geral'` com `service_id: ''`), mantendo metadados `monthly_price`, `priority_booking` e `product_discount`.
- **`RN-CCA-003` — Geração Janelada de Recebíveis e Exclusão de Canceladas (`20261114230000:73-197, 437-512`):**
  - `ensure_club_receivable_for_cycle` aborta imediatamente retornando `NULL` quando `v_subscription.status = 'canceled'`, e preserva registros já `'paid' | 'cancelled' | 'refunded'`;
  - Recebíveis são gravados como `'overdue'` se `due_date < current_date` ou `'pending'` caso contrário, com chave de conflito `(subscription_id, billing_cycle_start, billing_cycle_end)`;
  - Tanto `pay_club_receivable` (`410-418`) quanto `generate_club_receivables` (`480-498`) só geram o próximo recebível quando o fim do ciclo vigente estiver dentro da **janela de 5 dias** (`cycle_end::DATE <= current_date + 5`) e a assinatura não estiver cancelada.
- **`RN-CCA-004` — Baixa Financeira, Feature Flag e Renovação de Créditos (`20261114230000:202-434`):**
  - `pay_club_receivable` exige `tenant_has_feature(v_receivable.tenant_id, 'receivables')` (exceto superadmin), `status IN ('pending', 'overdue')` e `transaction_id IS NULL`;
  - Valida integridade entre `subscription`, `customer` e `plan` dentro do mesmo `tenant_id`;
  - Reconstrói o mapa via `build_chef_club_service_balance_map(plan_id)` exigindo `total_credits > 0`;
  - Insere receita `'Receita recorrente Clube do Chefe'` (`type = 'income'`, `status = 'paid'`) em `public.transactions`;
  - Executa `UPSERT ON CONFLICT (subscription_id)` em `customer_credits`, renovando `available_credits = v_total_credits`, zerando `used_credits = 0` e definindo `period_start` / `period_end` para o ciclo pago;
  - Marca recebível como `'paid'`, ativa a assinatura (`cycle_start`, `cycle_end`, `next_billing_date`) caso não esteja cancelada e devolve JSONB `{ receivable, transaction, credits }`.
- **`RN-CCA-005` — Cancelamento Auditado de Recebíveis e Encerramento em Cascata (`20260903000002:9-98`, `20261114230000:569-702`, `application/chefClub/operations.ts:111-156`):**
  - Todo cancelamento (`cancel_club_receivables` ou `cancel_single_club_receivable`) exige `p_cancel_reason` não vazio (`CancelReason`: `'client_request' | 'financial_problem' | 'plan_change' | 'service_dissatisfaction' | 'no_longer_needed' | 'other'`) e grava registro prévio em `public.receivable_cancel_audit` antes do `UPDATE` para `'cancelled'`;
  - `cancelSubscriptionWithReceivables` e `cancelSingleReceivable` (quando `cancelSubscription = true`) publicam `SubscriptionCancelledEvent` no `appEventBus` para propagação assíncrona ao Financeiro/D8 (`ADR-001`).
- **`RN-CCA-006` — Elegibilidade Integral no Checkout e Regra de Produtos (`domain/chefClub/clientCreditCheck.ts:40-197`):**
  - Somente serviços (`service_id` presente) podem ser cobertos por créditos; qualquer item com `product_id` na comanda torna `isFullyCoveredByCredits = false`;
  - Exige assinatura `status = 'active'` (própria ou herdada via `clients.parent_client_id`), `totalAvailable >= totalServicesQuantity` e cobertura de todos os serviços da comanda segundo `service_balance_map` (ou crédito geral quando `serviceBalances.length === 0`).
- **`RN-CCA-007` — Herança Familiar de Créditos no Checkout e Baixa em Massa (`domain/chefClub/clientCreditCheck.ts:78-108`, `20261119200000:136-180`):**
  - Quando o cliente atendido não possui assinatura `active` própria, o sistema consulta `clients.parent_client_id` no mesmo `tenant_id` e utiliza a assinatura ativa do titular responsável (`isInheritedFromParent = true`, registrando referência com ID do dependente em `bulk_close_comandas_with_credits`).
- **`RN-CCA-008` — Exigência de Ciclo Pago Vigente no SQL (`20260510160820:8-249`):**
  - `preview_plan_credit_for_service` e `deduct_chef_club_credits` exigem assinatura `'active'` associada a recebível `status = 'paid'`, `transaction_id IS NOT NULL` cobrindo o timestamp alvo (`billing_cycle_start <= ts <= billing_cycle_end`);
  - `deduct_chef_club_credits` trava a assinatura e `customer_credits` com `FOR UPDATE`, decrementa `available_credits`, incrementa `used_credits` e atualiza o item correspondente dentro de `service_balance_map` via `jsonb_set`.
- **`RN-CCA-009` — Validação Completa de Associação (`resolveMembershipContext`, `application/chefClub/loaders.ts:395-470`):**
  - Exige assinatura `'active'`, janela `cycle_end`/`next_billing_date` válida (`isFutureOrOpenDate`), ao menos um recebível `'paid'` cobrindo `Date.now()` e registro em `customer_credits` com `period_end` não expirado.
- **`RN-CCA-010` — Liquidação Sem Fricção (`settleComandaWithClubCredits`, `clientCreditCheck.ts:202-218`):**
  - Comanda integralmente coberta por créditos do Clube fecha via `closeZeroAmountComanda` com `origin = 'club_credit'` e `source = 'checkout'`, gerando receita/comissão zero na comanda (`FIX-001`).
- **`RN-CCA-011` — Validação Temporal de Ciclo (`domain/chefClub/cycle.ts:12-60`):**
  - `isCycleDateValid`: `null` significa ciclo aberto (válido); strings inválidas retornam `false`; `isFutureOrOpenDate` (usado no checkout/loaders) é permissiva com datas malformadas retornando `true`.
- **`RN-CCA-012` — Status Visual Dinâmico de Recebível (`application/chefClub/receivables.ts:93-106, 129-159`):**
  - Recebível `'pending'` com `due_date < hoje` é exibido como `'overdue'`; apenas `'pending'` e `'overdue'` permitem baixa (`canPayReceivable`) ou cancelamento (`canCancelReceivable`).
- **`RN-CCA-013` — Horários Fixos Recorrentes (`ADR-038`, `domain/chefClub/recurringScheduleService.ts:39-149`):**
  - `day_of_week` entre `0` (Domingo) e `6` (Sábado), `start_time` `HH:mm[:ss]` e `duration_minutes` entre `1` e `480` (default `30`);
  - `calculateSlotDatesInWindow` calcula somente datas dentro da **interseção** `[max(windowStart, cycleStart), min(windowEnd, cycleEnd)]`;
  - `isSlotCollidingWithBlock` bloqueia geração quando há bloqueio `'full_day'` ou sobreposição `'time_range'` (`slotStart < blockEnd && slotEnd > blockStart`).
- **`RN-CCA-014` — Yield Management no Cancelamento de Agendamento (`evaluateCancellationYield`, `recurringScheduleService.ts:152-160`):**
  - Cancelamentos com antecedência `>= 12h` (parâmetro default `leadTimeHoursThreshold = 12`) estornam o crédito; cancelamentos tardios (`< 12h`) ou no-show retêm o crédito como penalidade (`🟡 INFERIDO` assinatura completa além da linha 160).

---

## 3. Requisitos Funcionais (`RF-CCA-001` a `RF-CCA-010`) (`🟢 CONFIRMADO`)

| ID | Descrição | Origem Principal | Confiança |
|---|---|---|---|
| **RF-CCA-001** | Criar, editar, listar e alternar status de planos (`customer_plans`) com definição de créditos por serviço (`service_credit_map`), desconto em produtos e prioridade na agenda. | `domain/chefClub/plan-repository.ts`, `application/chefClub/loaders.ts:30-56, 204-299` | 🟢 CONFIRMADO |
| **RF-CCA-002** | Ativar assinatura de cliente (`activatePlan`) criando registro via RPC `create_chef_club_subscription`, gerando recebíveis iniciais e publicando `SubscriptionCreatedEvent`. | `application/chefClub/operations.ts:18-46`, `subscriptions.ts:24-45` | 🟢 CONFIRMADO |
| **RF-CCA-003** | Pausar, retomar, alterar plano, atualizar data de cobrança e cancelar assinatura (`cancelSubscriptionWithReceivables`) com cancelamento opcional e auditado de recebíveis abertos. | `application/chefClub/operations.ts:59-156`, `subscriptions.ts:49-137` | 🟢 CONFIRMADO |
| **RF-CCA-004** | Gerar recebíveis em lote (`generate_club_receivables`), atualizar inadimplência (`refresh_club_receivable_statuses`), filtrar e totalizar por status (`loadReceivablePage`, `computeReceivableTotals`). | `application/chefClub/receivables.ts:108-245, 294-305`, `20261114230000:437-562` | 🟢 CONFIRMADO |
| **RF-CCA-005** | Baixar recebível (`pay_club_receivable`) lançando receita financeira em `transactions`, renovando créditos em `customer_credits`, reativando assinatura e gerando próximo ciclo se dentro da janela de 5 dias. | `20261114230000:202-434`, `application/chefClub/receivables.ts:249-290` | 🟢 CONFIRMADO |
| **RF-CCA-006** | Cancelar recebíveis por assinatura (`cancel_club_receivables`) ou avulso (`cancel_single_club_receivable`) com motivo obrigatório e trilha em `receivable_cancel_audit`. | `20260903000002:9-98`, `20261114230000:569-702`, `receivables.ts:316-415` | 🟢 CONFIRMADO |
| **RF-CCA-007** | Avaliar elegibilidade de créditos no checkout/agendamento para titular ou dependente (`checkClientCreditEligibility`, `preview_plan_credit_for_service`, `resolveMembershipContext`) e baixar via `zeroClose`. | `domain/chefClub/clientCreditCheck.ts:40-218`, `loaders.ts:395-470`, `20260510160820:8-119` | 🟢 CONFIRMADO |
| **RF-CCA-008** | Deduzir créditos manualmente ou em lote (`deduct_chef_club_credits`, `deductCredits`, `updateCreditMap`) e consultar extrato de uso (`loadCreditTransactions`). | `application/chefClub/credits.ts:105-158`, `loaders.ts:380-386`, `20260510160820:124-249` | 🟢 CONFIRMADO |
| **RF-CCA-009** | Cadastrar, ativar/desativar, remover horários fixos recorrentes (`subscription_recurring_slots`), gerar agendamentos futuros (`generate_subscription_recurring_appointments`) e despejar inadimplentes (`evict_overdue_subscription_appointments`). | `application/chefClub/recurringSchedule.ts:17-79`, `recurringScheduleRepository.ts:27-137` | 🟢 CONFIRMADO |
| **RF-CCA-010** | Executar baixa em massa/individual de comandas cobertas por créditos incluindo suporte a dependentes (`bulk_close_comandas_with_credits`). | `20261119200000:24-180` | 🟢 CONFIRMADO |

---

## 4. Requisitos Não Funcionais (`RNF-CCA-001` a `RNF-CCA-007`) (`🟢 CONFIRMADO`)

| ID | Categoria | Especificação | Evidência |
|---|---|---|---|
| **RNF-CCA-001** | Atomicidade Financeira e Locks | `pay_club_receivable`, `cancel_single_club_receivable` e `deduct_chef_club_credits` utilizam `FOR UPDATE` e atualização condicional (`AND transaction_id IS NULL`) prevenindo baixa duplicada e corrida de saldo. | `20261114230000:249-280, 388-395, 620`, `20260510160820:153-210` |
| **RNF-CCA-002** | Isolamento Multi-Tenant e RBAC | Todas as RPCs verificam `current_tenant_id_from_auth_uid()` / `current_is_super_admin_from_auth_uid()`; `bulk_close_comandas_with_credits` exige papel gerencial (exceto recepcionista em 1 comanda com crédito do Clube). | `20261114230000:243-259, 603-609`, `20261119200000:87-133` |
| **RNF-CCA-003** | Feature Flag Gate | `pay_club_receivable`, `generate_club_receivables` e `refresh_club_receivable_statuses` validam `tenant_has_feature(tenant_id, 'receivables')` no banco além dos guards `ModuleRoute(chef_club)`/`FeatureRoute` no front. | `20261114230000:261-265, 466-469, 546-549` |
| **RNF-CCA-004** | Trilha de Auditoria | `receivable_cancel_audit` registra snapshot prévio (`previous_status`, `amount`, `cancel_reason`, `cancel_observation`, `cancelled_by`, `cancelled_at`) antes de qualquer cancelamento de recebível. | `20260903000002:56-79`, `20261114230000:632-654` |
| **RNF-CCA-005** | Testabilidade Pura | `domain/chefClub/{credits,cycle,validation,recurringScheduleService,types}.ts` operam sem dependência de React ou rede. | Arquivos citados |
| **RNF-CCA-006** | Search Path Seguro | Todas as funções `SECURITY DEFINER` declaram `SET search_path = public` e revogam `EXECUTE` de `PUBLIC` e `anon`. | `20261114230000:199, 433, 514, 565, 704` |
| **RNF-CCA-007** | Desacoplamento Repository/RPC | Camada `application/chefClub/*` acessa banco apenas por repositórios tipados e `ChefClubRpcRepositoryImpl` (`ADR-056 — Lote 2`). | `domain/chefClub/rpc-repository.ts:1-13` |

---

## 5. Achados, Bugs e Lacunas Críticas Confirmadas (`ACH-CCA-001` a `ACH-CCA-011`)

| ID | Severidade | Evidência Exata | Descrição e Impacto | Confiança |
|---|---|---|---|---|
| **ACH-CCA-001** | **CRÍTICA** | `application/chefClub/loaders.ts:122-128` vs `domain/chefClub/credits.ts:120-190` & `credit-repository.ts:18-27` | **`loadCredits` quebra ao passar `CreditRow[]` para `normalizeCreditBalances`:** `loadCredits` busca `CreditRow[]` em `chefClubCreditRepository.getBySubscription` (cada linha tem `service_balance_map`, mas **não** `service_id`/`service_name`) e passa o array inteiro direto para `normalizeCreditBalances(rows)`. Como `normalizeServiceBalanceEntry` descarta objetos sem `service_id`, `loadCredits` sempre devolve `[]`! (Ao contrário de `loadSubscriptionDetail:337`, que passa `creditRow.service_balance_map`). | 🟢 CONFIRMADO |
| **ACH-CCA-002** | **ALTA** | `domain/chefClub/clientCreditCheck.ts:165-178` | **`checkClientCreditEligibility` não soma quantidades repetidas do mesmo `service_id`:** O `servicesInComanda.every(...)` testa item por item contra `entry.available`. Uma comanda com 2 linhas do mesmo `service_id` (qtd `1` + `1`) e saldo `1` passa como `isFullyCoveredByCredits = true` e falha na hora da dedução no banco. | 🟢 CONFIRMADO |
| **ACH-CCA-003** | **ALTA** | `application/chefClub/credits.ts:44-88` & `loaders.ts:395-470` | **Divergência tripla na resolução de assinatura e herança familiar:** `checkClientCreditEligibility` (`domain/chefClub/clientCreditCheck.ts:78-108`) e `bulk_close_comandas_with_credits` (`20261119200000:159-180`) suportam dependentes via `parent_client_id`, porém `resolveSubscription` (`credits.ts:49`), `resolveMembershipContext` (`loaders.ts:411`) e `preview_plan_credit_for_service` (`20260510160820:61`) checam apenas assinatura própria. Ademais, `resolveSubscription` (`57-62`) aceita qualquer recebível `'paid'` antigo sem verificar se cobre o ciclo atual, enquanto `checkClientCreditEligibility` nem valida ciclo pago ou expiração de `cycle_end`! | 🟢 CONFIRMADO |
| **ACH-CCA-004** | **ALTA** | `20261114230000:275-404` & `20260510160820:163-196` | **`pay_club_receivable` permite pagar recebível de assinatura já cancelada e falta check de papel gerencial:** Em `20261114230000:275-293`, a RPC verifica se a assinatura existe e se `client_id`/`plan_id` batem, mas **não rejeita quando `v_subscription.status = 'canceled'`** — permitindo baixar boleto/recebível antigo de assinatura cancelada, zerar/recriar créditos em `customer_credits` (`348-377`) e lançar receita em `transactions` (mantendo status `canceled` apenas na linha `399`). Além disso, `pay_club_receivable`, `generate_club_receivables` e `refresh_club_receivable_statuses` verificam apenas `tenant_id` sem checar papel gerencial (`current_is_manager_from_auth_uid`) — e `deduct_chef_club_credits` (`20260510160820:163`) checa `tenant_id` sem exigir `auth.uid() IS NOT NULL` explicitamente. | 🟢 CONFIRMADO |
| **ACH-CCA-005** | **ALTA** | `20260510160820:124-249` · `domain/chefClub/credit-transaction-repository.ts` | **`deduct_chef_club_credits` aceita `p_reference` mas não registra `customer_credit_transactions` nem idempotência:** O parâmetro `p_reference TEXT` (`128`) nunca é gravado em `customer_credit_transactions` nem verificado contra duplicidade na RPC (`124-249`), podendo causar re-dedução em retentativas de rede e histórico vazio em `loadCreditTransactions` (a menos que outra trigger/RPC não lida execute esse insert). | 🟢 CONFIRMADO / 🔴 LACUNA |
| **ACH-CCA-006** | **ALTA** | `domain/chefClub/plan-repository.ts:100-133` & `application/chefClub/loaders.ts:252-263` | **Filtro `tenant_id` ausente em updates de `customer_plans`:** `ChefClubPlanRepositoryImpl.save` (quando `editingPlanId` presente, linha `104`) e `toggleStatus` (`128`) fazem `.update(...).eq('id', ...)` sem `.eq('tenant_id', tenantId)` (em `loaders.ts:252`, `togglePlanStatus` recebe `tenantId` mas o descarta!). Viola a garantia documentada no cabeçalho de defesa em profundidade explícita no repositório. | 🟢 CONFIRMADO |
| **ACH-CCA-007** | **MÉDIA** | `application/chefClub/subscriptions.ts:77-93, 116-164` | **Ciclo de 30 dias fixo, cancelamento sem auditoria e bug em `updateCreditMap`:** (a) `updateBillingDate` (`121-127`) soma `30` dias corridos em vez de 1 mês calendário (divergindo de `interval '1 month'` usado no PostgreSQL); (b) `updateSubscriptionStatus` permite mudar para `'canceled'` diretamente em `customer_subscriptions` sem cancelar recebíveis nem registrar `receivable_cancel_audit` (bypassing `cancelSubscriptionWithReceivables`); (c) `updateCreditMap` (`146`) faz `Array.isArray(serviceBalanceMap) ? ... : []`, zerando `available_credits`/`used_credits` se o mapa estiver em formato objeto/record. | 🟢 CONFIRMADO |
| **ACH-CCA-008** | **MÉDIA** | `20261119200000:136-180` | **`bulk_close_comandas_with_credits` valida assinatura `active` sem exigir ciclo pago vigente:** Diferente de `deduct_chef_club_credits`, os `SELECT`s das linhas `150-176` verificam apenas `cs.status = 'active'` sem checar recebível `'paid'` para o ciclo atual (confirmar linhas `181..300` de `20261119200000` se o desconto subsequente chama `deduct_chef_club_credits`). | 🟢 / 🔴 |
| **ACH-CCA-009** | **MÉDIA** | `domain/chefClub/cycle.ts:24-28` · `application/chefClub/receivables.ts:81-96` | **Data malformada permissiva e fuso horário local do navegador:** `isFutureOrOpenDate` (`cycle.ts:24-28`) retorna `true` quando `new Date(value)` for `Invalid Date`; e `receivables.ts:81-96` usa `new Date()` local sem offset `-03:00` e `T12:00:00` sem timezone explícito. | 🟢 CONFIRMADO |
| **ACH-CCA-010** | **MÉDIA** | `domain/chefClub/credits.ts:172-190` & `clientCreditCheck.ts:165-175` | **Entradas zeradas descartadas em `normalizeServiceBalanceEntry`:** Linha `180` descarta qualquer serviço com `available <= 0 && used <= 0`, omitindo do UI serviços que tenham crédito `0` configurado. | 🟢 CONFIRMADO |
| **ACH-CCA-011** | **LACUNA** | `20260311`, `20260418193000`, `20260421002405`, `20260506234034`, `20260510160816..19`, `pages/ChefClub*.tsx` | **DDL base, RPCs de criação/recorrência e páginas React:** As migrations iniciais do Clube (`create_chef_club_subscription`, `build_chef_club_service_balance_map`, `generate_subscription_recurring_appointments`, `evict_overdue_subscription_appointments`, `cancel_subscription_with_receivables`) e os arquivos `pages/ChefClubPlans.tsx`, `ChefClubSubscriptions.tsx`, `ChefClubSubscriptionNew.tsx`, `ChefClubSubscriptionDetail.tsx`, `ChefClubReceivables.tsx` não foram lidos integralmente nesta subunidade (`🔴 LACUNA`). | 🔴 LACUNA |

---

## 6. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Club dos Chefes — Assinaturas, Recebíveis, Créditos e Agenda Recorrente

  Cenário 1: Ativação de plano e geração janelada de recebível (janela de 5 dias)
    Dado uma assinatura ativa cujo ciclo atual termina em 3 dias com recebível pago
    Quando generate_club_receivables executa para o tenant
    Entao ensure_club_receivable_for_cycle cria o recebível do próximo ciclo com status "pending"
    E se uma assinatura estiver com status "canceled", nenhum recebível novo é criado

  Cenário 2: Baixa de recebível com renovação de créditos e auditoria financeira
    Dado um recebível "pending" de assinatura ativa vinculada ao plano P1 (3 créditos de Corte)
    Quando pay_club_receivable processa o pagamento em "Pix"
    Entao cria uma transação "income" status "paid" em transactions
    E atualiza customer_credits com available_credits = 3 e used_credits = 0 para o novo período
    E atualiza status do recebível para "paid" garantindo unicidade contra dupla baixa

  Cenário 3: Bloqueio de reativação após cancelamento terminal
    Dado uma assinatura em status "canceled"
    Quando updateSubscriptionStatus tenta transicionar para "active" ou "paused"
    Entao validateStatusTransition retorna valid = false e lança ChefClubError "INVALID_TRANSITION"

  Cenário 4: Consumo de créditos em comanda de dependente sem produtos físicos
    Dado um cliente dependente D1 vinculado ao responsável T1 (assinante ativo com 2 créditos do serviço S1)
    Quando checkClientCreditEligibility avalia uma comanda de D1 com 1x S1
    Entao retorna isClubMember = true, isInheritedFromParent = true e isFullyCoveredByCredits = true
    E ao adicionar um produto físico na comanda, isFullyCoveredByCredits retorna false

  Cenário 5: Cancelamento avulso de recebível com auditoria e encerramento opcional
    Dado um recebível "overdue" de uma assinatura ativa
    Quando cancelSingleReceivable é chamado com cancelReason = "financial_problem" e cancelSubscription = true
    Entao grava registro em receivable_cancel_audit antes do UPDATE
    E cancela o recebível e a assinatura atomicamente, publicando SubscriptionCancelledEvent
```

---

## 7. Prioridade (`MoSCoW`)

| Prioridade | Itens |
|---|---|
| **Must Have** | Corrigir `loadCredits` passando `service_balance_map` (`ACH-CCA-001`); somar quantidades por `service_id` em `checkClientCreditEligibility` (`ACH-CCA-002`); impedir pagamento de recebível cuja assinatura esteja `'canceled'` e checar `auth.uid()`/`role` nas RPCs (`ACH-CCA-004`); adicionar `.eq('tenant_id', tenantId)` em `ChefClubPlanRepositoryImpl.save` e `toggleStatus` (`ACH-CCA-006`). |
| **Should Have** | Unificar resolução de dependente (`parent_client_id`) e ciclo pago vigente entre `checkClientCreditEligibility`, `resolveSubscription` e `resolveMembershipContext` (`ACH-CCA-003`); auditar/registrar `customer_credit_transactions` e idempotência de `p_reference` em `deduct_chef_club_credits` (`ACH-CCA-005`); corrigir `updateBillingDate` (+1 mês calendário), `updateCreditMap` e bloquear cancelamento não auditado em `updateSubscriptionStatus` (`ACH-CCA-007`). |
| **Could Have** | Trocar `isFutureOrOpenDate` para rejeitar strings inválidas em produção e padronizar fuso `-03:00` em `receivables.ts` (`ACH-CCA-009`). |
| **Won't Have (sem ADR/PO)** | Reativação de assinatura `'canceled'` (`isTerminalStatus` — exige criação de nova assinatura); cobertura de produtos físicos por créditos de serviço do Clube. |

---

## 8. Rastreabilidade de Código (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Arquivo / Símbolo | Linhas Principais | Responsabilidade | Confiança |
|---|---|---|---|
| `domain/chefClub/types.ts` & `validation.ts` | `1–142`, `1–63` | Enums/labels de status e FSM de assinatura (`canceled` terminal) | 🟢 CONFIRMADO |
| `domain/chefClub/credits.ts` | `1–256` | Normalização de planos, saldos de serviço e agregações puras | 🟢 CONFIRMADO |
| `domain/chefClub/cycle.ts` | `1–60` | Validação temporal e dias restantes do ciclo | 🟢 CONFIRMADO |
| `domain/chefClub/clientCreditCheck.ts` | `1–218` | Elegibilidade titular + dependente no checkout e `settleComandaWithClubCredits` | 🟢 CONFIRMADO |
| `domain/chefClub/recurringScheduleService.ts` & `recurringScheduleRepository.ts` | `1–182` (`161–182` 🔴), `1–139` | Slots fixos recorrentes, colisões e yield management (`ADR-038`) | 🟢 / 🔴 |
| `domain/chefClub/{plan,subscription,credit,credit-transaction,rpc}-repository.ts` | Integral | Repositórios `customer_plans`, `customer_subscriptions`, `customer_credits`, transações e RPCs | 🟢 CONFIRMADO |
| `application/chefClub/{operations,subscriptions,credits,receivables,loaders,recurringSchedule}.ts` | Integral (`operations` / `subscriptions` / `credits` / `receivables` / `loaders` / `recurringSchedule`) | Casos de uso, métricas, recebíveis, eventos e loaders | 🟢 CONFIRMADO |
| `supabase/migrations/{20260510160820,20260903000002,20261114230000,20261119200000}` | Integral (`20261119200000` lida `1–180`) | RPCs de crédito pago, cancelamento auditado, janela 5d e herança de dependente | 🟢 / 🔴 |
| `pages/ChefClub{Plans,Subscriptions,SubscriptionNew,SubscriptionDetail,Receivables}.tsx` & migrations `20260311..20260511` | *(Não inspecionados nesta unidade)* | Camada de UI do Clube e DDL inicial de criação/recorrência | 🔴 LACUNA |
