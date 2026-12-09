# ADR-003 (Retroativo): Outbox Transacional D7 e Worker Server-Side D8 sem `service_role`

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Certificado em Produção (`v1.6.0` / `v2.0.0` / `v2.2.1`) · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Registrar comissões apenas via Event Bus em memória no navegador tornava o pipeline vulnerável a fechamento de aba, falhas de rede ou duplicidade em retentativas. Por outro lado, rodar um worker assíncrono server-side com chave administrativa `service_role` contornaria todas as barreiras RLS do banco, elevando drasticamente o risco de vazamento ou corrupção cross-tenant.

## Evidências no Git e no Código
- [`docs/adr/ADR-014-transactional-outbox.md`](../../docs/adr/ADR-014-transactional-outbox.md), [`docs/adr/ADR-016-dispatcher-server-side.md`](../../docs/adr/ADR-016-dispatcher-server-side.md) e Emendas 01–04.
- Tags: `v1.6.0-transactional-outbox-d7-certified`, `v2.0.0-d8-production-certified`, `v2.2.1-d8-worker-fix`.
- Commits `4e7abe6` (`2026-08-20`), `523192a` (`2026-09-02`), `70c40cc` (`2026-11-23`, PR `#374` guard F-02), `ba9f5a3` (`2026-11-29`, PR `#457`).
- Código: `application/checkout.ts` (`finance_settle_comanda_and_enqueue`), `domain/events/outbox/supabaseOutbox.ts`, `supabase/functions/worker-dispatcher/`, `scripts/d8/export-core.mjs`.

## Decisão
1. **Atomicidade D7:** o fechamento de comanda (`finance_settle_comanda_and_enqueue`) liquida a comanda e insere o evento em `outbox_items` dentro da **mesma transação PostgreSQL** (`event_id` UNIQUE idempotente).
2. **Worker Server-Side D8 sem `service_role`:** `worker-dispatcher` autentica o scheduler via `x-worker-secret` (`timingSafeEqual`), gera JWT curto com `EDGE_JWT_SECRET` para a role NOLOGIN **`worker_dispatcher`** e envia `SUPABASE_PUBLISHABLE_KEYS` — **nunca `service_role` no data path**.
3. **Concorrência, Recovery e Core Compartilhado:** claim via `FOR UPDATE SKIP LOCKED` (`claim_next_outbox_item`, máx `25`/ciclo), watchdog para itens em `processing` `> 5min`, dead-letter após `5` falhas e sincronia binária garantida com `domain/commission/` via `npm run d8:verify`.
4. **Proteção Client-Side F-02:** `SupabaseOutbox` exige sessão ativa e abre circuit breaker exponencial (`30s`→`300s`) diante de `401`/`403`.

## Consequências
- **Dependência operacional crítica:** se `EDGE_JWT_SECRET` não estiver injetado no Edge Runtime, o worker responde `503` (incidente já documentado na governança D8).
- Alterar regras de cálculo D7/D8 exige preservar todas as 7 Stop Conditions (Amendment-04) e passar pelo harness `tests/d8/`.
