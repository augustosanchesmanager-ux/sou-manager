# Contratos de Eventos, RPCs D8 e Worker — Módulo 9

> **Módulo:** `eventos-outbox-observabilidade` (Unidade 25/36)
> **Fontes de Evidência:** `domain/events/types.ts:23-42`, `domain/events/outbox/types.ts:26-69`, `supabase/functions/worker-dispatcher/index.ts:58-274`, `supabase/migrations/20260827120000_d8_worker_rpc_surface.sql`.

---

## 1. Envelope de Evento de Domínio (`DomainEvent`) `🟢 CONFIRMADO`

```ts
export interface DomainEvent {
  eventId: string;           // UUID único (UNIQUE em outbox_items.event_id)
  eventType: string;         // Ex.: "CheckoutCompleted", "CheckoutReverted"
  eventTypeVersion: number;  // Versão para upcasting no ReplayEngine
  aggregateId: string;
  aggregateType: string;     // Ex.: "comanda", "appointment", "cash_closing", "subscription", "tenant"
  payload: Record<string, unknown>;
  metadata: {
    tenantId: string;
    userId?: string;
    correlationId?: string;
    causationId?: string;
    source?: string;
  };
  occurredAt: string;        // ISO 8601
}
```

---

## 2. Contrato HTTP da Edge Function `worker-dispatcher` `🟢 CONFIRMADO`

- **Endpoint:** `POST /functions/v1/worker-dispatcher`
- **Headers Obrigatórios:**
  - `x-worker-secret`: validado em tempo constante (`timingSafeEqual`) contra `WORKER_DISPATCH_SECRET`.
- **Respostas:**
  - `200 OK`: `CycleReport` (`{ ok: true, claimed, processed, failed, dead, recovered, skipped }`)
  - `401 Unauthorized`: `x-worker-secret` ausente ou inválido
  - `503 Service Unavailable`: `WORKER_DISPATCH_SECRET` ou `EDGE_JWT_SECRET` ausente no Edge Runtime

---

## 3. Superfície de RPCs D8 (Role `worker_dispatcher`, NOLOGIN) `🟢 CONFIRMADO`

| RPC | Papel no Ciclo D8 |
|---|---|
| `recover_stale_processing()` | Devolve itens em `'processing'` há `> 5min` para `'pending'` |
| `claim_next_outbox_item()` | Faz claim atômico com `FOR UPDATE SKIP LOCKED` respeitando `retry_next_retry_at` |
| `get_financial_operation_context(item_id, tenant_id)` | Carrega contexto financeiro da operação para o Core D8 puro |
| `exists_commission_record(...)` | Verifica idempotência antes da gravação |
| `insert_commission_record(...)` | Persiste registro de comissão calculado pelo Core D8 |
| `mark_outbox_item_processed('published')` | Finaliza o item no outbox |
| `handle_processing_failure(...)` | Aplica backoff exponencial (`retry_next_retry_at`) ou move para `'dead_letter'` |
| `upsert_worker_heartbeat(...)` | Registra telemetria do último ciclo executado pelo `worker-dispatcher` |
