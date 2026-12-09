# Tarefas — Sub-unidade: Roteamento, Resiliência de Chunks e Offline

> **Sub-unidade:** `shell-frontend-design-system/roteamento-resiliencia-offline` (Unidade 35/36)

---

## Backlog de Execução

- [ ] **ST-12A.01 — Testes Unitários de `lazyWithRetry.ts`**
  - Cobrir os 7 padrões de `isChunkLoadError`, cooldown de `15_000` ms em `sessionStorage` e retorno de Promise pendente no reload.
- [ ] **ST-12A.02 — Testes de Navegação de Guards (`ProtectedRoute`, `ManagerRoute`, `BookingSlugRedirect`)**
  - Garantir ausência de loops entre `AuthContext.loading` e `TenantContext.loading` (`AGENTS.md` §4).
