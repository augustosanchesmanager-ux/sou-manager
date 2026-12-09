# Requisitos — Sub-unidade: Diagnóstico Semanal e Copiloto Estratégico IA

> **Sub-unidade:** `bi-performance-inteligencia-ia/diagnostico-copiloto-ia` (Unidade 24/36)
> **Módulo Pai:** `bi-performance-inteligencia-ia`
> **Fontes de Evidência:** `supabase/functions/ai-analyst/index.ts:1-200`, `supabase/functions/gemini-assistant/index.ts:9, 27`, `src/modules/intelligence/aiAnalystService.ts:3-100`, `_reversa_sdd/code-analysis.md:438-449, 465-466`, `_reversa_sdd/flowcharts/bi-performance-ai-intelligence.md:5-27`.

---

## 1. Regras de Negócio (RN)

### RN-08B.01 — Autenticação, Resolução de Contexto e RBAC `🟢 CONFIRMADO`
- Implementada em `supabase/functions/ai-analyst/index.ts:102-141`.
- Exige `Authorization: Bearer <jwt>`, valida usuário com `supabase.auth.getUser()` e resolve tenant/role via RPC `get_auth_access_context`.
- Permite acesso apenas a `isSuperAdmin === true` ou `role` em `{'owner', 'manager', 'superadmin', 'admin'}` (`ALLOWED_ROLES`, linha `24`); demais roles recebem HTTP `403`.

### RN-08B.02 — Zero Alucinação Matemática (RPC Determinística) `🟢 CONFIRMADO`
- Tanto `daily_diagnosis` quanto `strategy_copilot` consultam métricas semanais exclusivamente pela RPC `get_tenant_weekly_metrics(p_tenant_id)` (`ai-analyst/index.ts:199-200`).
- O modelo `'gemini-3.5-flash-lite'` (`line 23`) recebe apenas o JSON determinístico da RPC com `responseMimeType: 'application/json'` e `responseSchema` estrito (`temperature: 0.2` no diagnóstico e `0.35` no copiloto).

### RN-08B.03 — Cache Diário e Cold Start Custo Zero (`daily_diagnosis`) `🟢 CONFIRMADO`
- A chave de data (`referenceDate`) é computada em `'America/Sao_Paulo'` (`getSaoPauloDateKey()`, linhas `80-88`).
- Se existir registro em `public.ai_insights` para `(tenant_id, reference_date)`, retorna `cached: true` com `0` tokens e grava `ai_usage_logs(status='cache_hit')`.
- Se `appointment_count === 0` nos últimos 7 dias, persiste e retorna os `3` cards estáticos `COLD_START_CARDS` (`ai-analyst/index.ts:46-71`) com `model = 'static-cold-start'` e custo zero de API Gemini.

### RN-08B.04 — Copiloto Estratégico Interativo (`strategy_copilot`) e Rate Limit `🟢 CONFIRMADO`
- Suporta 4 ações válidas (`VALID_COPILOT_ACTIONS`, linha `26`): `'campaign'`, `'paid_traffic'`, `'goals'` e `'free_chat'`.
- Para `'free_chat'`, exige `prompt` não vazio (truncado a `1000` caracteres, linha `166`); caso contrário retorna HTTP `400`.
- Aplica limite diário server-side `COPILOT_DAILY_LIMIT = 20` (`line 25`) contando registros em `ai_usage_logs` (`feature = 'ai_strategy_copilot'`, `status = 'success'`, desde `00:00:00-03:00`). Ao atingir `>= 20`, retorna HTTP `429`.
- `gemini-assistant` (`supabase/functions/gemini-assistant/index.ts:9, 27`) aplica o mesmo teto `ASSISTANT_DAILY_LIMIT = 20` para modos `'insights'` e `'support'`, adaptando vocabulário por `appSlug`.

### RN-08B.05 — Normalização Defensiva no Front-End `🟢 CONFIRMADO`
- `normalizeAiAnalystResponse` (`src/modules/intelligence/aiAnalystService.ts:59`): limita diagnóstico a até `3` cards não vazios com `alertLevel` em `'info' | 'warning' | 'critical' | 'positive'`.
- `normalizeStrategyCopilotResponse` (`aiAnalystService.ts:93`): normaliza plano com no máximo `6` passos (`steps`), `headline`, `readyMessage` e `kpiToTrack`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Diagnóstico Semanal e Copiloto Estratégico IA

  Cenário: Cold start sem agendamentos nos últimos 7 dias
    Dado que get_tenant_weekly_metrics retorna appointment_count = 0
    Quando um proprietário solicita mode = "daily_diagnosis" sem cache prévio no dia
    Então a Edge Function deve retornar os 3 cards de COLD_START_CARDS
    E não deve consumir a API do Google Gemini

  Cenário: Bloqueio de barbeiro comum no ai-analyst
    Dado que o usuário autenticado possui role = "barber" e is_super_admin = false
    Quando envia POST /functions/v1/ai-analyst
    Então a Edge Function deve responder HTTP 403 ("Acesso restrito a gestores e proprietários.")

  Cenário: Validação de pergunta vazia no modo free_chat
    Dado que um manager solicita mode = "strategy_copilot" com actionType = "free_chat" e prompt vazio
    Quando a Edge Function processa a requisição
    Então deve responder HTTP 400 antes de consultar o Gemini
```
