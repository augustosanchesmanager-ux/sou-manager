# Design Técnico — Sub-unidade: Design System e Componentes UI

> **Sub-unidade:** `shell-frontend-design-system/design-system-componentes-ui` (Unidade 36/36)
> **Artefatos de Código:** `index.css`, `context/{ThemeContext,LoadingContext}.tsx`, `components/{Layout,Sidebar,MobileBottomNav,CommandPalette,Toast}.tsx`, `components/ui/*`.
> **Última atualização:** `2026-12-10` (`UXQ-011` / fechamento de `GAP-10`)

---

## 1. Arquitetura do Layout Shell e Primitivas

```mermaid
flowchart TD
    Shell["Layout.tsx"] --> Side["Sidebar (desktop/drawer, MenuEntry hierárquico)"]
    Shell --> Mobile["MobileBottomNav (oculto em public/kiosk/onboarding)"]
    Shell --> Cmd["CommandPalette (createPortal, z-[110], Ctrl+K / Cmd+K)"]
    Shell --> Banners["OfflineStatusBanner + StatusBanner + ReleaseNotesModal"]
    Shell --> Main["RouteErrorBoundary (resetKey=pathname) -> Suspense -> Outlet"]
    Main --> UI["Primitivas components/ui (Button, Modal, ConfirmDialog, MetricCard, DatePickerInput, DateRangeFilter, StatusBadge)"]
```

---

## 2. Tabela de Tokens CSS Principais (`index.css`) `🟢 CONFIRMADO`

| Token | Light | Dark (`:root.dark`) | Finalidade |
|---|---|---|---|
| `--color-primary` | `#D99A2B` | `#D99A2B` | Acento dourado principal (Atelier Tech — zero azul/roxo) |
| `--color-primary-dark` | `#A96F14` | `#E0B872` | Hover / destaque secundário dourado |
| `--color-cream` | `#FAF6EE` | `#14110B` | Fundo base do aplicativo |
| `--color-card` | `#FFFFFF` | `#1A1610` | Superfície de cards e modais |
| `--color-ink` | `#191611` | `#F5F1E6` | Tipografia primária |
| `--color-ink-soft` | `#6B6252` | `#A79C8A` | Tipografia secundária / metadados |
| `--color-line` | `#E8DFC9` | `#2D2618` | Bordas e divisores sutis |
| `--color-gold-pale` | `#FCF6E7` | `#241E12` | Superfície de destaque suave |
| `--color-gold-soft` | `#F7E7C2` | `#3A2E17` | Pills e tiles com acento dourado |
| `--color-night` | `#0B0B0C` | `#0B0B0C` | Texto de alto contraste sobre CTA dourado |
| `--color-success` / `--color-warning` / `--color-danger` | `#178A50` / `#F59E0B` / `#C92A2A` | `#178A50` / `#FBBF24` / `#C92A2A` | Semântica exclusiva de status e gráficos |
| `--font-display` / `--font-sans` | `Satoshi` / `Plus Jakarta Sans` | mantido | Hierarquia tipográfica |

---

## 3. Escala Única de Empilhamento (`z-index`) `🟢 CONFIRMADO`

| Camada | Classe | Componente / Uso |
|---|---|---|
| Dropdowns de header | `z-50` | Menu de perfil em `Layout.tsx` |
| Modal padrão (nível 1) | `z-[100]` | `components/ui/Modal.tsx` (`level={1}`, portal em `document.body`) |
| Busca global | `z-[110]` | `components/CommandPalette.tsx` (`createPortal`) |
| Modal aninhado / confirmação | `z-[120]` | `Modal.tsx` e `ConfirmDialog.tsx` (`level={2}`, bloqueia propagação de `Escape` para nível 1) |
| Banner de ambiente demo | `z-[9999]` | Faixa fixa de `isLocalDemoEnabled()` em `App.tsx` |

---

## 4. Catálogo Completo de Props — `components/ui/*` `🟢 CONFIRMADO`

> Barrel oficial: `components/ui/index.ts` (re-exporta `Button`, `Modal`, `StatusBadge`, `MetricCard`, `DatePickerInput`, `DateRangeFilter`; `ConfirmDialog` é importado diretamente de `components/ui/ConfirmDialog`).

### 4.1 `Button` (`components/ui/Button.tsx`)
Estende `React.ButtonHTMLAttributes<HTMLButtonElement>`.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'outline' \| 'danger' \| 'ghost' \| 'success' \| 'warning'` | `'primary'` | Estilo semântico (`primary` usa gradiente dourado + texto `text-night`) |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | Padding e escala tipográfica (`xs` / `sm` / `base`) |
| `isLoading` | `boolean` | `false` | Desabilita o botão e exibe spinner circular |
| `leftIcon` | `string` | `undefined` | Nome de ícone Material Symbols exibido à esquerda (oculto durante `isLoading`) |
| `rightIcon` | `string` | `undefined` | Nome de ícone Material Symbols exibido à direita (oculto durante `isLoading`) |
| `className` | `string` | `''` | Classes utilitárias adicionais |

### 4.2 `Modal` (`components/ui/Modal.tsx`)
Renderizado via `createPortal` em `document.body`, com controle de contador global `openModalCount` (`document.body.classList.add('modal-open')`) e fechamento por `Escape` respeitando empilhamento.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `isOpen` | `boolean` | *(obrigatório)* | Controla montagem e listeners de teclado |
| `onClose` | `() => void` | *(obrigatório)* | Callback ao clicar no backdrop, botão `X` ou `Escape` |
| `title` | `string` | *(obrigatório)* | Título acessível vinculado via `aria-labelledby="modal-title"` |
| `children` | `React.ReactNode` | *(obrigatório)* | Corpo rolável (`overflow-y-auto custom-scrollbar`) |
| `footer` | `React.ReactNode` | `undefined` | Rodapé fixo alinhado à direita para ações |
| `maxWidth` | `'sm' \| 'md' \| 'lg' \| 'xl' \| '2xl' \| '3xl' \| '4xl' \| '5xl'` | `'md'` | Largura máxima do card do modal |
| `level` | `1 \| 2` | `1` | Camada de empilhamento (`z-[100]` ou `z-[120]` para modais sobrepostos) |

### 4.3 `ConfirmDialog` (`components/ui/ConfirmDialog.tsx`)
Wrapper padronizado sobre `Modal` (`maxWidth="sm"`) que substitui qualquer `window.confirm()` nativo.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `isOpen` | `boolean` | *(obrigatório)* | Controla visibilidade do diálogo |
| `onClose` | `() => void` | *(obrigatório)* | Callback de cancelamento/fechamento |
| `onConfirm` | `() => void \| Promise<void>` | *(obrigatório)* | Ação executada ao confirmar |
| `title` | `string` | *(obrigatório)* | Título do diálogo de confirmação |
| `message` | `string` | *(obrigatório)* | Mensagem descritiva (suporta quebras via `whitespace-pre-line`) |
| `confirmLabel` | `string` | `'Confirmar'` | Rótulo do botão de confirmação |
| `cancelLabel` | `string` | `'Cancelar'` | Rótulo do botão de cancelamento |
| `variant` | `'danger' \| 'primary' \| 'warning'` | `'danger'` | Variante visual do botão de confirmação |
| `isLoading` | `boolean` | `false` | Estado de carregamento no botão de confirmação e bloqueio do cancelar |
| `level` | `1 \| 2` | `1` | Nível de empilhamento (`level={2}` quando aberto acima de outro `Modal`) |

### 4.4 `StatusBadge` (`components/ui/StatusBadge.tsx`)
Mapeamento unificado de status de Agenda (`sched-*`), Comandas/Checkout, Assinaturas e Execuções.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `status` | `StandardStatus` (`'scheduled' \| 'pending' \| 'confirmed' \| 'in_progress' \| 'completed' \| 'cancelled' \| 'no_show' \| 'open' \| 'blocked' \| 'closed' \| 'paid' \| 'active' \| 'paused' \| 'draft' \| 'settled' \| 'failed' \| string`) | *(obrigatório)* | Chave de status mapeada para cor, borda e rótulo pt-BR |
| `size` | `'sm' \| 'md' \| 'lg'` | `'md'` | Escala de padding e fonte |
| `showDot` | `boolean` | `true` | Exibe ponto indicador colorido antes do rótulo |
| `customLabel` | `string` | `undefined` | Sobrescreve o rótulo padrão pt-BR |
| `className` | `string` | `''` | Classes adicionais |

### 4.5 `MetricCard` (`components/ui/MetricCard.tsx`)
Card KPI padrão *Atelier Tech* com números `tabular-nums`, tendência opcional e barra de progresso acessível (`role="progressbar"`). Quando `onClick` é informado, renderiza como `<button>` interativo; caso contrário, `<div />`.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `label` | `string` | *(obrigatório)* | Rótulo superior em caixa alta com `tracking-[0.16em]` |
| `value` | `string` | *(obrigatório)* | Valor principal formatado |
| `helper` | `string` | `undefined` | Texto auxiliar abaixo do valor |
| `icon` | `string` | `undefined` | Ícone Material Symbols exibido no tile superior direito |
| `tone` | `'brass' \| 'positive' \| 'negative' \| 'info' \| 'warning' \| 'neutral'` | `'neutral'` | Paleta do tile do ícone |
| `trend` | `{ direction: 'up' \| 'down' \| 'flat'; label: string }` | `undefined` | Indicador de variação com tokens `--color-delta-up`/`down` |
| `progress` | `{ percent: number; label: string }` | `undefined` | Barra de progresso normalizada entre 0 e 100% |
| `density` | `'compact' \| 'comfortable'` | `'comfortable'` | Padding (`p-4` vs `p-5`) e tamanho do valor (`text-xl` vs `text-2xl`) |
| `onClick` | `() => void` | `undefined` | Transforma o card em botão clicável com anel de foco |
| `className` | `string` | `''` | Classes adicionais |

### 4.6 `DatePickerInput` (`components/ui/DatePickerInput.tsx`)
Estende `Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>` fixando `type="date"` e acionando `input.showPicker()` (com fallback `.click()`).

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `containerClassName` | `string` | `''` | Classes do wrapper `relative` |
| `buttonClassName` | `string` | `'absolute inset-y-0 right-0 flex items-center justify-center w-11 ...'` | Classes do botão de ícone à direita (`pr-11` reservado no input) |
| `iconClassName` | `string` | `'material-symbols-outlined text-[20px]'` | Classes do ícone padrão `calendar_month` |
| `containerStyle` / `buttonStyle` | `React.CSSProperties` | `undefined` | Estilos inline opcionais |
| `icon` | `React.ReactNode` | `undefined` | Substitui o ícone Material Symbols padrão |

### 4.7 `DateRangeFilter` (`components/ui/DateRangeFilter.tsx`)
Seletor de período com presets (`today`, `yesterday`, `last_7_days`, `this_month`, `last_month`, `this_year`, `custom`), tokens semânticos (`bg-card`, `border-line`, `text-ink`) e largura mínima `w-[9.75rem]` para não truncar datas `dd/mm/aaaa`.

| Prop | Tipo | Padrão | Descrição |
|---|---|---|---|
| `startDate` | `string` | *(obrigatório)* | Data inicial `YYYY-MM-DD` |
| `endDate` | `string` | *(obrigatório)* | Data final `YYYY-MM-DD` |
| `onStartDateChange` | `(date: string) => void` | *(obrigatório)* | Callback ao alterar início (muda preset para `custom`) |
| `onEndDateChange` | `(date: string) => void` | *(obrigatório)* | Callback ao alterar fim (muda preset para `custom`) |
| `onPresetChange` | `(preset: DatePreset) => void` | `undefined` | Notifica mudança de preset |
| `showPresets` | `boolean` | `true` | Exibe ou oculta barra de botões de preset |
| `className` | `string` | `''` | Classes adicionais |

---

## 5. Comportamento Final do Shell (`Layout`, `Sidebar`, `CommandPalette`) `🟢 CONFIRMADO`

### 5.1 `components/Layout.tsx`
- **Header & Menu do Usuário (`lines 200–364`):** inclui atalho de busca (`CommandPalette`), `ThemeToggle`, sino de notificações com badge `9+` (`useNotifications`) e dropdown de conta (`z-50`, `role="menu"`, fechamento fora do container via `userMenuRef`) exibindo plano atual, atalhos condicionais por `canManageSettings` (`Meu Perfil` → `/settings`, `Mudar de Plano` → modal de planos), `Precisa de Ajuda?` → `/support` e `Sair do Sistema` (`handleLogout`).
- **Área Principal & Resiliência (`lines 366–405`):** empilha `<OfflineStatusBanner />` e `<StatusBanner />` acima do `<Outlet />` protegido por `<RouteErrorBoundary resetKey={location.pathname}>` + `<Suspense>`; adiciona `pb-24 lg:pb-8` quando `<MobileBottomNav />` está visível; mantém modais globais (`NotificationCenter` e `PlanModal`) via `Modal`.

### 5.2 `components/Sidebar.tsx`
- **Hierarquia & Filtragem (`buildRawSidebarMenu` + `filterSidebarMenu`):** organiza os grupos `Principal`, `Club dos Chefes`, `Cadastros`, `CRM & Retenção`, `Estoque & Compras`, `Financeiro`, `Relatórios`, `Configurações` (incluindo `/ecosystem` — `Ecossistema & API`) e `Sistema`. Filtra itens por `isEsteticaApp` (`hideFromEsteticaMenu`), `canAccessSuperAdmin` (`superAdminOnly`), `isOperationalOnly` (`operationalAllowed`) e `isModuleAllowed`.
- **Rodapé Persistente (`lines 638–730`):** exibe botão de versão/novidades (`CHANGELOG_VERSION` + dot `releaseNotesUnseen`) e menu expansível `Precisa de ajuda?` com atalhos diretos para **SMG Academy** (`/support?tab=academy`) e **Chamados de Suporte** (`/support?tab=tickets`), colapsando para navegação direta quando o sidebar está recolhido (`!showLabels`).

### 5.3 `components/CommandPalette.tsx`
- **Abertura & Portal (`lines 470–605`):** renderizado via `createPortal` em `z-[110]` com `role="dialog"` e `aria-modal="true"`; suporta navegação completa por teclado (`ArrowDown`/`ArrowUp` com wrap circular + `scrollIntoView({ block: 'nearest' })`, `Enter` para navegar e fechar, `Escape` ou clique no backdrop para dispensar).
- **Filtragem de Segurança:** `buildCommandPaletteItems` aplica `managerOnly`, `feature` (`useFeatureFlags`) e `moduleName` (`isAppModuleEnabled`) antes de exibir qualquer rota — incluindo os 4 atalhos `managerOnly` do hub `/ecosystem` (`?tab=api|integrations|marketplace|enterprise`).
