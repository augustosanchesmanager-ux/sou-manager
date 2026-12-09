# Spec Impact Matrix & Blast Radius — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Objetivo:** mapear dependências cruzadas entre os **12 módulos** escavados e definir a validação mínima obrigatória antes de alterar qualquer componente.

---

## 1. Legenda de Códigos e Tipos de Impacto

- **Módulos:**
  - `M1`: `auth-access-tenant`
  - `M2`: `schedule-public-booking`
  - `M3`: `comandas-checkout-pdv`
  - `M4`: `finance-cash-closing`
  - `M5`: `commissions-payroll-goals`
  - `M6`: `clients-crm-club-loyalty`
  - `M7`: `catalog-stock-kiosk`
  - `M8`: `bi-performance-ai-intelligence`
  - `M9`: `events-outbox-observability`
  - `M10`: `platform-billing-superadmin`
  - `M11`: `public-api-webhooks-ecosystem`
  - `M12`: `frontend-shell-design-system`
- **Relacionamentos na Matriz:**
  - `RLS/Auth`: altera isolamento multi-tenant, sessão ou papel de acesso.
  - `Direto`: acoplamento direto de camada (`application/`, `domain/`, RPC ou UI compartilhada).
  - `Evento`: acoplamento assíncrono via `appEventBus`, `outbox_items` D7/D8 ou webhooks.
  - `Gate`: controle por plano/feature (`tenant_has_feature`, `ModuleRoute`, `FeatureGuard`).

---

## 2. Matriz 12×12 de Impacto (Linha Modificada → Coluna Impactada) (`🟢 CONFIRMADO`)

| Origem \ Impactado | M1 | M2 | M3 | M4 | M5 | M6 | M7 | M8 | M9 | M10 | M11 | M12 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **M1 `auth-access-tenant`** | — | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | RLS/Auth | Direto |
| **M2 `schedule-public-booking`** | Evento | — | Direto | Direto | — | Direto | Direto | Direto | Evento | — | Direto | Direto |
| **M3 `comandas-checkout-pdv`** | — | Direto | — | Direto | Evento | Direto | Direto | Direto | Evento | — | Evento | Direto |
| **M4 `finance-cash-closing`** | — | Direto | Direto | — | Evento | Direto | — | Direto | Evento | — | — | Direto |
| **M5 `commissions-payroll-goals`** | — | — | Direto | Direto | — | — | — | Direto | Direto | — | — | — |
| **M6 `clients-crm-club-loyalty`** | — | Direto | Direto | — | Evento | — | — | Direto | — | Gate | — | — |
| **M7 `catalog-stock-kiosk`** | — | Direto | Direto | — | Direto | — | — | Direto | — | Direto | Direto | — |
| **M8 `bi-performance-ai-intelligence`** | — | — | — | — | — | — | — | — | — | Gate | — | Direto |
| **M9 `events-outbox-observability`** | Direto | — | Direto | Direto | Direto | — | — | — | — | Direto | Evento | Direto |
| **M10 `platform-billing-superadmin`** | Direto | Gate | Gate | Gate | Gate | Gate | Gate | Gate | Evento | — | Gate | Direto |
| **M11 `public-api-webhooks-ecosystem`** | — | Direto | Direto | — | — | Direto | Direto | — | Evento | Gate | — | — |
| **M12 `frontend-shell-design-system`** | Direto | Direto | Direto | Direto | Direto | Direto | Direto | Direto | Direto | Direto | — | — |

---

## 3. Análise de Raio de Explosão (Blast Radius) — Pontos Críticos (`🟢 CONFIRMADO`)

| Módulo / Ativo Alterado | Raio de Explosão | Módulos Afetados | Controles & Gates Obrigatórios |
|---|---|---|---|
| **M1 (`AuthContext`, `schemas.ts`, helpers RLS)** | **Crítico / Global** | Todos os 12 módulos (`M1`..`M12`) | Testes de isolamento tenant/superadmin (`F03`/`F6-8`), `npm run smg:verify` e verificação no `SECURITY_AUDIT_RLS.md` / `RPC.md` |
| **M9 + M5 (`domain/commission/*`, `shared/numbers/normalize.ts`, `supabaseOutbox.ts`)** | **Crítico (Certificado PROD)** | M3, M4, M5, M9 (`worker-dispatcher` D8) | **`npm run d8:verify`** (obrigatório — STOP em divergência), Stop Conditions Amendment-04 e `tests/d8/` |
| **M3 (`application/checkout.ts`, RPC `finance_settle_comanda*`, `quickPdv.ts`)** | **Alto (Transacional)** | M2 (`ADR-035`), M4 (Caixa/Estorno), M5 (Outbox D7), M6 (Club/Vouchers), M7 (`apply_inventory_sale_for_comanda`), M11 (Fiscal trigger) | Testes unitários + fluxo PDV/Checkout E2E + validação `±0.05` + harness `tests/homologation/h2-8/` se mexer em estorno |
| **M10 (`domain/billing/planCatalog.ts`, `featureKey.ts`, `tenant_has_feature`)** | **Alto (Licenciamento)** | M1 (`TenantLifecycle`), M2..M8, M11, M12 (`Sidebar`/`FeatureGuard`) | Teste `planCatalogMigrationSync` (`CATALOG_FINGERPRINT` TS ↔ SQL) e atualização de `PLAN_CATALOG_VERSION` se houver mudança de catálogo |
| **M7 (`services`, `products`, `apply_inventory_sale_for_comanda`)** | **Médio / Estrutural** | M2, M3, M5 (`product_commission_rate` / metas), M11 (`/v1/services` `duration`, `/v1/products` `sale_price ?? price`) | Testes de estoque + verificação dos endpoints `/v1/services` e `/v1/products` em `api-gateway` |
| **M12 (`App.tsx`, `vite.config.ts`, `moduleRegistry.ts`, `lazyWithRetry.ts`)** | **Médio / Shell SPA** | Toda navegação da SPA, chunks e habilitação de módulos por vertical | `npm run typecheck`, `npm run build`, `npm run architecture:ci` e `npm run test:e2e:smoke` |

---

## 4. Checklist de Validação por Frente de Mudança (`🟢 CONFIRMADO`)

1. **Qualquer mudança em código de produção:** `npm run typecheck`, `npm run test`, `npm run build`, `npm run architecture:ci`, `npm run lint` e `npm run lint:root`, além de `npm run smg:verify`.
2. **Mudança em `domain/commission/`, `supabaseOutbox.ts` ou `worker-dispatcher`:** adicionar `npm run d8:verify` e suíte `tests/d8/`.
3. **Mudança em fluxos P0/P1 (`Auth`, `Schedule`, `Checkout`, `CashClosing`, `Commissions`, `PublicBooking`):** executar `npm run test:e2e` / `test:e2e:smoke` respeitando Page Objects e fixtures.
4. **Mudança em schema SQL (`supabase/migrations/`) ou workflows (`.github/workflows/`):** exige aprovação explícita do PO e ADR correspondente (`ROADMAP.md` congelado).
