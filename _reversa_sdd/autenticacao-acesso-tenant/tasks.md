# `autenticacao-acesso-tenant` — Tarefas de Implementação

> Unit `1/36` · Plano executável de reimplementação e validação a partir do código legado.

## Pré-requisitos
- [ ] Projeto Supabase com tabelas centrais em `public` (`tenants`, `profiles`, `staff`, `user_tenants`, `role_permissions`, `role_permissions_audit`, `team_invitations`, `access_requests`, `tenant_settings`)
- [ ] Helpers RLS `SECURITY DEFINER` e RPCs de auth/provisionamento (`get_auth_access_context`, `provision_new_tenant`, `approve_access_request`, `sync_expired_trial_for_current_tenant`, `get_my_pending_invite_token`, `get_role_permissions`, `upsert_role_permissions`, `reset_role_permissions_to_default`) aplicados
- [ ] Variáveis de ambiente configuradas: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (e opcionais `VITE_SUPABASE_MULTI_SCHEMA_ENABLED`, `VITE_APP_HOSTNAME_MAP`, `VITE_LOCAL_APP_SLUG`)

## Tarefas

- [ ] T-01, Implementar resolução de aplicação por hostname e roteamento multi-schema
  - Origem no legado: `src/middleware/resolveApp.ts:79-127`, `src/lib/supabase/schemas.ts:24-167`, `src/lib/supabase/client.ts:2859-2892`
  - Critério de pronto: `resolveApp` respeita precedência env → local → segmento → fallback `'barber'`; `getClientForTable` envia `CORE_PUBLIC_TABLES` sempre a `'public'` e `DOMAIN_TABLES` conforme flag multi-schema
  - Confiança: 🟢

- [ ] T-02, Implementar cliente Supabase com modo demo local em `localhost` e bloqueio fail-closed em produção sem env
  - Origem no legado: `src/lib/supabase/client.ts:27`, `App.tsx:380-407`
  - Critério de pronto: hosts locais sem env ativam `'local-demo'` em `localStorage` (`soumanager.local.demo.*`) exibindo banner de aviso; produção sem env renderiza apenas tela de erro de configuração
  - Confiança: 🟢

- [ ] T-03, Implementar `AuthProvider` com single-flight por token, circuit breaker e política `401` vs `403` + fallback `SEC-10`
  - Origem no legado: `context/AuthContext.tsx:62-89, 133, 193-197, 250-353, 436-445`
  - Critério de pronto: `fetchAccessContext` evita chamadas duplicadas no mesmo `access_token`, faz `signOut({ scope: 'local' })` apenas em `401`/`PGRST301`, nunca escala `superadmin` no fallback e redireciona convites pendentes
  - Confiança: 🟢

- [ ] T-04, Implementar `TenantProvider` com `requestCounterRef`, resolução `user_tenants` + fallback legado e sincronização de trial expirado
  - Origem no legado: `src/context/TenantContext.tsx:45-102`, `src/lib/supabase/tenant.ts:245`
  - Critério de pronto: respostas fora de ordem são descartadas por contador monotônico; tenant em `'trial'` dispara `sync_expired_trial_for_current_tenant` sem quebrar boot se RPC ausente
  - Confiança: 🟢

- [ ] T-05, Implementar `accessPolicy` fail-fast e `AuthorizationServiceImpl.getNavigationState`
  - Origem no legado: `domain/authorization/accessPolicy.ts:81-116`, `application/authorization/AuthorizationService.ts:66-100`
  - Critério de pronto: 7 estados de `TenantStatus` + `null` mapeiam exatamente aos 5 níveis `AccessLevel`; status desconhecido lança erro explícito
  - Confiança: 🟢

- [ ] T-06, Implementar `ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute` e `FeatureRoute`
  - Origem no legado: `App.tsx:118-220`
  - Critério de pronto: ordem exata `loading → session → authError → pendingRegistration → profileStatus → NavigationState` aplicada sem loops de redirecionamento
  - Confiança: 🟢

- [ ] T-07, Implementar provisionamento (`TenantProvisioningServiceImpl`) e máquina de vida `TenantLifecycleServiceImpl` (regra F10)
  - Origem no legado: `application/tenantProvisioning.ts:93`, `domain/tenant/tenantLifecycleService.ts:33-41`, `application/tenant/tenantLifecycleService.ts:63`
  - Critério de pronto: provisionamento cria tenant `'draft'`/`'pro'`, emite `TenantCreated` apenas quando novo e `VALID_TRANSITIONS` bloqueia `draft → active` e saídas de `'archived'`
  - Confiança: 🟢

- [ ] T-08, Aplicar helpers RLS confiáveis (`F03`, `F6-8`) e guarda superadmin em `approve_access_request`
  - Origem no legado: `supabase/migrations/20261030120200*`, `20260813120400*`, `20261103153000*`, `20260914120000*`
  - Critério de pronto: nenhuma helper lê `user_metadata`; perfis inativos/pendentes são bloqueados pelo banco; `approve_access_request` exige superadmin + `FOR UPDATE`
  - Confiança: 🟢

- [ ] T-09, Implementar catálogo e persistência RBAC (`PERMISSION_DEFINITIONS`, 4 presets e tela `/access-control`)
  - Origem no legado: `src/lib/permissions/{definitions,presets,service,usePermissions,types}.ts`, `pages/AccessControl.tsx`
  - Critério de pronto: gestor visualiza e edita as 58 permissões em 7 módulos com presets, cópia entre perfis, preview e persistência em lowercase via RPC
  - Confiança: 🟢

## Tarefas de Teste

- [ ] TT-01, Testar fluxo feliz de autenticação (`get_auth_access_context` + `resolveTenantForUser` + `ProtectedRoute`)
- [ ] TT-02, Testar rejeição `401` (logout local único por token) vs `403` (mantém sessão em onboarding/convite)
- [ ] TT-03, Testar fallback `SEC-10`: erro transitório nunca promove `canAccessSuperAdmin = true` mesmo com role `superadmin`
- [ ] TT-04, Testar todas as transições `VALID_TRANSITIONS` (bloqueando `draft → active` e retornos de `cancelled`/`archived`) e `accessPolicy` fail-fast para status inválido
- [ ] TT-05, Testar `resolveApp` com hostname customizado, localhost e fallback `'barber'`, além de roteamento `CORE_PUBLIC_TABLES` vs `DOMAIN_TABLES`
- [ ] TT-06, Testar RBAC `service.ts` (`role.toLowerCase()`, presets e bloqueio de chaves `forbidden`) e fluxos E2E `flow6`, `flow7`, `flow8`, `flow9`, `flow13`, `flow14`

## Ordem Sugerida
1. Banco e helpers RLS/RPC (T-08) antes de qualquer exposição de rotas ou provisionamento.
2. Camada pura de domínio e roteamento (`accessPolicy`, `TenantLifecycle`, `resolveApp`, `schemas.ts` — T-01, T-05, T-07).
3. Contextos de sessão e cliente (`client.ts`, `AuthContext`, `TenantContext` — T-02, T-03, T-04) e depois guards + tela RBAC (T-06, T-09).

## Lacunas Pendentes (🔴)
- Decidir alinhamento entre `'services.register_services'` nos presets de Barbeiro (`src/lib/permissions/presets.ts:98, 125`) e `'services.sell_services'` (`definitions.ts:50`).
- Validar em produção o status das políticas RLS secundárias listadas no `SECURITY_AUDIT_RLS.md` (`plan_change_requests`, `ticket_messages`, `otp_requests`, `portal_sessions`, `kiosk_addons`).
- Atualizar `docs/TAXONOMY.md` se o trial oficial permanecer `7` dias em `pro` (`20261120203000`).
