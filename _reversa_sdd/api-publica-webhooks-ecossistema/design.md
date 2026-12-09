# Design Técnico — Módulo 11: API Pública, Webhooks Outbound e Ecossistema

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36 — Módulo Pai)
> **ADR Vinculado:** `_reversa_sdd/adrs/006-public-api-webhooks-and-zero-idle-cron.md`

---

## 1. Arquitetura de Integração M2M e Webhooks

```mermaid
flowchart TD
    Ext["Cliente Externo (Bearer smg_live_/smg_test_)"] --> GW["Edge Function: api-gateway (v1.8.0)"]
    GW -->|"SHA-256 lookup"| Keys["PostgreSQL: public.api_keys"]
    GW -->|"EdgeRuntime.waitUntil"| LastUsed["UPDATE last_used_at"]
    GW -->|"Rotas /v1/*"| DomainDB["PostgreSQL: services / products / comandas"]

    Cron["pg_cron: phase8-webhook-dispatcher (* * * * *)"] --> SC{"webhook_deliveries pending?"}
    SC -->|"Nao"| EndIdle["Short-circuit (custo HTTP zero)"]
    SC -->|"Sim"| Vault["vault.decrypted_secrets (URL + secret)"]
    Vault -->|"net.http_post (x-worker-secret)"| Disp["Edge Function: webhook-dispatcher (BATCH_SIZE=25)"]
    Disp -->|"HMAC-SHA256 + timeout 8000ms"| Partner["Endpoint Parceiro"]
```

---

## 2. Parâmetros Técnicos Confirmados `🟢 CONFIRMADO`

| Componente | Parâmetro / Regra | Valor |
|---|---|---|
| `api-gateway` | Versão `/v1/health` | `v1.8.0` |
| `api-gateway` | Prefixos de chave / Mask | `smg_live_`, `smg_test_` / primeiros `16` chars |
| `api-gateway` | Hash de chave | SHA-256 hex (`extensions.digest(..., 'sha256')`) |
| `api-gateway` | Paginação catálogo | `limit` default `50`, máx `100`; `offset` default `0` |
| `webhook-dispatcher` | Lote / Timeout HTTP / Truncamento | `BATCH_SIZE = 25` / `8000` ms / `1024` chars |
| `webhook-dispatcher` | Retries / Backoff (s) | `MAX_RETRY_ATTEMPTS = 5` / `[60, 300, 900, 3600, 21600]` |
| `pg_cron` | Job name / Schedule | `'phase8-webhook-dispatcher'` / `* * * * *` |
