# ADR-006 (Retroativo): Public API Gateway SHA-256, Webhooks HMAC Outbound e `pg_cron` Zero-Idle via Vault

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Publicado em Produção (Fase 8, PRs `#471`, `#472`, `#473`) · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Para abrir o ecossistema corporativo (Fase 8) a integrações externas sem expor JWTs de usuário ou depender de um polling HTTP contínuo de alto custo ocioso contra Edge Functions, era necessário criar autenticação M2M por API Keys escopadas, entrega assíncrona confiável com assinatura criptográfica verificável pelos parceiros e endurecimento de permissões das novas RPCs.

## Evidências no Git e no Código
- [`docs/adr/ADR-032-public-api-and-webhooks.md`](../../docs/adr/ADR-032-public-api-and-webhooks.md).
- Commits `2c124ee` (`2026-11-06`, PR `#259`), `86385d1` / `a9527f3` (`2026-12-04..05`, PR `#471`), `4c9af17` / `20d8f68` (`2026-12-05`, PR `#472`), `7c4602d` / `46b072f` (`2026-12-05`, PR `#473`).
- Código: `supabase/functions/api-gateway/{index,auth,types,routes/catalog}.ts`, `supabase/functions/webhook-dispatcher/{index,dispatcher}.ts`, `supabase/migrations/20261204133000_*`, `supabase/migrations/20261205001000_*`, `supabase/config.toml`.

## Decisão
1. **API Gateway (`api-gateway` v1.8.0):** `verify_jwt = false` no gateway Supabase com autenticação proprietária via Bearer token (`smg_live_`/`smg_test_`), armazenado somente por hash SHA-256 em `api_keys` (criado em `public.create_api_key`), validação estrita de `revoked_at`/`expires_at` (`401`), `10` escopos `ApiScope` (`403`) e atualização assíncrona de `last_used_at` via `EdgeRuntime.waitUntil`.
2. **Webhook Dispatcher (`webhook-dispatcher`):** lote `BATCH_SIZE = 25`, timeout HTTP `8000` ms, assinatura `X-SMG-Signature` (HMAC-SHA256), truncamento `1024` chars e até `5` tentativas com backoff `[60, 300, 900, 3600, 21600]`s. Autenticação interna por `constantTimeCompare` no header `x-worker-secret`.
3. **Cron Zero-Idle com Vault (`dispatch_pending_webhooks_cron`):** executa `* * * * *` no PostgreSQL com **short-circuit SQL** — se não existem `webhook_deliveries` elegíveis, encerra sem chamada HTTP; caso contrário busca URL e segredo dinamicamente em `vault.decrypted_secrets` e dispara `net.http_post`.
4. **Hardening Fase 8 (`20261204133000`):** revoga `PUBLIC`/`anon` de 8 RPCs `SECURITY DEFINER` e exige `auth.uid() IS NOT NULL`.

## Consequências
- Custo próximo a zero em janelas ociosas mantendo latência máxima de ~1 minuto para despacho de webhooks.
- Segurança dos disparos passa a depender do preenchimento correto dos segredos `webhook_dispatcher_url` e `webhook_dispatcher_secret` no Supabase Vault de cada ambiente.
