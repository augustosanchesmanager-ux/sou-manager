# Design Técnico — Sub-unidade: API Gateway Pública (`v1.8.0`)

> **Sub-unidade:** `api-publica-webhooks-ecossistema/api-gateway-publica` (Unidade 32/36)
> **Artefatos de Código:** `supabase/functions/api-gateway/{index,auth,types}.ts`, `supabase/functions/api-gateway/routes/{appointments,comandas,catalog}.ts`.

---

## 1. Fluxo de Autenticação e Despacho no `api-gateway`

```mermaid
sequenceDiagram
    participant Client as "Integrador Externo"
    participant GW as "api-gateway (Deno Edge)"
    participant DB as "PostgreSQL (adminClient)"

    Client->>GW: Request /v1/* + Authorization: Bearer smg_live_...
    GW->>GW: extractBearerToken + hashApiKey(SHA-256)
    GW->>DB: SELECT * FROM api_keys WHERE key_hash = $1
    alt "Invalida / Revogada / Expirada"
        GW-->>Client: HTTP 401 + X-Request-Id
    else "Valida"
        GW--)DB: waitUntil: UPDATE api_keys SET last_used_at = now()
        GW->>GW: Verifica ApiScope da rota
        alt "Sem escopo"
            GW-->>Client: HTTP 403 + X-Request-Id
        else "Autorizado"
            GW->>DB: Executa query escopada por authResult.auth.tenantId
            GW-->>Client: HTTP 200/201 + X-Request-Id
        end
    end
```

---

## 2. Isolamento Multi-Tenant no Gateway `🟢 CONFIRMADO`

Como a Edge Function usa `adminClient` (`SUPABASE_SERVICE_ROLE_KEY`) após autenticar a chave (`api-gateway/index.ts:96-101`), o isolamento multi-tenant depende estritamente de passar `authResult.auth.tenantId` em todas as queries dos handlers (`appointments`, `comandas`, `services`, `products`). Toda nova rota adicionada ao gateway deve manter esse invariante obrigatório.
