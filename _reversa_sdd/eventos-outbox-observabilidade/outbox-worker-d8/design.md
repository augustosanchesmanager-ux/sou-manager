# Design Técnico — Sub-unidade: Outbox Transacional e Worker D8

> **Sub-unidade:** `eventos-outbox-observabilidade/outbox-worker-d8` (Unidade 26/36)
> **Artefatos de Código:** `domain/events/outbox/supabaseOutbox.ts`, `domain/events/outbox/providers/financeProvider.ts`, `supabase/functions/worker-dispatcher/{index,calculate,env,jwt}.ts`, `scripts/d8/export-core.mjs`.

---

## 1. Sequência do Ciclo de Execução D8

```mermaid
sequenceDiagram
    participant Cron as "pg_cron / pg_net"
    participant Edge as "worker-dispatcher"
    participant PG as "PostgreSQL (role worker_dispatcher)"

    Cron->>Edge: POST (x-worker-secret)
    Edge->>Edge: timingSafeEqual(WORKER_DISPATCH_SECRET) + mintWorkerJwt(EDGE_JWT_SECRET)
    Edge->>PG: RPC recover_stale_processing()
    loop "ate 25 itens (MAX_TARGETS_PER_CYCLE)"
        Edge->>PG: RPC claim_next_outbox_item()
        alt "Item obtido"
            Edge->>PG: RPC get_financial_operation_context(item_id, tenant_id)
            Edge->>Edge: calculateCommissionRecordsFromContext() (Core D8)
            Edge->>PG: RPC exists_commission_record()
            alt "Nao existe"
                Edge->>PG: RPC insert_commission_record()
            end
            Edge->>PG: RPC mark_outbox_item_processed("published")
        end
    end
    Edge->>PG: RPC upsert_worker_heartbeat(CycleReport)
    Edge-->>Cron: HTTP 200 CycleReport
```

---

## 2. Sincronização do Core D8 (`npm run d8:verify`)

O script `scripts/d8/export-core.mjs` sincroniza os arquivos canônicos de cálculo (`domain/commission/{calculate,participants,types}.ts` e `shared/numbers/normalize.ts`) para `supabase/functions/worker-dispatcher/calculate.ts`. O comando `npm run d8:verify` valida equivalência binária/estrutural; qualquer divergência aciona **STOP** imediato (`AGENTS.md` §2). `🟢 CONFIRMADO`.
