# Fluxogramas — `public-api-webhooks-ecosystem`

> Confiança: 🟢 CONFIRMADO (fluxos extraídos diretamente de `supabase/functions/api-gateway/`, `supabase/functions/webhook-dispatcher/`, migrations da Fase 8 e `domain/fiscal/fiscalTrigger.ts`).

## 1. Fluxo do API Gateway (`api-gateway` v1.8.0)

```mermaid
flowchart TD
    Req["HTTP Request (Authorization: Bearer smg_live_/smg_test_)"] --> Health{"Rota é /v1/health?"}
    Health -- "Sim" --> RespHealth["Retorna 200 OK (v1.8.0)"]
    Health -- "Não" --> Extract["extractBearerToken + resolveTokenEnvironment"]
    Extract --> Hash["hashApiKey (SHA-256 hex)"]
    Hash --> Lookup["Query adminClient em api_keys"]
    Lookup --> Validate{"validateKeyRecord (revoked_at/expires_at?)"}
    Validate -- "Inválida/Expirada" --> Err401["Retorna 401"]
    Validate -- "Válida" --> Scope{"hasRequiredScope(ApiScope)?"}
    Scope -- "Não" --> Err403["Retorna 403"]
    Scope -- "Sim" --> WaitUntil["EdgeRuntime.waitUntil(atualiza last_used_at)"]
    WaitUntil --> Router{"Roteamento /v1/*"}
    Router -- "/v1/auth/verify" --> OKVerify["Retorna AuthContext"]
    Router -- "/v1/comandas" --> InsertComanda["Insert comandas + comanda_items"]
    Router -- "/v1/services (GET)" --> Services["handleServicesRoute (duration || 30)"]
    Router -- "/v1/products" --> Products["Normaliza sale_price ?? price ?? 0"]
    Router -- "Outra" --> Err404["Retorna 404 NOT_FOUND"]
```

## 2. Pipeline Zero-Idle Vault `pg_cron` → `webhook-dispatcher`

```mermaid
flowchart TD
    Cron["pg_cron: phase8-webhook-dispatcher (* * * * *)"] --> ShortCircuit{"Existem webhook_deliveries pending elegíveis?"}
    ShortCircuit -- "Não" --> Skip["Short-circuit SQL (zero custo HTTP)"]
    ShortCircuit -- "Sim" --> Vault["Lê vault.decrypted_secrets (URL + secret)"]
    Vault --> HttpPost["net.http_post com header x-worker-secret"]
    HttpPost --> AuthWorker{"constantTimeCompare x-worker-secret"}
    AuthWorker -- "Inválido" --> Worker401["Retorna 401"]
    AuthWorker -- "Válido" --> Batch["Busca lote BATCH_SIZE = 25 + webhook_subscriptions"]
    Batch --> Dispatch["dispatchSingleWebhook (timeout 8000ms + X-SMG-Signature HMAC)"]
    Dispatch --> Status2xx{"HTTP 2xx?"}
    Status2xx -- "Sim" --> Delivered["Marca delivery = delivered"]
    Status2xx -- "Não" --> RetryCheck{"Tentativas < 5?"}
    RetryCheck -- "Sim" --> Pending["Marca pending + next_retry_at ([60,300,900,3600,21600]s)"]
    RetryCheck -- "Não" --> Failed["Marca failed (truncateString 1024)"]
```

## 3. Gatilho Fiscal Assíncrono (`domain/fiscal/fiscalTrigger.ts`)

```mermaid
flowchart LR
    Close["Fechamento de Comanda"] --> Guard{"tenantId && comandaId && valorTotal > 0?"}
    Guard -- "Não" --> Stop["Retorna sem emitir"]
    Guard -- "Sim" --> Auto{"settings.auto_issue_on_close?"}
    Auto -- "Não" --> Stop
    Auto -- "Sim" --> IIFE["IIFE assíncrona não-bloqueante -> fiscalService.issueNfse"]
```
