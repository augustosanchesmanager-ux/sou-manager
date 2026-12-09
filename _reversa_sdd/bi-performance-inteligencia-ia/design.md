# Design Técnico — Módulo 8: BI, Performance e Inteligência Artificial

> **Módulo:** `bi-performance-inteligencia-ia` (Unidade 22/36 — Módulo Pai)
> **Padrões:** Consultas paralelas multi-tabela (`Promise.all`), agregação client-side pura (`biAnalyticsHelpers.ts`, `snapshot.ts`, `externalComparison.ts`), Edge Functions Deno (`ai-analyst`, `gemini-assistant`, `import-export`) com JSON Schema estrito no Gemini e RPC determinística (`get_tenant_weekly_metrics`).

---

## 1. Arquitetura de Alto Nível

```mermaid
flowchart TD
    UI_BI["Paginas: StrategicDashboard / Performance / Reports"] --> Svc_BI["biCockpitService.ts + snapshot.ts"]
    UI_BI --> ExtComp["externalComparison.ts (Parser CSV/WhatsApp)"]
    UI_BI --> Edge_Exp["Edge Function: import-export (ExcelJS)"]
    UI_BI --> Edge_AI["Edge Function: ai-analyst (daily_diagnosis / strategy_copilot)"]
    UI_BI --> Edge_Gem["Edge Function: gemini-assistant (insights / support)"]

    Svc_BI --> PG_Read["PostgreSQL (transactions, appointments, comandas, staff, tenant_goals)"]
    Edge_Exp --> PG_Read
    Edge_AI --> RPC_Metrics["RPC: get_tenant_weekly_metrics(p_tenant_id)"]
    Edge_AI --> PG_Cache["PostgreSQL: ai_insights + ai_usage_logs"]
    Edge_AI --> Gemini["Google Gemini API (gemini-3.5-flash-lite)"]
    Edge_Gem --> PG_Cache
    Edge_Gem --> Gemini
```

---

## 2. Componentes e Responsabilidades

| Componente | Arquivo | Papel Técnico | Confiança |
|---|---|---|---|
| **BI Cockpit Service** | `src/modules/bi/biCockpitService.ts` | Carrega 11 consultas em paralelo via `getClientForTable` + `supabase`, calcula KPIs de caixa, timeline, composição, metas e radar da equipe | `🟢 CONFIRMADO` |
| **Performance Snapshot** | `src/modules/performance/snapshot.ts` | Resolve janelas contíguas em `-03:00`, granularidade `day/week` e sinalização de truncamento (`MAX_DISPLAY_RECORDS = 500`) | `🟢 CONFIRMADO` |
| **External Comparison** | `domain/reports/externalComparison.ts` | Parse de planilhas/WhatsApp, matching com tolerância `0.01`, normalização NFD e proteção contra fórmulas CSV | `🟢 CONFIRMADO` |
| **AI Analyst Client** | `src/modules/intelligence/aiAnalystService.ts` | Normaliza respostas da Edge Function (até `3` cards no diagnóstico; até `6` passos no copiloto) | `🟢 CONFIRMADO` |
| **Edge: `ai-analyst`** | `supabase/functions/ai-analyst/index.ts` | Auth JWT + RBAC, cache diário (`ai_insights`), cold start estático, rate limit (`20`/dia), RPC determinística e chamada Gemini JSON Schema | `🟢 CONFIRMADO` |
| **Edge: `gemini-assistant`** | `supabase/functions/gemini-assistant/index.ts` | Proxy autenticado Gemini (`insights` / `support`) com rate limit `20`/dia via `ai_usage_logs` | `🟢 CONFIRMADO` |
| **Edge: `import-export`** | `supabase/functions/import-export/index.ts` | Validação de sessão + perfil `active`, isolamento de `tenant_id` e geração `.xlsx` com `ExcelJS` | `🟢 CONFIRMADO` |

---

## 3. Decisões Arquiteturais Vinculadas

- **ADR-007 (`_reversa_sdd/adrs/007-zero-hallucination-ai-intelligence.md`):** Separação estrita entre cálculo matemático (PostgreSQL RPC `get_tenant_weekly_metrics`) e redação estratégica (Gemini `gemini-3.5-flash-lite` com `responseSchema`), com cache diário e cold-start gratuito. `🟢 CONFIRMADO`.
- **Isolamento de `import-export`:** Usa `SUPABASE_SERVICE_ROLE_KEY` apenas após validar o JWT do usuário com `userClient.auth.getUser()`, checar `profile.status === 'active'` e travar `effectiveTenantId = profile.tenant_id` para não-superadmins (`import-export/index.ts:76-126`). `🟢 CONFIRMADO`.
