# Architecture Decision Records (ADRs)

This directory contains architectural decisions for the SOU MANA.GER project.

## Index

| ADR | Status | Theme |
|---|---|---|
| [ADR-001](./ADR-001-Commission-vs-Settlement.md) | Accepted | Commission vs Settlement |
| [ADR-002](./ADR-002-repository-pattern.md) | Accepted | Repository Pattern |
| [ADR-003](./ADR-003-multi-tenant-isolation.md) | Accepted | Multi-Tenant Isolation |
| [ADR-004](./ADR-004-application-services.md) | Accepted | Application Services |
| [ADR-005](./ADR-005-rpc-strategy.md) | Accepted | RPC Strategy |
| [ADR-006](./ADR-006-event-bus.md) | Accepted | Event Bus |
| [ADR-007](./ADR-007-outbox-pattern.md) | Accepted | Outbox Pattern |
| [ADR-008](./ADR-008-audit-strategy.md) | Accepted | Audit Strategy |
| [ADR-009](./ADR-009-repository-naming.md) | Accepted | Repository Naming Conventions |
| [ADR-010](./ADR-010-architecture-guards.md) | Accepted (Amendment-01) | Architecture Guards (2026-07-24; Amd-01 fail-closed 2026-10-01) |
| [ADR-011](./ADR-011-phase-6.0.3-scope-team-onboarding.md) | Accepted | Phase 6.0.3 scope — Team Onboarding & Invitations |
| [ADR-012](./ADR-012-rpc-execute-grants.md) | Accepted | RPC EXECUTE grants — least-privilege by default |
| [ADR-013](./ADR-013-billing-tenant-featureflags.md) | Accepted | Billing × Tenant Lifecycle × Feature Flags — three decoupled contexts (6.0.5) |
| [ADR-014](./ADR-014-transactional-outbox.md) | Accepted | Transactional Outbox (D7) — atomicidade RPC + enqueue |
| [ADR-015](./ADR-015-pipeline-observability.md) | PRODUCTION CERTIFIED | Pipeline Financeiro — Observabilidade Crítica (PROD certified 2026-08-28) |
| [ADR-016](./ADR-016-dispatcher-server-side.md) | PRODUCTION CERTIFIED | Dispatcher Server-side — Autoridade de Processamento Assíncrono Multi-tenant (D8) (PROD certified 2026-08-28) |
| [ADR-017](./ADR-017-financial-vs-operational-cycle.md) | Accepted | Ciclo Operacional × Ciclo Financeiro — Pagamento Antecipado e Atendimento Independente (G0 2026-08-29) |
| [ADR-018](./ADR-018-payment-contract.md) | Accepted | Contrato de Pagamento — `payment_type` + Tabela `comanda_payments` (G0 2026-08-29) |
| [ADR-019](./ADR-019-role-authorization.md) | Accepted | Autorização por Papel — Menor Privilégio em Operações Financeiras e Operacionais (G0 2026-08-29) |
| [ADR-020](./ADR-020-attended-at-backfill.md) | Accepted | Estratégia de `attended_at` — Atendimento Realizado e Política de Backfill (G0 2026-08-29) |
| [ADR-021](./ADR-021-rpc-tenant-scoped-authorization.md) | Accepted | Autorização Tenant-Scoped em RPCs — Correção do Finding Crítico FASE 3 (P4/P5/P7) (2026-09-01) |
| [ADR-022](./ADR-022-ci-policy-quality-gates.md) | Accepted | Política de CI/CD e Quality Gates — FASE 6, item 6.1 (2026-09-03) |
| [ADR-023](./ADR-023-f1-staff-role-hierarchy-enforcement.md) | Accepted | F1 — Enforcement de hierarquia de papéis de Staff no banco (2026-09-14) |
| [ADR-024](./ADR-024-ci-workflow-regularization.md) | Proposed | Regularização dos CI Workflows + Política Operacional de Override (R5-IMPLEMENT-1, 2026-09-21) |
| [ADR-025](./ADR-025-smg-pr-approve-bootstrap.md) | Proposed | Bootstrap do Mecanismo `smg-pr-approve` — Exceção Formal de Governança (R5.3-GOV-BOOTSTRAP, 2026-09-21) |
| [ADR-026](./ADR-026-merge-not-equal-deploy-prod-gate.md) | Accepted (Amendment-01, Amendment-02) | `MERGE ≠ DEPLOY PROD` — Gate C+D (2026-09-24; Amd-01 2026-09-27; Amd-02 CD híbrido Vercel 2026-10-02) |
| [ADR-027](./ADR-027-billing-contracts-type-segregation.md) | Accepted | Segregação de Contratos de Billing e Desacoplamento de Tipos de Tenant (ADR-027, 2026-10-02) |
| [ADR-030](./ADR-030-payout-cycles-and-advances.md) | Accepted | Ciclos de Repasse, Gestão de Vales e Refatoração de Folha — SMG-PAYOUT-SCHEDULES (2026-10-03) |
| [ADR-031](./ADR-031-unified-metric-card.md) | Proposed (Amendment-01) | Componente unificado de métricas + identidade creme/dourado claro (2026-10-06; Amd-01 2026-10-08) |
| [ADR-032](./ADR-032-public-online-booking.md) | Proposed | Agendamento Online Público — Booking Web Anônimo (P.02-BOOKING-PUBLIC, 2026-10-09) |
| [ADR-032-API](./ADR-032-public-api-and-webhooks.md) | Accepted | Public API Gateway e Webhooks Outbox com Assinatura Criptográfica HMAC (2026-11-05) |
| [ADR-033](./ADR-033-commission-reopen-cycles-and-status-transition.md) | Accepted | Ciclos de Comissão em Comandas Reabertas e Transição de Status no Ledger D7/D8 (C1, 2026-10-20) |
| [ADR-034](./ADR-034-item-granularity-in-commission-records.md) | Accepted | Granularidade por Item no Ledger de Comissões D7/D8 (C2, 2026-10-20) |
| [ADR-035](./ADR-035-appointment-comanda-sync-and-post-checkout-lock.md) | Accepted | Sincronização Agendamento × Comanda e Trava Pós-Checkout (2026-10-20) |
| [ADR-036](./ADR-036-payment-terminals-and-fee-snapshots.md) | Accepted | Cadastro de Maquininhas de Cartão e Snapshot Contábil de Taxas no Checkout (2026-10-21) |
| [ADR-037](./ADR-037-bank-reconciliation-ofx.md) | Proposed | Conciliação Bancária Automática via Importação de Extratos OFX/CSV (2026-10-26) |
| [ADR-038](./ADR-038-recurring-schedule-subscribers.md) | Accepted | Horário Fixo Recorrente para Assinantes Chef Club com Yield Management e Janela Rolante (2026-10-27) |
| [ADR-039](./ADR-039-auditoria-e-competencia-retroativa-com-pin.md) | Proposed | Auditoria e Competência Retroativa com PIN de Gerente (2026-11-05) |
| [ADR-040](./ADR-040-core-integrations-connectors.md) | Accepted | Arquitetura de Conectores e Integrações Core — Subfase 8.5 (2026-11-06) |
| [ADR-041](./ADR-041-marketplace-and-extensions.md) | Accepted | Arquitetura de Marketplace e Catálogo de Extensões — Subfase 8.4 (2026-11-06) |
| [ADR-042](./ADR-041-platform-billing-and-saas-metrics.md) | Accepted | Arquitetura de Faturamento da Plataforma SMG (Platform Billing) e Métricas de SaaS — Subfase 8.6 (2026-11-06) |
| [ADR-043](./ADR-042-multi-language-and-internationalization-i18n.md) | Deferred | Arquitetura de Internacionalização e Multi-Idioma (i18n & L10n) — Congelada pelo PO (2026-11-06) |
| [ADR-044](./ADR-043-enterprise-features-audit-logs-and-data-export.md) | Accepted | Arquitetura de Funcionalidades Enterprise, Auditoria Avançada e Portabilidade LGPD — Subfase 8.10 (2026-11-06) |
| [ADR-045](./ADR-045-financial-ecosystem-consolidation.md) | Accepted | Consolidação do Ecossistema Financeiro — Fiados, Ponto Único de Estorno e Fluxo de Caixa (2026-11-10) |
| [ADR-046](./ADR-046-audited-manager-comanda-adjustment.md) | Accepted | Ajuste Gerencial Auditado de Comanda — Status, Data de Abertura e Data de Pagamento (2026-11-10) |
| [ADR-047](./ADR-047-unified-commission-product-and-vales-rules.md) | Accepted | Unificação E2E das Regras de Comissão (Serviço, Produto, Coexecução), Fiado e Vales (2026-11-11) |
| [ADR-048](./ADR-048-cd-supabase-migrations-gate.md) | Accepted | Gate Controlado para Aplicação de Migrations Supabase em Produção (2026-11-12) |
| [ADR-049](./ADR-049-deploy-gate-pre-atribuicao.md) | Accepted | Gate de Deploy Pré-Atribuição — Smoke antes do Promote; proveniência P1; item 1a rejeitado (2026-11-17) |
| [ADR-050](./ADR-050-smg-barber-intelligence-phase-1.md) | Accepted | SMG Barber Intelligence — Fase 1 (Diagnóstico Inteligente de Gestão) (2026-11-19) |
| [ADR-051](./ADR-051-po-copilot-chief-of-staff.md) | Proposed | PO Copilot — SMG Chief of Staff (Arquitetura e Governança do Agente) (2026-11-19) |
| [ADR-052](./ADR-052-product-sales-by-staff-and-flexible-goals.md) | Accepted | Venda de Produtos por Profissional & Metas Flexíveis de Produtos (2026-11-20) |
| [ADR-055](./ADR-055-billing-stack-a-canonical-and-assisted-upgrade.md) | Accepted | Stack A como Fonte Única de Billing e Fluxo de Upgrade Assistido (2026-11-24) |
| [ADR-056](./ADR-056-application-layer-repository-pattern-migration.md) | Accepted | Migração Incremental da Camada `application/` para o Padrão Repository (`UXQ-008`, 2026-11-25) |
| [ADR-059](./ADR-059-split-payment-pending-transition-and-business-rules.md) | Accepted | Split Payment no PDV, Rastreabilidade de Parciais (`comanda_payments ↔ transactions`), Transição Automática para Pagamento Pendente e Central de Regras de Negócio (2026-11-27) |
| [ADR-060](./ADR-060-quick-pdv-dual-and-scoped-settlement-rbac.md) | Accepted | PDV Rápido Dual (`Express 1-Toque` + `Lançamento e Baixa Simultânea`) e RBAC Escopado no Settlement (2026-11-28) |
| [ADR-061](./ADR-061-stripe-self-service-checkout-with-assisted-fallback.md) | Accepted | Checkout Self-Service Stripe com Fallback Assistido (2026-12-08) |
| [ADR-062](./ADR-062-whatsapp-evolution-api-baileys-integration.md) | Accepted | Integração Multi-Tenant WhatsApp via Evolution API v2 (`WHATSAPP-BAILEYS`) — Fase A (2026-12-10) |
| [ADR-063](./ADR-063-whatsapp-ai-agent-and-realtime-inbox.md) | Accepted | Agente de Atendimento IA no WhatsApp + Inbox em Tempo Real (2026-12-14) |

---

## About ADRs

An Architecture Decision Record captures a significant architectural decision along with its context and consequences. When a future maintainer wonders *why* something works the way it does, the ADR provides the answer.

### Format

Each ADR follows this structure:

- **Context** — What situation prompted the decision?
- **Problem** — What needed to be resolved?
- **Decision** — What was decided?
- **Alternatives Considered** — What other options were evaluated?
- **Consequences** — What are the trade-offs?
- **Status** — Proposed, Accepted, Deprecated, Superseded

### Adding a new ADR

1. Create a new file: `ADR-NNN-Title.md`
2. Follow the format above
3. Update this README index
4. Reference the ADR in relevant code files
