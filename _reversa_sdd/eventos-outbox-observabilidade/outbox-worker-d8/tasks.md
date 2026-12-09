# Tarefas — Sub-unidade: Outbox Transacional e Worker D8

> **Sub-unidade:** `eventos-outbox-observabilidade/outbox-worker-d8` (Unidade 26/36)

---

## Backlog de Execução

- [ ] **ST-09A.01 — Executar `npm run d8:verify` e `tests/d8/equivalence.test.ts` em Todo Ciclo de Release** `🟢 CONFIRMADO`
  - Garantir aderência integral às 7 Stop Conditions da Amendment-04.
- [ ] **ST-09A.02 — Validar Injeção de `EDGE_JWT_SECRET` no Edge Runtime de Produção** `🟢 CONFIRMADO`
  - Mitigar o bloqueio conhecido de HTTP `503` sem criar secrets com prefixo `SUPABASE_`.
- [ ] **ST-09A.03 — Validar Manutenção de Jobs `pg_cron` via `cron.unschedule()` + `cron.schedule()`** `🟢 CONFIRMADO`
  - Garantir que nenhum runbook ou migration utilize `UPDATE` direto em `cron.job`.
