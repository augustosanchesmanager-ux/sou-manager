# Requisitos — Módulo Clientes, CRM, Clube dos Chefes e Fidelidade (`clientes-crm-clube-fidelidade`)

> **Módulo:** 6 — `clients-crm-club-loyalty` (Módulo Pai — Unidade `16/36`)
> **Subunidades Filhas:** `clube-dos-chefes-assinaturas/` · `carteira-vouchers-retorno-inteligente/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration inspecionados diretamente) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / pendente em PROD)

---

## 1. Visão Geral e Escopo Funcional (`🟢 CONFIRMADO`)

O módulo **`clientes-crm-clube-fidelidade`** reúne toda a camada de relacionamento, recorrência, crédito e retenção de clientes do `SMG Barber`, cobrindo quatro eixos integrados:

1. **Cadastro de Clientes, Deduplicação e Vínculo Familiar (`domain/client/` & `20261119190000`):** gestão multi-tenant de `public.clients`, deduplicação por telefone canônico brasileiro (`findByCanonicalPhone`), importação transacional em lote (`import_clients_batch`) e vínculo hierárquico Responsável → Dependentes (`parent_client_id`, `is_shared_phone`) protegido no banco por triggers com trava estrita de 1 nível.
2. **Club dos Chefes — Planos, Assinaturas, Recebíveis, Créditos e Agenda Fixa (`domain/chefClub/`, `application/chefClub/`):** gestão de assinaturas recorrentes (`customer_plans`, `customer_subscriptions`, `customer_credits`, `customer_subscription_receivables`), verificação de elegibilidade de crédito no checkout (com herança familiar de titular ativo via `parent_client_id` e exclusão de produtos físicos), ciclo de faturamento/cancelamento auditado e horários fixos recorrentes com yield management (`ADR-038`).
3. **Carteira do Cliente — Pré-Pago e Fiado (`domain/clientWallet/`, `20261110195000`):** controle de saldo por cliente (`client_wallets`) combinando crédito pré-pago (`balance >= 0`) e limite de fiado (`credit_limit`), razão de movimentações (`client_wallet_transactions`), além de promoção/cupom (`domain/promotion/repository.ts`) e vouchers individuais (`src/lib/vouchers/index.ts`).
4. **Retorno Inteligente e Segmentação RFM (`src/modules/smartReturn/`):** cálculo consolidado de recência em 4 faixas (`up_to_date`, `attention`, `risk`, `inactive`), matriz RFM de 5 segmentos (`champion`, `loyal`, `promising`, `at_risk`, `hibernating`), detecção de agendamento futuro e assinatura do Clube, e geração de link de abordagem WhatsApp com URL pública de agendamento.

### 1.1 Controle de Acesso e Rotas (`_reversa_sdd/permissions.md:23,33,36,81-85,121-122`) (`🟢 CONFIRMADO`)

| Superfície / Rota | Guards / Restrições | Regras Principais |
|---|---|---|
| `/clients`, `/client-account` (ou ficha de carteira), `/promotions`, `/smart-return` | `ProtectedRoute` + `ManagerRoute` | Gestão completa na barbearia; flags `clients`, `vouchers`, `promotions` disponíveis em todos os planos (`free`, `pro`, `premium`). |
| `/chef-club-*` (`ChefClubPlans`, `Subscriptions`, `SubscriptionNew`, `SubscriptionDetail`, `Receivables`) | `ModuleRoute(chef_club)` + `ManagerRoute` + `FeatureRoute(chef_club)` | Habilitado apenas na vertical `barber` (bloqueado em `estetica`) e em planos `pro` / `premium` (bloqueado no `free`). |
| Permissões granulares RBAC (`role_permissions`) | `clients.*` (10 chaves em `_reversa_sdd/permissions.md:65,81-85`) | `clients.block_clients` é `forbidden` para Barber e Receptionist; `clients.view_own_history` é exclusiva para Barber (`forbidden` para Receptionist). |

---

## 2. Responsabilidades do Módulo (`🟢 CONFIRMADO`)

| Camada / Diretório | Responsabilidade Principal |
|---|---|
| `domain/client/repository.ts` & `types.ts` | CRUD isolado por `tenant_id` em `clients`, `listWithEffectiveLastVisit` (cruzando `comandas` e `appointments`), deduplicação por telefone canônico, operações familiares (`listDependents`, `createDependent`, `linkExistingAsDependent`, `unlinkDependent`) e `importViaJob`. |
| `domain/clientWallet/{walletEngine,walletRepository,types}.ts` | Regras de limite (`validateChargeToAccount`, `calculateNewBalance`, `calculateWalletSummary`), mensagem PIX WhatsApp e persistência em `client_wallets` / `client_wallet_transactions` (com fallback em memória para demo/testes). |
| `domain/chefClub/` (`clientCreditCheck`, `credits`, `cycle`, `recurringScheduleService`, repositórios) | Normalização multi-formato de créditos (`normalizePlanServiceCredits`, `normalizeCreditBalances`), validação de ciclo (`isCycleActive`), checagem de cobertura na comanda (titular + dependente), regras de horário fixo recorrente e penalidade de cancelamento tardio (< 12h). |
| `application/chefClub/` (`operations`, `credits`, `receivables`, `subscriptions`, `loaders`) | Orquestração de casos de uso (`activatePlan`, `settleReceivable`, `pauseSubscription`, `resumeSubscription`, `cancelSubscriptionWithReceivables`), emissão de eventos (`SubscriptionCreated`, `SubscriptionCancelled`, `CreditsDeducted`) no `appEventBus`. |
| `src/lib/vouchers/index.ts` & `domain/promotion/repository.ts` | Gestão de campanhas (`promotions`) e ciclo de `customer_vouchers` (criação, contagem de disponíveis, validação por código, marcação de uso e cancelamento com motivo), com tratamento gracioso para ambiente sem migração. |
| `src/modules/smartReturn/smartReturnService.ts` | Motor analítico RFM + régua de inatividade consultando em paralelo `clients`, `appointments`, `comandas`, `customer_subscriptions` e `tenant_settings`. |

---

## 3. Regras de Negócio (`RN-CCF-001` a `RN-CCF-013`) (`🟢 CONFIRMADO`)

- **`RN-CCF-001` — Deduplicação por Telefone Canônico e Conflito `23505` (`domain/client/repository.ts:151-170, 193-227`):**
  - `create()` normaliza o telefone via `getCanonicalBrPhone(input.phone)`; se um titular sem vínculo familiar (`!parent_client_id && !is_shared_phone`) colidir com erro `23505` de unicidade, busca e retorna o cadastro existente em `findByCanonicalPhone` em vez de falhar.
- **`RN-CCF-002` — Vínculo Familiar Estrito de 1 Nível e Herança de Telefone (`domain/client/repository.ts:243-369`, `20261119190000:49-198`):**
  - Proibido no domínio e reforçado por trigger `trg_clients_guard_and_sync_dependent`: (a) auto-referência (`clients_parent_not_self_chk`); (b) vínculo entre tenants distintos (`cross_tenant_parent_client_forbidden`); (c) dependente virar responsável (`dependent_max_depth_exceeded`); (d) responsável que já tem dependentes virar dependente (`parent_with_dependents_cannot_be_dependent`);
  - Dependentes herdam o telefone do responsável quando não possuem telefone próprio e recebem `is_shared_phone = true`;
  - Trigger `trg_clients_propagate_parent_phone` (`20261119190000:161-198`) propaga alterações de telefone do titular para dependentes que compartilham seu contato (`is_shared_phone = true` e telefone nulo ou igual ao antigo canônico do pai);
  - `unlinkDependent` (`323-369`) verifica se o telefone mantido ou novo colide com outro titular ativo antes de limpar `is_shared_phone`, evitando violação de `clients_tenant_canon_phone_uidx`.
- **`RN-CCF-003` — Elegibilidade de Créditos do Club dos Chefes e Herança para Dependentes (`domain/chefClub/clientCreditCheck.ts:40-197`):**
  - Busca primeiro assinatura `status = 'active'` própria de `clientId`; não havendo, lê `clients.parent_client_id` e busca assinatura `active` do responsável no mesmo `tenant_id` (`isInheritedFromParent = true`, `holderClientId = parentClientId`);
  - Presença de qualquer item com `product_id` na comanda **impede** cobertura integral (`isFullyCoveredByCredits = false`), pois produtos físicos não são cobertos por créditos de assinatura;
  - Exige ao menos 1 serviço (`hasServicesToCover`), `totalAvailable >= totalServicesQuantity` e, havendo `service_balance_map` por serviço (`serviceBalances.length > 0`), saldo individual suficiente para cada `service_id`.
- **`RN-CCF-004` — Normalização Multi-Formato de Créditos (`domain/chefClub/credits.ts:48-256`):**
  - `normalizePlanServiceCredits` e `normalizeCreditBalances` aceitam array, mapa objeto indexado por `service_id`, ou fallback legado numérico (`'Credito geral'` com `service_id: ''`), mantendo compatibilidade entre planos antigos e planos por serviço (`20260418193000`).
- **`RN-CCF-005` — Validação Temporal de Ciclo do Clube (`domain/chefClub/cycle.ts:12-60`):**
  - `cycleStart = null` ou `cycleEnd = null` representa ciclo aberto (válido); `isCycleActive` exige `cycleEnd >= now` (quando definido) e `cycleStart <= now`; `daysRemainingInCycle` retorna `Math.max(0, Math.ceil((end - now) / dia))` ou `null`.
- **`RN-CCF-006` — Cancelamento e Faturamento Auditado de Recebíveis do Clube (`application/chefClub/operations.ts:111-156`, `receivables.ts:93-106`, `20261114230000:13-140`):**
  - Assinaturas com `status = 'canceled'` jamais geram novos recebíveis (`ensure_club_receivable_for_cycle`, linha `115-117`), e recebíveis abertos de assinaturas canceladas são encerrados com auditoria em `receivable_cancel_audit`;
  - `getDisplayStatus` promove `'pending'` com `due_date < hoje` para `'overdue'`, mantendo elegibilidade para pagamento/cancelamento (`canPayReceivable` / `canCancelReceivable`);
  - `cancelSubscriptionWithReceivables` publica `SubscriptionCancelledEvent` para alimentação do outbox/D8 (`ADR-001`, linha `135-150`).
- **`RN-CCF-007` — Horário Fixo Recorrente e Penalidade de Cancelamento Tardio (`ADR-038`, `domain/chefClub/recurringScheduleService.ts:39-160`):**
  - `calculateSlotDatesInWindow` calcula a interseção estrita entre a janela rolante e o ciclo de faturamento pago para o `dayOfWeek` escolhido (`0..6`);
  - `isSlotCollidingWithBlock` bloqueia conflito com `ScheduleBlock` de dia inteiro (`full_day`) ou faixa horária (`slotStart < blockEnd && slotEnd > blockStart`);
  - `evaluateCancellationYield` (`152-160`): cancelamento com `>= 12h` de antecedência estorna crédito; `< 12h` (tardio) ou no-show retém crédito como penalidade.
- **`RN-CCF-008` — Carteira do Cliente (Pré-Pago + Fiado Manual, `domain/clientWallet/walletEngine.ts:25-112`):**
  - `availableLimit = currentBalance >= 0 ? currentBalance + creditLimit : creditLimit + currentBalance`;
  - Rejeita `amountToCharge <= 0`;
  - Permite débito imediato quando `currentBalance >= amountToCharge` (mesmo com `credit_limit = 0`, consumo pré-pago); caso contrário, exige `creditLimit > 0` e `availableLimit >= amountToCharge`;
  - `calculateNewBalance` arredonda em 2 casas decimais (`debit_comanda` subtrai; `credit_deposit` e `payment_settlement` somam; `adjustment` preserva sinal recebido).
- **`RN-CCF-009` — Fiado Explícito em Comanda (`20261110195000:110-180`):**
  - `mark_comanda_as_fiado` exige usuário autorizado no `tenant_id`, usa `pg_advisory_xact_lock`, exige comanda `open` ou `blocked` e `client_id IS NOT NULL`, mantendo `status = 'open'` com `is_fiado = true` sem gerar receita nem comissão até a quitação efetiva (`ADR-045`).
- **`RN-CCF-010` — Validação e Cálculo de Desconto por Voucher (`src/lib/vouchers/index.ts:168-281`):**
  - `validateVoucherByCode` busca código case-insensitive (`ilike`), exige `status = 'available'`, valida `expires_at >= now`, verifica restrição de `customer_id` e limite `used_count < max_uses`;
  - Descontos: `'discount_fixed'` → `min(subtotal, discount_amount)`; `'discount_percentage'` → `min(subtotal, subtotal * discount_percentage / 100)`; `'free_service'` → `subtotal`; arredondado em centavos e portador padrão `'split'`;
  - `markCustomerVoucherUsed` atualiza condicionalmente apenas registros com `status = 'available'`.
- **`RN-CCF-011` — Régua de Inatividade e Segmentação RFM (`src/modules/smartReturn/smartReturnService.ts:44-82`):**
  - Inatividade: `< 20` dias → `'up_to_date'` (*No Prazo*); `20..35` → `'attention'` (*Janela de Retorno*); `36..60` → `'risk'` (*Em Risco*); `> 60` → `'inactive'` (*Inativo*);
  - RFM: `visits >= 4 && spent >= 200` → `'champion'` (se `days <= 35`) ou `'at_risk'` (*VIP em Risco*); `visits >= 2 && days <= 35` → `'loyal'`; `visits <= 2 && days <= 20` → `'promising'`; `days > 60` → `'hibernating'`; demais → `'at_risk'`.
- **`RN-CCF-012` — Construção de Campanha de Retorno WhatsApp (`smartReturnService.ts:168-336`):**
  - Filtra agendamentos futuros a partir de `${formatLocalYMD(now)}T00:00:00-03:00`; valida telefone brasileiro com `normalizePhone`; monta mensagem personalizada por segmento/inatividade incluindo link público `/#/agendar/${tenantSlug}` quando `booking_enabled = true`.
- **`RN-CCF-013` — Campanhas Promocionais Gerais (`domain/promotion/repository.ts:35-94`):**
  - CRUD isolado por `tenant_id` sobre `promotions` com `target_type` (`'service' | 'product' | 'all'`), `discount_type` (`'percentage' | 'fixed'`), janela `start_date`/`end_date` e ativação via `setActive`.

---

## 4. Requisitos Funcionais (`RF-CCF-001` a `RF-CCF-012`) (`🟢 CONFIRMADO`)

| ID | Descrição | Origem Principal | Confiança |
|---|---|---|---|
| **RF-CCF-001** | Cadastrar, editar, listar, buscar por telefone canônico e excluir clientes isolados por `tenant_id`, além de importar lotes via RPC `import_clients_batch`. | `domain/client/repository.ts:65-227, 409-420` | 🟢 CONFIRMADO |
| **RF-CCF-002** | Vincular dependentes novos ou existentes (`createDependent`, `linkExistingAsDependent`) com trava de 1 nível, herança/propagação de telefone compartilhado e desvínculo seguro (`unlinkDependent`). | `domain/client/repository.ts:229-369`, `20261119190000` | 🟢 CONFIRMADO |
| **RF-CCF-003** | Apurar `last_visit` efetiva combinando `clients.last_visit`, comandas fechadas/pagas e agendamentos concluídos (`listWithEffectiveLastVisit`). | `domain/client/repository.ts:77-134` | 🟢 CONFIRMADO |
| **RF-CCF-004** | Gerenciar planos, assinaturas (`activatePlan`, pausar, retomar, cancelar com recebíveis) e emissão de eventos de assinatura no `appEventBus`. | `application/chefClub/operations.ts:18-156` | 🟢 CONFIRMADO |
| **RF-CCF-005** | Gerar, filtrar, totalizar e baixar recebíveis recorrentes do Club dos Chefes (`generateReceivables`, `settleReceivable`, `computeReceivableTotals`). | `application/chefClub/receivables.ts:93-159`, `20261114230000` | 🟢 CONFIRMADO |
| **RF-CCF-006** | Consultar elegibilidade integral de créditos da assinatura (própria ou herdada de `parent_client_id`), deduzir saldo (`deductCredits`) e liquidar comanda zerada via `settleComandaWithClubCredits`. | `domain/chefClub/clientCreditCheck.ts:40-218`, `application/chefClub/credits.ts:44-158` | 🟢 CONFIRMADO |
| **RF-CCF-007** | Parametrizar horários fixos recorrentes para assinantes (`calculateSlotDatesInWindow`), checar colisões com bloqueios e avaliar retenção/estorno por antecedência de 12h. | `domain/chefClub/recurringScheduleService.ts:39-160` | 🟢 CONFIRMADO |
| **RF-CCF-008** | Controlar carteira individual (`client_wallets`) com definição manual de limite de fiado, validação de consumo na conta (`validateChargeToAccount`), extrato de transações e cobrança WhatsApp com PIX. | `domain/clientWallet/{walletEngine,walletRepository}.ts`, `20261110195000` | 🟢 CONFIRMADO |
| **RF-CCF-009** | Marcar comanda aberta como fiado explícito (`mark_comanda_as_fiado`) exigindo cliente identificado sem gerar receita/comissão antecipada. | `20261110195000:110-180` | 🟢 CONFIRMADO |
| **RF-CCF-010** | Emitir, listar, contar, validar por código, marcar como usado e cancelar vouchers individuais de cliente (`customer_vouchers`), além de gerenciar promoções (`promotions`). | `src/lib/vouchers/index.ts:36-281`, `domain/promotion/repository.ts` | 🟢 CONFIRMADO |
| **RF-CCF-011** | Calcular painel **Smart Return / RFM** com KPIs (`upToDate`, `attention`, `risk`, `inactive`, `championsCount`, `atRiskRevenue`), detecção de agendamento futuro e links `wa.me` prontos. | `src/modules/smartReturn/smartReturnService.ts:84-360` | 🟢 CONFIRMADO |

---

## 5. Requisitos Não Funcionais (`RNF-CCF-001` a `RNF-CCF-007`) (`🟢 CONFIRMADO`)

| ID | Categoria | Especificação | Evidência |
|---|---|---|---|
| **RNF-CCF-001** | Isolamento Multi-Tenant | Todas as tabelas (`clients`, `client_wallets`, `client_wallet_transactions`, `customer_subscriptions`, `customer_credits`, `customer_vouchers`, `promotions`) aplicam filtro explícito `tenant_id` e RLS. Triggers familiares bloqueiam `parent_client_id` cross-tenant. | `20261119190000:81-86`, `20261110195000:52-104` |
| **RNF-CCF-002** | Integridade Familiar no Banco | Constraints + triggers no PostgreSQL impedem ciclos, auto-vínculo, profundidade > 1 nível e violação de índice único de telefone ao vincular/desvincular dependentes. | `20261119190000:28-198` |
| **RNF-CCF-003** | Imutabilidade de Razão e Recebíveis | `client_wallet_transactions` possui apenas policies `SELECT` e `INSERT` (sem `UPDATE`/`DELETE` via REST); cancelamentos de recebíveis gravam trilha em `receivable_cancel_audit`. | `20261110195000:87-104`, `20261114230000:34-56` |
| **RNF-CCF-004** | Degradação Graciosa | `src/lib/vouchers/index.ts:14-24` traduz ausência de tabela/coluna (`42P01`, `42703`, `PGRST204`, `PGRST205`) em mensagem amigável; `smartReturnService` suporta clientes sem telefone válido. | `vouchers/index.ts:14-24`, `smartReturnService.ts:302-304` |
| **RNF-CCF-005** | Concorrência em Fiado | `mark_comanda_as_fiado` serializa via `pg_advisory_xact_lock` e `SELECT ... FOR UPDATE`. | `20261110195000:149-157` |
| **RNF-CCF-006** | Timezone Local BRT | Recorte de agendamentos futuros em `SmartReturn` fixa `-03:00` e usa meia-noite local em `getDaysDifference` para evitar inversão de dia por UTC. | `smartReturnService.ts:36-41, 113` |
| **RNF-CCF-007** | Desacoplamento de Domínio | Motores `walletEngine`, `credits`, `cycle` e `recurringScheduleService` operam como funções puras sem dependência de React ou Supabase. | `walletEngine.ts`, `credits.ts`, `cycle.ts`, `recurringScheduleService.ts` |

---

## 6. Divergências, Bugs e Lacunas Identificadas no Código (`ACH-CCF-001` a `ACH-CCF-008`)

| ID | Severidade | Achado Concreto e Evidência | Confiança |
|---|---|---|---|
| **ACH-CCF-001** | **CRÍTICA** | **`ClientWalletRepository` com cache global stale e corrida não-atômica em `balance`:** Em `domain/clientWallet/walletRepository.ts:18-19, 53-55, 273-305, 318-320`, `getWallet()` e `getTransactions()` retornam direto de `Map`s em memória (`inMemoryWallets`/`inMemoryTransactions`) **mesmo fora do modo demo/teste**, ignorando atualizações feitas por outros usuários/abas ou RPCs do checkout. Além disso, `recordTransaction` atualiza `client_wallets` via `upsert` e depois insere em `client_wallet_transactions` no cliente REST em duas chamadas separadas sem lock/transação atômica, criando risco de **lost update** no saldo e divergência entre carteira e extrato. | 🟢 CONFIRMADO |
| **ACH-CCF-002** | **ALTA** | **`checkClientCreditEligibility` não agrega múltiplas linhas do mesmo `service_id` e não checa inadimplência/ciclo:** Em `domain/chefClub/clientCreditCheck.ts:157-178`, `servicesInComanda.every(...)` compara `entry.available >= (item.quantity || 1)` isoladamente por item — se a comanda tiver dois itens distintos com o mesmo `service_id` de quantidade 1 e o cliente tiver apenas 1 crédito, aprova cobertura 100% indevidamente. Também não valida se o ciclo está vencido (`isCycleActive`) nem se há recebível `paid`/`overdue`, diferente de `application/chefClub/credits.ts:44-63`. | 🟢 CONFIRMADO |
| **ACH-CCF-003** | **ALTA** | **`resolveSubscription` ignora herança familiar e valida recebível `paid` sem amarrar ao ciclo atual:** Em `application/chefClub/credits.ts:44-70`, busca apenas assinatura própria (`getActiveByClient`, divergindo de `clientCreditCheck.ts:78-108` que suporta dependentes `parent_client_id`) e aceita qualquer registro em `receivables` com `status = 'paid'` da assinatura (`57-62`), mesmo que o ciclo atual esteja em atraso/aberto. | 🟢 CONFIRMADO |
| **ACH-CCF-004** | **ALTA** | **Falhas em `src/lib/vouchers/index.ts` (multi-uso, exclusividade e RPC legada):** (a) `validateVoucherByCode` (`258-261`) verifica `used_count < max_uses`, porém `markCustomerVoucherUsed` (`184-196`) força imediatamente `status = 'used'` no primeiro uso sem incrementar `used_count` quando `max_uses > 1`; (b) verificação de cliente exclusivo (`254`) usa `if (voucher.customer_id && customerId && ...)` — se o chamador omitir `customerId`, cupom exclusivo passa como válido para qualquer cliente; (c) expõe `fecharComandaViaRpc` (`283-298`) chamando RPC legada `fechar_comanda` sem `tenant_id`. | 🟢 CONFIRMADO |
| **ACH-CCF-005** | **MÉDIA** | **Distorções na contagem RFM e cobertura familiar no Smart Return:** Em `src/modules/smartReturn/smartReturnService.ts:235-244, 271`: (a) só incrementa `visitsCount` a partir de `comandas` se o cliente tiver zero `appointments` no histórico (subestimando visitas avulsas sem agendamento); (b) força `Math.max(1, rfmStats.visitsCount)` (`271`), atribuindo `totalVisits = 1` a clientes que nunca compareceram; (c) `clubSubMap` (`178-184`) não marca dependentes (`parent_client_id`) com `isClubMember = true`. | 🟢 CONFIRMADO |
| **ACH-CCF-006** | **MÉDIA** | **`findByPhoneOrName` vulnerável a sintaxe PostgREST e fuso em `receivables.ts`:** (a) `domain/client/repository.ts:174-184` interpola `name` sem escape em `.or(\`phone.eq.${phone},name.eq.${name}\`)` (vírgulas/parênteses quebram a query); (b) `application/chefClub/receivables.ts:81-96` usa data local do navegador sem `-03:00` e `toPaidAtIso` fixa `T12:00:00` sem timezone explícito. | 🟢 CONFIRMADO |
| **ACH-CCF-007** | **BAIXA** | **Leitura de linhas restantes e migrations antigas do Clube:** Os arquivos `domain/client/repository.ts:421-587`, `domain/chefClub/{credit,plan,subscription,rpc,recurringSchedule}-repository.ts`, `application/chefClub/{loaders,subscriptions,recurringSchedule}.ts`, páginas `pages/{Clients,ClientAccount,ChefClub*,Promotions,SmartReturn}.tsx` e migrations anteriores a novembro (`20260311..20260903`) terão detalhamento aprofundado nas **Unidades `17/36` e `18/36`**. | 🔴 LACUNA |
| **ACH-CCF-008** | **LACUNA** | **Estado em PROD das migrations recentes (`20261110..20261121`):** Confirmar aplicação efetiva em STAGING/PROD das migrations `20261110195000` (`client_wallets` / `mark_comanda_as_fiado`), `20261114230000` (reestruturação de recebíveis), `20261119190000`/`200000` (dependentes familiares) e `20261121150000`. | 🔴 LACUNA |

---

## 7. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Clientes, Vínculo Familiar, Clube dos Chefes, Carteira e Retorno Inteligente

  Cenário 1: Cadastro de dependente respeitando trava de 1 nível e herança de telefone
    Dado um cliente titular T1 com telefone "(11) 99999-0000" no tenant A
    Quando o gestor cria um dependente D1 vinculado a T1 sem telefone próprio
    Entao D1 recebe parent_client_id = T1, phone = T1.phone e is_shared_phone = true
    E se tentar vincular um terceiro cliente D2 como dependente de D1
    Entao o trigger fn_clients_guard_and_sync_dependent rejeita com erro "dependent_max_depth_exceeded"

  Cenário 2: Elegibilidade de créditos do Clube dos Chefes para dependente e bloqueio por produto
    Dado um dependente D1 cujo responsável T1 possui assinatura ativa e 2 créditos no serviço S1
    Quando D1 abre uma comanda contendo apenas 1 serviço S1
    Entao checkClientCreditEligibility retorna isClubMember = true, isInheritedFromParent = true e isFullyCoveredByCredits = true
    E se um produto físico P1 for adicionado à comanda
    Entao isFullyCoveredByCredits muda para false informando que produtos não são cobertos

  Cenário 3: Validação de limite pré-pago e fiado na Carteira do Cliente
    Dado uma carteira com balance = -30.00 e credit_limit = 100.00
    Quando validateChargeToAccount avalia uma cobrança de R$ 80.00
    Entao availableLimit é calculado como 70.00 e allowed retorna false informando que faltam R$ 10,00
    E se balance fosse +90.00 com credit_limit = 0.00
    Entao allowed retorna true utilizando o saldo pré-pago

  Cenário 4: Validação de cupom promocional por código
    Dado um voucher ativo com benefit_type = "discount_percentage", discount_percentage = 20 e discount_bearer = "barber"
    Quando validateVoucherByCode valida o código para subtotal = 150.00
    Entao valid retorna true, calculatedDiscount = 30.00 e bearer = "barber"

  Cenário 5: Segmentação RFM e régua de inatividade no Smart Return
    Dado um cliente ativo cuja última visita foi há 25 dias, com 5 visitas totais e R$ 320,00 gastos
    Quando smartReturnService processa o cliente
    Entao status retorna "attention" ("Janela de Retorno") e rfmSegment retorna "champion" ("VIP / Campeão")
```

---

## 8. Prioridade (`MoSCoW`)

| Prioridade | Escopo |
|---|---|
| **Must Have** | Garantir isolamento `tenant_id` e trava familiar no banco (`20261119190000`); remover retorno cego de cache em memória em produção no `ClientWalletRepository` e tornar `recordTransaction` atômica via RPC (`ACH-CCF-001`); somar quantidades por `service_id` em `checkClientCreditEligibility` (`ACH-CCF-002`); corrigir `customer_id` e `max_uses` em `vouchers/index.ts` (`ACH-CCF-004`). |
| **Should Have** | Alinhar `resolveSubscription` com herança familiar e recebível do ciclo vigente (`ACH-CCF-003`); corrigir contagem RFM de visitas avulsas/novatos e detecção de dependente do Clube no `smartReturnService` (`ACH-CCF-005`); escapar `findByPhoneOrName` e padronizar fuso `-03:00` em `receivables.ts` (`ACH-CCF-006`). |
| **Could Have** | Migrar `clientWalletRepository` para herdar de `SupabaseRepository` mantendo consistência com os demais domínios. |
| **Won't Have (sem ADR/PO)** | Vínculo familiar com 2+ níveis de profundidade (`dependent_max_depth_exceeded`); cobertura de produtos físicos por créditos de assinatura do Clube; uso de `fechar_comanda` legado em vez do pipeline de checkout M3. |

---

## 9. Rastreabilidade de Código (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Arquivo / Símbolo | Linhas Principais | Papel no Módulo | Subunidade Responsável | Confiança |
|---|---|---|---|---|
| `domain/client/repository.ts` | `1–420` (`421–587` 🔴) | CRM, telefone canônico, dependentes e import batch | Módulo Pai + `carteira-vouchers-retorno-inteligente` | 🟢 / 🔴 |
| `domain/client/types.ts` | `1–28+` | Contratos `Client`, `PreferredFrequency`, `CreateDependentInput` | Módulo Pai + Subunidades | 🟢 CONFIRMADO |
| `domain/clientWallet/{walletEngine,types}.ts` | `1–177` | Regras puras de saldo, limite fiado, resumo e PIX WhatsApp | `carteira-vouchers-retorno-inteligente` | 🟢 CONFIRMADO |
| `domain/clientWallet/walletRepository.ts` | `1–360` | Persistência `client_wallets` / `client_wallet_transactions` + cache local | `carteira-vouchers-retorno-inteligente` | 🟢 CONFIRMADO |
| `domain/chefClub/clientCreditCheck.ts` | `1–218` | Elegibilidade do Clube (titular + dependente) e liquidação zeroClose | `clube-dos-chefes-assinaturas` | 🟢 CONFIRMADO |
| `domain/chefClub/credits.ts` | `1–256` | Normalização multi-formato de créditos e saldos por serviço | `clube-dos-chefes-assinaturas` | 🟢 CONFIRMADO |
| `domain/chefClub/cycle.ts` | `1–60` | Validação temporal de ciclo (`isCycleActive`, `daysRemainingInCycle`) | `clube-dos-chefes-assinaturas` | 🟢 CONFIRMADO |
| `domain/chefClub/recurringScheduleService.ts` | `1–182` (`161–182` 🔴) | Horários fixos recorrentes, colisões e yield management 12h (`ADR-038`) | `clube-dos-chefes-assinaturas` | 🟢 / 🔴 |
| `application/chefClub/{operations,credits,receivables}.ts` | `1–156`, `1–158`, `1–160` (`161–415` 🔴) | Casos de uso de assinatura, dedução de crédito e recebíveis | `clube-dos-chefes-assinaturas` | 🟢 / 🔴 |
| `src/lib/vouchers/index.ts` | `1–298` | Ciclo de vida e validação de `customer_vouchers` | `carteira-vouchers-retorno-inteligente` | 🟢 CONFIRMADO |
| `domain/promotion/repository.ts` | `1–104` | CRUD de `promotions` | `carteira-vouchers-retorno-inteligente` | 🟢 CONFIRMADO |
| `src/modules/smartReturn/smartReturnService.ts` | `1–360` | Motor RFM, régua de inatividade e link WhatsApp | `carteira-vouchers-retorno-inteligente` | 🟢 CONFIRMADO |
| `supabase/migrations/20261110195000_finance_ecosystem_fiado_and_wallets.sql` | `1–180` (`181–196` 🔴) | DDL `client_wallets`, `client_wallet_transactions`, fiado e `mark_comanda_as_fiado` | `carteira-vouchers-retorno-inteligente` | 🟢 / 🔴 |
| `supabase/migrations/20261114230000_chef_club_receivables_lifecycle_restructure.sql` | `1–140` (`141–711` 🔴) | Recebíveis auditados e `ensure_club_receivable_for_cycle` | `clube-dos-chefes-assinaturas` | 🟢 / 🔴 |
| `supabase/migrations/20261119190000_clients_parent_dependent_relationship.sql` | `1–202` | Coluna `parent_client_id`, constraints e triggers familiares | Módulo Pai + Subunidades | 🟢 CONFIRMADO |
| `pages/{Clients,ClientAccount,ChefClub*,Promotions,SmartReturn}.tsx` | *(Não inspecionadas nesta unidade)* | Interfaces React do módulo | `clube-dos-chefes-assinaturas` & `carteira-vouchers-retorno-inteligente` | 🔴 LACUNA |
