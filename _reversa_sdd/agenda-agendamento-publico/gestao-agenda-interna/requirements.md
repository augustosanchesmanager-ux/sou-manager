# Requisitos — Gestão da Agenda Interna (`gestao-agenda-interna`)

> **Módulo:** [agenda-agendamento-publico](../requirements.md)
> **Escopo:** Operação interna autenticada da agenda pela barbearia (criação com 1 ou múltiplos serviços, edição/reagendamento com trava em comanda finalizada, cancelamento com decisão financeira, bloqueios de horário, fila da cadeira, duração nominal e lista de espera).
> **Nota de Confiança:** 🟢 Observado diretamente no código · 🟡 Inferido por evidência parcial · 🔴 Lacuna (trecho não inspecionado).

---

## 1. Visão Geral

🟢 O caso de uso `gestao-agenda-interna` concentra o fluxo operacional diário de agendamentos autenticados do tenant no SMG Barber (`application/appointment/lifecycle.ts`, `application/appointment/movement.ts`, `application/appointment/comandaSync.ts`, `application/scheduleBlock.ts`, `src/utils/barberQueue.ts`, `src/utils/scheduleDuration.ts` e `services/waitlistService.ts`), garantindo coerência entre calendário operacional, disponibilidade de profissionais, comandas vinculadas, lista de espera e fila da cadeira.

🟢 Diferente do fluxo anônimo de [agendamento-online-publico](../agendamento-online-publico/requirements.md), a gestão interna manipula ciclos completos de atualização, troca de profissional/horário, bloqueios com cancelamento em lote, estorno de pagamentos vinculados no cancelamento e ordenação da fila em tempo real para o barbeiro/recepção.

---

## 2. Responsabilidades

- 🟢 **Ciclo de Vida de Agendamentos (`application/appointment/lifecycle.ts`)**: validar payload de criação interna, rotear RPCs de serviço único ou múltiplo, calcular preço promocional (`resolveFinalPrice`), aplicar regras de edição protegida e conduzir cancelamento com verificação e estorno de comandas pagas.
- 🟢 **Movimentação e Conflitos (`application/appointment/movement.ts`)**: validar transições de status (`changeStatus`), reagendar horário/profissional (`rescheduleAppointment`) respeitando comandas finalizadas e detectar choques de horário (`checkTimeConflict`).
- 🟢 **Sincronização de Comandas (`application/appointment/comandaSync.ts`)**: mapear status esperado da comanda (`open` vs `blocked`) a partir da data do agendamento no fuso `America/Sao_Paulo` e propagar alterações compatíveis apenas para comandas sincronizáveis.
- 🟢 **Bloqueios de Agenda (`application/scheduleBlock.ts`)**: validar períodos e recorrências semanais (`validateBlock`), verificar sobreposições (`checkConflicts`), localizar agendamentos impactados (`findImpactedAppointments`) e persistir/remover bloqueios com opção de cancelamento em lote (`saveBlock`, `deleteBlock`).
- 🟢 **Fila da Cadeira e Duração (`src/utils/barberQueue.ts`, `src/utils/scheduleDuration.ts`)**: classificar fila por profissional com métricas e ação primária recomendada (`classifyChairQueue`, `getRecommendedPrimaryAction`), além de calcular duração nominal mínima (`30` minutos) e presets (`15m` a `3h`).
- 🟢 **Lista de Espera (`services/waitlistService.ts`)**: gerenciar entradas de espera no schema `barber` isoladas por `tenant_id`, contagem de aguardando e marcação de notificação (`notified_at`).
- 🔴 **UI de Agenda e Recorrência de Clube (`pages/Schedule.tsx`, `application/chefClub/recurringSchedule.ts`)**: composição visual de grades/modais e agendamentos recorrentes do Club dos Chefes ainda não inspecionados neste nível de detalhe.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-GAI-01** | 🟢 | **Validação e roteamento de RPC na criação:** `createAppointment` exige `clientName.trim()` não vazio e `serviceIds.length > 0` (erro `AppointmentError` com código `VALIDATION_ERROR`). Quando `serviceIds.length > 1`, invoca a RPC `create_appointment_with_services` (`p_services`); para serviço único, invoca `create_appointment_with_comanda` (`p_service_id`, `p_price`, `p_is_overbooked`). | `application/appointment/lifecycle.ts:28-145` |
| **RN-GAI-02** | 🟢 | **Cálculo de preço com promoção (`resolveFinalPrice`):** busca preço base via `serviceRepository.getPrice(serviceId)` (fallback `basePrice \|\| 0`) e aplica a primeira promoção correspondente (`target_type === 'all'` ou `target_type === 'service' && target_id === serviceId`). Desconto `'fixed'` subtrai `discount_value` com piso `0`; desconto percentual aplica `finalPrice * (1 - discount_value / 100)`. | `application/appointment/lifecycle.ts:237-257` |
| **RN-GAI-03** | 🟢 | **Bloqueio de edição/troca em comanda finalizada (ADR-035):** em `updateAppointment`, havendo campos sincronizáveis alterados (`staff_id`, `service_id`, `service_name`, `price`, `start_time`) e `syncComandaStaff` ativo, qualquer mudança protegida (`staff_id`, `service_id`, `service_name`, `Number(price)`) quando existir comanda vinculada em `['paid', 'closed', 'billed']` é bloqueada retornando `{ status: 'blocked_closed', comandaId, message }` (permitindo apenas atualizar `notes` se alteradas). Em `rescheduleAppointment`, troca de profissional (`!previous \|\| previous.staff_id !== newStaffId`) com comanda finalizada também retorna `blocked_closed`. | `application/appointment/lifecycle.ts:147-235`; `application/appointment/movement.ts:39-96` |
| **RN-GAI-04** | 🟢 | **Status esperado da comanda pelo fuso `America/Sao_Paulo`:** `resolveExpectedComandaStatus(startTime, now)` converte datas via `toSaoPauloDateKey` (`en-CA` `YYYY-MM-DD` em `America/Sao_Paulo`). Se a data do agendamento for estritamente maior que a data atual em São Paulo, o status esperado é `'blocked'`; caso contrário, é `'open'` (ou `null` em data inválida). Apenas comandas em `['open', 'blocked']` são sincronizáveis. | `application/appointment/comandaSync.ts:1-110` |
| **RN-GAI-05** | 🟢 | **Cancelamento, ocultação na grade e decisão financeira:** `cancelAppointment` mapeia `cancellationType === 'no_show'` para status `'no_show'` e os demais para `'cancelled'`, marcando `hiddenFromSchedule = true` quando `cancellationType` é `'registration_error'` ou `'test'`. Coleta comandas vinculadas deduplicadas em `open` e `blocked` e consulta `checkComandaHasValidPayments(tenantId, comanda.id)`: se existir pagamento válido e `!paymentDecision`, lança `AppointmentError(..., 'PAYMENT_DECISION_REQUIRED')`. Com `paymentDecision === 'remarcar'`, comandas pagas são preservadas; com `'estornar'`, os pagamentos de `getComandaPaymentSummary` são estornados via `reverseComandaPayment` (`refundMethod: 'internal_credit'`, `actorId: userId`), impedindo o cancelamento da comanda em caso de falha de estorno. | `application/appointment/lifecycle.ts:259-365` |
| **RN-GAI-06** | 🟢 | **Transição de status e detecção de conflito de horário:** `changeStatus` rejeita transições quando o agendamento já está em `'cancelled'` ou `'no_show'` (`AppointmentError(..., 'INVALID_TRANSITION')`). `checkTimeConflict` consulta agendamentos do `staffId` na janela `[startTime, endTime]` e retorna `true` se existir item com `id !== excludeAppointmentId` cujo status não seja `'cancelled'` nem `'no_show'`. | `application/appointment/movement.ts:17-37,98-116` |
| **RN-GAI-07** | 🟢 | **Validação estrutural de bloqueios de agenda:** `validateBlock` exige `reason` não vazio, `startDate` e `endDate >= startDate`. Para `blockType === 'time_range'`, exige `startTime`, `endTime` e `endTime > startTime`. Para `recurrenceType === 'weekly'`, exige `startDate === endDate` e, se `recurrenceUntil` informado, `recurrenceUntil >= startDate`. | `application/scheduleBlock.ts:86-117` |
| **RN-GAI-08** | 🟢 | **Cancelamento em lote ao salvar bloqueio:** ao executar `saveBlock` com `existingAppointmentsAction === 'cancel'`, o serviço consulta `findImpactedAppointments` e chama `cancelAppointment` para cada item impactado com `cancellationType: 'other'`, `cancellationReason: 'Cancelado por bloqueio: ...'`, `userId` e `paymentDecision: 'remarcar'`, registrando eventuais falhas individuais via `console.warn` sem abortar os demais. | `application/scheduleBlock.ts:177-221` |
| **RN-GAI-09** | 🟢 | **Classificação operacional da fila da cadeira:** `classifyChairQueue` filtra por `professionalId` (exceto `'all'`) e particiona por status ordenando cada grupo por `startTime` crescente: `inProgressList`, `waitingList` (`confirmed \| pending \| scheduled`), `completedList` e `cancelledList` (`cancelled \| no_show`). `inProgress` assume apenas `inProgressList[0] || null`; excedentes (`inProgressList.slice(1)`) entram na frente de `waitingList` para compor `combinedWaiting` (`next` = primeiro, `upcoming` = restante). | `src/utils/barberQueue.ts:60-118` |
| **RN-GAI-10** | 🟢 | **Duração nominal de serviços e lista de espera:** `DURATION_PRESETS` define intervalos de `15m` a `3h`, e `calculateServicesNominalDuration` soma durações + buffers impondo piso mínimo de `30` minutos. Na lista de espera (`waitlistService`), entradas são criadas com `status: 'waiting'` no escopo `barber` com filtro `tenant_id`, e a transição para `'notified'` grava `notified_at` com timestamp ISO atual. | `src/utils/scheduleDuration.ts`; `services/waitlistService.ts:1-120` |
| **RN-GAI-11** | 🟡 | **Inconsistências potenciais identificadas no legado (a endereçar):** (a) `cancelAppointment` executa `appointmentRepository.cancel` antes de validar pagamentos e lançar `PAYMENT_DECISION_REQUIRED`; (b) `findImpactedAppointments` filtra por faixa de datas (`getLocalDayRangeIso`) e `professional_id`, sem filtrar por janela horária `start_time`/`end_time` quando `block_type === 'time_range'`. | `application/appointment/lifecycle.ts:269,315-320`; `application/scheduleBlock.ts:143-171` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-GAI-01** | 🟢 | Permitir criar agendamentos internos com 1 ou múltiplos serviços, calculando desconto promocional aplicável e emitindo eventos de domínio e marco TTFA do tenant. | RN-GAI-01, RN-GAI-02 |
| **RF-GAI-02** | 🟢 | Permitir editar detalhes e observações de agendamentos existentes, protegendo campos financeiros/estruturais quando houver comanda finalizada e sincronizando alterações em comandas abertas/bloqueadas. | RN-GAI-03, RN-GAI-04 |
| **RF-GAI-03** | 🟢 | Permitir mover status operacionais (`changeStatus`) respeitando bloqueio de transição a partir de estados terminais (`cancelled`, `no_show`). | RN-GAI-06 |
| **RF-GAI-04** | 🟢 | Permitir reagendar horário e profissional (`rescheduleAppointment`) e consultar choques de horário (`checkTimeConflict`), impedindo troca de profissional se a comanda já estiver finalizada. | RN-GAI-03, RN-GAI-04, RN-GAI-06 |
| **RF-GAI-05** | 🟢 | Permitir cancelar atendimentos ou marcar ausência (`no_show`) com opção de ocultação na grade para erros de cadastro/testes e tratamento explícito de pagamentos vinculados (`remarcar` ou `estornar` em crédito interno). | RN-GAI-05, RN-GAI-11 |
| **RF-GAI-06** | 🟢 | Permitir criar, atualizar, validar conflitos e remover bloqueios de agenda (dia inteiro, faixa horária ou semanal), com opção de cancelar agendamentos impactados no período. | RN-GAI-07, RN-GAI-08, RN-GAI-11 |
| **RF-GAI-07** | 🟢 | Fornecer visão estruturada da fila da cadeira por profissional (`inProgress`, `next`, `upcoming`, métricas e ação recomendada) e cálculo automático de duração nominal mínima dos serviços selecionados. | RN-GAI-09, RN-GAI-10 |
| **RF-GAI-08** | 🟢 | Permitir listar, contar, cadastrar e atualizar status de clientes na lista de espera (`waitlistService`) com registro de notificação e isolamento por `tenant_id`. | RN-GAI-10 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Isolamento Multi-Tenant:** todas as consultas e comandos em repositórios de agendamento, bloqueios e `waitlistService` (`getScopedClient('barber')`) exigem `tenantId` explícito na camada de aplicação/serviço e aderência à RLS em banco.
- 🟢 **Consistência Temporal e Fuso Horário:** a determinação do status `open` vs `blocked` de comandas sincronizadas adota explicitamente o fuso fixo `America/Sao_Paulo` (`SAO_PAULO_TIMEZONE`), independentemente do fuso do navegador do operador (`application/appointment/comandaSync.ts`).
- 🟢 **Idempotência e Telemetria Não-Bloqueante:** criação de agendamento repassa `idempotencyKey` como `correlationId` do evento `AppointmentCreated`, enquanto a medição de `TenantFirstAppointmentReached` (`ttfaMs`) executa em modo *best-effort* (`application/appointment/lifecycle.ts`).
- 🟡 **Resiliência vs Atomicidade:** `updateAppointment`, `saveBlock` e `countWaiting` priorizam degradação graciosa via `console.warn` (retornando fallback `no_comanda` ou `0`), enquanto `cancelAppointment` apresenta risco de estado parcial caso aborte após `appointmentRepository.cancel` (`lifecycle.ts:269`) ao lançar `PAYMENT_DECISION_REQUIRED` (`lifecycle.ts:315-320`).
- 🔴 **Desempenho e Latência de UI:** métricas de tempo de resposta de renderização da grade em `pages/Schedule.tsx` não foram auditadas em tempo de execução nesta etapa.

---

## 6. Critérios de Aceitação

### Cenário 1: Criação de agendamento com múltiplos serviços e marco TTFA (🟢)
```gherkin
Dado um tenant que ainda não possui "first_appointment_at" registrado
Quando o operador aciona "createAppointment" com "clientName" válido e 2 ou mais "serviceIds"
Então o sistema invoca a RPC "create_appointment_with_services" com "p_services"
E publica o evento "TenantFirstAppointmentReached" com "ttfaMs >= 0" em modo best-effort
E publica o evento "AppointmentCreated" com "correlationId" igual a "idempotencyKey"
```

### Cenário 2: Tentativa de alterar profissional em agendamento com comanda fechada (🟢)
```gherkin
Dado um agendamento com comanda vinculada no status "paid", "closed" ou "billed"
Quando o operador aciona "updateAppointment" alterando "staff_id" (ou "rescheduleAppointment" mudando de profissional)
Então o sistema bloqueia a alteração protegida retornando status "blocked_closed" com o "comandaId"
E em "updateAppointment" persiste somente alterações em "notes" caso tenham sido enviadas
```

### Cenário 3: Cancelamento com pagamento válido sem decisão informada (🟢 / 🟡)
```gherkin
Dado um agendamento vinculado a comanda "open" ou "blocked" que possui pagamento válido segundo "checkComandaHasValidPayments"
Quando o operador chama "cancelAppointment" sem informar "paymentDecision"
Então o sistema lança "AppointmentError" com código "PAYMENT_DECISION_REQUIRED"
E (risco legado observado) "appointmentRepository.cancel" já terá sido chamado na linha 269 caso não haja transação envolvente
```

### Cenário 4: Cancelamento com estorno automático de crédito interno (🟢)
```gherkin
Dado um agendamento vinculado a comanda com pagamento válido
Quando o operador chama "cancelAppointment" com "paymentDecision = 'estornar'"
Então o sistema consulta "getComandaPaymentSummary" e chama "reverseComandaPayment" com "refundMethod = 'internal_credit'" e "actorId = userId"
E cancela apenas as comandas cujo estorno não falhou
```

### Cenário 5: Bloqueio de faixa horária inválido ou com cancelamento de impactados (🟢 / 🟡)
```gherkin
Dado um rascunho de bloqueio do tipo "time_range" com "endTime <= startTime"
Quando "validateBlock" é executado
Então o sistema rejeita a operação por violação de validação horária
E quando um bloqueio válido é salvo com "existingAppointmentsAction = 'cancel'"
Então "saveBlock" cancela cada item retornado por "findImpactedAppointments" usando "paymentDecision = 'remarcar'"
```

### Cenário 6: Classificação de fila da cadeira com múltiplos atendimentos em andamento (🟢)
```gherkin
Dado uma lista de agendamentos de um profissional onde existem 2 itens com status "in_progress" e 2 com status "confirmed"
Quando "classifyChairQueue" processa a lista
Então apenas o item "in_progress" mais antigo permanece em "inProgress"
E o segundo item "in_progress" é posicionado antes dos itens "confirmed" na lista "combinedWaiting" ("next" e "upcoming")
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-GAI-01, RF-GAI-02, RF-GAI-03, RF-GAI-04, RF-GAI-05 | **Must** | Núcleo transacional da operação diária da barbearia e integridade financeira com comandas. |
| RF-GAI-06 | **Must** | Impede agendamentos em períodos indisponíveis e evita choques com bloqueios operacionais. |
| RF-GAI-07 | **Should** | Organiza a cadência de atendimento do barbeiro (`barberQueue`) e padroniza duração de slots. |
| RF-GAI-08 | **Should** | Recupera horários ociosos via lista de espera com controle de notificação (`waitlistService`). |
| Recorrência Club dos Chefes (`recurringSchedule.ts`) e detalhes UI (`pages/Schedule.tsx`) | **Could** / 🔴 | Escopo adjacente com lacuna de leitura detalhada a consolidar em auditoria futura. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `application/appointment/lifecycle.ts` | `createAppointment` (28-145), `updateAppointment` (147-235), `resolveFinalPrice` (237-257), `cancelAppointment` (259-365); linhas 366-400 não lidas | 🟢 (1-365) / 🔴 (366-400) |
| `application/appointment/movement.ts` | `changeStatus` (17-37), `rescheduleAppointment` (39-96), `checkTimeConflict` (98-116) | 🟢 |
| `application/appointment/comandaSync.ts` | `SYNCABLE_STATUSES`, `FINALIZED_STATUSES`, `SAO_PAULO_TIMEZONE`, `isSyncableComandaStatus`, `toSaoPauloDateKey`, `resolveExpectedComandaStatus`, `syncComandaForAppointmentUpdate` (1-110); linhas 111-222 não lidas | 🟢 (1-110) / 🔴 (111-222) |
| `application/scheduleBlock.ts` | `ScheduleBlockError`, `validateBlock` (86-117), `checkConflicts` (122-138), `findImpactedAppointments` (143-171), `saveBlock` (177-221), `deleteBlock` (226-230), `listBlocks` (235-241) | 🟢 |
| `src/utils/barberQueue.ts` | `RecommendedAction` (50-55), `classifyChairQueue` (60-118), `getRecommendedPrimaryAction` (123-130); linhas 131-216 não lidas | 🟢 (1-130) / 🔴 (131-216) |
| `services/waitlistService.ts` | `listWaitlist`, `countWaiting`, `createEntry`, `updateStatus` (1-120); linhas 121-143 não lidas | 🟢 (1-120) / 🔴 (121-143) |
| `src/utils/scheduleDuration.ts` | `DURATION_PRESETS`, `calculateServicesNominalDuration` | 🟢 (registrado no módulo 2) |
| `pages/Schedule.tsx`, `application/chefClub/recurringSchedule.ts` | Camada UI da agenda interna e geração recorrente do clube | 🔴 |
| `tests/e2e/flows/flow1-appointment-to-cash-closing.spec.ts`, `flow3-cancel-reverse.spec.ts` | Fluxos E2E de ciclo completo e cancelamento/estorno | 🟡 |
