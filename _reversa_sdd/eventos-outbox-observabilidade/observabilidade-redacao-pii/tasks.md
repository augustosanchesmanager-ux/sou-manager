# Tarefas — Sub-unidade: Observabilidade e Redação PII

> **Sub-unidade:** `eventos-outbox-observabilidade/observabilidade-redacao-pii` (Unidade 27/36)

---

## Backlog de Execução

- [ ] **ST-09B.01 — Testes Unitários de Redação PII (`src/lib/observability/redact.ts`)**
  - Cobrir todos os 6 padrões inline (`Bearer`, JWT, query string, e-mail, CPF, telefone BR), preservação de `tenantId`, profundidade `4` e `WeakSet` circular.
- [ ] **ST-09B.02 — Testes Unitários de `ReplayEngine`** (`domain/events/replayEngine.ts`)
  - Validar lotes de `100`, upcasting de `eventTypeVersion`, deduplicação financeira e modo `dryRun`.
- [ ] **ST-09B.03 — Revisar Controle de Acesso da Rota `/#/observability`** (`pages/Observability.tsx`)
  - Garantir que apenas gestores/superadmins visualizem logs e métricas técnicas em produção.
