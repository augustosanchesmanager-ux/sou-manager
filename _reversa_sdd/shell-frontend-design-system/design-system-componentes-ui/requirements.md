# Requisitos — Sub-unidade: Design System e Componentes UI

> **Sub-unidade:** `shell-frontend-design-system/design-system-componentes-ui` (Unidade 36/36)
> **Módulo Pai:** `shell-frontend-design-system`
> **Fontes de Evidência:** `index.css`, `context/ThemeContext.tsx`, `context/LoadingContext.tsx`, `components/{Layout,Sidebar,MobileBottomNav,CommandPalette}.tsx`, `components/ui/`, `_reversa_sdd/code-analysis.md:609-619`, `_reversa_sdd/data-dictionary.md:591-630`.

---

## 1. Regras de Negócio e Interface (RN)

### RN-12B.01 — Paleta Warm Light Cream & Gold (Tailwind v4 CSS-First) `🟢 CONFIRMADO`
- Definida via `@theme` e `:root.dark` em `index.css` (sem `tailwind.config`).
- **Regra estética inviolável:** paleta quente sem tons de azul/navy:
  - Acento primário: `--color-primary` / `--color-gold` = `#D99A2B`
  - Superfícies Light: `--color-cream` (`#FAF6EE`), `--color-card` (`#FFFFFF`), `--color-ink` (`#191611`), `--color-line` (`#E8DFC9`)
  - Superfícies Dark: `--color-background-dark` (`#14110B`), `--color-surface-dark` (`#171310`), `--color-card-dark` (`#1A1610`), `--color-ink` (`#F5F1E6`), `--color-line` (`#2D2618`)
  - Cores operacionais de agenda: `--color-sched-*` / `-strong` e `--color-barber-1..6`.
- Tipografia: `--font-display` (`Satoshi`) e `--font-sans` (`Plus Jakarta Sans`).

### RN-12B.02 — Gestão de Tema e Fila Global de Carregamento `🟢 CONFIRMADO`
- `ThemeContext.tsx`: tema `'light' | 'dark'`, fallback explícito `'light'` (Decisão PO `2026-10-29`), persistência em `localStorage('theme')` e classe `.dark` no `<html>`.
- `LoadingContext.tsx`: mantém fila (`queue`) de operações ativas via `showLoading(message, duration?)` e trava `document.body.style.overflow = 'hidden'` controlado por `lockedByLoadingRef` enquanto `queue.length > 0`.

### RN-12B.03 — Navegação Global (`Sidebar`, `MobileBottomNav` e `CommandPalette`) `🟢 CONFIRMADO`
- `Sidebar.tsx` e `MobileBottomNav.tsx` filtram entradas por papel (`isManager`, `isOperational`, `superAdminOnly`), vertical (`isAppModuleEnabled`, `getBusinessLabels`) e plano (`useFeatureFlags`).
- `MobileBottomNav` é ocultado em rotas públicas, kiosk e onboarding (`isMobileBottomNavRoute`).
- `CommandPalette.tsx` (atalho `Ctrl+K` / `Cmd+K`, renderizado via `createPortal`) agrupa itens em `'Páginas'` e `'Ações Rápidas'` filtrados por `accessRole`, `appSlug` e `canFeature`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Design System Warm Cream/Gold e Navegação Adaptativa

  Cenário: Filtragem do Command Palette por papel e plano do usuário
    Dado um barbeiro (não gestor) em um tenant no plano "free"
    Quando pressiona Ctrl+K para abrir o CommandPalette
    Então ações com managerOnly = true ou feature fora do plano "free" não devem aparecer na lista

  Cenário: Trava de scroll do body durante operações na fila global de loading
    Dado que LoadingContext recebe showLoading("Salvando comanda...")
    Quando queue.length > 0
    Então document.body.style.overflow deve ficar "hidden" e restaurar ao esvaziar a fila
```
