# Arquitetura do Sistema — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Produto comercial ativo:** **SMG Barber** (vertical ativa sobre infraestrutura multi-tenant **SMG Platform**)
> **Escala de confiança:** `🟢 CONFIRMADO` (verificado em código/SQL/guards) · `🟡 INFERIDO` (deduzido por padrões/nomes) · `🔴 LACUNA` (requer validação humana)

---

## 1. Visão Geral & Estilo Arquitetural (`🟢 CONFIRMADO`)

A plataforma **SOU MANA.GER (`SMG Barber`)** combina três estilos complementares:

1. **SPA Modular em Camadas + Repository Pattern (Frontend):** React 19 + Vite 6 + TypeScript 5.8 + Tailwind CSS v4 (CSS-first em `index.css`, sem `tailwind.config`), usando `HashRouter` por exigência do rewrite de SPA em `vercel.json`. Toda lógica pura reside em `domain/`, casos de uso em `application/`, estado global somente via React Context (`ThemeProvider → LoadingProvider → AppProvider → AuthProvider → TenantProvider`), e acesso a dados isolado por repositórios (`0` violações no `npm run architecture:ci`).
2. **Backend-as-a-Service Multi-Tenant com RPCs Transacionais (Supabase):** PostgreSQL com **118 tabelas** mapeadas em migrations (`supabase/migrations/`), isolamento por `tenant_id` com RLS estrito, helpers `SECURITY DEFINER`, rotinas críticas atômicas via RPC (com `FOR UPDATE` e locks consultivos), Supabase Auth, Realtime, Storage, Vault e `pg_cron`/`pg_net`.
3. **Arquitetura Orientada a Eventos & Outbox Server-Side (D7/D8 + Webhooks):** barramento em memória no cliente (`appEventBus`), `outbox_items` gravado atomicamente na mesma transação do checkout (`finance_settle_comanda_and_enqueue`), processamento assíncrono em Edge Functions Deno (`worker-dispatcher` sem `service_role` e `webhook-dispatcher` via `pg_cron` zero-idle com Vault).

---

## 2. Árvore Dupla & Mapeamento de Camadas (`🟢 CONFIRMADO`)

Por decisão estrutural em `vite.config.ts`, o alias `@/` resolve para a **raiz do repositório**, fazendo coexistir duas árvores principais:

| Camada | Diretórios na Raiz | Diretórios sob `src/` | Responsabilidade & Regra de Dependência |
|---|---|---|---|
| **Bootstrap & Shell** | `index.html`, `index.tsx`, `App.tsx`, `index.css` | `src/bootstrap/eventInfrastructure.ts`, `src/lib/{apps,routing}/`, `src/middleware/resolveApp.ts` | Inicialização de handlers globais, chunk recovery (`15s`), providers e guards de rota |
| **Apresentação / UI** | `pages/`, `components/` (`ui/`, `financial/`, `billing/`, `checkout/`, etc.) | `src/pages/` (`public/booking/`, `public/feedback/`, `QualityDashboard`), `src/components/` | Telas lazy, formulários e visualização; proibido `.from()` direto (`Repository Guard = 0`) |
| **Estado & Hooks** | `context/` (`AuthContext`, `ThemeContext`, `LoadingContext`), `hooks/` | `src/context/` (`AppContext`, `TenantContext`), `src/hooks/` | Orquestração de sessão, resolução de tenant/app e controladores reativos |
| **Módulos Verticais / Cockpit** | `apps/` | `src/modules/` (`bi`, `club`, `commissions`, `dashboard`, `intelligence`, `performance`, `reports`, `schedule`, `smartReturn`, `superadmin`, `import-engine`, etc.) | Agregações de BI, Smart Return, Performance e serviços especializados |
| **Casos de Uso (`application/`)** | `application/` (`appointment/`, `authorization/`, `cashClosing/`, `checkout/`, `chefClub/`, `payout/`, `billing.ts`, `commission.ts`, etc.) | — | Coordena regras, repositórios, RPCs e publicação de eventos |
| **Núcleo de Domínio (`domain/` + `shared/`)** | `domain/` (~38 subdomínios) + `shared/numbers/normalize.ts` | `src/types/` | Regras puras determinísticas, contratos/interfaces e implementações de repositórios |
| **Infraestrutura & Serviços** | `services/`, `infra/`, `lib/` | `src/lib/{supabase,finance,observability,permissions,vouchers,offline,billing,export}/` | Proxy multi-schema Supabase, fila Dexie offline, redação PII, helpers de cálculo e legado de transição |
| **Serverless Backend** | `supabase/functions/` (16 Edge Functions Deno + `_shared/`) e `supabase/migrations/` (252 arquivos SQL) | — | Gateway público, workers D8/webhooks, IA Gemini, Stripe, exportação XLSX e cron |

---

## 3. Inventário de Edge Functions Deno (`supabase/functions/`) (`🟢 CONFIRMADO`)

| Slug (`linhas index.ts`) | Domínio | `verify_jwt` (`config.toml`) | Mecanismo de Autenticação & Gatilho |
|---|---|---|---|
| `api-gateway` (`574`) | Public API | `false` *(explícito)* | Bearer `smg_live_`/`smg_test_` via hash SHA-256 + `ApiScope`; `/v1/health` público |
| `webhook-dispatcher` (`244`) | Webhooks Fase 8 | `false` *(explícito)* | Header `x-worker-secret` (`constantTimeCompare`); acionado por cron Vault `* * * * *`; assina `X-SMG-Signature` |
| `worker-dispatcher` (`310`) | Outbox D8 Comissões | *(default)* | `x-worker-secret` + JWT gerado por `EDGE_JWT_SECRET` para role NOLOGIN `worker_dispatcher` |
| `ai-analyst` (`515`) | BI & Copiloto IA | `true` *(explícito)* | JWT Supabase + check de role (`owner`/`manager`/`superadmin`/`admin`); rate limit `20`/dia |
| `gemini-assistant` (`220`) | Assistente IA | *(default)* | JWT Supabase + rate limit `20`/dia por tenant via `ai_usage_logs` |
| `import-export` (`387`) | Relatórios XLSX | `true` *(explícito)* | JWT + perfil `'active'` + `tenant_id` forçado (exceto superadmin); upload no bucket privado `exports` |
| `stripe-webhook` (`110`) | Billing SaaS | *(default)* | Assinatura HMAC `stripe-signature` + anti-replay `5min` + deduplicação `record_webhook_event` |
| `supabase-usage-monitor` (`173`) | Telemetria Infra | *(default)* | JWT superadmin validado via RPC `current_is_super_admin_from_auth_uid()` |
| `admin-create-user` (`275`) | Acesso / Admin | *(default)* | Criação administrativa de usuário (`🟡 INFERIDO` — endpoint completo não aberto nesta fase) |
| `invite-team-member` (`119`) | Equipe / Convites | *(default)* | Fluxo de convites de colaboradores (`🟡 INFERIDO`) |
| `portal-auth` (`338`) | Portal / OTP | *(default)* | Autenticação de portal/OTP (`🟡 INFERIDO`) |
| `site-sanchez-appointments` (`167`) | Agenda Externa | *(default)* | Integração dedicada de agendamentos externos (`🟡 INFERIDO`) |
| `process-reminders` (`108`) | Notificações / Agenda | *(default)* | Processamento de lembretes de agendamento (`🟡 INFERIDO`) |
| `waitlist-notifier` (`101`) | Lista de Espera | *(default)* | Disparo para lista de espera (`🟡 INFERIDO`) |
| `notification-sweep` (`62`) | Notificações | *(default)* | Varredura periódica de notificações (`🟡 INFERIDO`) |
| `sync-google-reviews` *(removida)* | CRM / Reputação | *(desativada em 2027-01-02)* | Removida por decisão do PO (Frente 1 Segurança) até uso comercial com autenticação dedicada |

*(Observação: apenas as funções explicitadas na tabela possuem bloco `[functions.<slug>]` em `supabase/config.toml`; as demais seguem configuração padrão da plataforma / dashboard.)*

---

## 4. Integrações Externas (Consumidas e Produzidas) (`🟢 CONFIRMADO`)

| Direção | Sistema Externo | Protocolo / Formato | Autenticação & Controles |
|---|---|---|---|
| **Consumida** | **Supabase** (Auth, PG + RLS, Realtime, Storage, Vault, `pg_cron`, `pg_net`) | HTTPS REST (`PostgREST`), WSS (Realtime), SQL/RPC interno | Anon Key + JWT de usuário (`AuthContext`), ou `worker_dispatcher` JWT (`D8`), segredos em `vault.decrypted_secrets` |
| **Consumida** | **Google Gemini AI** (`gemini-3.5-flash-lite`) | HTTPS JSON com `responseSchema` | Chave server-side nas Edge Functions; rate limit `20`/dia/tenant + cache em `ai_insights` + RPC determinística anti-alucinação |
| **Consumida** | **Stripe** (Billing webhooks) | HTTPS POST JSON (`stripe-webhook`) | Assinatura HMAC-SHA256 `stripe-signature` no raw body + janela anti-replay `300s` |
| **Consumida** | **Vercel** (Hosting, `@vercel/analytics`, Promote API) | HTTPS SPA + REST CI (`deploy-production.yml`) | Token Vercel no GitHub Actions + aprovação humana no Environment `Production` |
| **Consumida** | **ViaCEP** (`hooks/useViaCep.ts`) | HTTPS REST JSON | Pública sem credencial (preenchimento de CEP no onboarding) |
| **Consumida** | **Google Reviews** *(link direto)* | Deep-link HTTPS (`search.google.com/local/writereview`) | Apenas URL pública construída a partir de `google_place_id`; Edge Function `sync-google-reviews` removida em 2027-01-02 |
| **Consumida** | **WhatsApp** (`wa.me` + templates) | Deep-link HTTPS URL (`encodeURIComponent`) | Ação assistida no cliente sem API oficial paga embutida no gateway |
| **Consumida (Catálogo Fase 8)** | **Mercado Pago, Asaas, ContaAzul, Omie, RD Station** | Configurada em `services/integrationService.ts` / `integration_providers` | Credenciais por tenant em `tenant_integrations` (`🔴 LACUNA`: protocolos de runtime de cada conector dependem dos arquivos de conector não inspecionados linha a linha) |
| **Produzida** | **Public API REST (`/v1/*`)** (`api-gateway` v1.8.0) | HTTPS REST JSON (`verify`, `services`, `products`, `comandas`, etc.) | Bearer `smg_live_` / `smg_test_` validado por SHA-256 em `api_keys` + `ApiScope` |
| **Produzida** | **Webhooks Outbound** (`webhook-dispatcher`) | HTTPS POST JSON (timeout `8s`, max body `1024` chars em log) | HMAC-SHA256 no header `X-SMG-Signature` + `X-SMG-Delivery-Id` + `X-SMG-Event`; 5 retries exponenciais |

---

## 5. Estratégia de Build, Resiliência e Governança de Deploy (`🟢 CONFIRMADO`)

- **Bundle Splitting (`vite.config.ts`):** 7 chunks vendor explícitos (`vendor-recharts`, `vendor-supabase`, `vendor-router`, `vendor-icons`, `vendor-data` [papaparse], `vendor-pdf` [jspdf], `vendor-react`) com `lazyWithRetry` nas ~60 rotas lazy e reload único com cooldown de `15_000ms` (`smg:chunk_reload_at`).
- **Quality Gates (`.github/workflows/ci.yml` + `package.json`):** `typecheck`, `build`, `unit` (`261` suites Vitest), `architecture:ci` (`0/0/0`), `d8:verify`, `smg:verify` (6 gates), e `test:e2e` (`32` specs Playwright).
- **Pipeline de Produção (`deploy-production.yml`):** `resolve-validate → pre-validate → aprovação manual Environment Production → vercel promote → post-validate` + resolução ao vivo de alias → `deploymentId` → SHA.

---

## 6. Dívidas Técnicas Reais Identificadas

| # | Dívida Técnica | Evidência Exata | Impacto / Risco | Confiança |
|---|---|---|---|---|
| 1 | **Árvore dupla (`raiz/` vs `src/`)** | `@/` → `.` em `vite.config.ts`; páginas/serviços divididos entre raiz e `src/` | Risco contínuo de duplicação de componentes, hooks e serviços para novos contribuidores | 🟢 CONFIRMADO |
| 2 | **Chave RBAC divergente nos presets de Barbeiro** | `src/lib/permissions/presets.ts:98, 125` usa `services.register_services`; `definitions.ts:50` define `services.sell_services` | Presets padrão podem não marcar `services.sell_services` no banco/UI | 🟢 CONFIRMADO |
| 3 | **Persistência híbrida em `StockRepository`** | `domain/stock/stockRepository.ts` usa memória/`localStorage` (`smg.stock360.<tenant>`) em `adjustInventoryWithPin`/`listStockMovements` vs ledger SQL nas vendas | Conferência física client-side pode divergir do estado servidor entre navegadores | 🟢 CONFIRMADO |
| 4 | **Stack B legado de billing ainda presente** | `services/platformBillingService.ts` + tabelas `platform_plans`, `platform_subscriptions`, `platform_invoices` deprecadas (`ADR-055`) | Superfície morta a remover após confirmação de que nenhum relatório/script legado a referencia | 🟢 CONFIRMADO |
| 5 | **TODO pendente no fechamento de caixa** | `src/hooks/useCashClosing.ts:466` (`needs_reconciliation BOOLEAN DEFAULT false`) | Sinalização automática de reconciliação pendente ainda não implementada | 🟢 CONFIRMADO |
| 6 | **Módulo Fiscal parcialmente desplugado** | `App.tsx:343` removeu rota `/fiscal` até integração NFS-e real; `domain/fiscal/fiscalTrigger.ts` fica em standby | Gatilho pós-venda pronto arquiteturalmente, mas sem interface e provedor fiscal ativo | 🟢 CONFIRMADO |
| 7 | **Defasagem documental pontual** | `docs/TAXONOMY.md` cita trial `14d` vs migration `20261120203000` (`7d`); `AGENTS.md` cita `233` e `architecture-baseline.json.notes` cita `222` apesar dos contadores reais em `0/0/0` | Pode induzir diagnósticos errados de agentes e humanos que leiam apenas o texto e não o código | 🟢 CONFIRMADO |
| 8 | **Pendências de hardening SQL citadas em auditoria** | `docs/security/SECURITY_AUDIT_RPC.md` / `RLS.md`: status PROD da `20260831120000` (`bulk_close_comandas_admin`), 3 RPCs cron sem `auth.uid()` e políticas secundárias | Necessita conferência final no banco remoto com aprovação do PO | 🔴 LACUNA |
| 9 | **Heterogeneidade nas 16 Edge Functions** | Apenas `4/16` funções declaradas em `supabase/config.toml`; mistura de imports `@supabase/supabase-js` (`jsr:` vs `esm.sh@2.48.1`/`2.38.4`) | Risco de divergência de `verify_jwt` entre ambiente local e remoto | 🟢 CONFIRMADO |
| 10 | **Lint padrão focado em `src/` e formatter desligado** | `npm run lint` cobre só `src/` (raiz exige `npm run lint:root`); `biome.json` com formatter desabilitado | Arquivos da árvore raiz podem passar despercebidos se apenas `npm run lint` for executado | 🟢 CONFIRMADO |
