# Requisitos — Sub-unidade: API Gateway Pública (`v1.8.0`)

> **Sub-unidade:** `api-publica-webhooks-ecossistema/api-gateway-publica` (Unidade 32/36)
> **Módulo Pai:** `api-publica-webhooks-ecossistema`
> **Fontes de Evidência:** `supabase/functions/api-gateway/{index,auth,types}.ts`, `supabase/functions/api-gateway/routes/{appointments,comandas,catalog}.ts`, `supabase/migrations/20261204133000_phase_8_rpc_hardening_and_grants.sql`.

---

## 1. Regras de Negócio (RN)

### RN-11A.01 — Healthcheck e Cabeçalhos de Rastreamento `🟢 CONFIRMADO`
- `/v1/health` e `/health` respondem HTTP `200` sem autenticação (`{ status: 'healthy', service: 'smg-public-api-gateway', version: 'v1.8.0', timestamp }`).
- Toda resposta inclui `X-Request-Id` (`crypto.randomUUID()`) e headers CORS dinâmicos com `Vary: Origin` (`api-gateway/index.ts:27-79`).

### RN-11A.02 — Autenticação SHA-256 e Escopos (`ApiScope`) `🟢 CONFIRMADO`
- Token enviado em `Authorization: Bearer <token>` com prefixos `smg_live_` ou `smg_test_`.
- O gateway gera hash SHA-256 hex (`hashApiKey`) e consulta `public.api_keys` por `key_hash`.
- `validateKeyRecord` rejeita com HTTP `401` chaves inexistentes, revogadas (`revoked_at`) ou expiradas (`expires_at`), e com HTTP `403` chaves sem o `ApiScope` exigido.
- `last_used_at` é atualizado em background via `EdgeRuntime.waitUntil` (`api-gateway/index.ts:140-147`).

### RN-11A.03 — Rotas Autenticadas `/v1/*` `🟢 CONFIRMADO`
- `/v1/auth/verify`: retorna `{ data: { valid: true, tenant_id, key_name, key_prefix, environment, scopes }, meta }`.
- `/v1/appointments`: lista agendamentos filtrados por `tenant_id` (e opcionais `startDate`, `endDate`, `barberId`) e cria agendamentos com verificação de conflito de horário (`checkSlotOverlap`, ignorando `cancelled` e `no_show`) (`api-gateway/index.ts:169-250`).
- `/v1/comandas`: operações de comanda (incluindo insert em `comandas` + `comanda_items`).
- `/v1/services` (`GET`, `services:read` ou `catalog:read`): paginação (`limit` default `50`, máx `100`, `offset` `0`) e `duration_minutes = s.duration || 30`.
- `/v1/products`: normaliza preço com `Number(p.sale_price ?? p.price ?? 0)`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: API Gateway Público SMG v1.8.0

  Cenário: Verificação de credenciais válidas em /v1/auth/verify
    Dado uma API Key ativa com prefixo "smg_live_" e escopo "services:read"
    Quando o parceiro chama GET /v1/auth/verify
    Então deve receber HTTP 200 com valid = true, tenant_id, environment e scopes
    E o header X-Request-Id deve estar presente na resposta

  Cenário: Escopo insuficiente em rota de catálogo
    Dado uma API Key ativa contendo apenas o escopo "customers:read"
    Quando solicita GET /v1/services
    Então o gateway deve responder HTTP 403
```
