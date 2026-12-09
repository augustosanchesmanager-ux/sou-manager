# Questões em Aberto e Decisões Pendentes — Módulo 11: API Pública e Webhooks

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36)
> **Destinatário:** Augusto (PO)

---

## Q-11.01 — Política de Rate Limit por API Key no `api-gateway` `🔴 LACUNA`
- **Evidência:** `supabase/functions/api-gateway/` implementa autenticação SHA-256, validação de escopos e `last_used_at`, sem evidência de rate-limiting por chave/minuto no código escavado.
- **Pergunta para o PO:** Qual o limite de requisições por minuto/dia esperado por API Key (por plano `pro` vs `premium`) para proteger o gateway contra abuso externo?

## Q-11.02 — Proteção Anti-SSRF nas URLs de Destino de Webhooks `🟡 INFERIDO`
- **Evidência:** `webhook-dispatcher` realiza `fetch` com timeout de `8000` ms contra `webhook_subscriptions.url`.
- **Pergunta para o PO:** Devemos exigir exclusivamente `https://` e bloquear IPs privados/loopback na camada de cadastro de `webhook_subscriptions` e no dispatcher?

## Q-11.03 — Escopo de Produção da Emissão Fiscal NFS-e (`domain/fiscal/`) `🔴 LACUNA`
- **Evidência:** `domain/fiscal/fiscalTrigger.ts` dispara `fiscalService.issueNfse` de forma assíncrona não-bloqueante quando `settings.auto_issue_on_close` está ativo.
- **Pergunta para o PO:** A emissão de NFS-e está ativa em produção para tenants do SMG Barber ou ainda em estágio piloto/experimental?
