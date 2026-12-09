# Plano de Tarefas (Backlog Técnico) — Módulo 8: BI, Performance e Inteligência Artificial

> **Módulo:** `bi-performance-inteligencia-ia` (Unidade 22/36 — Módulo Pai)

---

## 1. Melhorias de Robustez e Observabilidade

- [ ] **T-08.01 — Validar Tratamento de Erros Parciais no `Promise.all` do `fetchBiCockpitData`** `🟢 CONFIRMADO`
  - **Alvo:** `src/modules/bi/biCockpitService.ts:196-250`
  - **Ação:** Verificar se falhas individuais em alguma das 11 queries silenciam indicadores (ex.: `goalsRes` ou `subscriptionsRes`) e expor sinalização estruturada para a UI quando houver degradação parcial.
- [ ] **T-08.02 — Consolidar Cobertura de Testes para `externalComparison.ts` e `snapshot.ts`** `🟢 CONFIRMADO`
  - **Alvo:** `domain/reports/externalComparison.ts`, `src/modules/performance/snapshot.ts`
  - **Ação:** Garantir testes de regressão para fuso `-03:00` em virada de mês/ano bissexto, tolerância `0.01`, delimitador `'whatsapp'` e neutralização de prefixos CSV (`=`, `+`, `-`, `@`).
- [ ] **T-08.03 — Auditar Uso de `CORS_HEADERS = '*'` nas Edge Functions Analíticas** `🟡 INFERIDO`
  - **Alvo:** `supabase/functions/{ai-analyst,gemini-assistant,import-export}/index.ts`
  - **Ação:** Avaliar com o PO se `Access-Control-Allow-Origin` deve ser restrito aos domínios `*.soumanager.com` + `localhost` em vez de `*` (mesmo com autenticação via Bearer JWT).
- [ ] **T-08.04 — Telemetria de Falhas e Latência da API Gemini** `🟢 CONFIRMADO`
  - **Alvo:** `supabase/functions/ai-analyst/index.ts`, `supabase/functions/gemini-assistant/index.ts`
  - **Ação:** Garantir que todos os caminhos de erro HTTP da API Gemini registrem `ai_usage_logs` com `status = 'error'` e duração (`Date.now() - startedAt`) sem expor `GEMINI_API_KEY`.
