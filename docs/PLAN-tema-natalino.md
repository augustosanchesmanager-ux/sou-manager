# Plano de Implementação: Tema Natalino e Mensagem de Boas Festas

> **Status:** Implementado (`T1`–`T6` concluídas; conferência visual manual no navegador pendente do PO)  
> **Escopo:** Todo o sistema (Shell/Layout interno, Dashboard, Login/Públicas, Portal de Agendamento `/agendar/:tenantSlug` e Totem/Kiosk `/kiosk/:tenantSlug`)  
> **Governança:** Seguir SMG Change Control (`AGENTS.md`) durante a execução; sem alteração de banco de dados ou regras de negócio financeiras.

---

## 1. Overview

Adicionar uma ambientação natalina sutil, elegante e sazonal ao **SOU MANA.GER (SMG Barber)**, preservando a identidade visual Atelier (Creme + Dourado `#D99A2B` e Dark `#14110B`) e a legibilidade operacional das telas de atendimento, agenda e PDV.

### Decisões Alinhadas na Entrevista (`/grill-me`)

1. **Abrangência:** Todo o sistema — área interna (`Layout`, `Dashboard`, demais módulos) **e** rotas externas/públicas (`Login`, `Landing`, Portal `/agendar/:tenantSlug`, `/kiosk/:tenantSlug`).
2. **Ativação e Controle:** Ativação automática por janela sazonal (**1º de dezembro a 6 de janeiro**, calculada no fuso `America/Sao_Paulo`) combinada com botão discreto no sistema para o usuário **pausar/retomar** os efeitos natalinos no navegador (`localStorage`).
3. **Efeitos Visuais:** Combinação sutil de **cordão de luzes quentes no topo** + **flocos de neve leves** em camada `pointer-events: none`, respeitando `prefers-reduced-motion: reduce`.
4. **Paleta de Vermelho:** Acentos sutis em vermelho natalino (bordô/carmim festivo) em detalhes, bordas, badges e brilhos suaves — **mantendo o dourado `--color-primary`** e **sem conflitar com `--color-danger`** ou cores semânticas de erro/status, funcionando em Light e Dark mode.
5. **Boas Festas na Dashboard:** Mensagem integrada diretamente ao `DashboardHeader` (badge/pill festiva junto à saudação + mensagem acolhedora de Boas Festas), sem adicionar altura extra de banner acima do header.

---

## 2. Project Type

**WEB / SPA** — React 19 + Vite 6 + TypeScript 5.8 + Tailwind CSS v4 (`index.css`, sem `tailwind.config`) + `HashRouter`.

---

## 3. Success Criteria

- **Janela Sazonal Precisa:** `isHolidaySeason()` retorna `true` exclusivamente entre `01/12` e `06/01` no timezone `America/Sao_Paulo` (independente do fuso do browser do usuário).
- **Controle pelo Usuário:** Usuário consegue pausar e retomar os efeitos natalinos em 1 clique no header (persistido em `localStorage`), com atualização imediata sem reload.
- **Zero Impacto Funcional:** Overlay de neve e fio de luzes usam `pointer-events: none`, `aria-hidden="true"` e nunca interceptam cliques, scroll, modais ou toques no Kiosk/Mobile.
- **Acessibilidade e Performance:** Animações pausam/reduzem automaticamente sob `@media (prefers-reduced-motion: reduce)`; implementação 100% CSS/SVG leve (sem bibliotecas pesadas ou `<canvas>` contínuo custoso).
- **Coerência Visual (Light, Dark e Estética):** Tons de vermelho carmim/bordô integrados de forma harmônica sem gerar confusão com alertas de erro (`danger`) e sem nenhum tom roxo/violeta.
- **Dashboard Header:** Mensagem de "Boas Festas!" exibida de forma limpa no `DashboardHeader` durante a janela ativa (mesmo se efeitos animados estiverem pausados, ou configurável conforme estado sazonal).
- **Qualidade e Gates:** `npm run smg:verify`, `npm run test` (incluindo novos testes unitários da lógica sazonal) e `npm run build` passam com exit code 0.

---

## 4. Tech Stack & Design Decisions

| Decisão | Escolha | Racional |
|---|---|---|
| **Estado Global Sazonal** | Estender `context/ThemeContext.tsx` | Já envolve 100% do `<App />` (`App.tsx`), cobrindo rotas internas (`Layout`), `Login`, `PublicBookingPage` e `KioskPage` sem duplicar providers. |
| **Regra de Datas** | Helper puro em `src/lib/theme/seasonalTheme.ts` usando `nowInSaoPaulo()` (`src/modules/dashboard/timezone.ts`) | Reutiliza o padrão oficial de timezone do projeto e permite testes unitários determinísticos com datas mockadas. |
| **Persistência da Preferência** | `localStorage` (`smg.seasonal.holiday.effects`) | Evita migrations no Supabase e funciona tanto para usuários autenticados quanto em `/agendar` e `/kiosk`. |
| **Tokens CSS (Tailwind v4)** | Variáveis CSS em `index.css` (`@theme` e `:root.dark` / `:root[data-holiday-theme="active"]`) | Segue arquitetura CSS-first do Tailwind v4; mantém `--color-primary` intacto e isola tokens festivos (`--color-holiday-crimson`, `--color-holiday-crimson-soft`, `--color-holiday-pine`, `--color-holiday-glow`). |
| **Efeitos Atmosféricos** | Camada global `components/seasonal/HolidayOverlay.tsx` (SVG leve para fios de luz + `<span>` CSS keyframes para flocos sutis) | Zero dependências externas, fácil rollback, baixo uso de CPU/GPU e respeito nativo a `prefers-reduced-motion`. |
| **Limites Arquiteturais** | Zero imports de `domain/.../repository` ou `src/lib/supabase` em `components/` | Respeita `scripts/architecture/guard-imports.mjs` e `guard-circular.mjs`. |

---

## 5. File Structure

### Arquivos Novos
- `src/lib/theme/seasonalTheme.ts` — Cálculo da janela natalina (`01/12` a `06/01` em `America/Sao_Paulo`), leitura/gravação de preferência no `localStorage` e resolução de estado (`isHolidayPeriod`, `holidayEffectsEnabled`).
- `src/lib/theme/seasonalTheme.test.ts` — Testes unitários cobrindo datas limítrofes (`30/11`, `01/12`, `25/12`, `06/01`, `07/01`), timezone e persistência.
- `components/seasonal/HolidayOverlay.tsx` — Camada visual global (`pointer-events: none`, `aria-hidden="true"`) com fio discreto de luzes no topo e flocos de neve suaves (adaptados para desktop, mobile e `prefers-reduced-motion`).
- `components/seasonal/HolidayToggle.tsx` — Botão discreto no header (`Layout.tsx`) para pausar/retomar os efeitos natalinos com tooltip acessível e estado persistido.

### Arquivos Modificados
- `index.css` — Tokens festivos (`--color-holiday-*` em light/dark), keyframes de neve (`@keyframes holiday-snowfall`) e brilho suave das luzes (`@keyframes holiday-bulb-glow`), além de media query `prefers-reduced-motion: reduce` e ajustes sutis de acento carmim quando `data-holiday-theme="active"`.
- `context/ThemeContext.tsx` — Expor `isHolidaySeason`, `holidayEffectsEnabled`, `toggleHolidayEffects` e aplicar atributo `data-holiday-theme="active"` no `document.documentElement` durante a temporada.
- `App.tsx` — Renderizar `<HolidayOverlay />` dentro de `<ThemeProvider>` (cobrindo rotas internas, `Login`, `Landing`, `/agendar` e `/kiosk`).
- `components/Layout.tsx` — Inserir `<HolidayToggle />` ao lado de `<ThemeToggle />` no `<header>` e aplicar acento bordô/carmim sutil na borda/destaque sazonal do shell quando ativo.
- `components/dashboard/DashboardHeader.tsx` — Integrar badge festiva e mensagem acolhedora de **"Boas Festas!"** junto à saudação (mantendo o layout enxuto e compatível com `barber` e `estetica`).

---

## 6. Task Breakdown

### Task 1: Lógica Sazonal e Preferência do Usuário
- **task_id:** `T1`
- **name:** Criar módulo puro de janela natalina e persistência local
- **agent:** `frontend-specialist`
- **skills:** `clean-code`, `tdd-workflow`
- **priority:** P0 (Fundação)
- **dependencies:** Nenhuma
- **INPUT:** `src/modules/dashboard/timezone.ts` (`nowInSaoPaulo`)
- **OUTPUT:** `src/lib/theme/seasonalTheme.ts` + `src/lib/theme/seasonalTheme.test.ts`
- **VERIFY:** `npx vitest run src/lib/theme/seasonalTheme.test.ts` valida datas `30/11` (false), `01/12` (true), `25/12` (true), `01/01` (true), `06/01` (true), `07/01` (false) e leitura/escrita segura de `localStorage`.
- **Rollback:** Remover os 2 arquivos sem impacto no app.

### Task 2: Tokens Festivos e Animações CSS em Tailwind v4
- **task_id:** `T2`
- **name:** Definir tokens sutis de vermelho natalino e keyframes com `prefers-reduced-motion`
- **agent:** `frontend-specialist`
- **skills:** `tailwind-patterns`, `frontend-design`
- **priority:** P0 (Fundação)
- **dependencies:** Nenhuma
- **INPUT:** `index.css` (`@theme`, `:root.dark`, `.theme-estetica`)
- **OUTPUT:** Seção sazonal isolada em `index.css` com tokens `--color-holiday-crimson`, `--color-holiday-crimson-soft`, `--color-holiday-pine`, `--color-holiday-glow`, animações lentas/sutis de neve e luzes quentes, e bloqueio sob `prefers-reduced-motion: reduce`.
- **VERIFY:** `npm run build` compila CSS sem warnings ou conflitos de especificidade; zero cores roxas/violetas; `--color-primary` e `--color-danger` inalterados.
- **Rollback:** Reverter bloco sazonal em `index.css`.

### Task 3: Extensão do `ThemeContext`
- **task_id:** `T3`
- **name:** Integrar estado sazonal e atributo `data-holiday-theme` ao `ThemeProvider`
- **agent:** `frontend-specialist`
- **skills:** `react-best-practices`, `clean-code`
- **priority:** P1 (Core)
- **dependencies:** `T1`
- **INPUT:** `context/ThemeContext.tsx`, `src/lib/theme/seasonalTheme.ts`
- **OUTPUT:** `ThemeContext` expondo `isHolidaySeason`, `holidayEffectsEnabled`, `toggleHolidayEffects`, sincronizando `data-holiday-theme` e `data-holiday-effects` no `<html>` sem causar re-renders desnecessários (`useMemo` / `useCallback`).
- **VERIFY:** `npm run typecheck` passa; `useTheme()` continua retrocompatível para todos os consumidores atuais (`RevenueAreaChart`, `TrendLineChart`, `ThemeToggle`).
- **Rollback:** Restaurar `context/ThemeContext.tsx`.

### Task 4: Camada Global de Fio de Luzes e Neve + Toggle Discreto
- **task_id:** `T4`
- **name:** Criar `HolidayOverlay` global e `HolidayToggle` no header
- **agent:** `frontend-specialist`
- **skills:** `frontend-design`, `web-design-guidelines`, `react-best-practices`
- **priority:** P1 (Core)
- **dependencies:** `T2`, `T3`
- **INPUT:** `App.tsx`, `components/Layout.tsx`
- **OUTPUT:**
  - `components/seasonal/HolidayOverlay.tsx`: fio fino SVG no topo com lâmpadas quentes (dourado, carmim suave, verde pinheiro) de baixa opacidade + ~14–18 flocos de neve discretos (menos no mobile) em `fixed inset-0 pointer-events-none z-40`.
  - `components/seasonal/HolidayToggle.tsx`: botão no header de `Layout.tsx` (ao lado de `ThemeToggle`) para pausar/retomar os efeitos animados.
  - Integração de `<HolidayOverlay />` em `App.tsx` dentro de `<ThemeProvider>` para cobrir rotas internas, `Login`, `Landing`, `/agendar/:tenantSlug` e `/kiosk/:tenantSlug`.
- **VERIFY:** Cliques em botões abaixo do topo, modais, dropdowns e Kiosk funcionam normalmente; ao clicar no `HolidayToggle`, luzes e neve param imediatamente e permanecem pausados após F5.
- **Rollback:** Remover renderização de `<HolidayOverlay />` em `App.tsx` e `<HolidayToggle />` em `components/Layout.tsx`.

### Task 5: Acentos em Vermelho e Mensagem de Boas Festas na Dashboard
- **task_id:** `T5`
- **name:** Integrar mensagem de Boas Festas no `DashboardHeader` e acentos carmim sutis
- **agent:** `frontend-specialist`
- **skills:** `frontend-design`, `clean-code`
- **priority:** P2 (UI/UX)
- **dependencies:** `T2`, `T3`
- **INPUT:** `components/dashboard/DashboardHeader.tsx`, `components/Layout.tsx`
- **OUTPUT:**
  - No `DashboardHeader.tsx`: quando `isHolidaySeason` estiver ativo, exibir badge sutil festiva (`Boas Festas`) com detalhe carmim/dourado ao lado da saudação (`Bom dia/Boa tarde/Boa noite`) e mensagem acolhedora discreta (adaptada para barbearia e clínica estética), além de borda superior/brilho sutil em tom bordô/dourado no card de cabeçalho.
  - No `Layout.tsx` / `Sidebar.tsx` (se aplicável de forma mínima): detalhe sutil em carmim na borda superior ou indicador sazonal discreto sem alterar a hierarquia de navegação.
- **VERIFY:** Visual limpo no Light Mode, Dark Mode e `.theme-estetica`; sem quebra de layout em telas mobile (`375px`) nem aumento excessivo de altura do `DashboardHeader`.
- **Rollback:** Reverter ajustes condicionais de `isHolidaySeason` no `DashboardHeader.tsx` e `Layout.tsx`.

### Task 6: Testes Unitários e Cobertura de Regressão UI
- **task_id:** `T6`
- **name:** Adicionar testes unitários do hook/componentes sazonais e validar rotas críticas
- **agent:** `test-engineer`
- **skills:** `testing-patterns`, `lint-and-validate`
- **priority:** P3 (Polish & Verification)
- **dependencies:** `T1`, `T3`, `T4`, `T5`
- **INPUT:** `src/lib/theme/seasonalTheme.test.ts`, testes unitários existentes
- **OUTPUT:** Suíte de testes unitários cobrindo janela de datas, toggle de efeitos e renderização segura sem quebrar testes existentes do Dashboard/Theme.
- **VERIFY:** `npm run test` passa integralmente; `npm run architecture:ci` passa com 0 violações novas.

---

## 7. Phase X: Verification Checklist

### Comandos Obrigatórios (Gates do Projeto)
- [x] `npm run smg:verify` (typecheck, architecture:ci, unit tests, security audits, lint)
- [x] `npm run build` (build de produção Vite → `dist/`)
- [x] `npm run test` (suíte Vitest completa, executada dentro de `smg:verify` + testes sazonais focados)
- [x] `git diff --check` (sem conflitos ou whitespace quebrado)

### Auditoria Visual e de Regras
- [x] **Purple Ban:** Zero hex codes roxos/violetas nos novos tokens e componentes
- [x] **Identidade SMG:** Dourado `#D99A2B` preservado como cor primária; vermelho restrito a acentos carmim/bordô sutis sem conflitar com `--color-danger`
- [ ] **Light / Dark / Estética:** Conferência visual em tela pelo usuário
- [ ] **Rotas Públicas e Kiosk:** Conferência visual em `/#/dashboard`, `/#/login`, `/#/agendar/:slug` e `/#/kiosk/:slug`
- [x] **Interatividade:** `pointer-events-none` aplicado no `HolidayOverlay` e validado em teste unitário
- [x] **Acessibilidade:** `@media (prefers-reduced-motion: reduce)` implementado no `index.css`
- [x] **Fora de temporada:** Datas `30/11` e `07/01` validadas em `seasonalTheme.test.ts` e `HolidayComponents.test.tsx`
