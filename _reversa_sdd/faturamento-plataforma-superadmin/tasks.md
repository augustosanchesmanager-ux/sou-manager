# Plano de Tarefas (Backlog Técnico) — Módulo 10: Faturamento da Plataforma e SuperAdmin

> **Módulo:** `faturamento-plataforma-superadmin` (Unidade 28/36 — Módulo Pai)

---

## Backlog Técnico

- [ ] **T-10.01 — Alinhar `docs/TAXONOMY.md` para Trial PRO de 7 Dias** `🟢 CONFIRMADO`
  - Atualizar a referência histórica de 14 dias para refletir a decisão do PO e a migration `20261120203000_gtm_trial_7d_pro_provisioning.sql`.
- [ ] **T-10.02 — Sanear Forbidden Import e Dependência Circular em Billing** `🟢 CONFIRMADO`
  - Corrigir forbidden import em `components/billing/StatusBanner.tsx` e quebrar ciclo `domain/billing/repository.ts ↔ supabaseBillingRepository.ts` (registrados em `AGENTS.md` §5).
- [ ] **T-10.03 — Plano de Descomissionamento do Stack Legado (`services/platformBillingService.ts`)** `🟡 INFERIDO`
  - Auditar referências remanescentes a `platform_plans`, `platform_subscriptions` e `platform_invoices` e propor remoção após validação com o PO.
- [ ] **T-10.04 — Validação E2E do Fluxo `stripe-webhook` → `outbox_items` → `BillingService`** `🟢 CONFIRMADO`
  - Garantir testes automatizados para assinatura expirada (> 5 min), HMAC inválido (HTTP `400`) e evento duplicado (`duplicate: true`).
