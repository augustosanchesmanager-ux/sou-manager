# Requisitos — Sub-unidade: Console SuperAdmin e Monitoramento

> **Sub-unidade:** `faturamento-plataforma-superadmin/console-superadmin-monitoramento` (Unidade 30/36)
> **Módulo Pai:** `faturamento-plataforma-superadmin`
> **Fontes de Evidência:** `pages/SuperAdmin.tsx`, `pages/SupabaseMonitoring.tsx`, `pages/Support.tsx`, `src/lib/billing/assistedUpgrade.ts`, `supabase/functions/supabase-usage-monitor/`, `supabase/functions/_shared/usage-monitor-auth.ts:24-120`, `_reversa_sdd/code-analysis.md:532, 539`.

---

## 1. Regras de Negócio (RN)

### RN-10B.01 — Acesso Restrito por `SuperAdminRoute` e RPC Autoritativa `🟢 CONFIRMADO`
- Rotas administrativas (`/super-admin`, monitoramento Supabase) são protegidas pelo guard `SuperAdminRoute` no SPA e por `current_is_super_admin_from_auth_uid()` no backend.
- **Nunca confiar em `user_metadata`:** `usage-monitor-auth.ts:50-66` valida exclusivamente via JWT autenticado + RPC `current_is_super_admin_from_auth_uid()` / claims confiáveis (`app_metadata`).

### RN-10B.02 — Validação de Lote de Métricas no `supabase-usage-monitor` `🟢 CONFIRMADO`
- `validateMetricsPayload` (`supabase/functions/_shared/usage-monitor-auth.ts:61, 76`) valida:
  - Whitelist de `AllowedResourceType`: `'database_size' | 'requests' | 'cpu' | 'bandwidth' | 'auth_users' | 'storage'`;
  - Tamanho máximo do lote: `MAX_METRICS_PER_BATCH = 100`.
- Persiste registros validados em `usage_logs` e gera registros em `alerts` quando limites operacionais são ultrapassados.

### RN-10B.03 — Upgrade Assistido de Plano (`activateAssistedPlanUpgrade`) `🟢 CONFIRMADO`
- Implementado em `src/lib/billing/assistedUpgrade.ts` sobre o Stack A (`subscriptions`, `tenants.plan`), substituindo operações manuais nas tabelas legadas `platform_*` (ADR-055).

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Console SuperAdmin e Monitoramento Supabase

  Cenário: Rejeição de lote de métricas acima de 100 itens
    Dado um SuperAdmin autenticado enviando 101 métricas para supabase-usage-monitor
    Quando validateMetricsPayload analisa o payload
    Então a requisição deve ser rejeitada por exceder MAX_METRICS_PER_BATCH (100)

  Cenário: Rejeição de tipo de recurso fora da whitelist
    Dado um payload contendo resource_type = "custom_invalid"
    Quando validateMetricsPayload valida o lote
    Então o payload deve ser recusado antes de qualquer escrita em usage_logs
```
