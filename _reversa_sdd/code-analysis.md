# Análise Técnica Consolidada — sou-manager (`SMG Barber`)

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05`
> Nível de documentação: `completo` | Organização de specs: `hybrid` (`feature-folder`)
> Escala de confiança: `🟢 CONFIRMADO` (verificado direto no código) · `🟡 INFERIDO` (deduzido por padrão) · `🔴 LACUNA` (não determinável sem evidência adicional)

---

## Sumário de Módulos Analisados

| # | Módulo | Complexidade | Arquivos Principais | Status |
|---|---|---|---|---|
| 1 | `auth-access-tenant` | `high` | `context/AuthContext.tsx`, `src/context/TenantContext.tsx`, `src/context/AppContext.tsx`, `src/lib/supabase/client.ts`, `application/authorization/` | ✅ Concluído |
| 2 | `schedule-public-booking` | `high` | `application/appointment/`, `application/scheduleBlock.ts`, `src/pages/public/booking/`, `services/waitlistService.ts`, `src/utils/barberQueue.ts`, `pages/Schedule.tsx` | ✅ Concluído |
| 3 | `comandas-checkout-pdv` | `high` | `application/checkout.ts`, `application/checkout/quickPdv.ts`, `domain/comanda/`, `domain/paymentTerminal/`, `src/lib/finance/payment*.ts`, `src/lib/offline/` | ✅ Concluído |
| 4 | `finance-cash-closing` | `high` | `application/cashClosing/`, `domain/cashClosing/`, `domain/expenses/bankReconciliation.ts`, `src/lib/finance/{reversal,businessRules}.ts`, `components/financial/cashCloseUtils.ts` | ✅ Concluído |
| 5 | `commissions-payroll-goals` | `high` | `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `application/payout/payoutService.ts`, `domain/payout/`, `domain/productGoals/` | ✅ Concluído |
| 6 | `clients-crm-club-loyalty` | `high` | `domain/client/`, `domain/clientWallet/`, `domain/chefClub/`, `application/chefClub/`, `src/lib/vouchers/`, `src/modules/smartReturn/` | ✅ Concluído |
| 7 | `catalog-stock-kiosk` | `high` | `domain/stock/`, `domain/service/repository.ts`, `domain/categories/repository.ts`, `domain/kiosk/repository.ts`, `pages/kiosk/KioskPage.tsx`, `pages/{Products,Services,Categories,Suppliers,KioskAdmin}.tsx` | ✅ Concluído |
| 8 | `bi-performance-ai-intelligence` | `high` | `src/modules/bi/`, `src/modules/performance/`, `src/modules/intelligence/`, `src/modules/reports/`, `domain/reports/`, `supabase/functions/{ai-analyst,gemini-assistant,import-export}/` | ✅ Concluído |
| 9 | `events-outbox-observability` | `high` | `domain/events/`, `domain/events/outbox/supabaseOutbox.ts`, `supabase/functions/worker-dispatcher/`, `src/bootstrap/eventInfrastructure.ts`, `src/lib/observability/` | ✅ Concluído |
| 10 | `platform-billing-superadmin` | `high` | `domain/billing/`, `application/billing.ts`, `components/billing/FeatureGuard.tsx`, `supabase/functions/{stripe-webhook,supabase-usage-monitor}/`, `pages/{SuperAdmin,SupabaseMonitoring,Support}.tsx` | ✅ Concluído |
| 11 | `public-api-webhooks-ecosystem` | `high` | `supabase/functions/api-gateway/`, `supabase/functions/webhook-dispatcher/`, `supabase/migrations/20261204133000_*`, `supabase/migrations/20261205001000_*`, `domain/fiscal/fiscalTrigger.ts` | ✅ Concluído |
| 12 | `frontend-shell-design-system` | `high` | `App.tsx`, `index.tsx`, `index.css`, `vite.config.ts`, `vercel.json`, `components/{Layout,Sidebar,MobileBottomNav,CommandPalette,RouteErrorBoundary}.tsx`, `components/ui/`, `src/lib/{apps,routing}/`, `context/{ThemeContext,LoadingContext}.tsx` | ✅ Concluído |

---

## Módulo 1 — `auth-access-tenant` (`high`)

- **Escopo:** Autenticação de sessão (`AuthProvider`), resolução multi-tenant (`TenantProvider`), resolução de contexto de aplicação por hostname (`AppProvider` + `resolveApp`), roteamento multi-schema Supabase, proteção de rotas e autorização efetiva por estado de tenant/assinatura, provisionamento inicial, ciclo de vida de tenant e modo demo local (`local-demo`).
- **Diretórios/Caminhos:** `context/AuthContext.tsx`, `src/context/TenantContext.tsx`, `src/context/AppContext.tsx`, `src/context/authContextBase.ts`, `src/middleware/resolveApp.ts`, `src/lib/supabase/{client,schemas,tenant,errors}.ts`, `services/supabaseClient.ts`, `application/authorization/`, `application/tenantProvisioning.ts`, `application/tenantLifecycle.ts`, `domain/authorization/`, `domain/tenant/`, `App.tsx`, `pages/{Login,Register,PendingApproval,AccessControl}.tsx`, `supabase/migrations/`.

### 1.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `resolveApp` | `src/middleware/resolveApp.ts:79` | `hostname: string` | `ResolvedAppResult` | Resolve `appSlug` por `VITE_APP_HOSTNAME_MAP`, host local ou heurística de subdomínio (`fallback = 'barber'`). | 🟢 CONFIRMADO |
| `evaluateRuntimeSupabaseMode` | `src/lib/supabase/client.ts:27` | `{ hasEnv, isBrowser, hostname? }` | `'supabase' \| 'local-demo' \| 'missing-config' \| 'node-test'` | Decide cliente real vs. banco emulado em `localStorage` para `localhost`/`127.0.0.1`/`0.0.0.0`. | 🟢 CONFIRMADO |
| `getClientForTable` | `src/lib/supabase/client.ts:2859` | `table: string, appSlug?: AppSlug` | `SupabaseClient` | Roteia tabelas centrais para `public` e tabelas de domínio para o schema do app quando multi-schema ativo. | 🟢 CONFIRMADO |
| `decideSessionTransition` | `context/AuthContext.tsx:133` | `{ initialLoadDone, activeUserId, nextUserId, event? }` | `SessionTransitionAction` | Classifica transição de sessão em `SIGN_OUT`, `SILENT_REFRESH` ou `COLD_BOOT_OR_USER_SWITCH`. | 🟢 CONFIRMADO |
| `classifyAuthFailure` | `context/AuthContext.tsx:79` | `error: AuthErrorLike \| null \| undefined` | `AuthFailureKind` | Classifica `401`/`PGRST301` como `unauthenticated` e `403`/`42501` como `forbidden`. | 🟢 CONFIRMADO |
| `fetchAccessContext` | `context/AuthContext.tsx:287` | `currentSession: Session \| null` | `Promise<AccessContextResult>` | Single-flight por token + circuit breaker de erro terminal + fallback seguro sem escalação para superadmin. | 🟢 CONFIRMADO |
| `resolveTenantForUser` | `src/lib/supabase/tenant.ts:245` | `user: User, appSlug: AppSlug` | `Promise<ResolvedTenantState>` | Busca memberships em `user_tenants`; se vazio ou ausente, cai no legado (`profiles` + `staff`). | 🟢 CONFIRMADO |
| `AuthorizationServiceImpl.getNavigationState` | `application/authorization/AuthorizationService.ts:88` | `input: NavigationStateInput` | `NavigationState` | Resolve `redirectTo` e permissões de rota (`onboarding` → `/onboarding/welcome`, `none` → `/pending-approval`). | 🟢 CONFIRMADO |
| `TenantProvisioningServiceImpl.provision` | `application/tenantProvisioning.ts:93` | `req: ProvisionTenantRequest` | `Promise<ProvisionTenantResult>` | Valida entrada, chama RPC `provision_new_tenant` e emite evento `TenantCreated` para novos tenants. | 🟢 CONFIRMADO |
| `TenantLifecycleServiceImpl.transitionTo` | `application/tenant/tenantLifecycleService.ts:63` | `tenantId: string, to: TenantStatus, reason: string` | `Promise<void>` | Single writer lógico de `tenants.status` conforme matriz `VALID_TRANSITIONS`. | 🟢 CONFIRMADO |
| `get_auth_access_context` | `supabase/migrations/20260308_multitenant_hotfix.sql:31` | *(nenhum; lê `auth.uid()`)* | `TABLE(tenant_id, access_role, profile_status, is_super_admin)` | RPC `SECURITY DEFINER` que consolida `profiles` e `staff` para o cliente. | 🟢 CONFIRMADO |
| `approve_access_request` | `supabase/migrations/20261103153000_concurrency_race_condition_hardening.sql:155` | `p_request_id: UUID` | `VOID` | Aprova pedido com verificação de superadmin e `SELECT ... FOR UPDATE`. | 🟢 CONFIRMADO |

#### Condicionais e Guards Críticos (`🟢 CONFIRMADO`)
- **`ProtectedRoute` (`App.tsx:118-182`):**
  1. Enquanto `loading === true`, exibe spinner bloqueante.
  2. Sem `session`, redireciona para `/login`.
  3. Se `authError` estiver preenchido, renderiza tela "Falha de seguranca da sessao" com reload.
  4. Se `Boolean(session.user?.user_metadata?.shop_name) && !tenantId && !tenantError` (`pendingRegistration`), redireciona para `/onboarding/provision` antes dos checks de status.
  5. Se `!isSuperAdmin && (profileStatus === 'pending' || profileStatus === 'suspended')`, redireciona para `/pending-approval`.
  6. Consulta `authorizationService.getNavigationState(...)`: se `redirectTo` não for nulo (ex. tenant `draft` fora de `/onboarding/*`, ou `suspended`/`archived`), redireciona.
- **`ManagerRoute` (`App.tsx:184-190`):** Exige `isManagerAccessRole(accessRole)` (`manager` ou `superadmin`); caso contrário redireciona para `/dashboard`.
- **`SuperAdminRoute` (`App.tsx:192-198`):** Exige `canAccessSuperAdmin`; caso contrário redireciona para `/dashboard`.
- **`ModuleRoute` (`App.tsx:200-211`) e `FeatureRoute` (`App.tsx:216-220`):** Validam respectivamente módulo habilitado para `appSlug` e feature habilitada no plano/status via `FeatureGuard`.

#### Tratamento de Erros e Resiliência (`🟢 CONFIRMADO`)
- **`AuthContext.tsx:193-197, 316-353`:** Implementa single-flight por `access_token` (`inFlightAccessContextRef`) para absorver chamadas simultâneas (`getSession` + `INITIAL_SESSION`) e circuit breaker (`terminalFailureRef`) por token.
- **401 (`unauthenticated`) vs 403 (`forbidden`) (`AuthContext.tsx:62-86, 337-342`):** Apenas `401` / `PGRST301` dispara `supabase.auth.signOut({ scope: 'local' })` (limitado a 1 vez por token via `signOutIssuedForTokenRef`); `403` / `42501` interrompe fallbacks sem expulsar o usuário em onboarding/convite.
- **SEC-10 (`AuthContext.tsx:250-275`):** Em caso de erro transitório na RPC `get_auth_access_context`, o fallback em `profiles`/`staff` **nunca** promove `superadmin` (`canAccessSuperAdmin: false`, `role === 'superadmin' ? 'unknown' : role`).
- **F03 (`supabase/migrations/20261030120200_fix_f03_super_admin_trusted_source.sql`):** `current_is_super_admin_from_auth_uid()` e `is_super_admin()` deixaram de confiar em `user_metadata` editável e passaram a exigir `profiles.status = 'active'` e role superadmin persistida.
- **F6-8 (`supabase/migrations/20260813120400_h6_fix_f6_8_current_tenant_status.sql`):** `current_tenant_id_from_auth_uid()` exige `p.status = 'active'` ou `s.status = 'active'`, garantindo bloqueio fechado no PostgREST para perfis suspensos/pendentes.

### 1.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Resolução de Aplicação por Hostname (`src/middleware/resolveApp.ts:79-127`):**
   - Normaliza hostname (minúsculas, remove protocolo, porta e ponto final).
   - Ordem de precedência: (a) mapa explícito `VITE_APP_HOSTNAME_MAP`, (b) hostname local (`localhost`/`127.0.0.1`/`0.0.0.0`/`*.localhost`) usando `VITE_LOCAL_APP_SLUG`, (c) busca de label exata ou prefixo `<appSlug>-` nos segmentos do domínio, (d) fallback para `DEFAULT_APP_SLUG` (`'barber'`).
2. **Roteamento Multi-Schema (`src/lib/supabase/schemas.ts:150-167`, `src/lib/supabase/client.ts:2859-2892`):**
   - `supabase` é um `Proxy` que intercepta `.from(table)`, `.schema(schema)` e `.rpc(...)`.
   - `CORE_PUBLIC_TABLES` (ex.: `profiles`, `tenants`, `staff`, `user_tenants`, `audit_logs`) sempre apontam para `'public'`.
   - `DOMAIN_TABLES` (ex.: `appointments`, `clients`, `comandas`) usam `public` por padrão e só roteiam para `barber`/`auto`/`club`/`estetica` se `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` for `'1'` ou `'true'`.
   - Chamadas `.rpc()` sempre usam `getSharedClient()` (`public`).
3. **Política de Acesso por Estado do Tenant (`domain/authorization/accessPolicy.ts:81-116`):**
   - Mapeamento total e fail-fast dos 7 estados de `TenantStatus` (lança erro para estado desconhecido, proibindo fallback para `active`):
     - `draft` → `'onboarding'` (`system.access`, `system.onboarding`)
     - `trial`, `active` → `'full'` (todas as 8 ações do catálogo)
     - `past_due` → `'restricted'` (`access`, `read`, `export`; bloqueia escrita e emite warnings `['readonly', 'past_due']`)
     - `cancelled` → `'readonly'` (`access`, `read`, `export`; bloqueia escrita e emite warnings `['readonly', 'cancelled']`)
     - `suspended`, `archived` → `'none'` (nenhuma ação permitida → `/pending-approval`)
4. **Máquina de Estados de Ciclo de Vida do Tenant (`domain/tenant/tenantLifecycleService.ts:33-41`):**
   - Transições válidas (`VALID_TRANSITIONS`):
     - `draft` → `['trial', 'cancelled']`
     - `trial` → `['active', 'past_due', 'cancelled']`
     - `active` → `['past_due', 'cancelled']`
     - `past_due` → `['active', 'suspended', 'cancelled']`
     - `suspended` → `['active', 'cancelled']`
     - `cancelled` → `['archived']` (caminho único; retorno para `active` é proibido por construção)
     - `archived` → `[]` (estado terminal)
5. **Concorrência no `TenantContext` (`src/context/TenantContext.tsx:45-102`):**
   - Usa `requestCounterRef` monotônico para descartar respostas antigas de `resolveTenantForUser`.
   - Se o tenant estiver em `status === 'trial'` e `hasSupabaseEnv === true`, invoca RPC `sync_expired_trial_for_current_tenant` (não-bloqueante caso a migration não esteja no alvo) e re-resolve o tenant se expirado.
6. **Auto-detecção de Convite Pendente (`context/AuthContext.tsx:436-445`):**
   - No boot/login, se `failure === 'none'`, `!tenantId` e `accessRole === 'unknown'`, chama RPC `get_my_pending_invite_token` e redireciona o hash para `#/accept-invite/<token>`.

### 1.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Variáveis de ambiente:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPABASE_MULTI_SCHEMA_ENABLED`, `VITE_APP_HOSTNAME_MAP`, `VITE_LOCAL_APP_SLUG`.
- **Chaves de LocalStorage (Demo Mode):** `soumanager.local.demo.session` e `soumanager.local.demo.db` (login padrão `teste@soumanager.local` / `12345678`, user UUID `00000000-0000-0000-0000-000000000001`, tenant UUID `00000000-0000-0000-0000-000000000101`).
- **Janela de expiração de sessão (`SESSION_EXPIRY_SKEW_SECONDS`):** `30` segundos (`context/AuthContext.tsx:89`).
- **Rotas de onboarding permitidas (`ONBOARDING_PATHS`):** `/onboarding/provision`, `/onboarding/welcome`, `/onboarding/shop-setup`, `/onboarding/operational-setup` (`application/authorization/AuthorizationService.ts:45-50`).
- **Nota sobre RBAC granular (`pages/AccessControl.tsx:13-35`):** `usePermissions` e `PERMISSION_DEFINITIONS` gerenciam toggles granulares por módulo para `Barber` e `Receptionist` (separado dos guards estruturais `ManagerRoute`/`SuperAdminRoute`).

---

## Módulo 2 — `schedule-public-booking` (`high`)

- **Escopo:** Agenda interna da barbearia (`pages/Schedule.tsx`, `application/appointment/`), sincronização agendamento ↔ comanda (`comandaSync.ts`, `comandaScheduleSync.ts`), bloqueios de agenda (`ScheduleBlockApplicationService`), fila de cadeira móvel (`barberQueue.ts`), lista de espera (`waitlistService.ts`), agendamentos recorrentes (incluindo Chef Club) e fluxo completo de Agendamento Online Público sem sessão (`src/pages/public/booking/` via `getPublicAnonymousClient()` + RPCs públicas em PostgreSQL).
- **Diretórios/Caminhos:** `application/appointment/`, `application/scheduleBlock.ts`, `application/chefClub/recurringSchedule.ts`, `domain/appointment/`, `domain/chefClub/recurringSchedule*`, `services/{appointmentComandaSyncService,comandaScheduleSyncService,scheduleBlocksApi,scheduleDurationService,scheduleQuickBlocks,waitlistService}.ts`, `pages/{Schedule,portal/OnlineBookingSettings,portal/PortalSchedule}.tsx`, `src/pages/public/{booking,feedback}/`, `src/utils/{barberQueue,scheduleDuration,recurringSchedule}.ts`, `supabase/migrations/*public_booking*`.

### 2.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `createAppointment` | `application/appointment/lifecycle.ts:28` | `params: CreateAppointmentParams` | `Promise<CreateAppointmentResult>` | Seleciona RPC (`create_appointment_with_services` vs `create_appointment_with_comanda`), valida cliente/serviços, calcula TTFA e emite `AppointmentCreated` + `TenantFirstAppointmentReached`. | 🟢 CONFIRMADO |
| `updateAppointment` | `application/appointment/lifecycle.ts:147` | `params: UpdateAppointmentParams` | `Promise<ComandaSyncResult>` | Bloqueia alterações protegidas (`staff_id`, `service_id`, `service_name`, `price`) se a comanda já estiver finalizada (`paid`/`closed`/`billed`) e sincroniza comanda vinculada. | 🟢 CONFIRMADO |
| `cancelAppointment` | `application/appointment/lifecycle.ts:259` | `params: CancelAppointmentParams` | `Promise<void>` | Marca `cancelled`/`no_show`, oculta da grade em erros/testes, detecta pagamentos válidos nas comandas e exige `paymentDecision` (`remarcar` vs `estornar`) antes de emitir `AppointmentCancelled`. | 🟢 CONFIRMADO |
| `rescheduleAppointment` | `application/appointment/movement.ts:39` | `params: RescheduleAppointmentParams` | `Promise<ComandaSyncResult>` | Impede troca de profissional em comanda liquidada, atualiza horário/barbeiro e ressincroniza a comanda aberta. | 🟢 CONFIRMADO |
| `changeStatus` | `application/appointment/movement.ts:17` | `params: ChangeStatusParams` | `Promise<void>` | Transiciona para `confirmed` \| `in_progress` \| `completed`; proíbe transição a partir de `cancelled`/`no_show`. | 🟢 CONFIRMADO |
| `checkTimeConflict` | `application/appointment/movement.ts:98` | `tenantId, staffId, startTime, endTime, excludeAppointmentId?` | `Promise<boolean>` | Verifica sobreposição de horário por profissional ignorando `cancelled` e `no_show`. | 🟢 CONFIRMADO |
| `ScheduleBlockApplicationServiceImpl.validateBlock` | `application/scheduleBlock.ts:86` | `params: ValidateBlockParams` | `string[]` | Valida datas, janela `time_range` e restrição de recorrência semanal (apenas 1 dia). | 🟢 CONFIRMADO |
| `classifyChairQueue` | `src/utils/barberQueue.ts:60` | `appointments: QueueAppointment[], professionalId?` | `ChairQueueClassification` | Classifica atendimentos em `inProgress`, `next`, `upcoming`, `completed` e `cancelled`, ordenados por `startTime`. | 🟢 CONFIRMADO |
| `getPublicTenantProfile` | `src/pages/public/booking/hooks/bookingService.ts:74` | `tenantIdentifier: string` | `Promise<PublicTenantProfile \| null>` | Carrega perfil, serviços, profissionais e regras públicas usando `getPublicAnonymousClient()`. | 🟢 CONFIRMADO |
| `getPublicAvailableSlots` | `src/pages/public/booking/hooks/bookingService.ts:166` | `tenantIdentifier, staffId, serviceIds, date` | `Promise<PublicAvailableSlotsResponse>` | Chama RPC `get_public_available_slots` calculando grade âncora + buffer híbrido 1x + `has_shorter_slots`. | 🟢 CONFIRMADO |
| `createPublicBooking` | `src/pages/public/booking/hooks/bookingService.ts:210` | `request: CreatePublicBookingRequest` | `Promise<CreatePublicBookingResult>` | Invoca RPC `create_public_booking` com suporte a `idempotency_key` e dependentes/beneficiário no mesmo dia. | 🟢 CONFIRMADO |
| `cancelPublicBooking` | `src/pages/public/booking/hooks/bookingService.ts:271` | `tenantIdentifier: string, publicToken: string` | `Promise<{ appointment_id, status, ... }>` | Normaliza token (`+` no lugar de espaço) e chama `cancel_public_booking` respeitando janela de cancelamento. | 🟢 CONFIRMADO |
| `lookupPublicBookingClient` | `src/pages/public/booking/hooks/bookingService.ts:366` | `tenantIdentifier, clientPhone, targetDate?` | `Promise<PublicClientLookupResult>` | Consulta mascarada de cliente recorrente, dependentes e detecção de reserva no mesmo dia. | 🟢 CONFIRMADO |

#### Condicionais e Tratamento de Erros (`🟢 CONFIRMADO`)
- **Cancelamento com pagamento prévio (`application/appointment/lifecycle.ts:296-360`):**
  - Para cada comanda `open` ou `blocked` vinculada ao agendamento, consulta `check_comanda_has_valid_payments`.
  - Se houver pagamento válido e `paymentDecision` não for informado, lança `AppointmentError` com código `PAYMENT_DECISION_REQUIRED`.
  - Com `paymentDecision === 'remarcar'`, a comanda com pagamento válido é preservada (não cancelada); com `paymentDecision === 'estornar'`, chama `reverse_comanda_payment` (`refundMethod = 'internal_credit'`) para cada pagamento antes de cancelar a comanda.
- **Isolamento do cliente público anônimo (`src/pages/public/booking/hooks/bookingService.ts:6, 34-68`):** Usa `getPublicAnonymousClient()` (`persistSession: false`) para impedir vazamento de sessão administrativa residual; fallback para `mockService` é proibido em builds `PROD`.
- **Mapeamento tipado de erros PostgreSQL no booking público (`src/pages/public/booking/hooks/bookingService.ts:314-360`):** Traduz código `23P01` e exceções nomeadas (`slot_occupied`, `booking_too_soon`, `booking_too_far`, `invalid_token`, `token_expired`, `token_revoked`, `cancellation_window_closed`, `same_day_booking_limit`, `same_day_beneficiary_required`, `ERR_SLOT_UNAVAILABLE`) para `PublicBookingError`.

### 2.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Grade Âncora, Buffer Híbrido 1x e Hint de Slots Curtos (`supabase/migrations/20261129044000_public_booking_shorter_slots_hint.sql:15-120`):**
   - `get_public_available_slots` resolve o tenant via `resolve_public_booking_tenant_id`, valida `booking_enabled`/`online_booking_settings.is_active` e restringe a data ao horizonte `[hoje_tz, hoje_tz + horizon_days]`.
   - Calcula `v_notice_target = now() + (min_booking_notice_minutes || ' minutes')::interval`, combina `appointment_interval_minutes` e buffer 1x (`booking_buffer_minutes` / buffer de serviço). Quando `slots` volta vazio, avalia com early-exit se existe ao menos uma janela para o serviço ativo mais curto (`has_shorter_slots`).
2. **Duração Nominal e Cálculo de Término (`src/utils/scheduleDuration.ts:77-120`):**
   - `calculateServicesNominalDuration` soma `duration_minutes || duration || 30` + `buffer` de cada serviço selecionado (fallback mínimo `30` min quando lista vazia ou soma ≤ 0).
3. **Regra do TTFA (Time to First Appointment) (`application/appointment/lifecycle.ts:47-60, 121-138`):**
   - Antes de criar agendamento, checa `tenant.first_appointment_at` (best-effort; coluna é gravada por trigger no banco). Se ausente, após criação bem-sucedida emite `TenantFirstAppointmentReached` com `ttfaMs`.
4. **Ocultamento na Grade (`application/appointment/lifecycle.ts:267`):**
   - Cancelamentos do tipo `'registration_error'` ou `'test'` marcam `hidden_from_schedule = true`.
5. **Anomalia de Múltiplos `in_progress` na Fila da Cadeira (`src/utils/barberQueue.ts:96-103`):**
   - Apenas o primeiro agendamento `in_progress` (mais antigo) ocupa `inProgress`; eventuais excedentes são rebaixados para o topo de `combinedWaiting` (`next` / `upcoming`).
6. **Bloqueio de Edição em Comanda Liquidada (`application/appointment/lifecycle.ts:202-212`, `movement.ts:63-71`):**
   - Comanda vinculada em status `paid`, `closed` ou `billed` bloqueia alteração de `staff_id`, `service_id`, `service_name` ou `price` (`status: 'blocked_closed'`), permitindo apenas atualização de `notes`.

### 2.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Presets de duração (`DURATION_PRESETS`, `src/utils/scheduleDuration.ts:13-23`):** `15m` (0.25h), `30m` (0.5h), `45m` (0.75h), `1h`, `1h15`, `1h30`, `2h`, `2h30`, `3h`.
- **Regras padrão públicas (`get_public_available_slots`):** timezone fallback `'America/Sao_Paulo'`, horizonte padrão `30` dias, antecedência mínima `30` min, intervalo padrão `30` min.
- **Flags de mock público (somente DEV/test):** `VITE_ENABLE_BOOKING_MOCK`, `VITE_BOOKING_MOCK` (explicitamente bloqueadas quando `import.meta.env.PROD === true`).
- **Lista de Espera (`services/waitlistService.ts`):** Opera na tabela `waitlist` com client scoped `'barber'` e atualiza `notified_at` ao transicionar para `'notified'`.

---

## Módulo 3 — `comandas-checkout-pdv` (`high`)

- **Escopo:** Orquestração de comandas, checkout padrão (`CheckoutApplicationService`), PDV Rápido (`quickPdv.ts` — Express 1-Toque e Lançamento & Baixa Simultânea com recuperação idempotente), pagamentos parciais/divididos (`register_comanda_payment`, `finance_settle_comanda_split`), estorno append-only (`reverse_comanda_payment`), fechamento zerado auditado (`closeZeroAmountComanda`), snapshot de taxas de maquininha (`ADR-036`), rateio de taxas de cartão sobre comissões (`cardFeeSplitEngine.ts`), cálculo de troco BRL (`checkoutQuickPay.ts`) e fila offline com guarda de bloqueio financeiro (`offlineQueue.ts`).
- **Diretórios/Caminhos:** `application/checkout.ts`, `application/checkout/{flags,quickPdv,finish}.ts`, `domain/comanda/`, `domain/paymentTerminal/`, `pages/{Checkout,Comandas,Orders,Receipts,OfflineSync,PaymentTerminals}.tsx`, `components/checkout/`, `hooks/checkout/useQuickPdv.ts`, `src/lib/finance/{payment,paymentDecision,settlement,zeroClose,comandaAdminAdjust}.ts`, `src/lib/offline/`, `src/utils/{checkoutQuickPay,comandaFilters,comandaQuickActions,comandaScheduleSync}.ts`, `supabase/migrations/*finance_settle*`.

### 3.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `CheckoutApplicationServiceImpl.validateFinishRequest` | `application/checkout.ts:195` | `req: FinishRequest` | `string[]` | Valida cliente, carrinho, baixa legada, PIN (6–8 dígitos) em zero-close, auditoria de desconto e integridade matemática do total (`\|total - expectedTotal\| ≤ 0.05`). | 🟢 CONFIRMADO |
| `CheckoutApplicationServiceImpl.syncComanda` | `application/checkout.ts:372` | `req, comandaData, idempotencyKey` | `Promise<string>` | Atualiza comanda existente após `verifyComandaOpenStatus` ou cria com `insertWithIdempotency`. Rejeita comandas `blocked` ou não `open`. | 🟢 CONFIRMADO |
| `CheckoutApplicationServiceImpl.syncItemsWithCompensation` | `application/checkout.ts:426` | `comandaId, tenantId, cart` | `Promise<string[]>` | Faz backup dos itens antigos, substitui pelo lote novo, valida contagem pós-insert e executa rollback compensatório em caso de falha parcial. | 🟢 CONFIRMADO |
| `CheckoutApplicationServiceImpl.settleComanda` | `application/checkout.ts:615` | `req, comandaId, idempotencyKey` | `Promise<void>` | Monta payload de outbox D7 (`CheckoutCompleted`) e chama `settleCheckoutComandaAndEnqueue` + snapshot não-bloqueante da maquininha (`ADR-036`). | 🟢 CONFIRMADO |
| `CheckoutApplicationServiceImpl.finish` | `application/checkout.ts:793` | `req: FinishRequest, idempotencyKey: string` | `Promise<FinishResult>` | Orquestra 8 passos: validação → payload → sync comanda → sync itens (compensação) → participants → settlement/zero-close → dedução Club dos Chefes → `appEventBus.publish('CheckoutCompleted')`. | 🟢 CONFIRMADO |
| `computeCheckoutFlags` | `application/checkout/flags.ts:34` | `params: CheckoutFlagsParams` | `CheckoutFlags` | Função pura que deriva `isZeroPaidCheckout`, `canCloseWithClubCredit`, `isLegacyClubSettlement`, `shouldSettleZeroWithAudit` e `shouldApplyFinancialEffects`. | 🟢 CONFIRMADO |
| `settleExistingComandaQuick` | `application/checkout/quickPdv.ts:812` | `input: SettleExistingComandaQuickInput` | `Promise<SettleExistingComandaQuickResult>` | Fluxo PDV Express 1-Toque (liquida comanda aberta via `CheckoutApplicationService`). | 🟢 CONFIRMADO |
| `quickRegisterAndSettle` | `application/checkout/quickPdv.ts:968` | `input: QuickRegisterAndSettleInput` | `Promise<QuickRegisterAndSettleResult>` | Lançamento e baixa simultânea com `QuickPdvPartialFailureError` carregando `QuickRegisterRecoveryState` para retomada idempotente. | 🟢 CONFIRMADO |
| `registerComandaPayment` | `src/lib/finance/payment.ts:54` | `input: RegisterComandaPaymentInput` | `Promise<RegisterComandaPaymentResult>` | Registra pagamento parcial/antecipado via RPC `register_comanda_payment` (com timeout de 30s) sem encerrar a comanda nem gerar comissão imediata. | 🟢 CONFIRMADO |
| `reverseComandaPayment` | `src/lib/finance/paymentDecision.ts:43` | `input: ReverseComandaPaymentInput` | `Promise<ReverseComandaPaymentResult>` | Estorna pagamento em modo append-only (`reversed_at`) via RPC `reverse_comanda_payment` com motivo obrigatório. | 🟢 CONFIRMADO |
| `calculateTerminalFee` | `domain/paymentTerminal/calculateFee.ts:73` | `params: CalculateFeeParams` | `FeeCalculationResult` | Calcula `feeAmount`, `netAmount` e `estimatedSettlementDate` somando dias úteis. | 🟢 CONFIRMADO |
| `calculateCardFeeSplit` | `domain/paymentTerminal/cardFeeSplitEngine.ts:69` | `input: CardFeeSplitInput` | `CardFeeSplitResult` | Aplica política `'gross' \| 'split' \| 'deducted'` sobre a comissão do profissional em pagamentos com maquininha. | 🟢 CONFIRMADO |
| `enqueueOfflineAction` | `src/lib/offline/offlineQueue.ts:49` | `params: { tenantId, appSlug, actionType, entityType, entityId?, payload? }` | `Promise<OfflineQueueItem>` | Enfileira ação no IndexedDB; marca ações financeiras/pagamento/comanda-close como `'blocked'` na Fase 1. | 🟢 CONFIRMADO |

#### Condicionais e Guards de Segurança (`🟢 CONFIRMADO`)
- **Guarda de concorrência e status bloqueado (`application/checkout.ts:340-366`):** Antes de atualizar comanda ou itens, `verifyComandaOpenStatus` consulta o status real no banco; se `status === 'blocked'` ou `status !== 'open'`, aborta com `CheckoutError`.
- **Integridade matemática SEC-02 (`application/checkout.ts:252-280`):** Recalcula `itemsSum - discount - voucherDiscount` e rejeita divergência superior a `R$ 0,05` (exceto `isLegacyClubSettlement` ou `shouldSettleZeroWithAudit`).
- **Compensação transacional de itens no client (`application/checkout.ts:426-548`):** Como a troca de itens faz backup → delete → `insertBatch`, qualquer exceção ou divergência de contagem dispara restauração dos itens originais e checkpoint final `countByComandaId`.
- **Bloqueio de ações financeiras offline (`src/lib/offline/offlineQueue.ts:11-38, 66-70`):** Padrões `payment`, `settle`, `finance`, `comanda_close`, `zero_close`, `commission`, `chef_club_credit`, `cash_closing`, `stock_movement` recebem `status: 'blocked'` em `isOfflineActionBlockedForPhaseOne`.

### 3.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Taxas de Maquininha e Previsão D+N (`domain/paymentTerminal/calculateFee.ts:24-110`):**
   - `fee_amount = roundCents(min(grossAmount, (grossAmount * rate_percentage / 100) + fixed_fee))`, `net_amount = roundCents(max(0, grossAmount - fee_amount))`.
   - `addBusinessDays` avança apenas dias úteis (ignora sábado `6` e domingo `0`).
2. **Políticas de Rateio de Taxa de Cartão (`domain/paymentTerminal/cardFeeSplitEngine.ts:69-160`):**
   - Prioridade de política: ajuste individual do profissional (`staffPolicy`) → padrão do tenant (`tenantDefaultPolicy`) → `'gross'`.
   - `'gross'`: casa absorve 100% (`barberFeeDeduction = 0`), computa `exemptValue` e sinaliza `"Isento de taxa administrativa da máquina"`.
   - `'split'`: barbeiro arca com fração proporcional à sua comissão (`feeAmount * (commissionRate / 100)`).
   - `'deducted'`: deduz `min(baseCommission, feeAmount)` da comissão do profissional.
3. **Ordem de Desconto no PDV Rápido (`application/checkout/quickPdv.ts:260-281`):**
   - `calculateQuickPdvTotals`: aplica primeiro `voucherDiscount` limitado a `grossTotal`, depois `manualDiscount` limitado ao saldo restante (`grossTotal - voucherDiscount`), garantindo `netTotal >= 0`.
4. **Cédulas e Troco BRL (`src/utils/checkoutQuickPay.ts:26-106`):**
   - `generateCashSuggestions` retorna `[exact, ...até 3 opções superiores]` combinando cédulas `[10, 20, 50, 100, 200]` e múltiplos de 10/20/50/100; `calculateCashChange` normaliza em 2 casas decimais retornando `status: 'exact' | 'over' | 'under'`.
5. **Pagamento Split & Saldo Restante (`supabase/migrations/20261127203500_adr059_fase_a_split_payment_mirror_and_business_rules.sql:215-260`):**
   - `finance_settle_comanda_split` recebe `p_payments JSONB`, abate apenas o saldo restante (`v_remaining_before = total - total_prev_paid`) e marca `status = 'paid'` quando a soma acumulada quita a comanda.
6. **Atomicidade Settlement + Outbox D7 (`application/checkout.ts:615-701`):**
   - `settleCheckoutComandaAndEnqueue` executa a RPC `finance_settle_comanda_and_enqueue` inserindo `outbox_items` na mesma transação SQL que liquida a comanda; snapshot de maquininha em `comanda_payments` é atualizado logo em seguida em modo best-effort não-bloqueante.

### 3.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Timeout de RPC financeira (`src/lib/finance/payment.ts:3`):** `RPC_TIMEOUT_MS = 30000` (30s).
- **Tolerância de arredondamento no checkout (`application/checkout.ts:277`):** `0.05` BRL.
- **Limites de normalização de duração no PDV Rápido (`application/checkout/quickPdv.ts:288`):** `0.25h` mínimo a `8h` máximo (`>= 5` interpretado como minutos e dividido por 60).
- **Horário padrão de competência retroativa (`application/checkout/quickPdv.ts:295, 327`):** `12:00` local (`competenceDateToIso`) para evitar deslocamento de dia por fuso UTC (`ADR-039`).

---

## Módulo 4 — `finance-cash-closing` (`high`)

- **Escopo:** Fechamento de caixa diário e por barbeiro (`application/cashClosing/`), apuração efetiva de liquidação e rateio de caixa (distinta de comissão teórica conforme **ADR-001**), sangrias/suprimentos, regras centrais financeiras por tenant (`ADR-059`), reversão financeira imutável (`finance_reverse_transaction` + emissão `CheckoutReverted`), fiado / contas a receber (`mark_comanda_as_fiado`, `ADR-045`), fluxo de caixa, despesas, conciliação bancária OFX/CSV (`bankReconciliation.ts`) e resumo diário executivo.
- **Diretórios/Caminhos:** `application/cashClosing/{index,loaders,operations,summary,types}.ts`, `domain/cashClosing/`, `domain/transaction/`, `domain/receivable/`, `domain/financial/reversal-repository.ts`, `domain/expenses/{bankReconciliation,expensesAnalytics,reconciliationLogRepository}.ts`, `components/financial/{cashCloseUtils.ts,closing/}`, `pages/{CashClosingPage,Cashflow,CashLedger,Expenses,AccountsReceivable,BankReconciliation,DailySummary}.tsx`, `src/lib/finance/{businessRules,reversal,refundConfig,discountAudit,unblock,settlement,zeroClose}.ts`, `services/{bankReconciliationService,dailySummaryService}.ts`.

### 4.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `calculateTotals` | `application/cashClosing/summary.ts:34` | `entries: CashClosingEntryExtended[], extras: SangriaSuprimento[]` | `TotalsData` | Calcula `totalEntradas`, `totalSaidas`, `saldoAtual` e `totalExpected = saldoAtual + suprimentos - sangrias`. | 🟢 CONFIRMADO |
| `computeDaySummary` | `application/cashClosing/summary.ts:79` | `{ filteredEntries, extras, comandas, appointments, ... }` | `DaySummaryResult` | Consolida totais, breakdown por método de pagamento, resumo da agenda, timeline cronológica, auditoria diária e fechamento por barbeiro. | 🟢 CONFIRMADO |
| `openCashRegister` | `application/cashClosing/operations.ts:27` | `params: OpenCashParams` | `Promise<void>` | Cria/atualiza registro `cash_closings` com status `'draft'` e grava evento `'opening'` em `cash_closing_events`. | 🟢 CONFIRMADO |
| `closeCashRegister` | `application/cashClosing/operations.ts:67` | `params: CloseCashParams` | `Promise<void>` | Persiste sangrias/suprimentos como `transactions`, marca `cash_closings` como `'confirmed'`, registra evento `'closing'` e publica `CashClosingCompleted`. | 🟢 CONFIRMADO |
| `closeBarberCash` | `application/cashClosing/operations.ts:150` | `params: CloseBarberCashParams` | `Promise<void>` | Fecha caixa individual (`closed` ou `discrepancy` se `\|cashDifference\| > 0.01`), atualiza contador do dia e grava evento `'barber_closing'`. | 🟢 CONFIRMADO |
| `validateCashClose` | `components/financial/cashCloseUtils.ts:233` | `totalExpected: number, totalReceived: number` | `CashCloseValidation` | Compara esperado vs contado considerando válido quando `\|difference\| <= 0.01`. | 🟢 CONFIRMADO |
| `buildBarberSummaries` | `components/financial/cashCloseUtils.ts:286` | `comandas: ComandaDetail[], staffMap` | `BarberSummary[]` | Agrupa liquidação por barbeiro (com rateio proporcional por item em comandas compartilhadas) separando `totalReceived` (liquidado) de `pendingTotal` (fiado). | 🟢 CONFIRMADO |
| `reverseFinancialTransaction` | `src/lib/finance/reversal.ts:60` | `input: ReverseFinancialTransactionInput` | `Promise<ReverseFinancialTransactionResult>` | Executa RPC `finance_reverse_transaction` (append-only, timeout 30s, validação opcional de PIN) e publica `CheckoutReverted` com cálculo H2-8 da comissão original. | 🟢 CONFIRMADO |
| `resolveTenantBusinessRules` | `src/lib/finance/businessRules.ts:86` | `raw?, fallbackRefundMethod?` | `TenantBusinessRules` | Sanitiza e resolve políticas financeiras do tenant com fallback seguro (`DEFAULT_TENANT_BUSINESS_RULES`). | 🟢 CONFIRMADO |
| `parseBankStatementFile` | `domain/expenses/bankReconciliation.ts:313` | `filename: string, content: string` | `ParsedBankStatementResult` | Detecta OFX (`<OFX>`/`<STMTTRN>`) ou CSV, extrai débitos normalizados em BRL e gera `externalKey` determinística (FNV-1a / `FITID`). | 🟢 CONFIRMADO |
| `matchBankEntriesToPayables` | `domain/expenses/bankReconciliation.ts:343` | `entries, pendingPayables, alreadyReconciledKeys` | `ReconciliationItem[]` | Casa saídas bancárias com contas a pagar pendentes dentro de `±0.01` BRL e `±3` dias com pontuação por proximidade de data e similaridade de tokens. | 🟢 CONFIRMADO |
| `mark_comanda_as_fiado` | `supabase/migrations/20261110195000_finance_ecosystem_fiado_and_wallets.sql:110` | `p_tenant_id, p_comanda_id, p_due_date, p_note` | `JSONB` | Valida vínculo de cliente + lock transacional (`pg_advisory_xact_lock` + `FOR UPDATE`) e marca `is_fiado = true`. | 🟢 CONFIRMADO |

#### Condicionais e Tratamento de Erros (`🟢 CONFIRMADO`)
- **Separação rígida ADR-001 (`application/cashClosing/summary.ts:6-10`):** O fechamento de caixa calcula *Settlement* (repasse financeiro efetivo ajustado por descontos, adiantamentos, fiado retido e estornos) e intencionalmente **não** reutiliza o motor teórico de `domain/commission/`.
- **Segregação Fiado × Base de Repasse (`components/financial/cashCloseUtils.ts:74-84, 276-284, 339-355`):** Valores ainda não liquidados (`pendingAmount` / fiado) ficam retidos em `pendingTotal` e não compõem `totalReceived` (única base efetiva de liquidação).
- **Lock de conciliação/fiado no banco (`20261110195000_finance_ecosystem_fiado_and_wallets.sql:149-169`):** `mark_comanda_as_fiado` exige status `open` ou `blocked`, exige `client_id` preenchido e serializa concorrência via advisory lock por comanda.
- **Publicação H2-8 em estorno (`src/lib/finance/reversal.ts:131-200+`):** `reverseFinancialTransaction` verifica explicitamente `{ data, error }` ao ler `transactions`, `comandas`, `comanda_items` e `service_execution_participants` (usando `.select('*')` por compatibilidade staging/PROD) para calcular a comissão proporcional estornada no evento `CheckoutReverted`.

### 4.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Equação Canônica do Caixa (`application/cashClosing/summary.ts:38-65`):**
   - `saldoAtual = totalEntradas - totalSaidas`
   - `totalExpected = saldoAtual + totalExtrasSuprimento - totalExtrasSangria`
   - Discrepância zerada quando `|countedCash - totalExpected| <= 0.01` (`validateCashClose`); fechamento individual de barbeiro marca `'discrepancy'` acima desse limiar (`operations.ts:158-160`).
2. **Rateio de Comandas Compartilhadas no Fechamento (`components/financial/cashCloseUtils.ts:315-343`):**
   - Se os itens possuem múltiplos `staffId`, cada item contribui com fração `itemShare = cmd.total > 0 ? itemValue / cmd.total : 1` sobre `paidAmount` e `pendingAmount`.
3. **Motor de Conciliação Bancária (`domain/expenses/bankReconciliation.ts:35-399`):**
   - Ignora créditos e valida débitos; gera chave determinística `fnv1a` (`format-data-centavos-hash-ocorrencia`) quando `FITID` não existe no OFX.
   - Tolerâncias: `AMOUNT_TOLERANCE = 0.01` BRL e `DATE_WINDOW_DAYS = 3` dias.
   - Score de ranqueamento: `(3 - dateDiffDays) * 10 + tokenSimilarity(description, payable.name) * 20` (tokens `>= 3` caracteres). Confiança `'high'` quando `dateDiffDays <= 1` ou candidato único dentro dos 3 dias.
4. **Central de Regras Financeiras (`src/lib/finance/businessRules.ts:36-52`):**
   - Controla política de comissão em pagamento parcial (`'proportional_cash'` padrão vs `'only_on_full_settlement'`), base de desconto (`'net_after_discount'` vs `'respect_discount_bearer'`), gate de pagamento parcial (`'reception_and_management'`), virada do dia (`'auto_pending_payment'`, vencimento fiado padrão `15` dias), política para cliente em atraso (`'warn' | 'block_with_pin' | 'off'`) e regras de PIN gerencial (`refund: true`, `zero_close: true`, `discount_above_pct: 20`).

### 4.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Tolerância de conferência física (`components/financial/cashCloseUtils.ts:238`):** `0.01` BRL.
- **Tolerâncias de conciliação bancária (`domain/expenses/bankReconciliation.ts:35-36`):** `AMOUNT_TOLERANCE = 0.01`, `DATE_WINDOW_DAYS = 3`.
- **Timeout RPC de estorno (`src/lib/finance/reversal.ts:8`):** `REVERSAL_TIMEOUT_MS = 30000` ms.
- **Defaults `TenantBusinessRules` (`src/lib/finance/businessRules.ts:36-52`):** `default_product_commission_rate: 0`, `default_fiado_due_days: 15`, `discount_above_pct: 20`, `allow_split_payment: true`, `require_client_for_partial_or_fiado: true`.

---

## Módulo 5 — `commissions-payroll-goals` (`high`)

- **Escopo:** Motor teórico de comissões (`domain/commission/`, **canônicos imutáveis D8** + `shared/numbers/normalize.ts`), normalização de execução compartilhada (`primary`/`assistant`/`co_executor`), reconciliação contábil do livro-razão (`settledCommission.ts` — C1 estornos e C2 granularidade por item), folha de pagamento e repasses periódicos (`PayoutService` / `ADR-030`), máquina de estados de liquidação (`draft` → `approved` → `paid`), vales FIFO com corte estrito (`consumeAdvancesFifo`) e avaliação progressiva de metas de produtos (`ADR-052`).
- **Diretórios/Caminhos:** `domain/commission/{calculate,participants,types,format,commissionRecordRepository,commissionRecordTypes}.ts`, `shared/numbers/normalize.ts`, `application/commission.ts`, `application/payout/payoutService.ts`, `domain/payout/{advanceDeduction,money,payoutRepository,settledCommission,settlementStateMachine,types}.ts`, `domain/goals/{goalsHelpers,staffGoalsRepository}.ts`, `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository,types}.ts`, `domain/tenantGoals/repository.ts`, `pages/{Commissions,Payroll,Goals}.tsx`, `src/modules/commissions/barberStatementService.ts`.

### 5.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `normalizePercentage` | `shared/numbers/normalize.ts:18` | `value: number \| null \| undefined` | `number` | Canônico D8: aceita fração decimal (`<= 1`) ou percentual (`> 1` → divide por `100`), protegendo contra `NaN`/`Infinity`. | 🟢 CONFIRMADO |
| `resolveFinancialBase` | `domain/commission/calculate.ts:129` | `input: FinancialBaseInput` | `FinancialBaseResult` | Canônico D8: calcula `grossValue`, aplica desconto, limita ao `paidAmount` (`receivedValue = min(netValue, effectivePaid)`) e detecta `zeroReason`. | 🟢 CONFIRMADO |
| `detectZeroReason` | `domain/commission/calculate.ts:65` | `unitPrice, grossValue, paidAmount, discount, membershipCreditEffect` | `ZeroCommissionReason \| null` | Classifica motivo auditável para comissão zero (`clube_do_chefe`, `desconto_integral`, `cortesia`, `comanda_nao_paga`, `outro`). | 🟢 CONFIRMADO |
| `calculateCommissionReversal` | `domain/commission/calculate.ts:101` | `originalCommission, reversedAmount, originalReceivedValue` | `number` | Calcula estorno proporcional de comissão limitado a 100% (`min(1, reversedAmount / originalReceivedValue)`). | 🟢 CONFIRMADO |
| `calculateCommissionValue` | `domain/commission/calculate.ts:222` | `receivedValue, participant, commissionRate` | `number` | Calcula comissão de um participante (`fixed` capado em `receivedValue` vs `percentage`) se `affects_commission === true`. | 🟢 CONFIRMADO |
| `getEffectiveItemRate` | `domain/commission/calculate.ts:302` | `staff: StaffRoleLike, item?: CommissionItemLike \| null` | `number` | Seleciona `product_commission_rate` para produtos ou `commission_rate` para serviços se `isEligibleForCommissionItem`. | 🟢 CONFIRMADO |
| `normalizeCommissionParticipants` | `domain/commission/participants.ts:141` | `item, comanda, rawParticipants, itemValue, staffById` | `{ participants, isShared, primaryStaffId }` | Canônico D8: normaliza participantes solo ou compartilhados e infere `primary` faltante sem jamais promover staff não comissionável. | 🟢 CONFIRMADO |
| `reconcileSettledCommissionsToPeriodRows` | `domain/payout/settledCommission.ts:67` | `input: ReconcileSettledCommissionsInput` | `ReconciledPeriodRow[]` | Expurga registros `reversed`/`reversal` (C1), agrega múltiplos itens por comanda (C2) e desconta reversões órfãs como débito. | 🟢 CONFIRMADO |
| `consumeAdvancesFifo` | `domain/payout/advanceDeduction.ts:38` | `advances: readonly MinimalAdvance[], base: number` | `AdvanceDeductionResult` | Ordena por `issuedAt` e deduz vales integrais em FIFO com parada estrita no primeiro vale que exceder a margem. | 🟢 CONFIRMADO |
| `assertTransition` | `domain/payout/settlementStateMachine.ts:60` | `from: SettlementStatus, transition: SettlementTransition` | `void` | Valida máquina de estados finita (`paid` e `cancelled` terminais); `requiresUnlink` libera vales apenas em cancelamento de `draft`/`approved`. | 🟢 CONFIRMADO |
| `PayoutService.computeSettlement` | `application/payout/payoutService.ts:72` | `params: ComputeSettlementParams` | `Promise<SettlementComputation>` | Consolida parcelas em regime de caixa (`comanda_payments`), soma com `roundCents` + `sumCents`, deduz vales FIFO e apura `netPayout`. | 🟢 CONFIRMADO |
| `evaluateProductGoalTiers` | `domain/productGoals/evaluateProductGoalTiers.ts:28` | `{ soldAmount, baseGoalAmount, tiers }` | `ProductGoalEvaluationResult` | Avalia faixas progressivas não-cumulativas de meta de produtos e calcula bônus (`fixed_brl` ou percentual sobre `soldAmount` / `tier_target`). | 🟢 CONFIRMADO |

#### Condicionais, Invariantes e Tratamento de Erros (`🟢 CONFIRMADO`)
- **Imutabilidade D8 (Amendment-04):** `domain/commission/{calculate,participants,types}.ts` e `shared/numbers/normalize.ts` são canônicos protegidos pelo `npm run d8:verify`; qualquer alteração exige validação cruzada com o worker Edge (`tests/d8/`).
- **Identidade do profissional (`domain/payout/types.ts:6-9`):** O domínio de repasse referencia exclusivamente `staff_id` (`public.staff`), nunca `profiles.id` (identidade de login).
- **Imutabilidade de acerto pago (`domain/payout/settlementStateMachine.ts:7-18, 42-54`):** Estado `paid` é terminal tanto no domínio (`SettlementTransitionError`) quanto na RPC `cancel_payout_settlement`; impedir transição `paid → cancelled` previne devolução indevida de vales ao status `pending`.
- **Proteção contra estouro de `chk_advances_not_over_gross` (`domain/payout/advanceDeduction.ts:7-22`):** Vale que não caiba integralmente na margem restante interrompe imediatamente o consumo FIFO (`stopped = true`) — garantindo zero dedução parcial sem suporte de schema.
- **Arredondamento antes da soma (`application/payout/payoutService.ts:89-103`):** Cada parcela passa por `roundCents` antes de `sumCents` para satisfazer exatamente o `CHECK (net_payout = gross_commission - advances_deducted + bonuses_added)` no PostgreSQL.

### 5.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Comissão Efetivamente Recebida (`FIX-001`, `domain/commission/calculate.ts:13-17, 129-155`):**
   - `grossValue = resolveCommissionBase(item).value * quantity`
   - `netValue = max(0, grossValue - min(discount, grossValue))`
   - `receivedValue = min(netValue, paidAmount)` → créditos Clube (`unit_price = 0`) resultam em `receivedValue = 0` e comissão zerada.
2. **Elegibilidade de Papel (`domain/commission/calculate.ts:248-256, 277-287, 317-321`):**
   - `barber` e `seller` são sempre comissionáveis (default `50%` quando não definido); `manager` só recebe comissão de serviço se `commission_rate > 0` e só recebe comissão de produto se `product_commission_rate > 0`.
3. **Inferência de Primary em Execução Compartilhada (`domain/commission/participants.ts:72-134`):**
   - Se a soma de `payout` dos participantes salvos deixar saldo `remaining > 0.01`, tenta preencher o `primary` com `fallbackStaffId` (ou primeiro elegível em legado), abortando se o candidato não for comissionável.
4. **Ciclo de Estados de Vales e Repasses (`domain/payout/types.ts:45-57`, `settlementStateMachine.ts:29-35`):**
   - Estado do vale é derivado (append-only): `pending` (`settlementId === null && reversedAt === null`), `settled` (`settlementId !== null && reversedAt === null`), `reversed` (`reversedAt !== null`).
   - Transições do acerto: `draft` → `approve | markAsPaid | cancel`; `approved` → `markAsPaid | cancel`; `paid`/`cancelled` → `[]`.
5. **Regime de Caixa Puro no Repasse (`application/payout/payoutService.ts:8-11, 76-123`):**
   - Baseado exclusivamente em `comanda_payments.created_at` dentro do período (sem depender de `appointments.attended_at`), priorizando `commission_value` já reconciliado do livro-razão (`D7/D8/C1/C2`) quando disponível.
6. **Faixas Progressivas Não-Cumulativas de Metas de Produtos (`domain/productGoals/evaluateProductGoalTiers.ts:25-101`):**
   - Converte limiares percentuais (`(baseGoalAmount * thresholdValue) / 100`) ou em BRL, ordena crescente e aplica apenas a maior faixa atingida (`soldAmount >= effectiveThresholdBrl`).

### 5.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Diferenciação explícita (ADR-001):** `domain/commission/` responde "quanto o profissional produziu/gerou teoricamente"; `application/cashClosing/` apura o repasse líquido em caixa considerando adiantamentos e fiado; `application/payout/` consolida o pagamento periódico em regime de caixa com abatimento FIFO de vales.
- **Limiar de saldo restante na inferência de participante (`domain/commission/participants.ts:91`):** `remaining <= 0.01`.
- **Alíquota default para barbeiro/vendedor (`domain/commission/calculate.ts:319`):** `0.5` (`50%`); gestor: `0`.
- **Frequências suportadas de repasse (`domain/payout/types.ts:12-25`):** `'daily' | 'weekly' | 'biweekly' | 'monthly'` (`payoutWeekday` ISO 1..7; `payoutMonthDay` com clamp ao último dia do mês).

---

## Módulo 6 — `clients-crm-club-loyalty` (`high`)

- **Escopo:** Cadastro e CRM de clientes (`domain/client/`), vínculo hierárquico de dependentes familiares com herança de telefone (`parent_client_id`, `fn_clients_guard_and_sync_dependent`), carteira do cliente com saldo pré-pago e limite de fiado (`walletEngine.ts`), assinaturas, recebíveis e créditos por serviço do **Club dos Chefes** (`domain/chefClub/`, `application/chefClub/`), cupons/vouchers promocionais (`src/lib/vouchers/`) e motor preditivo **Smart Return / RFM** (`src/modules/smartReturn/`).
- **Diretórios/Caminhos:** `domain/client/`, `domain/clientWallet/`, `domain/chefClub/`, `application/chefClub/`, `domain/promotion/repository.ts`, `src/lib/vouchers/`, `src/lib/supabase/chefClub.ts`, `src/modules/{club,smartReturn}/`, `src/utils/{chefClubCredits,clientFamilySearch,clientProfile,clientReengagement}.ts`, `pages/{Clients,ClientAccount,ChefClubPlans,ChefClubSubscriptions,ChefClubSubscriptionNew,ChefClubSubscriptionDetail,ChefClubReceivables,Promotions,SmartReturn}.tsx`, `supabase/migrations/`.

### 6.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `checkClientCreditEligibility` | `domain/chefClub/clientCreditCheck.ts:40` | `tenantId: string, clientId: string, comandaItems?: ComandaItemCheckInput[]` | `Promise<ClientCreditEligibility>` | Verifica assinatura ativa do cliente (ou fallback para `parent_client_id`), saldo em `customer_credits` e se serviços da comanda são 100% cobertos (produtos impedem cobertura integral). | 🟢 CONFIRMADO |
| `normalizePlanServiceCredits` | `domain/chefClub/credits.ts:48` | `value: unknown, fallbackTotal?: number` | `ServiceCreditsEntry[]` | Normaliza formatos legado (inteiro geral) ou mapa/array por `service_id` de créditos do plano. | 🟢 CONFIRMADO |
| `normalizeCreditBalances` | `domain/chefClub/credits.ts:120` | `value: unknown, fallbackAvailable?, fallbackUsed?` | `ServiceBalanceEntry[]` | Normaliza `service_balance_map` (`available` e `used` por serviço) da assinatura. | 🟢 CONFIRMADO |
| `isCycleActive` / `daysRemainingInCycle` | `domain/chefClub/cycle.ts:33, 53` | `cycleStart/cycleEnd: string \| null` | `boolean` / `number \| null` | Avalia janela ativa do ciclo (`null` = ciclo aberto) e dias restantes em `ceil`. | 🟢 CONFIRMADO |
| `validateChargeToAccount` | `domain/clientWallet/walletEngine.ts:25` | `wallet: ClientWallet \| null \| undefined, amountToCharge: number` | `ChargeToAccountValidation` | Valida consumo na conta do cliente combinando saldo pré-pago positivo e `credit_limit` autorizado pelo gestor. | 🟢 CONFIRMADO |
| `calculateNewBalance` | `domain/clientWallet/walletEngine.ts:90` | `currentBalance, type: WalletTransactionType, amount` | `number` | Aplica débito/depósito/liquidação/ajuste arredondando em 2 casas decimais. | 🟢 CONFIRMADO |
| `validateVoucherByCode` | `src/lib/vouchers/index.ts:213` | `{ tenantId, code, customerId?, subtotal }` | `Promise<ValidateVoucherResult>` | Valida código case-insensitive, expiração, exclusividade por cliente, limite `max_uses`, calcula desconto e resolve `discount_bearer`. | 🟢 CONFIRMADO |
| `markCustomerVoucherUsed` | `src/lib/vouchers/index.ts:168` | `{ tenantId, voucherId, usedByUserId?, usedComandaId? }` | `Promise<CustomerVoucher>` | Marca voucher como `'used'` condicionalmente (`status = 'available'`) vinculando `used_comanda_id`. | 🟢 CONFIRMADO |
| `determineInactivityStatus` | `src/modules/smartReturn/smartReturnService.ts:44` | `days: number` | `{ status, label }` | Classifica recência em 4 faixas (`up_to_date`, `attention`, `risk`, `inactive`). | 🟢 CONFIRMADO |
| `determineRfmSegment` | `src/modules/smartReturn/smartReturnService.ts:60` | `days: number, visits: number, spent: number` | `{ segment, label }` | Segmenta base em `champion`, `loyal`, `promising`, `at_risk` ou `hibernating`. | 🟢 CONFIRMADO |
| `fetchSmartReturnData` | `src/modules/smartReturn/smartReturnService.ts:84` | `params: FetchSmartReturnParams` | `Promise<SmartReturnData>` | Consulta em paralelo clientes ativos, atendimentos, comandas liquidadas, agendamentos futuros e assinaturas do Clube. | 🟢 CONFIRMADO |
| `fn_clients_guard_and_sync_dependent` | `supabase/migrations/20261119190000_clients_parent_dependent_relationship.sql:49` | *Trigger BEFORE INSERT/UPDATE em `clients`* | `TRIGGER` | Bloqueia auto-referência, cross-tenant e profundidade > 1 nível em dependentes familiares; sincroniza `phone` e `is_shared_phone`. | 🟢 CONFIRMADO |

#### Condicionais e Tratamento de Erros (`🟢 CONFIRMADO`)
- **Herança de Clube para dependentes (`domain/chefClub/clientCreditCheck.ts:77-108`):** Quando `clientId` não possui assinatura própria ativa, consulta `clients.parent_client_id`; se o titular possuir assinatura ativa no mesmo `tenant_id`, herda `subscriptionId` (`isInheritedFromParent = true`).
- **Trava de 1 nível familiar no banco (`20261119190000_clients_parent_dependent_relationship.sql:61-106`):** Impede dependente de dependente (`dependent_max_depth_exceeded`), responsável com dependentes virar dependente (`parent_with_dependents_cannot_be_dependent`), auto-vínculo e vínculo entre tenants distintos.
- **Produtos vs créditos do Clube (`domain/chefClub/clientCreditCheck.ts:144-152`):** Presença de qualquer `product_id` na comanda impede `isFullyCoveredByCredits = true` (produtos físicos nunca são cobertos por crédito de assinatura).
- **Graceful handling de vouchers ausentes (`src/lib/vouchers/index.ts:12-24, 236-240`):** Códigos SQL `42P01`, `42703`, `PGRST204`, `PGRST205` são traduzidos para erro tipado amigável caso a tabela `customer_vouchers` não esteja disponível.

### 6.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Validação de Limite na Carteira / Fiado (`domain/clientWallet/walletEngine.ts:33-85`):**
   - `availableLimit = currentBalance >= 0 ? currentBalance + creditLimit : creditLimit + currentBalance`.
   - Se `currentBalance >= amountToCharge`, permite consumo imediato (pré-pago) mesmo com `credit_limit = 0`; caso contrário exige `creditLimit > 0` e `availableLimit >= amountToCharge`.
2. **Cálculo de Desconto por Voucher (`src/lib/vouchers/index.ts:264-279`):**
   - `discount_fixed`: `min(subtotal, discount_amount)`.
   - `discount_percentage`: `min(subtotal, (subtotal * discount_percentage) / 100)`.
   - `free_service`: `subtotal` (desconto integral). Portador padrão `'split'`.
3. **Régua de Inatividade e Matriz RFM (`src/modules/smartReturn/smartReturnService.ts:44-82`):**
   - Inatividade: `< 20` dias → `up_to_date`; `20..35` → `attention`; `36..60` → `risk`; `> 60` → `inactive`.
   - RFM: `visits >= 4 && spent >= 200` → `champion` (se `days <= 35`) ou `at_risk`; `visits >= 2 && days <= 35` → `loyal`; `visits <= 2 && days <= 20` → `promising`; `days > 60` → `hibernating`; restante → `at_risk`.

### 6.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Limiares RFM (`smartReturnService.ts:47-81`):** `20`, `35`, `60` dias; VIP requer `>= 4` visitas e `>= R$ 200` gastos.
- **Portador padrão de voucher (`src/lib/vouchers/index.ts:106, 273`):** `discount_bearer = 'split'`, `max_uses = 1`.
- **Fuso de recorte de "hoje" no Smart Return (`smartReturnService.ts:113`):** `-03:00` (`${formatLocalYMD(now)}T00:00:00-03:00`).

---

## Módulo 7 — `catalog-stock-kiosk` (`high`)

- **Escopo:** Catálogo de serviços e categorias (`domain/service/repository.ts`, `domain/categories/repository.ts`), gestão **Estoque 360** com segregação de finalidade (`sale` | `internal_use` | `both`), combos promocionais, custo médio ponderado, retirada de bancada, conferência física de inventário protegida por PIN do gestor (`validate_audit_pin`), baixa transacional de venda por comanda via RPC (`apply_inventory_sale_for_comanda`), fornecedores e módulo **Kiosk (Totem + QR Code)** com sessões anônimas/locais, modo ambiente (screensaver) e auto-reset configurável.
- **Diretórios/Caminhos:** `domain/stock/{stockEngine,stockRepository,types}.ts`, `domain/service/repository.ts`, `domain/categories/repository.ts`, `domain/kiosk/repository.ts`, `hooks/useProductsController.ts`, `components/products/`, `pages/{Products,Services,Categories,Suppliers,KioskAdmin}.tsx`, `pages/kiosk/{KioskPage,KioskClientPage,KioskThemeProvider,components/}.tsx`, `src/lib/catalog/display.ts`, `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql`.

### 7.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `calculateWeightedAverageCost` | `domain/stock/stockEngine.ts:22` | `currentQuantity, currentCost, newQuantity, newCost` | `number` | Calcula custo médio ponderado na entrada de compra, arredondando com `roundToDecimals` (2 casas). | 🟢 CONFIRMADO |
| `calculateInventoryDiscrepancy` | `domain/stock/stockEngine.ts:54` | `systemQuantity, countedQuantity, unitCost` | `{ difference, divergenceValue }` | Apura sobra (`> 0`) ou falta física (`< 0`) e impacto financeiro em custo unitário. | 🟢 CONFIRMADO |
| `filterStockByTab` | `domain/stock/stockEngine.ts:87` | `products: ProductStockItem[], tab` | `ProductStockItem[]` | Segrega ativos entre `'sale'`, `'internal_use'`, `'combos'` e `'audit'` (exclui combos das abas unitárias). | 🟢 CONFIRMADO |
| `calculateComboCostAndPrice` | `domain/stock/stockEngine.ts:117` | `comboItems: ComboComponent[], allProducts` | `{ totalCost, suggestedPrice }` | Agrega custo total e preço sugerido a partir dos componentes do combo. | 🟢 CONFIRMADO |
| `StockRepository.listProducts` | `domain/stock/stockRepository.ts:184` | `tenantId: string` | `Promise<ProductStockItem[]>` | Consulta `products` no Supabase com cache em memória e fallback para `localStorage` (`smg.stock360.<tenant>`). | 🟢 CONFIRMADO |
| `StockRepository.validateManagerPin` | `domain/stock/stockRepository.ts:506` | `tenantId: string, pin: string` | `Promise<boolean>` | Normaliza PIN de auditoria (`isAuditPinFormatValid`) e chama RPC `validate_audit_pin` em produção. | 🟢 CONFIRMADO |
| `StockRepository.adjustInventoryWithPin` | `domain/stock/stockRepository.ts:534` | `input: InventoryAdjustmentBatchInput` | `Promise<InventoryAdjustmentResult>` | Exige PIN válido antes de aplicar contagem física e registrar `StockMovement` do tipo `'inventory_adjustment'`. | 🟢 CONFIRMADO |
| `KioskRepositoryImpl.getTotemQrAddon` | `domain/kiosk/repository.ts:150` | `tenantId: string` | `Promise<KioskAddonRecord \| null>` | Lê configuração do add-on `'TOTEM_QR'` em `tenant_addons` (tema, `max_devices`, imagens e timeout). | 🟢 CONFIRMADO |
| `KioskInner.resetToHome` | `pages/kiosk/KioskPage.tsx:42` | *(sem parâmetros)* | `void` | Limpa cliente identificado, `sessionId` e timer retornando o totem para a tela inicial. | 🟢 CONFIRMADO |
| `CategoriesRepositoryImpl.listByTenant` | `domain/categories/repository.ts:49` | `tenantId: string` | `Promise<CategoryRecord[]>` | Substituiu `localStorage` por tabela `categories` isolada por `tenant_id` (`Issue #382`). | 🟢 CONFIRMADO |
| `apply_inventory_sale_for_comanda` | `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73` | `p_tenant_id, p_comanda_id, p_source_idempotency_key, p_created_by_user_id` | `JSONB` | Debita estoque de produtos vendidos na comanda com lock pessimista `FOR UPDATE`, chave de idempotência e bloqueio estrito de saldo negativo. | 🟢 CONFIRMADO |

#### Condicionais, Segurança e Persistência (`🟢 CONFIRMADO`)
- **Proteção contra estoque negativo e idempotência na venda (`20260602031543...sql:151-208`):** `apply_inventory_sale_for_comanda` bloqueia a comanda e cada produto com `FOR UPDATE`, gera chave determinística `inventory-sale-comanda:<tenant_id>:<comanda_id>:<product_id>`, aborta se a quantidade for `<= 0` ou se `stock_quantity < item.quantity`, e dispara `check_minimum_stock()` após cada baixa.
- **Autenticação estrita no caller da RPC de venda (`20260602031543...sql:95-109`):** Exige `auth.uid()` não nulo e `p_created_by_user_id IS NOT DISTINCT FROM auth.uid()`.
- **Hibridismo de persistência no `StockRepository` (`domain/stock/stockRepository.ts:22-35, 184-328, 534-596`):** Operações de catálogo (`listProducts`, `createProduct`, `updateProduct`) acessam a tabela `products` com cache local; já `adjustInventoryWithPin` e `listStockMovements` operam hoje em memória/`localStorage` no repositório client-side, enquanto a venda oficial usa o ledger SQL `inventory_movements`.

### 7.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Custo Médio Ponderado (`domain/stock/stockEngine.ts:22-46`):**
   - Quando `currentQuantity <= 0`, adota `newCost` diretamente; caso contrário calcula `(currentQuantity * currentCost + newQuantity * newCost) / (currentQuantity + newQuantity)` arredondado em 2 casas decimais.
2. **Alerta de Estoque Mínimo (`domain/stock/stockEngine.ts:75-78`):**
   - `isStockLow`: ativo quando `minimum_stock > 0 && stock_quantity <= minimum_stock`.
3. **Máquina de Estados e Temporizadores do Kiosk (`pages/kiosk/KioskPage.tsx:27-117`):**
   - Views: `'home' | 'identify' | 'schedule' | 'barber_feedback' | 'shop_feedback'`.
   - Em `'home'`, após `15s` de inatividade entra em modo ambiente (`showAmbient = true`), rotacionando imagens a cada `8s`.
   - Em qualquer view ativa, dispara contagem regressiva (`timeout` segundos configurados no add-on `TOTEM_QR`), reiniciada a cada interação (`handleActivity`), chamando `resetToHome()` ao zerar.

### 7.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Chave de cache local Estoque 360 (`domain/stock/stockRepository.ts:38`):** `smg.stock360.<tenantId>`.
- **Add-on do Totem (`domain/kiosk/repository.ts:154`):** `addon_key = 'TOTEM_QR'` em `tenant_addons`.
- **Timers do Kiosk (`pages/kiosk/KioskPage.tsx:66, 82`):** `15000ms` para iniciar screensaver em `'home'`; `8000ms` por slide ambiente.

---

## Módulo 8 — `bi-performance-ai-intelligence` (`high`)

- **Escopo:** Cockpit de Business Intelligence (`biCockpitService.ts` + `biAnalyticsHelpers.ts`), módulo de Performance e comparativo de períodos (`snapshot.ts`), Relatórios e Comparação Externa (conciliação de planilhas/WhatsApp em `externalComparison.ts`), Exportação XLSX server-side (`supabase/functions/import-export/` com ExcelJS e isolamento multi-tenant), Dashboard executivo (`src/modules/dashboard/`) e Inteligência Artificial / Copiloto Estratégico sobre Gemini (`ai-analyst` e `gemini-assistant` Edge Functions + `aiAnalystService.ts`).
- **Diretórios/Caminhos:** `src/modules/{bi,performance,intelligence,reports,dashboard}/`, `domain/reports/externalComparison.ts`, `services/{biService,aiAnalystService,geminiService}.ts`, `hooks/useStrategicDashboard.ts`, `src/lib/export/excelExportService.ts`, `pages/{Dashboard,StrategicDashboard,Performance,Reports}.tsx`, `supabase/functions/{ai-analyst,gemini-assistant,import-export}/index.ts`.

### 8.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `fetchBiCockpitData` | `src/modules/bi/biCockpitService.ts` (`export`, lines 420–581) | *(tenant/period input)* | `Promise<BiCockpitData>` | Consolida regime de caixa (`computeCashBasisFinancials`), timeline temporal, composição de receita, metas mensais run-rate e radar normalizado (`0..100`) dos 4 principais barbeiros produtivos. | 🟢 CONFIRMADO |
| `resolveWindow` / `resolvePreviousWindow` | `src/modules/performance/snapshot.ts:80, 100` | `dateFrom, dateTo` / `window` | `ResolvedWindow \| null` | Gera janelas contíguas em `-03:00` (`day` se `<= 31d`, senão `week`); mês cheio compara com mês calendário anterior completo. | 🟢 CONFIRMADO |
| `dateKeyInSaoPaulo` | `src/modules/performance/snapshot.ts:139` | `value?: string \| null` | `string \| null` | Converte timestamps para `YYYY-MM-DD` em `'America/Sao_Paulo'`, evitando deslocamento de dia por UTC. | 🟢 CONFIRMADO |
| `normalizeAiAnalystResponse` | `src/modules/intelligence/aiAnalystService.ts:59` | `payload: unknown` | `AiAnalystResponse` | Valida e limita o diagnóstico semanal a até `3` cards não vazios (`info \| warning \| critical \| positive`). | 🟢 CONFIRMADO |
| `normalizeStrategyCopilotResponse` | `src/modules/intelligence/aiAnalystService.ts:93` | `payload: unknown` | `StrategyCopilotResponse` | Normaliza plano do Copiloto IA (máximo `6` steps, `headline`, `readyMessage` e `kpiToTrack`). | 🟢 CONFIRMADO |
| `ai-analyst` (`serve`) | `supabase/functions/ai-analyst/index.ts:90` | `POST Request` (`daily_diagnosis` \| `strategy_copilot`) | `Response JSON` | Autentica JWT + checa role (`owner`/`manager`/`superadmin`/`admin`), aplica cache diário/cold-start ou rate-limit (`20`/dia) antes de invocar Gemini com `responseSchema`. | 🟢 CONFIRMADO |
| `gemini-assistant` (`Deno.serve`) | `supabase/functions/gemini-assistant/index.ts:27` | `POST Request` (`insights` \| `support`) | `Response JSON` | Proxy autenticado por JWT para o Gemini, com rate-limit diário de `20` consultas/tenant via `ai_usage_logs` e adaptação de vocabulário por `appSlug`. | 🟢 CONFIRMADO |
| `import-export` (`Deno.serve`) | `supabase/functions/import-export/index.ts:44` | `POST ExcelExportRequest` | `.xlsx Response` | Valida JWT + perfil `'active'`, força `tenant_id` do usuário (exceto superadmin) e gera planilha via ExcelJS. | 🟢 CONFIRMADO |

#### Condicionais e Blindagens (`🟢 CONFIRMADO`)
- **Zero alucinação matemática na IA (`supabase/functions/ai-analyst/index.ts:6-12, 198-222, 345-410`):** Tanto o diagnóstico diário quanto o Copiloto Estratégico leem exclusivamente métricas determinísticas retornadas pela RPC `get_tenant_weekly_metrics(p_tenant_id)` — o prompt proíbe explicitamente inventar percentuais ou valores ausentes do JSON.
- **Cache diário e Cold Start custo zero (`supabase/functions/ai-analyst/index.ts:315-393`):**
  1. Se existir registro em `ai_insights` para `(tenant_id, reference_date)` (data em `America/Sao_Paulo`), retorna cache com `0` tokens e grava `ai_usage_logs(status='cache_hit')`.
  2. Se `appointment_count === 0` nos últimos 7 dias, persiste `COLD_START_CARDS` estáticos (`model = 'static-cold-start'`) sem chamar a API do Gemini.
- **Gate de perfil e rate limit (`ai-analyst` & `gemini-assistant`):** `ai-analyst` restringe acesso a roles de gestão/superadmin; ambos limitam chamadas por tenant/dia (`20` em `ai_usage_logs`), retornando HTTP `429` ao exceder.
- **Anti-truncamento e exclusão de retiradas pessoais (`src/modules/performance/snapshot.ts:19`, `biAnalyticsHelpers.ts:87-90`):** `MAX_DISPLAY_RECORDS = 500` sinaliza foto parcial (`truncated`); categorias começando com `'pessoal'` são separadas em `personalExpenses` para não distorcer despesas operacionais no BI.
- **Proteção de exportação (`supabase/functions/import-export/index.ts:103-125`):** Perfis `pending` ou `suspended` recebem HTTP `403`; `tenantId` no payload é ignorado para usuários não-superadmin (usa sempre `profile.tenant_id`).

### 8.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Regime de Caixa e Radar da Equipe no BI (`src/modules/bi/biCockpitService.ts:451-548`):**
   - Metas mensais default caso `tenant_goals` não exista: `revenue_goal = 25000`, `appointments_goal = 350`, `clients_goal = 60`.
   - Radar normaliza cada eixo (`Volume`, `Faturamento`, `Ticket Médio`, `Conclusão`, `Venda Balcão`) em escala `0..100` relativo ao máximo observado entre os 4 primeiros profissionais produtivos (`productiveStaff.slice(0, 4)`).
2. **Comparação Externa (`domain/reports/externalComparison.ts:23-100`):**
   - Suporta delimitadores `'\t'`, `';'`, `','`, `'|'` e formato `'whatsapp'` com tolerância financeira `AMOUNT_TOLERANCE = 0.01`, classificando divergências em `'matched'`, `'value_divergence'`, `'only_in_smg'` e `'only_in_external'`.
3. **Recorte Temporal em `-03:00` (`src/modules/performance/snapshot.ts:65-149`):**
   - Intervalos diários usam exatamente `T00:00:00-03:00` até `T23:59:59.999-03:00` e `resolvePreviousWindow` trata mês calendário completo separadamente de janelas móveis de `N` dias.

### 8.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Modelo Gemini server-side (`ai-analyst/index.ts:23`, `gemini-assistant/index.ts:9`):** `'gemini-3.5-flash-lite'` (`temperature: 0.2` no diagnóstico semanal e `0.35` no copiloto, ambos com `responseMimeType: 'application/json'`).
- **Quotas diárias de IA por tenant:** `COPILOT_DAILY_LIMIT = 20` (`ai_strategy_copilot`) e `ASSISTANT_DAILY_LIMIT = 20` (`gemini_assistant`); diagnóstico semanal (`ai_analyst_weekly`) cacheado 1x por dia.
- **Limite de exibição de Performance (`snapshot.ts:19`):** `MAX_DISPLAY_RECORDS = 500`, `MAX_WINDOW_DAYS = 10_000`.

---

## Módulo 9 — `events-outbox-observability` (`high`)

- **Escopo:** Barramento de Eventos de Domínio (`appEventBus`), Event Store e motor de Replay (`ReplayEngine`), Outbox Transacional persistente em Supabase (`SupabaseOutbox` — canônico D8 com circuit breaker F-02), `FinanceProvider` idempotente (apenas `create_commission_record` e `reverse_commission` habilitados na matriz B3.4-G), **Worker D8 server-side (`worker-dispatcher` Edge Function)** operando via role NOLOGIN `worker_dispatcher` sem `service_role` no data path, e pipeline de Observabilidade com redação PII fail-open (`redact.ts`), métricas, logger e alertas (`pages/Observability.tsx`, `src/lib/observability/`).
- **Diretórios/Caminhos:** `domain/events/{app-bus,bus,envelope,eventStore,memory-bus,registry,replayEngine,serializer,subscriber,types,upcaster}.ts`, `domain/events/subscribers/`, `domain/events/outbox/`, `src/bootstrap/eventInfrastructure.ts`, `src/hooks/useEventInfrastructure.ts`, `src/lib/observability/`, `supabase/functions/worker-dispatcher/{index,calculate,env,jwt}.ts`, `pages/Observability.tsx`, `supabase/migrations/20260827120000_d8_worker_rpc_surface.sql`.

### 9.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `initializeEventInfrastructure` / `disposeEventInfrastructure` | `src/bootstrap/eventInfrastructure.ts` (`useEventInfrastructure.ts:14-22`) | *(singleton global `__soumanager_event_infrastructure__`)* | `void` | Inicializa `SubscriberRegistry` (6 assinantes read-only + `FinanceSubscriber`), `SupabaseOutbox` (polling 5s) e `FinanceProvider` com proteção contra HMR duplicado. | 🟢 CONFIRMADO |
| `SupabaseOutbox.hasActiveSession` | `domain/events/outbox/supabaseOutbox.ts:231` | *(sem parâmetros)* | `Promise<boolean>` | Exige sessão válida antes de qualquer query no outbox (previne `42501` de role `anon`) e respeita janela de backoff do circuit breaker F-02. | 🟢 CONFIRMADO |
| `classifyOutboxAuthFailure` | `domain/events/outbox/supabaseOutbox.ts:134` | `error: OutboxAuthErrorLike \| null \| undefined` | `OutboxAuthFailureKind` | Classifica `401`/`PGRST301` (`unauthenticated`) e `403`/`42501` (`forbidden`) para abrir o circuit breaker (`30s` a `5min`). | 🟢 CONFIRMADO |
| `createFinanceProvider` | `domain/events/outbox/providers/financeProvider.ts:146` | `config: FinanceProviderConfig` | `DispatcherProvider` | Executa handlers registrados com checagem prévia na `IdempotencyStore` persistente e hooks de observabilidade (`ADR-015`). | 🟢 CONFIRMADO |
| `worker-dispatcher` (`runCycle`) | `supabase/functions/worker-dispatcher/index.ts:78` | `url: string, jwt: string, maxTargets: number` | `Promise<CycleReport>` | Executa watchdog (`recover_stale_processing`), consome até `25` itens por ciclo via `claim_next_outbox_item` (`FOR UPDATE SKIP LOCKED`), calcula comissão no Core compartilhado e persiste idempotentemente via RPCs. | 🟢 CONFIRMADO |
| `Deno.serve` (`worker-dispatcher`) | `supabase/functions/worker-dispatcher/index.ts:232` | `POST Request` (`x-worker-secret`) | `Response JSON` | Autentica scheduler via `timingSafeEqual(WORKER_DISPATCH_SECRET)`, emite JWT `worker_dispatcher` com `EDGE_JWT_SECRET`, roda ciclo e grava heartbeat (`upsert_worker_heartbeat`). | 🟢 CONFIRMADO |
| `ReplayEngine` | `domain/events/replayEngine.ts` | `options: ReplayOptions` | `ReplayReport` | Reprocessa eventos cronológicos do `EventStore` em lotes (`100` padrão), com modo `dryRun`, upcasting e deduplicação financeira. | 🟢 CONFIRMADO |
| `redactInternal` / `redactString` | `src/lib/observability/redact.ts:44, 52` | `value: unknown` | `unknown` | Mascara chaves sensíveis (exceto `tenantId`) e padrões inline (JWT, Bearer, e-mail, CPF, telefone BR, tokens em query string) com profundidade máxima `4` (`fail-open`). | 🟢 CONFIRMADO |

#### Condicionais, Segurança e Stop Conditions D8 (`🟢 CONFIRMADO`)
- **Separação de privilégios no Worker D8 (`supabase/functions/worker-dispatcher/index.ts:4-28, 69-76, 246-274`):**
  1. Scheduler externo/pg_cron autentica com `x-worker-secret` (`timingSafeEqual` contra `WORKER_DISPATCH_SECRET`); ausência retorna `503`, mismatch retorna `401`.
  2. O client usado pelo worker envia `publishableKey()` (`apikey`) e JWT assinado por `EDGE_JWT_SECRET` assumindo a role NOLOGIN `worker_dispatcher` — **nunca** `service_role` no data path.
  3. Se `EDGE_JWT_SECRET` não estiver injetado no Edge Runtime, retorna HTTP `503`.
- **Resiliência e Dead Letter (`worker-dispatcher/index.ts:90-213`):**
  - Watchdog `recover_stale_processing` devolve itens presos em `'processing'` há `> 5min` para `'pending'`.
  - Falha por item delega exclusivamente para a RPC `handle_processing_failure`, que aplica backoff exponencial (`retry_next_retry_at`) ou move para `'dead_letter'` (lifecycle controlado pelo SQL D8).
- **Invariante de Correlação PII (`src/lib/observability/redact.ts:13-15, 23-29`):** `tenantId`/`tenant_id` são explicitamente preservados no redactor (UUID não PII) para permitir correlação multi-tenant nos logs sem vazar credenciais ou dados pessoais.
- **Matriz estrita do Event Bus no front (`src/bootstrap/eventInfrastructure.ts:13-15`):** Apenas `create_commission_record` e `reverse_commission` são executados pelo `FinanceProvider`.

### 9.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Circuit Breaker F-02 do `SupabaseOutbox` (`domain/events/outbox/supabaseOutbox.ts:112-115, 242-297`):**
   - Backoff exponencial em falhas 401/403: `min(30s * 2^(failures - 1), 300s)`. Fecha automaticamente quando surge um novo `access_token` ou query bem-sucedida.
2. **Ciclo de Vida Atômico do Item na Fila D8 (`worker-dispatcher/index.ts:105-185`):**
   - `claim_next_outbox_item` (`FOR UPDATE SKIP LOCKED`) → `get_financial_operation_context` → `calculateCommissionRecordsFromContext` (artefato sincronizado e verificado por `npm run d8:verify`) → `exists_commission_record` → `insert_commission_record` → `mark_outbox_item_processed('published')`.
3. **Ordem de Redação PII (`src/lib/observability/redact.ts:27-38`):**
   - Regex inline em ordem fixa (`Bearer` → JWT `eyJ...` → parâmetros URL → e-mail → CPF → telefone BR) + proteção de ciclos (`WeakSet` → `[Circular]`) e profundidade máxima `MAX_REDACT_DEPTH = 4` (`[TRUNCATED]`).

### 9.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Defaults `SupabaseOutbox` (`supabaseOutbox.ts:92-115`):** `retry_max_attempts = 5`, `retry_base_delay_ms = 1000`, `STALE_THRESHOLD_MS = 5 * 60 * 1000`, `OUTBOX_SESSION_EXPIRY_SKEW_SECONDS = 30`, `OUTBOX_AUTH_BREAKER_BASE_MS = 30_000`, `OUTBOX_AUTH_BREAKER_MAX_MS = 300_000`.
- **Limites do Worker e Infra (`worker-dispatcher/index.ts:37-38`, `eventInfrastructure.ts:61`, `app-bus.ts:16`):** `WORKER_ID = 'worker-dispatcher'`, `MAX_TARGETS_PER_CYCLE = 25`, `DISPATCH_INTERVAL_MS = 5_000`, `maxLogSize = 500`.
- **Secrets requeridos no Edge Runtime para D8:** `SUPABASE_PUBLISHABLE_KEYS`, `APP_URL`, `EDGE_JWT_SECRET`, `WORKER_DISPATCH_SECRET`.

---

## Módulo 10 — `platform-billing-superadmin` (`high`)

- **Escopo:** Motor de faturamento SaaS dos planos da plataforma (`billingEngine.ts`, `BillingService`), catálogo único de planos e 20 feature keys (`planCatalog.ts`, `featureKey.ts`), resolução de flags por tenant com overrides (`FeatureFlagService`, RPC `tenant_has_feature` fail-closed), guarda de UI (`FeatureGuard` → `UpgradePrompt`), webhook de entrada Stripe (`stripe-webhook` com HMAC-SHA256 e anti-replay), console `SuperAdmin` (`pages/SuperAdmin.tsx`), suporte e monitoramento de uso Supabase (`supabase-usage-monitor` protegido por superadmin autenticado).
- **Diretórios/Caminhos:** `domain/billing/{billingEngine,contracts,featureFlagService,featureKey,featureOverrideStoreDb,planCatalog,planCatalogDb,supabaseBillingRepository,types}.ts`, `application/billing.ts`, `components/billing/`, `src/lib/billing/{assistedUpgrade,featureFlagsCache}.ts`, `services/platformBillingService.ts` (Stack legado deprecado pelo ADR-055), `pages/{SuperAdmin,SupabaseMonitoring,Support}.tsx`, `supabase/functions/{stripe-webhook,supabase-usage-monitor}/`, `supabase/functions/_shared/usage-monitor-auth.ts`, `supabase/migrations/`.

### 10.1 Fluxo de Controle (`🟢 CONFIRMADO`)

| Função / Símbolo | Arquivo | Parâmetros | Retorno | Papel | Confiança |
|---|---|---|---|---|---|
| `processSubscription` | `domain/billing/billingEngine.ts:54` | `sub: BillingSubscription, asOfIso: string, periodDays?, graceDays?` | `BillingAction` | Engine puro e determinístico (única fonte de verdade das transições `trialing`/`active`/`past_due`/`suspended`/`cancelled`). | 🟢 CONFIRMADO |
| `BillingService.issueInvoice` | `application/billing.ts:75` | `sub: BillingSubscription, period: BillingPeriod` | `Promise<Invoice>` | Emite invoice apenas para planos pagos (`pro`/`premium`) em status `'active'`, idempotente (`cycle_<subId>_<start>`) e publica `InvoiceCreated`. | 🟢 CONFIRMADO |
| `BillingService.markPaid` | `application/billing.ts:127` | `invoiceId: string` | `Promise<{ invoice: Invoice }>` | Confirma pagamento manual, grava tentativa `'success'`, publica `InvoicePaid` + `PaymentSucceeded` e reativa `past_due`/`suspended` → `'active'`. | 🟢 CONFIRMADO |
| `FeatureFlagServiceImpl.resolve` / `can` | `domain/billing/featureFlagService.ts:89, 126` | `tenantId: string` (, `featureKey`) | `Promise<FeatureResolution>` / `Promise<boolean>` | Consolida plano → matriz → `feature_flags` override → bloqueio total em `suspended`/`archived` (`can()` é fail-closed). | 🟢 CONFIRMADO |
| `FeatureGuard` | `components/billing/FeatureGuard.tsx:23` | `{ feature: FeatureKey, children }` | `ReactNode` | Verifica `useFeatureFlags().can(feature)` e exibe `<UpgradePrompt>` (nunca 403 genérico) quando indisponível. | 🟢 CONFIRMADO |
| `verifyStripeSignature` / `Deno.serve` | `supabase/functions/stripe-webhook/contract.ts:118`, `index.ts:16` | `rawBody, stripe-signature, STRIPE_WEBHOOK_SECRET` | `Response JSON` | Verifica HMAC-SHA256 timing-safe no body bruto com janela anti-replay (5min), deduplica em `record_webhook_event` e enfileira em `outbox_items`. | 🟢 CONFIRMADO |
| `validateMetricsPayload` / `isSuperAdminUser` | `supabase/functions/_shared/usage-monitor-auth.ts:61, 76` | `body: unknown` / `{ app_metadata }` | `MetricsValidationResult` / `boolean` | Protege `supabase-usage-monitor` validando JWT superadmin (RPC `current_is_super_admin_from_auth_uid`) e whitelist de recursos (`MAX_METRICS_PER_BATCH = 100`). | 🟢 CONFIRMADO |
| `tenant_has_feature` | `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql:197` | `p_tenant_id: uuid, p_feature: text` | `boolean` | Gate autoritativo no banco: fail-closed para `suspended`/`archived`, trial expirado e acesso cross-tenant não superadmin. | 🟢 CONFIRMADO |

#### Condicionais, Segurança e Invariantes (`🟢 CONFIRMADO`)
- **Single Writer e Separação de Stack (ADR-055 / `services/platformBillingService.ts:15-20`):** As tabelas `platform_plans`, `platform_subscriptions` e `platform_invoices` foram depreciadas em favor do Stack A (`plans`, `subscriptions`, `invoices` + `tenants.plan`) + `activateAssistedPlanUpgrade`.
- **Ciclo nunca reativa suspenso nem emite fatura Free (`domain/billing/billingEngine.ts:63-114`, `application/billing.ts:76-85`):** `suspended` e `cancelled` sempre retornam `{ type: 'none' }` em `processSubscription`; planos `'free'` e `'trial'` nunca geram `Invoice`.
- **Fail-closed no trial vencido (`20261120203000_gtm_trial_7d_pro_provisioning.sql:211-237`):** Se `t.status = 'trial'` e a subscription `trialing` tiver `trial_ends_at <= now()`, `tenant_has_feature()` retorna `false` imediatamente antes mesmo da sincronização de status.
- **Defesa do monitor Supabase (`_shared/usage-monitor-auth.ts:50-66, 76-120`):** Corrige Issue 4 exigindo JWT + RPC `current_is_super_admin_from_auth_uid()` (nunca `user_metadata`) antes de gravar lotes em `usage_logs`/`alerts`.

### 10.2 Algoritmos e Regras de Negócio (`🟢 CONFIRMADO`)

1. **Máquina de Transições do `billingEngine` (`domain/billing/billingEngine.ts:15-133`):**
   - `cancelled` / `suspended` → `none`.
   - Qualquer `cancelAtPeriodEnd <= asOf` → `finalize_cancellation`.
   - `trialing` vencido (`trialEndsAt <= asOf`): plano `'free'` → `activate_free` (ciclo 30 dias); plano pago (`pro`/`premium`) → `start_past_due` com janela de carência `graceEndsAt = trialEndsAt + 5 dias`.
   - `active` vencido (`currentPeriodEnd <= asOf`) → `renew` (`30` dias, `issueInvoice = isPaidPlan(plan)`).
   - `past_due` com `graceEndsAt <= asOf` → `suspend`.
2. **Catálogo Congelado e Fingerprint (`domain/billing/planCatalog.ts:51-120`):**
   - `free`: `14` features, `maxStaff = 1`; `pro`: `15` features (`+ chef_club`), `maxStaff = 5`; `premium`: `20` features (`+ bi, api, whatsapp, marketplace, multi_unit`), `maxStaff = null` (ilimitado).
   - `PLAN_CATALOG_VERSION = 1` + `computeCatalogFingerprint()` garantem sincronia exata entre TS e tabela SQL `plans`/`plan_features` via testes automatizados.

### 10.3 Metadados, Constantes e Configurações (`🟢 CONFIRMADO`)

- **Durações padrão (`domain/billing/types.ts:26-29`):** `BILLING_PERIOD_DAYS = 30`, `GRACE_PERIOD_DAYS = 5`.
- **Constantes do Monitor (`usage-monitor-auth.ts:24-35`):** `MAX_METRICS_PER_BATCH = 100`; recursos permitidos: `'database_size' | 'requests' | 'cpu' | 'bandwidth' | 'auth_users' | 'storage'`.
- **Anti-replay Stripe Webhook (`supabase/functions/stripe-webhook/contract.ts:6`):** tolerância padrão de `5` minutos (`300s`).

---

## 11. `public-api-webhooks-ecosystem` 🟢 CONFIRMADO

### Visão Geral
Ecossistema de integração externa, webhooks transacionais com retry exponencial, hard-security de RPCs da Fase 8 e emissão fiscal assíncrona pós-checkout. Abrange a Edge Function pública `api-gateway` (`v1.8.0`), o consumidor assíncrono `webhook-dispatcher` disparado via `pg_cron` zero-idle com segredos em Vault, o endurecimento de permissões das RPCs de API Keys/Webhooks e o gatilho não-bloqueante de NFS-e em `domain/fiscal/`.

### Componentes Principais

1. **API Gateway Público (`supabase/functions/api-gateway/`):** 🟢 CONFIRMADO
   - `index.ts`: endpoint `/v1/health` (versão `v1.8.0`), autenticação de chamadas via `authenticateApiKey` sobre `adminClient` na tabela `api_keys`, verificação em `/v1/auth/verify`, criação de comanda (`/v1/comandas` com insert em `comandas` + `comanda_items`), leitura de catálogo (`/v1/services` mapeando `services.duration` para `duration_minutes: s.duration || 30`, e `/v1/products` normalizando `Number(p.sale_price ?? p.price ?? 0)`), além de resposta `404 NOT_FOUND` para rotas desconhecidas. Atualiza `last_used_at` de forma assíncrona via `EdgeRuntime.waitUntil`.
   - `auth.ts`: `extractBearerToken`, `resolveTokenEnvironment` (prefixos `smg_live_` e `smg_test_`), `maskApiKey` (primeiros 16 caracteres), `hashApiKey` (SHA-256 hex compatível com PostgreSQL `extensions.digest`), `hasRequiredScope`, e `validateKeyRecord` (retorna HTTP `401` se `revoked_at` ou `expires_at` vencida, e `403` por escopo ausente).
   - `types.ts`: define `ApiEnvironment`, 10 valores de `ApiScope`, `ApiKeyRecord`, `AuthContext`, `AuthErrorCode` e `AuthResult`.
   - `routes/catalog.ts`: `parseCatalogQueryParams` (`limit` padrão `50`, máximo `100`; `offset` padrão `0`; `include_inactive`; `category`/`category_id`) e `handleServicesRoute` (aceita apenas `GET`, exigindo `services:read` ou `catalog:read`).

2. **Webhook Dispatcher & Assinatura HMAC (`supabase/functions/webhook-dispatcher/`):** 🟢 CONFIRMADO
   - `index.ts`: processa lotes de até `BATCH_SIZE = 25` entregas pendentes em `webhook_deliveries` (`status = 'pending'` e `next_retry_at <= now` ou nulo) associadas a `webhook_subscriptions` (`id, tenant_id, url, secret, events, is_active`). Protegido por `constantTimeCompare` no header `x-worker-secret` contra `SUPABASE_SERVICE_ROLE_KEY`, `EDGE_JWT_SECRET`, ou `WEBHOOK_DISPATCH_SECRET` || `WORKER_DISPATCH_SECRET` (HTTP `401` em falha).
   - `dispatcher.ts`: `dispatchSingleWebhook` aplica timeout de `8000` ms, gera assinatura HMAC-SHA256 via `generateWebhookSignature` e envia headers `User-Agent: SMG-Webhook-Dispatcher/1.0`, `X-SMG-Delivery-Id`, `X-SMG-Event` e `X-SMG-Signature`. Trunca payloads/respostas com `truncateString` (`1024` chars) e atualiza status para `'delivered'` em resposta 2xx ou `'pending'`/`'failed'` com `calculateNextRetry` usando `RETRY_DELAYS_SECONDS = [60, 300, 900, 3600, 21600]` e `MAX_RETRY_ATTEMPTS = 5`.

3. **Zero-Idle Vault `pg_cron` & Hardening Fase 8 (`supabase/migrations/`):** 🟢 CONFIRMADO
   - `20261205001000_phase_8_webhook_dispatcher_cron.sql`: define `public.dispatch_pending_webhooks_cron()` (`SECURITY DEFINER`, revogada de `PUBLIC`/`anon`/`authenticated`), que realiza short-circuit no banco antes de qualquer chamada HTTP se não houver `webhook_deliveries` elegíveis (`status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= now())`); havendo pendências, lê `webhook_dispatcher_url` e `webhook_dispatcher_secret` de `vault.decrypted_secrets` e invoca `net.http_post` com header `x-worker-secret`. Agenda o job `'phase8-webhook-dispatcher'` no `pg_cron` com expressão `* * * * *`.
   - `20261204133000_phase_8_rpc_hardening_and_grants.sql`: endurece 8 RPCs `SECURITY DEFINER` da Fase 8 revogando `PUBLIC`/`anon` e exigindo `auth.uid() IS NOT NULL`; define `public.create_api_key` gerando `smg_live_` + 24 bytes hex aleatórios e persistindo o digest SHA-256 em `api_keys`.

4. **Gatilho Fiscal Assíncrono (`domain/fiscal/fiscalTrigger.ts`):** 🟢 CONFIRMADO
   - `triggerAsyncFiscalEmission`: dispara IIFE assíncrona não-bloqueante após fechamento de comanda; aborta silenciosamente se `!tenantId || !comandaId || valorTotal <= 0` ou `!settings?.auto_issue_on_close`, delegando a emissão real para `fiscalService.issueNfse`.

### Lacunas e Pontos Pendentes
- 🔴 LACUNA: demais handlers em `supabase/functions/api-gateway/routes/` (ex.: agendamentos e clientes), trecho final `161–244` de `supabase/functions/webhook-dispatcher/index.ts`, além dos wrappers de frontend em `services/{integrationService,marketplaceService,enterpriseService}.ts` e implementação interna de `fiscalService.issueNfse` não foram lidos diretamente nesta escavação.
- 🟡 INFERIDO: o algoritmo de verificação de assinatura esperado pelos receptores de webhook usa HMAC-SHA256 sobre o payload usando `webhook_subscriptions.secret` via `generateWebhookSignature`.

---

## 12. `frontend-shell-design-system` 🟢 CONFIRMADO

### Visão Geral
Camada de apresentação SPA, shell administrativo, roteamento HashRouter, matriz de habilitação multi-app e Design System Warm Light Cream/Gold em Tailwind v4 CSS-first. Orquestra o bootstrap resiliente, recuperação automática de chunks pós-deploy, proteção de rotas por autenticação/perfil/app/plano, tema e estado global de carregamento.

### Componentes Principais

1. **Bootstrap, Resiliência de Chunks & Build (`index.tsx`, `src/lib/routing/lazyWithRetry.ts`, `vite.config.ts`, `vercel.json`):** 🟢 CONFIRMADO
   - `index.tsx`: instala `installGlobalErrorHandlers()` (`error` + `unhandledrejection`, fail-open e idempotente), registra `installVitePreloadErrorHandler()` (`vite:preloadError`) e monta `<App />` sob `<ErrorBoundary>`.
   - `src/lib/routing/lazyWithRetry.ts`: encapsula `React.lazy`; diante de `isChunkLoadError` (`7` padrões), aciona `tryRecoverFromChunkError` com cooldown de `15_000` ms salvo em `sessionStorage` (`smg:chunk_reload_at`), realizando reload único pós-deploy e retornando Promise pendente para evitar flash do `ErrorBoundary`.
   - `vite.config.ts`: resolve alias `@/` para a raiz `.` (não `src/`), aplica `@tailwindcss/vite`, exclui `tests/e2e/**`, `tests/homologation/**` e `.opencode/**` do Vitest, e particiona bundle em 7 chunks vendor explícitos (`vendor-recharts`, `vendor-supabase`, `vendor-router`, `vendor-icons`, `vendor-data`, `vendor-pdf`, `vendor-react`).
   - `vercel.json`: rewrite SPA `/((?!assets/).*)` → `/index.html`, motivo estrutural do uso de `HashRouter`.

2. **Árvore de Contextos, Rotas & Guards (`App.tsx`, `src/lib/apps/`):** 🟢 CONFIRMADO
   - `App.tsx`: executa `useObservability()` e `useEventInfrastructure()`; bloqueia boot em produção quando `isSupabaseConfigMissingInProduction()`; aninha `ThemeProvider → LoadingProvider → AppProvider → AuthProvider → AppDocumentTitle → TenantProvider → HashRouter (useTransitions={false})`. Exibe faixa superior fixa quando `isLocalDemoEnabled()`.
   - Guards de rota: `ProtectedRoute` (redireciona para `/login`, `/onboarding/provision` ou `/pending-approval`, além de aplicar `authorizationService.getNavigationState`), `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute` (`isAppModuleEnabled`), `FeatureRoute` (`<FeatureGuard>`), `EsteticaBlockedRoute` (redireciona `estetica` em `/receipts` → `/financial`), `InstitutionalAppRedirect`, `PasswordRecoveryRedirect` e `BookingSlugRedirect` (`/c/:tenantSlug*` e `/booking/:tenantSlug` → `/agendar/:tenantSlug`).
   - `src/lib/apps/moduleRegistry.ts`, `modules.ts` & `publicUrl.ts`: `APP_ENABLED_MODULES` habilita `21` módulos em `barber`, `16` em `estetica` e `[]` em `auto`/`club`; `MODULE_FEATURES` acopla `financial`/`cashflow` (`finance`), `commissions` e `chef_club` ao gating por plano; `publicUrl.ts` define `DEFAULT_PUBLIC_APP_HOSTS` (`barber|club|autocontrol|estetica.soumanager.com`) com override via `VITE_APP_PUBLIC_HOSTNAME_MAP`.

3. **Shell Administrativo, Navegação & Error Boundaries (`components/`, `context/`, `src/components/ErrorBoundary.tsx`):** 🟢 CONFIRMADO
   - `Layout.tsx`: integra `Sidebar`, `RouteErrorBoundary`, `NotificationCenter`, `SupportWidget`, `MobileBottomNav`, `OfflineStatusBanner`, `StatusBanner`, `ReleaseNotesModal` (`hasUnseenChangelog()`), `CommandPalette` (atalho `Ctrl+K` / `Cmd+K`) e modal de plano via `normalizeTenantPlanSlug`/`formatTenantPlanLabel`.
   - `Sidebar.tsx` & `MobileBottomNav.tsx`: menu lateral e barra mobile adaptados por vertical (`getBusinessLabels`), papel (`isManager`/`isOperational`), `isAppModuleEnabled` e `useFeatureFlags`; `isMobileBottomNavRoute` oculta a barra em rotas públicas, kiosk e onboarding.
   - `CommandPalette.tsx`: renderizado via `createPortal`, constrói ações e páginas com `buildCommandPaletteItems` filtradas por `accessRole`, `appSlug` e `canFeature`.
   - `RouteErrorBoundary.tsx` & `src/components/ErrorBoundary.tsx`: barreira isolada por rota (reset automático por `resetKey` e botão específico para `isChunkError`) e barreira raiz (`componentDidCatch` com `safeRedact` fail-open via `logger`/`redact`).
   - `ThemeContext.tsx` & `LoadingContext.tsx`: tema default explícito `'light'` (Decisão PO `2026-10-29`) alternando classe `.dark` no `<html>` e persistindo em `localStorage('theme')`; fila global de loading com trava de `document.body.style.overflow` controlada por `lockedByLoadingRef`.

4. **Design System Tailwind v4 & Primitivas UI (`index.css`, `components/ui/`, `src/components/`):** 🟢 CONFIRMADO
   - `index.css`: CSS-first sem `tailwind.config`, usando `@theme` e `@variant dark (&:where(.dark, .dark *));` + override em `:root.dark`. Paleta quente Light Cream + Gold sem azul/navy: `--color-primary: #D99A2B`, `--color-cream: #FAF6EE`, `--color-card: #FFFFFF`, `--color-background-dark: #14110B`, `--color-surface-dark: #171310`, `--color-card-dark: #1A1610`, `--color-ink: #191611`, `--color-line: #E8DFC9`, além de tokens `--color-sched-*` / `-strong` e `--color-barber-1..6`. Tipografia: `--font-display` (`Satoshi`) e `--font-sans` (`Plus Jakarta Sans`).
   - `components/ui/` & `src/components/`: primitivas compartilhadas (`Button`, `ConfirmDialog`, `DatePickerInput`, `DateRangeFilter`, `MetricCard`, `Modal`, `StatusBadge`, `LoadingBlock`, `LoadingOverlay`, `LoadingSpinner`) e componentes de módulo (`OfflineStatusBanner`, `ExportActionsDropdown`, `BookingQrCodePanel`, `access-control/*`, `whatsapp/*`).

### Lacunas e Pontos Pendentes
- 🔴 LACUNA: trechos extensos finais de `Layout.tsx` (`101–501`), `Sidebar.tsx` (`101–730`), `CommandPalette.tsx` (`81–524`), `index.css` (`181–552`) e o contrato interno de props de `components/ui/` não foram lidos linha a linha nesta etapa.
