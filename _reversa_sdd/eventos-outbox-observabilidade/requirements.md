# Requisitos — Módulo 9: Eventos, Outbox D8 e Observabilidade

> **Módulo:** `eventos-outbox-observabilidade` (Unidade 25/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `outbox-worker-d8/` (Unidade 26/36 — Outbox Transacional D7, Circuit Breaker F-02 e Worker Server-Side D8)
> - `observabilidade-redacao-pii/` (Unidade 27/36 — Pipeline de Observabilidade, Métricas, Alertas e Redação PII Fail-Open)
> **Fontes de Evidência:** `domain/events/`, `domain/events/outbox/supabaseOutbox.ts`, `domain/events/outbox/providers/financeProvider.ts`, `src/bootstrap/eventInfrastructure.ts`, `supabase/functions/worker-dispatcher/index.ts`, `src/lib/observability/redact.ts`, `pages/Observability.tsx`, `_reversa_sdd/code-analysis.md:471-514`, `_reversa_sdd/adrs/003-transactional-outbox-and-d8-worker.md`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 9 fornece a **espinha dorsal assíncrona e de telemetria** do SMG Barber: barramento interno de eventos de domínio (`appEventBus`), Event Store com motor de replay (`ReplayEngine`), **Outbox Transacional D7** garantindo atomicidade entre liquidação de comanda e enfileiramento de eventos, **Worker Server-Side D8 (`worker-dispatcher`)** sem `service_role` no data path, e **Observabilidade com redação PII fail-open** acessível em `/#/observability`. `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-09.01 — Barramento de Eventos e Bootstrap Singleton `🟢 CONFIRMADO`
- Inicializar via `initializeEventInfrastructure` (`src/bootstrap/eventInfrastructure.ts`, singleton global `__soumanager_event_infrastructure__`) o `SubscriberRegistry` (6 assinantes read-only + `FinanceSubscriber`), `SupabaseOutbox` (polling 5s) e `FinanceProvider`, com proteção contra duplicação em HMR (`disposeEventInfrastructure`).
- Matriz estrita no front (`eventInfrastructure.ts:13-15`): apenas `create_commission_record` e `reverse_commission` habilitados no `FinanceProvider`, com verificação prévia na `IdempotencyStore` persistente.

### RF-09.02 — Outbox Transacional D7 e Circuit Breaker F-02 `🟢 CONFIRMADO`
- Eventos críticos são persistidos em `outbox_items` na mesma transação PostgreSQL da operação de negócio (`event_id` UNIQUE idempotente).
- `SupabaseOutbox` (`domain/events/outbox/supabaseOutbox.ts:112-115, 134, 231, 242-297`) exige sessão autenticada ativa antes de consultar `outbox_items` (evitando erro `42501` como `anon`) e abre circuit breaker exponencial (`30s` até `300s`) diante de falhas `401`/`PGRST301` (`unauthenticated`) ou `403`/`42501` (`forbidden`).

### RF-09.03 — Worker Server-Side D8 sem `service_role` `🟢 CONFIRMADO`
- A Edge Function `worker-dispatcher` (`supabase/functions/worker-dispatcher/index.ts:78, 232`) autentica o scheduler via header `x-worker-secret` (`timingSafeEqual(WORKER_DISPATCH_SECRET)`), emite JWT curto assinado com `EDGE_JWT_SECRET` para a role NOLOGIN `worker_dispatcher` e utiliza `SUPABASE_PUBLISHABLE_KEYS` (`apikey`) — **nunca `service_role` no data path**.
- Em cada ciclo (`runCycle`): executa watchdog `recover_stale_processing` (`> 5min` → `'pending'`), faz claim de até `MAX_TARGETS_PER_CYCLE = 25` itens via `claim_next_outbox_item` (`FOR UPDATE SKIP LOCKED`), calcula comissão usando o Core D8 compartilhado (validado por `npm run d8:verify`), persiste idempotentemente (`exists_commission_record` → `insert_commission_record` → `mark_outbox_item_processed`), trata falhas via `handle_processing_failure` (backoff exponencial ou `'dead_letter'` após `5` tentativas) e grava heartbeat via `upsert_worker_heartbeat`.

### RF-09.04 — Motor de Replay (`ReplayEngine`) `🟢 CONFIRMADO`
- Reprocessar eventos cronológicos do `EventStore` em lotes (`100` padrão), com suporte a `dryRun`, upcasting de versão (`eventTypeVersion`) e deduplicação financeira (`domain/events/replayEngine.ts`).

### RF-09.05 — Observabilidade e Redação PII Fail-Open `🟢 CONFIRMADO`
- Mascarar chaves sensíveis (senhas, tokens, CPF, e-mail, telefone) e padrões inline (Bearer, JWT `eyJ...`, parâmetros URL, e-mail, CPF, telefone BR) em profundidade máxima `MAX_REDACT_DEPTH = 4` (`[TRUNCATED]`) e proteção contra ciclos (`WeakSet` → `[Circular]`).
- Preservar explicitamente `tenantId` / `tenant_id` (UUID não PII) para correlação multi-tenant em logs e no dashboard `/#/observability` (`src/lib/observability/redact.ts:13-52`).

---

## 3. Stop Conditions D8 (Invariantes Invioláveis — Amendment-04) `🟢 CONFIRMADO`

1. Sem alteração no cálculo de comissão D7 (canônicos congelados: `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `domain/events/outbox/supabaseOutbox.ts`).
2. Sem segunda regra financeira paralela.
3. Sem acesso direto às tabelas do worker (somente via RPCs D8).
4. Sem vazamento ou processamento cross-tenant.
5. Sem quebra de idempotência (`exists_commission_record` + `event_id` UNIQUE).
6. Sem claim antes de `retry_next_retry_at`.
7. Sem perda de item (stale recovery `> 5min` + dead-letter controlada).
8. Divergência no `npm run d8:verify` = **STOP** imediato.

---

## 4. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: Outbox Transacional D8 e Observabilidade PII

  Cenário: Rejeição segura quando x-worker-secret é inválido
    Dado que uma requisição POST chega em worker-dispatcher com x-worker-secret incorreto
    Quando timingSafeEqual compara com WORKER_DISPATCH_SECRET
    Então a Edge Function deve responder HTTP 401 sem executar nenhum ciclo

  Cenário: Preservação de tenantId e mascaramento de JWT na redação PII
    Dado um objeto de log contendo tenantId, Authorization Bearer e CPF do cliente
    Quando redactInternal processa o payload
    Então tenantId deve permanecer legível
    E o token Bearer e o CPF devem ser substituídos por "[REDACTED]"
```
