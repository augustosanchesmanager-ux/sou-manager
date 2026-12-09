# ADR-001 (Retroativo): Isolamento Multi-Tenant via RLS e Fonte Confiável de SuperAdmin

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e implementado em Produção · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Em arquitetura SaaS multi-tenant sobre Supabase (PostgREST direto no navegador), qualquer falha em políticas RLS, uso de claims editáveis pelo usuário (`user_metadata`) ou fallback permissivo no cliente pode expor dados entre barbearias (`tenants`) ou escalar privilégios para `superadmin`.

## Evidências no Git e no Código
- [`docs/adr/ADR-003-multi-tenant-isolation.md`](../../docs/adr/ADR-003-multi-tenant-isolation.md) e [`docs/adr/ADR-021-rpc-tenant-scoped-authorization.md`](../../docs/adr/ADR-021-rpc-tenant-scoped-authorization.md).
- Commit `6b62262` (`2026-10-31`, PR `#215` `cf410c2`): *fix(security): derive superadmin from profiles, never user_metadata (F03)*.
- Commit `ed868a6` / `3da60d4` (`2026-11-24`, PRs `#405` / `#407` SEC-006/007): blindagem de `ManagerRoute`, filtros `tenant_id` e RLS de platform billing / `access_requests`.
- Migration `20260813120400_h6_fix_f6_8_current_tenant_status.sql` e `20260914120000_fix_approve_access_request_auth_guard.sql`.
- Código: `context/AuthContext.tsx` (single-flight + fallback SEC-10 sem escalação), `src/lib/supabase/schemas.ts` (`CORE_PUBLIC_TABLES` vs `DOMAIN_TABLES`).

## Decisão
1. Toda tabela de domínio é isolada por `tenant_id` via políticas RLS consumindo helpers `SECURITY DEFINER`: `current_tenant_id_from_auth_uid()` (exigindo `status = 'active'` em `profiles` ou `staff`) e `current_is_super_admin_from_auth_uid()` (lendo apenas tabela persistida, nunca `user_metadata`).
2. O frontend resolve contexto exclusivamente pela RPC `get_auth_access_context`, com proteção single-flight por token, logout apenas em `401` (nunca em `403`) e proibição absoluta de promover `superadmin` no fallback de rede.
3. Tabelas centrais permanecem sempre no schema `public`, enquanto tabelas de domínio suportam roteamento multi-schema opcional via proxy Supabase.

## Consequências
- Perfis `pending` ou `suspended` ficam bloqueados tanto no React (`ProtectedRoute` → `/pending-approval`) quanto no PostgREST (fail-closed).
- Exige atenção contínua em novas migrations para herdar `REVOKE FROM PUBLIC/anon` + check explícito de `auth.uid()` (reforçado na Fase 8 pelo commit `86385d1`).
