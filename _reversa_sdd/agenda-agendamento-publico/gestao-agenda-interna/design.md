# Design Técnico — Gestão da Agenda Interna (`gestao-agenda-interna`)

> **Módulo:** [agenda-agendamento-publico](../design.md)
> **Escopo:** Contratos internos de aplicação, máquina de proteção com comandas, cálculo de bloqueios/fila/duração e serviço de lista de espera.
> **Nota de Confiança:** 🟢 Observado diretamente no código · 🟡 Inferido por evidência parcial · 🔴 Lacuna (trecho não inspecionado).

---

## 1. Interface e Contratos Observados

### 1.1 Serviços de Agendamento (`application/appointment/`)

- 🟢 **`AppointmentError`** (`lifecycle.ts`, `movement.ts`): erro de domínio/aplicação com códigos observados `'VALIDATION_ERROR' | 'RPC_ERROR' | 'NOT_FOUND' | 'INVALID_TRANSITION' | 'PAYMENT_DECISION_REQUIRED'`.
- 🟢 **`createAppointment`** (`lifecycle.ts:28-145`): recebe payload de criação contendo `tenantId`, `clientName`, `serviceIds`, `idempotencyKey` (entre outros campos repassados às RPCs); retorna erro `VALIDATION_ERROR` ou `RPC_ERROR`, roteando entre `create_appointment_with_services` (`p_services`) e `create_appointment_with_comanda` (`p_service_id`, `p_price`, `p_is_overbooked`).
- 🟢 **`updateAppointment`** (`lifecycle.ts:147-235`): avalia campos alterados (`staff_id`, `service_id`, `service_name`, `price`, `start_time`, `notes`); retorna objeto de resultado contendo `{ status: 'no_comanda' }`, `{ status: 'blocked_closed', comandaId, message }` ou resultado da sincronização via `syncComandaForAppointmentUpdate`.
- 🟢 **`resolveFinalPrice`** (`lifecycle.ts:237-257`): `(serviceId, basePrice, promotions)` -> consulta `serviceRepository.getPrice(serviceId)` com fallback `basePrice || 0` e devolve preço numérico com piso `0`.
- 🟢 **`cancelAppointment`** (`lifecycle.ts:259-365`): recebe parâmetros de cancelamento incluindo `appointmentId`, `tenantId`, `cancellationType`, `cancellationReason`, `userId`, `paymentDecision?` (`'remarcar' | 'estornar'`); lança `PAYMENT_DECISION_REQUIRED` quando aplicável ou processa cancelamento/estorno das comandas vinculadas.
- 🟢 **`changeStatus`** (`movement.ts:17-37`): valida `appointmentId` e existência, rejeita saída de `'cancelled'` / `'no_show'` com `'INVALID_TRANSITION'`, e delega para `appointmentRepository.updateStatus`.
- 🟢 **`rescheduleAppointment`** (`movement.ts:39-96`): atualiza `staff_id`, `staff_name`, `start_time`, `end_time` após verificar `FINALIZED_STATUSES` para troca de profissional; invoca `syncComandaForAppointmentUpdate`.
- 🟢 **`checkTimeConflict`** (`movement.ts:98-116`): retorna `boolean` verificando agendamentos ativos (`!== 'cancelled' && !== 'no_show'`) distintos de `excludeAppointmentId` no intervalo `[startTime, endTime]`.

### 1.2 Sincronização com Comandas (`application/appointment/comandaSync.ts`)

- 🟢 **`SYNCABLE_STATUSES`**: `Set(['open', 'blocked'])`.
- 🟢 **`FINALIZED_STATUSES`**: `Set(['paid', 'closed', 'billed'])`.
- 🟢 **`SAO_PAULO_TIMEZONE`**: `'America/Sao_Paulo'`.
- 🟢 **Helpers puros**:
  - `isSyncableComandaStatus(status): boolean`
  - `toSaoPauloDateKey(dateInput): string | null` (formato `en-CA` `YYYY-MM-DD`)
  - `resolveExpectedComandaStatus(startTime, now): 'open' | 'blocked' | null`
- 🟢 **`syncComandaForAppointmentUpdate`** (`comandaSync.ts:67-110`): percorre comandas vinculadas, ignora não sincronizáveis e prioriza `blocked_closed` em `firstBlocked` para `FINALIZED_STATUSES`. *(Implementação após linha 110: 🔴 LACUNA).*

### 1.3 Bloqueios de Agenda (`application/scheduleBlock.ts`)

- 🟢 **`ScheduleBlockError(message, code?, cause?)`**: classe de erro da camada de bloqueios.
- 🟢 **Métodos do serviço**:
  - `validateBlock(draft)` (`86-117`)
  - `checkConflicts(tenantId, draft, excludeBlockId?)` (`122-138`) -> consulta `scheduleBlocksApi.listHistory(tenantId)` e delega para `detectBlockConflicts`.
  - `findImpactedAppointments(tenantId, draft)` (`143-171`) -> consulta `appointmentRepository.list` usando `getLocalDayRangeIso` e filtra status ativos + `draft.professional_id` quando definido.
  - `saveBlock(params)` (`177-221`) -> cria ou atualiza via `scheduleBlocksApi`; opcionalmente cancela impactados em lote via `cancelAppointment`.
  - `deleteBlock` (`226-230`) e `listBlocks` (`235-241`).

### 1.4 Fila da Cadeira, Duração e Lista de Espera

- 🟢 **`classifyChairQueue(appointments, professionalId?)`** (`src/utils/barberQueue.ts:60-118`): retorna `{ inProgress, next, upcoming, completedList, cancelledList, metrics }` (`metrics` com `total`, `completedCount`, `inProgressCount`, `waitingCount`, `cancelledCount`).
- 🟢 **`getRecommendedPrimaryAction(status)`** (`src/utils/barberQueue.ts:123-130`): mapeia para `RecommendedAction` (`actionKey: 'finish' | 'start' | 'view_comanda' | 'none'`); para `'in_progress'`, retorna `{ actionKey: 'finish', label: 'Finalizar Atendimento', icon: 'task_alt', variant: 'success' }`.
- 🟢 **`scheduleDuration.ts`**: expõe `DURATION_PRESETS` (`15m`..`3h`) e `calculateServicesNominalDuration` (soma duração + buffer com mínimo de `30` min).
- 🟢 **`waitlistService`** (`services/waitlistService.ts:1-120`): expõe `listWaitlist(tenantId, date?)`, `countWaiting(tenantId, date?)`, `createEntry(tenantId, input)` e `updateStatus(tenantId, id, status)` usando `getScopedClient('barber')`.

---

## 2. Fluxo Principal

### 2.1 Atualização, Reagendamento e Cancelamento com Guarda de Comanda

```mermaid
flowchart TD
    U["Operador autenticado"] --> A{"Operacao solicitada"}
    A -->|"Atualizar / Reagendar"| B["Buscar agendamento anterior e comandas vinculadas"]
    B --> C{"Comanda em paid/closed/billed?"}
    C -->|"Sim e alteracao protegida ou troca de staff"| D["Retornar blocked_closed (atualiza apenas notes se aplicavel)"]
    C -->|"Nao"| E["Persistir alteracao em appointmentRepository"]
    E --> F["syncComandaForAppointmentUpdate (resolve open vs blocked em America/Sao_Paulo)"]

    A -->|"Cancelar / No-show"| G["appointmentRepository.cancel (executado na linha 269)"]
    G --> H["Coletar comandas open/blocked e chamar checkComandaHasValidPayments"]
    H --> I{"Ha pagamento valido?"}
    I -->|"Nao"| J["Cancelar comandas abertas/bloqueadas"]
    I -->|"Sim e !paymentDecision"| K["Lancar AppointmentError PAYMENT_DECISION_REQUIRED"]
    I -->|"Sim e remarcar"| L["Preservar comandas pagas"]
    I -->|"Sim e estornar"| M["getComandaPaymentSummary + reverseComandaPayment (internal_credit)"]
    M --> N["Cancelar comandas com estorno bem-sucedido; pular falhas"]
```

---

## 3. Fluxos Alternativos

- 🟢 **Criação com 1 serviço vs múltiplos serviços**: `createAppointment` direciona 1 serviço para `create_appointment_with_comanda` (enviando `p_service_id`, `p_price`, `p_is_overbooked`) e 2+ serviços para `create_appointment_with_services` (`p_services`).
- 🟢 **Edição somente de observações (`notes`)**: mesmo diante de comanda em `['paid', 'closed', 'billed']`, `updateAppointment` permite salvar alterações exclusivas em `notes` antes de retornar `blocked_closed` se outros campos protegidos também tiverem sido enviados.
- 🟢 **Falha de sincronização de comanda na edição**: `updateAppointment` captura exceções provenientes de `syncComandaForAppointmentUpdate`, emite `console.warn` e retorna `{ status: 'no_comanda' }` sem reverter a atualização do agendamento.
- 🟢 **Falha parcial de estorno em `cancelAppointment`**: quando `paymentDecision === 'estornar'` falha ao reverter um pagamento em `reverseComandaPayment`, o ID da comanda entra em `failedComandas` e essa comanda específica não é cancelada, preservando rastreio do valor pendente.
- 🟢 **Cancelamento em lote por bloqueio**: `saveBlock` com `existingAppointmentsAction === 'cancel'` força `paymentDecision: 'remarcar'` ao chamar `cancelAppointment`, evitando bloqueio por `PAYMENT_DECISION_REQUIRED` no loop em lote.
- 🟢 **Excesso de atendimentos simultâneos `in_progress`**: se existir mais de um item `in_progress` para a fila avaliada, `classifyChairQueue` mantém apenas o primeiro em `inProgress` e promove os demais ao topo de `combinedWaiting` antes dos itens `confirmed | pending | scheduled`.

---

## 4. Dependências

| Tipo | Dependência | Uso |
|---|---|---|
| Repositórios | `appointmentRepository`, `appointmentRpcRepository`, `serviceRepository`, `tenantRepository` | Persistência, RPCs de criação, verificação de pagamentos e lookup de preço/TTFA. |
| APIs / Clientes | `scheduleBlocksApi`, `getScopedClient('barber')` (`services/waitlistService.ts`) | CRUD/histórico de bloqueios e leitura/escrita da lista de espera no schema `barber`. |
| Estorno / Comandas | `getComandaPaymentSummary`, `reverseComandaPayment`, `syncComandaForAppointmentUpdate` | Sincronização de campos e estorno em `internal_credit` no cancelamento. |
| Domínio / Eventos | Barramento de eventos (`AppointmentCreated`, `TenantFirstAppointmentReached`) | Publicação com `correlationId: idempotencyKey` e medição TTFA. |
| Utilitários / Padrão Web | `detectBlockConflicts`, `getLocalDayRangeIso`, `Intl.DateTimeFormat` (`America/Sao_Paulo`) | Detecção de sobreposição de bloqueios, janelas diárias locais e comparação de data em SP. |

---

## 5. Decisões de Design Identificadas

- 🟢 **Proteção de integridade financeira pós-fechamento (`ADR-035`)**: após uma comanda atingir estado final (`paid`, `closed`, `billed`), alterações em profissional, serviço ou preço deixam de sincronizar automaticamente na agenda para evitar divergência contábil e de comissão.
- 🟢 **Determinação canônica de status de comanda por fuso fixo**: ao invés de confiar na data local da máquina cliente, `comandaSync.ts` normaliza `startTime` e `now` via `America/Sao_Paulo` (`en-CA`) para decidir entre `'blocked'` (data futura) e `'open'` (hoje/passado).
- 🟢 **Desacoplamento de TTFA na criação**: a falha ao consultar `tenantRepository.getById` ou emitir `TenantFirstAppointmentReached` é tratada em modo *best-effort* para nunca abortar um agendamento válido.

---

## 6. Estado Interno

- 🟢 **`classifyChairQueue`**: estrutura puramente derivada em memória a partir da coleção de agendamentos filtrada por `professionalId`, produzindo `inProgress`, `next`, `upcoming`, `completedList`, `cancelledList` e contadores em `metrics`.
- 🟢 **`syncComandaForAppointmentUpdate` / `cancelAppointment`**: mantêm estado transitório local de execução (`firstBlocked`, listas deduplicadas de comandas `open`/`blocked`, `failedComandas`) durante o pipeline da chamada.

---

## 7. Observabilidade

- 🟢 **Eventos de Domínio**:
  - `AppointmentCreated`: emitido sempre após criação bem-sucedida em `createAppointment`, com `correlationId: idempotencyKey` e `source: 'AppointmentApplicationService'`.
  - `TenantFirstAppointmentReached`: emitido na primeira marcação (`!tenantBefore.first_appointment_at`), carregando `ttfaMs = max(0, Date.now() - created_at)`.
- 🟢 **Logs de Alerta (`console.warn`)**:
  - Falha ao sincronizar comanda em `updateAppointment` (`lifecycle.ts`).
  - Erro individual ao cancelar agendamento impactado durante `saveBlock` (`scheduleBlock.ts`).
  - Erro na contagem de fila de espera `countWaiting` (`waitlistService.ts`, retornando `0`).

---

## 8. Riscos e Lacunas

- 🟡 **Risco Crítico — Ordem de execução em `cancelAppointment` (`application/appointment/lifecycle.ts:269,315-320`)**: `appointmentRepository.cancel` é invocado na linha `269`, antes da verificação de pagamentos válidos e do `throw new AppointmentError(..., 'PAYMENT_DECISION_REQUIRED')` nas linhas `315-320`. Se a operação não estiver encapsulada por rollback externo e a UI exibir apenas o modal de decisão caso o erro ocorra, o agendamento já pode estar marcado como cancelado no banco antes da decisão do operador (`remarcar` vs `estornar`).
- 🟡 **Risco Funcional — Super-cancelamento em bloqueio por faixa horária (`application/scheduleBlock.ts:143-171`)**: `findImpactedAppointments` consulta o intervalo diário (`getLocalDayRangeIso`) e filtra apenas status ativo e `professional_id`, ignorando `start_time`/`end_time` quando `blockType === 'time_range'`. Um bloqueio parcial de manhã pode listar (e cancelar, se `existingAppointmentsAction === 'cancel'`) agendamentos da tarde do mesmo dia.
- 🟡 **Risco de Estado Parcial Silencioso**: falhas em `syncComandaForAppointmentUpdate` dentro de `updateAppointment` (`console.warn` -> `'no_comanda'`) e falhas individuais em `saveBlock` (`console.warn`) não propagam erro estruturado ao usuário final.
- 🔴 **Lacunas de Inspeção Direta**:
  - `application/appointment/lifecycle.ts` linhas `366–400`.
  - `application/appointment/comandaSync.ts` linhas `111–222`.
  - `src/utils/barberQueue.ts` linhas `131–216`.
  - `services/waitlistService.ts` linhas `121–143`.
  - Camada visual completa de `pages/Schedule.tsx` e recorrência de clube em `application/chefClub/recurringSchedule.ts`.
