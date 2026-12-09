# Plano de Tarefas (Backlog Técnico) — Módulo 12: Shell Frontend e Design System

> **Módulo:** `shell-frontend-design-system` (Unidade 34/36 — Módulo Pai)

---

## Backlog Técnico

- [ ] **T-12.01 — Preservar Invariante `HashRouter` e Alias `@/` em Toda Evolução** `🟢 CONFIRMADO`
  - Garantir que novas rotas públicas e internas sejam compatíveis com `vercel.json` (`/((?!assets/).*) → /index.html`).
- [ ] **T-12.02 — Consolidar Cobertura de Testes para `lazyWithRetry.ts` e `RouteErrorBoundary`** `🟢 CONFIRMADO`
  - Validar os 7 padrões de `isChunkLoadError`, o cooldown de `15_000` ms em `sessionStorage('smg:chunk_reload_at')` e o reset automático por `resetKey`.
- [ ] **T-12.03 — Documentar Contrato de Props de `components/ui/`** `🔴 LACUNA`
  - Extrair tabela de props e variantes de `Button`, `ConfirmDialog`, `DatePickerInput`, `DateRangeFilter`, `MetricCard`, `Modal`, `StatusBadge` quando houver frente de Design System.
- [ ] **T-12.04 — Auditar Duplicação entre Raiz (`components/`, `context/`) e `src/`** `🟡 INFERIDO`
  - Manter disciplina de verificar ambas as árvores antes de criar novos componentes (`AGENTS.md` §1).
