# Design Técnico — Módulo 9: Eventos, Outbox D8 e Observabilidade

> **Módulo:** `eventos-outbox-observabilidade` (Unidade 25/36 — Módulo Pai)
> **ADR Vinculado:** `_reversa_sdd/adrs/003-transactional-outbox-and-d8-worker.md`

---

## 1. Arquitetura do Pipeline de Eventos e Worker D8

```mermaid
flowchart TD
    Sched["pg_cron / pg_net"] -->|"POST + x-worker-secret"| WD["Edge Function: worker-dispatcher"]
    WD -->|"JWT role=worker_dispatcher (EDGE_JWT_SECRET)"| RPC_Rec["RPC: recover_stale_processing"]
    RPC_Rec --> RPC_Claim["RPC: claim_next_outbox_item (FOR UPDATE SKIP LOCKED, max 25)"]
    RPC_Claim --> RPC_Ctx["RPC: get_financial_operation_context"]
    RPC_Ctx --> Core["Core D8 Puro (calculateCommissionRecordsFromContext)"]
    Core --> RPC_Idemp["RPC: exists_commission_record -> insert_commission_record"]
    RPC_Idemp --> RPC_Done["RPC: mark_outbox_item_processed('published')"]
    RPC_Done --> RPC_HB["RPC: upsert_worker_heartbeat"]

    Front["SPA EventBus + SupabaseOutbox (polling 5s)"] --> CB["Circuit Breaker F-02 (30s -> 300s em 401/403)"]
    Front --> Obs["Observabilidade (src/lib/observability/redact.ts)"]
    Obs --> UI_Obs["Dashboard /#/observability"]
```

---

## 2. Constantes e Parâmetros Operacionais Confirmados `🟢 CONFIRMADO`

| Parâmetro | Valor | Origem |
|---|---|---|
| `WORKER_ID` | `'worker-dispatcher'` | `supabase/functions/worker-dispatcher/index.ts:37` |
| `MAX_TARGETS_PER_CYCLE` | `25` | `supabase/functions/worker-dispatcher/index.ts:38` |
| `DISPATCH_INTERVAL_MS` | `5_000` (5s) | `src/bootstrap/eventInfrastructure.ts:61` |
| `STALE_THRESHOLD_MS` | `300_000` (5 min) | `domain/events/outbox/supabaseOutbox.ts:92-115` |
| `retry_max_attempts` / `retry_base_delay_ms` | `5` / `1000ms` | `domain/events/outbox/supabaseOutbox.ts:92-115` |
| `OUTBOX_AUTH_BREAKER_BASE_MS` / `MAX_MS` | `30_000` / `300_000` | `domain/events/outbox/supabaseOutbox.ts:112-115` |
| `MAX_REDACT_DEPTH` | `4` | `src/lib/observability/redact.ts:44` |
| `maxLogSize` | `500` | `domain/events/app-bus.ts:16` |

---

## 3. Riscos Operacionais Conhecidos

- **Secret `EDGE_JWT_SECRET` no Edge Runtime (`AGENTS.md` §2 D8):** Se `EDGE_JWT_SECRET` não estiver injetado no runtime da Edge Function, `worker-dispatcher` retorna HTTP `503` e não completa o ciclo. Nunca criar secret custom com prefixo `SUPABASE_`. `🟢 CONFIRMADO`.
- **pg_cron:** Registrar ou atualizar jobs sempre via `cron.unschedule()` + `cron.schedule()` — nunca `UPDATE` direto em `cron.job`. `🟢 CONFIRMADO`.
