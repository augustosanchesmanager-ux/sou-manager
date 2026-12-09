# `autenticacao-acesso-tenant` — Contratos Externos e de Banco

> Unit `1/36` · Contratos RPC, RLS, Variáveis de Ambiente e Eventos de Domínio (`🟢 CONFIRMADO`).

## 1. Contratos RPC PostgreSQL (`public.*`)

### 1.1 `get_auth_access_context()`
- **Origem:** `supabase/migrations/20260308_multitenant_hotfix.sql:31`
- **Segurança:** `SECURITY DEFINER`, lê `auth.uid()` do JWT autenticado.
- **Saída (`TABLE`):**
  - `tenant_id`: `uuid | null`
  - `access_role`: `'superadmin' | 'manager' | 'barber' | 'receptionist' | 'unknown'`
  - `profile_status`: `'pending' | 'active' | 'suspended'`
  - `is_super_admin`: `boolean`

### 1.2 `provision_new_tenant(p_user_id, p_tenant_name, p_first_name, p_last_name, p_app_slug)`
- **Origem:** `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql:16-96`
- **Segurança:** `SECURITY DEFINER`, `SET search_path = public`, `REVOKE` de `PUBLIC` e `anon`, `GRANT` apenas a `authenticated`. Exige `auth.uid() IS NOT NULL` e `p_user_id IS NOT DISTINCT FROM auth.uid()`.
- **Entrada:**
  - `p_user_id: uuid`
  - `p_tenant_name: text`
  - `p_first_name: text`
  - `p_last_name: text`
  - `p_app_slug: text = 'barber'`
- **Saída (`JSONB`):** `{ "tenant_id": uuid, "slug": text, "already_exists": boolean }`
- **Efeito idempotente:** se perfil já possuir `tenant_id`, retorna registro existente sem duplicar tenant. Caso contrário, cria `tenants(status='draft', plan='pro')`, upsert em `profiles(role='manager', status='active')`, upsert em `user_tenants(is_primary=true)` e `tenant_settings`.

### 1.3 `approve_access_request(p_request_id)`
- **Origem:** `supabase/migrations/20261103153000_concurrency_race_condition_hardening.sql:155`, `20260914120000_fix_approve_access_request_auth_guard.sql`
- **Segurança:** `SECURITY DEFINER`, exige `auth.uid() IS NOT NULL` e `current_is_super_admin_from_auth_uid() = true`; aplica `SELECT ... FOR UPDATE`; sem `anon` no proacl.
- **Entrada:** `p_request_id: uuid` · **Saída:** `VOID` (erro `P0001` para não-superadmin).

### 1.4 `get_role_permissions`, `upsert_role_permissions`, `reset_role_permissions_to_default`
- **Origem:** `src/lib/permissions/service.ts:46-106`, `docs/security/SECURITY_AUDIT_RPC.md:76-82`
- **Contrato importante:** `p_role` deve ser enviado sempre em **lowercase** (`'barber'` | `'receptionist'`); filtro SQL é case-sensitive.
- **`upsert_role_permissions` payload:** `{ p_tenant_id: uuid, p_role: text, p_permissions: Array<{ permission_key: string, enabled: boolean }> }`.

### 1.5 `sync_expired_trial_for_current_tenant` & `get_my_pending_invite_token`
- **Origem:** `src/context/TenantContext.tsx`, `context/AuthContext.tsx:436-445`, `20261120203000`
- **Papel:** sincronização automática de trial expirado para `past_due` (carência 5d) e detecção de convite pendente para redirect em `#/accept-invite/<token>`.

---

## 2. Helpers RLS (`SECURITY DEFINER`)

| Função SQL | Regra Inviolável |
|---|---|
| `current_tenant_id_from_auth_uid()` | Resolve `tenant_id` via `profiles`/`staff` exigindo `status = 'active'` (`20260813120400`). |
| `current_is_super_admin_from_auth_uid()` | Verifica superadmin ativo exclusivamente na tabela `profiles` persistida — nunca em `user_metadata` (`20261030120200`). |

---

## 3. Eventos de Domínio Emitidos

| Evento | Origem | Quando é Emitido |
|---|---|---|
| `TenantCreated` | `application/tenantProvisioning.ts:93` | Quando `provision_new_tenant` retorna `alreadyExists === false`. |
| `TenantTrialStarted` / `TenantSubscription*` | `application/tenant/tenantLifecycleService.ts` | Nas transições oficiais do agregado `Tenant` via `TenantLifecycleService`. |

---

## 4. Contrato de Variáveis de Ambiente & Storage Local

- **Obrigatórias em produção:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- **Opcionais de roteamento:** `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` (`'1' | 'true'`), `VITE_APP_HOSTNAME_MAP` (JSON hostname → `AppSlug`), `VITE_LOCAL_APP_SLUG`, `VITE_APP_PUBLIC_HOSTNAME_MAP`.
- **Chaves `localStorage` (Demo Mode):** `soumanager.local.demo.session`, `soumanager.local.demo.db`, `soumanager.local.demo.permissions`.
