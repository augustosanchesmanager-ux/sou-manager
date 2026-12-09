# `agenda-agendamento-publico` — Design Técnico

> Unit `4/36` · Módulo `2/12` (`agenda-agendamento-publico/`).

## Interface

### Funções de Aplicação, Serviços & Utilidades (`🟢 CONFIRMADO`)

| Símbolo | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `createAppointment` | `(params: CreateAppointmentParams)` | `Promise<CreateAppointmentResult>` | Seleciona RPC multi-serviço vs comanda; verifica `first_appointment_at` e publica `AppointmentCreated`. |
| `updateAppointment` | `(params: UpdateAppointmentParams)` | `Promise<ComandaSyncResult>` | Checa trava pós-checkout (`paid`/`closed`/`billed`); sincroniza comanda vinculada. |
| `rescheduleAppointment` | `(params: RescheduleAppointmentParams)` | `Promise<ComandaSyncResult>` | Impede troca de profissional em comanda liquidada; move horário e ressincroniza. |
| `changeStatus` | `(params: ChangeStatusParams)` | `Promise<void>` | Permite `'confirmed' \| 'in_progress' \| 'completed'`; proíbe saída de `'cancelled'`/`'no_show'`. |
| `cancelAppointment` | `(params: CancelAppointmentParams)` | `Promise<void>` | Checa `check_comanda_has_valid_payments`, aplica `PaymentDecision`, marca `hidden_from_schedule` se erro/teste. |
| `checkTimeConflict` | `(tenantId, staffId, startTime, endTime, excludeAppointmentId?)` | `Promise<boolean>` | Verifica sobreposição do profissional ignorando `'cancelled'` e `'no_show'`. |
| `scheduleBlockService.validateBlock` | `(params: ValidateBlockParams)` | `string[]` | Lista mensagens de validação; vazio indica payload válido. |
| `classifyChairQueue` | `(appointments: QueueAppointment[], professionalId?)` | `ChairQueueClassification` | Separa filas da cadeira e rebaixa múltiplos `in_progress` excedentes. |
| `waitlistService.{listWaitlist,countWaiting,createEntry,updateStatus}` | `(tenantId, ...)` | `Promise<WaitlistEntry[] \| number \| WaitlistEntry \| void>` | Usa `getScopedClient('barber')` filtrando sempre por `tenant_id`. |

### Cliente Público Anônimo (`src/pages/public/booking/hooks/bookingService.ts`) (`🟢 CONFIRMADO`)

| Função Exportada | RPC Invocada (`getPublicAnonymousClient()`) | Retorno |
|---|---|---|
| `getPublicTenantProfile(tenantIdentifier)` | `get_public_tenant_profile` | `Promise<PublicTenantProfile \| null>` |
| `getPublicShowcaseProducts(slug)` | `get_public_showcase_products` | `Promise<PublicShowcaseProduct[]>` |
| `getPublicAvailableSlots(tenantIdentifier, staffId, serviceIds, date)` | `get_public_available_slots` | `Promise<PublicAvailableSlotsResponse>` |
| `createPublicBooking(request)` | `create_public_booking` | `Promise<CreatePublicBookingResult>` |
| `cancelPublicBooking(tenantIdentifier, publicToken)` | `cancel_public_booking` | `Promise<{ appointment_id, status, cancelled_at, cancelled, idempotent }>` |
| `lookupPublicBookingClient(tenantIdentifier, clientPhone, targetDate?)` | `lookup_public_booking_client` | `Promise<PublicClientLookupResult>` |

## Fluxo Principal
1. **Agendamento Interno & Sincronização (`pages/Schedule.tsx` → `application/appointment/`):**
   - Tela calcula duração padrão via `calculateServicesNominalDuration` (mínimo `30` min), valida conflito via `checkTimeConflict` e aciona `createAppointment`.
   - `createAppointment` cria o registro e sincroniza comanda vinculada; se `tenant.first_appointment_at` era nulo, emite `TenantFirstAppointmentReached` junto de `AppointmentCreated`.
   - Ao movimentar para `'confirmed'`, `'in_progress'` ou `'completed'` via `changeStatus`, a fila da cadeira em `classifyChairQueue` reflete imediatamente quem está em atendimento (`inProgress`) e o próximo da fila (`next`).
2. **Agendamento Público Online (`/agendar/:tenantSlug`):**
   - `PublicBookingPage` carrega `getPublicTenantProfile(slug)` e `getPublicShowcaseProducts(slug)` usando `getPublicAnonymousClient()`.
   - Cliente informa telefone e dispara `lookupPublicBookingClient` para detectar cadastro recorrente (`masked_name`), agendamentos no mesmo dia (`has_same_day_booking`) e lista de dependentes.
   - Seleção de profissional/serviços/data chama `getPublicAvailableSlots`, executando grade âncora + buffer 1x no PostgreSQL (ou retornando `has_shorter_slots` se vazio).
   - Confirmação envia `createPublicBooking` com `idempotency_key`; sucesso exibe o `public_token` recém-gerado uma única vez.

## Fluxos Alternativos
- **Edição/reagendamento bloqueado pós-checkout:** se comanda associada está em `paid`/`closed`/`billed`, retorna `blocked_closed` mantendo integridade financeira (`ADR-035`).
- **Cancelamento com pagamento prévio:** ausência de `paymentDecision` interrompe com `PAYMENT_DECISION_REQUIRED`; `'estornar'` executa `reverse_comanda_payment` (`internal_credit`) antes de cancelar comanda e atendimento.
- **Cancelamento público por token:** `cancelPublicBooking` normaliza espaços (`' '` → `'+'`) antes de enviar `p_public_token` e mapeia erros `invalid_token`, `token_expired`, `token_revoked` ou `cancellation_window_closed`.
- **Erros tipados do PostgreSQL (`mapPostgresError`):** código `23P01` ou mensagens nomeadas convertem para `PublicBookingError` legível em português na UI pública; `lookupPublicBookingClient` degrada silenciosamente para `{ found: false, masked_name: null }` caso a RPC falhe.
- **Mock de desenvolvimento (`isMockEnabled` / `allowMockFallback`):** ativo apenas via flags explicitas em ambiente não-`PROD`; bloqueado em produção.

## Dependências
- **Módulo 1 (`auth-access-tenant`):** `App.tsx` (rotas `/schedule`, `/booking-settings`, `/agendar/:tenantSlug`, redirects `/booking/:slug` e `/c/:slug`), `ModuleRoute('portal')`, `getPublicAnonymousClient` / `getScopedClient` em `src/lib/supabase/client.ts`.
- **Módulo 3 (`comandas-checkout-pdv`):** `comandaSync.ts`, `comandaScheduleSync.ts`, `check_comanda_has_valid_payments`, `reverse_comanda_payment`.
- **Módulo 6 (`clients-crm-club-loyalty`):** `clients` (inclusive `parent_client_id` / dependentes) e recorrência `application/chefClub/recurringSchedule.ts`.
- **Módulo 9 (`events-outbox-observability`):** `appEventBus` (`AppointmentCreated`, `AppointmentCancelled`, `TenantFirstAppointmentReached`).

## Decisões de Design Identificadas

| Decisão | Evidência no código | Confiança |
|---|---|---|
| Cliente anônimo separado (`persistSession: false`) para impedir que cookie/localStorage de barbeiro logado vaze para rotas públicas | `src/pages/public/booking/hooks/bookingService.ts:6, 83` | 🟢 |
| Cálculo de grade âncora + `has_shorter_slots` centralizado em RPC SQL (`20261129044000`) evitando corrida de fuso/regras no frontend | `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:15-120` | 🟢 |
| Bloqueio explícito `blocked_closed` em comandas liquidadas (`ADR-035`) ao invés de mutar retroativamente itens já faturados | `application/appointment/lifecycle.ts:202-212`, `movement.ts:63-71` | 🟢 |
| Normalização de `+` no `public_token` em `cancelPublicBooking` para resistir a query strings não escapadas | `src/pages/public/booking/hooks/bookingService.ts:275` | 🟢 |

## Estado Interno
- **`WaitlistService`:** stateless; todo estado persiste em `waitlist` no Supabase.
- **`ScheduleBlockApplicationService` & `appointment/`:** serviços stateless sobre `schedule_blocks`, `appointments`, `appointment_services`, `comandas`, `public_booking_tokens` e `online_booking_settings`.
- **`PublicBookingPage` & `Schedule.tsx`:** gerenciam estado transitório de seleção de serviços, profissional, data e feedback de carregamento/erro.

## Observabilidade
- Eventos de domínio emitidos: `AppointmentCreated`, `AppointmentCancelled`, `TenantFirstAppointmentReached` (carregando `ttfaMs`).
- Logs estruturados prefixados em console para falhas de lista de espera (`[WAITLIST_SERVICE]`) e fallbacks dev de booking público (`[BookingService]`).

## Riscos e Lacunas
- 🔴 **Edge Functions satélite não abertas nesta etapa:** lógica interna exata de `process-reminders`, `waitlist-notifier` e `site-sanchez-appointments` (além da recorrência completa em `application/chefClub/recurringSchedule.ts`) ainda depende de inspeção direta nas sub-units ou na revisão cruzada.
- 🟡 **Fallback silencioso em `lookupPublicBookingClient`:** qualquer erro na RPC retorna `{ found: false, masked_name: null }` para não travar o preenchimento do cliente, o que pode mascarar falhas de infra se não monitorado no backend.
