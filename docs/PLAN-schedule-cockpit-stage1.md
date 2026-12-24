# PLAN — Cockpit de Atendimento na Agenda (Etapa 1)

> **Status:** Planejamento aprovado via `/grill-me` (aguardando autorização de implementação)  
> **Branch prevista:** `feat/schedule-cockpit-stage1` (a partir de `main`, PR próprio)  
> **Governança:** SMG Change Control (`merge_approved: false`, `deploy_approved: false` até aprovação do PO)  
> **Restrições:** Zero migration · Não tocar no gate B2C · Não tocar nos PRs 535 e 530 · Produção intocada

---

## 1. Contexto e Critério de Aceite

- **Dor real (Augusto / Sanchez):** No meio do atendimento, conferir rapidamente se um cliente tem agendamento confirmado e acompanhar conversas chegando no WhatsApp sem trocar de tela nem perder o ponto atual da Agenda.
- **Critério de aceite:** Em menos de 10 segundos, na própria tela da Agenda, o usuário descobre se o cliente tem agendamento confirmado (ou qual foi seu último atendimento) e vê quem chamou no WhatsApp, podendo agir rapidamente sem perder dia, horário ou posição na Agenda.

---

## 2. Decisões Fechadas (`/grill-me`)

| Tema | Decisão |
|---|---|
| **Ao tocar no resultado da busca** | Abrir drawer sobre a própria Agenda mantendo-a visível atrás, fechando em um toque e preservando dia, horário e scroll. Dentro do drawer, exibir duas ações claras: **Ver cadastro** (`ClientProfile360Drawer`) e **Ver agendamento** (modal do agendamento), além de um botão secundário **Abrir completo** para navegar ao cadastro completo apenas quando precisar de mais espaço. |
| **Ações rápidas no painel WhatsApp** | Resolver cliente por `client_id` ou telefone normalizado (`findClientByCanonicalPhone`). Se houver agendamento futuro: exibir **Confirmar presença** e **Remarcar** (+ **Chamar para encaixe** e **Pausar/Retomar IA**). Se **não** houver agendamento futuro: exibir **Agendar** e **Chamar para encaixe** (+ **Pausar/Retomar IA**) em vez de ações desabilitadas. |
| **Busca tolerante a acento (zero migration)** | Filtragem client-side sobre os clientes do tenant (normalização NFD sem acento dos dois lados + dígitos do telefone) com busca em lote do próximo agendamento futuro e último atendimento apenas para os top resultados exibidos (até 10). Inclui **cache de validade curta** (TTL curto para não envelhecer durante o turno) e **teto de segurança** (acima de alguns milhares de clientes, acionar o Augusto/PO antes de criar índice e busca no servidor). |
| **Preferência recolhida + RBAC/Feature** | Salvar estado recolhido no navegador (`localStorage`) com chave por usuário e tenant (`smg.schedule.cockpit.collapsed:${userId}:${tenantId}`) para não vazar entre barbearias no mesmo aparelho. Ocultar o painel lateral de WhatsApp quando não houver permissão RBAC (`isWhatsAppInboxAccessRole`) ou quando a feature `whatsapp` estiver inativa (`useFeatureFlags().can('whatsapp')`), mantendo a busca de clientes na Agenda funcionando normalmente. |

---

## 3. Arquitetura e Estrutura de Arquivos

Para evitar inflar `pages/Schedule.tsx` (5.900+ linhas) e manter testabilidade alta:

| Arquivo (Novo / Alterado) | Responsabilidade | Agente |
|---|---|---|
| `src/utils/scheduleCockpitSearch.ts` | Funções puras: normalização NFD sem acento, normalização de telefone, matching parcial (nome/telefone) e seleção do próximo agendamento futuro vs último atendimento. | `frontend-specialist` |
| `src/services/scheduleCockpitService.ts` | Consulta em lote (filtrada por `tenant_id`) do próximo agendamento futuro e último atendimento para os top N `client_id`s; resolução de cliente + próximo agendamento para conversas do painel WhatsApp. | `frontend-specialist` |
| `src/hooks/useScheduleWhatsAppCockpit.ts` | Estado do painel WhatsApp: listagem inicial (`whatsappInboxService.listConversations`), Realtime (`subscribeToInboxRealtime`) sem roubar foco, contador de não lidas, persistência em `localStorage` por `userId:tenantId`, toggle de IA (`toggleAiPause`), gate RBAC + feature `whatsapp`. | `frontend-specialist` |
| `components/schedule/cockpit/ScheduleClientSearchModal.tsx` | Botão/atalho na Agenda + popover/modal de busca instantânea por nome/telefone com exibição clara de status (`Confirmado` vs `Aguardando confirmação` vs `Sem agendamento futuro` + último atendimento) e disparo de `ClientProfile360Drawer` ou modal do agendamento. | `frontend-specialist` |
| `components/schedule/cockpit/ScheduleWhatsAppPanel.tsx` | Painel fixo recolhível à direita no desktop (`lg+`) e gaveta (drawer) por botão com badge de não lidas no mobile (`< lg`). Exibe nome, última mensagem resumida, horário, não lidas, badge de IA ativa/pausada e ações rápidas da conversa. | `frontend-specialist` |
| `pages/Schedule.tsx` | Integração mínima: botão de busca rápida no cabeçalho, acoplamento do `ScheduleWhatsAppPanel` ao layout da Agenda e callbacks para `ClientProfile360Drawer`, modal de agendamento/remarcação, `QuickWalkInModal` (encaixe) e `confirmAppointmentAttendance`. | `frontend-specialist` |
| `src/utils/scheduleCockpitSearch.test.ts` | Testes unitários de busca (nome parcial, telefone, acento, sem agendamento futuro, cliente inexistente). | `test-engineer` |
| `src/hooks/useScheduleWhatsAppCockpit.test.ts` | Testes unitários de estado recolhido por usuário, contador de não lidas, RBAC/feature ocultando painel e ações rápidas sem agendamento futuro. | `test-engineer` |
| `tests/e2e/flows/schedule-cockpit.spec.ts` (ou smoke/regression equivalente) | Verificação E2E/DOM: retorno preservando dia e horário, painel recolhido e gaveta no mobile. | `test-engineer` |

---

## 4. Detalhamento das Tarefas (Ordem de Execução)

### Fase 1 — Isolamento e Branch
- [ ] **T1.1** Atualizar `main` local e criar branch própria `feat/schedule-cockpit-stage1` (sem tocar em PR 535, PR 530 ou gate B2C).
- [ ] **T1.2** Validar que nenhuma migration será criada (`supabase/migrations/` intocado).

### Fase 2 — Núcleo de Busca Rápida (Itens 1, 2 e 3)
- [ ] **T2.1** Criar `src/utils/scheduleCockpitSearch.ts` com:
  - `normalizeSearchText(value)`: `NFD` + remoção de diacríticos + lowercase + trim.
  - `filterClientsForCockpit(clients, query, limit = 10)`: match por nome parcial sem acento ou dígitos do telefone.
  - `pickNextAndLastAppointment(appointments, now)`: separa próximo agendamento futuro (`scheduled` / `confirmed` / `pending` / `in_progress`) e último atendimento concluído (`completed` / passado).
- [ ] **T2.2** Criar `src/services/scheduleCockpitService.ts` com cache em memória de **validade curta (TTL)** para a lista de clientes do tenant, **teto de segurança** (se ultrapassar alguns milhares de clientes, sinalizar necessidade de índice/busca server-side ao PO) e consulta escopada por `tenant_id` (apenas colunas necessárias, `.in('client_id', ids)`) para hidratar próximo agendamento futuro e último atendimento apenas dos top 10 resultados.
- [ ] **T2.3** Criar `ScheduleClientSearchModal.tsx` com foco automático no input ao abrir, feedback claro para cliente inexistente, destaque visual para **Confirmado** vs **Aguardando confirmação**, estado explícito **Sem agendamento futuro** (+ último atendimento se houver) e drawer sobre a Agenda com duas ações claras (**Ver cadastro** e **Ver agendamento**) além de botão secundário **Abrir completo** (único caminho que navega para fora da Agenda).

### Fase 3 — Painel Lateral WhatsApp & Mobile Drawer (Itens 4, 5, 6 e 7)
- [ ] **T3.1** Criar `src/hooks/useScheduleWhatsAppCockpit.ts`:
  - Verificar `isWhatsAppInboxAccessRole(accessRole)` e `useFeatureFlags().can('whatsapp')`. Se falso, não assinar Realtime nem consultar conversas.
  - Assinar `whatsappInboxService.subscribeToInboxRealtime(tenantId, ...)` atualizando lista e contador de não lidas em tempo real sem recarregar a Agenda e sem roubar foco do elemento ativo.
  - Persistir estado recolhido em `localStorage` (`smg.schedule.cockpit.collapsed:${userId}:${tenantId}`).
- [ ] **T3.2** Criar `ScheduleWhatsAppPanel.tsx`:
  - **Desktop (`lg+`):** painel fixo recolhível à direita; quando recolhido, exibe barra/indicador compacto com contador de não lidas.
  - **Mobile (`< lg`):** botão flutuante/cabeçalho com badge de não lidas que abre gaveta lateral/bottom drawer.
  - **Card da conversa:** nome (ou telefone formatado), última mensagem resumida, horário, badge de não lidas, indicador `IA ativa` / `IA pausada`.
  - **Ações rápidas na conversa:**
    - Sempre: `Pausar IA` / `Retomar IA` (`whatsappInboxService.toggleAiPause`) e `Chamar para encaixe` (abre `QuickWalkInModal` ou novo agendamento com nome/telefone).
    - Com agendamento futuro encontrado: `Confirmar presença` (`confirmAppointmentAttendance`) e `Remarcar` (abre edição do agendamento).
    - Sem agendamento futuro encontrado: `Agendar` (abre modal de novo agendamento pré-preenchido com nome/telefone).

### Fase 4 — Integração em `pages/Schedule.tsx`
- [ ] **T4.1** Adicionar botão visível de **Buscar cliente** no cabeçalho da Agenda (com atalho visual claro).
- [ ] **T4.2** Integrar `ClientProfile360Drawer` (ou modal de agendamento) sobre a Agenda garantindo preservação exata de `selectedDate`, `viewMode`, `displayMode` e posição de scroll ao fechar.
- [ ] **T4.3** Acoplar `ScheduleWhatsAppPanel` ao container principal da Agenda sem quebrar layout de grade/lista/fila de cadeiras.

### Fase 5 — Testes e Gates Locais (Item de Verificação)
- [ ] **T5.1** Testes unitários cobrindo:
  - Nome parcial (`"joa"` encontra `"João Silva"`).
  - Telefone parcial/formatado (`"99988"` encontra `"(11) 99988-7766"`).
  - Tolerância a acento (`"jose"` encontra `"José"`, `"joao"` encontra `"João"`).
  - Cliente sem agendamento futuro (com último atendimento e sem último atendimento).
  - Cliente inexistente (estado vazio claro).
  - Painel recolhido com preferência salva por usuário/tenant.
  - Ocultação do painel quando RBAC ou feature `whatsapp` estiver inativa.
  - Ações rápidas com e sem agendamento futuro.
- [ ] **T5.2** Teste de interface/fluxo cobrindo retorno preservando dia e horário na Agenda e gaveta no mobile.
- [ ] **T5.3** Rodar gates locais obrigatórios e registrar evidências na descrição do PR:
  - `npm run typecheck`
  - `npm run build`
  - `npm run test`
  - `npm run architecture:ci`
  - `npm run lint`
  - `git diff --check`

---

## 5. Riscos e Mitigações

| Risco | Mitigação |
|---|---|
| `pages/Schedule.tsx` já é muito grande e sensível a re-renders | Isolar estado do cockpit (busca + realtime WhatsApp) em hook e componentes dedicados; `Schedule.tsx` recebe apenas props/callbacks pontuais. |
| Realtime da Inbox disparar enquanto usuário preenche formulário na Agenda | Atualização de estado restrita ao `ScheduleWhatsAppPanel`, sem `focus()` programático e sem re-fetch da grade de agendamentos. |
| Tenant com volume muito grande de clientes no futuro | Etapa 1 usa lista já carregada pelo tenant (`clientRepository.list(tenantId)`); caso haja necessidade futura de índice trigram/unaccent no PG, parar e solicitar aprovação do PO para migration. |
| Mistura de escopo com PRs 535/530 ou B2C | Branch limpa a partir de `main`, diff auditado antes do commit (`git diff --stat main`). |

---

## 6. Checklist de Abertura do PR (SMG Change Control)

- [ ] Diff isolado apenas nos arquivos do cockpit da Agenda (Etapa 1).
- [ ] Evidências de todos os gates locais anexadas no PR.
- [ ] Bloco `authorization_record` no corpo do PR com `merge_approved: false` e `deploy_approved: false`.
