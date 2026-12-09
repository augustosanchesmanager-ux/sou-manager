# `agenda-agendamento-publico` — Contratos Externos e RPCs

> Unit `4/36` · Contratos de RPCs anônimas/autenticadas, tabela `waitlist`, rotas públicas e eventos (`🟢 CONFIRMADO`).

## 1. Contratos RPC Públicas Anônimas (`getPublicAnonymousClient()`)

> **Origem:** `src/pages/public/booking/hooks/bookingService.ts:74-410` e `supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql`

### 1.1 `get_public_tenant_profile` & `get_public_showcase_products`
- **Entrada (`get_public_tenant_profile`):** `{ p_tenant_identifier: string }` → `PublicTenantProfile | null` (`tenant_id`, `name`, `slug`, `booking_enabled`, `booking_rules`, `services`, `staff`, `showcase_products`).
- **Entrada (`get_public_showcase_products`):** `{ p_tenant_identifier: slug }` (🟡 inferido pelo wrapper `getPublicShowcaseProducts`).

### 1.2 `get_public_available_slots`
- **Entrada:** `{ p_tenant_identifier: string, p_staff_id: string | null, p_service_ids: string[], p_date: string }`
- **Regras padrão SQL (`20261129044000`):** `timezone = 'America/Sao_Paulo'`, `horizon_days = 30`, `min_booking_notice_minutes = 30`, `appointment_interval_minutes = 30`.
- **Saída (`PublicAvailableSlotsResponse`):** lista de slots calculados em grade âncora + buffer 1x + flag booleana `has_shorter_slots`.

### 1.3 `create_public_booking`
- **Entrada:**
  - Obrigatórios: `p_tenant_identifier`, `p_staff_id`, `p_service_ids`, `p_start_time`, `p_client_name`, `p_client_phone`
  - Opcionais: `p_notes`, `p_idempotency_key`, `p_is_for_other`, `p_beneficiary_name`, `p_dependent_client_id`, `p_link_as_dependent`
- **Saída (`CreatePublicBookingResult`):** dados da reserva + `public_token` retornado em texto claro **apenas na primeira execução** (`null` quando `idempotent = true`).

### 1.4 `cancel_public_booking`
- **Entrada:** `{ p_tenant_identifier: string, p_public_token: string }` (espaços convertidos em `'+'` antes do envio).
- **Saída:** `{ appointment_id: string, status: 'cancelled', cancelled_at: string, cancelled: true, idempotent: boolean }`.

### 1.5 `lookup_public_booking_client`
- **Entrada:** `{ p_tenant_identifier: string, p_client_phone: string, p_target_date?: string | null }`.
- **Saída (`PublicClientLookupResult`):** `{ found, masked_name, client_name?, has_same_day_booking, existing_booking_time, existing_staff_name, existing_appointment_id, dependents? }`.

### 1.6 Catálogo de Erros Tipados (`PublicBookingErrorCode`)
| Código (`bookingService.ts:322-355`) | Origem Postgres / Trigger | Significado |
|---|---|---|
| `slot_occupied` | SQLSTATE `23P01` ou `'slot_occupied'` | Concorrência / horário recém-reservado |
| `booking_too_soon` | Mensagem `'booking_too_soon'` | Violação de `min_booking_notice_minutes` |
| `booking_too_far` | Mensagem `'booking_too_far'` | Além de `horizon_days` |
| `invalid_token` / `token_expired` / `token_revoked` | Mensagens homônimas | Estado inválido/expirado/já usado do `public_token` |
| `cancellation_window_closed` | Mensagem homônima | Fora da janela `public_cancel_window_minutes` |
| `same_day_booking_limit` / `same_day_beneficiary_required` | Mensagens homônimas | Restrição de dupla reserva no mesmo dia sem identificar beneficiário/dependente |
| `ERR_SLOT_UNAVAILABLE` | Código/mensagem homônima | Horário indisponível no momento da efetivação |

---

## 2. RPCs Internas Autenticadas (`application/appointment/`)
- `create_appointment_with_services` / `create_appointment_with_comanda` (criação atômica com vínculo opcional de comanda).
- `check_comanda_has_valid_payments` (verifica comandas `open`/`blocked` antes do cancelamento).
- `reverse_comanda_payment` (estorno com `refundMethod = 'internal_credit'` quando `paymentDecision === 'estornar'`).
- `sync_comanda_from_appointment` (sincronia bidirecional agendamento ↔ comanda).

---

## 3. Tabela `waitlist` (`services/waitlistService.ts`)
- Campos consumidos via `getScopedClient('barber')`: `id`, `tenant_id`, `client_id`, `service_id`, `preferred_staff_id`, `desired_date`, `start_time_range`, `end_time_range`, `status` (`'waiting'` inicial, `'notified'` atualiza `notified_at`), `created_at`.

---

## 4. Rotas Públicas e Flags de Ambiente (`App.tsx`, `bookingService.ts`)
- **Rotas públicas:** `/agendar/:tenantSlug` (canônica), `/booking/:tenantSlug`, `/c/:tenantSlug*` (redirecionam via `BookingSlugRedirect`), `/feedback/:tenantSlug`, `/feedback/:tenantSlug/:token`, `/r/:tenantSlug`.
- **Flags (somente DEV/test — proibidas em `PROD`):** `VITE_ENABLE_BOOKING_MOCK`, `VITE_BOOKING_MOCK`.
- **Eventos de domínio emitidos:** `AppointmentCreated`, `AppointmentCancelled`, `TenantFirstAppointmentReached`.
