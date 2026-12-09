# Plano de Tarefas e Verificação — Gestão da Agenda Interna (`gestao-agenda-interna`)

> **Módulo:** [agenda-agendamento-publico](../tasks.md)
> **Escopo:** Tarefas técnicas de consolidação, mitigação dos riscos reais encontrados no legado e cobertura de testes para `gestao-agenda-interna`.
> **Nota de Confiança:** 🟢 Observado diretamente no código · 🟡 Inferido por evidência parcial · 🔴 Lacuna (trecho não inspecionado).

---

## 1. Pré-requisitos

- 🟢 Leitura integral das especificações de [requirements.md](requirements.md) e [design.md](design.md).
- 🟢 Preservação da governança `AGENTS.md`: não alterar testes existentes para fazê-los passar; qualquer mudança de schema/RPC ou regra de negócio exige autorização explícita do PO e ADR correspondente.
- 🟡 Acesso ao ambiente local configurado para testes unitários (`vitest`) e E2E (`tests/e2e/` com `.env.local` real quando aplicável).

---

## 2. Tarefas

### 2.1 Auditoria de Lacunas e Mapeamento Completo
- [ ] **T-GAI-01 (🔴)**: Inspecionar as linhas restantes não lidas de `application/appointment/lifecycle.ts` (`366–400`), `application/appointment/comandaSync.ts` (`111–222`), `src/utils/barberQueue.ts` (`131–216`) e `services/waitlistService.ts` (`121–143`) para fechar todas as assinaturas e branches residuais.
- [ ] **T-GAI-02 (🔴)**: Auditar `pages/Schedule.tsx` e `application/chefClub/recurringSchedule.ts` para validar como a UI consome `PAYMENT_DECISION_REQUIRED` e `blocked_closed`, além de documentar regras de agendamento recorrente do Club dos Chefes.

### 2.2 Correções / Endurecimentos Prioritários Identificados no Legado
- [ ] **T-GAI-03 (🟡 Crítico)**: Corrigir a ordem de execução em `cancelAppointment` (`application/appointment/lifecycle.ts:269,315-320`) movendo a coleta de comandas + checagem `checkComandaHasValidPayments` + validação de `paymentDecision` (`PAYMENT_DECISION_REQUIRED`) para **antes** da chamada mutadora `appointmentRepository.cancel` (sujeito à validação com o PO caso exija ajuste em fluxo existente).
- [ ] **T-GAI-04 (🟡 Crítico)**: Corrigir `findImpactedAppointments` (`application/scheduleBlock.ts:143-171`) para filtrar agendamentos pela sobreposição real da janela horária `[startTime, endTime]` quando `blockType === 'time_range'`, evitando listar ou cancelar agendamentos do mesmo dia fora do período bloqueado.
- [ ] **T-GAI-05 (🟡)**: Avaliar retorno explícito de aviso em `updateAppointment` e `saveBlock` quando ocorrer erro capturado por `console.warn` durante `syncComandaForAppointmentUpdate` ou cancelamento parcial de impactados, permitindo feedback transparente na UI.

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`application/appointment/`, `application/scheduleBlock.ts`, `src/utils/`, `services/`)
- [ ] **UT-GAI-01 (🟢)**: `createAppointment` — validar erro `VALIDATION_ERROR` para `clientName` vazio ou `serviceIds` vazio; validar roteamento para `create_appointment_with_services` vs `create_appointment_with_comanda`; validar emissão *best-effort* de `TenantFirstAppointmentReached` e `AppointmentCreated` com `correlationId`.
- [ ] **UT-GAI-02 (🟢)**: `resolveFinalPrice` — cobrir fallback de `basePrice`, promoções `target_type = 'all'` vs `'service'`, desconto `'fixed'` com piso `0` e desconto percentual.
- [ ] **UT-GAI-03 (🟢)**: `updateAppointment` e `rescheduleAppointment` — cobrir retorno `blocked_closed` com comanda em `['paid', 'closed', 'billed']` ao alterar campos protegidos ou profissional; validar permissão de edição exclusiva de `notes`.
- [ ] **UT-GAI-04 (🟢)**: `comandaSync` — testar `resolveExpectedComandaStatus` na fronteira de meia-noite usando fuso `America/Sao_Paulo` (`'blocked'` para data futura em SP vs `'open'` para o dia atual).
- [ ] **UT-GAI-05 (🟢 / 🟡)**: `cancelAppointment` — cobrir `no_show`, `hiddenFromSchedule` (`registration_error`/`test`), `PAYMENT_DECISION_REQUIRED`, `paymentDecision = 'remarcar'` e `paymentDecision = 'estornar'` com falha parcial em `reverseComandaPayment`; adicionar teste de regressão garantindo que `appointmentRepository.cancel` não seja chamado antes de `PAYMENT_DECISION_REQUIRED` após a correção `T-GAI-03`.
- [ ] **UT-GAI-06 (🟢 / 🟡)**: `scheduleBlock` — testar `validateBlock` para `time_range` (`endTime <= startTime`), `recurrenceType === 'weekly'` (`startDate !== endDate`, `recurrenceUntil < startDate`), detecção de sobreposição horária em `findImpactedAppointments` (regressão `T-GAI-04`) e loop `existingAppointmentsAction === 'cancel'` com `paymentDecision: 'remarcar'`.
- [ ] **UT-GAI-07 (🟢)**: `classifyChairQueue` e `getRecommendedPrimaryAction` — cobrir ordenação por `startTime`, filtro por `professionalId`, alocação de `excessInProgress` antes da fila de espera e retorno de ação `'finish'` para `'in_progress'`.
- [ ] **UT-GAI-08 (🟢)**: `scheduleDuration` e `waitlistService` — cobrir piso mínimo de `30` minutos em `calculateServicesNominalDuration` e gravação de `notified_at` ao atualizar status para `'notified'` mantendo filtro `tenant_id`.

### 3.2 Testes E2E (Playwright — referência observada no repositório)
- [ ] **E2E-GAI-01 (🟡)**: Validar aderência dos fluxos existentes em [flow1-appointment-to-cash-closing.spec.ts](../../../tests/e2e/flows/flow1-appointment-to-cash-closing.spec.ts) e [flow3-cancel-reverse.spec.ts](../../../tests/e2e/flows/flow3-cancel-reverse.spec.ts) aos critérios de bloqueio e estorno documentados.

---

## 4. Tarefas de Migração de Dados

- 🟢 **Não aplicável nesta especificação**: nenhuma alteração de tabela ou coluna SQL foi necessária para documentar o fluxo atual.
- 🟡 **Condicional futura**: se o endurecimento de `T-GAI-03` evoluir para atomicidade integral em banco (agrupando cancelamento de agendamento e tratamento de comandas em única RPC), exigirá migration timestampada em `supabase/migrations/` e aprovação explícita do PO.

---

## 5. Ordem Sugerida

1. Executar **T-GAI-01** e **T-GAI-02** para fechar integralmente as lacunas `🔴` de leitura antes de qualquer refatoração.
2. Implementar os testes de caracterização unitária (**UT-GAI-01** a **UT-GAI-08**) sobre o comportamento atual antes de alterar código produtivo.
3. Endereçar com validação do PO as correções **T-GAI-03** (`cancelAppointment` antes de `PAYMENT_DECISION_REQUIRED`) e **T-GAI-04** (filtro de janela horária em `findImpactedAppointments`), ativando os respectivos testes de regressão.
4. Revisar comportamento de aviso em **T-GAI-05** e revalidar a suíte E2E (**E2E-GAI-01**).

---

## 6. Lacunas Pendentes (🔴)

- `application/appointment/lifecycle.ts`: linhas `366–400`.
- `application/appointment/comandaSync.ts`: linhas `111–222`.
- `src/utils/barberQueue.ts`: linhas `131–216`.
- `services/waitlistService.ts`: linhas `121–143`.
- `pages/Schedule.tsx`: integração visual de modais de confirmação (`PAYMENT_DECISION_REQUIRED`, `blocked_closed`), drag-and-drop e fila ao vivo.
- `application/chefClub/recurringSchedule.ts`: geração recorrente para assinantes do Club dos Chefes na agenda interna.
