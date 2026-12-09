# Plano de Tarefas (Backlog Técnico) — Módulo 9: Eventos, Outbox D8 e Observabilidade

> **Módulo:** `eventos-outbox-observabilidade` (Unidade 25/36 — Módulo Pai)
> **Atenção:** Arquivos canônicos D8 (`domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `domain/events/outbox/supabaseOutbox.ts`) são **somente leitura** em evolução padrão — qualquer divergência aciona STOP em `npm run d8:verify`.

---

## Backlog Operacional e de Verificação

- [ ] **T-09.01 — Verificação Contínua de Integridade D8 (`npm run d8:verify`)** `🟢 CONFIRMADO`
  - Garantir que `supabase/functions/worker-dispatcher/calculate.ts` permaneça 100% sincronizado com `domain/commission/` e que `tests/d8/equivalence.test.ts` passe integralmente.
- [ ] **T-09.02 — Checklist de Secrets do Worker D8 em Produção** `🟢 CONFIRMADO`
  - Confirmar injeção efetiva de `EDGE_JWT_SECRET`, `WORKER_DISPATCH_SECRET`, `APP_URL` e `SUPABASE_PUBLISHABLE_KEYS` antes de validar o ciclo pg_cron → pg_net → `worker-dispatcher` (mitigando o bloqueio conhecido de HTTP `503`).
- [ ] **T-09.03 — Monitoramento de Dead-Letter e Heartbeat no Dashboard `/#/observability`** `🟡 INFERIDO`
  - Validar exibição de métricas de `upsert_worker_heartbeat` e itens em `status = 'dead_letter'` para atuação proativa sem acesso direto ao banco.
- [ ] **T-09.04 — Cobertura de Regressão para `redact.ts` e `ReplayEngine`** `🟢 CONFIRMADO`
  - Garantir testes para referências circulares (`[Circular]`), truncamento em profundidade 4 (`[TRUNCATED]`), preservação de `tenantId` e `dryRun` no `ReplayEngine`.
