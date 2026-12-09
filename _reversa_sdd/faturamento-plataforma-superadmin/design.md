# Design Técnico — Módulo 10: Faturamento da Plataforma, Feature Flags e SuperAdmin

> **Módulo:** `faturamento-plataforma-superadmin` (Unidade 28/36 — Módulo Pai)
> **ADR Vinculado:** `_reversa_sdd/adrs/005-billing-stack-a-and-feature-flags.md`

---

## 1. Arquitetura do Billing Stack A e Gate de Features

```mermaid
flowchart TD
    UI_Guard["FeatureGuard (components/billing/FeatureGuard.tsx)"] --> FF_Svc["FeatureFlagServiceImpl (domain/billing/featureFlagService.ts)"]
    FF_Svc -->|"fail-closed"| RPC_FF["RPC: tenant_has_feature(p_tenant_id, p_feature)"]
    RPC_FF --> PG_Plan["PostgreSQL: plans + plan_features + feature_flags + subscriptions"]

    App_Bill["BillingService (application/billing.ts)"] --> Engine["billingEngine.processSubscription (puro)"]
    App_Bill --> PG_Bill["PostgreSQL: subscriptions + invoices + payment_attempts"]

    Stripe["Stripe Webhook POST"] --> Edge_Stripe["Edge Function: stripe-webhook (HMAC-SHA256 + 5min)"]
    Edge_Stripe --> RPC_Dedup["RPC: record_webhook_event"]
    RPC_Dedup --> Outbox["PostgreSQL: outbox_items"]

    SA_UI["SuperAdmin / SupabaseMonitoring"] --> Edge_Mon["Edge Function: supabase-usage-monitor"]
    Edge_Mon --> Auth_SA["RPC: current_is_super_admin_from_auth_uid()"]
```

---

## 2. Catálogo Canônico de 20 Feature Keys (`domain/billing/featureKey.ts:18-46`) `🟢 CONFIRMADO`

- **Core Operacional (`free = 14`):** `appointments`, `pos`, `clients`, `services`, `products`, `team`, `dashboard`, `finance`, `cash_closing`, `commissions`, `receivables`, `expenses`, `vouchers`, `promotions` *(subconjunto validado por `CATALOG_FINGERPRINT`)*.
- **Expansão (`pro = 15`, `premium = 20`):** `chef_club`, `api`, `whatsapp`, `marketplace`, `multi_unit`, `bi`.

---

## 3. Pontos de Atenção Arquitetural

- **Dependência Circular Registrada (`AGENTS.md` §5):** `domain/billing/repository.ts ↔ supabaseBillingRepository.ts` e forbidden import em `components/billing/StatusBanner.tsx` permanecem no baseline atual e devem ser saneados em frente dedicada. `🟢 CONFIRMADO`.
- **Deprecação do Stack Legado:** `services/platformBillingService.ts` (`platform_plans`, `platform_subscriptions`, `platform_invoices`) não deve receber novos consumidores (ADR-055). `🟢 CONFIRMADO`.
