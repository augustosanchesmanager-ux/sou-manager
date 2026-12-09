# Requisitos — Sub-unidade: Ciclo de Billing e Feature Flags

> **Sub-unidade:** `faturamento-plataforma-superadmin/ciclo-billing-feature-flags` (Unidade 29/36)
> **Módulo Pai:** `faturamento-plataforma-superadmin`
> **Fontes de Evidência:** `domain/billing/billingEngine.ts:54-114`, `application/billing.ts:75-140`, `domain/billing/featureFlagService.ts:89-135`, `components/billing/FeatureGuard.tsx:23`, `supabase/functions/stripe-webhook/{index,contract}.ts`, `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql:197-237`.

---

## 1. Regras de Negócio (RN)

### RN-10A.01 — Transições Determinísticas de Assinatura (`processSubscription`) `🟢 CONFIRMADO`
- `trialing → active`: via `activate_free` quando plano `'free'` atinge `trial_ends_at`.
- `trialing → past_due`: via `start_past_due` quando plano pago (`pro`/`premium`) atinge `trial_ends_at`, abrindo janela de graça de `5` dias (`grace_ends_at`).
- `active → active`: via `renew` (`+30` dias + `issueInvoice` se plano pago).
- `active / past_due → cancelled`: via `finalize_cancellation` quando `cancel_at_period_end <= asOf`.
- `past_due → suspended`: via `suspend` quando `grace_ends_at <= asOf`.
- `suspended` e `cancelled` sempre retornam `{ type: 'none' }` em `processSubscription`; reativação de `past_due`/`suspended` ocorre somente via `BillingService.markPaid`.

### RN-10A.02 — Emissão Idempotente de Faturas e Reativação (`BillingService`) `🟢 CONFIRMADO`
- `issueInvoice`: executa apenas para planos pagos em `'active'`, usa chave idempotente `cycle_<subId>_<start>` e publica evento `InvoiceCreated`.
- `markPaid`: grava tentativa `'success'`, publica `InvoicePaid` e `PaymentSucceeded`, e promove `past_due`/`suspended` para `'active'`.

### RN-10A.03 — Resolução de Feature Flags Fail-Closed `🟢 CONFIRMADO`
- `tenant_has_feature(p_tenant_id, p_feature)` no PostgreSQL e `FeatureFlagServiceImpl.can(tenantId, featureKey)` no client operam em **fail-closed**:
  - Cross-tenant não superadmin → `false`;
  - Tenant `suspended`/`archived` ou trial expirado (`trial_ends_at <= now()`) → `false`;
  - Override explícito em `feature_flags` tem precedência sobre `plan_features`.
- `<FeatureGuard>` substitui acesso bloqueado por `<UpgradePrompt>`.

### RN-10A.04 — Validação HMAC e Anti-Replay no `stripe-webhook` `🟢 CONFIRMADO`
- Verifica assinatura HMAC-SHA256 timing-safe sobre `rawBody` com tolerância máxima de `5` minutos (`verifyStripeSignature`).
- Assinatura inválida retorna HTTP `400`; evento já processado em `record_webhook_event` retorna HTTP `200 { duplicate: true }`; evento novo é inserido em `outbox_items` como `'pending'`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Ciclo de Billing Stack A e Gate Fail-Closed

  Cenário: Assinatura suspensa nunca é reativada pelo motor de ciclo
    Dado uma assinatura com status = "suspended"
    Quando processSubscription(sub, asOfIso) é executado
    Então deve retornar ação { type: "none" }

  Cenário: Exibição de UpgradePrompt no FeatureGuard para recurso fora do plano
    Dado um tenant no plano "free" sem override para a feature "bi"
    Quando o usuário acessa um componente envolto por <FeatureGuard feature="bi">
    Então o sistema deve renderizar <UpgradePrompt> em vez de erro 403 genérico
```
