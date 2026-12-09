# Plano de Tarefas (Backlog Técnico) — Módulo 11: API Pública e Webhooks

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36 — Módulo Pai)

---

## Backlog Técnico

- [ ] **T-11.01 — Provisionar e Auditar Segredos no Supabase Vault por Ambiente** `🟢 CONFIRMADO`
  - Garantir `webhook_dispatcher_url` e `webhook_dispatcher_secret` configurados em `vault.decrypted_secrets` em staging e produção.
- [ ] **T-11.02 — Mapear e Testar Todas as Rotas `/v1/*` do `api-gateway`** `🟢 CONFIRMADO`
  - Manter `_reversa_sdd/openapi/api-gateway-v1.yaml` sincronizado com `supabase/functions/api-gateway/` e adicionar testes de contrato para `401`, `403`, `404` e paginação (`limit <= 100`).
- [ ] **T-11.03 — Auditar Implementação Interna de `fiscalService.issueNfse`** `🔴 LACUNA`
  - Documentar provedor NFS-e, tratamento de retries e armazenamento de XML/PDF quando a integração fiscal for promovida em produção.
- [ ] **T-11.04 — Validação de SSRF em `webhook_subscriptions.url`** `🟡 INFERIDO`
  - Garantir que URLs de destino de webhooks bloqueiem endereços privados/loopback (`127.0.0.1`, `169.254.169.254`, `localhost`) antes do disparo no `webhook-dispatcher`.
