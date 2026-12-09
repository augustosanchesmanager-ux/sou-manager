# Matriz de Rastreabilidade Código ↔ Especificação SDD

> **Artefato Global SDD** | Rastreamento completo dos 12 módulos (`36` unidades, `120` arquivos SDD)
> **Confiança:** `🟢 CONFIRMADO`

---

| # | Módulo SDD (`_reversa_sdd/`) | Sub-unidades | Principais Caminhos de Código / Migrations / Edge Functions | ADRs & Achados Críticos |
|---|---|---|---|---|
| **M1** | `autenticacao-acesso-tenant/` | `onboarding-provisionamento/`, `controle-acesso-rbac/` | `context/AuthContext.tsx`, `src/context/TenantContext.tsx`, `src/lib/supabase/client.ts`, `supabase/migrations/20261120203000_*` | ADR-001 (Multi-tenant RLS & SuperAdmin), Demo Mode local |
| **M2** | `agenda-agendamento-publico/` | `agendamento-online-publico/`, `gestao-agenda-interna/` | `pages/PublicBooking.tsx`, `pages/Schedule.tsx`, `services/publicBookingService.ts`, `domain/schedule/` | Fluxo anônimo isolado, buffer de horários e idempotência |
| **M3** | `comandas-checkout-pdv/` | `checkout-split-pagamento/`, `pdv-rapido-dual/` | `application/checkout.ts`, `pages/Comandas.tsx`, `pages/QuickSale.tsx`, RPC `finance_settle_comanda_and_enqueue` | ADR-004 (Split Payment & PDV), Atomicidade D7 |
| **M4** | `financeiro-fechamento-caixa/` | `fechamento-caixa-diario/`, `estorno-fiado-conciliacao/` | `application/cashClosing/`, `pages/Financial.tsx`, `pages/CashClosing.tsx`, conciliação OFX/CSV | ADR-002 (Separação Comissão vs Fechamento de Caixa) |
| **M5** | `comissoes-folha-metas/` | `calculo-comissoes-d7-d8/`, `ciclos-repasse-vales-metas/` | `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `pages/Commissions.tsx` | Canônicos congelados D8 (`npm run d8:verify`) |
| **M6** | `clientes-crm-clube-fidelidade/` | `clube-dos-chefes-assinaturas/`, `carteira-vouchers-retorno-inteligente/` | `domain/clients/`, `domain/club/`, `pages/Clients.tsx`, `pages/Club.tsx`, carteira/vouchers | Clube dos Chefes como módulo do SMG Barber |
| **M7** | `catalogo-estoque-kiosk/` | `estoque-360-baixa-vendas/`, `autoatendimento-kiosk/` | `domain/stock/{stockEngine,stockRepository}.ts`, `domain/kiosk/repository.ts`, `pages/kiosk/KioskPage.tsx`, `20260602031543_*` | **R-07.C1** PIN fail-open, **R-07.C2** split-brain localStorage, **R-07.C3** RPC sem check de tenant, **R-07.H1** `.or()` UUID |
| **M8** | `bi-performance-inteligencia-ia/` | `cockpit-bi-performance-relatorios/`, `diagnostico-copiloto-ia/` | `src/modules/bi/biCockpitService.ts`, `src/modules/performance/snapshot.ts`, `domain/reports/externalComparison.ts`, `supabase/functions/{ai-analyst,gemini-assistant,import-export}/` | ADR-007 (Zero Alucinação IA, Cache diário, Cold Start custo zero) |
| **M9** | `eventos-outbox-observabilidade/` | `outbox-worker-d8/`, `observabilidade-redacao-pii/` | `domain/events/`, `domain/events/outbox/supabaseOutbox.ts`, `supabase/functions/worker-dispatcher/`, `src/lib/observability/redact.ts`, `pages/Observability.tsx` | ADR-003 (Outbox D7 + Worker D8 sem `service_role`, Circuit Breaker F-02) |
| **M10** | `faturamento-plataforma-superadmin/` | `ciclo-billing-feature-flags/`, `console-superadmin-monitoramento/` | `domain/billing/`, `application/billing.ts`, `components/billing/FeatureGuard.tsx`, `supabase/functions/{stripe-webhook,supabase-usage-monitor}/`, `pages/SuperAdmin.tsx` | ADR-005 (Stack A, 20 Feature Keys fail-closed, Trial 7d PRO; débito circular `repository.ts ↔ supabaseBillingRepository.ts`) |
| **M11** | `api-publica-webhooks-ecossistema/` | `api-gateway-publica/`, `webhooks-outbox-cron/` | `supabase/functions/api-gateway/`, `supabase/functions/webhook-dispatcher/`, `20261204133000_*`, `20261205001000_*`, `domain/fiscal/fiscalTrigger.ts` | ADR-006 (API Gateway SHA-256 v1.8.0, Webhooks HMAC, `pg_cron` zero-idle Vault) |
| **M12** | `shell-frontend-design-system/` | `roteamento-resiliencia-offline/`, `design-system-componentes-ui/` | `index.tsx`, `App.tsx`, `vite.config.ts`, `vercel.json`, `index.css`, `src/lib/routing/lazyWithRetry.ts`, `components/{Layout,Sidebar,CommandPalette}.tsx` | `HashRouter`, alias `@/` na raiz, Warm Cream/Gold CSS-first, chunk recovery 15s |

---

## Artefatos Globais Transversais

- **OpenAPI 3.0.3:** `_reversa_sdd/openapi/api-gateway-v1.yaml`
- **User Stories:** `_reversa_sdd/user-stories/fluxos-principais.md`
- **Matriz Código ↔ Spec:** `_reversa_sdd/traceability/code-spec-matrix.md`
- **Impacto de Specs:** `_reversa_sdd/traceability/spec-impact-matrix.md`
- **Fundação (Fases 1–3):** `inventory.md`, `dependencies.md`, `code-analysis.md`, `data-dictionary.md`, `domain.md`, `state-machines.md`, `permissions.md`, `architecture.md`, `c4-context.md`, `c4-containers.md`, `c4-components.md`, `erd-complete.md`, `adrs/001..008`, `flowcharts/*.md`.
