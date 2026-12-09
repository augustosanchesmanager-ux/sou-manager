# Design Técnico — Módulo 12: Shell Frontend, Roteamento e Design System

> **Módulo:** `shell-frontend-design-system` (Unidade 34/36 — Módulo Pai)
> **Stack:** React 19 · Vite 6 · TypeScript 5.8 · Tailwind v4 CSS-first (`@tailwindcss/vite`) · `HashRouter`

---

## 1. Hierarquia de Bootstrap e Providers (`App.tsx`)

```mermaid
flowchart TD
    Main["index.tsx (GlobalErrorHandlers + VitePreloadError)"] --> EB["ErrorBoundary Raiz (safeRedact fail-open)"]
    EB --> Theme["ThemeProvider (default light, localStorage 'theme')"]
    Theme --> Load["LoadingProvider (queue + body overflow lock)"]
    Load --> AppCtx["AppProvider (hostname -> appSlug)"]
    AppCtx --> AuthCtx["AuthProvider (Supabase session + get_auth_access_context)"]
    AuthCtx --> TenantCtx["TenantProvider (resolveTenantForUser)"]
    TenantCtx --> Router["HashRouter (useTransitions=false)"]
    Router --> Layout["Layout Shell (Sidebar + RouteErrorBoundary + CommandPalette + MobileBottomNav)"]
```

---

## 2. Estratégia de Build e Alias (`vite.config.ts`) `🟢 CONFIRMADO`

- **Alias `@/`:** aponta para a **raiz do repositório** (`.`), não para `src/` (fonte clássica de erro — `AGENTS.md` §1).
- **Code Splitting Manual (7 vendor chunks):** `vendor-recharts`, `vendor-supabase`, `vendor-router`, `vendor-icons`, `vendor-data` (`papaparse`), `vendor-pdf` (`jspdf`), `vendor-react`.
- **Exclusões do Vitest:** `tests/e2e/**`, `tests/homologation/**`, `.opencode/**`.

---

## 3. Hosts Públicos Padrão (`src/lib/apps/publicUrl.ts`) `🟢 CONFIRMADO`

- Produtos: `barber.soumanager.com`, `club.soumanager.com`, `autocontrol.soumanager.com`, `estetica.soumanager.com` (override via `VITE_APP_PUBLIC_HOSTNAME_MAP`).
- Institucionais: `soumanager.com`, `www.soumanager.com` (nunca `app.soumanager.com`).
