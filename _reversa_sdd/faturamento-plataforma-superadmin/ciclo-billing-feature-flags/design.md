# Design Técnico — Sub-unidade: Ciclo de Billing e Feature Flags

> **Sub-unidade:** `faturamento-plataforma-superadmin/ciclo-billing-feature-flags` (Unidade 29/36)
> **Artefatos de Código:** `domain/billing/{billingEngine,contracts,featureFlagService,featureKey,planCatalog,supabaseBillingRepository,types}.ts`, `application/billing.ts`, `components/billing/FeatureGuard.tsx`, `supabase/functions/stripe-webhook/`.

---

## 1. Máquina de Estados de Assinatura (`billingEngine.ts`)

```mermaid
stateDiagram-v2
    [*] --> trialing : "start_trial (7d pro)"
    trialing --> active : "activate_free (plano free)"
    trialing --> past_due : "start_past_due (+5d grace)"
    active --> active : "renew (+30d + issueInvoice)"
    active --> cancelled : "finalize_cancellation"
    past_due --> suspended : "suspend (grace expirado)"
    past_due --> active : "BillingService.markPaid()"
    past_due --> cancelled : "finalize_cancellation"
    suspended --> active : "BillingService.markPaid()"
    cancelled --> [*]
```

---

## 2. Proteção de Integridade do Catálogo

- `PLAN_CATALOG_VERSION = 1` + `CATALOG_FINGERPRINT` (`domain/billing/planCatalog.ts`) asseguram por teste automatizado que o catálogo TypeScript (20 `FeatureKey`, `free=14`, `pro=15`, `premium=20`) não diverge das seeds SQL de `plans`/`plan_features`. `🟢 CONFIRMADO`.
- `domain/billing/contracts.ts` (ADR-027) isola contratos de tipo para reduzir acoplamento entre módulos consumidores e o domínio de billing. `🟢 CONFIRMADO`.
