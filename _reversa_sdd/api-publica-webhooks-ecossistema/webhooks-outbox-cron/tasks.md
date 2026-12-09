# Tarefas — Sub-unidade: Webhooks Outbound, `pg_cron` Zero-Idle e Gatilho Fiscal

> **Sub-unidade:** `api-publica-webhooks-ecossistema/webhooks-outbox-cron` (Unidade 33/36)

---

## Backlog de Execução

- [ ] **ST-11B.01 — Testes Unitários de `calculateNextRetry` e `generateWebhookSignature`** (`supabase/functions/webhook-dispatcher/dispatcher.ts`)
  - Validar sequência `[60, 300, 900, 3600, 21600]`s, transição para `failed` na 5a falha e geração determinística de `X-SMG-Signature`.
- [ ] **ST-11B.02 — Validar Proteção Anti-SSRF para URLs de Webhook**
  - Bloquear endereços de rede privada/metadata (`127.0.0.0/8`, `169.254.169.254`, `10.0.0.0/8`) antes do `fetch`.
- [ ] **ST-11B.03 — Documentar Contrato Completo de `fiscalService.issueNfse`** (`🔴 LACUNA`)
  - Completar especificação do provedor NFS-e quando a feature fiscal entrar em escopo produtivo.
