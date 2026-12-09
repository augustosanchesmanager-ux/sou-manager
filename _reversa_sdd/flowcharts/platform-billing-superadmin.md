# Fluxograma — Módulo `platform-billing-superadmin`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Máquina de Transições de Assinatura (`billingEngine.processSubscription`)

```mermaid
stateDiagram-v2
    [*] --> trialing : start_trial
    trialing --> active : activate_free (plano free após trial_ends_at)
    trialing --> past_due : start_past_due (plano pago após trial_ends_at + 5d grace)
    active --> active : renew (+30d + issueInvoice se pago)
    active --> cancelled : finalize_cancellation (cancel_at_period_end <= asOf)
    past_due --> suspended : suspend (grace_ends_at <= asOf)
    past_due --> active : BillingService.markPaid() (reativação manual)
    past_due --> cancelled : finalize_cancellation (cancel_at_period_end <= asOf)
    suspended --> active : BillingService.markPaid() (runCycle NUNCA reativa)
    cancelled --> [*] : Terminal
```

## 2. Gate de Feature Flags (`tenant_has_feature`) e Ingestão Stripe Webhook

```mermaid
flowchart TD
    Gate["tenant_has_feature(tenantId, feature)"] --> AuthCheck{"auth.uid() pertence ao tenant ou é superadmin?"}
    AuthCheck -->|"Não"| Deny["false (fail-closed)"]
    AuthCheck -->|"Sim"| StatusCheck{"suspended/archived ou trial expirado?"}
    StatusCheck -->|"Sim"| Deny
    StatusCheck -->|"Não"| OverrideCheck{"Existe override em feature_flags?"}
    OverrideCheck -->|"Sim"| UseOverride["Retorna feature_flags.override"]
    OverrideCheck -->|"Não"| MatrixCheck["Consulta plan_features(t.plan, p_feature)"]

    Hook["POST stripe-webhook (stripe-signature)"] --> Sig["verifyStripeSignature(rawBody, tolerance=5min)"]
    Sig -->|"Inválida"| H400["HTTP 400"]
    Sig -->|"Válida"| Dedup["RPC record_webhook_event(gateway, eventId)"]
    Dedup -->|"Duplicado"| H200Dup["HTTP 200 duplicate=true"]
    Dedup -->|"Novo"| Enqueue["INSERT outbox_items ('pending') -> HTTP 200"]
```
