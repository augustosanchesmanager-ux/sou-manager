# Requisitos — Sub-unidade: Webhooks Outbound, `pg_cron` Zero-Idle e Gatilho Fiscal

> **Sub-unidade:** `api-publica-webhooks-ecossistema/webhooks-outbox-cron` (Unidade 33/36)
> **Módulo Pai:** `api-publica-webhooks-ecossistema`
> **Fontes de Evidência:** `supabase/functions/webhook-dispatcher/{index,dispatcher}.ts`, `supabase/migrations/20261205001000_phase_8_webhook_dispatcher_cron.sql`, `domain/fiscal/fiscalTrigger.ts`, `_reversa_sdd/code-analysis.md:574-584`.

---

## 1. Regras de Negócio (RN)

### RN-11B.01 — Agendamento Zero-Idle com Supabase Vault (`dispatch_pending_webhooks_cron`) `🟢 CONFIRMADO`
- Job `'phase8-webhook-dispatcher'` roda a cada minuto (`* * * * *`) no `pg_cron`.
- A função `SECURITY DEFINER` `public.dispatch_pending_webhooks_cron()` (revogada de `PUBLIC`/`anon`/`authenticated`) checa primeiro se há entregas elegíveis em `webhook_deliveries` (`status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= now())`).
- Sem entregas pendentes, encerra imediatamente (custo HTTP zero); com entregas pendentes, lê `webhook_dispatcher_url` e `webhook_dispatcher_secret` de `vault.decrypted_secrets` e chama `net.http_post` com `x-worker-secret`.

### RN-11B.02 — Entrega Outbound HMAC-SHA256 e Backoff Exponencial `🟢 CONFIRMADO`
- `webhook-dispatcher` autentica o caller via `constantTimeCompare(x-worker-secret, ...)` (HTTP `401` em falha) e processa lotes de até `BATCH_SIZE = 25`.
- `dispatchSingleWebhook` aplica timeout de `8000` ms, assina o payload com HMAC-SHA256 (`X-SMG-Signature`) usando `webhook_subscriptions.secret` e envia `User-Agent: SMG-Webhook-Dispatcher/1.0`, `X-SMG-Delivery-Id` e `X-SMG-Event`.
- Resposta HTTP `2xx` marca `'delivered'`; falhas reagendam em `'pending'` com `RETRY_DELAYS_SECONDS = [60, 300, 900, 3600, 21600]`s até `MAX_RETRY_ATTEMPTS = 5`, e depois marcam `'failed'` (truncando payload/erro em `1024` chars).

### RN-11B.03 — Gatilho Fiscal Não-Bloqueante (`triggerAsyncFiscalEmission`) `🟢 CONFIRMADO`
- Implementada em `domain/fiscal/fiscalTrigger.ts`.
- Executa em IIFE assíncrona após fechamento de comanda para não bloquear o checkout.
- Aborta silenciosamente se `!tenantId || !comandaId || valorTotal <= 0` ou `!settings?.auto_issue_on_close`; caso contrário aciona `fiscalService.issueNfse`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Despacho de Webhooks Outbound com Retry e Gatilho Fiscal

  Cenário: Transição para status failed após 5 tentativas malsucedidas
    Dado uma entrega em webhook_deliveries na 5a tentativa cujo endpoint parceiro responde HTTP 500
    Quando dispatchSingleWebhook conclui a requisição
    Então a entrega deve ser marcada como "failed" com resposta truncada em até 1024 caracteres

  Cenário: Fechamento de comanda não bloqueia quando emissão fiscal está desativada
    Dado um tenant com settings.auto_issue_on_close = false
    Quando triggerAsyncFiscalEmission é chamado pós-checkout
    Então deve retornar silenciosamente sem invocar fiscalService.issueNfse
```
