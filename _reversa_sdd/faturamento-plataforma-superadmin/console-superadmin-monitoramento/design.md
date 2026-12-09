# Design Técnico — Sub-unidade: Console SuperAdmin e Monitoramento

> **Sub-unidade:** `faturamento-plataforma-superadmin/console-superadmin-monitoramento` (Unidade 30/36)
> **Artefatos de Código:** `pages/{SuperAdmin,SupabaseMonitoring,Support}.tsx`, `src/lib/billing/assistedUpgrade.ts`, `supabase/functions/supabase-usage-monitor/`, `supabase/functions/_shared/usage-monitor-auth.ts`.

---

## 1. Fluxo de Autorização do `supabase-usage-monitor`

```mermaid
flowchart TD
    Req["POST supabase-usage-monitor (Bearer JWT)"] --> Auth["auth.getUser()"]
    Auth --> SA["RPC current_is_super_admin_from_auth_uid()"]
    SA -->|"false"| R403["HTTP 403 Forbidden"]
    SA -->|"true"| Val["validateMetricsPayload(body, max=100, whitelist=6 recursos)"]
    Val -->|"invalido"| R400["HTTP 400 Bad Request"]
    Val -->|"valido"| Save["INSERT usage_logs + avalia alerts -> HTTP 200"]
```

---

## 2. Defesa em Profundidade `🟢 CONFIRMADO`

- A verificação no backend elimina a dependência de claims mutáveis em `user_metadata` (correção registrada como Issue 4 em `_reversa_sdd/code-analysis.md:539`).
- A whitelist fixa de 6 recursos (`database_size`, `requests`, `cpu`, `bandwidth`, `auth_users`, `storage`) impede poluição arbitrária da tabela `usage_logs`.
