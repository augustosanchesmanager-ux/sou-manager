# Inventário de Superfície — sou-manager (SMG Barber)

> **Gerado por:** Reversa Scout (`v1.0.0`)
> **Data:** 2026-12-05
> **Branch analisada:** `chore/reversa-setup` (base `main` @ `46b072f`)
> **Escopo ativo de produto:** SMG Barber (com módulo Club dos Chefes) sobre arquitetura multi-tenant SMG Platform.

---

## 1. Visão Geral & Topologia do Repositório

- 🟢 **CONFIRMADO:** Aplicação SPA multi-tenant construída em **React 19 + Vite 6 + TypeScript 5.8 + Tailwind CSS v4**, usando **`HashRouter`** (`react-router-dom`) devido ao rewrite SPA no [vercel.json](vercel.json).
- 🟢 **CONFIRMADO:** O alias `@/` em `vite.config.ts` aponta para a **raiz do repositório**, resultando em **duas árvores de código coexistentes**:
  - **Árvore na raiz:** `domain/`, `application/`, `pages/`, `components/`, `services/`, `hooks/`, `context/`, `shared/`, `infra/`, `lib/`.
  - **Árvore `src/`:** `src/modules/`, `src/pages/`, `src/components/`, `src/hooks/`, `src/context/`, `src/lib/`, `src/middleware/`, `src/bootstrap/`, `src/types/`, `src/utils/`.
- 🟢 **CONFIRMADO:** Backend gerenciado no **Supabase** (`@supabase/supabase-js` + PostgreSQL com RLS estrito por `tenant_id` + Auth + Realtime + Storage + **17 pastas em `supabase/functions/`** sendo **16 Edge Functions Deno** e `_shared/`).
- 🟢 **CONFIRMADO:** Total de **2.596 arquivos ativos** fora de pastas excluídas (sendo **2.109 rastreados pelo Git** antes da instalação local do Reversa).

---

## 2. Estrutura de Diretórios Principais

```text
sou-manager/
├── application/             # Casos de uso / serviços de aplicação (appointment, authorization, cashClosing, checkout, chefClub, payout)
├── apps/                    # Configurações/definições por app
├── components/              # Componentes UI compartilhados na raiz (ui/, settings/, billing/, daily-summary/, charts/, Layout)
├── context/                 # AuthContext, LoadingContext, ThemeContext
├── docs/                    # Documentação oficial SMG, 62 ADRs, backlog, auditorias e certificações
├── domain/                  # Núcleo de domínio (~38 subdomínios, incluindo events/, commission/, billing/, comanda/, appointment/)
├── hooks/                   # Hooks customizados na raiz (useProductsController, useViaCep, usePaymentTerminals, etc.)
├── infra/                   # Adaptadores de infraestrutura na raiz
├── lib/                     # Utilitários na raiz
├── pages/                   # Páginas principais da SPA (Schedule, Checkout, Comandas, CashClosingPage, BI, SuperAdmin, etc.)
├── public/                  # Assets estáticos públicos
├── scripts/                 # Guards de arquitetura, checklist (smg:verify), export D8 e scripts operacionais
├── services/                # Clientes/serviços de dados (supabaseClient.ts, dailySummaryService, marketplaceService, integrationService, etc.)
├── shared/                  # Kernel compartilhado (números, normalização, status)
├── sql/                     # Utilitários SQL históricos
├── src/
│   ├── bootstrap/           # Inicialização de infraestrutura de eventos
│   ├── components/          # ErrorBoundary, access-control, comandas
│   ├── context/             # AppContext, TenantContext
│   ├── hooks/               # useEventInfrastructure, useBusinessInsights, useFeatureFlags, etc.
│   ├── lib/                 # supabase/, observability/, routing/, export/, apps/, finance/
│   ├── middleware/          # resolveApp.ts (resolução de app por hostname/subdomínio)
│   ├── modules/             # Módulos modernos (bi, club, commissions, dashboard, intelligence, performance, reports, schedule, smartReturn, superadmin, barber, auto, estetica, import-engine)
│   ├── pages/               # Páginas públicas/qualidade (booking/, feedback/, QualityDashboard)
│   ├── services/            # Serviços modernos sob src/
│   ├── types/               # Contratos de tipos (enterprise.ts, etc.)
│   └── utils/               # Mensagens de negócio, validações funcionais, recorrência
├── supabase/
│   ├── config.toml          # Configuração CLI Supabase & Edge Functions (verify_jwt, etc.)
│   ├── functions/           # 16 Edge Functions Deno + _shared/
│   └── migrations/          # 252 arquivos SQL de migrations timestampadas e históricas
└── tests/                   # 24 subdiretórios (unit, security, certification, business-rules, flows, e2e, d8, homologation, etc.)
```

*(Nota: diretórios locais auxiliares/temporários de ambiente observados na máquina, como `.backups/`, `.codegraph/`, `.fallow/`, `.omo/`, `.playwright-cli/`, `.vercel/`, `.vscode/`, `.codex-*` e `output/`, foram mantidos fora do escopo arquitetural do produto.)*

---

## 3. Linguagens e Contagem de Arquivos

> Base: varredura do repositório excluindo `node_modules`, `.git`, `.reversa`, `_reversa_sdd`, `.agents`, `.claude`, `.agent`, `.opencode`, `.worktrees`, `dist`, `build`, `coverage`, `__pycache__`, `.cache`, `test-results`, `playwright-report`. Total: **2.596 arquivos**.

| Linguagem / Tipo | Extensões | Quantidade | Confiança |
|---|---|---:|:---:|
| TypeScript | `.ts` (782) + `.tsx` (334) | **1.116** | 🟢 CONFIRMADO |
| Markdown (Docs / ADRs / Auditorias) | `.md` | 343 | 🟢 CONFIRMADO |
| JSON | `.json` | 343 | 🟢 CONFIRMADO |
| SQL (Migrations & scripts) | `.sql` | 302 | 🟢 CONFIRMADO |
| JavaScript / ESM / CJS | `.js` (106) + `.mjs` (67) + `.cjs` (13) | 186 | 🟢 CONFIRMADO |
| Logs locais | `.log` | 124 | 🟢 CONFIRMADO |
| Imagens / Vetores | `.png` (71) + `.jpg` (13) + `.svg` (2) | 86 | 🟢 CONFIRMADO |
| YAML (Workflows / Configs) | `.yml` | 40 | 🟢 CONFIRMADO |
| PowerShell (Harness / Ops) | `.ps1` | 11 | 🟢 CONFIRMADO |
| TOML (`supabase/config.toml`, etc.) | `.toml` | 8 | 🟢 CONFIRMADO |
| HTML (`index.html`, etc.) | `.html` | 3 | 🟢 CONFIRMADO |
| Outros (`.tmp`, `.txt`, `.local`, sem ext.) | — | 22 | 🟢 CONFIRMADO |

**Linguagem principal:** **TypeScript** (`1.116` arquivos `.ts`/`.tsx`).

---

## 4. Pontos de Entrada, Configurações e CI/CD

### Pontos de Entrada da Aplicação
- **Frontend Web SPA:** [`index.html`](index.html) → [`index.tsx`](index.tsx) (instala `installGlobalErrorHandlers()`, `installVitePreloadErrorHandler()` e monta `<ErrorBoundary><App /></ErrorBoundary>`) → [`App.tsx`](App.tsx) (`HashRouter`, providers `AuthProvider → TenantProvider → AppProvider → LoadingProvider → ThemeProvider` e rotas lazy).
- **Supabase Edge Functions (`supabase/functions/`):**
  - `api-gateway` (API Pública REST v1 — Fase 8)
  - `webhook-dispatcher` (Outbox de Webhooks HMAC-SHA256 — Fase 8)
  - `worker-dispatcher` (Worker D8 de comissões — ADR-016)
  - `ai-analyst` e `gemini-assistant` (Camada de IA / Gemini)
  - `import-export` (Exportação Excel / Import Engine)
  - `admin-create-user`, `invite-team-member`, `portal-auth` (Auth & Onboarding)
  - `site-sanchez-appointments`, `waitlist-notifier`, `process-reminders`, `notification-sweep` (Agenda & Notificações)
  - `stripe-webhook`, `supabase-usage-monitor` (Billing & Telemetria — `sync-google-reviews` removida em 2027-01-02 por decisão do PO até uso comercial com autenticação dedicada)

### Configurações & Docker
- **Build & Tooling:** `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `biome.json`, `architecture-baseline.json`, `playwright.config.ts`, `playwright.docs.config.ts`, `vitest.h2-8.config.ts`.
- **Deploy & Infraestrutura:** `vercel.json` (rewrite SPA), `supabase/config.toml`, `.env.example`.
- **Docker:** `Dockerfile` e `docker-compose.yml` **não encontrados** na raiz do repositório (`🟢 CONFIRMADO`).

### Pipelines CI/CD (`.github/workflows/`)
1. `.github/workflows/ci.yml` — Gates obrigatórios (`typecheck`, `build`, `unit`, `architecture:ci`, `validate`) e advisories (`lint advisory`, `e2e smoke advisory`).
2. `.github/workflows/deploy-production.yml` — Promoção controlada na Vercel (`resolve-validate` → `pre-validate` → aprovação humana no Environment `Production` → `promote` → `post-validate`).
3. `.github/workflows/deploy-validate.yml` — Validação de deploys.
4. `.github/workflows/cd-migrations.yml` — Pipeline controlado de migrations Supabase.
5. `.github/workflows/smg-approve.yml` — Automação de aprovação via comentário `/approve` (`review-bot-smg`).

---

## 5. Pistas de Banco de Dados (Análise Superficial)

> A análise completa de tabelas, colunas, RLS, RPCs e triggers cabe ao agente `reversa-data-master`.

- 🟢 **CONFIRMADO:** **252 arquivos `.sql`** em `supabase/migrations/` (PostgreSQL no Supabase, com RLS multi-tenant por `tenant_id`, helpers `SECURITY DEFINER`, `pg_cron`, `pg_net` e Supabase Vault).
- 🟢 **CONFIRMADO:** **62 ADRs** em `docs/adr/` e **11 arquivos SQL legados** em `sql/`.
- 🟢 **CONFIRMADO:** Roteamento multi-schema opcional controlado por `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` em `src/lib/supabase/schemas.ts`.

---

## 6. Cobertura de Testes

| Tipo | Framework | Quantidade de Arquivos | Confiança |
|---|---|---:|:---:|
| Unitários, Segurança, Regras de Negócio & Certificação | **Vitest (`^4.1.10`)** | **261** arquivos `*.test.{ts,tsx,js,mjs}` | 🟢 CONFIRMADO |
| End-to-End (E2E) | **Playwright (`^1.65.1`)** | **32** arquivos `tests/e2e/**/*.spec.{ts,js}` | 🟢 CONFIRMADO |
| Homologação sob demanda | Vitest (`vitest.h2-8.config.ts`) | **3** arquivos em `tests/homologation/` | 🟢 CONFIRMADO |

---

## 7. Módulos Identificados para Escavação (Fase 2 — Arqueólogo)

Foram consolidados **12 módulos de domínio e infraestrutura** para análise sequencial:

1. `auth-access-tenant` — Autenticação (`AuthContext`), isolamento multi-tenant (`TenantContext`, `AppContext`), papéis/ACL, onboarding e convites.
2. `schedule-public-booking` — Agenda operacional, bloqueios, recorrência ("Cadeira Cativa"), agendamento público (`/agendar/:slug`), lista de espera e lembretes.
3. `comandas-checkout-pdv` — Abertura/gestão de comandas, PDV rápido dual, split payment, maquininhas de cartão e operações de atendimento.
4. `finance-cash-closing` — Fechamento de caixa cego, fluxo de caixa, contas a receber/fiados, despesas, categorias, recibos, conciliação e resumo diário.
5. `commissions-payroll-goals` — Motor de comissões (D7/D8 + ADR-001), ciclos de repasse, folha, vales e metas por profissional/produto.
6. `clients-crm-club-loyalty` — CRM de clientes 360°, carteira/créditos, promoções, retorno inteligente, avaliações/Google Reviews e Club dos Chefes.
7. `catalog-stock-kiosk` — Serviços, produtos, controle atômico de estoque, fornecedores e autoatendimento Kiosk.
8. `bi-performance-ai-intelligence` — Painel `/bi`, produtividade/lucratividade (`/performance`), relatórios (`/reports`), dashboards de qualidade e IA (`ai-analyst`, `gemini-assistant`, `import-export`).
9. `events-outbox-observability` — Event Bus, Event Store, Outbox Transacional D7/D8 (`worker-dispatcher`), Replay Engine, Offline Sync (`Dexie`) e Observabilidade.
10. `platform-billing-superadmin` — Planos SaaS, Billing Stack A, `useFeatureFlags`, compliance LGPD, SuperAdmin e monitoramento Supabase.
11. `public-api-webhooks-ecosystem` — Public API Gateway (`api-gateway`), Webhooks Outbox HMAC (`webhook-dispatcher`), cron Vault de custo zero, Marketplace e Conectores Core.
12. `frontend-shell-design-system` — Shell da SPA (`App.tsx`, `Layout.tsx`), roteamento `HashRouter`, Design System Atelier Tech (`components/ui/`), configurações e suporte.

---

## 8. Integrações Externas Detectadas

| Integração | Natureza / Evidência no Código | Confiança |
|---|---|---|
| **Supabase** | Auth, PostgreSQL + RLS, Realtime, Storage, Vault, `pg_cron`/`pg_net` e 16 Edge Functions (`@supabase/supabase-js`) | 🟢 CONFIRMADO |
| **Google Gemini AI** | Diagnóstico de BI e assistente (`@google/generative-ai`, `ai-analyst`, `gemini-assistant`) | 🟢 CONFIRMADO |
| **Vercel** | Hospedagem SPA, Analytics (`@vercel/analytics`) e promoção controlada via API (`deploy-production.yml`) | 🟢 CONFIRMADO |
| **Stripe** | Processamento de webhooks de assinatura/billing (`supabase/functions/stripe-webhook`) | 🟢 CONFIRMADO |
| **ViaCEP** | Consulta de endereço por CEP no onboarding (`hooks/useViaCep.ts`) | 🟢 CONFIRMADO |
| **Google Reviews** | Link direto de avaliação (`google_place_id` em `online_booking_settings`); Edge Function `sync-google-reviews` removida em 2027-01-02 por decisão do PO | 🟢 CONFIRMADO |
| **WhatsApp (`wa.me`)** | Links e templates operacionais de agendamento/reengajamento (`Clients`, `Schedule`, `SmartReturn`) | 🟢 CONFIRMADO |
| **Conectores Fase 8** | Provedores cadastrados para integração corporativa: Mercado Pago, Asaas, ContaAzul, Omie e RD Station (`services/integrationService.ts`) | 🟢 CONFIRMADO |
