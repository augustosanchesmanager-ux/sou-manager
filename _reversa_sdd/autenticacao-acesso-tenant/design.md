# `autenticacao-acesso-tenant` — Design Técnico

> Unit `1/36` · Baseado em código real e specs interpretadas (`code-analysis.md`, `data-dictionary.md`, `state-machines.md`, `permissions.md`, `adrs/001-*.md`).

## Interface

### Classes, Funções e Hooks Principais (`🟢 CONFIRMADO`)

| Símbolo | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `resolveApp` | `(hostname: string)` | `ResolvedAppResult` | Ordem: `VITE_APP_HOSTNAME_MAP` → local (`VITE_LOCAL_APP_SLUG`) → label/prefixo domínio → `'barber'`. |
| `evaluateRuntimeSupabaseMode` | `({ hasEnv, isBrowser, hostname? })` | `'supabase' \| 'local-demo' \| 'missing-config' \| 'node-test'` | Decide cliente real vs emulado em `localStorage` para hosts locais. |
| `getClientForTable` | `(table: string, appSlug?: AppSlug)` | `SupabaseClient` | Proxy direciona `CORE_PUBLIC_TABLES` sempre ao schema `'public'` e `DOMAIN_TABLES` conforme flag multi-schema. |
| `decideSessionTransition` | `({ initialLoadDone, activeUserId, nextUserId, event? })` | `SessionTransitionAction` | Classifica evento em `'SIGN_OUT' \| 'SILENT_REFRESH' \| 'COLD_BOOT_OR_USER_SWITCH'`. |
| `classifyAuthFailure` | `(error: AuthErrorLike \| null \| undefined)` | `AuthFailureKind` (`'none' \| 'unauthenticated' \| 'forbidden'`) | Mapeia `401`/`PGRST301` para logout local e `403`/`42501` para interrupção segura. |
| `fetchAccessContext` | `(currentSession: Session \| null)` | `Promise<AccessContextResult>` | Deduplicação single-flight por `access_token` + circuit breaker de erro terminal + fallback SEC-10. |
| `resolveTenantForUser` | `(user: User, appSlug: AppSlug)` | `Promise<ResolvedTenantState>` | Prioriza `user_tenants` (`is_primary`); fallback legado em `profiles` + `staff`. |
| `AuthorizationServiceImpl.getNavigationState` | `(input: NavigationStateInput)` | `NavigationState` | Devolve `{ allowed, redirectTo, accessLevel, warnings }` usando `accessPolicy`. |
| `TenantProvisioningServiceImpl.provision` | `(req: ProvisionTenantRequest)` | `Promise<ProvisionTenantResult>` | Valida entrada, chama RPC `provision_new_tenant`, emite `TenantCreated` se novo. |
| `TenantLifecycleServiceImpl.transitionTo` | `(tenantId: string, to: TenantStatus, reason: string)` | `Promise<void>` | Single writer lógico validando `VALID_TRANSITIONS`. |
| `fetchRolePermissions` / `saveRolePermissions` | `(tenantId: string, role: PermissionRole, ...)` | `Promise<Record<string, boolean>>` / `Promise<void>` | Envia `role.toLowerCase()` para RPCs `get_role_permissions` e `upsert_role_permissions` (ou demo local). |

### RPCs PostgreSQL (`🟢 CONFIRMADO`)

| RPC | Parâmetros Principais | Retorno | Regra / Guarda |
|---|---|---|---|
| `get_auth_access_context()` | *(nenhum; lê `auth.uid()`)* | `TABLE(tenant_id, access_role, profile_status, is_super_admin)` | Consolida `profiles` e `staff` via `SECURITY DEFINER`. |
| `provision_new_tenant(...)` | `p_user_id, p_tenant_name, p_first_name, p_last_name, p_app_slug = 'barber'` | `JSONB { tenant_id, slug, already_exists }` | Exige `auth.uid() IS NOT NULL` e `p_user_id = auth.uid()`; cria `tenants` (`draft`, `pro`), `profiles`, `user_tenants` e `tenant_settings`. |
| `approve_access_request(p_request_id)` | `p_request_id: UUID` | `VOID` | Exige `auth.uid()` + `current_is_super_admin_from_auth_uid()` + `SELECT ... FOR UPDATE`. |
| `sync_expired_trial_for_current_tenant()` | *(sessão atual)* | `object / void` | Transiciona trial vencido para `past_due` (carência 5d) — chamada não-bloqueante no `TenantContext`. |
| `get_my_pending_invite_token()` | *(sessão atual)* | `string \| null` | Busca convite pendente para usuário autenticado ainda sem tenant. |

## Fluxo Principal
1. **Resolução de App e Cliente (`index.tsx` → `App.tsx`):** `isSupabaseConfigMissingInProduction()` valida credenciais em produção; `AppProvider` aciona `resolveApp(window.location.hostname)` e fixa contexto de aplicação (`AppSlug`) e schema (`src/middleware/resolveApp.ts`).
2. **Carga de Sessão (`AuthContext.tsx`):** `AuthProvider` escuta `onAuthStateChange`, avalia `decideSessionTransition`, executa `fetchAccessContext` em single-flight por `access_token` chamando `get_auth_access_context()` (`30s` de skew via `SESSION_EXPIRY_SKEW_SECONDS`) e popula `accessRole`, `profileStatus` e `canAccessSuperAdmin`.
3. **Resolução do Tenant (`TenantContext.tsx`):** com controle monotônico `requestCounterRef`, chama `resolveTenantForUser(user, appSlug)` lendo `user_tenants` + `tenants` (fallback `'draft'`/`'free'` em `fetchTenantsByIds`). Se `tenant.status === 'trial'` com env real, dispara `sync_expired_trial_for_current_tenant` e re-resolve em caso de expiração.
4. **Proteção de Rotas (`App.tsx`):**
   - `ProtectedRoute` verifica na ordem: `loading` → `!session` (`/login`) → `authError` (tela erro + reload) → `pendingRegistration` (`/onboarding/provision`) → `profileStatus === 'pending' | 'suspended'` (`/pending-approval`) → `authorizationService.getNavigationState()` (`redirectTo`).
   - Rotas internas aplicam composição opcional de `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute` e `FeatureRoute`.

## Fluxos Alternativos
- **Modo Demo Local (`local-demo`):** em `localhost`/`127.0.0.1`/`0.0.0.0` sem env Supabase, `client.ts` emula auth, tabela em `soumanager.local.demo.db` e permissões em `soumanager.local.demo.permissions`, mantendo banner fixo no topo (`App.tsx:400-407`).
- **Usuário autenticado sem vínculo com convite pendente:** se `failure === 'none'`, `!tenantId` e `accessRole === 'unknown'`, consulta `get_my_pending_invite_token` e navega para `#/accept-invite/<token>`.
- **Domínio institucional autenticado (`InstitutionalAppRedirect`):** usuários não superadmin acessando `soumanager.com`/`www.soumanager.com` logados são redirecionados para o subdomínio da vertical (`buildAppUrl`).
- **Erro `401` vs `403`:** `401`/`PGRST301` força `signOut({ scope: 'local' })` (1x por token via `signOutIssuedForTokenRef`); `403`/`42501` interrompe fallbacks preservando sessão em fluxos de onboarding/convite.
- **Fallback SEC-10 (`fetchAccessContext`):** se `get_auth_access_context` falhar por erro não terminal, lê `profiles`/`staff` com trava rígida `canAccessSuperAdmin = false` e converte `role === 'superadmin'` para `'unknown'`.

## Dependências
- **Supabase Auth / PostgREST (`@supabase/supabase-js`):** sessão JWT, RPCs `SECURITY DEFINER`, RLS por `tenant_id` (`src/lib/supabase/client.ts`).
- **Domínio de Autorização & Tenant (`domain/authorization/`, `domain/tenant/`):** `accessPolicy`, `effectiveState`, `FeatureAvailabilityResolver`, `VALID_TRANSITIONS`.
- **Event Bus / Outbox (`domain/events/`):** `TenantProvisioningServiceImpl` publica `TenantCreated`; `TenantLifecycleService` emite eventos `TenantTrialStarted` e `TenantSubscription*`.
- **Domínio de Billing (`domain/billing/`):** leitura de plano efetivo (`TenantPlan`: `'free' | 'pro' | 'premium'`) para compor `EffectiveState`.

## Decisões de Design Identificadas

| Decisão | Evidência no código | Confiança |
|---|---|---|
| Proxy dinâmico `supabase` decide schema por nome de tabela (`CORE_PUBLIC_TABLES` vs `DOMAIN_TABLES`) | `src/lib/supabase/client.ts:2859-2892`, `schemas.ts:24-72` | 🟢 |
| Single-flight + circuit breaker por token no `AuthContext` para evitar rajada de RPCs no boot (`getSession` + `INITIAL_SESSION`) | `context/AuthContext.tsx:193-197, 316-353` | 🟢 |
| Nunca promover `superadmin` em fallback de erro na RPC e ler apenas tabela persistida (`F03`) | `context/AuthContext.tsx:250-275`, `20261030120200_fix_f03_super_admin_trusted_source.sql` | 🟢 |
| Cancelamento definitivo de tenant (`cancelled → archived`) irreversível para impedir reativação indevida | `domain/tenant/tenantLifecycleService.ts:33-41` | 🟢 |
| Envio de papéis RBAC em lowercase (`role.toLowerCase()`) nas RPCs mantendo PascalCase `'Barber'`/`'Receptionist'` na UI | `src/lib/permissions/service.ts:46-50, 81-85` | 🟢 |

## Estado Interno
- **`AuthContextType` (`context/AuthContext.tsx:37`):** `session`, `user`, `tenantId`, `tenantSlug`, `tenant`, `tenantRole`, `memberships`, `accessRole`, `canAccessSuperAdmin`, `isSuperAdmin`, `profileStatus`, `authError`, `tenantError`, `loading`, `tenantLoading`, `appSlug`, `schema`; refs internas `inFlightAccessContextRef`, `terminalFailureRef`, `signOutIssuedForTokenRef`.
- **`TenantContext` (`src/context/TenantContext.tsx`):** `tenant`, `tenantId`, `loading`, `error`, `memberships`; usa `requestCounterRef` para descartar corridas de resposta antiga.
- **`localStorage` (Demo Mode):** `soumanager.local.demo.session`, `soumanager.local.demo.db`, `soumanager.local.demo.permissions`.
- **`usePermissions` (`src/lib/permissions/usePermissions.ts`):** estado editável `Barber` / `Receptionist`, originais para diff (`hasUnsavedChanges`) e fallback para o primeiro preset do papel quando o banco retorna vazio.

## Observabilidade
- Erros de sessão/autenticação são classificados explicitamente (`AuthFailureKind`), erros de permissão de escrita em `role_permissions` geram trilha imutável no PostgreSQL em `role_permissions_audit` (`changed_by`, `changed_at`, `old_enabled`, `new_enabled`), e `audit_logs` registra aprovações/eventos administrativos.
- `tenantId`/`tenant_id` são explicitamente preservados pelo redactor de observabilidade (`src/lib/observability/redact.ts`) para correlação de falhas multi-tenant sem vazar JWTs ou e-mails.

## Riscos e Lacunas
- 🔴 **Divergência `services.register_services` vs `services.sell_services`:** os presets `barber_basic` e `barber_experienced` (`src/lib/permissions/presets.ts:98, 125`) usam uma chave inexistente em `PERMISSION_DEFINITIONS` (`definitions.ts:50`).
- 🔴 **Audit backlog secundário de RLS (`2026-07-23`):** confirmar em produção se políticas antigas em `plan_change_requests`, `ticket_messages`, `otp_requests`, `portal_sessions` e `kiosk_addons` já foram substituídas em migrations posteriores não abertas na íntegra nesta etapa.
- 🔴 **Divergência documental de trial (`7` vs `14` dias):** `docs/TAXONOMY.md` cita `14` dias enquanto `20261120203000` implementa `7` dias em plano `pro`.
- 🟡 **Corrida de carregamento inicial:** bugs históricos de redirect em loop ou loading infinito ocorrem quando `AuthContext.loading` e `TenantContext.loading` ou `pendingRegistration` dessincronizam.
