# `autenticacao-acesso-tenant` — Requisitos

> Unit `1/36` (Módulo `1/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação operacional derivada de `AuthContext`, `TenantContext`, `AppContext`, `resolveApp`, `schemas.ts`, `application/authorization`, `application/tenantProvisioning`, `application/tenantLifecycle`, `domain/authorization/accessPolicy`, `App.tsx` e migrations SQL RLS/RPC.

## Visão Geral
Garantir autenticação segura de usuários, resolução determinística do contexto da aplicação por hostname e isolamento multi-tenant rigoroso entre barbearias (`tenants`). Orquestra o provisionamento de novos estabelecimentos, o ciclo de vida comercial do tenant, a política de acesso por estado operacional e o controle de papéis e permissões RBAC em múltiplas camadas.

## Responsabilidades
- Autenticar sessões via Supabase Auth (ou modo demo local em `localhost` sem env) mantendo single-flight por token e tratamento diferenciado entre `401` e `403`. 🟢
- Resolver `appSlug` por hostname/env e rotear tabelas centrais (`public`) vs tabelas de domínio (`public` ou schema do app quando `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` estiver habilitado). 🟢
- Carregar vínculo multi-tenant do usuário (`user_tenants` com fallback em `profiles` + `staff`) e sincronizar expiração de `trial`. 🟢
- Proteger rotas SPA (`ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute`) combinando status do perfil, pendência de provisionamento e política de navegação por `TenantStatus`. 🟢
- Provisionar novos tenants com slug único e governar transições do ciclo de vida (`draft → trial → active → past_due → suspended → cancelled → archived`) além da matriz granular `role_permissions`. 🟢

## Regras de Negócio
- **RN-01 (Precedência de resolução por hostname):** `resolveApp(hostname)` normaliza o host e avalia na ordem: (1) mapa explícito `VITE_APP_HOSTNAME_MAP`, (2) host local (`localhost`/`127.0.0.1`/`0.0.0.0`/`*.localhost`) usando `VITE_LOCAL_APP_SLUG`, (3) segmento exato ou prefixo `<appSlug>-` nos rótulos do domínio, (4) fallback `'barber'` (`src/middleware/resolveApp.ts:79-127`). 🟢
- **RN-02 (Segregação Core × Domínio):** `CORE_PUBLIC_TABLES` (23 tabelas centrais: `tenants`, `profiles`, `staff`, `user_tenants`, `audit_logs`, etc.) sempre apontam para `'public'`; `DOMAIN_TABLES` (20 tabelas de domínio) usam `'public'` por padrão ou schema da vertical se `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` for `'1'`/`'true'`; chamadas `.rpc()` sempre usam `'public'` (`src/lib/supabase/schemas.ts:24-72, 150-167`, `client.ts:2859-2892`). 🟢
- **RN-03 (Fonte confiável de SuperAdmin — F03 & SEC-10):** `current_is_super_admin_from_auth_uid()` e `is_super_admin()` lêem estritamente `profiles` com `status = 'active'` e role `superadmin`, nunca `user_metadata` editável pelo cliente; em falha transitória da RPC `get_auth_access_context`, o fallback em `profiles`/`staff` **nunca** promove superadmin (`canAccessSuperAdmin: false`) (`20261030120200_fix_f03_super_admin_trusted_source.sql`, `context/AuthContext.tsx:250-275`). 🟢
- **RN-04 (Tenant ativo obrigatório na RLS — F6-8):** `current_tenant_id_from_auth_uid()` exige `p.status = 'active'` ou `s.status = 'active'`, bloqueando usuários `pending` ou `suspended` no banco (`20260813120400_h6_fix_f6_8_current_tenant_status.sql`). 🟢
- **RN-05 (Regra de expulsão `401` vs `403`):** apenas falhas `401` / `PGRST301` (`unauthenticated`) disparam `supabase.auth.signOut({ scope: 'local' })` limitado a 1 vez por token; falhas `403` / `42501` (`forbidden`) interrompem fallbacks sem deslogar usuários em onboarding ou aceite de convite (`context/AuthContext.tsx:62-86, 337-342`). 🟢
- **RN-06 (Prioridade de provisionamento pendente):** se `session.user?.user_metadata?.shop_name` existir e `!tenantId && !tenantError`, o `ProtectedRoute` redireciona para `/onboarding/provision` *antes* das verificações de `profileStatus` e `TenantStatus` (`App.tsx:154-160`). 🟢
- **RN-07 (Regra F10 e estados terminais do Tenant):** transições válidas (`VALID_TRANSITIONS`) obrigam `draft → ['trial', 'cancelled']` (nunca `draft → active` direto), permitem reativação a partir de `past_due`/`suspended` para `active`, restringem `cancelled → ['archived']` e tornam `archived` terminal (`[]`) (`domain/tenant/tenantLifecycleService.ts:33-41`). 🟢
- **RN-08 (Mapeamento fail-fast `AccessPolicy`):** os 7 valores de `TenantStatus` (mais `null`) mapeiam para `AccessLevel`: `draft`/`null` → `'onboarding'` (`system.access`, `system.onboarding`), `trial`/`active` → `'full'` (todas as 8 ações), `past_due` → `'restricted'` (leitura/export + warnings `['readonly', 'past_due']`), `cancelled` → `'readonly'` (leitura/export + warnings `['readonly', 'cancelled']`), `suspended`/`archived` → `'none'` (`redirectTo = '/pending-approval'`). Estado desconhecido lança exceção (`domain/authorization/accessPolicy.ts:81-116`). 🟢
- **RN-09 (Auto-detecção de convite pendente):** no boot/login com `failure === 'none'`, `!tenantId` e `accessRole === 'unknown'`, o sistema chama RPC `get_my_pending_invite_token` e redireciona `#/accept-invite/<token>` (`context/AuthContext.tsx:436-445`). 🟢
- **RN-10 (Modo Demo Local vs Produção sem env):** em `localhost`/`127.0.0.1`/`0.0.0.0` sem `VITE_SUPABASE_URL`/`VITE_SUPABASE_ANON_KEY`, o app entra em `'local-demo'` (`soumanager.local.demo.session` / `soumanager.local.demo.db`); em produção sem env (`missing-config`), o boot exibe tela de erro e bloqueia a SPA (`src/lib/supabase/client.ts:27`, `App.tsx:380-391`). 🟢
- **RN-11 (Duração inicial de Trial no provisionamento):** `provision_new_tenant` cria novos tenants em `status = 'draft'` e `plan = 'pro'`; `start_trial` configura trial de `7` dias na migration vigente vs `14` dias documentados em `docs/TAXONOMY.md` (`20261120203000_gtm_trial_7d_pro_provisioning.sql`). 🟡 / 🔴
- **RN-12 (RBAC granular configurável):** `Manager`/`SuperAdmin` configuram `58` chaves em `7` módulos (`4` presets) para `'barber'` e `'receptionist'` via RPCs `get_role_permissions`/`upsert_role_permissions`/`reset_role_permissions_to_default` com auditoria em `role_permissions_audit` (`src/lib/permissions/`). Presets de Barbeiro citam `'services.register_services'` ausente do catálogo (`'services.sell_services'`). 🟢 / 🔴

## Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de Aceite |
|---|---|---|---|
| RF-01 | Autenticar sessão e consolidar papel efetivo via `get_auth_access_context` | Must | `AuthContext` popula `session`, `user`, `accessRole`, `profileStatus` e `canAccessSuperAdmin` sem duplicar chamadas no mesmo token. |
| RF-02 | Resolver `appSlug` e rotear tabelas `public` vs schema da vertical | Must | Proxy `supabase` encaminha `CORE_PUBLIC_TABLES` sempre para `public` e `DOMAIN_TABLES` conforme `VITE_SUPABASE_MULTI_SCHEMA_ENABLED`. |
| RF-03 | Resolver vínculos de tenant do usuário e sincronizar expiração de trial | Must | `TenantContext` busca `user_tenants` (fallback `profiles` + `staff`) e chama `sync_expired_trial_for_current_tenant` quando `status === 'trial'`. |
| RF-04 | Aplicar guardas de rota por sessão, onboarding, perfil, papel, app e plano | Must | `ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute` e `FeatureRoute` redirecionam ou bloqueiam conforme matriz de autorização. |
| RF-05 | Provisionar novo tenant no primeiro login após confirmação de e-mail | Must | `TenantProvisioningServiceImpl.provision` valida entradas, invoca `provision_new_tenant` e emite `TenantCreated` quando `alreadyExists === false`. |
| RF-06 | Governar transições válidas do ciclo de vida do tenant | Must | `TenantLifecycleServiceImpl.transitionTo` aceita apenas transições da tabela `VALID_TRANSITIONS`. |
| RF-07 | Calcular nível de acesso e bloqueios operacionais por estado do tenant | Must | `AuthorizationServiceImpl.getNavigationState` devolve `allowed`, `redirectTo` e `warnings` coerentes com `accessPolicy`. |
| RF-08 | Detectar convite de equipe pendente automaticamente pós-login | Should | Usuários sem tenant e sem role recebem redirect para `#/accept-invite/<token>` quando existir convite pendente. |
| RF-09 | Emular banco e sessão localmente quando sem credenciais Supabase em localhost | Should | `evaluateRuntimeSupabaseMode` ativa `'local-demo'` e permite acesso com `teste@soumanager.local` / `12345678`. |
| RF-10 | Gerenciar permissões granulares para `Barber` e `Receptionist` | Should | Gestor aplica presets, copia perfis ou alterna toggles salvando em lowercase via RPC com auditoria. |

## Requisitos Não Funcionais

| Tipo | Requisito inferido | Evidência no código | Confiança |
|---|---|---|---|
| Segurança | Derivação server-side de SuperAdmin e tenant ativo sem confiar em `user_metadata` editável nem escalar fallback | `20261030120200_fix_f03_super_admin_trusted_source.sql`, `20260813120400_h6_fix_f6_8_current_tenant_status.sql`, `context/AuthContext.tsx:250-275` | 🟢 |
| Segurança | Política fail-fast para `TenantStatus` desconhecido e tela bloqueante em produção sem env Supabase | `domain/authorization/accessPolicy.ts:81-116`, `App.tsx:380-391` | 🟢 |
| Disponibilidade / Concorrência | Deduplicação single-flight por `access_token`, circuit breaker de falha terminal no `AuthContext` e descartador monotônico `requestCounterRef` no `TenantContext` | `context/AuthContext.tsx:193-197, 316-353`, `src/context/TenantContext.tsx:45-102` | 🟢 |
| Segurança / Sessão | Antecipação de expiração de sessão com janela de skew de `30` segundos (`SESSION_EXPIRY_SKEW_SECONDS = 30`) | `context/AuthContext.tsx:89` | 🟢 |
| Concorrência no Banco | Aprovação de acesso de plataforma protegida por check superadmin + `SELECT ... FOR UPDATE` | `supabase/migrations/20261103153000_concurrency_race_condition_hardening.sql:155` | 🟢 |

> Inferido a partir do código. Validar SLA/SLO operacional com equipe de operações.

## Critérios de Aceitação

```gherkin
Dado que um usuário autenticado com perfil e tenant em status "active" acessa a SPA no subdomínio barber.soumanager.com
Quando o AuthContext executa get_auth_access_context e o TenantContext resolve seu vínculo
Então accessRole e tenantId são preenchidos, o roteador libera as rotas permitidas ao papel e a UI exibe o painel correspondente.

Dado que a resposta da RPC get_auth_access_context retorna HTTP 401 ou PGRST301
Quando classifyAuthFailure classifica o erro como "unauthenticated"
Então o AuthContext dispara signOut({ scope: 'local' }) no máximo uma vez para aquele token e o ProtectedRoute redireciona para /login.

Dado que a RPC de autenticação falha com erro transitório e existe perfil local com role "superadmin"
Quando o fallback SEC-10 em AuthContext processa o acesso
Então canAccessSuperAdmin permanece false e accessRole nunca é promovido a superadmin.

Dado que o usuário possui session válida, user_metadata.shop_name preenchido e ainda não tem tenantId
Quando ele tenta acessar qualquer rota privada protegida por ProtectedRoute
Então é redirecionado imediatamente para /onboarding/provision antes da avaliação de status de perfil.

Dado que um usuário com role "barber" ou "receptionist" tenta navegar para /access-control ou /superadmin
Quando os guards ManagerRoute ou SuperAdminRoute avaliam o acesso
Então a navegação é redirecionada para /dashboard sem renderizar a tela restrita.

Dado que um tenant em status "past_due" ou "suspended" tenta operar na plataforma
Quando accessPolicy e AuthorizationService avaliam o NavigationState
Então "past_due" permite somente leitura/exportação com warnings ['readonly', 'past_due'] e "suspended" bloqueia tudo (allowed: false → /pending-approval).

Dado que o app executa em localhost sem VITE_SUPABASE_URL nem VITE_SUPABASE_ANON_KEY
Quando evaluateRuntimeSupabaseMode inicializa o cliente
Então o modo "local-demo" é ativado usando localStorage com banner visível na interface.
```

## Prioridade (MoSCoW)

| Requisito | MoSCoW | Justificativa |
|---|---|---|
| Autenticação, RLS multi-tenant e guards de rota (RF-01..RF-04) | Must | Caminho crítico inicial; todo módulo de domínio depende deste isolamento |
| Provisionamento e ciclo de vida do tenant (RF-05..RF-07) | Must | Regra central SaaS (`F10`), sem fallback alternativo para criação de tenant |
| Auto-detecção de convite e RBAC granular (RF-08, RF-10) | Should | Essenciais para operação de equipe, mas com URL manual ou fallback de papel base |
| Modo Demo Local offline em navegador (RF-09) | Could | Restrito a desenvolvimento/demonstração em `localhost` |

## Rastreabilidade de Código

| Arquivo | Função / Classe | Cobertura |
|---|---|---|
| `context/AuthContext.tsx` | `AuthProvider`, `decideSessionTransition`, `classifyAuthFailure`, `fetchAccessContext` | 🟢 |
| `src/context/TenantContext.tsx` | `TenantProvider`, `resolveTenantForUser`, `sync_expired_trial_for_current_tenant` | 🟢 |
| `src/context/AppContext.tsx` | `AppProvider`, `setActiveAppContext` | 🟢 |
| `src/middleware/resolveApp.ts` | `resolveApp` | 🟢 |
| `src/lib/supabase/schemas.ts` | `CORE_PUBLIC_TABLES`, `DOMAIN_TABLES`, `TENANT_GUARDED_TABLES`, `getSchemaForTable` | 🟢 |
| `src/lib/supabase/client.ts` | `evaluateRuntimeSupabaseMode`, `getClientForTable`, `supabase` (Proxy), `isLocalDemoEnabled` | 🟢 |
| `src/lib/supabase/tenant.ts` | `resolveTenantForUser`, `fetchTenantsByIds` | 🟢 |
| `application/authorization/AuthorizationService.ts` | `AuthorizationServiceImpl.getNavigationState` | 🟢 |
| `domain/authorization/accessPolicy.ts` | `SystemAction`, `AccessLevel`, política por `TenantStatus` | 🟢 |
| `application/tenantProvisioning.ts` | `TenantProvisioningServiceImpl.provision` | 🟢 |
| `application/tenant/tenantLifecycleService.ts` & `domain/tenant/tenantLifecycleService.ts` | `TenantLifecycleServiceImpl.transitionTo`, `VALID_TRANSITIONS` | 🟢 |
| `App.tsx` | `ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute` | 🟢 |
| `src/lib/permissions/{definitions,presets,service,usePermissions,types}.ts` | `PERMISSION_DEFINITIONS`, `PERMISSION_PRESETS`, `fetchRolePermissions`, `saveRolePermissions` | 🟢 |
| `pages/{Login,Register,PendingApproval,AccessControl,AcceptInvite}.tsx` | UI de autenticação, cadastro, aprovação pendente e RBAC | 🟢 |
| `supabase/migrations/20260308_multitenant_hotfix.sql`, `20260813120400*`, `20261030120200*`, `20261103153000*`, `20261120203000*` | RPCs e helpers RLS `SECURITY DEFINER` | 🟢 |
