# Contratos Públicos (API Gateway & Webhooks) — Módulo 11

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36)
> **Especificação OpenAPI Completa:** `_reversa_sdd/openapi/api-gateway-v1.yaml`

---

## 1. Headers de Autenticação do API Gateway (`v1.8.0`) `🟢 CONFIRMADO`

- `Authorization: Bearer smg_live_<48-hex>` (ou `smg_test_<...>`)
- Códigos de resposta padrão:
  - `401 Unauthorized`: token ausente, inválido, revogado (`revoked_at`) ou expirado (`expires_at`)
  - `403 Forbidden`: API Key válida, porém sem o `ApiScope` exigido pela rota
  - `404 Not Found`: rota desconhecida (`NOT_FOUND`)

### Escopos (`ApiScope` — 10 valores) `🟢 CONFIRMADO`
`appointments:read`, `appointments:write`, `comandas:read`, `comandas:write`, `financial:read`, `customers:read`, `customers:write`, `services:read`, `products:read`, `catalog:read`.

---

## 2. Headers de Entrega Outbound do Webhook Dispatcher `🟢 CONFIRMADO`

| Header | Valor / Descrição |
|---|---|
| `User-Agent` | `SMG-Webhook-Dispatcher/1.0` |
| `X-SMG-Delivery-Id` | ID único da entrega em `webhook_deliveries` |
| `X-SMG-Event` | Tipo do evento disparado |
| `X-SMG-Signature` | Assinatura HMAC-SHA256 gerada com `webhook_subscriptions.secret` |

---

## 3. Contrato Interno Cron → `webhook-dispatcher` `🟢 CONFIRMADO`

- **Header:** `x-worker-secret` comparado em tempo constante (`constantTimeCompare`) contra `SUPABASE_SERVICE_ROLE_KEY`, `EDGE_JWT_SECRET`, `WEBHOOK_DISPATCH_SECRET` ou `WORKER_DISPATCH_SECRET`.
- **Segredos no Vault:** `webhook_dispatcher_url` e `webhook_dispatcher_secret`.
