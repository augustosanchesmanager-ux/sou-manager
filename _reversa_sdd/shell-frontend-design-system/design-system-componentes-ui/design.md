# Design Técnico — Sub-unidade: Design System e Componentes UI

> **Sub-unidade:** `shell-frontend-design-system/design-system-componentes-ui` (Unidade 36/36)
> **Artefatos de Código:** `index.css`, `context/{ThemeContext,LoadingContext}.tsx`, `components/{Layout,Sidebar,MobileBottomNav,CommandPalette}.tsx`, `components/ui/`.

---

## 1. Arquitetura do Layout Shell e Primitivas

```mermaid
flowchart TD
    Shell["Layout.tsx"] --> Side["Sidebar (desktop, MenuEntry hierarquico)"]
    Shell --> Mobile["MobileBottomNav (oculto em public/kiosk/onboarding)"]
    Shell --> Cmd["CommandPalette (createPortal, Ctrl+K / Cmd+K)"]
    Shell --> Banners["OfflineStatusBanner + StatusBanner + ReleaseNotesModal"]
    Shell --> Main["RouteErrorBoundary -> Pagina Atual"]
    Main --> UI["Primitivas components/ui (Button, Modal, MetricCard, ConfirmDialog, DateRangeFilter, StatusBadge)"]
```

---

## 2. Tabela de Tokens CSS Principais (`index.css`) `🟢 CONFIRMADO`

| Token | Light | Dark (`:root.dark`) | Finalidade |
|---|---|---|---|
| `--color-primary` | `#D99A2B` | `#D99A2B` | Acento dourado principal |
| `--color-cream` | `#FAF6EE` | `#14110B` | Fundo base do aplicativo |
| `--color-card` | `#FFFFFF` | `#1A1610` | Superfície de cards e modais |
| `--color-ink` | `#191611` | `#F5F1E6` | Tipografia primária |
| `--color-line` | `#E8DFC9` | `#2D2618` | Bordas e divisores sutis |
| `--font-display` / `--font-sans` | `Satoshi` / `Plus Jakarta Sans` | mantido | Hierarquia tipográfica |
