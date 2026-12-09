# `agenda-agendamento-publico` — Requisitos

> Unit `4/36` (Módulo `2/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação operacional derivada de `application/appointment/`, `application/scheduleBlock.ts`, `application/chefClub/recurringSchedule.ts`, `services/waitlistService.ts`, `src/utils/{barberQueue,scheduleDuration}.ts`, `src/pages/public/booking/hooks/bookingService.ts`, `App.tsx`, e `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql`.

## Visão Geral
Gerir o ciclo completo de agendamentos da barbearia — desde a grade operacional interna (multi-serviço, trava pós-checkout, bloqueios, fila de cadeira e lista de espera) até o portal público anônimo (`/agendar/:tenantSlug`), garantindo disponibilidade consistente por fuso horário e isolamento de sessão.

## Responsabilidades
- Criar, atualizar, reagendar, transicionar status e cancelar agendamentos internos com sincronização automática com comandas e emissão de eventos (`AppointmentCreated`, `AppointmentCancelled`, `TenantFirstAppointmentReached`). 🟢
- Gerenciar bloqueios de agenda (`full_day` e `time_range`, avulsos ou recorrentes semanais) com detecção de conflitos e ação sobre horários impactados. 🟢
- Classificar a fila de atendimento por profissional/cadeira (`inProgress`, `next`, `upcoming`, `completed`, `cancelled`). 🟢
- Administrar lista de espera por barbearia/data (`waitlist`) com rastreamento de notificação (`notified_at`). 🟢
- Expor portal público anônimo de agendamento, vitrine, lookup mascarado de cliente/dependentes e cancelamento via `public_token` efêmero isolado de sessões administrativas. 🟢

## Regras de Negócio
- **RN-01 (Seleção de RPC na criação interna e TTFA):** `createAppointment` escolhe `create_appointment_with_services` vs `create_appointment_with_comanda`; verifica `tenant.first_appointment_at` antes da criação e, se ausente, emite `TenantFirstAppointmentReached` com `ttfaMs` após o sucesso (`application/appointment/lifecycle.ts:28-60, 121-138`). 🟢
- **RN-02 (Duração nominal mínima e presets):** `calculateServicesNominalDuration` soma `duration_minutes || duration || 30` + `buffer` de cada serviço com piso mínimo de `30` minutos; `DURATION_PRESETS` oferece 9 intervalos de `15m` (`0.25h`) a `3h` (`src/utils/scheduleDuration.ts:13-23, 77-120`). 🟢
- **RN-03 (Detecção de conflito e bloqueio de reabertura):** `checkTimeConflict` desconsidera agendamentos em `'cancelled'` e `'no_show'`; `changeStatus` permite `'confirmed' | 'in_progress' | 'completed'`, proibindo transição a partir de `'cancelled'` ou `'no_show'` (`application/appointment/movement.ts:17, 98`). 🟢
- **RN-04 (Trava pós-checkout — `ADR-035`):** `updateAppointment` e `rescheduleAppointment` bloqueiam alterações de `staff_id`, `service_id`, `service_name` e `price` quando a comanda vinculada está finalizada (`paid`, `closed` ou `billed`), retornando `ComandaSyncStatus = 'blocked_closed'` e permitindo apenas atualizar `notes` (`application/appointment/lifecycle.ts:147-212`, `movement.ts:39-71`). 🟢
- **RN-05 (Cancelamento com pagamento prévio e ocultamento na grade):** ao cancelar agendamento vinculado a comandas `'open'`/`'blocked'`, consulta `check_comanda_has_valid_payments`; se houver pagamento e `paymentDecision` faltar, lança `AppointmentError('PAYMENT_DECISION_REQUIRED')`. Com `'remarcar'` preserva a comanda paga; com `'estornar'` executa `reverse_comanda_payment` (`refundMethod = 'internal_credit'`) antes de cancelar e publica `AppointmentCancelled`. Motivos `'registration_error'` ou `'test'` marcam `hidden_from_schedule = true` (`application/appointment/lifecycle.ts:259-360`). 🟢
- **RN-06 (Anomalia de múltiplos `in_progress` na fila da cadeira):** `classifyChairQueue` coloca apenas o 1º agendamento `in_progress` (mais antigo) no slot ativo `inProgress`, rebaixando excedentes para o topo de `next`/`upcoming` (`src/utils/barberQueue.ts:60-103`). 🟢
- **RN-07 (Regras de validação de bloqueios):** `ScheduleBlockApplicationServiceImpl.validateBlock` exige motivo, datas preenchidas (`endDate >= startDate`), `startTime` e `endTime` (`endTime > startTime`) para `time_range`, `startDate === endDate` para recorrência `'weekly'`, e `recurrenceUntil >= startDate` (`application/scheduleBlock.ts:86-117`). 🟢
- **RN-08 (Grade âncora, buffer híbrido 1x e hint de slots curtos no portal público):** `get_public_available_slots` valida `booking_enabled`/`online_booking_settings.is_active`, restringe data a `[hoje_tz, hoje_tz + horizon_days]`, aplica `now() + min_booking_notice_minutes` (`30` min padrão), passo da grade (`30` min padrão) e buffer 1x. Se não couber nenhum horário, sinaliza `has_shorter_slots` quando existe janela para o serviço ativo mais curto (`supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:15-120`). 🟢
- **RN-09 (Isolamento anônimo, token efêmero e dependentes no booking público):** todas as chamadas públicas usam `getPublicAnonymousClient()` (`persistSession: false`); mocks (`VITE_ENABLE_BOOKING_MOCK` / `VITE_BOOKING_MOCK`) são bloqueados em `PROD`; `createPublicBooking` aceita `idempotency_key` e campos de terceiro/dependente (`is_for_other`, `beneficiary_name`, `dependent_client_id`, `link_as_dependent`), devolvendo `public_token` em texto claro 1 única vez (`null` em retry idempotente); `cancelPublicBooking` normaliza espaços para `+` no token (`src/pages/public/booking/hooks/bookingService.ts:6, 34-68, 210-299`). 🟢
- **RN-10 (Lista de espera por tenant):** `waitlistService` usa `getScopedClient('barber')`, filtra sempre por `tenant_id`, cria registros com `status: 'waiting'` e preenche `notified_at = ISO now` ao transicionar para `'notified'` (`services/waitlistService.ts:8-120`). 🟢

## Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de Aceite |
|---|---|---|---|
| RF-01 | Criar agendamento interno com suporte a múltiplos serviços e sincronização de comanda | Must | `createAppointment` grava no PostgreSQL via RPC, atualiza/cria comanda e publica `AppointmentCreated`. |
| RF-02 | Reagendar, editar e alterar status preservando trava pós-checkout (`ADR-035`) | Must | Alteração protegida em comanda `paid`/`closed`/`billed` retorna `blocked_closed`; `cancelled`/`no_show` permanecem imutáveis. |
| RF-03 | Cancelar agendamento tratando comandas pagas (`remarcar` vs `estornar`) | Must | Dispara `PAYMENT_DECISION_REQUIRED` quando há pagamento válido e aplica a decisão escolhida atomicamente. |
| RF-04 | Gerenciar bloqueios pontuais e semanais com checagem de conflitos e agendamentos impactados | Should | `validateBlock` valida horários/datas e suporta decisão `keep \| review \| cancel` sobre horários conflitantes. |
| RF-05 | Classificar fila de atendimento por profissional em ordem cronológica | Should | `classifyChairQueue` preenche `inProgress`, `next`, `upcoming`, `completed`, `cancelled` e `metrics`. |
| RF-06 | Expor perfil público, vitrine e cálculo de slots disponíveis (`/agendar/:tenantSlug`) | Must | `getPublicTenantProfile`, `getPublicShowcaseProducts` e `getPublicAvailableSlots` retornam grade respeitando horizonte e antecedência. |
| RF-07 | Efetivar reserva pública com idempotência e suporte a dependentes no mesmo dia | Must | `createPublicBooking` cria reserva anônima com `idempotency_key` e mapeia erros tipados (`slot_occupied`, `same_day_booking_limit`, etc.). |
| RF-08 | Consultar cliente recorrente/dependentes no booking público sem vazar dados sensíveis | Should | `lookupPublicBookingClient` devolve `masked_name`, flag `has_same_day_booking` e lista de dependentes, falhando silenciosamente como `found: false`. |
| RF-09 | Cancelar reserva pública via `public_token` respeitando janela de cancelamento | Could | `cancelPublicBooking` normaliza token e rejeita com `cancellation_window_closed` se fora do prazo configurado. |
| RF-10 | Listar, contar, inserir e atualizar status na lista de espera (`waitlist`) | Should | Operações filtram por `tenant_id`, ordenam descendente por `created_at` e registram `notified_at`. |

## Requisitos Não Funcionais

| Tipo | Requisito inferido | Evidência no código | Confiança |
|---|---|---|---|
| Segurança | Portal público isola chamadas em `getPublicAnonymousClient()` (`persistSession: false`), impedindo vazamento de JWT administrativo no mesmo navegador | `src/pages/public/booking/hooks/bookingService.ts:6, 83, 178, 219, 283, 377` | 🟢 |
| Segurança / Ambiente | Proibição explícita de fallback para serviço mock de booking público em builds `PROD` | `src/pages/public/booking/hooks/bookingService.ts:34-68` (`import.meta.env.PROD`) | 🟢 |
| Concorrência / Idempotência | Constraint de exclusão SQL (`23P01`) mapeada para `slot_occupied` + suporte a `idempotency_key` em `create_public_booking` e `cancel_public_booking` | `src/pages/public/booking/hooks/bookingService.ts:228, 274, 325-327` | 🟢 |
| Isolamento Multi-Tenant | Filtro explícito `.eq('tenant_id', tenantId)` em todas as queries de `waitlistService` e verificação de `tenant_id` em `ScheduleBlock` | `services/waitlistService.ts:27, 65, 120`, `application/scheduleBlock.ts:17` | 🟢 |

> Inferido a partir do código. Validar SLA de disparo das Edge Functions de lembretes/fila de espera com operações.

## Critérios de Aceitação

```gherkin
Dado que um agendamento possui comanda vinculada já liquidada em status "paid"
Quando o usuário tenta alterar o profissional ou o serviço via updateAppointment ou rescheduleAppointment
Então a operação bloqueia mudanças protegidas retornando status "blocked_closed", permitindo apenas alterar notes.

Dado que um agendamento possui comanda com pagamento válido confirmado
Quando cancelAppointment é chamado sem informar paymentDecision
Então o serviço lança AppointmentError com code "PAYMENT_DECISION_REQUIRED" e não cancela o atendimento.

Dado que um cliente anônimo busca horários em /agendar/:slug fora do horizonte permitido ou antes da antecedência mínima
Quando create_public_booking valida a janela configurada
Então mapPostgresError traduz a resposta para PublicBookingError com code "booking_too_far" ou "booking_too_soon".

Dado que dois clientes tentam reservar simultaneamente o mesmo horário para o mesmo barbeiro
Quando o segundo commit atinge a constraint de exclusão temporal 23P01 no PostgreSQL
Então createPublicBooking lança PublicBookingError("slot_occupied") informando que o horário acabou de ser reservado.

Dado que não existem janelas para o combo de serviços escolhido no portal público, mas há espaço para um serviço mais curto
Quando get_public_available_slots retorna lista de slots vazia
Então a resposta inclui has_shorter_slots = true para orientar o cliente na UI.
```

## Prioridade (MoSCoW)

| Requisito | MoSCoW | Justificativa |
|---|---|---|
| Ciclo de vida interno, trava pós-checkout e decisão de pagamento (RF-01..RF-03) | Must | Fluxo operacional central acoplado ao checkout e financeiro (`ADR-035`) |
| Portal público anônimo: slots, reserva idempotente e erros `23P01` (RF-06, RF-07) | Must | Canal direto com cliente final exigindo integridade contra corrida e vazamento de sessão |
| Fila da cadeira, bloqueios, lookup de dependentes e lista de espera (RF-04, RF-05, RF-08, RF-10) | Should | Recursos operacionais importantes para recepção e barbeiro sem travar fluxo mínimo de agenda |
| Cancelamento via token público pelo cliente final (RF-09) | Could | Exportado em `bookingService.ts:268` com nota `OUT OF SCOPE for UI` |

## Rastreabilidade de Código

| Arquivo | Função / Classe | Cobertura |
|---|---|---|
| `application/appointment/lifecycle.ts` | `createAppointment`, `updateAppointment`, `cancelAppointment` | 🟢 |
| `application/appointment/movement.ts` | `changeStatus`, `rescheduleAppointment`, `checkTimeConflict` | 🟢 |
| `application/scheduleBlock.ts` | `ScheduleBlockApplicationServiceImpl`, `ScheduleBlockError` | 🟢 |
| `services/waitlistService.ts` | `waitlistService.{listWaitlist,countWaiting,createEntry,updateStatus}` | 🟢 |
| `src/utils/barberQueue.ts` | `classifyChairQueue` | 🟢 |
| `src/utils/scheduleDuration.ts` | `calculateServicesNominalDuration`, `DURATION_PRESETS` | 🟢 |
| `src/pages/public/booking/hooks/bookingService.ts` | `getPublicTenantProfile`, `getPublicShowcaseProducts`, `getPublicAvailableSlots`, `createPublicBooking`, `cancelPublicBooking`, `lookupPublicBookingClient`, `registerPublicBookingPromoLead`, `mapPostgresError` | 🟢 |
| `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql` | `get_public_available_slots` (`has_shorter_slots`, grade âncora, buffer 1x) | 🟢 |
| `pages/Schedule.tsx`, `pages/portal/OnlineBookingSettings.tsx`, `src/pages/public/booking/PublicBookingPage.tsx` | Interfaces de agenda interna, configuração e portal público | 🟢 |
