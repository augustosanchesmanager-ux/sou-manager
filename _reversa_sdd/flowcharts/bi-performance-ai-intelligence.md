# Fluxograma — Módulo `bi-performance-ai-intelligence`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Pipeline Seguro da Edge Function `ai-analyst` (`daily_diagnosis` e `strategy_copilot`)

```mermaid
flowchart TD
    Req["POST /functions/v1/ai-analyst (Bearer JWT)"] --> Auth["supabase.auth.getUser() + RPC get_auth_access_context()"]
    Auth --> RoleCheck{"superadmin ou role in owner/manager/admin?"}
    RoleCheck -->|"Não"| Deny403["HTTP 403"]
    RoleCheck -->|"Sim"| ModeCheck{"mode === 'strategy_copilot'?"}

    ModeCheck -->|"Sim"| QuotaCheck{"count(ai_usage_logs hoje) >= 20?"}
    QuotaCheck -->|"Sim"| Limit429["HTTP 429 Limite Diário"]
    QuotaCheck -->|"Não"| RpcMetricsCopilot["RPC get_tenant_weekly_metrics(p_tenant_id)"]
    RpcMetricsCopilot --> GeminiCopilot["POST Gemini generateContent (JSON Schema plano 3..5 steps)"]
    GeminiCopilot --> LogCopilot["INSERT ai_usage_logs + retorna StrategyCopilotResponse"]

    ModeCheck -->|"Não (daily_diagnosis)"| CacheCheck{"Existe ai_insights para tenant + reference_date?"}
    CacheCheck -->|"Sim"| CacheHit["INSERT ai_usage_logs (cache_hit, 0 tokens) + retorna cached=true"]
    CacheCheck -->|"Não"| RpcMetricsDiag["RPC get_tenant_weekly_metrics(p_tenant_id)"]
    RpcMetricsDiag --> ColdCheck{"appointment_count === 0?"}
    ColdCheck -->|"Sim"| ColdStart["Upsert COLD_START_CARDS (static-cold-start, 0 tokens)"]
    ColdCheck -->|"Não"| GeminiDiag["POST Gemini generateContent (JSON Schema 3 cards)"]
    GeminiDiag --> SaveInsights["Upsert ai_insights + INSERT ai_usage_logs"]
```

## 2. Consolidação do Cockpit BI e Janelas de Performance

```mermaid
flowchart TD
    BiIn["fetchBiCockpitData(tenant, period)"] --> CashBasis["computeCashBasisFinancials() (separa categoria 'pessoal')"]
    CashBasis --> Goals["computeMonthlyGoalsProgress() (defaults 25k / 350 / 60)"]
    Goals --> Radar["Seleciona productiveStaff.slice(0,4) -> normaliza 5 eixos (0..100)"]

    PerfIn["resolveWindow(dateFrom, dateTo)"] --> Gran{"days <= 31?"}
    Gran -->|"Sim"| DayGran["granularity = 'day'"]
    Gran -->|"Não"| WeekGran["granularity = 'week'"]
    DayGran --> PrevWin["resolvePreviousWindow() (mês cheio anterior ou N dias anteriores)"]
    WeekGran --> PrevWin
```
