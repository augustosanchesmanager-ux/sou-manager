# Design Técnico — Sub-unidade: Roteamento, Resiliência de Chunks e Offline

> **Sub-unidade:** `shell-frontend-design-system/roteamento-resiliencia-offline` (Unidade 35/36)
> **Artefatos de Código:** `index.tsx`, `App.tsx`, `src/lib/routing/lazyWithRetry.ts`, `components/RouteErrorBoundary.tsx`, `src/components/ErrorBoundary.tsx`, `vercel.json`.

---

## 1. Fluxo de Recuperação de Chunks (`lazyWithRetry`)

```mermaid
flowchart TD
    Lazy["React.lazy via lazyWithRetry"] --> Err{"Erro de import()?"}
    Err -->|"Nao"| Render["Renderiza pagina"]
    Err -->|"Sim"| IsChunk{"isChunkLoadError (7 padroes)?"}
    IsChunk -->|"Nao"| REB["Propaga para RouteErrorBoundary"]
    IsChunk -->|"Sim"| Cool{"now - smg:chunk_reload_at < 15000ms?"}
    Cool -->|"Sim"| REB
    Cool -->|"Nao"| Reload["Salva timestamp + window.location.reload() + Promise pendente"]
```

---

## 2. Matriz de Módulos por App (`src/lib/apps/moduleRegistry.ts`) `🟢 CONFIRMADO`

- `barber`: `21` módulos habilitados (`dashboard` .. `kiosk`).
- `estetica`: `16` módulos habilitados (`commissions`, `chef_club`, `feedback`, `portal`, `kiosk` bloqueados em `APP_BLOCKED_MODULES`).
- `auto` / `club`: arrays vazios `[]` (produto comercial ativo é exclusivamente SMG Barber — `AGENTS.md` §1).
