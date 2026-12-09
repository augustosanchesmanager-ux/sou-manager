# `agenda-agendamento-publico` — Tarefas de Implementação

> Unit `4/36` · Módulo `2/12` (`agenda-agendamento-publico/`).

## Pré-requisitos
- [ ] Tabelas `appointments`, `appointment_services`, `schedule_blocks`, `waitlist`, `online_booking_settings`, `public_booking_tokens`, `comandas` e `clients` criadas com RLS por `tenant_id`
- [ ] RPCs internas (`create_appointment_with_services`, `create_appointment_with_comanda`, `check_comanda_has_valid_payments`, `reverse_comanda_payment`, `sync_comanda_from_appointment`) e públicas (`get_public_tenant_profile`, `get_public_showcase_products`, `get_public_available_slots`, `create_public_booking`, `cancel_public_booking`, `lookup_public_booking_client`) aplicadas
- [ ] Cliente anônimo `getPublicAnonymousClient()` configurado em `src/lib/supabase/client.ts`

## Tarefas

- [ ] T-01, Implementar serviços de ciclo de vida e movimentação de agendamentos (`createAppointment`, `updateAppointment`, `cancelAppointment`, `rescheduleAppointment`, `changeStatus`, `checkTimeConflict`)
  - Origem no legado: `application/appointment/lifecycle.ts:28-360`, `application/appointment/movement.ts:17-98`
  - Critério de pronto: respeita trava `blocked_closed` (`ADR-035`), exige `PAYMENT_DECISION_REQUIRED` em comanda paga, calcula TTFA e impede reabertura de `cancelled`/`no_show`
  - Confiança: 🟢

- [ ] T-02, Implementar utilitários de duração nominal (`DURATION_PRESETS`) e fila da cadeira (`classifyChairQueue`)
  - Origem no legado: `src/utils/scheduleDuration.ts:13-120`, `src/utils/barberQueue.ts:60-103`
  - Critério de pronto: piso mínimo `30` min garantido; apenas o 1º `in_progress` permanece ativo e excedentes vão para o topo da fila de espera
  - Confiança: 🟢

- [ ] T-03, Implementar `ScheduleBlockApplicationServiceImpl` e integração com `scheduleBlocksApi`
  - Origem no legado: `application/scheduleBlock.ts:86-244`, `services/scheduleBlocksApi.ts`
  - Critério de pronto: valida regras `full_day` vs `time_range` e recorrência `weekly` (1 dia apenas), detecta conflitos e executa decisão sobre agendamentos impactados
  - Confiança: 🟢

- [ ] T-04, Implementar serviço de lista de espera (`waitlistService`)
  - Origem no legado: `services/waitlistService.ts:4-143`
  - Critério de pronto: `listWaitlist`, `countWaiting`, `createEntry` e `updateStatus` operam filtrados por `tenant_id` gravando `notified_at` ao notificar
  - Confiança: 🟢

- [ ] T-05, Implementar `get_public_available_slots` SQL e cliente anônimo `bookingService.ts` com mapeamento `mapPostgresError`
  - Origem no legado: `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql`, `src/pages/public/booking/hooks/bookingService.ts:74-420`
  - Critério de pronto: aplica grade âncora + buffer 1x + `has_shorter_slots`, usa sempre `getPublicAnonymousClient()`, bloqueia mocks em `PROD` e traduz todos os 10 códigos `PublicBookingErrorCode`
  - Confiança: 🟢

- [ ] T-06, Conectar páginas SPA e redirecionamentos (`/schedule`, `/booking-settings`, `/agendar/:tenantSlug`, `/booking/:tenantSlug`, `/c/:tenantSlug*`)
  - Origem no legado: `App.tsx:245-315`, `pages/Schedule.tsx`, `pages/portal/OnlineBookingSettings.tsx`, `src/pages/public/booking/PublicBookingPage.tsx`, `src/lib/apps/publicUrl.ts`
  - Critério de pronto: redirects canônicos levam a `/agendar/:tenantSlug`; `/booking-settings` protegido por `ModuleRoute('portal')` + `ManagerRoute`
  - Confiança: 🟢

## Tarefas de Teste

- [ ] TT-01, Testar `lifecycle.ts` e `movement.ts` (trava pós-checkout, `PAYMENT_DECISION_REQUIRED` para `'remarcar'` vs `'estornar'`, ocultamento de erro/teste e bloqueio após `cancelled`/`no_show`)
- [ ] TT-02, Testar `classifyChairQueue` (múltiplos `in_progress`, ordenação por `startTime`) e `calculateServicesNominalDuration` (fallback `30` min)
- [ ] TT-03, Testar `ScheduleBlockApplicationServiceImpl.validateBlock` (intervalos inválidos, `weekly` > 1 dia, `recurrenceUntil < startDate`)
- [ ] TT-04, Testar `bookingService.ts` (`mapPostgresError` com `23P01` e os 10 códigos, normalização `+` em `cancelPublicBooking`, proibição de mock em `PROD` e fallback seguro de `lookupPublicBookingClient`)
- [ ] TT-05, Executar suítes E2E `tests/e2e/flows/flow1-appointment-to-cash-closing.spec.ts` e `flow3-cancel-reverse.spec.ts`

## Ordem Sugerida
1. Migrations/RPCs SQL de agendamento interno e portal público anônimo (T-05 SQL + pré-requisitos).
2. Regras puras e Application Services (`scheduleDuration`, `barberQueue`, `appointment/`, `scheduleBlock`, `waitlistService` — T-01..T-04).
3. Camada de integração pública `bookingService.ts` e páginas/redirects SPA (T-05, T-06).

## Lacunas Pendentes (🔴)
- Mapear detalhadamente os handlers internos das Edge Functions satélite (`process-reminders`, `waitlist-notifier`, `site-sanchez-appointments`) e o motor completo de recorrência em `application/chefClub/recurringSchedule.ts`.
