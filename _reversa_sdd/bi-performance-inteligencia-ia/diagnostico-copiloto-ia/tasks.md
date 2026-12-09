# Tarefas — Sub-unidade: Diagnóstico Semanal e Copiloto Estratégico IA

> **Sub-unidade:** `bi-performance-inteligencia-ia/diagnostico-copiloto-ia` (Unidade 24/36)

---

## Backlog de Execução

- [ ] **ST-08B.01 — Testes Unitários de Normalização (`aiAnalystService.ts`)**
  - Cobrir `normalizeAiAnalystResponse` (truncamento a 3 cards, fallback de `alertLevel`) e `normalizeStrategyCopilotResponse` (máximo 6 passos, campos ausentes).
- [ ] **ST-08B.02 — Verificação de Contrato da RPC `get_tenant_weekly_metrics`**
  - Confirmar que a RPC valida isolamento de tenant e retorna `appointment_count` numérico consistente para o gate de cold start.
- [ ] **ST-08B.03 — Proteção de Concorrência no Cache Diário (`ai_insights`)**
  - Validar que requisições simultâneas no mesmo dia para o mesmo tenant tratam conflito na constraint `UNIQUE(tenant_id, reference_date)` com upsert idempotente sem falhar com HTTP `500`.
- [ ] **ST-08B.04 — Alinhamento de Versão de Modelo Gemini (`gemini-3.5-flash-lite`)**
  - Manter `MODEL_NAME` configurável via env var opcional (com fallback `'gemini-3.5-flash-lite'`) caso seja necessária atualização de modelo sem redeploy de lógica.
