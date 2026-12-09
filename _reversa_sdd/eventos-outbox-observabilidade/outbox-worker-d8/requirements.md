# Requisitos — Sub-unidade: Outbox Transacional e Worker D8

> **Sub-unidade:** `eventos-outbox-observabilidade/outbox-worker-d8` (Unidade 26/36)
> **Módulo Pai:** `eventos-outbox-observabilidade`
> **Fontes de Evidência:** `domain/events/outbox/supabaseOutbox.ts:34-297`, `domain/events/outbox/providers/financeProvider.ts:146`, `supabase/functions/worker-dispatcher/index.ts:37-274`, `supabase/migrations/20260827120000_d8_worker_rpc_surface.sql`, `_reversa_sdd/adrs/003-transactional-outbox-and-d8-worker.md`.

---

## 1. Regras de Negócio (RN)

### RN-09A.01 — Enfileiramento Idempotente e Estados do Outbox `🟢 CONFIRMADO`
- Estados permitidos (`OutboxStatus`, `domain/events/outbox/types.ts:26`): `'pending' | 'processing' | 'published' | 'failed' | 'dead_letter'`.
- `outbox_items.event_id` é `UNIQUE`: tentativas repetidas de enfileirar o mesmo evento de domínio são idempotentes.
- Defaults de retentativa: `retry_max_attempts = 5`, `retry_base_delay_ms = 1000`, `STALE_THRESHOLD_MS = 300_000` (5 minutos).

### RN-09A.02 — Circuit Breaker F-02 no `SupabaseOutbox` Client-Side `🟢 CONFIRMADO`
- Implementada em `domain/events/outbox/supabaseOutbox.ts:112-115, 134, 231, 242-297`.
- `hasActiveSession()` bloqueia queries quando não há sessão válida ou quando o token está dentro de `OUTBOX_SESSION_EXPIRY_SKEW_SECONDS = 30` da expiração, impedindo erros `42501` como role `anon`.
- `classifyOutboxAuthFailure(error)` classifica `401`/`PGRST301` (`unauthenticated`) e `403`/`42501` (`forbidden`), abrindo o circuit breaker com backoff exponencial `min(30s * 2^(failures - 1), 300s)` e fechando automaticamente ao receber novo `access_token` ou sucesso.

### RN-09A.03 — Execução Privilegiada Mínima do `worker-dispatcher` (Sem `service_role`) `🟢 CONFIRMADO`
- Implementada em `supabase/functions/worker-dispatcher/index.ts:4-28, 69-274`.
- Autentica chamadas do agendador (`pg_cron → pg_net`) via `timingSafeEqual(x-worker-secret, WORKER_DISPATCH_SECRET)`.
- Assina JWT próprio com `EDGE_JWT_SECRET` para a role NOLOGIN `worker_dispatcher` e utiliza `SUPABASE_PUBLISHABLE_KEYS` — **nunca `service_role`**.
- Processa até `MAX_TARGETS_PER_CYCLE = 25` itens por execução usando `claim_next_outbox_item` (`FOR UPDATE SKIP LOCKED`), respeitando `retry_next_retry_at`.
- Executa `recover_stale_processing` no início do ciclo e `upsert_worker_heartbeat` ao final.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Outbox Transacional D7 e Worker Server-Side D8

  Cenário: Recuperação de item travado em processing há mais de 5 minutos
    Dado um item em outbox_items com status = "processing" e processing_started_at há 6 minutos
    Quando worker-dispatcher inicia runCycle()
    Então recover_stale_processing() deve devolver o item para status = "pending" antes do claim

  Cenário: Abertura do Circuit Breaker F-02 diante de erro 403
    Dado que o SupabaseOutbox no navegador recebe erro 403/42501 ao consultar outbox_items
    Quando classifyOutboxAuthFailure classifica a falha como "forbidden"
    Então o polling deve pausar por 30s na primeira falha (dobrando até 300s) até surgir novo token ou sucesso
```
