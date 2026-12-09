# Design Técnico — Sub-unidade: Diagnóstico Semanal e Copiloto Estratégico IA

> **Sub-unidade:** `bi-performance-inteligencia-ia/diagnostico-copiloto-ia` (Unidade 24/36)
> **Artefatos de Código:** `supabase/functions/ai-analyst/index.ts`, `supabase/functions/gemini-assistant/index.ts`, `src/modules/intelligence/aiAnalystService.ts`.

---

## 1. Fluxo da Edge Function `ai-analyst`

```mermaid
flowchart TD
    In["POST /functions/v1/ai-analyst (Bearer JWT)"] --> Auth["auth.getUser() + get_auth_access_context()"]
    Auth --> RBAC{"isSuperAdmin ou role in ALLOWED_ROLES?"}
    RBAC -->|"Nao"| R403["HTTP 403"]
    RBAC -->|"Sim"| Mode{"mode == strategy_copilot?"}
    Mode -->|"Sim"| RL{"ai_usage_logs hoje >= 20?"}
    RL -->|"Sim"| R429["HTTP 429"]
    RL -->|"Nao"| RPC1["RPC get_tenant_weekly_metrics"]
    RPC1 --> Gem1["Gemini gemini-3.5-flash-lite (temp 0.35, JSON Schema)"]
    Gem1 --> Log1["INSERT ai_usage_logs + JSON Response"]

    Mode -->|"Nao (daily_diagnosis)"| Cache{"Existe ai_insights (tenant_id, reference_date)?"}
    Cache -->|"Sim"| Hit["Log cache_hit (0 tokens) + retorna cached=true"]
    Cache -->|"Nao"| RPC2["RPC get_tenant_weekly_metrics"]
    RPC2 --> Cold{"appointment_count == 0?"}
    Cold -->|"Sim"| Static["Upsert COLD_START_CARDS (0 tokens)"]
    Cold -->|"Nao"| Gem2["Gemini gemini-3.5-flash-lite (temp 0.2, JSON Schema 3 cards)"]
    Gem2 --> Save["Upsert ai_insights + INSERT ai_usage_logs"]
```

---

## 2. Tabelas e Secrets Envolvidos

| Recurso | Tipo | Papel | Confiança |
|---|---|---|---|
| `public.ai_insights` | Tabela PostgreSQL | Cache diário com `UNIQUE(tenant_id, reference_date)` | `🟢 CONFIRMADO` |
| `public.ai_usage_logs` | Tabela PostgreSQL | Auditoria de uso, tokens, status (`success`, `cache_hit`, `error`) e base para rate-limit diário | `🟢 CONFIRMADO` |
| `get_tenant_weekly_metrics` | RPC PostgreSQL | Fonte determinística de métricas semanais (evita alucinação matemática) | `🟢 CONFIRMADO` |
| `GEMINI_API_KEY` | Edge Function Secret | Credencial server-side da API Gemini (retorna HTTP `503` se ausente) | `🟢 CONFIRMADO` |
