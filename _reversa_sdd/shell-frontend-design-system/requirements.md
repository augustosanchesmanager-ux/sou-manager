# Requisitos — Módulo 12: Shell Frontend, Roteamento e Design System

> **Módulo:** `shell-frontend-design-system` (Unidade 34/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `roteamento-resiliencia-offline/` (Unidade 35/36 — Bootstrap, HashRouter, Guards, Chunk Recovery Pós-Deploy e Banner Offline)
> - `design-system-componentes-ui/` (Unidade 36/36 — Tailwind v4 CSS-First Warm Cream/Gold, Layout Shell, Command Palette e Primitivas UI)
> **Fontes de Evidência:** `index.tsx`, `App.tsx`, `vite.config.ts`, `vercel.json`, `index.css`, `src/lib/routing/lazyWithRetry.ts`, `src/lib/apps/{moduleRegistry,modules,publicUrl}.ts`, `components/{Layout,Sidebar,MobileBottomNav,CommandPalette,RouteErrorBoundary}.tsx`, `src/components/ErrorBoundary.tsx`, `context/{ThemeContext,LoadingContext}.tsx`, `_reversa_sdd/code-analysis.md:591-621`, `_reversa_sdd/data-dictionary.md:587-630`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 12 define a **camada de apresentação SPA** do SMG Barber em React 19 + Vite 6 + TypeScript 5.8 + Tailwind v4 CSS-first: bootstrap resiliente com recuperação automática de chunks pós-deploy (`lazyWithRetry`), roteamento obrigatório via `HashRouter` (compatível com o rewrite de `vercel.json`), cadeia de providers de contexto (`ThemeProvider → LoadingProvider → AppProvider → AuthProvider → TenantProvider`), guards de rota multi-camada e o **Design System Warm Light Cream & Gold** (zero azul/navy). `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-12.01 — Bootstrap Resiliente e Bloqueio de Ambiente Incompleto `🟢 CONFIRMADO`
- `index.tsx` instala `installGlobalErrorHandlers()` (`error` + `unhandledrejection`, fail-open e idempotente) e `installVitePreloadErrorHandler()` (`vite:preloadError`) antes de montar `<App />` sob `<ErrorBoundary>`.
- `App.tsx` inicializa `useObservability()` e `useEventInfrastructure()`, bloqueia o boot em produção quando `isSupabaseConfigMissingInProduction()` é verdadeiro, e exibe banner fixo `AMBIENTE DEMO LOCAL` quando `isLocalDemoEnabled()` está ativo.

### RF-12.02 — Roteamento `HashRouter` e Guards Multi-Camada `🟢 CONFIRMADO`
- Usar exclusivamente `HashRouter` (`useTransitions={false}`), nunca `BrowserRouter`, devido ao rewrite SPA `/((?!assets/).*) → /index.html` em `vercel.json`.
- Aplicar guards em cascata: `ProtectedRoute` (redireciona para `/login`, `/onboarding/provision` ou `/pending-approval`), `ManagerRoute`, `SuperAdminRoute`, `ModuleRoute` (`isAppModuleEnabled`), `FeatureRoute` (`<FeatureGuard>`), `EsteticaBlockedRoute`, `InstitutionalAppRedirect`, `PasswordRecoveryRedirect` e `BookingSlugRedirect` (`/c/:tenantSlug*` e `/booking/:tenantSlug` → `/agendar/:tenantSlug`).

### RF-12.03 — Recuperação Automática de Chunks Pós-Deploy (`lazyWithRetry`) `🟢 CONFIRMADO`
- Ao detectar erro de carregamento de chunk (`isChunkLoadError` com 7 padrões), `tryRecoverFromChunkError` verifica cooldown de `15_000` ms em `sessionStorage('smg:chunk_reload_at')` e executa reload único silencioso para buscar o bundle atualizado sem piscar o `ErrorBoundary`.
- Em falha recorrente dentro do cooldown, delega para `RouteErrorBoundary` com botão explícito de recarga.

### RF-12.04 — Shell Administrativo, Navegação Adaptativa e Command Palette `🟢 CONFIRMADO`
- `Layout.tsx` integra `Sidebar`, `RouteErrorBoundary`, `NotificationCenter`, `SupportWidget`, `MobileBottomNav` (oculto em rotas públicas/kiosk/onboarding), `OfflineStatusBanner`, `StatusBanner`, `ReleaseNotesModal` (`hasUnseenChangelog()`) e `CommandPalette` (`Ctrl+K` / `Cmd+K` via `createPortal`).
- `APP_ENABLED_MODULES` habilita `21` módulos em `barber`, `16` em `estetica` e `[]` em `auto`/`club`; `MODULE_FEATURES` vincula `financial`/`cashflow` (`finance`), `commissions` e `chef_club` ao plano.

### RF-12.05 — Design System Tailwind v4 CSS-First (Warm Light Cream & Gold) `🟢 CONFIRMADO`
- Configuração exclusivamente via `index.css` (`@theme` e `@variant dark (&:where(.dark, .dark *));`, sem `tailwind.config`).
- Tema default explícito `'light'` (Decisão PO `2026-10-29`) persistido em `localStorage('theme')`.
- Paleta quente sem azul/navy: `--color-primary: #D99A2B`, `--color-cream: #FAF6EE`, `--color-card: #FFFFFF`, `--color-background-dark: #14110B`, `--color-card-dark: #1A1610`, `--color-ink: #191611`, `--color-line: #E8DFC9`; fontes `--font-display` (`Satoshi`) e `--font-sans` (`Plus Jakarta Sans`).

---

## 3. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: Resiliência de Shell SPA e Design System Warm Cream/Gold

  Cenário: Recuperação automática de chunk obsoleto após novo deploy
    Dado que um usuário com aba aberta navega para uma rota lazy cujo chunk foi substituído no deploy
    Quando lazyWithRetry captura o erro de chunk e smg:chunk_reload_at está expirado (> 15s)
    Então o sistema deve gravar o timestamp atual em sessionStorage e recarregar a página uma única vez

  Cenário: Fallback explícito para tema light na primeira visita sem preferência dark no OS
    Dado que localStorage("theme") está vazio e prefers-color-scheme não é dark
    Quando ThemeContext executa getInitialTheme()
    Então o tema inicial deve ser "light" (Decisão PO 2026-10-29)
```
