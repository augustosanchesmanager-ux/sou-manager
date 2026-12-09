# Tarefas — Sub-unidade: Ciclo de Billing e Feature Flags

> **Sub-unidade:** `faturamento-plataforma-superadmin/ciclo-billing-feature-flags` (Unidade 29/36)

---

## Backlog de Execução

- [ ] **ST-10A.01 — Quebrar Dependência Circular `domain/billing/repository.ts ↔ supabaseBillingRepository.ts`** `🟢 CONFIRMADO`
  - Extrair interfaces puras para `domain/billing/contracts.ts` ou `repository.ts` sem importar a implementação concreta.
- [ ] **ST-10A.02 — Corrigir Forbidden Import em `components/billing/StatusBanner.tsx`** `🟢 CONFIRMADO`
  - Alinhar importação às regras de fronteira verificadas por `guard-imports.mjs`.
- [ ] **ST-10A.03 — Manter Sincronia de `CATALOG_FINGERPRINT` em Toda Alteração de Plano** `🟢 CONFIRMADO`
  - Garantir que qualquer nova `FeatureKey` atualize TS, seed SQL e testes de fingerprint juntos.
