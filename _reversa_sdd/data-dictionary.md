# Dicionário de Dados — sou-manager (`SMG Barber`)

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05`
> Nível de documentação: `completo` | Escala de confiança: `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## Módulo 1 — `auth-access-tenant`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `AccessRole` | `'superadmin' \| 'manager' \| 'barber' \| 'receptionist' \| 'unknown'` | `context/AuthContext.tsx:18` | 🟢 CONFIRMADO |
| `TenantRole` | `'superadmin' \| 'manager' \| 'barber' \| 'receptionist' \| 'staff' \| 'unknown'` | `src/lib/supabase/tenant.ts:21` | 🟢 CONFIRMADO |
| `ProfileStatus` | `'pending' \| 'active' \| 'suspended'` | `context/AuthContext.tsx:30` | 🟢 CONFIRMADO |
| `TenantStatus` | `'draft' \| 'trial' \| 'active' \| 'past_due' \| 'suspended' \| 'cancelled' \| 'archived'` | `domain/tenant/types.ts:15` | 🟢 CONFIRMADO |
| `TenantPlan` | `'free' \| 'pro' \| 'premium'` | `domain/tenant/types.ts:26` | 🟢 CONFIRMADO |
| `AccessLevel` | `'onboarding' \| 'full' \| 'restricted' \| 'readonly' \| 'none'` | `domain/authorization/effectiveState.ts:19` | 🟢 CONFIRMADO |
| `AccessWarning` | `'past_due' \| 'cancelled' \| 'readonly'` | `domain/authorization/effectiveState.ts:22` | 🟢 CONFIRMADO |
| `SystemAction` | `'system.access' \| 'system.onboarding' \| 'system.read' \| 'system.write' \| 'system.export' \| 'system.financial' \| 'system.stock' \| 'system.cadastral'` | `domain/authorization/accessPolicy.ts:31` | 🟢 CONFIRMADO |
| `AuthFailureKind` | `'none' \| 'unauthenticated' \| 'forbidden'` | `context/AuthContext.tsx:72` | 🟢 CONFIRMADO |
| `AppSlug` | `'barber' \| 'auto' \| 'club' \| 'estetica'` | `src/lib/supabase/schemas.ts:17` | 🟢 CONFIRMADO |

### Entidades e Value Objects

#### `Tenant` (`domain/tenant/types.ts:30`) / `TenantRecord` (`src/lib/supabase/tenant.ts:29`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` | `string` (UUID) | Sim | Gerado pelo PostgreSQL | 🟢 CONFIRMADO |
| `name` | `string` | Sim | Nome comercial do tenant | 🟢 CONFIRMADO |
| `slug` | `string \| null` | Em `Tenant`: Sim; em `TenantRecord`: Sim (nullable) | Slug único com sufixo incremental (`-2`, `-3`) no provisionamento | 🟢 CONFIRMADO |
| `status` | `TenantStatus` | Sim | Inicia como `'draft'` no provisionamento; fallback `'draft'` em `fetchTenantsByIds` | 🟢 CONFIRMADO |
| `plan` | `TenantPlan` | Sim | `'free'` quando ausente em `fetchTenantsByIds` | 🟢 CONFIRMADO |
| `app_slug` | `string` / `AppSlug` | Sim | Default `'barber'` (`DEFAULT_APP_SLUG`) | 🟢 CONFIRMADO |
| `first_appointment_at` | `string \| null` | Condicional | Presente em `Tenant`; marca conclusão do onboarding | 🟢 CONFIRMADO |
| `created_at` | `string \| null` | Sim / Opcional em `TenantRecord` | Timestamp UTC | 🟢 CONFIRMADO |
| `updated_at` | `string` | Em `Tenant`: Sim | Timestamp UTC | 🟢 CONFIRMADO |

#### `UserTenantMembership` (`src/lib/supabase/tenant.ts:39`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `tenantId` | `string` (UUID) | Sim | Referência a `tenants.id` | 🟢 CONFIRMADO |
| `role` | `TenantRole` | Sim | Normalizado via `normalizeRole()` | 🟢 CONFIRMADO |
| `isPrimary` | `boolean` | Sim | `Boolean(row.is_primary)` | 🟢 CONFIRMADO |
| `tenant` | `TenantRecord \| null` | Sim | Hidratado via `fetchTenantsByIds` | 🟢 CONFIRMADO |

#### `AuthContextType` (`context/AuthContext.tsx:37`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `session` | `Session \| null` | Sim | Sessão ativa do Supabase Auth ou Demo Mode | 🟢 CONFIRMADO |
| `user` | `User \| null` | Sim | Usuário autenticado | 🟢 CONFIRMADO |
| `tenantId` | `string \| null` | Sim | `tenantContext.tenantId ?? resolvedTenantId ?? null` | 🟢 CONFIRMADO |
| `tenantSlug` | `string \| null` | Sim | Slug do tenant ativo | 🟢 CONFIRMADO |
| `tenant` | `TenantRecord \| null` | Sim | Registro completo do tenant | 🟢 CONFIRMADO |
| `tenantRole` | `TenantRole` | Sim | Papel vindo do `TenantContext` | 🟢 CONFIRMADO |
| `memberships` | `UserTenantMembership[]` | Sim | Lista de vínculos do usuário | 🟢 CONFIRMADO |
| `accessRole` | `AccessRole` | Sim | Papel efetivo consolidado (`AuthSessionContext` > `TenantRole`) | 🟢 CONFIRMADO |
| `canAccessSuperAdmin` / `isSuperAdmin` | `boolean` | Sim | Apenas quando RPC valida superadmin ativo no banco | 🟢 CONFIRMADO |
| `profileStatus` | `ProfileStatus \| null` | Sim | Status do perfil (`pending` / `active` / `suspended`) | 🟢 CONFIRMADO |
| `authError` / `tenantError` | `string \| null` | Sim | Erros de contexto (suprime erro de tenant ausente quando `pendingRegistration === true`) | 🟢 CONFIRMADO |
| `loading` / `tenantLoading` | `boolean` | Sim | Estados de carregamento bloqueante | 🟢 CONFIRMADO |
| `appSlug` / `schema` | `AppSlug` / `SupabaseSchemaName` | Sim | Contexto de aplicação e schema ativo | 🟢 CONFIRMADO |

#### `EffectiveState` (`domain/authorization/effectiveState.ts:28`) e `NavigationState` (`application/authorization/AuthorizationService.ts:66`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenantStatus` | `TenantStatus \| null` | Sim | Estado do tenant; `null` = pré-tenant (`'onboarding'`) | 🟢 CONFIRMADO |
| `subscriptionStatus` | `SubscriptionStatus \| null` | Sim | Contexto informativo de assinatura | 🟢 CONFIRMADO |
| `plan` | `TenantPlan \| null` | Sim | Plano comercial (`free` fallback na resolução de features) | 🟢 CONFIRMADO |
| `accessLevel` | `AccessLevel` | Sim | Nível derivado pela `accessPolicy` | 🟢 CONFIRMADO |
| `warnings` | `AccessWarning[]` | Sim | Avisos derivados para UI (`past_due`, `cancelled`, `readonly`) | 🟢 CONFIRMADO |
| `enabledFeatures` | `FeatureSet` | Sim | Conjunto de features habilitadas pelo `FeatureAvailabilityResolver` | 🟢 CONFIRMADO |
| `allowed` | `boolean` | Em `NavigationState` | `false` apenas quando `accessLevel === 'none'` | 🟢 CONFIRMADO |
| `redirectTo` | `string \| null` | Em `NavigationState` | Destino obrigatório ou `null` quando liberado | 🟢 CONFIRMADO |

#### `ProvisionTenantRequest` / `ProvisionTenantResult` (`application/tenantProvisioning.ts:45-57`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Origem | Confiança |
|---|---|---|---|---|
| `userId` | `string` (UUID) | Sim | Request | 🟢 CONFIRMADO |
| `tenantName` | `string` | Sim | Request (não vazio) | 🟢 CONFIRMADO |
| `firstName` | `string` | Sim | Request (não vazio) | 🟢 CONFIRMADO |
| `lastName` | `string` | Sim | Request | 🟢 CONFIRMADO |
| `appSlug` | `string` | Não (`'barber'`) | Request | 🟢 CONFIRMADO |
| `tenantId` / `slug` / `alreadyExists` | `string` / `string` / `boolean` | Sim | Result da RPC `provision_new_tenant` | 🟢 CONFIRMADO |

---

## Módulo 2 — `schedule-public-booking`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `ComandaSyncStatus` | `'synced' \| 'no_comanda' \| 'blocked_closed' \| 'blocked_payment'` | `application/appointment/types.ts:58` | 🟢 CONFIRMADO |
| `CancellationType` | `'client_request' \| 'no_show' \| 'registration_error' \| 'test' \| 'other'` | `application/appointment/types.ts:86` | 🟢 CONFIRMADO |
| `PaymentDecision` | `'remarcar' \| 'estornar'` | `application/appointment/types.ts:93` | 🟢 CONFIRMADO |
| `ScheduleBlockType` | `'full_day' \| 'time_range'` | `application/scheduleBlock.ts:35` | 🟢 CONFIRMADO |
| `ScheduleRecurrenceType` | `'none' \| 'weekly'` | `application/scheduleBlock.ts:36` | 🟢 CONFIRMADO |
| `ExistingAppointmentsAction` | `'keep' \| 'review' \| 'cancel'` | `application/scheduleBlock.ts:46` | 🟢 CONFIRMADO |
| `PublicBookingErrorCode` | `'slot_occupied' \| 'booking_too_soon' \| 'booking_too_far' \| 'invalid_token' \| 'token_expired' \| 'token_revoked' \| 'cancellation_window_closed' \| 'same_day_booking_limit' \| 'same_day_beneficiary_required' \| 'ERR_SLOT_UNAVAILABLE'` | `src/pages/public/booking/hooks/bookingService.ts:322-355` | 🟢 CONFIRMADO |
| `RecommendedActionKey` | `'start' \| 'finish' \| 'view_comanda' \| 'none'` | `src/utils/barberQueue.ts:51` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `Appointment` (`domain/appointment/types.ts:8`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` | `string` (UUID) | Sim | Chave primária | 🟢 CONFIRMADO |
| `tenant_id` | `string` (UUID) | Sim | Chave de isolamento multi-tenant | 🟢 CONFIRMADO |
| `client_id` / `client_name` / `client_phone` | `string \| null` / `string` / `string` | `client_name` e `client_phone` obrigatórios no modelo | Vínculo opcional em `clients` para walk-ins rápidos | 🟢 CONFIRMADO |
| `staff_id` / `staff_name` | `string \| null` / `string` | `staff_name` Sim | Profissional responsável | 🟢 CONFIRMADO |
| `service_id` / `service_name` | `string \| null` / `string` | `service_name` Sim | Serviço principal (multi-serviço via `create_appointment_with_services`) | 🟢 CONFIRMADO |
| `start_time` / `end_time` | `string` (ISO 8601) | Sim | Janela temporal do atendimento | 🟢 CONFIRMADO |
| `duration` / `duration_minutes` | `number` / `number \| null` | `duration` Sim | Duração (horas decimais/minutos conforme camada) | 🟢 CONFIRMADO |
| `price` | `number` | Sim | Valor do atendimento | 🟢 CONFIRMADO |
| `status` | `string` | Sim | Ex.: `pending`, `confirmed`, `scheduled`, `in_progress`, `completed`, `cancelled`, `no_show` | 🟢 CONFIRMADO |
| `source` / `channel` | `string` / `string \| null` | `source` Sim | Origem do agendamento (interna, booking público, etc.) | 🟢 CONFIRMADO |
| `is_overbooked` / `is_walk_in` / `is_recurring` | `boolean` | Opcional | Marcadores operacionais de encaixe/recorrência | 🟢 CONFIRMADO |
| `attended_at` / `attended_at_source` | `string \| null` | Opcional | Registro real de início/atendimento | 🟢 CONFIRMADO |
| `hidden_from_schedule` | `boolean` | Sim | `true` em cancelamentos `'registration_error'` ou `'test'` | 🟢 CONFIRMADO |
| `cancellation_reason` / `cancellation_type` / `cancelled_at` / `cancelled_by_user_id` | `string \| null` | Nullable | Metadados de auditoria de cancelamento | 🟢 CONFIRMADO |
| `created_at` / `updated_at` / `created_by` / `updated_by` | `string` / opcionais | `created_at` Sim | Trilha de auditoria (`handle_appointments_audit_fields`) | 🟢 CONFIRMADO |

#### `PublicTenantProfile` & `PublicBookingRules` (`src/pages/public/booking/hooks/types.ts:19-64`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenant_id` / `name` / `slug` | `string` | Sim | Identidade pública da barbearia | 🟢 CONFIRMADO |
| `booking_enabled` | `boolean` | Sim | Habilita/desabilita agenda pública | 🟢 CONFIRMADO |
| `booking_rules.horizon_days` | `number` | Sim | Horizonte futuro permitido (padrão SQL `30`) | 🟢 CONFIRMADO |
| `booking_rules.min_booking_notice_minutes` | `number` | Sim | Antecedência mínima (padrão SQL `30`) | 🟢 CONFIRMADO |
| `booking_rules.auto_confirm_online_bookings` | `boolean` | Sim | Define status inicial `confirmed` vs `pending` | 🟢 CONFIRMADO |
| `booking_rules.public_cancel_window_minutes` | `number` | Sim | Janela mínima antes do horário para cancelamento via token público | 🟢 CONFIRMADO |
| `booking_rules.appointment_interval_minutes` | `number` | Sim | Passo da grade âncora (padrão SQL `30`) | 🟢 CONFIRMADO |
| `booking_rules.default_appointment_duration_minutes` | `number` | Sim | Duração padrão do atendimento | 🟢 CONFIRMADO |
| `booking_rules.timezone` | `string` | Sim | Fuso IANA (padrão `'America/Sao_Paulo'`) | 🟢 CONFIRMADO |
| `services` / `staff` / `showcase_products` | `PublicService[]` / `PublicStaff[]` / `PublicShowcaseProduct[]` | `services` e `staff` Sim | Catálogo público filtrado | 🟢 CONFIRMADO |

#### `CreatePublicBookingRequest` / `CreatePublicBookingResult` (`src/pages/public/booking/hooks/types.ts:115-142`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenant_identifier` / `staff_id` / `service_ids` / `start_time` | `string` / `string` / `string[]` / `string` | Sim | Chave do tenant, barbeiro, serviços e início ISO | 🟢 CONFIRMADO |
| `client_name` / `client_phone` / `client_notes` | `string` / `string` / `string \| null` | Nome e fone Sim | Dados do cliente | 🟢 CONFIRMADO |
| `idempotency_key` | `string \| null` | Não | Garante resposta idempotente sem duplicar reserva | 🟢 CONFIRMADO |
| `is_for_other` / `beneficiary_name` / `dependent_client_id` / `link_as_dependent` | `boolean` / `string \| null` | Não | Suporte a agendamento para terceiro/dependente no mesmo dia | 🟢 CONFIRMADO |
| `public_token` / `public_token_id` / `expires_at` / `idempotent` | `string \| null` / `string` / `string` / `boolean` | Result | `public_token` retornado em texto puro apenas 1x (`null` em retry idempotente) | 🟢 CONFIRMADO |

#### `ChairQueueClassification` (`src/utils/barberQueue.ts:35-48`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Descrição | Confiança |
|---|---|---|---|
| `inProgress` | `QueueAppointment \| null` | Primeiro agendamento em `in_progress` | 🟢 CONFIRMADO |
| `next` | `QueueAppointment \| null` | Próximo da fila (inclui eventual excesso `in_progress`) | 🟢 CONFIRMADO |
| `upcoming` / `completed` / `cancelled` | `QueueAppointment[]` | Filas classificadas e ordenadas por horário | 🟢 CONFIRMADO |
| `metrics` | `{ total, completedCount, inProgressCount, waitingCount, cancelledCount }` | Contadores agregados da cadeira | 🟢 CONFIRMADO |

---

## Módulo 3 — `comandas-checkout-pdv`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `CheckoutMode` | `'pdv' \| 'open_comanda' \| 'edit_comanda'` | `application/checkout.ts:47` | 🟢 CONFIRMADO |
| `PaymentStatus` | `'paid' \| 'pending'` | `application/checkout.ts:48` | 🟢 CONFIRMADO |
| `ClosureMode` | `'standard' \| 'legacy_membership'` | `application/checkout.ts:49` | 🟢 CONFIRMADO |
| `QuickPayMethod` | `'pix' \| 'debit' \| 'credit' \| 'cash' \| 'club_credit' \| 'fiado'` | `application/checkout/quickPdv.ts:59` | 🟢 CONFIRMADO |
| `ComandaPaymentType` | `'anticipado' \| 'no_atendimento' \| 'posterior' \| 'parcial' \| 'final'` | `src/lib/finance/payment.ts:24` | 🟢 CONFIRMADO |
| `CardFeePolicy` | `'gross' \| 'split' \| 'deducted'` | `domain/paymentTerminal/cardFeeSplitEngine.ts:19` | 🟢 CONFIRMADO |
| `ChangeCalculationStatus` | `'exact' \| 'over' \| 'under'` | `src/utils/checkoutQuickPay.ts:14` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `Comanda` & `ComandaItem` (`domain/comanda/types.ts:7-40`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `tenant_id` | `string` (UUID) | Sim | Identificação e isolamento | 🟢 CONFIRMADO |
| `client_id` / `appointment_id` / `staff_id` | `string \| null` | Nullable | Vínculos opcionais (ex.: PDV avulso sem agendamento) | 🟢 CONFIRMADO |
| `status` | `string` | Sim | `open`, `blocked`, `paid`, `closed`, `billed`, `cancelled` | 🟢 CONFIRMADO |
| `total` | `number` | Sim | Valor líquido final da comanda | 🟢 CONFIRMADO |
| `payment_method` | `string \| null` | Nullable | Forma de pagamento registrada na liquidação | 🟢 CONFIRMADO |
| `is_fiado` / `fiado_marked_at` / `fiado_due_date` / `fiado_note` | `boolean` / `string \| null` | Opcional | Marcadores de conta a receber (`ADR-045`) | 🟢 CONFIRMADO |
| `created_at` / `closed_at` | `string` / `string \| null` | `created_at` Sim | Datas de abertura e fechamento | 🟢 CONFIRMADO |
| `ComandaItem.quantity` / `unit_price` / `total_price` | `number` | Sim | Quantidade, unitário e subtotal por item | 🟢 CONFIRMADO |

#### `FinishRequest` (`application/checkout.ts:92-166`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenantId` / `appSlug` / `schema` / `userId` | `string` / `string \| null` | `tenantId`, `appSlug`, `schema` Sim | Contexto de execução | 🟢 CONFIRMADO |
| `comandaId` / `relatedAppointmentId` | `string` | Não | IDs para atualização ou vinculação | 🟢 CONFIRMADO |
| `cart` / `client` / `total` / `discountValue` | `CheckoutCartItem[]` / `CheckoutClient` / `number` | Sim | Itens, cliente e total validado (`±0.05`) | 🟢 CONFIRMADO |
| `paymentStatus` / `paymentMethod` / `closureMode` | `PaymentStatus` / `string` / `ClosureMode` | Sim | Estado e forma de liquidação | 🟢 CONFIRMADO |
| `shouldApplyFinancialEffects` / `shouldDeductMembershipCredits` | `boolean` | Sim | Flags derivadas por `computeCheckoutFlags()` | 🟢 CONFIRMADO |
| `zeroCloseOrigin` / `zeroCloseReason` / `zeroClosePin` | `ZeroCloseOrigin` / `string` / `string \| null` | Condicional | Exigidos quando `total <= 0` e `paymentStatus === 'paid'` | 🟢 CONFIRMADO |
| `voucherId` / `voucherCode` / `voucherDiscount` / `discountBearer` | `string \| null` / `number` / `'split' \| 'house' \| 'barber' \| null` | Opcional | Desconto por voucher e portador contábil | 🟢 CONFIRMADO |
| `terminalSnapshot` | `{ terminalId, feePercentage, feeAmount, netAmount, estimatedSettlementDate } \| null` | Opcional | Snapshot imutável da maquininha (`ADR-036`) | 🟢 CONFIRMADO |
| `cashAudit` | `{ amountTendered, changeReturned } \| null` | Opcional | Auditoria de dinheiro entregue e troco | 🟢 CONFIRMADO |
| `paymentDateReal` / `auditPin` / `settlementSource` | `string` / `string \| null` | Opcional | Competência explícita e PIN gerencial para caixa já fechado (`ADR-059`) | 🟢 CONFIRMADO |

#### `CardFeeSplitResult` (`domain/paymentTerminal/cardFeeSplitEngine.ts:29-41`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Descrição | Confiança |
|---|---|---|---|
| `grossAmount` / `baseCommission` | `number` | Valor bruto e comissão teórica antes da taxa | 🟢 CONFIRMADO |
| `feeAmount` / `feePercentage` / `policy` | `number` / `number` / `CardFeePolicy` | Taxa total da maquininha e política aplicada | 🟢 CONFIRMADO |
| `barberFeeDeduction` / `shopFeeAbsorption` / `netCommission` | `number` | Parcela descontada do barbeiro, absorvida pela casa e comissão líquida | 🟢 CONFIRMADO |
| `isFeeExempt` / `exemptValue` / `exemptionBadgeText` | `boolean` / `number` / `string \| null` | Metadados de transparência para isenção (`'gross'` ou taxa `0%`) | 🟢 CONFIRMADO |

---

## Módulo 4 — `finance-cash-closing`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `CashClosingStatus` | `'draft' \| 'confirmed' \| 'adjusted'` | `domain/cashClosing/types.ts:11` | 🟢 CONFIRMADO |
| `BarberClosingStatus` | `'open' \| 'closed' \| 'discrepancy'` | `domain/cashClosing/types.ts:12` | 🟢 CONFIRMADO |
| `CashClosingEventType` | `'opening' \| 'service' \| 'sangria' \| 'suprimento' \| 'reversal' \| 'closing' \| 'barber_closing' \| 'audit' \| 'adjustment'` | `domain/cashClosing/types.ts:13-22` | 🟢 CONFIRMADO |
| `FinancialReversalType` | `'wrong_settlement' \| 'full_refund' \| 'partial_refund' \| 'duplicate_charge' \| 'administrative_cancellation' \| 'financial_review'` | `src/lib/finance/reversal.ts:10-16` | 🟢 CONFIRMADO |
| `PartialPaymentCommissionPolicy` | `'proportional_cash' \| 'only_on_full_settlement'` | `src/lib/finance/businessRules.ts:6` | 🟢 CONFIRMADO |
| `DiscountCommissionBase` | `'net_after_discount' \| 'respect_discount_bearer'` | `src/lib/finance/businessRules.ts:7` | 🟢 CONFIRMADO |
| `ReconciliationMatchStatus` | `'already_reconciled' \| 'suggested' \| 'unmatched'` | `domain/expenses/bankReconciliation.ts:20` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `CashClosingRecord` & `BarberClosingRecord` (`domain/cashClosing/types.ts:24-86`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `tenant_id` / `business_date` | `string` | Sim | Chave única lógica por tenant e data comercial | 🟢 CONFIRMADO |
| `status` | `CashClosingStatus` / `BarberClosingStatus` | Sim | Inicia como `'draft'` (caixa) ou `'open'` (barbeiro) | 🟢 CONFIRMADO |
| `expected_income` / `expected_expense` / `expected_balance` | `number` | Sim | Consolidado via `calculateTotals()` | 🟢 CONFIRMADO |
| `total_counted` / `total_difference` | `number` | Sim | Contagem física informada e diferença apurada | 🟢 CONFIRMADO |
| `total_sangrias` / `total_suprimentos` | `number` | Sim | Lançados como `transactions` (`source_type = 'cash_closing'`) no fechamento | 🟢 CONFIRMADO |
| `barber_closings_count` / `barber_closings_complete` | `number` / `boolean` | Sim | Progresso de conferência individual dos profissionais | 🟢 CONFIRMADO |
| `BarberClosingRecord.repasse_total` / `advances_total` / `balance` | `number` | Sim | Apuração efetiva (`ADR-001`: distinto de comissão teórica) | 🟢 CONFIRMADO |

#### `Transaction` (`domain/transaction/types.ts:7-20`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `id` / `tenant_id` | `string` (UUID) | Sim | Identificação e isolamento | 🟢 CONFIRMADO |
| `type` / `category` / `status` | `string` | Sim | Ex.: `income` \| `expense`, categoria contábil e status (`completed`, `pending`, etc.) | 🟢 CONFIRMADO |
| `amount` / `description` / `payment_method` | `number` / `string` / `string \| null` | `amount` e `description` Sim | Valor lançado, descrição e meio de pagamento | 🟢 CONFIRMADO |
| `date` / `created_at` | `string` | Sim | Data efetiva/competência e timestamp de criação | 🟢 CONFIRMADO |
| `source_type` / `source_id` | `string \| null` | Nullable | Origem rastreável (`comanda`, `cash_closing`, `manual`, `reversal`, etc.) | 🟢 CONFIRMADO |

#### `TenantBusinessRules` (`src/lib/finance/businessRules.ts:18-52`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Padrão | Descrição | Confiança |
|---|---|---|---|---|
| `partial_payment_commission_policy` | `PartialPaymentCommissionPolicy` | `'proportional_cash'` | Regra de comissão em pagamentos parciais | 🟢 CONFIRMADO |
| `discount_commission_base` | `DiscountCommissionBase` | `'net_after_discount'` | Base de cálculo após desconto | 🟢 CONFIRMADO |
| `default_product_commission_rate` | `number` | `0` | Percentual padrão `0..100` para produtos | 🟢 CONFIRMADO |
| `allow_split_payment` / `partial_payment_role_gate` | `boolean` / `PartialPaymentRoleGate` | `true` / `'reception_and_management'` | Habilita pagamento múltiplo e perfis permitidos | 🟢 CONFIRMADO |
| `overdue_open_comanda_policy` / `default_fiado_due_days` | `OverdueOpenComandaPolicy` / `number` | `'auto_pending_payment'` / `15` | Política de virada de dia e prazo padrão fiado (`1..365`) | 🟢 CONFIRMADO |
| `refund_method` / `require_manager_pin_rules` | `RefundMethod` / `ManagerPinRules` | `'internal_credit'` / `{ refund: true, zero_close: true, discount_above_pct: 20 }` | Método de estorno e limiares de PIN gerencial | 🟢 CONFIRMADO |

---

## Módulo 5 — `commissions-payroll-goals`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `ZeroCommissionReason` | `'clube_do_chefe' \| 'cortesia' \| 'desconto_integral' \| 'comanda_nao_paga' \| 'estorno_integral' \| 'estorno_parcial' \| 'outro'` | `domain/commission/types.ts:15-22` | 🟢 CONFIRMADO |
| `ProductionDateSource` | `'appointment_start' \| 'comanda_closed_at' \| 'comanda_created_at'` | `domain/commission/types.ts:9` | 🟢 CONFIRMADO |
| `PayoutFrequency` | `'daily' \| 'weekly' \| 'biweekly' \| 'monthly'` | `domain/payout/types.ts:12` | 🟢 CONFIRMADO |
| `SettlementStatus` | `'draft' \| 'approved' \| 'paid' \| 'cancelled'` | `domain/payout/types.ts:14` | 🟢 CONFIRMADO |
| `SettlementTransition` | `'approve' \| 'markAsPaid' \| 'cancel'` | `domain/payout/settlementStateMachine.ts:23` | 🟢 CONFIRMADO |
| `AdvanceState` | `'pending' \| 'settled' \| 'reversed'` (derivado append-only) | `domain/payout/types.ts:51-57` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `FinancialBaseResult` & `ParticipantRow` (`domain/commission/types.ts:41-58, 130-139`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `grossValue` / `discount` / `netValue` / `receivedValue` | `number` | Sim | `receivedValue = min(max(0, grossValue - discount), paidAmount)` | 🟢 CONFIRMADO |
| `zeroReason` | `ZeroCommissionReason \| null` | Sim | Preenchido deterministicamente quando `receivedValue <= 0 && grossValue > 0` | 🟢 CONFIRMADO |
| `ParticipantRow.staff_id` / `role` / `payout_type` / `payout_value` / `affects_commission` | `string \| null` / `string` / `number` / `boolean` | Sim | Define divisão solo ou compartilhada (`percentage` ou `fixed`) | 🟢 CONFIRMADO |

#### `BarberPayoutConfig` (`domain/payout/types.ts:16-28`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `tenantId` / `staffId` | `string` (UUID) | Sim | Referencia `public.staff` (`staffId`), nunca `profiles.id` | 🟢 CONFIRMADO |
| `frequency` | `PayoutFrequency` | Sim | Periodicidade do ciclo de acerto | 🟢 CONFIRMADO |
| `payoutWeekday` / `payoutMonthDay` | `number \| null` | Condicional | Dia ISO `1..7` (`weekly`/`biweekly`) ou dia do mês com clamp (`monthly`) | 🟢 CONFIRMADO |
| `allowAdvances` | `boolean` | Sim | Autoriza emissão de vales para o profissional | 🟢 CONFIRMADO |

#### `BarberAdvance` & `BarberPayoutSettlement` (`domain/payout/types.ts:30-75`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição / Invariante | Confiança |
|---|---|---|---|---|
| `BarberAdvance.id` / `staffId` / `amount` / `issuedAt` | `string` / `number` | Sim | Emissão de vale ordenada por `issuedAt` no algoritmo FIFO | 🟢 CONFIRMADO |
| `BarberAdvance.settlementId` / `reversedAt` / `transactionId` | `string \| null` | Nullable | Derivam `AdvanceState`: pendente quando ambos nulos | 🟢 CONFIRMADO |
| `BarberPayoutSettlement.grossCommission` / `advancesDeducted` / `bonusesAdded` / `netPayout` | `number` | Sim | CHECK SQL: `net_payout = gross_commission - advances_deducted + bonuses_added` | 🟢 CONFIRMADO |
| `BarberPayoutSettlement.status` / `paidAt` / `cancelReason` | `SettlementStatus` / `string \| null` | `status` Sim | `paid` exige `paid_at` (`chk_paid_has_timestamp`) e é estado terminal imutável | 🟢 CONFIRMADO |

#### `ProductGoalEvaluationResult` (`domain/productGoals/types.ts` / `evaluateProductGoalTiers.ts:102-112`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Descrição | Confiança |
|---|---|---|---|
| `hasGoal` / `soldAmount` / `baseGoalAmount` | `boolean` / `number` | Meta configurada e volume vendido arredondados | 🟢 CONFIRMADO |
| `achievedTier` / `nextTier` / `missingToNextTier` | `EvaluatedTier \| null` / `number` | Maior faixa alcançada (não-cumulativa) e saldo faltante para próxima | 🟢 CONFIRMADO |
| `progressPct` / `bonusAmount` | `number` | Progresso percentual (1 casa decimal) e bônus calculado (`fixed_brl` ou %) | 🟢 CONFIRMADO |

---

## Módulo 6 — `clients-crm-club-loyalty`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `PreferredFrequency` | `'weekly' \| 'biweekly' \| 'monthly'` | `domain/client/types.ts:8` | 🟢 CONFIRMADO |
| `SubscriptionStatus` | `'active' \| 'past_due' \| 'canceled' \| 'paused'` | `domain/chefClub/types.ts:11` | 🟢 CONFIRMADO |
| `ReceivableStatus` | `'pending' \| 'paid' \| 'overdue' \| 'cancelled' \| 'refunded'` | `domain/chefClub/types.ts:67` | 🟢 CONFIRMADO |
| `CancelReason` | `'client_request' \| 'financial_problem' \| 'plan_change' \| 'service_dissatisfaction' \| 'no_longer_needed' \| 'other'` | `domain/chefClub/types.ts:123-129` | 🟢 CONFIRMADO |
| `WalletTransactionType` | `'debit_comanda' \| 'credit_deposit' \| 'payment_settlement' \| 'adjustment'` | `domain/clientWallet/types.ts:7-11` | 🟢 CONFIRMADO |
| `SmartReturnInactivityStatus` | `'up_to_date' \| 'attention' \| 'risk' \| 'inactive'` | `src/modules/smartReturn/types.ts:6-10` | 🟢 CONFIRMADO |
| `RfmSegment` | `'champion' \| 'loyal' \| 'promising' \| 'at_risk' \| 'hibernating'` | `src/modules/smartReturn/types.ts:12-17` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `Client` (`domain/client/types.ts:10-28`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `name` / `phone` / `email` / `status` | `string` | Sim | Cadastro único (deduplicação por telefone normalizado, exceto quando `is_shared_phone = true`) | 🟢 CONFIRMADO |
| `last_visit` / `last_service` / `total_spent` / `birthday` | `string` / `number` | Sim | `total_spent` sincronizado por trigger `fn_sync_client_ltv` | 🟢 CONFIRMADO |
| `preferred_frequency` / `preferred_weekday` / `preferred_time` / `preferred_staff_id` | `PreferredFrequency \| number \| string \| null` | Não | Preferências para recorrência e CRM | 🟢 CONFIRMADO |
| `parent_client_id` / `is_shared_phone` | `string \| null` / `boolean` | Não | Vínculo familiar de até 1 nível; `is_shared_phone` forçado em dependentes sem telefone próprio | 🟢 CONFIRMADO |

#### `ClientWallet` & `ClientWalletTransaction` (`domain/clientWallet/types.ts:13-37`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Regra | Confiança |
|---|---|---|---|---|
| `client_id` / `tenant_id` | `string` (UUID) | Sim | Chave por cliente e tenant | 🟢 CONFIRMADO |
| `balance` | `number` | Sim | Negativo = dívida (fiado); Positivo = crédito pré-pago disponível | 🟢 CONFIRMADO |
| `credit_limit` | `number` | Sim | Limite máximo autorizado manualmente pelo gestor (`0.00` padrão) | 🟢 CONFIRMADO |
| `type` / `amount` / `balance_before` / `balance_after` | `WalletTransactionType` / `number` | Sim | Razão imutável de movimentações da conta do cliente | 🟢 CONFIRMADO |

#### `ClientCreditEligibility` & `ServiceBalanceEntry` (`domain/chefClub/clientCreditCheck.ts:21-33`, `credits.ts:16-21`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `isClubMember` / `subscriptionId` / `planName` | `boolean` / `string \| null` | Sim | Status ativo de assinatura no Clube (própria ou herdada de `parent_client_id`) | 🟢 CONFIRMADO |
| `totalAvailableCredits` / `totalUsedCredits` | `number` | Sim | Totais consolidados em `customer_credits` | 🟢 CONFIRMADO |
| `isFullyCoveredByCredits` / `hasServicesToCover` | `boolean` | Sim | Verdadeiro apenas sem produtos físicos e com saldo suficiente para os serviços | 🟢 CONFIRMADO |
| `isInheritedFromParent` / `holderClientId` | `boolean` / `string \| null` | Opcional | Indica uso de assinatura do titular familiar | 🟢 CONFIRMADO |
| `serviceBalances` | `ServiceBalanceEntry[]` | Sim | Lista `{ service_id, service_name, available, used }` | 🟢 CONFIRMADO |

#### `SmartReturnRecord` (`src/modules/smartReturn/types.ts:21-47`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Descrição | Confiança |
|---|---|---|---|
| `id` / `name` / `phone` / `isPhoneValid` | `string` / `boolean` | Dados do cliente e validade de contato WhatsApp | 🟢 CONFIRMADO |
| `daysSinceLastVisit` / `status` / `rfmSegment` | `number` / `SmartReturnInactivityStatus` / `RfmSegment` | Métricas de recência e segmentação RFM | 🟢 CONFIRMADO |
| `totalVisits` / `totalSpent` / `avgTicket` | `number` | Histórico consolidado de visitas e LTV | 🟢 CONFIRMADO |
| `isClubMember` / `hasUpcomingAppointment` | `boolean` | Filtros operacionais para evitar abordagem de quem já tem retorno marcado | 🟢 CONFIRMADO |

---

## Módulo 7 — `catalog-stock-kiosk`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `ProductPurpose` | `'sale' \| 'internal_use' \| 'both'` | `domain/stock/types.ts:8` | 🟢 CONFIRMADO |
| `StockMovementType` | `'purchase' \| 'internal_consumption' \| 'inventory_adjustment' \| 'sale' \| 'loss'` | `domain/stock/types.ts:10-15` | 🟢 CONFIRMADO |
| `KioskChannel` | `'totem' \| 'qr'` | `domain/kiosk/repository.ts:56` | 🟢 CONFIRMADO |
| `KioskView` | `'home' \| 'identify' \| 'schedule' \| 'barber_feedback' \| 'shop_feedback'` | `pages/kiosk/KioskPage.tsx:12` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `ProductStockItem` & `StockMovement` (`domain/stock/types.ts:23-63`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `tenant_id` / `name` / `category` / `brand` | `string` | Sim | Cadastro de produto por tenant | 🟢 CONFIRMADO |
| `cost_price` / `sale_price` / `commission_rate` | `number` | Sim | Custo médio ponderado, preço de venda e comissão `%` | 🟢 CONFIRMADO |
| `stock_quantity` / `minimum_stock` / `purpose` | `number` / `ProductPurpose` | Sim | Saldo atual, gatilho de alerta (`<= minimum_stock`) e finalidade | 🟢 CONFIRMADO |
| `is_combo` / `combo_items` | `boolean` / `ComboComponent[]` | Opcional | Combos agregados sem contagem unitária direta nas abas físicas | 🟢 CONFIRMADO |
| `StockMovement.type` / `quantity` / `balance_before` / `balance_after` | `StockMovementType` / `number` | Sim | Positivo para entrada, negativo para saída; trilha com `authorized_by_pin` | 🟢 CONFIRMADO |

#### `CategoryRecord` & `ServiceRecord` (`domain/categories/repository.ts:16`, `domain/service/repository.ts:13`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `CategoryRecord.id` / `tenant_id` / `name` / `description` / `active` | `string` / `boolean` | Sim | Categorias persistidas em `public.categories` | 🟢 CONFIRMADO |
| `ServiceRecord.id` / `name` (+ campos catálogo `price`, `duration`, `buffer`, `active`) | `string` / `number` / `boolean` | `id` e `name` Sim | Serviços usados no PDV, agenda e portal público | 🟢 CONFIRMADO |

#### `KioskAddonRecord`, `KioskDeviceRecord` & `CreateKioskSessionInput` (`domain/kiosk/repository.ts:19-60`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `KioskAddonRecord.status` / `limits` | `'enabled' \| 'disabled'` / `{ theme, max_devices, logo_url?, ambient_images?, timeout_seconds? }` | `status` Sim | Configuração JSON do add-on `TOTEM_QR` | 🟢 CONFIRMADO |
| `KioskDeviceRecord.id` / `name` / `theme` / `timeout_seconds` / `is_active` / `last_seen_at` | `string` / `number` / `boolean` | Sim (exceto `last_seen_at` nullable) | Totens registrados e telemetria de atividade | 🟢 CONFIRMADO |
| `CreateKioskSessionInput.tenant_id` / `channel` / `status` / `user_agent` | `string` / `'totem' \| 'qr'` | Sim | Sessão efêmera do cliente no totem ou QR code | 🟢 CONFIRMADO |

---

## Módulo 8 — `bi-performance-ai-intelligence`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `BiPeriod` | `'today' \| '7d' \| '30d' \| '90d'` | `src/modules/bi/biCockpitService.ts:75` | 🟢 CONFIRMADO |
| `BiGoalStatus` | `'on_track' \| 'at_risk' \| 'behind'` | `src/modules/bi/biCockpitService.ts:47` | 🟢 CONFIRMADO |
| `AiAlertLevel` | `'info' \| 'warning' \| 'critical' \| 'positive'` | `src/modules/intelligence/aiAnalystService.ts:3` | 🟢 CONFIRMADO |
| `StrategyCopilotAction` | `'campaign' \| 'paid_traffic' \| 'goals' \| 'free_chat'` | `src/modules/intelligence/aiAnalystService.ts:19` | 🟢 CONFIRMADO |
| `ComparisonStatus` | `'matched' \| 'value_divergence' \| 'only_in_smg' \| 'only_in_external'` | `domain/reports/externalComparison.ts:57-61` | 🟢 CONFIRMADO |
| `ExcelReportType` | `'sales' \| 'clients' \| 'cashflow' \| 'commissions' \| 'schedule' \| 'custom'` | `supabase/functions/import-export/index.ts:19` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `BiCockpitData` & `BiCockpitMetrics` (`src/modules/bi/biCockpitService.ts:10-73`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `grossRevenue` / `netRevenue` / `totalExpenses` / `personalExpenses` | `number` | Sim | Receita bruta/líquida e despesas segregando categoria `'pessoal'` | 🟢 CONFIRMADO |
| `pendingIncome` / `pendingExpenses` / `netProfitMargin` | `number` | Sim | Previstos e margem percentual líquida | 🟢 CONFIRMADO |
| `averageTicket` / `totalAppointments` / `occupancyRate` / `growthVsPrev` | `number` | Sim | Ticket médio, agendamentos válidos, ocupação `%` e variação vs. janela anterior | 🟢 CONFIRMADO |
| `timeline` / `composition` / `goals` / `radar` | `BiTimelinePoint[]` / `BiRevenueCompositionSlice[]` / `BiGoalProgress[]` / `{ points, staffProfiles }` | Sim | Séries temporais, pizza, metas run-rate e radar `0..100` (até 4 barbeiros) | 🟢 CONFIRMADO |

#### `AiAnalystResponse` & `StrategyCopilotResponse` (`src/modules/intelligence/aiAnalystService.ts:5-39`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `AiAnalystResponse.generatedAt` / `cached` / `coldStart` | `string` / `boolean` | `generatedAt` e `cached` Sim | Metadados de geração/cache diário (`ai_insights`) ou fallback estático | 🟢 CONFIRMADO |
| `AiInsightCard` | `{ title, alertLevel, diagnosis, recommendedAction }` | Sim (até 3 cards) | Diagnóstico executivo semanal estruturado via Gemini | 🟢 CONFIRMADO |
| `StrategyCopilotResponse.actionType` / `remainingToday` / `plan` | `StrategyCopilotAction` / `number` / `StrategyCopilotPlan` | Sim | Plano acionável (`headline`, `summary`, `steps[3..5]`, `readyMessage`, `kpiToTrack`) e saldo diário (`COPILOT_DAILY_LIMIT = 20`) | 🟢 CONFIRMADO |

#### `ExcelExportRequest` (`supabase/functions/import-export/index.ts:17-32`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenantId` / `reportType` | `string` / `ExcelReportType` | Não | `tenantId` só acatado quando caller é `superadmin` | 🟢 CONFIRMADO |
| `columns` / `rows` / `summaryRows` | `ExcelColumnSpec[]` / `Record[]` / `{ label, value, type }[]` | Não | Schema tabular ou fallback para query server-side por `reportType` | 🟢 CONFIRMADO |
| `fileName` / `sheetName` / `filters` | `string` / `{ dateFrom, dateTo, status }` | Não | Sanitizado via `sanitizeFileName()` terminando em `.xlsx` | 🟢 CONFIRMADO |

---

## Módulo 9 — `events-outbox-observability`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `OutboxStatus` | `'pending' \| 'processing' \| 'published' \| 'failed' \| 'dead_letter'` | `domain/events/outbox/types.ts:26` | 🟢 CONFIRMADO |
| `OutboxAuthFailureKind` | `'none' \| 'unauthenticated' \| 'forbidden'` | `domain/events/outbox/supabaseOutbox.ts:116` | 🟢 CONFIRMADO |
| `RedactionMarkers` | `'[REDACTED]' \| '[TRUNCATED]' \| '[UNREDACTABLE]' \| '[Circular]'` | `src/lib/observability/redact.ts:17-20` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `DomainEvent` & `EventMetadata` (`domain/events/types.ts:23-42`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `eventId` / `eventType` / `eventTypeVersion` | `string` / `string` / `number` | Sim | Versão por tipo de evento para upcasting | 🟢 CONFIRMADO |
| `aggregateId` / `aggregateType` | `string` | Sim | Ex.: `comanda`, `appointment`, `cash_closing`, `subscription`, `tenant` | 🟢 CONFIRMADO |
| `payload` | `Record<string, unknown>` | Sim | Discriminado por `eventType` (`CheckoutCompleted`, `CheckoutReverted`, etc.) | 🟢 CONFIRMADO |
| `metadata` | `{ tenantId, userId?, correlationId?, causationId?, source? }` | `tenantId` Sim | Rastreia cadeia causa→efeito e origem cross-cutting | 🟢 CONFIRMADO |
| `occurredAt` | `string` (ISO 8601) | Sim | Timestamp de geração | 🟢 CONFIRMADO |

#### `OutboxItem` & `RetryPolicy` (`domain/events/outbox/supabaseOutbox.ts:34-101`, `domain/events/outbox/types.ts:30-69`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `id` / `eventId` (`event_id`) / `eventType` / `tenantId` | `string` | Sim | `event_id` UNIQUE garante enfileiramento idempotente | 🟢 CONFIRMADO |
| `status` | `OutboxStatus` | Sim | Inicia como `'pending'` | 🟢 CONFIRMADO |
| `targets` | `DispatchTarget[]` (`{ provider, config }`) | Sim | Roteadores alvo (`finance`, `webhook`, etc.) | 🟢 CONFIRMADO |
| `retry.attempts` / `maxAttempts` / `baseDelayMs` / `nextRetryAt` / `lastError` | `number` / `string \| null` | Sim (`nextRetryAt`/`lastError` nullable) | Defaults: `0`, `5` tentativas, `1000ms` base | 🟢 CONFIRMADO |
| `processingStartedAt` / `claimedBy` / `dispatchedAt` / `completedAt` | `string \| null` | Nullable | Lock otimista/pessimista para worker (`> 5min` aciona stale recovery) | 🟢 CONFIRMADO |

#### `CycleReport` (`supabase/functions/worker-dispatcher/index.ts:58-67`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `ok` / `error` | `boolean` / `string?` | `ok` Sim | Resultado agregado do ciclo | 🟢 CONFIRMADO |
| `claimed` / `processed` / `failed` / `dead` / `recovered` / `skipped` | `number` | Sim | Telemetria devolvida pelo worker D8 + registrada via `upsert_worker_heartbeat` | 🟢 CONFIRMADO |

---

## Módulo 10 — `platform-billing-superadmin`

### Enums e Tipos Literais (`🟢 CONFIRMADO`)

| Nome | Valores | Origem | Confiança |
|---|---|---|---|
| `SubscriptionStatus` (SaaS) | `'trialing' \| 'active' \| 'past_due' \| 'suspended' \| 'cancelled'` | `domain/billing/types.ts:23` | 🟢 CONFIRMADO |
| `BillingActionType` | `'none' \| 'activate_free' \| 'start_past_due' \| 'suspend' \| 'renew' \| 'finalize_cancellation'` | `domain/billing/types.ts:64-70` | 🟢 CONFIRMADO |
| `FeatureKey` (`20` keys) | `'appointments' \| 'pos' \| 'clients' \| 'services' \| 'products' \| 'team' \| 'dashboard' \| 'finance' \| 'cash_closing' \| 'commissions' \| 'receivables' \| 'expenses' \| 'chef_club' \| 'vouchers' \| 'promotions' \| 'api' \| 'whatsapp' \| 'marketplace' \| 'multi_unit' \| 'bi'` | `domain/billing/featureKey.ts:18-46` | 🟢 CONFIRMADO |
| `AllowedResourceType` | `'database_size' \| 'requests' \| 'cpu' \| 'bandwidth' \| 'auth_users' \| 'storage'` | `supabase/functions/_shared/usage-monitor-auth.ts:24-31` | 🟢 CONFIRMADO |

### Entidades e DTOs

#### `BillingSubscription` & `PlanDefinition` (`domain/billing/types.ts:35-50`, `planCatalog.ts:27-38`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Valor Padrão / Regra | Confiança |
|---|---|---|---|---|
| `BillingSubscription.id` / `tenantId` / `plan` / `status` | `string` / `TenantPlan` / `SubscriptionStatus` | Sim | Contrato único Stack A (`subscriptions`) | 🟢 CONFIRMADO |
| `trialStartedAt` / `trialEndsAt` / `graceEndsAt` / `cancelAtPeriodEnd` | `string \| null` | Nullable | Controlam expiração de trial, janela de 5 dias de `grace` e cancelamento agendado | 🟢 CONFIRMADO |
| `PlanDefinition.slug` / `name` / `priceCents` / `maxStaff` | `TenantPlan` / `string` / `number` / `number \| null` | Sim | Limites: `free=1`, `pro=5`, `premium=null` (ilimitado) | 🟢 CONFIRMADO |

#### `FeatureResolution` (`domain/billing/featureFlagService.ts:43-53`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `tenantId` / `planSlug` | `string` / `TenantPlan` | Sim | Contexto avaliado | 🟢 CONFIRMADO |
| `enabledFeatures` / `overridden` | `FeatureSet` / `FeatureKey[]` | Sim | Lista efetiva pós-catálogo + `feature_flags` override | 🟢 CONFIRMADO |
| `derivedFrom` | `'active' \| 'suspended'` | Sim | `'suspended'` zera `enabledFeatures` independente do plano | 🟢 CONFIRMADO |

#### `UsageMetric` (`supabase/functions/_shared/usage-monitor-auth.ts:37-43`) (`🟢 CONFIRMADO`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `resource_type` | `AllowedResourceType` | Sim | Identificador canônico do recurso Supabase | 🟢 CONFIRMADO |
| `value` / `limit_value` / `unit` | `number` (`>=0` / `>0`) / `string` | Sim | Medição atual, teto e unidade | 🟢 CONFIRMADO |
| `metadata` | `Record<string, unknown>` | Não | Metadados opcionais em objeto plano | 🟢 CONFIRMADO |

---

## Módulo 11: `public-api-webhooks-ecosystem` 🟢 CONFIRMADO

### Enums e Domínios Tipados

- **`ApiEnvironment`** (`supabase/functions/api-gateway/types.ts`): tokens emitidos por ambiente com prefixos `smg_live_` e `smg_test_`. 🟢 CONFIRMADO
- **`ApiScope`** (`supabase/functions/api-gateway/types.ts`): 10 escopos granulares — `appointments:read`, `appointments:write`, `comandas:read`, `comandas:write`, `financial:read`, `customers:read`, `customers:write`, `services:read`, `products:read`, `catalog:read`. 🟢 CONFIRMADO
- **`AuthErrorCode`** (`supabase/functions/api-gateway/types.ts`): códigos de falha de autenticação/autorização no gateway (HTTP `401` para ausente/revogada/expirada e `403` para escopo insuficiente em `validateKeyRecord`). 🟢 CONFIRMADO
- **`WebhookDeliveryStatus`** (`supabase/functions/webhook-dispatcher/dispatcher.ts`): estados observados `'pending'`, `'delivered'` e `'failed'`. 🟢 CONFIRMADO

### `ApiKeyRecord` (`supabase/functions/api-gateway/types.ts` + `api_keys`)

| Campo / Regra | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| Token bruto (retornado apenas na criação) | `string` | Sim | `smg_live_` + 24 bytes hex aleatórios via `public.create_api_key` | 🟢 CONFIRMADO |
| Hash armazenado (`hashApiKey`) | `string` | Sim | SHA-256 hex compatível com PostgreSQL `extensions.digest(..., 'sha256')` | 🟢 CONFIRMADO |
| Prefixo mascarado (`maskApiKey`) | `string` | Sim | Primeiros `16` caracteres do token para exibição segura | 🟢 CONFIRMADO |
| `revoked_at` / `expires_at` | `string \| null` | Não | Bloqueia acesso com HTTP `401` em `validateKeyRecord` quando preenchido/vencido | 🟢 CONFIRMADO |
| `last_used_at` | `string \| null` | Não | Atualizado assincronamente no gateway via `EdgeRuntime.waitUntil` | 🟢 CONFIRMADO |
| Escopos (`ApiScope[]`) | `ApiScope[]` | Sim | Validados por rota via `hasRequiredScope` (HTTP `403` se ausente) | 🟢 CONFIRMADO |

### `AuthContext` (`supabase/functions/api-gateway/types.ts`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| Identidade autenticada do gateway | `AuthContext` | Sim | Contexto resolvido por `authenticateApiKey` após lookup SHA-256 em `api_keys` | 🟢 CONFIRMADO |
| `AuthResult` | union | Sim | Retorno discriminado de `authenticateApiKey` entre `AuthContext` válido e `AuthErrorCode` | 🟢 CONFIRMADO |

### `ServiceRecord` & `ProductRecord` (`supabase/functions/api-gateway/routes/catalog.ts` & `index.ts`)

| Campo / Regra | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `services.duration` → `duration_minutes` | `number` | Sim | Lido da coluna `duration`; fallback para `30` minutos em `/v1/services` | 🟢 CONFIRMADO |
| `sale_price ?? price` | `number` | Sim | Normalização `Number(p.sale_price ?? p.price ?? 0)` em `/v1/products` | 🟢 CONFIRMADO |
| Parâmetros `parseCatalogQueryParams` | query | Não | `limit` (padrão `50`, máx `100`), `offset` (padrão `0`), `include_inactive`, `category`/`category_id` | 🟢 CONFIRMADO |

### `webhook_subscriptions` & `webhook_deliveries` (`supabase/functions/webhook-dispatcher/`)

| Campo / Regra | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `webhook_subscriptions.id, tenant_id, url, secret, events, is_active` | colunas | Sim | Assinatura alvo ativa por tenant e lista de eventos | 🟢 CONFIRMADO |
| `webhook_deliveries.status` | `'pending' \| 'delivered' \| 'failed'` | Sim | `delivered` em 2xx; `pending` até 5 tentativas `[60, 300, 900, 3600, 21600]`s, depois `failed` | 🟢 CONFIRMADO |
| `next_retry_at` | `timestamptz \| null` | Não | Usado no filtro do lote (`BATCH_SIZE = 25`) e short-circuit do cron | 🟢 CONFIRMADO |
| Truncamento de resposta/erro | `string` | Não | `truncateString(..., 1024)` em `dispatcher.ts`; timeout HTTP `8000` ms | 🟢 CONFIRMADO |

---

## Módulo 12: `frontend-shell-design-system` 🟢 CONFIRMADO

### Enums, Tokens e Domínios Tipados

- **`Theme`** (`context/ThemeContext.tsx`): `'dark' | 'light'`, com fallback explícito `'light'` quando não há preferência salva em `localStorage('theme')` ou `prefers-color-scheme: dark`. 🟢 CONFIRMADO
- **`QuickActionRole`** (`components/MobileBottomNav.tsx`): `'all' | 'manager' | 'operational'`. 🟢 CONFIRMADO
- **Chunks Vendor (`vite.config.ts`)**: `vendor-recharts`, `vendor-supabase`, `vendor-router`, `vendor-icons`, `vendor-data` (`papaparse`), `vendor-pdf` (`jspdf`), `vendor-react`. 🟢 CONFIRMADO
- **Hosts Públicos Padrão (`src/lib/apps/publicUrl.ts`)**: `barber.soumanager.com`, `club.soumanager.com`, `autocontrol.soumanager.com`, `estetica.soumanager.com`; institucionais: `soumanager.com`, `www.soumanager.com`. 🟢 CONFIRMADO

### `APP_ENABLED_MODULES` & `MODULE_FEATURES` (`src/lib/apps/moduleRegistry.ts`)

| Chave / Regra | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `APP_ENABLED_MODULES.barber` | `readonly AppModuleSlug[]` | Sim | `21` módulos ativos (`dashboard` .. `kiosk`) | 🟢 CONFIRMADO |
| `APP_ENABLED_MODULES.estetica` | `readonly AppModuleSlug[]` | Sim | `16` módulos ativos (`commissions`, `chef_club`, `feedback`, `portal`, `kiosk` em `APP_BLOCKED_MODULES`) | 🟢 CONFIRMADO |
| `APP_ENABLED_MODULES.auto / club` | `readonly AppModuleSlug[]` | Sim | Arrays vazios `[]`; módulos listados em `APP_BLOCKED_MODULES` | 🟢 CONFIRMADO |
| `MODULE_FEATURES` | `Partial<Record<AppModuleSlug, FeatureKey>>` | Sim | `financial -> 'finance'`, `cashflow -> 'finance'`, `commissions -> 'commissions'`, `chef_club -> 'chef_club'` | 🟢 CONFIRMADO |

### `ChunkRecoveryState` & `LoadingState` (`src/lib/routing/lazyWithRetry.ts`, `context/LoadingContext.tsx`)

| Campo / Chave | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `smg:chunk_reload_at` | timestamp string (`sessionStorage`) | Não | Controle de cooldown de `15_000` ms para reload único após falha de chunk | 🟢 CONFIRMADO |
| `LoadingState.isLoading` | `boolean` | Sim | Verdadeiro enquanto `queue.length > 0`; trava `document.body.style.overflow = 'hidden'` | 🟢 CONFIRMADO |
| `LoadingState.message` | `string \| null` | Não | Mensagem ativa do último item enfileirado via `getLoadingMessage` | 🟢 CONFIRMADO |
| `LoadingState.queue` | `Array<{ id: string; message: string }>` | Sim | Pilha de identificadores gerados por `showLoading(message, duration?)` | 🟢 CONFIRMADO |

### `CommandItem` & `MenuEntry` (`components/CommandPalette.tsx`, `components/Sidebar.tsx`)

| Campo | Tipo | Obrigatório | Descrição | Confiança |
|---|---|---|---|---|
| `CommandItem.category` | `'Páginas' \| 'Ações Rápidas'` | Sim | Agrupamento do menu global `Ctrl+K` / `Cmd+K` | 🟢 CONFIRMADO |
| `CommandItem.managerOnly` / `feature` / `moduleName` | filtros opcionais | Não | Gating por `AccessRole`, `FeatureKey` e `AppModuleSlug` em `buildCommandPaletteItems` | 🟢 CONFIRMADO |
| `MenuEntry.type` / `items` | `'item' \| 'group'` / `SubMenuItem[]` | Sim | Estrutura hierárquica do `Sidebar` com flags `operationalAllowed`, `superAdminOnly` e `hideFromEsteticaMenu` | 🟢 CONFIRMADO |

### `DesignTokens` (`index.css` — `@theme` & `:root.dark`)

| Token CSS | Valor Light | Valor Dark (`:root.dark`) | Uso | Confiança |
|---|---|---|---|---|
| `--color-primary` / `--color-gold` | `#D99A2B` | mantido | Acento principal dourado (zero azul/navy) | 🟢 CONFIRMADO |
| `--color-cream` / `--color-card` | `#FAF6EE` / `#FFFFFF` | `#14110B` / `#1A1610` | Superfícies semânticas do shell | 🟢 CONFIRMADO |
| `--color-ink` / `--color-line` | `#191611` / `#E8DFC9` | `#F5F1E6` / `#2D2618` | Tipografia primária e divisores | 🟢 CONFIRMADO |
| `--font-display` / `--font-sans` | `Satoshi` / `Plus Jakarta Sans` | mantido | Headlines e UI/dados corporativos | 🟢 CONFIRMADO |
