# `controle-acesso-rbac` — Design Técnico

> Unit `3/36` · Caso de uso aninhado em `autenticacao-acesso-tenant/`.

## Interface

### Domínio & Serviço de Autorização (`🟢 CONFIRMADO`)

| Símbolo | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `accessPolicy.evaluateAccess` | `({ tenantStatus, subscriptionStatus? })` | `AccessLevel` | Mapeia todos os 7 `TenantStatus`; lança erro em valor desconhecido. |
| `accessPolicy.can` | `(action: SystemAction, level: AccessLevel)` | `boolean` | Consulta matriz `ACTION_LEVELS`; lança erro em ação desconhecida. |
| `accessPolicy.getWarnings` | `(level: AccessLevel)` | `AccessWarning[]` | `restricted → ['readonly', 'past_due']`, `readonly → ['readonly', 'cancelled']`, outros `[]`. |
| `authorizationService.getNavigationState` | `(input: NavigationStateInput)` | `NavigationState` | Orquestra `EffectiveAccessService`, aplica regras de `superadmin`/`null`/nível e retorna `redirectTo`. |
| `authorizationService.resolveRoute` | `(input: NavigationStateInput)` | `string \| null` | Atalho retornando apenas `redirectTo`. |

### Módulo RBAC Granular & RPCs (`🟢 CONFIRMADO`)

| Símbolo / RPC | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `usePermissions` | `()` | `UsePermissionsReturn` | Gerencia estados `Barber`/`Receptionist`, `original*`, `loading`, `saving`, `hasUnsavedChanges`. |
| `fetchRolePermissions` | `(tenantId: string, role: PermissionRole)` | `Promise<Record<string, boolean>>` | Chama RPC `get_role_permissions` com `p_role: role.toLowerCase()` (ou `localStorage` demo). |
| `saveRolePermissions` | `(tenantId: string, role: PermissionRole, permissions: Record<string, boolean>)` | `Promise<void>` | Converte mapa para array `{ permission_key, enabled }` e chama `upsert_role_permissions`. |
| `resetRolePermissions` | `(tenantId: string, role: PermissionRole)` | `Promise<void>` | Chama `reset_role_permissions_to_default` e recarrega estado via `loadPermissions()`. |
| `getPermissionsByModule` / `getPermissionByKey` / `getModulePermissionsCount` | `(module)` / `(key)` / `(module, enabledKeys)` | `PermissionDefinition[]` / `PermissionDefinition \| undefined` / `{ total, active }` | Helpers puros sobre `PERMISSION_DEFINITIONS` (58 itens). |
| `PermissionToggle` | `{ permission, enabled, role, allPermissions, onToggle }` | `ReactNode \| null` | Oculta item se `permission.forbidden?.includes(role)`; destaca aviso se dependência desligada. |
| RPCs PostgreSQL | `get_role_permissions`, `upsert_role_permissions`, `reset_role_permissions_to_default` | Linhas `{ permission_key, enabled }` / `void` | Armazena roles em lowercase e audita mudanças em `role_permissions_audit`. |

## Fluxo Principal
1. **Autorização estrutural na navegação (`App.tsx`):**
   - `ProtectedRoute` passa `{ tenantStatus, plan, pathname, isSuperAdmin }` para `authorizationService.getNavigationState()`.
   - `AuthorizationService` delega a `effectiveAccessService.resolve()` (que combina `accessPolicy` e `FeatureAvailabilityResolver`). Se `redirectTo` vier preenchido (`/onboarding/welcome` ou `/pending-approval`), redireciona imediatamente.
   - Nas rotas internas, `ManagerRoute` (`isManagerAccessRole(accessRole)`), `SuperAdminRoute` (`canAccessSuperAdmin`), `ModuleRoute` (`isAppModuleEnabled`) e `FeatureRoute` (`<FeatureGuard>`) filtram o acesso conforme perfil, vertical e plano.
2. **Carregamento e edição da matriz RBAC (`pages/AccessControl.tsx` + `usePermissions.ts`):**
   - Ao montar em `/access-control`, `AccessControl` verifica `canManage` (`canAccessSuperAdmin || accessRole === 'manager'`).
   - `usePermissions` dispara `Promise.all([fetchRolePermissions(tenantId, 'Barber'), fetchRolePermissions(tenantId, 'Receptionist')])` controlado por `loadedRef`.
   - Para cada papel sem registros salvos no banco (`Object.keys(data).length === 0`), preenche em tela com o primeiro preset (`getPresetsByRole(role)[0]`), mantendo `original*` com os valores brutos do banco para que o botão Salvar reconheça pendência se o gestor quiser gravar.
   - Usuário filtra por módulo (`ALL_MODULES`), busca texto por label/descrição/módulo, alterna switches no `PermissionToggle`, visualiza preview ou aplica presets, e confirma gravação chamando `saveAll()` → `saveRolePermissions()` em paralelo para ambos os perfis.

## Fluxos Alternativos
- **Acesso negado na UI (`AccessControl.tsx:106-118`):** se componente for montado sem `canManage`, exibe painel de "Acesso Restrito" sem disparar ações administrativas.
- **Redefinição ao padrão (`AccessControl.tsx:76-93`):** gestor reseta individualmente `'Barber'` ou `'Receptionist'` via `resetToDefault(role)`, invocando `reset_role_permissions_to_default` e recarregando os mapas.
- **Cópia cruzada (`AccessControl.tsx:94-104`):** `handleCopyPermissions` clona o mapa de permissões de `'Barber'` para `'Receptionist'` (ou inverso) em memória antes do `saveAll`.
- **Erro na busca inicial (`usePermissions.ts:77-80`):** falha RPC define `error = 'Erro ao carregar permissoes.'` mantendo `loading = false`.
- **Modo Demo Local (`service.ts:16-44, 71-100`):** sem env Supabase em host local, lê/grava diretamente em `window.localStorage` (`soumanager.local.demo.permissions`).

## Dependências
- **`EffectiveAccessService` (`application/authorization/EffectiveAccessService.ts`) e `FeatureAvailabilityResolver` (`domain/authorization/`):** compõem `EffectiveState` consumido por `AuthorizationService`.
- **Componentes filhos em `src/components/access-control/`:** `ProfileColumn`, `PresetSelector`, `PermissionPreview`, `ModuleSection`, `PermissionToggle`.
- **RPCs & Auditoria SQL:** `role_permissions` e `role_permissions_audit` (ver `docs/security/SECURITY_AUDIT_RLS.md` / `RPC.md`).

## Decisões de Design Identificadas

| Decisão | Evidência no código | Confiança |
|---|---|---|
| Desacoplamento estrito entre política de estado (`accessPolicy`) e catálogo de features (`featureAvailability`) | `domain/authorization/accessPolicy.ts:8-10` | 🟢 |
| Mapeamento `switch` exaustivo com exceção explícita em estado/nível/ação desconhecida | `domain/authorization/accessPolicy.ts:81-140`, `AuthorizationService.ts:119-123` | 🟢 |
| `App.tsx` não importa `EffectiveAccessService`, falando apenas com `AuthorizationService.getNavigationState` | `application/authorization/AuthorizationService.ts:4-13`, `App.tsx:165-174` | 🟢 |
| Normalização `role.toLowerCase()` encapsulada no `service.ts` para proteger contrato case-sensitive do SQL | `src/lib/permissions/service.ts:48-49, 83, 104` | 🟢 |
| Separação entre guards estruturais de rota (Admin/Gestor via `ManagerRoute`) e permissões granulares de operação (`Barber`/`Receptionist`) | `App.tsx:184-190`, `pages/AccessControl.tsx:13-35` | 🟢 |

## Estado Interno
- **`usePermissions`:** `barberPerms`, `receptionistPerms`, `originalBarber`, `originalReceptionist`, `loading`, `saving`, `error`, `loadedRef` e comparação `hasUnsavedChanges = JSON.stringify(...) !== JSON.stringify(...)`.
- **`AccessControl.tsx`:** `searchQuery`, `activeModuleFilter` (`PermissionModule | 'all'`), `toast`, estados de confirmação (`isSaveConfirmOpen`, `isCopyConfirmOpen`, `copyDirection`) e modal de preview (`isPreviewOpen`, `previewRole`).

## Observabilidade
- `role_permissions_audit` no PostgreSQL grava alterações por trigger (`id`, `tenant_id`, `role`, `permission_key`, `old_enabled`, `new_enabled`, `changed_by`, `changed_at`).
- Erros de leitura/salvamento/reset no cliente são logados via `console.error` (`src/lib/permissions/service.ts`, `usePermissions.ts`) e sinalizados por componente `<Toast>`.

## Riscos e Lacunas
- 🔴 **Chave órfã em presets de Barbeiro (`src/lib/permissions/presets.ts:98, 125`):** `'services.register_services'` não existe em `PERMISSION_DEFINITIONS` (`definitions.ts:50` define `'services.sell_services'`).
- 🟡 **Cópia cruzada sem sanitização de `forbidden` (`usePermissions.ts:111-118`):** `copyPermissions('Barber', 'Receptionist')` copia também `clients.view_own_history` (que possui `forbidden: ['Receptionist']`), ficando oculta na UI mas enviada no JSON do `saveAll()`.
- 🟡 **Aviso passivo de dependência (`PermissionToggle.tsx:26-61`):** `hasMissingDeps` apenas exibe ícone amarelo e tooltip explicativo, permitindo ativar `services.sell_products` sem `services.view_stock`.
- 🔴 **Enforcement efetivo server-side para estados `past_due`/`cancelled` (`AuthorizationService.ts:28`):** comentário registra delegação do bloqueio efetivo de escrita às RPCs PostgreSQL; validar cobertura completa em produção por auditoria SQL.
