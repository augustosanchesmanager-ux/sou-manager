# `_reversa_sdd/` — Mapa Técnico-Funcional do SMG Barber (Reversa SDD)

> **Função deste diretório:** consulta rápida para agentes de IA e engenheiros entenderem módulos, contratos, fluxos, permissões e entidades do sistema sem varrer todo o repositório.
>
> **Regra de precedência:**
> - **Governança, protocolo de mudança, deploy e regras invioláveis:** [`AGENTS.md`](../AGENTS.md) (Fonte Única de Verdade).
> - **Decisões arquiteturais formais (ADRs oficiais):** [`docs/adr/README.md`](../docs/adr/README.md) (`_reversa_sdd/adrs/` é apenas resumo derivado da extração).
> - **Fonte da verdade em caso de dúvida:** o código-fonte e as migrations em `supabase/migrations/`.

---

## 1. Mapas Globais

| Arquivo | O que responde |
|---|---|
| `architecture.md` | Visão geral arquitetural, camadas, padrões e fluxos críticos |
| `c4-context.md`, `c4-containers.md`, `c4-components.md` | Diagramas C4 do ecossistema, containers e componentes |
| `domain.md` · `data-dictionary.md` · `erd-complete.md` | Modelo de domínio, dicionário de dados e ERD completo |
| `permissions.md` | Matriz de papéis, RLS e controle de acesso |
| `state-machines.md` | Ciclos de vida (comanda, agendamento, tenant, outbox, etc.) |
| `inventory.md` · `dependencies.md` · `code-analysis.md` | Inventário de arquivos, dependências e análise técnica |
| `gaps.md` · `questions.md` · `confidence-report.md` | Registro consolidado de lacunas, decisões do PO e nível de confiança |
| `openapi/` · `flowcharts/` · `traceability/` · `user-stories/` | Especificação OpenAPI, fluxogramas, rastreabilidade e histórias |

---

## 2. Módulos de Domínio (Padrão Fixo: `requirements.md`, `design.md`, `contracts.md`, `tasks.md`)

| # | Pasta do Módulo | Escopo Principal |
|---|---|---|
| **M1** | `autenticacao-acesso-tenant/` | Auth, `AuthContext`, `TenantContext`, RBAC, convites, aprovação de acesso |
| **M2** | `agenda-agendamento-publico/` | Agenda interna, bloqueios, agendamento online público (`/agendar/:slug`) |
| **M3** | `comandas-checkout-pdv/` | Comandas, checkout, Quick PDV, pagamentos parciais/split, estornos |
| **M4** | `financeiro-fechamento-caixa/` | Transações, fechamento de caixa diário, contas a pagar/receber, conciliação |
| **M5** | `comissoes-folha-metas/` | Motor de comissões (ADR-001), adiantamentos, folha, metas e bonificações |
| **M6** | `clientes-crm-clube-fidelidade/` | Clientes, Club dos Chefes (assinaturas/créditos/recebíveis), fidelidade e CRM |
| **M7** | `catalogo-estoque-kiosk/` | Serviços, produtos, Estoque 360 (RPCs + PIN fail-closed), Totem Kiosk & QR |
| **M8** | `bi-performance-inteligencia-ia/` | Dashboard estratégico, BI, relatórios e Copiloto IA (Gemini) |
| **M9** | `eventos-outbox-observabilidade/` | Event Bus, EventStore, Outbox, worker D8 (`worker-dispatcher`), observabilidade |
| **M10** | `faturamento-plataforma-superadmin/` | Planos/assinaturas SaaS (Stack A — ADR-055), trial 7d PRO, SuperAdmin |
| **M11** | `api-publica-webhooks-ecossistema/` | `api-gateway` (API Keys + rate limit Free Tier), `webhook-dispatcher` (anti-SSRF), fiscal/integrações |
| **M12** | `shell-frontend-design-system/` | Layout, navegação, rotas, componentes UI e Design System |

---

## 3. Baseline Pós-Auditoria (2026-12-10)

- **Reversa SDD (`Q-01`–`Q-11`) + Backlog:** 100% resolvido e promovido em produção (`PRs #474–#482`, `deploy-production.yml` Run `#48251068789`).
- **Auditoria Técnica & UX — Onda 1 (`PRs #483–#486`, Frentes A–D):** promovida em produção (`Run #48398333703`).
- **Auditoria Técnica & UX — Onda 2 (`PRs #487–#490`, Frentes E–H):** promovida em produção (`Run #48455205794`), incluindo hardening RLS `public.tenant_goals` (`20261209224500`).
- **Escala >1.000, Hardening SQL & Refino UX (`PRs #491–#492`, Frentes I–J):** mergeados em `main` (`1de8697`), incluindo migration `20261210004000` aplicada em PROD (`submit_public_review` + `receive_purchase_order`).
- **Architecture Guard:** `0` violações (`repository=0`, `forbidden=0`, `circular=0`).
