# Questões em Aberto e Decisões Pendentes — Módulo 10: Billing e SuperAdmin

> **Módulo:** `faturamento-plataforma-superadmin` (Unidade 28/36)
> **Destinatário:** Augusto (PO)

---

## Q-10.01 — Remoção Definitiva do Stack Legado `platform_*` `🟡 INFERIDO`
- **Evidência:** `services/platformBillingService.ts:15-20` marca as tabelas `platform_plans`, `platform_subscriptions` e `platform_invoices` como deprecadas em favor do Stack A (ADR-055).
- **Pergunta para o PO:** Ainda existe algum tenant histórico ou relatório do SuperAdmin que dependa de leitura nas tabelas `platform_*`, ou já podemos agendar a frente de remoção do código legado?

## Q-10.02 — Sincronização Documental do Período de Trial (7 dias vs. 14 dias) `🟢 CONFIRMADO`
- **Evidência:** `_reversa_sdd/adrs/005-billing-stack-a-and-feature-flags.md:21` aponta que `docs/TAXONOMY.md` ainda registra `14 dias`, enquanto `20261120203000_gtm_trial_7d_pro_provisioning.sql` implementa `7 dias` no plano `pro`.
- **Pergunta para o PO:** Confirmar autorização para atualizar `docs/TAXONOMY.md` para 7 dias de trial PRO em frente documental dedicada?

## Q-10.03 — Automação Completa vs. Upgrade Assistido de Planos `🟡 INFERIDO`
- **Evidência:** O sistema suporta tanto `activateAssistedPlanUpgrade` quanto ingestão via `stripe-webhook` (`supabase/functions/stripe-webhook/`).
- **Pergunta para o PO:** No estágio comercial atual do SMG Barber, o self-service checkout Stripe já está habilitado para novos tenants ou o upgrade permanece majoritariamente assistido pelo SuperAdmin?
