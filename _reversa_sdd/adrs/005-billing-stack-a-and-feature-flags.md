# ADR-005 (Retroativo): Consolidação do Billing Stack A, Fail-Closed de Feature Flags e Trial Pro de 7 Dias

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e em Produção · **Confiança:** `🟢 CONFIRMADO`

## Contexto
O projeto acumulou duas pilhas concorrentes de faturamento SaaS (`platform_*` legado em `services/platformBillingService.ts` vs Stack A canônico em `domain/billing/`) e exibia risco de divergência entre o catálogo tipado em TypeScript (`20 FeatureKey`), as seeds SQL e o enforcement de expiração de trial no servidor. Além disso, em `2026-11-20` o PO ajustou a estratégia de entrada GTM para oferecer trial `pro` de `7` dias em novos cadastros.

## Evidências no Git e no Código
- [`docs/adr/ADR-013-billing-tenant-featureflags.md`](../../docs/adr/ADR-013-billing-tenant-featureflags.md), [`ADR-027-billing-contracts-type-segregation.md`](../../docs/adr/ADR-027-billing-contracts-type-segregation.md), [`ADR-055-billing-stack-a-canonical-and-assisted-upgrade.md`](../../docs/adr/ADR-055-billing-stack-a-canonical-and-assisted-upgrade.md).
- Commits `600013e` / `b9a115a` (`2026-11-21`, PR `#355` trial 7d PRO), `5893571` / `0597ab7` (`2026-11-24`, PR `#411` Stack A + upgrade assistido), e `20261120203000_gtm_trial_7d_pro_provisioning.sql`.
- Código: `domain/billing/{billingEngine,planCatalog,featureKey,featureFlagService,contracts}.ts`, `application/billing.ts`, `components/billing/FeatureGuard.tsx`.

## Decisão
1. **Stack A como Fonte Única (ADR-055):** tabelas `plans`, `features`, `plan_features`, `subscriptions`, `invoices` e `payment_attempts` formam o contrato único (`BillingService` como writer do agregado). O Stack legado (`platform_*`) fica explicitamente deprecado.
2. **Desacoplamento por Contratos (`ADR-027`):** `domain/billing/contracts.ts` elimina dependências circulares entre billing e módulos consumidores (`TenantStatus` canônico em `domain/tenant/types`).
3. **Catálogo Fingerprint & Gate Fail-Closed:** `PLAN_CATALOG_VERSION = 1` + `CATALOG_FINGERPRINT` validam sincronia entre TS e SQL por teste automatizado (`free=14`, `pro=15`, `premium=20`). Em runtime, `tenant_has_feature()` e `FeatureFlagService.can()` operam em **fail-closed** para `suspended`, `archived` e trial vencido (`trial_ends_at <= now()`).
4. **Provisionamento GTM (`20261120203000`):** `provision_new_tenant` inicia novos cadastros em `'draft'` / `'pro'`, ativando `'trial'` de `7` dias ao concluir onboarding e entrando em `past_due` (`5` dias de graça) após expiração.

## Consequências
- Elimina acesso indevido após fim de trial antes da rodada de sincronização do billing e evita `403` genéricos na UI graças ao `<FeatureGuard>`.
- **Atenção documental:** `docs/TAXONOMY.md` ainda registra `14 dias` de trial e precisa ser alinhado à decisão de `7 dias` do PO.
