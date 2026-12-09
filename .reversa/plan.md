# Plano de Exploração — sou-manager

> Criado pelo Reversa em 2026-12-05
> Marque cada tarefa com ✅ quando concluída.
> Você pode editar este plano antes de iniciar: adicione, remova ou reordene tarefas conforme necessário.

---

## Fase 1: Reconhecimento 🔍

- [x] **Scout** — Mapeamento de estrutura de pastas e tecnologias ✅
- [x] **Scout** — Análise de dependências e gerenciadores de pacotes ✅
- [x] **Scout** — Identificação de entry points, CI/CD e configurações ✅

## Decisão de organização das specs 🗂️

> Entre o Scout e o Arqueólogo, o Reversa pergunta como você quer organizar as specs (por módulo, caso de uso, endpoint, híbrida, por features ou customizada). A escolha fica persistida em `.reversa/config.toml` na seção `[specs]` e não será reperguntada em execuções futuras. Para reapresentar o menu, remova manualmente a seção.

## Fase 2: Escavação 🏗️

> Módulos reais mapeados pelo Scout em `.reversa/context/surface.json`:

- [x] **Archaeologist** — Análise do módulo `auth-access-tenant` ✅
- [x] **Archaeologist** — Análise do módulo `schedule-public-booking` ✅
- [x] **Archaeologist** — Análise do módulo `comandas-checkout-pdv` ✅
- [x] **Archaeologist** — Análise do módulo `finance-cash-closing` ✅
- [x] **Archaeologist** — Análise do módulo `commissions-payroll-goals` ✅
- [x] **Archaeologist** — Análise do módulo `clients-crm-club-loyalty` ✅
- [x] **Archaeologist** — Análise do módulo `catalog-stock-kiosk` ✅
- [x] **Archaeologist** — Análise do módulo `bi-performance-ai-intelligence` ✅
- [x] **Archaeologist** — Análise do módulo `events-outbox-observability` ✅
- [x] **Archaeologist** — Análise do módulo `platform-billing-superadmin` ✅
- [x] **Archaeologist** — Análise do módulo `public-api-webhooks-ecosystem` ✅
- [x] **Archaeologist** — Análise do módulo `frontend-shell-design-system` ✅

## Fase 3: Interpretação 🧠

- [x] **Detetive** — Arqueologia Git e ADRs retroativos ✅
- [x] **Detetive** — Regras de negócio implícitas e máquinas de estado ✅
- [x] **Detetive** — Matriz de permissões (RBAC/ACL) ✅
- [x] **Arquiteto** — Diagramas C4 (Contexto, Containers, Componentes) ✅
- [x] **Arquiteto** — ERD completo e integrações externas ✅
- [x] **Arquiteto** — Spec Impact Matrix ✅

## Fase 4: Geração 📝

- [ ] **Redator** — Specs SDD por componente
- [ ] **Redator** — OpenAPI (se aplicável)
- [ ] **Redator** — User Stories (se aplicável)
- [ ] **Redator** — Code/Spec Matrix

## Fase 5: Revisão ✅

- [ ] **Revisor** — Revisão cruzada de specs
- [ ] **Revisor** — Resolução de lacunas com o usuário
- [ ] **Revisor** — Relatório de confiança final

---

## Agentes Independentes

> Execute estes agentes quando os recursos estiverem disponíveis — podem rodar em qualquer fase.

- [ ] **Visor** — Análise de interface via screenshots
- [ ] **Data Master** — Análise completa do banco de dados
- [ ] **Design System** — Extração de tokens de design
- [ ] **Tracer** — Análise dinâmica (requer sistema acessível)

---

## Próximo passo

Após o Time de Descoberta concluir e o `_reversa_sdd/` estar populado, você pode disparar um dos fluxos seguintes:

- `/reversa-migrate`: orquestrador do **Time de Migração** (Paradigm Advisor → Curator → Strategist → Designer → Screen Translator → Inspector). Gera as specs do sistema novo. Saída em `_reversa_sdd/migration/` e `_reversa_sdd/screens/`.
- `/reversa-reconstructor`: gera plano bottom-up para reimplementar o software a partir das specs do legado (uma tarefa por sessão).
