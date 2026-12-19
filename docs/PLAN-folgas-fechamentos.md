# PLAN: Central de Folgas, Escalas e Fechamentos de Agenda

> **Status:** Planning Complete — Awaiting PO Review & Implementation Authorization
> **Slug:** `folgas-fechamentos`
> **Project Type:** WEB / SPA (React 19 · Vite 6 · TypeScript 5.8 · Tailwind v4 · Supabase PG/RLS · HashRouter)
> **Governance:** SMG Change Control (`AGENTS.md`) — Migration em produção, commit, push, merge e deploy exigem autorização explícita do PO.

---

## 1. Overview & Diagnóstico Técnico

### O que o usuário relatou
Não existe uma área dedicada e funcional para cadastrar e gerenciar **folgas de barbeiros**, **férias** e **fechamento de agenda (loja/feriados)**. Hoje tudo fica preso a um modal genérico dentro da Agenda (`/schedule`), difícil de administrar no dia a dia e pouco informativo visualmente para barbeiros e gestores.

### Diagnóstico do estado atual (evidências do código)
1. **Modal isolado e histórico limitado (`pages/Schedule.tsx`):** bloqueios ficam num formulário único (`isBlockModalOpen`) com uma lista pequena (`max-h-48`) sem filtros, busca, abas por categoria ou visão de equipe.
2. **Baixa legibilidade e zero interatividade na grade (`pages/Schedule.tsx`):** bloqueios na grade Dia/Semana são renderizados como caixas vermelhas translúcidas com `pointer-events-none` e **sem texto visível** (apenas `title` no hover), impedindo leitura rápida e edição direta pelo clique.
3. **Visão Cadeiras cega para bloqueios (`components/schedule/BarberChairQueue.tsx`):** a tela operacional mais usada pelos barbeiros não recebe nem exibe avisos de folga, férias, pausa ou loja fechada.
4. **Bug crítico de recorrência no Agendamento Online (`supabase/migrations/20261128184500_public_booking_anchor_grid_and_buffer.sql`):** as RPCs públicas `get_public_available_slots` e `create_public_booking` filtram apenas `sb.start_date <= v_date AND sb.end_date >= v_date`, **ignorando `recurrence_type = 'weekly'`**. Bloqueios recorrentes não fecham horários futuros para clientes finais.
5. **Conflitos sem fluxo de resolução (`pages/Schedule.tsx`, `application/scheduleBlock.ts`):** escolher `"Bloquear e revisar manualmente"` (`existing_appointments_action = 'review'`) gera apenas um toast temporário; não existe fila persistente para remarcar ou contatar clientes impactados via WhatsApp. Além disso, `findImpactedAppointments` em `application/scheduleBlock.ts` não filtra intervalo de horário em `time_range`.
6. **Permissão existente sem tela (`src/lib/permissions/definitions.ts` e `presets.ts`):** `team.request_time_off` (*Solicitar folgas*) já existe nos presets de `Barber` e `Receptionist`, mas não possui UI nem fluxo de aprovação.
7. **Sem visão de cobertura da equipe:** gestores não conseguem visualizar uma timeline mensal/semanal de quem estará ausente por dia para evitar sobrecarga ou falta de atendimento.

---

## 2. Decisões Alinhadas (Resultado do `/grill-me`)

1. **Localização e Navegação:** Nova **Central dedicada "Folgas e Fechamentos"** acessível pelo menu lateral (`/#/time-off`), com atalhos diretos na **Agenda** (`/schedule`) e em **Profissionais** (`/team`).
2. **Papéis e Autonomia:**
   - **Gestores** (`schedule.block_times`): criam, editam, aprovam, recusam e cancelam folgas, férias, pausas e fechamentos da unidade.
   - **Barbeiros / Recepção** (`team.request_time_off`): visualizam suas folgas, os fechamentos da loja (e a escala da equipe se tiverem `team.view_team_schedules`) e **solicitam folgas/férias** para aprovação em 1 clique do gestor.
3. **Escopo Visual & Funcional (Pacote Completo Visual & Escala):**
   - Categorias distintas com cores/ícones semânticos (sem roxo/violeta — Purple Ban): `folga`, `ferias`, `feriado`, `agenda_fechada`, `pausa_almoco`, `reuniao_treinamento`.
   - Blocos **legíveis e clicáveis** diretamente na grade Dia/Semana da Agenda + **banner informativo** na visão Cadeiras (`BarberChairQueue`).
   - **Timeline Mensal de Cobertura da Equipe** (Barbeiros × Dias do mês) com alerta de baixa cobertura (ex.: dia com menos barbeiros ativos que o limite mínimo).
   - **Recorrência flexível + Feriados:** recorrência semanal (1 ou múltiplos dias da semana), quinzenal (`interval_weeks = 2`), período contínuo (férias/recesso) e presets de feriados nacionais brasileiros (importação em 1 clique).
4. **Resolução de Conflitos:** Fila visual persistente de **"Pendências de Remarcação"** (na Central e com badge na Agenda) para bloqueios com ação `review`, oferecendo **Remarcar / Transferir de barbeiro** e **Avisar no WhatsApp** com mensagem pronta via `src/utils/whatsappHub.ts` (mantendo também `cancel` em lote e `keep`).
5. **Banco de Dados & Agendamento Online:** Migration SQL completa evoluindo `public.schedule_blocks` (categoria, fluxo de aprovação e recorrência flexível) + atualização das RPCs `get_public_available_slots` e `create_public_booking` (respeitando recorrências e ignorando pedidos pendentes/recusados), preservando RLS e `Local Demo Mode`.

---

## 3. Success Criteria (Critérios de Sucesso)

- [ ] Gestor cria uma folga, férias, feriado ou fechamento de loja em menos de 3 cliques pela Central (`/time-off`) ou pelos atalhos em `/schedule` e `/team`.
- [ ] Barbeiro com `team.request_time_off` consegue enviar pedido de folga/férias e acompanhar status (`Pendente`, `Aprovado`, `Recusado`).
- [ ] Gestor visualiza e aprova/recusa solicitações pendentes em 1 clique com verificação automática de conflito na agenda.
- [ ] Na Agenda (`/schedule`), todos os bloqueios exibem categoria, motivo e horário de forma legível, são clicáveis para edição/remoção (se autorizado) e aparecem também na visão **Cadeiras**.
- [ ] Timeline mensal de cobertura exibe todos os profissionais × dias do mês, fechamentos gerais da loja e alerta dias com baixa disponibilidade.
- [ ] Agendamento Online público (`get_public_available_slots` e `create_public_booking`) bloqueia corretamente recorrências semanais/quinzenais aprovadas e **não** bloqueia solicitações ainda `pending` ou `rejected`.
- [ ] Agendamentos atingidos com ação `review` ficam listados na Fila de Pendências até serem remarcados, transferidos ou concluídos, com disparo rápido via WhatsApp.
- [ ] `npm run smg:verify` e `npm run build` passam com código de saída 0.

---

## 4. Tech Stack & Restrições de Arquitetura

| Camada | Escolha | Justificativa / Regra |
|---|---|---|
| **Frontend** | React 19 + TypeScript 5.8 + Tailwind v4 | Padrão oficial do repo; respeitar `HashRouter` e Context API (`AuthContext`, `TenantContext`) |
| **Ícones & UI** | `lucide-react` + componentes `components/ui/` | Zero bibliotecas novas; sem cores roxo/violeta (Purple Ban) |
| **Domain / App** | `domain/scheduleBlock/` + `application/scheduleBlock.ts` + `services/scheduleBlocksApi.ts` | Regras puras testáveis sem acoplamento React |
| **Banco / RPC** | Supabase PostgreSQL (`supabase/migrations/`) | RLS obrigatório por `tenant_id`; ADR-012 `REVOKE/GRANT` em RPCs; `pg_advisory_xact_lock` preservado |
| **Local Demo Mode** | Fallback em `services/scheduleBlocksApi.ts` / demo store | Garantir funcionamento offline/demo sem env do Supabase |

---

## 5. File Structure (Arquivos Novos e Modificados)

> Verificado contra árvore dupla (raiz vs `src/`) para evitar duplicatas.

### Novos Arquivos
- `supabase/migrations/YYYYMMDDHHMMSS_schedule_blocks_v2_approvals_recurrence.sql` — Evolução de `schedule_blocks` + atualização de `get_public_available_slots` e `create_public_booking` + RPCs auxiliares se necessário.
- `domain/scheduleBlock/categories.ts` — Metadados visuais (ícones, cores semânticas, labels) de categorias (`folga`, `ferias`, `feriado`, `agenda_fechada`, `pausa`, `reuniao`), cálculo de feriados nacionais BR e engine pura de avaliação de recorrência (única, semanal multi-dias, quinzenal) e cobertura de equipe.
- `domain/scheduleBlock/categories.test.ts` — Testes unitários puros de recorrência, feriados, conflitos por horário e cobertura diária.
- `pages/TimeOffHub.tsx` — Página principal `/time-off` (**Folgas e Fechamentos**) com 4 áreas integradas: Resumo/KPIs, Timeline Mensal de Cobertura, Solicitações & Histórico filtrável, e Fila de Conflitos/Pendências de Remarcação.
- `components/schedule/ScheduleBlockFormModal.tsx` — Modal unificado de criação/edição/solicitação de folgas, férias, feriados e fechamentos (presets rápidos, múltiplos dias da semana, recorrência quinzenal, preview de agendamentos impactados).
- `components/schedule/ScheduleBlockDetailDrawer.tsx` — Drawer/modal ao clicar num bloco na Agenda ou na Central (mostra motivo, categoria, autor/aprovador, conflitos e ações de editar/aprovar/remover).
- `components/schedule/TeamCoverageTimeline.tsx` — Grade visual Barbeiros × Dias do mês com indicadores de cobertura mínima e fechamentos gerais.
- `components/schedule/BlockConflictQueue.tsx` — Fila acionável de agendamentos impactados pendentes de revisão, com botão de remarcar/transferir barbeiro e WhatsApp (`whatsappHub.ts`).

### Arquivos Modificados
- `services/scheduleBlocksApi.ts` — Novos campos (`category`, `approval_status`, `requested_by`, `reviewed_by`, `reviewed_at`, `rejection_reason`, `recurrence_weekdays`, `recurrence_interval_weeks`), ações `approve` / `reject` / `listPendingApprovals` e suporte completo a recorrência no `blockAppliesToDate` / `detectBlockConflicts`.
- `application/scheduleBlock.ts` — Validação das novas recorrências/categorias, correção de `findImpactedAppointments` para respeitar `time_range` e recorrência, e fluxo de solicitação/aprovação com resolução de conflitos.
- `pages/Schedule.tsx` — Substituição do modal inline antigo pelos componentes reutilizáveis (`ScheduleBlockFormModal`, `ScheduleBlockDetailDrawer`), renderização legível e clicável dos blocos na grade Dia/Semana, badge de pendências/solicitações no topo e passagem de `scheduleBlocks` para `BarberChairQueue`.
- `components/schedule/BarberChairQueue.tsx` — Banner visual claro no topo da cadeira quando o profissional está de folga/férias/pausa ou a barbearia está fechada.
- `pages/Team.tsx` — Atalho direto no card do profissional (*"Folgas e Férias"*) abrindo `/time-off?staffId=...` ou modal de bloqueio, além do `StaffScheduleModal` (expediente semanal fixo).
- `components/Sidebar.tsx` & `App.tsx` — Registro da rota `/time-off` (acessível a todos os usuários autenticados via `operationalAllowed: true`, com visão adaptada por permissão) e item de menu *"Folgas e Fechamentos"*.
- `tests/security/` (verificação e atualização dos testes de RPC pública `p02_public_booking_anchor_grid_and_buffer.test.ts` se necessário).

---

## 6. Task Breakdown

### Fase 0 — Foundation & Database (Migration + Segurança)

- **TASK-01 — Migration `schedule_blocks` v2 (Categorias, Aprovação e Recorrência Flexível)**
  - **Agent:** `database-architect` / `backend-specialist`
  - **Skills:** `database-design`, `supabase-postgres-best-practices`
  - **Priority:** P0 (Blocker) | **Dependencies:** PO Approval antes de aplicar em PROD
  - **INPUT:** Schema atual `supabase/migrations/20260312_schedule_blocks.sql`.
  - **OUTPUT:** Nova migration idempotente adicionando à `public.schedule_blocks`:
    - `category text NOT NULL DEFAULT 'agenda_fechada' CHECK (category IN ('folga','ferias','feriado','agenda_fechada','pausa','reuniao'))`
    - `approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending','approved','rejected'))`
    - `requested_by uuid NULL`, `reviewed_by uuid NULL`, `reviewed_at timestamptz NULL`, `rejection_reason text NULL`
    - `recurrence_type` expandido (`'none' | 'weekly' | 'biweekly'`), `recurrence_weekdays smallint[] NULL`, `recurrence_interval_weeks smallint NOT NULL DEFAULT 1`
    - Índices de consulta para pendências (`tenant_id, approval_status, status`) e políticas RLS garantindo que barbeiro só insere com `approval_status = 'pending'` e `professional_id` vinculado ao seu staff, enquanto gestores gerenciam tudo do tenant.
  - **VERIFY:** Revisão estática RLS/tenant isolation + `npm run smg:verify` (auditoria de migrations).

- **TASK-02 — Atualizar RPCs Públicas (`get_public_available_slots` & `create_public_booking`)**
  - **Agent:** `backend-specialist`
  - **Skills:** `supabase`, `supabase-postgres-best-practices`
  - **Priority:** P0 (Blocker) | **Dependencies:** TASK-01
  - **INPUT:** `supabase/migrations/20261128184500_public_booking_anchor_grid_and_buffer.sql`.
  - **OUTPUT:** Função helper SQL determinística (ou cláusula unificada nas duas RPCs) que:
    1. Filtra exclusivamente `sb.status = 'active' AND sb.approval_status = 'approved'`.
    2. Avalia corretamente bloqueios pontuais (`recurrence_type = 'none'`) e recorrentes (`weekly` / `biweekly` com `recurrence_weekdays` e `recurrence_until`), tanto `full_day` quanto `time_range`.
    3. Preserva `pg_advisory_xact_lock`, Buffer 1x e `REVOKE/GRANT` ADR-012.
  - **VERIFY:** Executar testes de segurança em `tests/security/` cobrindo bloqueio recorrente e bloqueio pendente de aprovação.

---

### Fase 1 — Domain, API & Application Services

- **TASK-03 — Engine Pura de Categorias, Feriados, Recorrência e Cobertura**
  - **Agent:** `backend-specialist`
  - **Skills:** `clean-code`, `tdd-workflow`
  - **Priority:** P1 | **Dependencies:** None
  - **INPUT:** Regras de negócio de `services/scheduleBlocksApi.ts`.
  - **OUTPUT:** `domain/scheduleBlock/categories.ts` com:
    - Mapeamento de categorias (cores compatíveis com dark/light mode sem roxo/violeta, ícones Lucide, labels).
    - Calculadora de feriados nacionais BR (fixos + Páscoa/Carnaval/Corpus Christi) por ano para importação em 1 clique.
    - Avaliador unificado de recorrência (`none`, `weekly` com 1..N dias da semana, `biweekly` com paridade de semanas desde `start_date`).
    - Calculadora de cobertura diária (`getDailyTeamCoverage`): retorna total de barbeiros ativos no dia vs barbeiros em folga/férias vs alerta de baixa cobertura.
  - **VERIFY:** `npx vitest run domain/scheduleBlock/categories.test.ts` (100% pass, sem mocks em domínio puro).

- **TASK-04 — Evolução de `services/scheduleBlocksApi.ts` e `application/scheduleBlock.ts`**
  - **Agent:** `backend-specialist`
  - **Skills:** `clean-code`, `api-patterns`
  - **Priority:** P1 | **Dependencies:** TASK-01, TASK-03
  - **INPUT:** `services/scheduleBlocksApi.ts` e `application/scheduleBlock.ts`.
  - **OUTPUT:**
    - Suporte completo aos novos campos, ações `approveRequest`, `rejectRequest`, `listPendingConflicts` / resolução de revisão (`markAppointmentResolved`).
    - Correção de `findImpactedAppointments` para respeitar exatamente `block_type === 'time_range'` (horário) e recorrências.
    - Fallback compatível para Local Demo Mode (`isLocalDemoEnabled()`).
  - **VERIFY:** Testes unitários em `application/scheduleBlock.test.ts` + `npm run typecheck`.

---

### Fase 2 — Nova Central "Folgas e Fechamentos" (`/time-off`) & Navegação

- **TASK-05 — Rotas, Menu Lateral e Permissões Unificadas**
  - **Agent:** `frontend-specialist`
  - **Skills:** `clean-code`, `frontend-design`
  - **Priority:** P1 | **Dependencies:** None
  - **INPUT:** `App.tsx`, `components/Sidebar.tsx`, `src/lib/permissions/definitions.ts`.
  - **OUTPUT:**
    - Rota `/time-off` registrada dentro de `<Layout />` (sem `ManagerRoute` para permitir acesso ao barbeiro logado).
    - Item `"Folgas e Fechamentos"` no `Sidebar.tsx` (`operationalAllowed: true`), com badge opcional de solicitações pendentes para gestores.
    - Respeito estrito a `schedule.block_times`, `team.request_time_off` e `team.view_team_schedules`.
  - **VERIFY:** `npm run typecheck` + verificação manual de acesso com perfil Gestor vs Barbeiro.

- **TASK-06 — Modal Unificado de Cadastro/Solicitação (`ScheduleBlockFormModal.tsx`)**
  - **Agent:** `frontend-specialist`
  - **Skills:** `frontend-design`, `tailwind-patterns`
  - **Priority:** P2 | **Dependencies:** TASK-03, TASK-04
  - **INPUT:** Formulário atual de `pages/Schedule.tsx` (linhas 5133-5378).
  - **OUTPUT:** Componente reutilizável em modo **Gestor** (bloqueio direto + opção "Toda a barbearia" ou profissional específico + importação rápida de feriados) e modo **Barbeiro** (solicitação simplificada apenas para si mesmo com motivo e período/horário). Inclui seletor visual de categoria em cards, recorrência multi-dias / quinzenal e prévia imediata de clientes impactados.
  - **VERIFY:** Validação de formulário, bloqueio de submit inválido, zero uso de cores roxas/violetas.

- **TASK-07 — Timeline Mensal de Cobertura & Página `pages/TimeOffHub.tsx`**
  - **Agent:** `frontend-specialist`
  - **Skills:** `frontend-design`, `impeccable`
  - **Priority:** P2 | **Dependencies:** TASK-04, TASK-05, TASK-06
  - **INPUT:** Design do hub central.
  - **OUTPUT:** `pages/TimeOffHub.tsx` + `components/schedule/TeamCoverageTimeline.tsx` + `components/schedule/BlockConflictQueue.tsx`:
    - **Topo:** KPIs rápidos (Folgas hoje/semana, Solicitações pendentes, Clientes aguardando remarcação, Próximo fechamento da unidade) + botões "+ Nova Folga / Fechamento" e "Importar Feriados".
    - **Aba 1 — Escala & Cobertura (Timeline):** Matriz Barbeiros × Dias do mês com chips coloridos por categoria, linha global para Fechamentos da Unidade e indicador de quantos barbeiros atendem em cada dia (alerta âmbar/vermelho se baixa cobertura).
    - **Aba 2 — Solicitações & Histórico:** Lista filtrável por tipo, profissional, status (`Pendente`, `Aprovado`, `Recusado`, `Cancelado`) com botões **Aprovar / Recusar** em 1 clique para o gestor.
    - **Aba 3 — Pendências de Remarcação:** Lista acionável de agendamentos atingidos marcados para revisão (`review`), com botões **"Remarcar / Transferir"** e **"Avisar no WhatsApp"** (`whatsappHub.ts`).
  - **VERIFY:** Responsividade mobile/desktop, dark/light mode, funcionamento com perfis Gestor e Barbeiro.

---

### Fase 3 — Integração Visual na Agenda, Cadeiras e Profissionais

- **TASK-08 — Blocos Legíveis e Clicáveis na Agenda (`pages/Schedule.tsx`) + Drawer**
  - **Agent:** `frontend-specialist`
  - **Skills:** `frontend-design`, `react-best-practices`
  - **Priority:** P2 | **Dependencies:** TASK-06, TASK-07
  - **INPUT:** `pages/Schedule.tsx` (linhas 3355-3455, 3912-3935, 5133-5378).
  - **OUTPUT:**
    - Remoção do modal/histórico inline legado em `Schedule.tsx`, substituindo pelo `ScheduleBlockFormModal` e `ScheduleBlockDetailDrawer` compartilhados + botão direto *"Gerenciar Folgas e Fechamentos"* levando a `/time-off`.
    - Na grade **Dia** e **Semana**: blocos deixam de ser `pointer-events-none` vazios e passam a exibir badge/ícone da categoria, motivo, horário e faixa visual hachurada/estilizada clicável para abrir detalhes/edição/desbloqueio.
    - Banner de alerta no topo da Agenda quando houver **solicitações de folga pendentes** ou **clientes pendentes de remarcação**.
  - **VERIFY:** Renderização em modo Dia e Semana sem sobrepor texto ilegível; clique abre o drawer corretamente.

- **TASK-09 — Visão Cadeiras (`BarberChairQueue.tsx`) & Atalho em Profissionais (`pages/Team.tsx`)**
  - **Agent:** `frontend-specialist`
  - **Skills:** `frontend-design`, `clean-code`
  - **Priority:** P2 | **Dependencies:** TASK-04, TASK-08
  - **INPUT:** `components/schedule/BarberChairQueue.tsx` e `pages/Team.tsx`.
  - **OUTPUT:**
    - `BarberChairQueue` recebe `scheduleBlocks` e `selectedDateKey` e exibe card/banner claro informando se a loja está fechada hoje ou se o barbeiro tem folga/férias/pausa no dia (mostrando horário e motivo).
    - `pages/Team.tsx` adiciona atalho no card do profissional (*"Folgas e Escala"*) mantendo `StaffScheduleModal` para a jornada semanal fixa.
  - **VERIFY:** Barbeiro em folga vê aviso imediato ao abrir a Agenda no modo Cadeiras.

---

### Fase 4 — Testes Automatizados & Auditoria

- **TASK-10 — Suíte de Testes (Unitários, Segurança & E2E Smoke)**
  - **Agent:** `test-engineer`
  - **Skills:** `testing-patterns`, `webapp-testing`
  - **Priority:** P3 | **Dependencies:** TASK-01..TASK-09
  - **INPUT:** `tests/README.md`, `tests/security/`, `tests/e2e/`.
  - **OUTPUT:**
    - Testes unitários de domínio (`categories.test.ts`), aplicação (`scheduleBlock.test.ts`) e helper de WhatsApp/conflitos.
    - Teste de contrato/segurança validando filtro `tenant_id` e lógica das RPCs públicas para bloqueios recorrentes e pendentes.
    - Cenário E2E Playwright (usando Page Objects) validando criação de folga/fechamento, solicitação pelo barbeiro, aprovação pelo gestor e exibição visual na Agenda.
  - **VERIFY:** `npm run test` e `npm run test:e2e:smoke` passam sem falhas nem assertions relaxadas.

---

## 7. Riscos & Mitigações

| Risco | Impacto | Mitigação |
|---|---|---|
| **Migration em PROD sem gate** | Quebra ou divergência em produção | Seguir `AGENTS.md`: implementar e testar localmente/staging; aplicar migration em PROD **somente após autorização explícita do PO**. |
| **Divergência entre `working_hours` e `schedule_blocks`** | Confusão entre folga fixa semanal vs folga pontual | Deixar texto explicativo claro na UI: *Jornada fixa semanal* fica em `Profissionais > Horários`, enquanto *exceções, folgas, férias e fechamentos* ficam em `Folgas e Fechamentos`. |
| **Regressão na `Schedule.tsx` (6.200+ linhas)** | Quebra de agendamento ou drag-and-drop | Extrair novos UIs em `components/schedule/` mantendo `Schedule.tsx` com alteração mínima e cirúrgica. |
| **Violação de arquitetura (`architecture:ci`)** | Falha no CI | Manter lógica pura em `domain/`, orquestração em `application/` e zero imports circulares. |

---

## 8. Phase X: Final Verification Checklist

> Executar após conclusão da implementação (não marcar `[x]` sem rodar os comandos):

- [ ] `npm run smg:verify` (Typecheck, Architecture Guard, Unit Tests, Secrets, Migrations Audit)
- [ ] `npm run typecheck`
- [ ] `npm run architecture:ci`
- [ ] `npm run test`
- [ ] `npm run build`
- [ ] `npm run test:e2e:smoke`
- [ ] `git diff --check`
- [ ] Regra de Design: Zero códigos hex roxo/violeta; layout responsivo e dark/light mode validados.
- [ ] Regra de Governança: Authorization Record preparado antes de solicitar commit/push/merge/migration ao PO.
