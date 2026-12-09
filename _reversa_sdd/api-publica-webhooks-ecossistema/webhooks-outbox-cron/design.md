# Design Técnico — Sub-unidade: Webhooks Outbound, `pg_cron` Zero-Idle e Gatilho Fiscal

> **Sub-unidade:** `api-publica-webhooks-ecossistema/webhooks-outbox-cron` (Unidade 33/36)
> **Artefatos de Código:** `supabase/functions/webhook-dispatcher/{index,dispatcher}.ts`, `supabase/migrations/20261205001000_phase_8_webhook_dispatcher_cron.sql`, `domain/fiscal/fiscalTrigger.ts`.

---

## 1. Máquina de Estados de Entrega (`webhook_deliveries`)

```mermaid
stateDiagram-v2
    [*] --> pending : "Evento enfileirado (attempts=0)"
    pending --> delivered : "HTTP 2xx (<= 8000ms)"
    pending --> pending : "Erro / nao-2xx com attempts < 5 (next_retry_at += [60,300,900,3600,21600]s)"
    pending --> failed : "Erro / nao-2xx na 5a tentativa (truncateString 1024)"
    delivered --> [*]
    failed --> [*]
```

---

## 2. Dependências de Infraestrutura `🟢 CONFIRMADO`

- Extensões PostgreSQL: `pg_cron`, `pg_net`, `supabase_vault`.
- Segredos obrigatórios no Vault: `webhook_dispatcher_url` e `webhook_dispatcher_secret`.
- Em `pg_cron`, qualquer re-agendamento deve usar `cron.unschedule()` + `cron.schedule()` (nunca `UPDATE` em `cron.job`).
