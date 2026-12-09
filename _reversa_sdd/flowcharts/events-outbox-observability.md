# Fluxograma — Módulo `events-outbox-observability`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Ciclo Server-Side do Worker D8 (`worker-dispatcher` Edge Function)

```mermaid
flowchart TD
    Trigger["POST worker-dispatcher (x-worker-secret)"] --> SecretCheck{"timingSafeEqual(WORKER_DISPATCH_SECRET)?"}
    SecretCheck -->|"Ausente / sem EDGE_JWT_SECRET"| Err503["HTTP 503 worker unavailable"]
    SecretCheck -->|"Inválido"| Err401["HTTP 401 Unauthorized"]
    SecretCheck -->|"Válido"| MintJwt["mintWorkerJwt(EDGE_JWT_SECRET, role='worker_dispatcher')"]

    MintJwt --> Watchdog["RPC recover_stale_processing() (> 5min -> pending)"]
    Watchdog --> ClaimLoop["Loop até MAX_TARGETS_PER_CYCLE (25)"]
    ClaimLoop --> Claim["RPC claim_next_outbox_item() (FOR UPDATE SKIP LOCKED)"]
    Claim -->|"Fila vazia"| Heartbeat["RPC upsert_worker_heartbeat() -> HTTP 200 CycleReport"]
    Claim -->|"Item obtido"| Ctx["RPC get_financial_operation_context(item_id, tenant_id)"]

    Ctx --> CalcCore["calculateCommissionRecordsFromContext() (Core D8 puro)"]
    CalcCore --> ExistsCheck{"RPC exists_commission_record()?"}
    ExistsCheck -->|"Sim"| Skipped["skipped++"]
    ExistsCheck -->|"Não"| InsertRec["RPC insert_commission_record() -> processed++"]
    Skipped --> MarkDone
    InsertRec --> MarkDone["RPC mark_outbox_item_processed('published')"]
    MarkDone --> ClaimLoop

    Ctx -->|"Erro"| FailRpc
    InsertRec -->|"Erro"| FailRpc["RPC handle_processing_failure() -> backoff pending | dead_letter"]
    FailRpc --> ClaimLoop
```

## 2. Circuit Breaker do `SupabaseOutbox` (Client F-02) e Pipeline PII

```mermaid
flowchart TD
    Poll["SupabaseOutbox polling / enqueue"] --> SessCheck{"hasActiveSession() + token não expirado + breaker fechado?"}
    SessCheck -->|"Não"| PausePoll["Pausa polling (evita 42501 anon / loop 401)"]
    SessCheck -->|"Sim"| QueryOutbox["Query outbox_items"]
    QueryOutbox --> AuthClass{"classifyOutboxAuthFailure(error)"}
    AuthClass -->|"401 / 403"| OpenBreaker["Abre circuit breaker exponencial (30s -> 5min)"]
    AuthClass -->|"Sucesso"| CloseBreaker["Fecha breaker e zera falhas"]

    LogIn["Payload para Logger / Observabilidade"] --> Redact["redactInternal (max depth = 4)"]
    Redact --> KeyCheck{"isSensitiveKey(key)?"}
    KeyCheck -->|"Sim (token/cpf/email/phone)"| MaskKey["Substitui por [REDACTED]"]
    KeyCheck -->|"Não (preserva tenantId)"| InlineRegex["Aplica INLINE_PATTERNS e detector circular WeakSet"]
```
