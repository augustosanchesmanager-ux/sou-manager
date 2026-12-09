# Requisitos — Módulo 11: API Pública, Webhooks Outbound e Ecossistema

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `api-gateway-publica/` (Unidade 32/36 — API Gateway `v1.8.0`, Autenticação SHA-256 por API Key e 10 Escopos)
> - `webhooks-outbox-cron/` (Unidade 33/36 — Webhook Dispatcher HMAC-SHA256, Retry Exponencial, `pg_cron` Zero-Idle via Vault e Gatilho Fiscal Assíncrono)
> **Fontes de Evidência:** `supabase/functions/api-gateway/`, `supabase/functions/webhook-dispatcher/`, `supabase/migrations/20261204133000_phase_8_rpc_hardening_and_grants.sql`, `supabase/migrations/20261205001000_phase_8_webhook_dispatcher_cron.sql`, `domain/fiscal/fiscalTrigger.ts`, `_reversa_sdd/code-analysis.md:561-588`, `_reversa_sdd/adrs/006-public-api-webhooks-and-zero-idle-cron.md`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 11 viabiliza a **integração programática M2M** do SMG Barber (Fase 8): expõe o **API Gateway público `v1.8.0`** autenticado por API Keys escopadas armazenadas somente como hash SHA-256, opera o **Webhook Dispatcher** com assinatura `X-SMG-Signature` (HMAC-SHA256) e retry exponencial disparado por `pg_cron` zero-idle via Supabase Vault, endurece 8 RPCs `SECURITY DEFINER` e dispara emissão fiscal assíncrona não-bloqueante (`triggerAsyncFiscalEmission`). `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-11.01 — API Gateway Público (`v1.8.0`) e Autenticação por API Key `🟢 CONFIRMADO`
- Endpoint `/v1/health` público retornando status operacional e versão `v1.8.0`.
- Autenticação via `Authorization: Bearer <token>` com prefixos `smg_live_` e `smg_test_`, lookup pelo hash SHA-256 hex em `api_keys` (criação via RPC `public.create_api_key` gerando `smg_live_` + 24 bytes hex aleatórios).
- Validação em `validateKeyRecord`: retorna HTTP `401` se ausente, revogada (`revoked_at`) ou expirada (`expires_at`), e HTTP `403` se faltar o `ApiScope` exigido pela rota (10 escopos granulares: `appointments:read|write`, `comandas:read|write`, `financial:read`, `customers:read|write`, `services:read`, `products:read`, `catalog:read`).
- Atualização assíncrona de `last_used_at` via `EdgeRuntime.waitUntil`.

### RF-11.02 — Rotas Operacionais `/v1/*` `🟢 CONFIRMADO`
- `/v1/auth/verify`: retorna `AuthContext` da chave autenticada.
- `/v1/services` (`GET`, escopo `services:read` ou `catalog:read`): paginação (`limit` default `50`, máx `100`, `offset` default `0`), mapeando `duration_minutes = s.duration || 30`.
- `/v1/products`: normaliza preço com `Number(p.sale_price ?? p.price ?? 0)`.
- `/v1/comandas`: cria comanda com `comandas` + `comanda_items`.
- Rotas desconhecidas retornam HTTP `404 NOT_FOUND`.

### RF-11.03 — Webhook Dispatcher HMAC-SHA256 e `pg_cron` Zero-Idle via Vault `🟢 CONFIRMADO`
- `public.dispatch_pending_webhooks_cron()` (`20261205001000`, `SECURITY DEFINER`, revogada de `PUBLIC`/`anon`/`authenticated`) roda `* * * * *` no `pg_cron` (`'phase8-webhook-dispatcher'`) com **short-circuit SQL**: se não há `webhook_deliveries` elegíveis (`status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= now())`), retorna sem fazer chamada HTTP.
- Havendo pendências, lê `webhook_dispatcher_url` e `webhook_dispatcher_secret` de `vault.decrypted_secrets` e dispara `net.http_post` com `x-worker-secret`.
- `webhook-dispatcher` valida `x-worker-secret` via `constantTimeCompare` (HTTP `401` se inválido), busca lotes de até `BATCH_SIZE = 25`, assina payload com `X-SMG-Signature` (HMAC-SHA256), envia com timeout `8000` ms e headers `User-Agent: SMG-Webhook-Dispatcher/1.0`, `X-SMG-Delivery-Id`, `X-SMG-Event`.
- Retentativa exponencial: até `MAX_RETRY_ATTEMPTS = 5` com `RETRY_DELAYS_SECONDS = [60, 300, 900, 3600, 21600]`s; erro/resposta truncados em `1024` chars.

### RF-11.04 — Hardening de RPCs Fase 8 e Gatilho Fiscal Assíncrono `🟢 CONFIRMADO`
- `20261204133000_phase_8_rpc_hardening_and_grants.sql` revoga `PUBLIC`/`anon` de 8 RPCs `SECURITY DEFINER` e exige `auth.uid() IS NOT NULL`.
- `triggerAsyncFiscalEmission` (`domain/fiscal/fiscalTrigger.ts`) executa IIFE assíncrona não-bloqueante pós-fechamento de comanda; aborta silenciosamente se `!tenantId || !comandaId || valorTotal <= 0` ou `!settings?.auto_issue_on_close`, delegando para `fiscalService.issueNfse`.

---

## 3. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: API Gateway Público e Webhooks Zero-Idle

  Cenário: Rejeição de API Key revogada ou expirada
    Dado uma API Key com revoked_at preenchido em public.api_keys
    Quando um cliente externo envia GET /v1/services com Authorization: Bearer smg_live_...
    Então o api-gateway deve responder HTTP 401

  Cenário: Short-circuit zero-idle do pg_cron de webhooks
    Dado que não existem registros elegíveis em webhook_deliveries com status = "pending"
    Quando dispatch_pending_webhooks_cron() executa no minuto atual
    Então nenhuma chamada net.http_post deve ser disparada para o webhook-dispatcher
```
