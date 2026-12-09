# Questões Consolidadas para Validação do PO — SMG Barber (Reversa SDD)

> **Gerado por:** `reversa-reviewer` (Fase 5)
> **Destinatário:** Augusto (PO)
> **Status:** **11/11 respondidas pelo PO em 2026-12-09** (Frentes isoladas abertas nos PRs `#476`, `#477` e `#478`).

---

## Bloco A — Segurança e Consistência Crítica (P0 — Módulo 7: Estoque & Kiosk)

### Q-01 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.01`) — Persistência Real do Estoque 360
- **Contexto:** `domain/stock/stockRepository.ts:480-616` grava ajustes manuais (`adjustInventoryWithPin`) e consumo interno apenas em memória/`localStorage` (`smg.stock360.<tenantId>`), enquanto `apply_inventory_sale_for_comanda` debita `public.products` e grava `public.inventory_movements` no PostgreSQL.
- **Pergunta:** Autoriza migrar ajustes manuais e consumo interno 100% para RPCs transacionais no PostgreSQL, eliminando o split-brain com `localStorage`?
- **Resposta:** **APROVADO (Augusto, PO — 2026-12-09).** Migrar 100% para RPCs transacionais no PostgreSQL + incluir script/helper de migração para dados residuais em `localStorage`. **Executado no PR #476** (`domain/stock/stockRepository.ts`, `domain/stock/migrateLocalStock360.ts`, migration `20261209020000_bloco_a_stock360_rpcs_and_tenant_guard.sql` — pendente aplicação em PROD).

### Q-02 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.02`) — Fail-Closed no PIN Gerencial (`validate_audit_pin`)
- **Contexto:** `domain/stock/stockRepository.ts:506-529` possui fallback `return normalized.length >= 6;` em caso de erro da RPC em produção (fail-open).
- **Pergunta:** Confirmar política 100% **fail-closed** em produção (rejeitar ajuste se a RPC falhar), restringindo bypass apenas ao `isLocalDemoEnabled()`?
- **Resposta:** **CONFIRMADO (Augusto, PO — 2026-12-09).** Política 100% fail-closed em produção. **Executado no PR #476.**

### Q-03 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.03`) — Catálogo Vazio em Novos Tenants
- **Contexto:** `domain/stock/stockRepository.ts:207-209` retorna 6 produtos demo hardcoded (`prod-seed-1..6`) quando `products` retorna 0 linhas.
- **Pergunta:** Substituir o seed fallback por **empty state** em produção para novos tenants sem produtos cadastrados?
- **Resposta:** **CONFIRMADO (Augusto, PO — 2026-12-09).** Empty state real (`[]`) em produção. **Executado no PR #476.**

### Q-04 (`M7` / `catalogo-estoque-kiosk/questions.md#Q-07.04`) — Modelo de Autenticação do Totem Kiosk
- **Contexto:** `domain/kiosk/repository.ts:134-210` e `pages/kiosk/KioskPage.tsx`.
- **Pergunta:** O Totem físico opera sempre autenticado (sessão de recepção/dispositivo) ou deve suportar acesso anônimo via token de dispositivo + slug?
- **Resposta:** **SEMPRE LOGADO (Augusto, PO — 2026-12-09).** Rota `/kiosk/:tenantSlug` movida para dentro de `<ProtectedRoute />`, lookup UUID vs slug separado, `tenantId` obrigatório em mutações de dispositivos, propagação de `{ error }` e rearmamento do timer de 15s de `showAmbient`. **Executado no PR #476.**

---

## Bloco B — Billing, Trial e Governança de Plataforma (Módulo 10)

### Q-05 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.01`) — Remoção do Stack Legado `platform_*`
- **Contexto:** `services/platformBillingService.ts:15-20` depreca `platform_plans`, `platform_subscriptions` e `platform_invoices` em favor do Stack A (ADR-055).
- **Pergunta:** Algum tenant histórico ou relatório do SuperAdmin ainda depende dessas tabelas legadas, ou podemos agendar sua remoção?
- **Resposta:** **AUDITAR ANTES DE REMOVER (Augusto, PO — 2026-12-09).** Auditoria read-only concluída em 2026-12-09: em PROD (`ushsnmlbeurfvlkieiln`), `platform_subscriptions = 0` linhas, `platform_invoices = 0` linhas e `platform_plans = 3` linhas estáticas; no código, **nenhuma página/hook/componente** importa `platformBillingService` (apenas o próprio serviço `@deprecated` e testes legados `platform-billing-service.test.ts` / `fase8_11_saas_certification.test.ts`). Pronto para agendar descomissionamento formal (ADR-055 Fase 2) quando o PO autorizar.

### Q-06 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.02`) — Alinhamento Documental do Trial (7 dias vs. 14 dias)
- **Contexto:** `docs/TAXONOMY.md` ainda menciona 14 dias, enquanto `20261120203000_gtm_trial_7d_pro_provisioning.sql` aplica 7 dias de trial PRO.
- **Pergunta:** Autoriza atualizar `docs/TAXONOMY.md` para 7 dias de trial PRO em frente documental isolada?
- **Resposta:** **AUTORIZADO (Augusto, PO — 2026-12-09).** Atualizado em `docs/TAXONOMY.md` nesta frente documental isolada.

### Q-07 (`M10` / `faturamento-plataforma-superadmin/questions.md#Q-10.03`) — Self-Service Stripe vs. Upgrade Assistido
- **Contexto:** Coexistem `stripe-webhook` e `activateAssistedPlanUpgrade`.
- **Pergunta:** O checkout self-service Stripe já está liberado comercialmente ou o upgrade continua assistido pelo SuperAdmin?
- **Resposta:** **UPGRADE ASSISTIDO PELO SUPERADMIN (Augusto, PO — 2026-12-09).** Checkout self-service Stripe permanece não liberado comercialmente como fluxo principal.

---

## Bloco C — API Pública, Webhooks e Fiscal (Módulo 11)

### Q-08 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.01`) — Rate Limit no `api-gateway`
- **Contexto:** `supabase/functions/api-gateway/` autentica por SHA-256 + escopos, sem rate-limit explícito por API Key.
- **Pergunta:** Qual a cota de requisições por minuto/dia desejada por plano (`pro` vs. `premium`)?
- **Resposta:** **DIMENSIONADO PARA FREE TIER (Augusto, PO — 2026-12-09).** Definidas cotas padrão configuráveis por env vars: `free`/`trial` = `15/min` e `150/dia`; `pro` = `30/min` e `500/dia`; `premium`/`elite` = `60/min` e `1.500/dia`. **Executado no PR #478** (`api-gateway/rateLimit.ts`, `api-gateway/index.ts`, migration `20261209030000_bloco_c_api_rate_limit_and_webhook_ssrf.sql` — pendente aplicação/deploy em PROD).

### Q-09 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.02`) — Restrição Anti-SSRF em Webhooks
- **Contexto:** `webhook-dispatcher` envia HTTP POST para `webhook_subscriptions.url`.
- **Pergunta:** Exigir exclusivamente `https://` e bloquear IPs privados/loopback no cadastro e no dispatcher?
- **Resposta:** **SIM (Augusto, PO — 2026-12-09).** Aplicado no cadastro via trigger `trg_validate_webhook_subscription_url` e no dispatcher via `webhook-dispatcher/ssrf.ts` + `redirect: 'manual'`. **Executado no PR #478.**

### Q-10 (`M11` / `api-publica-webhooks-ecossistema/questions.md#Q-11.03`) — Status Produtivo da NFS-e (`domain/fiscal/`)
- **Contexto:** `domain/fiscal/fiscalTrigger.ts` aciona `fiscalService.issueNfse` de forma assíncrona quando `auto_issue_on_close` está habilitado.
- **Pergunta:** A emissão de NFS-e está em produção ativa ou em piloto/homologação?
- **Resposta:** **PILOTO / HOMOLOGAÇÃO (Augusto, PO — 2026-12-09).** Detalhamento de `GAP-09` mantido sob demanda para futura evolução fiscal/integrações.

---

## Bloco D — Autenticação, Comissões e CRM (Módulos 1, 5 e 6)

### Q-11 (`M1` / `autenticacao-acesso-tenant/questions.md`) — Hardening Pendente de RLS/RPC
- **Contexto:** `AGENTS.md` §2 lista verificações de hardening pendentes em produção (`20260723000000_security_fix_rls_critical.sql`, check de `auth.uid()` em `approve_access_request()`, destino de `close_order()` legado, `FOR UPDATE` em SELECTs críticos).
- **Pergunta:** Confirmar quais itens desse checklist já foram aplicados no banco remoto de produção para atualizar o baseline de segurança?
- **Resposta:** **VERIFICAÇÃO READ-ONLY AUTORIZADA E CONCLUÍDA EM PROD (Augusto, PO — 2026-12-09).** Confirmados aplicados em PROD (`ushsnmlbeurfvlkieiln`): `20260723000000_security_fix_rls_critical`, `20260914120000_fix_approve_access_request_auth_guard`, `20260813130200_h6_fix_f6_2_close_order_deactivation`, `20260831120000_seguranca_fix_bulk_close_comandas_admin` e `FOR UPDATE` nas RPCs financeiras core. Achado residual ADR-012 (36 assinaturas internas com `EXECUTE` para `PUBLIC`/`anon`) endereçado no **PR #477** (`20261209023000_bloco_d_revoke_anon_public_internal_rpcs.sql` — pendente aplicação em PROD).
