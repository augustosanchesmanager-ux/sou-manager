# `controle-acesso-rbac` — Tarefas de Implementação

> Unit `3/36` · Caso de uso aninhado em `autenticacao-acesso-tenant/`.

## Pré-requisitos
- [ ] Unit pai `autenticacao-acesso-tenant` implementada (`AuthContext` provendo `accessRole`, `canAccessSuperAdmin`, `tenant`, `appSlug`)
- [ ] Tabelas `role_permissions` e `role_permissions_audit` + RPCs `get_role_permissions`, `upsert_role_permissions` e `reset_role_permissions_to_default` disponíveis no Supabase
- [ ] Módulos `EffectiveAccessService` e `FeatureAvailabilityResolver` implementados para composição do `EffectiveState`

## Tarefas

- [ ] T-01, Implementar `accessPolicy` fail-fast (`evaluateAccess`, `can`, `getWarnings`, `ACTION_LEVELS`)
  - Origem no legado: `domain/authorization/accessPolicy.ts:31-154`
  - Critério de pronto: todos os 7 `TenantStatus` e 8 `SystemAction` são mapeados exaustivamente; valores desconhecidos lançam erro explícito sem fallback `'active'`
  - Confiança: 🟢

- [ ] T-02, Implementar `AuthorizationServiceImpl` e tabela de rotas `ONBOARDING_PATHS` / `BLOCKED_ROUTE`
  - Origem no legado: `application/authorization/AuthorizationService.ts:44-132`
  - Critério de pronto: `getNavigationState` respeita bypass de superadmin, fluxo `tenantStatus === null`, confinamento de `'draft'` em `ONBOARDING_PATHS`, bloqueio de `'suspended'`/`'archived'` em `/pending-approval` e modo leitura para `'past_due'`/`'cancelled'`
  - Confiança: 🟢

- [ ] T-03, Integrar `AuthorizationService` e guards estruturais (`ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute`) no roteador SPA
  - Origem no legado: `App.tsx:165-220`
  - Critério de pronto: bloqueios redirecionam corretamente para `/dashboard`, `/onboarding/welcome` ou `/pending-approval`, mantendo `<FeatureGuard>` para features de plano
  - Confiança: 🟢

- [ ] T-04, Definir catálogo completo RBAC (`PERMISSION_DEFINITIONS`, `MODULE_LABELS`, `PERMISSION_PRESETS`)
  - Origem no legado: `src/lib/permissions/definitions.ts:3-108`, `src/lib/permissions/presets.ts:3-158`, `src/lib/permissions/types.ts:1-54`
  - Critério de pronto: 58 permissões em 7 módulos com metadados `forbidden` e `dependencies`, mais os 4 presets oficiais e helpers de consulta
  - Confiança: 🟢

- [ ] T-05, Implementar serviço de persistência RBAC com conversão lowercase e suporte ao Modo Demo Local
  - Origem no legado: `src/lib/permissions/service.ts:1-113`
  - Critério de pronto: chamadas `get_role_permissions`, `upsert_role_permissions` e `reset_role_permissions_to_default` sempre enviam `p_role: role.toLowerCase()`, com fallback `soumanager.local.demo.permissions` em host local sem env
  - Confiança: 🟢

- [ ] T-06, Implementar hook `usePermissions`, componente `PermissionToggle` e tela `/access-control`
  - Origem no legado: `src/lib/permissions/usePermissions.ts:26-182`, `src/components/access-control/PermissionToggle.tsx:14-87`, `pages/AccessControl.tsx:13-160`
  - Critério de pronto: gestor busca, filtra por módulo, alterna switches (ocultando `forbidden` e alertando dependências), aplica presets, copia entre papéis, visualiza preview e salva alterações com confirmação
  - Confiança: 🟢

## Tarefas de Teste

- [ ] TT-01, Testar `accessPolicy` cobrindo todos os 7 `TenantStatus`, 8 `SystemAction`, warnings (`restricted`/`readonly`) e lançamento de exceção para status/ação inválida
- [ ] TT-02, Testar `AuthorizationServiceImpl.getNavigationState` (superadmin, `null`, `draft` dentro/fora de `ONBOARDING_PATHS`, `suspended`/`archived`, `past_due`/`cancelled`)
- [ ] TT-03, Executar e validar testes do serviço RBAC (`src/lib/permissions/service.test.ts`), confirmando conversão `role.toLowerCase()` nas RPCs e Demo Mode
- [ ] TT-04, Testar `usePermissions` e `PermissionToggle` (fallback no 1º preset, cálculo `hasUnsavedChanges`, ocultação de `forbidden`, indicador de dependência faltante)
- [ ] TT-05, Executar suíte E2E `tests/e2e/flows/flow13-access-level-navigation.spec.ts` validando bloqueios reais de navegação na SPA

## Ordem Sugerida
1. Domínio puro `accessPolicy` e serviço `AuthorizationServiceImpl` (T-01, T-02).
2. Guards de rota no roteador SPA (T-03).
3. Catálogo RBAC + persistência RPC lowercase (`definitions`, `presets`, `service.ts` — T-04, T-05).
4. Hook e UI de gestão em `/access-control` (`usePermissions`, `PermissionToggle`, `AccessControl` — T-06) + validação E2E.

## Lacunas Pendentes (🔴)
- Decidir correção da chave `'services.register_services'` nos presets de Barbeiro (`src/lib/permissions/presets.ts:98, 125` vs `'services.sell_services'` em `definitions.ts:50`).
- Definir se `copyPermissions` (`usePermissions.ts:111-118`) deve filtrar automaticamente chaves marcadas como `forbidden` no perfil de destino.
- Validar em banco de produção se todas as RPCs críticas rejeitam escrita para tenants em `'past_due'` ou `'cancelled'` (conforme comentário `AuthorizationService.ts:28`).
