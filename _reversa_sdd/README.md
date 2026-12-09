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
