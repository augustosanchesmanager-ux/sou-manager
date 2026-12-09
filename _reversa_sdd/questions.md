# Questões Consolidadas para Validação do PO — SMG Barber (Reversa SDD)

> **Gerado por:** `reversa-reviewer` (Fase 5)
> **Destinatário:** Augusto (PO)
> **Objetivo:** Consolidar todas as perguntas de negócio e decisões técnicas pendentes (`🔴 LACUNA` / `🟡 INFERIDO`) levantadas nos módulos `M1`–`M12`. Preencha o campo **Resposta** quando desejar encaminhar frentes de evolução ou correção.

---

## Bloco A — Segurança e Consistência Crítica (P0 — Módulo 7: Estoque & Kiosk)

### Q-01 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.01`) — Persistência Real do Estoque 360
- **Contexto:** `domain/stock/stockRepository.ts:480-616` grava ajustes manuais (`adjustInventoryWithPin`) e consumo interno apenas em memória/`localStorage` (`smg.stock360.<tenantId>`), enquanto `apply_inventory_sale_for_comanda` debita `public.products` e grava `public.inventory_movements` no PostgreSQL.
- **Pergunta:** Autoriza migrar ajustes manuais e consumo interno 100% para RPCs transacionais no PostgreSQL, eliminando o split-brain com `localStorage`?
- **Resposta:** *(pendente PO)*

### Q-02 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.02`) — Fail-Closed no PIN Gerencial (`validate_audit_pin`)
- **Contexto:** `domain/stock/stockRepository.ts:506-529` possui fallback `return normalized.length >= 6;` em caso de erro da RPC em produção (fail-open).
- **Pergunta:** Confirmar política 100% **fail-closed** em produção (rejeitar ajuste se a RPC falhar), restringindo bypass apenas ao `isLocalDemoEnabled()`?
- **Resposta:** *(pendente PO)*

### Q-03 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.03`) — Catálogo Vazio em Novos Tenants
- **Contexto:** `domain/stock/stockRepository.ts:207-209` retorna 6 produtos demo hardcoded (`prod-seed-1..6`) quando `products` retorna 0 linhas.
- **Pergunta:** Substituir o seed fallback por **empty state** em produção para novos tenants sem produtos cadastrados?
- **Resposta:** *(pendente PO)*

### Q-04 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.04`) — Modelo de Autenticação do Totem Kiosk
- **Contexto:** `domain/kiosk/repository.ts:134-210` e `pages/kiosk/KioskPage.tsx`.
- **Pergunta:** O Totem físico opera sempre autenticado (sessão de recepção/dispositivo) ou deve suportar acesso anônimo via token de dispositivo + slug?
- **Resposta:** *(pendente PO)*

---

## Bloco B — Billing, Trial e Governança de Plataforma (Módulo 10)

### Q-05 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.01`) — Remoção do Stack Legado `platform_*`
- **Contexto:** `services/platformBillingService.ts:15-20` depreca `platform_plans`, `platform_subscriptions` e `platform_invoices` em favor do Stack A (ADR-055).
- **Pergunta:** Algum tenant histórico ou relatório do SuperAdmin ainda depende dessas tabelas legadas, ou podemos agendar sua remoção?
- **Resposta:** *(pendente PO)*

### Q-06 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.02`) — Alinhamento Documental do Trial (7 dias vs. 14 dias)
- **Contexto:** `docs/TAXONOMY.md` ainda menciona 14 dias, enquanto `20261120203000_gtm_trial_7d_pro_provisioning.sql` aplica 7 dias de trial PRO.
- **Pergunta:** Autoriza atualizar `docs/TAXONOMY.md` para 7 dias de trial PRO em frente documental isolada?
- **Resposta:** *(pendente PO)*

### Q-07 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.03`) — Self-Service Stripe vs. Upgrade Assistido
- **Contexto:** Coexistem `stripe-webhook` e `activateAssistedPlanUpgrade`.
- **Pergunta:** O checkout self-service Stripe já está liberado comercialmente ou o upgrade continua assistido pelo SuperAdmin?
- **Resposta:** *(pendente PO)*

---

## Bloco C — API Pública, Webhooks e Fiscal (Módulo 11)

### Q-08 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.01`) — Rate Limit no `api-gateway`
- **Contexto:** `supabase/functions/api-gateway/` autentica por SHA-256 + escopos, sem rate-limit explícito por API Key.
- **Pergunta:** Qual a cota de requisições por minuto/dia desejada por plano (`pro` vs. `premium`)?
- **Resposta:** *(pendente PO)*

### Q-09 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.02`) — Restrição Anti-SSRF em Webhooks
- **Contexto:** `webhook-dispatcher` envia HTTP POST para `webhook_subscriptions.url`.
- **Pergunta:** Exigir exclusivamente `https://` e bloquear IPs privados/loopback no cadastro e no dispatcher?
- **Resposta:** *(pendente PO)*

### Q-10 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.03`) — Status Produtivo da NFS-e (`domain/fiscal/`)
- **Contexto:** `domain/fiscal/fiscalTrigger.ts` aciona `fiscalService.issueNfse` de forma assíncrona quando `auto_issue_on_close` está habilitado.
- **Pergunta:** A emissão de NFS-e está em produção ativa ou em piloto/homologação?
- **Resposta:** *(pendente PO)*

---

## Bloco D — Autenticação, Comissões e CRM (Módulos 1, 5 e 6)

### Q-11 (`M1` / `autenticacao-acesso-tenant/questions.md`) — Hardening Pendente de RLS/RPC
- **Contexto:** `AGENTS.md` §2 lista verificações de hardening pendentes em produção (`20260723000000_security_fix_rls_critical.sql`, check de `auth.uid()` em `approve_access_request()`, destino de `close_order()` legado, `FOR UPDATE` em SELECTs críticos).
- **Pergunta:** Confirmar quais itens desse checklist já foram aplicados no banco remoto de produção para atualizar o baseline de segurança?
- **Resposta:** *(pendente PO)*
