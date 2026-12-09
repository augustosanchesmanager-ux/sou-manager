# `controle-acesso-rbac` — Requisitos

> Unit `3/36` (Caso de uso aninhado em `autenticacao-acesso-tenant/`, layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação operacional derivada de `domain/authorization/accessPolicy.ts`, `application/authorization/AuthorizationService.ts`, `App.tsx`, `pages/AccessControl.tsx`, `src/lib/permissions/{definitions,presets,service,types,usePermissions}.ts` e `src/components/access-control/PermissionToggle.tsx`.

## Visão Geral
Definir e aplicar o modelo de autorização efetiva da plataforma em três frentes integradas: política fail-fast por estado operacional do tenant (`AccessPolicy`), serviço de roteamento e proteção estrutural de rotas SPA (`AuthorizationService` + guards em `App.tsx`), e matriz RBAC granular configurável por barbearia (`role_permissions`) para os perfis operacionais `Barber` e `Receptionist`.

## Responsabilidades
- Avaliar `"Pode?"` a partir do estado do tenant (`TenantStatus`) sem misturar lógica de Feature Flags (`FeatureAvailabilityResolver` responde `"Está habilitada?"` separadamente) (`domain/authorization/accessPolicy.ts:4-20`). 🟢
- Traduzir `EffectiveState` em decisão de navegação (`allowed`, `redirectTo`, `warnings`) para a camada de roteamento sem expor detalhes de domínio para `App.tsx` (`application/authorization/AuthorizationService.ts:4-30`). 🟢
- Aplicar guards declarativos nas rotas privadas (`ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute`) combinando papel, módulo habilitado no app e licenciamento do plano (`App.tsx:118-220`). 🟢
- Permitir ao gestor (`manager` / `superadmin`) configurar `58` permissões granulares em `7` módulos para `Barber` e `Receptionist`, usando `4` presets, cópia entre perfis, busca, preview e reset com trilha de auditoria (`pages/AccessControl.tsx`, `src/lib/permissions/`). 🟢

## Regras de Negócio
- **RN-01 (Mapeamento Total Fail-Fast por Estado do Tenant — `ADR-013 §4.7`):** `accessPolicy.evaluateAccess()` mapeia exaustivamente os `7` estados de `TenantStatus` (`draft → 'onboarding'`, `trial`/`active → 'full'`, `past_due → 'restricted'`, `cancelled → 'readonly'`, `suspended`/`archived → 'none'`), lançando erro explícito para estado ou nível desconhecido; nunca cai em `'active'` por fallback (`domain/authorization/accessPolicy.ts:12-20, 81-106, 125-140`). 🟢
- **RN-02 (Matriz Congelada de `SystemAction`):** `ACTION_LEVELS` restringe as `8` ações (`system.*`) conforme `AccessLevel`: `'system.access'` permite todos exceto `'none'`; `'system.onboarding'` apenas `'onboarding'`; `'system.read'` e `'system.export'` liberam `'full'`, `'restricted'` e `'readonly'`; escrita e mutações críticas (`system.write`, `system.financial`, `system.stock`, `system.cadastral`) exigem exclusivamente `'full'` (erro se ação desconhecida) (`domain/authorization/accessPolicy.ts:41-58, 110-116`). 🟢
- **RN-03 (Warnings derivados para UI em estados limitados):** nível `'restricted'` (`past_due`) emite `['readonly', 'past_due']`; nível `'readonly'` (`cancelled`) emite `['readonly', 'cancelled']`; demais níveis emitem `[]` (`domain/authorization/accessPolicy.ts:125-140`). 🟢
- **RN-04 (Precedência de navegação no `AuthorizationService` — `D-6.0.5-1/2`):** `superadmin` tem bypass total (`accessLevel: 'full'`, `allowed: true`, `redirectTo: null`, `warnings: []`); `tenantStatus === null` libera fluxo para `pendingRegistration`; `'onboarding'` (`draft`) restringe a `ONBOARDING_PATHS` (`/onboarding/provision`, `/onboarding/welcome`, `/onboarding/shop-setup`, `/onboarding/operational-setup`), redirecionando qualquer outra rota para `/onboarding/welcome`; `'none'` (`suspended`/`archived`) bloqueia (`allowed: false → '/pending-approval'`); `'full'`, `'restricted'` e `'readonly'` permitem navegação mantendo warnings em UI (`AuthorizationService.ts:44-54, 88-125`). 🟢
- **RN-05 (Guards estruturais de rota em `App.tsx`):** `ManagerRoute` exige `isManagerAccessRole(accessRole)` senão redireciona para `/dashboard`; `SuperAdminRoute` exige `canAccessSuperAdmin` senão `/dashboard`; `ModuleRoute` exige `isAppModuleEnabled(appSlug, moduleName)` senão `/dashboard`; `FeatureRoute` delega a `<FeatureGuard>` (nunca `403` genérico) (`App.tsx:184-220`). 🟢
- **RN-06 (Gestão exclusiva da matriz RBAC em `/access-control`):** `canManage = canAccessSuperAdmin || accessRole === 'manager'`; qualquer outro perfil recebe card "Acesso Restrito" além do bloqueio de rota (`pages/AccessControl.tsx:45, 106-118`). 🟢
- **RN-07 (Catálogo de `58` permissões, `forbidden` e dependências):** `PERMISSION_DEFINITIONS` define `58` chaves em `7` módulos (`schedule: 9`, `clients: 10`, `services: 8`, `financial: 8`, `team: 10`, `reports: 7`, `communication: 6`). `10` chaves sensíveis são marcadas `forbidden: ['Barber', 'Receptionist']` (`schedule.block_times`, `clients.block_clients`, `services.manage_catalog`, `financial.view_reports`, `financial.process_refunds`, `financial.reconciliation`, `reports.view_managerial`, `reports.view_team_metrics`, `communication.manage_templates` — 9 para ambos, mais `clients.view_own_history` com `forbidden: ['Receptionist']`) e ocultadas via `return null` em `PermissionToggle.tsx:22-24`; `services.sell_products` declara dependência visual em `services.view_stock` (`PermissionToggle.tsx:26-61`). 🟢
- **RN-08 (Contrato lowercase e auditoria em banco):** `fetchRolePermissions`, `saveRolePermissions` e `resetRolePermissions` enviam obrigatoriamente `p_role: role.toLowerCase()` (`'barber'` | `'receptionist'`) porque a tabela `role_permissions` e RPCs filtram de forma case-sensitive; quando não há registros salvos no banco, `usePermissions` aplica fallback sobre o primeiro preset de cada papel (`receptionist_basic` e `barber_basic`), mantendo `originalBarber` vazio para preservar `hasUnsavedChanges` (`src/lib/permissions/service.ts:46-111`, `usePermissions.ts:55-76`). 🟢
- **RN-09 (Modo Demo Local RBAC):** quando sem env Supabase em host local, permissões são lidas e gravadas em `localStorage` na chave `soumanager.local.demo.permissions` indexada por `${tenantId}:${role}` (`src/lib/permissions/service.ts:4-44`). 🟢
- **RN-10 (Achados e inconsistências reais):** (a) `presets.ts:98, 125` lista `'services.register_services'` nos dois presets de Barbeiro enquanto `definitions.ts:50` define `'services.sell_services'`; (b) `copyPermissions` (`usePermissions.ts:111-118`) copia todas as chaves brutas entre perfis sem filtrar permissões `forbidden` no destino (ex.: `clients.view_own_history` de `Barber` para `Receptionist`). 🟢 / 🔴

## Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de Aceite |
|---|---|---|---|
| RF-01 | Avaliar `AccessLevel`, permissões de `SystemAction` e `warnings` a partir de `TenantStatus` | Must | Todos os 7 estados produzem nível exato e falham imediatamente em valor inválido (`accessPolicy`). |
| RF-02 | Calcular decisão de navegação (`NavigationState`) com regras de `superadmin`, pré-tenant e `draft` | Must | `AuthorizationServiceImpl.getNavigationState` devolve `redirectTo` correto em todos os cenários sem acoplar React. |
| RF-03 | Aplicar composição de guards de rota (`ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute`) | Must | Tentativa de acesso sem papel/módulo/plano redireciona ou renderiza guard sem vazar dados da tela protegida. |
| RF-04 | Carregar e exibir matriz configurável de permissões para `Barber` e `Receptionist` | Should | Gestor visualiza todos os 7 módulos (`ALL_MODULES`), barra de busca e contadores por perfil/módulo. |
| RF-05 | Aplicar `4` presets oficiais, alternar toggles com aviso de dependência e ocultar chaves `forbidden` | Should | `PermissionToggle` não renderiza itens `forbidden` para o perfil e exibe ícone/texto amarelo se dependência estiver desmarcada. |
| RF-06 | Persistir alterações e redefinir padrões no Supabase via RPCs lowercase com auditoria | Should | `saveAll()` e `resetToDefault()` chamam `upsert_role_permissions` e `reset_role_permissions_to_default`, mantendo estado `hasUnsavedChanges` sincronizado. |
| RF-07 | Permitir preview do perfil e cópia de permissões entre `Barber` e `Receptionist` | Could | Botões de Preview e Cópia funcionam na UI `/access-control` sem erros de estado. |
| RF-08 | Suportar leitura/escrita RBAC em `localStorage` no Modo Demo Local | Could | Sem env Supabase em localhost, mudanças sobrevivem reload na chave `soumanager.local.demo.permissions`. |

## Requisitos Não Funcionais

| Tipo | Requisito inferido | Evidência no código | Confiança |
|---|---|---|---|
| Segurança / Confiabilidade | Política fail-fast sem fallback silencioso (`ELSE → active`) em `accessPolicy` e `AuthorizationService` | `domain/authorization/accessPolicy.ts:81-116, 137-139`, `application/authorization/AuthorizationService.ts:119-123` | 🟢 |
| Segurança / Auditoria | Controle estrito lowercase (`p_role: role.toLowerCase()`), proteção `canManage` em dupla camada (`ManagerRoute` + UI) e registro em `role_permissions_audit` | `src/lib/permissions/service.ts:46-111`, `pages/AccessControl.tsx:45, 106-118`, `docs/security/SECURITY_AUDIT_RLS.md:83` | 🟢 |
| Desempenho de Carregamento | Carregamento paralelo de permissões de `Barber` e `Receptionist` via `Promise.all` controlado por `loadedRef` | `src/lib/permissions/usePermissions.ts:35, 42-45, 85-89` | 🟢 |

> Inferido a partir do código. Validar enforcement efetivo de escrita em RPCs para tenants `past_due`/`cancelled` (`AuthorizationService.ts:28`) com o banco em produção.

## Critérios de Aceitação

```gherkin
Dado um tenant em status "draft" e usuário gestor comum autenticado
Quando tenta acessar /dashboard ou /schedule via AuthorizationService.getNavigationState
Então allowed é true e redirectTo aponta obrigatoriamente para /onboarding/welcome.

Dado um tenant em status "suspended" ou "archived" e usuário não-superadmin
Quando AuthorizationService.getNavigationState avalia qualquer rota
Então allowed retorna false e redirectTo força navegação para /pending-approval.

Dado um tenant em status "cancelled" e usuário gestor comum
Quando AuthorizationService.getNavigationState e accessPolicy avaliam o acesso
Então accessLevel é "readonly", warnings contém ["readonly", "cancelled"], system.read e system.export retornam true, mas system.write retorna false.

Dado um status de tenant desconhecido passado para accessPolicy.evaluateAccess
Quando a função executa
Então lança Error explícito sem aplicar fallback para "full" ou "active".

Dado um gestor em /access-control editando permissões de Barber
Quando busca, alterna permissões ou aplica o preset "barber_experienced" e confirma o salvamento
Então upsert_role_permissions é chamado com p_role = "barber" e payload [{ permission_key, enabled }], gravando auditoria no banco e zerando hasUnsavedChanges.

Dado o componente PermissionToggle renderizando "clients.view_own_history" para Receptionist
Quando o componente verifica permission.forbidden.includes(role)
Então retorna null sem exibir o toggle para a recepcionista.
```

## Prioridade (MoSCoW)

| Requisito | MoSCoW | Justificativa |
|---|---|---|
| `AccessPolicy` fail-fast e `AuthorizationService` (RF-01, RF-02) | Must | Núcleo de decisão de acesso por ciclo de vida do tenant em toda rota privada |
| Guards de rota em `App.tsx` (RF-03) | Must | Impede acesso de perfis não gerenciais/não superadmin às telas administrativas e de plataforma |
| Gestão RBAC granular (`definitions`, `presets`, `service` — RF-04..RF-06) | Should | Essencial para delegação segura de equipe, mas depende de operação na tela `/access-control` |
| Preview, cópia cruzada e Demo Mode RBAC (RF-07, RF-08) | Could | Conveniências de UX e ambiente de desenvolvimento local |

## Rastreabilidade de Código

| Arquivo | Função / Classe | Cobertura |
|---|---|---|
| `domain/authorization/accessPolicy.ts` | `evaluateAccess`, `can`, `getWarnings`, `ACTION_LEVELS` | 🟢 |
| `application/authorization/AuthorizationService.ts` | `AuthorizationServiceImpl`, `ONBOARDING_PATHS`, `BLOCKED_ROUTE` | 🟢 |
| `App.tsx` | `ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute`, `FeatureRoute` | 🟢 |
| `pages/AccessControl.tsx` | `AccessControl`, `ALL_MODULES`, `handleSave`, `handleCopyPermissions`, `handleResetBarber`/`Receptionist` | 🟢 |
| `src/lib/permissions/usePermissions.ts` | `usePermissions` (`loadPermissions`, `updatePermission`, `applyPreset`, `copyPermissions`, `saveAll`, `resetToDefault`) | 🟢 |
| `src/lib/permissions/definitions.ts` | `PERMISSION_DEFINITIONS` (58), `MODULE_LABELS`, `getPermissionsByModule`, `getPermissionByKey` | 🟢 |
| `src/lib/permissions/presets.ts` | `PERMISSION_PRESETS` (4 presets), `getPresetsByRole`, `getPresetById` | 🟢 |
| `src/lib/permissions/service.ts` | `fetchRolePermissions`, `saveRolePermissions`, `resetRolePermissions` | 🟢 |
| `src/components/access-control/PermissionToggle.tsx` | `PermissionToggle` (bloqueio de exibição `forbidden` + alerta `dependencies`) | 🟢 |
