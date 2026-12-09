# Requisitos — Módulo 10: Faturamento da Plataforma, Feature Flags e SuperAdmin

> **Módulo:** `faturamento-plataforma-superadmin` (Unidade 28/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `ciclo-billing-feature-flags/` (Unidade 29/36 — Motor de Assinaturas Stack A, Catálogo de 20 Feature Keys, Gate Fail-Closed e Stripe Webhook)
> - `console-superadmin-monitoramento/` (Unidade 30/36 — Console SuperAdmin, Upgrade Assistido e Monitoramento Supabase)
> **Fontes de Evidência:** `domain/billing/`, `application/billing.ts`, `components/billing/FeatureGuard.tsx`, `services/platformBillingService.ts` (deprecado), `supabase/functions/stripe-webhook/`, `supabase/functions/supabase-usage-monitor/`, `supabase/functions/_shared/usage-monitor-auth.ts`, `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql`, `_reversa_sdd/code-analysis.md:517-540`, `_reversa_sdd/adrs/005-billing-stack-a-and-feature-flags.md`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 10 governa a **monetização SaaS do SMG Barber** (Stack A canônico: planos `free`, `pro`, `premium`, trial `pro` de 7 dias com janela de graça de 5 dias, emissão de faturas e webhook Stripe), o **controle de acesso por plano via 20 Feature Keys em modo fail-closed** (front-end `<FeatureGuard>` + RPC autoritativa `tenant_has_feature`) e a **operação administrativa central** no Console `SuperAdmin` com monitoramento autenticado de recursos Supabase. `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-10.01 — Motor de Ciclo de Vida de Assinaturas (Stack A — ADR-055) `🟢 CONFIRMADO`
- `processSubscription` (`domain/billing/billingEngine.ts:54`) é a única fonte pura e determinística das transições: `trialing`, `active`, `past_due`, `suspended`, `cancelled`.
- Invariantes: `suspended` e `cancelled` nunca são reativados automaticamente pelo ciclo (retornam `{ type: 'none' }`); reativação ocorre apenas via confirmação de pagamento (`BillingService.markPaid`, `application/billing.ts:127`).
- `BillingService.issueInvoice` (`application/billing.ts:75`) emite faturas apenas para planos pagos (`pro`/`premium`) em status `'active'`, de forma idempotente (`cycle_<subId>_<start>`); planos `'free'` e `'trial'` nunca geram `Invoice`.
- Tabelas legadas (`platform_plans`, `platform_subscriptions`, `platform_invoices` em `services/platformBillingService.ts:15-20`) são explicitamente deprecadas em favor do Stack A (`plans`, `subscriptions`, `invoices`, `payment_attempts`).

### RF-10.02 — Catálogo de 20 Feature Keys e Gate Fail-Closed `🟢 CONFIRMADO`
- Catálogo versionado (`PLAN_CATALOG_VERSION = 1` + `CATALOG_FINGERPRINT`, `free=14`, `pro=15`, `premium=20`) cobrindo as 20 keys de `domain/billing/featureKey.ts:18-46`.
- Resolução em cascata (`FeatureFlagServiceImpl.resolve` / `can`, `domain/billing/featureFlagService.ts:89, 126`) e gate autoritativo no banco (`tenant_has_feature`, `20261120203000_gtm_trial_7d_pro_provisioning.sql:197`):
  1. Bloqueio fail-closed para cross-tenant não superadmin;
  2. Bloqueio fail-closed para `suspended`/`archived` ou trial vencido (`trial_ends_at <= now()`);
  3. Precedência de override em `feature_flags`;
  4. Consulta à matriz `plan_features(t.plan, p_feature)`.
- Na UI, `<FeatureGuard>` (`components/billing/FeatureGuard.tsx:23`) renderiza `<UpgradePrompt>` em vez de erro `403` genérico.

### RF-10.03 — Ingestão Segura de Webhooks Stripe `🟢 CONFIRMADO`
- `stripe-webhook` (`supabase/functions/stripe-webhook/index.ts:16`, `contract.ts:118`) verifica assinatura HMAC-SHA256 timing-safe sobre o body bruto com janela anti-replay de 5 minutos, deduplica via RPC `record_webhook_event` (retornando HTTP `200 duplicate=true` se já visto) e enfileira em `outbox_items` (`'pending'`).

### RF-10.04 — Console SuperAdmin e Monitoramento Supabase `🟢 CONFIRMADO`
- `pages/SuperAdmin.tsx`, `pages/SupabaseMonitoring.tsx` e `pages/Support.tsx` oferecem gestão de tenants, upgrade assistido (`activateAssistedPlanUpgrade`) e telemetria de uso da infraestrutura.
- `supabase-usage-monitor` (`supabase/functions/_shared/usage-monitor-auth.ts:50-120`) exige JWT + confirmação via RPC `current_is_super_admin_from_auth_uid()` (nunca `user_metadata`), whitelist de `AllowedResourceType` (`database_size`, `requests`, `cpu`, `bandwidth`, `auth_users`, `storage`) e limite `MAX_METRICS_PER_BATCH = 100`.

---

## 3. Débitos Técnicos e Divergências Confirmadas

1. **Divergência Documental de Trial (`_reversa_sdd/adrs/005-billing-stack-a-and-feature-flags.md:21`):** `docs/TAXONOMY.md` ainda menciona 14 dias de trial, enquanto o código e a migration `20261120203000` aplicam **7 dias de trial PRO** (decisão PO). `🟢 CONFIRMADO`.
2. **Violações de Arquitetura em Billing (`AGENTS.md` §5):** `guard-imports.mjs` reporta 1 forbidden import em `components/billing/StatusBanner.tsx`, e `guard-circular.mjs` reporta 1 dependência circular (`domain/billing/repository.ts ↔ supabaseBillingRepository.ts`). `🟢 CONFIRMADO`.

---

## 4. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: Billing Stack A, Feature Flags Fail-Closed e Monitoramento SuperAdmin

  Cenário: Bloqueio imediato de feature quando trial de 7 dias expira
    Dado um tenant em status "trial" cuja subscription "trialing" possui trial_ends_at <= now()
    Quando a RPC tenant_has_feature(tenant_id, "bi") é chamada
    Então deve retornar false imediatamente (fail-closed) mesmo antes da rotina periódica de billing

  Cenário: Deduplicação idempotente de webhook Stripe
    Dado um evento Stripe com assinatura HMAC-SHA256 válida já registrado em record_webhook_event
    Quando o mesmo webhook é reenviado pela Stripe
    Então a Edge Function deve responder HTTP 200 com duplicate = true sem criar novo item no outbox

  Cenário: Bloqueio de não-superadmin no supabase-usage-monitor
    Dado um usuário autenticado cujo current_is_super_admin_from_auth_uid() retorna false
    Quando envia lote de métricas para supabase-usage-monitor
    Então a Edge Function deve negar o acesso sem gravar em usage_logs
```
