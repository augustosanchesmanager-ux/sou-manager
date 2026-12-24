# PLAN: Horário Fixo / Cadeira Cativa — Etapa 1 (Manual Assistido) + Editar Perfil

> **Status:** Aguardando aprovação do PO (`Augusto`) para iniciar implementação  
> **Branch alvo:** `feat/fixed-schedule-stage1` (a partir da `main` atual; não tocar gate B2C, PRs #536/#535/#530 nem produção)  
> **Autorização:** Autorizado por Augusto em 24/12/2026 (etapa 1 sem automação)  
> **Governança:** `merge_approved: false` · `deploy_approved: false` · **Zero migration**

---

## 1. Decisões Travadas (`/grill-me`)

| Decisão | Definição |
|---|---|
| **Modelo de dados (Zero Migration)** | Reutilizar colunas existentes em `clients` (`preferred_frequency`, `preferred_weekday`, `preferred_time`, `preferred_staff_id`) + metadados estruturados (serviço, `is_active` ativo/pausado, `anchor_date` para quinzenal/mensal) sem quebrar o texto livre de `booking_preferences` no Portal do Cliente (`ClientAreaTab.tsx`). `appointments` já possui `is_recurring`, `status` (`pending`, `confirmed`, `cancelled`), `cancellation_reason`, `cancellation_type`. |
| **Expiração configurável** | Prazo em **horas antes do horário agendado** (ex.: 24h ou 12h antes), configurável no painel de Horários Fixos / Configurações da barbearia, com ação manual em lote **"Expirar pendentes vencidos"** + confirmação rápida. |
| **Localização na UI** | Botão/Drawer **"Horários Fixos"** direto na barra da Agenda (`pages/Schedule.tsx`) com lista central editável + seletor de semana + **"Gerar fixos da semana"** + **"Expirar pendentes vencidos"**, e atalho espelhado em Configurações. |
| **Fantasma/Pendente & Remarcar** | Venda definitiva sobre um fixo pendente (`status: 'pending'`, `is_recurring: true`) é **permitida** com aviso rápido (*"Existe fixo pendente — confirmar venda e liberar o fixo desta semana?"*), liberando/cancelando o fantasma automaticamente ao salvar. **"Remarcar"** libera o pendente daquela semana (mantém recorrência) e já abre o modal de Novo Agendamento pré-preenchido com cliente e serviço. |
| **RBAC & Isolamento** | `owner`/`admin`/`manager`/`receptionist` gerenciam todos os horários fixos, geram/expiram a semana e usam **"Editar perfil"**; `barber` visualiza apenas os horários fixos da própria cadeira (sem editar perfil cadastral nem gerar/expirar em lote). Isolamento estrito por `tenant_id`. |

---

## 2. Arquitetura & Estratégia Zero-Migration

### 2.1 Persistência de Horários Fixos (`clients` + `appointments`)
- **Leitura/Escrita de Horário Fixo (`domain/fixedSchedule/` ou módulo em `src/modules/schedule/`):**
  - Campos já existentes em `public.clients`:
    - `preferred_frequency`: `'weekly' | 'biweekly' | 'monthly' | null`
    - `preferred_weekday`: `1..7` (ISO: 1=Seg .. 7=Dom)
    - `preferred_time`: `'HH:MM'`
    - `preferred_staff_id`: `UUID | null`
  - Campos complementares sem migration (`service_id`, `is_active`, `anchor_date`):
    - Armazenados em um bloco estruturado isolado dentro de `clients.booking_preferences` (ou `notes` via delimitador seguro? **Melhor:** helper puro `parseFixedScheduleMeta` / `serializeFixedScheduleMeta` em `booking_preferences` com marcador explícito `<!--SMG_FIXED:{...}-->` removido na exibição de texto livre do `ClientAreaTab.tsx`, preservando 100% do texto do cliente sem poluir `notes` operacionais).
    - Alternativa de configuração de prazo da barbearia (horas antes do horário): persistido por `tenant_id` em configuração de tenant já existente (ou `localStorage` com chave escopada por `tenant_id` + fallback padrão `24h` caso `tenants` não tenha coluna JSONB livre — verificar `tenants` schema antes de implementar).
- **Idempotência na Geração da Semana:**
  - Chave idempotente por ocorrência: `(tenant_id, client_id, start_time)` com `is_recurring = true` e `status <> 'cancelled'` (ou também considerando pendentes já existentes/confirmados naquela janela).
  - Gerar a mesma semana 2x nunca cria duplicata.
- **Alertas de Exceção antes de Gerar:**
  - Cruzamento com `schedule_blocks` ativos (`feriado`, `folga`, `ferias`, `agenda_fechada`, `pausa`) + `getNationalHolidaysBR(year)` (`domain/scheduleBlock/categories.ts`) + `appointments` ativos (`confirmed`, `scheduled`, `in_progress`, `completed`).
  - Exibição de prévia agrupada (Aptos a gerar vs. Alertas de exceção: Feriado / Folga-Férias / Conflito / Já gerado) **antes** de confirmar a geração, sem sobrescrever nada.

### 2.2 Edição de Perfil no `ClientProfile360Drawer.tsx`
- Botão **"Editar perfil"** visível no cabeçalho do drawer (respeitando RBAC: `owner`, `admin`, `manager`, `receptionist`).
- Campos editáveis com validação:
  - `name` (obrigatório)
  - `phone` / WhatsApp (normalizado via `src/lib/utils/phone.ts`, validando duplicidade no tenant antes de salvar para **não duplicar cliente**)
  - `notes` (observações)
  - Horário fixo (`frequency`, `weekday`, `time`, `staff_id`, `service_id`, `is_active`)
- Preserva o contexto de onde o drawer foi aberto (Agenda / Busca / Clientes) ao salvar ou fechar, atualizando estado local/callbacks (`onClientUpdated`) para refletir imediatamente na busca e no painel WhatsApp (`ScheduleWhatsAppPanel`).

---

## 3. Quebra de Tarefas (Task Breakdown)

### Fase P0 — Domínio Puro & Regras de Negócio (`backend-specialist` / `test-engineer`)
| ID | Tarefa | Input → Output → Verify | Dependência |
|---|---|---|---|
| **T1** | Criar módulo puro de Horário Fixo (`src/utils/fixedScheduleEngine.ts` ou `domain/schedule/fixedSchedule.ts`) | **Input:** lista de clientes com horário fixo, semana alvo (`weekStart`), `appointments`, `schedule_blocks`, `expirationHours`. **Output:** funções puras para (a) calcular ocorrências da semana (`weekly`/`biweekly`/`monthly` com `anchor_date`), (b) detectar exceções (feriado, folga/férias, conflito), (c) garantir idempotência, (d) identificar pendentes vencidos conforme prazo em horas. **Verify:** testes unitários em Vitest cobrindo todas as frequências, conflitos, feriados, idempotência e expiração. | Nenhuma |
| **T2** | Estender `ClientAreaTab` / parser de `booking_preferences` | **Input:** string `booking_preferences`. **Output:** helpers puros para ler/gravar metadados do fixo (`service_id`, `is_active`, `anchor_date`) sem alterar o texto visível ao cliente no portal. **Verify:** teste unitário garantindo round-trip e preservação do texto livre. | Nenhuma |

### Fase P1 — Camada de Serviço & Ações (`backend-specialist`)
| ID | Tarefa | Input → Output → Verify | Dependência |
|---|---|---|---|
| **T3** | Serviço de geração em lote, ações individuais e expiração (`src/modules/schedule/recurringScheduleService.ts`) | **Input:** `tenantId`, semana alvo, ocorrências aprovadas. **Output:** `generateWeekFixedAppointments` (insere `status: 'pending'`, `is_recurring: true`), `confirmFixedAppointment`, `skipFixedAppointmentWeek` (libera mantendo recorrência), `expireOverduePendingFixed` (libera apenas pendentes vencidos). **Verify:** testes unitários com isolamento por `tenant_id` e zero duplicação. | T1, T2 |
| **T4** | Validação de telefone único na edição de perfil (`domain/client/` + `ClientProfile360Drawer`) | **Input:** `tenantId`, `clientId`, novo `phone`. **Output:** checagem prévia de colisão de telefone normalizado no mesmo tenant antes de `clientRepository.update`, preservando histórico de agendamentos/comandas. **Verify:** teste unitário de não-duplicação e erro amigável em colisão. | Nenhuma |

### Fase P2 — UI Agenda, Lista Central & Perfil (`frontend-specialist`)
| ID | Tarefa | Input → Output → Verify | Dependência |
|---|---|---|---|
| **T5** | Drawer/Modal central **"Horários Fixos"** na Agenda (`pages/Schedule.tsx` + `components/schedule/FixedSchedulesDrawer.tsx`) + atalho em `pages/Settings.tsx` | **Input:** `clients`, `staff`, `services`, `appointments`, `schedule_blocks`. **Output:** lista central editável (criar, editar, pausar/reativar, encerrar), filtro por barbeiro/status, seletor de semana, botão **"Gerar fixos da semana"** com modal de prévia/alertas de exceção, configuração do prazo de expiração (horas) e botão **"Expirar pendentes vencidos"**. RBAC: barbeiro vê apenas sua cadeira em modo leitura. **Verify:** renderização, edição sem abrir perfil do cliente e fluxo completo < 1 min. | T1, T3 |
| **T6** | Visualização Fantasma/Pendente na grade + Ações (Confirmar, Remarcar, Pular) + Venda definitiva sobre fantasma (`pages/Schedule.tsx`, `components/schedule/RecurringConfirmModal.tsx`) | **Input:** agendamentos `is_recurring && status === 'pending'`. **Output:** card visualmente distinto (borda tracejada/fantasma + badge "Fixo Pendente"), menu de ações (Confirmar, Remarcar → libera + abre Novo Agendamento pré-preenchido, Pular esta semana), e permissão de venda definitiva sobre slot pendente com aviso e liberação automática do fantasma. **Verify:** fluxo visual e interações sem bloquear venda definitiva. | T3, T5 |
| **T7** | Botão **"Editar perfil"** no `ClientProfile360Drawer.tsx` | **Input:** cliente aberto via Agenda, Busca ou Clientes. **Output:** botão "Editar perfil" (RBAC-gated) abrindo edição de nome, telefone/WhatsApp, observações e horário fixo completo (incluindo serviço e ativo/pausado); salva com validação, preserva contexto ao fechar e propaga `onClientUpdated` para busca e `ScheduleWhatsAppPanel`. **Verify:** telefone editado reflete imediatamente na busca e no painel WhatsApp sem duplicar cliente. | T2, T4 |

### Fase P3 — Testes, Qualidade & Evidências (`test-engineer`)
| ID | Tarefa | Input → Output → Verify | Dependência |
|---|---|---|---|
| **T8** | Suíte de testes unitários obrigatórios | Cobrir: (1) editar/pausar fixo, (2) gerar semana sem duplicar (idempotência), (3) confirmar/remarcar/pular liberando corretamente, (4) conflito/feriado/folga alertado antes de gerar, (5) expirar pendentes vencidos, (6) isolamento por `tenant_id`, (7) edição de perfil sem duplicar cliente. | T1–T7 |
| **T9** | Gates locais e evidências para PR | Rodar `npm run typecheck`, `npm run test`, `npm run build`, `npm run architecture:ci`, `npm run lint`, `git diff --check` e registrar evidências no PR (com `merge_approved: false`, `deploy_approved: false`). | T8 |

---

## 4. Critérios de Aceite & Verificação Final
- [ ] Zero migration adicionada.
- [ ] Em menos de 1 minuto, Augusto abre **Horários Fixos** na Agenda, vê todos os fixos da semana, edita um deles sem abrir perfil, gera os pendentes (vendo alertas de exceção antes) e libera pendentes vencidos.
- [ ] Gerar a mesma semana duas vezes não duplica pendentes.
- [ ] Pendentes aparecem distintos (fantasma) e não bloqueiam venda definitiva.
- [ ] Botão **"Editar perfil"** visível no `ClientProfile360Drawer`, atualiza nome/telefone/observações/horário fixo e reflete na busca e WhatsApp sem duplicar cliente.
- [ ] RBAC e isolamento por `tenant_id` validados.
- [ ] Todos os gates locais verdes (`typecheck`, `test`, `build`, `architecture:ci`, `git diff --check`).
