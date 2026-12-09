# Fluxogramas — `frontend-shell-design-system`

> Confiança: 🟢 CONFIRMADO (extraído diretamente de `index.tsx`, `App.tsx`, `src/lib/routing/lazyWithRetry.ts`, `src/lib/apps/moduleRegistry.ts`, `components/Layout.tsx`, `components/RouteErrorBoundary.tsx` e `index.css`).

## 1. Bootstrap, Contextos e Resolução de Rotas SPA

```mermaid
flowchart TD
    Boot["index.tsx: installGlobalErrorHandlers + installVitePreloadErrorHandler"] --> RootEB["ErrorBoundary Raiz"]
    RootEB --> Hooks["App.tsx: useObservability + useEventInfrastructure"]
    Hooks --> EnvCheck{"isSupabaseConfigMissingInProduction?"}
    EnvCheck -- "Sim" --> FatalCard["Tela de erro de ambiente"]
    EnvCheck -- "Não" --> Providers["ThemeProvider -> LoadingProvider -> AppProvider -> AuthProvider -> TenantProvider"]
    Providers --> DemoBanner{"isLocalDemoEnabled?"}
    DemoBanner -- "Sim" --> RenderBanner["Exibe banner AMBIENTE DEMO LOCAL"]
    DemoBanner -- "Não" --> Router["HashRouter (vercel.json rewrite para /index.html)"]
    RenderBanner --> Router
    Router --> Public{"Rota Pública (/ /agendar /kiosk /feedback /login)?"}
    Public -- "Sim" --> SuspenseRoute["Suspense + lazyWithRetry"]
    Public -- "Não" --> Guard["ProtectedRoute (auth, pendingRegistration, status)"]
    Guard --> Shell["Layout Shell (Sidebar + Topbar + RouteErrorBoundary + MobileBottomNav)"]
    Shell --> Guards["ModuleRoute + ManagerRoute/SuperAdminRoute + FeatureRoute"]
    Guards --> Page["Página lazy carregada"]
```

## 2. Recuperação Automática de Chunks Pós-Deploy (`lazyWithRetry` + `RouteErrorBoundary`)

```mermaid
flowchart TD
    Import["import() dinâmico ou preload Vite"] --> Fail{"Erro capturado?"}
    Fail -- "Não" --> Render["Renderiza componente lazy"]
    Fail -- "Sim" --> CheckChunk{"isChunkLoadError(error)?"}
    CheckChunk -- "Não" --> ThrowEB["Propaga para RouteErrorBoundary"]
    CheckChunk -- "Sim" --> Cooldown{"smg:chunk_reload_at < 15s?"}
    Cooldown -- "Sim" --> Abort["Evita loop de reload -> RouteErrorBoundary (Recarregar página)"]
    Cooldown -- "Não" --> Reload["Grava timestamp em sessionStorage + window.location.reload()"]
```

## 3. Tema Warm Light Cream / Gold (`ThemeContext` + `index.css`)

```mermaid
flowchart LR
    Init["getInitialTheme()"] --> Stored{"localStorage.getItem('theme')?"}
    Stored -- "'dark' ou 'light'" --> Apply["Aplica tema salvo"]
    Stored -- "Ausente" --> OS{"prefers-color-scheme: dark?"}
    OS -- "Sim" --> Dark["theme = 'dark' (.dark em <html>)"]
    OS -- "Não" --> Light["Fallback explícito 'light' (Decisão PO 2026-10-29)"]
```
