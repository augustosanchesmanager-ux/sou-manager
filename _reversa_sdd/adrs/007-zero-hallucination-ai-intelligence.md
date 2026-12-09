# ADR-007 (Retroativo): Camada de Inteligência IA "Zero-Hallucination", Cache Diário e Rate Limit por Tenant

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e implementado em Produção · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Disponibilizar diagnóstico gerencial e copiloto estratégico via LLMs (Google Gemini) para donos de barbearia acarreta três riscos imediatos: invenção de números financeiros (alucinação matemática), explosão de custos com chamadas repetidas ao dashboard e vazamento entre perfis operacionais/tenants.

## Evidências no Git e no Código
- [`docs/adr/ADR-050-smg-barber-intelligence-phase-1.md`](../../docs/adr/ADR-050-smg-barber-intelligence-phase-1.md), [`ADR-057-bi-strategic-copilot-phase-2.md`](../../docs/adr/ADR-057-bi-strategic-copilot-phase-2.md).
- Commits `93e74fb` / `d2a92a3` (`2026-11-19`, PR `#343`), `db73479` (`2026-11-25`, PR `#403`/`#440`), `74b9cba` (`2026-11-26`, PR `#446`/`#447`), `d7c96ab` / `ca478ea` / `910cc15` (`2026-11-30`, PR `#462`), `5e49c5f` (`2026-11-30`, PR `#459`).
- Código: `supabase/functions/{ai-analyst,gemini-assistant}/index.ts`, `src/modules/intelligence/aiAnalystService.ts`, `supabase/config.toml`.

## Decisão
1. **Aterramento Determinístico (Zero-Hallucination):** tanto o diagnóstico semanal quanto o Copiloto Estratégico em `ai-analyst` operam somente sobre agregados determinísticos retornados pela RPC `get_tenant_weekly_metrics(p_tenant_id)`, com `responseSchema` + `responseMimeType: 'application/json'` (`gemini-3.5-flash-lite`, temperaturas `0.2` e `0.35`).
2. **Cache Diário & Cold-Start Estático:** consultas diárias em `ai_insights` evitam recomputação no mesmo dia (fuso `America/Sao_Paulo`) com zero consumo de tokens; tenants novos com `appointment_count === 0` recebem `COLD_START_CARDS` estáticos (`model = 'static-cold-start'`).
3. **Controle de Custo e RBAC (`20/dia`):** `ai-analyst` (`verify_jwt = true`) restringe invocação a `owner`/`manager`/`superadmin`/`admin`; tanto `ai_strategy_copilot` quanto `gemini-assistant` impõem limite de **`20` chamadas diárias por tenant** via `ai_usage_logs` (HTTP `429` ao exceder).

## Consequências
- Previsibilidade financeira no uso da API do Gemini e eliminação de conselhos baseados em números inventados pela LLM.
- Qualquer nova métrica que o gestor queira ver analisada pelo Copiloto precisa primeiro entrar no contrato SQL de `get_tenant_weekly_metrics`.
