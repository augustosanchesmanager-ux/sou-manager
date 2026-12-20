# PLAN: Agendamento Online Expansivo, Galeria de Cortes, Área do Cliente & Fidelidade

> **Status:** Implementation Complete Locally (Fases 1–4 + Build/Verify PASS) — Awaiting PO Review, Remote Migration/Deploy Authorization & E2E Visual Check
> **Slug:** `agendamento-expansivo-portal`
> **Project Type:** WEB / SPA (React 19 · Vite 6 · TypeScript 5.8 · Tailwind v4 · HashRouter · Supabase PG/RLS)
> **Governance:** SMG Change Control (`AGENTS.md`) — Apenas planejamento (nenhum arquivo de código criado/alterado). Migrations em produção, commit, push, merge e deploy exigem autorização explícita do PO.

---

## 1. Overview & Diagnóstico da Auditoria (`/impeccable audit`)

### Contexto do Pedido
Evoluir a vitrine pública de agendamento (`/agendar/:tenantSlug`, atualmente vista no print da Sanchez Barber) de um cartão mobile estreito para uma experiência **responsiva e expansiva em desktop/tablet**, adicionando:
1. **Gestão e vitrine de fotos dos cortes** (portfólio visual de serviços e resultados);
2. **Área do Cliente** completa (histórico de atendimentos, gastos na barbearia e compras de produtos);
3. **Observações e preferências do cliente** nos atendimentos;
4. **Reagendamento e cancelamento direto** pela Área do Cliente;
5. **Avaliação pós-atendimento** integrada ao histórico;
6. **Rotas seguras dedicadas** para acesso à Área do Cliente (`HashRouter` + proteção de sessão);
7. **Programa de Fidelidade** *(registrado em aberto — pendente de definição com o Rubens antes de entrar em execução)*.

### Diagnóstico Técnico e Visual do Estado Atual (Evidências Verificadas)

**Nota da Auditoria (`impeccable audit`): `9/20` (Poor — revisão estrutural necessária)**

| Dimensão | Nota | Evidências no Código |
|---|---:|---|
| **Accessibility** | 2/4 | `BookingHeader.tsx` mistura `<button role="tab">` e `<a>` (`Fale conosco`) dentro de `role="tablist"`; 14 ocorrências de `text-[9px]`/`text-[10px]` detectadas fora de `DESIGN.md`. |
| **Performance** | 3/4 | `loading="lazy"` aplicado nas imagens de serviço/produto, porém faltam dimensões explícitas em capas/vitrines e cache/otimização de galeria. |
| **Theming** | 1/4 | `PublicBookingPage.tsx:613` aplica `bg-neutral-100` fora do cartão quando `theme_mode === 'light'`, mas mantém o cartão interno escuro (`bg-neutral-900`), criando o recorte branco ao redor do mockup mobile; hex `#B88A44` hardcoded em `PublicContactFab.tsx`. |
| **Responsive Design** | 1/4 | `PublicBookingPage.tsx:619` e `BookingStickyBottomBar.tsx:30` travam o layout em `max-w-sm sm:max-w-md` (`448px`), desperdiçando ~75% da largura em desktop; `ServicesGridSelector.tsx:162` usa carrossel horizontal estreito parcialmente coberto pela barra fixa; `PublicContactFab.tsx` fica isolado na borda da janela. |
| **Implementation Integrity** | 2/4 | Subestrutura já parcial existe sem ligação ponta a ponta: `services.image_url` já existe no banco (`20261130000000_add_image_url_to_services.sql`) e na RPC `get_public_tenant_profile`, mas **não há UI de upload/edição** em `pages/Services.tsx` ou `pages/portal/OnlineBookingSettings.tsx`; `create_public_booking` já aceita `p_notes`, mas `DateTimeBookingModal.tsx` **não expõe o campo de observações**; rotas `/c/:tenantSlug*` redirecionam para `/agendar/:tenantSlug` (`App.tsx:351-358`), deixando a Edge Function `portal-auth` ociosa. |

---

## 2. Escopo Consolidado (7 Pilares)

1. **Tela Expansiva (Desktop, Tablet & Mobile) + Correção de Tema:**
   - **Mobile (`< 768px`):** preserva ergonomia de mão única com cabeçalho compacto, seleção rápida e `BookingStickyBottomBar` inferior.
   - **Tablet / Desktop (`>= 768px` / `lg:`):** container expande para `max-w-6xl` (ou `max-w-7xl` com respiro elegante), adotando **layout split em 2 colunas**:
     - **Coluna Principal (7–8 cols):** Hero cover wide com perfil da barbearia, abas de navegação (`Agendamento`, `Portfólio de Cortes`, `Serviços`, `Sobre nós`, `Minha Área`), grade responsiva de serviços (`grid-cols-2 lg:grid-cols-3`, eliminando o carrossel estreito), vitrine Home Care e provas sociais.
     - **Painel Lateral Sticky (4–5 cols, `lg:sticky lg:top-6`):** Resumo vivo do pedido (serviços selecionados, duração total, valor, campo rápido de preferências/observações, etapa atual e botão `Continuar`), substituindo a barra fixa inferior em telas grandes e ancorando os atalhos de contato sem flutuação solta.
   - **Correção visual de tema & guirlanda:** harmonizar `theme_mode === 'light' | 'dark'` do plano de fundo externo até os cards internos e confinar efeitos sazonais (`holiday-header-surface`) dentro do header do container, sem vazar faixas soltas na tela branca.
   - **A11y & Tokens:** migrar `text-[9px]`/`text-[10px]` para a rampa de `DESIGN.md` (`text-xs` / `11px–12px` mínimo legível) e corrigir `role="tablist"` em `BookingHeader.tsx`.

2. **Fotos dos Cortes & Portfólio Visual:**
   - **Admin (`pages/Services.tsx` e `pages/portal/OnlineBookingSettings.tsx`):**
     - Upload direto de foto principal (`services.image_url`) com compressão client-side (WebP/JPEG max ~1200px) para Supabase Storage (bucket `public-barber-media` com políticas RLS por `tenant_id`), além de suporte a URL externa validada.
     - **Galeria de Cortes / Portfólio (`service_cut_photos`):** permitir cadastrar múltiplas fotos de resultados reais vinculadas a um serviço e/ou profissional (com título do corte, ex.: *"Low Fade Navalhado"*, e barbeiro autor), gerenciável pelo gestor.
   - **Vitrine Pública (`PublicBookingPage`):**
     - Exibir foto nos cards de `ServicesGridSelector` e também em `ServicesCatalogTab` (atualmente sem imagem);
     - Nova seção/aba **"Portfólio de Cortes"** com grade fotográfica filtrável por serviço/barbeiro, modal **Lightbox** com detalhes do corte e CTA **"Agendar este corte"** (pré-seleciona o serviço e opcionalmente o barbeiro da foto).

3. **Área do Cliente (Atendimentos, Gastos e Compras) com Segurança LGPD:**
   - **Acesso seguro sem senha (`portal-auth` + OTP WhatsApp):** reutilizar e evoluir a Edge Function `supabase/functions/portal-auth/index.ts` para envio de código OTP de 6 dígitos (via WhatsApp do tenant / canal configurado + fallback transparente em `Local Demo Mode`), emitindo token JWT assinado e validado em `portal_sessions` para `(tenant_id, client_id)`. *Motivo LGPD:* nunca exibir histórico de atendimentos, valores gastos ou compras apenas por digitação de telefone sem comprovação de posse.
   - **Rotas Seguras do Portal do Cliente (`HashRouter`):** estruturar rotas dedicadas e protegidas para a Área do Cliente (ex.: `/#/agendar/:tenantSlug/minha-conta` e evolução controlada de `/#/c/:tenantSlug/app` com guard de sessão OTP/JWT, substituindo o redirecionamento cego atual), garantindo isolamento por `tenantSlug` e bloqueio de acesso não autenticado.
   - **Visão Consolidada do Cliente:**
     - **Próximos Agendamentos:** data, hora, barbeiro, serviços, observações e ações diretas;
     - **Histórico de Atendimentos:** linha do tempo com status (`concluído`, `cancelado`, `reagendado`), barbeiro, serviços executados e avaliação;
     - **Gastos & Compras na Barbearia:** cards de resumo financeiro pessoal (total investido no mês/histórico, ticket médio, saldo/crédito em `client_wallets`, status de assinatura `Clube dos Chefes` se ativo) + **extrato detalhado de comandas fechadas** separando **Serviços** vs **Produtos Comprados** (`comandas` + `comanda_items`).

4. **Reagendamento e Cancelamento Direto pela Área do Cliente:**
   - Evoluir além do cancelamento por token único (`cancel_public_booking`), criando RPCs autenticadas por sessão do portal (`portal_session`):
     - `reschedule_portal_booking`: valida janela de antecedência configurável (`reschedule_window_hours`), aplica `pg_advisory_xact_lock` no slot de destino, libera o horário anterior (registrando histórico de reagendamento sem perda de rastreabilidade) e gera novo agendamento confirmado/pendente conforme regras do tenant;
     - `cancel_portal_booking`: valida janela de cancelamento (`cancellation_window_hours`) diretamente pela lista de agendamentos futuros, sem depender do cliente achar o link antigo no WhatsApp.

5. **Campo de Observações & Preferências do Cliente:**
   - **No Fluxo de Agendamento (`DateTimeBookingModal.tsx`):** expor o campo `clientNotes` (já conectado em `usePublicBooking` -> `create_public_booking.p_notes`) antes da confirmação final, com chips rápidos opcionais (ex.: *"Máquina 1 nas laterais"*, *"Cuidado com pele sensível"*, *"Prefiro silêncio"*).
   - **Preferências Salvas no Perfil (`clients.booking_preferences`):** permitir que o cliente salve sua preferência padrão na **Área do Cliente** para pré-preenchimento automático nos próximos agendamentos e exibição destacada para o barbeiro na agenda/ficha 360° (`ClientProfile360Drawer.tsx`).

6. **Avaliação Pós-Atendimento Integrada:**
   - Reaproveitar o motor existente de `public_reviews` (`src/pages/public/feedback/feedbackService.ts`), vinculando `appointment_id` opcional para evitar duplicidade;
   - Na Área do Cliente, atendimentos `completed` ainda não avaliados exibem badge **"Avaliar atendimento"** com modal de estrelas (1–5) + comentário opcional por barbeiro/estabelecimento; se nota `>= 4` e o tenant possuir `google_place_id`, exibir convite complementar para avaliar no Google.

7. **Programa de Fidelidade *(Em Aberto — Aguardando Definição com Rubens)*:**
   - **Status:** mantido **em aberto / fora do escopo imediato de código** até definição de regras comerciais entre PO e Rubens (ex.: pontos por R$ gasto vs selos por corte, recompensas e validade).
   - **Pré-alinhamento arquitetural (para quando for aprovado):**
     - **Regra de Ouro (Isolamento Financeiro):** módulo independente de benefícios (`domain/loyalty/`), **sem alterar** cálculos de comissão teórica D7/D8 ou fechamento de caixa (ADR-001);
     - **Experiência futura na Área do Cliente:** cartão digital de progresso, histórico de acúmulo/resgate e voucher de balcão.

---

## 3. Success Criteria (Critérios de Sucesso Mensuráveis)

- [ ] Em desktop (`1280px+`) e tablet (`768px+`), `/agendar/:tenantSlug` renderiza layout expansivo em 2 colunas sem faixas brancas artificiais no modo escuro ou claro, com catálogo em grid e painel lateral de resumo.
- [ ] Em mobile (`375px–430px`), o fluxo mantém barra inferior sticky sem sobrepor cards, com alvos de toque `>= 44px` e zero scroll horizontal indesejado na página.
- [ ] Gestor consegue subir/trocar foto de serviço (`services.image_url`) e fotos da galeria de cortes pelo painel admin (`Services.tsx` / `OnlineBookingSettings.tsx`), refletindo imediatamente no agendamento público e no Lightbox do Portfólio.
- [ ] Cliente autenticado via OTP (ou Demo Mode local) acessa a **Área do Cliente** e visualiza próximos horários, histórico completo, total gasto, lista discriminada de **produtos comprados** e serviços realizados.
- [ ] Cliente consegue **reagendar** (escolhendo nova data/hora disponível dentro da janela permitida) e **cancelar** diretamente pela Área do Cliente, atualizando a agenda da barbearia atomicamente.
- [ ] Campo de observações aparece na confirmação do agendamento, persiste em `appointments.notes`, e preferências fixas podem ser editadas na Área do Cliente.
- [ ] Cliente consegue avaliar atendimentos concluídos diretamente da Área do Cliente (1 avaliação por atendimento, persistida em `public_reviews`).
- [ ] Rotas públicas e da Área do Cliente (`/#/agendar/:tenantSlug/minha-conta` e `/#/c/:tenantSlug/app`) exigem sessão válida de OTP/JWT sem vazamento entre tenants.
- [ ] Programa de Fidelidade permanece documentado como **Em Aberto (Rubens)**, sem código especulativo antes da definição do PO.
- [ ] Zero cores roxo/violeta (Purple Ban), zero regressão em `Local Demo Mode`, `npm run smg:verify`, `npm run build` e `npm run test:e2e:smoke` passam com código 0.

---

## 4. Tech Stack & Restrições Arquiteturais

| Camada | Escolha | Justificativa / Regra SMG |
|---|---|---|
| **Frontend** | React 19 + TypeScript 5.8 + Tailwind v4 | Sem `tailwind.config`; tokens em CSS + `DESIGN.md` (`#D99A2B` / `#B88A44`, `Outfit` / `Plus Jakarta Sans`). |
| **Roteamento** | `HashRouter` (`App.tsx`) | Obrigatório para rewrite SPA da Vercel. Suportar sub-abas/estado ou rotas sob `/#/agendar/:tenantSlug`. |
| **Estado** | Hooks locais (`usePublicBooking`, `useClientArea`) + Context API | Sem Redux/Zustand; manter isolamento de sessão do portal em storage dedicado separado da sessão administrativa (`AuthContext`). |
| **Storage** | Supabase Storage (`public-barber-media`) | Upload autenticado por `tenant_id` (gestor/admin) com leitura pública de portfólio e compressão WebP no client. |
| **Banco / RPCs** | PostgreSQL + RLS + `SECURITY DEFINER` (`ADR-012`) | `REVOKE ALL ON FUNCTION ... FROM PUBLIC` + `GRANT EXECUTE` explícito; `pg_advisory_xact_lock` no reagendamento; nenhuma query direta sem filtro `tenant_id`. |
| **Auth do Cliente** | Edge Function `portal-auth` (OTP + JWT + `portal_sessions`) | Reaproveita infra existente; validar token em backend nas RPCs/Edge calls da Área do Cliente. |
| **Local Demo Mode** | Fallbacks mock em `src/pages/public/booking/hooks/mockService.ts` e novo `clientAreaMockService.ts` | Garantir 100% de navegação e testes em `localhost` sem Supabase configurado. |

---

## 5. File Structure (Arquivos Previstos — Verificada Árvore Dupla)

> Respeitando o aviso do `AGENTS.md`: verificar raiz (`pages/`, `components/`, `domain/`, `services/`) e `src/` antes de criar arquivos para evitar duplicatas.

### Banco de Dados & Edge Functions
- `supabase/migrations/YYYYMMDDHHMMSS_cut_gallery_and_storage.sql` — Bucket Storage `public-barber-media` + RLS + tabela `public.cut_gallery_photos` (fotos extras de cortes vinculadas a serviço/barbeiro) + atualização de `get_public_tenant_profile` para retornar `cut_gallery`.
- `supabase/migrations/YYYYMMDDHHMMSS_client_portal_area_reschedule_notes.sql` — Colunas `clients.booking_preferences` e `public_reviews.appointment_id` (índice único parcial para 1 review por atendimento) + RPCs de Área do Cliente (`get_client_portal_overview`, `reschedule_client_booking`, `cancel_client_booking`, `update_client_preferences`, `submit_client_appointment_review`) com validação via sessão/token.
- `supabase/migrations/YYYYMMDDHHMMSS_loyalty_program.sql` — Tabelas `loyalty_programs`, `loyalty_balances`, `loyalty_transactions`, `loyalty_rewards`, `loyalty_redemptions` com RLS multi-tenant + trigger/hook controlado no fechamento de comanda/atendimento + RPCs de consulta e resgate.
- `supabase/functions/portal-auth/index.ts` — Evolução para entrega real de OTP via WhatsApp (canal do tenant) mantendo compatibilidade e CORS seguro.
- `supabase/functions/client-portal-api/index.ts` *(ou extensão segura autenticada por JWT do `portal-auth`)* — Proxy autenticado caso as operações da Área do Cliente exijam validação direta de `PORTAL_JWT_SECRET` antes de invocar RPCs `SECURITY DEFINER` com `service_role`/`portal_session`.

### Domínio & Serviços Compartilhados
- `domain/loyalty/types.ts` — Tipos de programa de fidelidade (selos vs pontos, regras, recompensas, resgates).
- `domain/loyalty/loyaltyEngine.ts` — Cálculos puros de acúmulo, progresso de cartela/nível, elegibilidade de resgate e formatação (100% testável sem React/Supabase).
- `domain/loyalty/loyaltyEngine.test.ts` — Testes unitários do motor de fidelidade.
- `src/lib/media/imageCompression.ts` — Helper puro/browser para redimensionar/comprimir fotos de cortes antes do upload e validar MIME/tamanho.

### Admin (Gestão pela Barbearia)
- `pages/Services.tsx` — Adicionar uploader/preview de `image_url` no formulário de serviço e link/gestão rápida de fotos do corte.
- `pages/portal/OnlineBookingSettings.tsx` — Nova seção **"Galeria de Cortes (Portfólio)"**, configuração da **"Área do Cliente & Reagendamento"** (janelas de antecedência) e **"Programa de Fidelidade"** (ou aba dedicada em `Promotions.tsx` linkada aqui).
- `components/customers/ClientProfile360Drawer.tsx` — Exibir preferências salvas do cliente (`booking_preferences`), saldo de fidelidade e histórico de resgates para o barbeiro/recepção.

### Experiência Pública Expansiva & Área do Cliente (`src/pages/public/booking/`)
- `src/pages/public/booking/PublicBookingPage.tsx` — Refatoração responsiva (shell `max-w-6xl`, grid 2 colunas em desktop, correção do tema claro/escuro e guirlanda sazonal, integração da aba `Minha Área` e `Portfólio`).
- `src/pages/public/booking/BookingHeader.tsx` — Hero adaptável mobile/desktop, abas sem `<a>` dentro de `role="tablist"`, botão destacado para `Área do Cliente` e tipografia alinhada a `DESIGN.md`.
- `src/pages/public/booking/components/BookingDesktopSidebar.tsx` *(novo)* — Painel lateral sticky para desktop (`lg:block hidden`) com resumo dos serviços, duração, total, preferências rápidas e CTA `Continuar`.
- `src/pages/public/booking/components/BookingStickyBottomBar.tsx` — Visível apenas em `< lg` (`lg:hidden`) para não duplicar o painel lateral desktop.
- `src/pages/public/booking/components/ServicesGridSelector.tsx` — Trocar carrossel horizontal em desktop por grid responsivo (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`), badges com min `11px` e exibição consistente de `image_url`.
- `src/pages/public/booking/ServicesCatalogTab.tsx` — Renderizar miniatura `image_url` + filtro/busca responsiva em grid.
- `src/pages/public/booking/components/CutGallerySection.tsx` *(novo)* — Vitrine/Portfólio de fotos de cortes com filtros (Serviço / Barbeiro), modal Lightbox e ação `"Agendar este corte"`.
- `src/pages/public/booking/modals/DateTimeBookingModal.tsx` — Adicionar campo de **Observações e Preferências** (`clientNotes`) com chips rápidos e suporte a modo **Reagendamento**.
- `src/pages/public/booking/client-area/ClientAreaTab.tsx` *(novo)* — Container da Área do Cliente (login OTP sem senha via telefone + painel autenticado com abas: *Atendimentos*, *Gastos & Compras*, *Fidelidade*, *Preferências*).
- `src/pages/public/booking/client-area/ClientOtpAuthCard.tsx` *(novo)* — Fluxo de verificação em 2 passos (Telefone → Código 6 dígitos WhatsApp / Demo).
- `src/pages/public/booking/client-area/ClientAppointmentsPanel.tsx` *(novo)* — Próximos horários (botões **Reagendar** e **Cancelar**) + histórico com botão **Avaliar Atendimento**.
- `src/pages/public/booking/client-area/ClientSpendingPanel.tsx` *(novo)* — Total gasto na barbearia, saldo/créditos de carteira, clube ativo e extrato detalhado de serviços e produtos comprados.
- `src/pages/public/booking/client-area/ClientLoyaltyCard.tsx` *(novo)* — Cartão de fidelidade visual (selos/pontos), recompensas disponíveis, geração de voucher de resgate e histórico.
- `src/pages/public/booking/client-area/ClientReviewModal.tsx` *(novo)* — Avaliação pós-atendimento inline (estrelas + comentário + redirecionamento opcional Google).
- `src/pages/public/booking/hooks/useClientArea.ts` & `clientAreaService.ts` *(novos)* — Estado e integração API/RPC + suporte `Local Demo Mode`.

### Testes (Unitários & E2E)
- `src/pages/public/booking/__tests__/PublicBookingResponsive.test.tsx` *(novo)*
- `src/pages/public/booking/client-area/__tests__/useClientArea.test.ts` *(novo)*
- `tests/e2e/flows/public-booking-desktop-and-client-area.spec.ts` *(novo)*

---

## 6. Task Breakdown (Plano de Execução Sequenciado)

### Fase 1 — Fundação de Dados, Storage e Segurança (P0)

- **Task 1.1 — Migration: Storage & Galeria de Fotos dos Cortes**
  - **Agent:** `backend-specialist` (`database-design`)
  - **Priority:** P0
  - **Dependencies:** Nenhuma
  - **INPUT:** Schema atual de `services.image_url` (`20261130000000`) e `get_public_tenant_profile`.
  - **OUTPUT:** Migration criando bucket `public-barber-media`, políticas Storage RLS (`tenant_id`), tabela `cut_gallery_photos` e retorno de `cut_gallery` em `get_public_tenant_profile`.
  - **VERIFY:** Validar SQL lint, isolamento multi-tenant (`tenant_id`), e `GRANT/REVOKE` conforme ADR-012.

- **Task 1.2 — Migration: Área do Cliente, Reagendamento, Preferências & Review por Atendimento**
  - **Agent:** `backend-specialist` (`security-auditor`, `database-design`)
  - **Priority:** P0
  - **Dependencies:** Nenhuma
  - **INPUT:** Contratos atuais de `appointments`, `comandas`, `comanda_items`, `client_wallets`, `public_reviews` e `portal_sessions`.
  - **OUTPUT:** Migration adicionando `clients.booking_preferences`, `public_reviews.appointment_id` (unique parcial), e RPCs seguras para listar atendimentos/compras/gastos, reagendar atomicamente (`pg_advisory_xact_lock`), cancelar, salvar preferências e avaliar atendimento.
  - **VERIFY:** Revisão contra `docs/security/SECURITY_AUDIT_RPC.md`; nenhum acesso anônimo sem sessão validada por OTP/JWT.

- **Task 1.3 — *(Em Aberto / Futuro após alinhamento com Rubens)* Migration & Engine: Programa de Fidelidade**
  - **Agent:** `backend-specialist` (`clean-code`, `tdd-workflow`)
  - **Priority:** Deferred (aguardando definição PO + Rubens)
  - **Dependencies:** Definição comercial + Task 1.2
  - **INPUT:** Regras a definir com Rubens (selos por atendimento vs pontos por real gasto); garantia ADR-001 (sem tocar em comissão/fechamento de caixa).
  - **OUTPUT:** `domain/loyalty/types.ts`, `domain/loyalty/loyaltyEngine.ts`, testes unitários e migration SQL (`loyalty_programs`, `loyalty_balances`, `loyalty_transactions`, `loyalty_rewards`, `loyalty_redemptions`).
  - **VERIFY:** `npx vitest run domain/loyalty/loyaltyEngine.test.ts` passando 100% + revisão RLS.

- **Task 1.4 — Evolução de `portal-auth` & API autenticada da Área do Cliente**
  - **Agent:** `backend-specialist`
  - **Priority:** P0
  - **Dependencies:** Task 1.2
  - **INPUT:** `supabase/functions/portal-auth/index.ts` existente.
  - **OUTPUT:** Entrega de OTP integrada ao canal WhatsApp do tenant (mantendo validação `bcrypt`/JWT) + endpoints/RPC wrapper autenticado (`client-portal-api`) + mock equivalente para `Local Demo Mode`.
  - **VERIFY:** Fluxo OTP request → verify → session validate testado em ambiente mock e com mocks unitários.

---

### Fase 2 — Gestão Admin: Fotos dos Cortes, Fidelidade e Regras do Portal (P1)

- **Task 2.1 — Helper de Compressão/Upload de Imagens + UI em `pages/Services.tsx`**
  - **Agent:** `frontend-specialist` (`clean-code`)
  - **Priority:** P1
  - **Dependencies:** Task 1.1
  - **INPUT:** `pages/Services.tsx` e tabela `services.image_url`.
  - **OUTPUT:** `src/lib/media/imageCompression.ts` + campo de upload/preview/remoção de foto no cadastro/edição de serviços em `Services.tsx`.
  - **VERIFY:** `npm run typecheck` sem erros; serviço salvo com `image_url` aparece na vitrine pública.

- **Task 2.2 — Galeria de Cortes, Config de Reagendamento e Config de Fidelidade em `OnlineBookingSettings.tsx`**
  - **Agent:** `frontend-specialist` (`frontend-design`, `tailwind-patterns`)
  - **Priority:** P1
  - **Dependencies:** Tasks 1.1, 1.3, 2.1
  - **INPUT:** `pages/portal/OnlineBookingSettings.tsx`.
  - **OUTPUT:** Seções para gerenciar álbum de fotos dos cortes (vincular a serviço/barbeiro + legenda), janelas de cancelamento/reagendamento do cliente e ativação/regras do Programa de Fidelidade.
  - **VERIFY:** Persistência salva e recarregada corretamente em Supabase e `Local Demo Mode`.

- **Task 2.3 — Exibir Preferências & Fidelidade na Ficha 360° do Cliente**
  - **Agent:** `frontend-specialist`
  - **Priority:** P2
  - **Dependencies:** Tasks 1.2, 1.3
  - **INPUT:** `components/customers/ClientProfile360Drawer.tsx`.
  - **OUTPUT:** Bloco exibindo preferências de corte/atendimento registradas pelo cliente e saldo/nível no Programa de Fidelidade.
  - **VERIFY:** Ficha exibe preferências quando presentes sem quebrar clientes legados.

---

### Fase 3 — Redesign Responsivo (Tela Expansiva) & Portfólio Público (P0)

- **Task 3.1 — Shell Expansivo Desktop/Tablet & Correção de Tema/Guirlanda**
  - **Agent:** `frontend-specialist` (`impeccable`, `frontend-design`, `tailwind-patterns`)
  - **Priority:** P0
  - **Dependencies:** Nenhuma
  - **INPUT:** `PublicBookingPage.tsx`, `BookingHeader.tsx`, `BookingStickyBottomBar.tsx`, `PublicContactFab.tsx`.
  - **OUTPUT:**
    - Container fluido `max-w-sm sm:max-w-2xl lg:max-w-6xl`, layout split 2 colunas em `lg:`;
    - Novo `BookingDesktopSidebar.tsx` fixo à direita em `lg:` e `BookingStickyBottomBar` restrito a `< lg`;
    - Correção do fundo `theme_mode === 'light'` vs `dark` (superfícies coerentes sem mockup isolado no vazio branco) e contenção de efeitos sazonais;
    - Correção de `role="tablist"` em `BookingHeader.tsx` e substituição de `text-[9px]`/`text-[10px]` por rampa legível conforme `DESIGN.md`.
  - **VERIFY:** Inspeção visual em `375px`, `768px`, `1280px` e `1440px` + re-execução de `impeccable detect` sem violações críticas.

- **Task 3.2 — Grid Responsivo de Serviços, Fotos em `ServicesCatalogTab` & Portfólio de Cortes**
  - **Agent:** `frontend-specialist` (`impeccable`, `frontend-design`)
  - **Priority:** P1
  - **Dependencies:** Tasks 1.1, 3.1
  - **INPUT:** `ServicesGridSelector.tsx`, `ServicesCatalogTab.tsx`, `cut_gallery`.
  - **OUTPUT:**
    - Substituição do carrossel horizontal estreito por grid responsivo (`sm:grid-cols-2 lg:grid-cols-3`) em desktop;
    - Fotos exibidas também em `ServicesCatalogTab.tsx`;
    - Novo `CutGallerySection.tsx` (aba/seção **Portfólio**) com filtro por serviço/profissional, Lightbox e botão `"Agendar este corte"`.
  - **VERIFY:** Zero clipping horizontal, imagens carregam com fallback elegante quando ausentes, CTA pré-seleciona serviço corretamente.

- **Task 3.3 — Campo de Observações/Preferências no Modal de Confirmação**
  - **Agent:** `frontend-specialist`
  - **Priority:** P1
  - **Dependencies:** Task 1.2
  - **INPUT:** `DateTimeBookingModal.tsx`, `usePublicBooking.ts`.
  - **OUTPUT:** Campo de observações/preferências (`clientNotes`) com chips rápidos e opção *"Salvar como preferência para próximos atendimentos"* (quando cliente identificado/logado), enviado via `p_notes`.
  - **VERIFY:** Observação enviada aparece no agendamento criado na Agenda e na Área do Cliente.

---

### Fase 4 — Área do Cliente Completa (Atendimentos, Gastos, Compras, Reagendamento, Review & Fidelidade) (P0/P1)

- **Task 4.1 — Hook `useClientArea` + Autenticação OTP WhatsApp & Demo Mode**
  - **Agent:** `frontend-specialist` (`clean-code`)
  - **Priority:** P0
  - **Dependencies:** Task 1.4
  - **INPUT:** `portalApi.ts` / `client-portal-api` e `PublicBookingPage`.
  - **OUTPUT:** `useClientArea.ts`, `clientAreaService.ts`, `ClientOtpAuthCard.tsx` com fluxo telefone → OTP 6 dígitos, persistência segura de sessão por tenant e logout.
  - **VERIFY:** Testes unitários em `useClientArea.test.ts` cobrindo login válido, código inválido, expiração de sessão e `Local Demo Mode`.

- **Task 4.2 — Painel de Atendimentos + Reagendamento & Cancelamento Direto**
  - **Agent:** `frontend-specialist` (`frontend-design`)
  - **Priority:** P0
  - **Dependencies:** Tasks 1.2, 3.3, 4.1
  - **INPUT:** Dados de agendamentos do cliente + `DateTimeBookingModal` (adaptado para modo reagendamento).
  - **OUTPUT:** `ClientAppointmentsPanel.tsx` com próximos atendimentos (badges de status, regras de janela horária, botões **Reagendar** e **Cancelar**) e histórico passado.
  - **VERIFY:** Reagendar escolhe novo horário livre, atualiza estado imediatamente e reflete na agenda do barbeiro; tentativa fora da janela exibe orientação clara + link WhatsApp.

- **Task 4.3 — Painel de Gastos & Compras + Avaliação Pós-Atendimento *(+ Slot Futuro Fidelidade)***
  - **Agent:** `frontend-specialist` (`frontend-design`, `impeccable`)
  - **Priority:** P1
  - **Dependencies:** Tasks 1.2, 4.1, 4.2
  - **INPUT:** Overview de comandas/itens, `client_wallets` e `public_reviews` (módulo fidelidade reservado para pós-alinhamento com Rubens).
  - **OUTPUT:**
    - `ClientSpendingPanel.tsx`: KPIs de gasto total, ticket médio, saldo carteira/Clube, e lista discriminada de atendimentos + **produtos comprados**;
    - `ClientReviewModal.tsx`: avaliação de atendimentos concluídos (1–5 estrelas + comentário + convite Google opcional).
  - **VERIFY:** Todos os sub-painéis funcionam em mobile e desktop (`max-w-6xl`), sem dados fake fora do `Local Demo Mode`.

---

### Fase 5 — Verificação Final & Qualidade (Phase X)

- **Task 5.1 — Suíte Unitária, E2E Playwright & Auditoria Impeccable Pós-Implementação**
  - **Agent:** `test-engineer` (`webapp-testing`, `impeccable`)
  - **Priority:** P0
  - **Dependencies:** Todas as anteriores
  - **INPUT:** Fluxos implementados em desktop (`1440x900`) e mobile (`390x844`).
  - **OUTPUT:** Testes unitários + `tests/e2e/flows/public-booking-desktop-and-client-area.spec.ts` + relatório `impeccable audit` atualizado.
  - **VERIFY:** Todos os comandos do Phase X retornando exit code 0.

---

## 7. Riscos & Mitigações

| Risco | Impacto | Mitigação |
|---|---|---|
| **Exposição de dados financeiros/histórico via telefone (LGPD)** | Alto | Exigir OTP verificado (`portal_sessions`) para qualquer dado além de `masked_name`. Zero consulta aberta por telefone puro. |
| **Regressão financeira (ADR-001 / D8)** | Crítico | Programa de Fidelidade lê apenas eventos/comandas fechadas em tabela própria (`loyalty_*`), sem tocar em `domain/commission/` ou `application/cashClosing/`. |
| **Tenant sem integração WhatsApp ativa para OTP** | Médio | Configurar fallback configurável na barbearia (WhatsApp oficial / envio assistido / desabilitar login OTP se canal inativo) + aviso claro na UI. |
| **Imagens pesadas no portfólio de cortes** | Médio | Compressão WebP client-side (`max 1200px`), `loading="lazy"`, dimensões explícitas e limite de tamanho no bucket Storage. |
| **Concorrência no reagendamento de horário** | Alto | Usar `pg_advisory_xact_lock` na RPC `reschedule_client_booking`, exatamente como `create_public_booking`. |

---

## 8. Phase X: Final Verification Checklist

- [ ] `npm run smg:verify` (typecheck, architecture:ci, unit tests, secrets audit, RLS migration audit)
- [ ] `npm run build`
- [ ] `npm run lint` (`src/`)
- [ ] `npm run test:e2e:smoke` + spec E2E novo em viewport desktop e mobile
- [ ] `impeccable detect` e re-auditoria visual (`/impeccable audit`) em `375px` e `1440px`
- [ ] Conferência manual: zero cores roxo/violeta (Purple Ban), contraste WCAG AA, `Local Demo Mode` funcional
- [ ] Autorização explícita do PO antes de aplicar migrations em produção, commitar, dar push ou fazer deploy
