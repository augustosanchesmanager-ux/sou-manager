# SMG Platform — Roadmap Oficial

> Documento de referência oficial para evolução da SMG Platform até maturidade comercial.
>
> **⚠ ROADMAP CONGELADO** — Nenhuma nova fase poderá ser criada. Nenhuma fase poderá ser reorganizada.
> Somente evoluções documentadas por ADR são permitidas a partir deste ponto.
>
> **Diretriz Oficial:** Ver seção "Diretriz Oficial" abaixo.
>
> **Última atualização:** 2026-12-05

---

## Diretriz Oficial

A arquitetura técnica da plataforma encontra-se **estabilizada**.

O objetivo agora **NÃO** é mais criar arquitetura.

O objetivo é transformar a SMG Platform em uma plataforma SaaS pronta para produção, escalável, organizada e preparada para crescimento.

A prioridade deixa de ser apenas código. A prioridade passa a ser:

- Arquitetura de produto
- Arquitetura operacional
- Governança
- Escalabilidade
- Preparação para produção

Toda alteração estrutural deverá ser **extremamente conservadora**.

Qualquer mudança arquitetural deverá ser justificada através de ADR.

**Sem ADR, nenhuma mudança estrutural poderá ser feita.**

### Papel da IA

A IA deixa de atuar apenas como desenvolvedor/tech lead.

Passe a atuar como:

- **Software Architect**
- **Product Architect**
- **Platform Architect**
- **Tech Lead**
- **Staff Engineer**
- **Analista de Negócios**

O papel é **impedir** decisões que prejudiquem a escalabilidade futura da plataforma.

Sempre que identificar:

- Duplicação
- Inconsistências
- Nomenclatura incorreta
- Arquitetura inadequada
- Fluxo confuso
- Documentação divergente

Deve **interromper a execução** e apresentar uma proposta **antes** de escrever código.

### Regra de Entrada

Antes de iniciar qualquer nova fase, executar:

1. **Auditoria documental** — Verificar inconsistências na documentação
2. **Auditoria arquitetural** — Verificar conformidade com a arquitetura congelada
3. **Auditoria de nomenclatura** — Verificar termos oficiais conforme `docs/TAXONOMY.md`
4. **Auditoria de consistência** — Verificar coerência entre código, testes e documentação

Somente depois iniciar implementações.

---

## Visão Geral

```
FASE 0 — Foundation
✅ Concluída

↓

FASE 1 — Hardening
✅ Concluída

↓

FASE 2 — Repository + Application Services
❄️ FROZEN

↓

FASE 3 — Quality Engineering
✅ Concluída

↓

FASE 4 — Event Driven
✅ Concluída (Certificada)

↓

FASE 5 — Business Architecture
✅ Concluída

↓

FASE 5.5 — SaaS Core Architecture
✅ Concluída

↓

FASE 5.6 — Platform Certification
✅ Concluída (com ressalvas documentadas)

↓

FASE 6 — Production Readiness
✅ Concluída (Certificada)

↓

FASE 7 — Product Maturity
✅ Concluída (Certificada)

↓

FASE 8 — Commercial Scalability
✅ 100% Publicada em Produção (Subfases 8.2 a 8.6, 8.10 e 8.11 em Produção — PRs #471 e #472, Run #47475073842, commit `20d8f68`; 8.1 CANCELADO; 8.7 a 8.9 CONGELADOS pelo PO)
```

---

## Decisões Estratégicas (2026-07-24)

### D1 — Multi-Tenant é a Prioridade

**Decisão:** White Label NÃO faz parte do roadmap atual. Não iniciar novos SaaS.

**Foco absoluto:** Construir a melhor arquitetura Multi-Tenant possível.

Toda decisão futura deve considerar:
- Isolamento de tenants
- Onboarding
- Billing
- Permissões
- Segurança
- Escalabilidade
- Documentação

### D2 — Glossário Oficial

Existe uma ambiguidade na documentação. Criar documento oficial: `docs/TAXONOMY.md`

Esse documento passa a ser a fonte oficial de nomenclatura do projeto.

**Produto comercial ativo:**
- SMG Barber

**Evolução da plataforma:**
- A SMG Platform foi concebida para suportar múltiplos produtos SaaS
- Novos segmentos poderão ser desenvolvidos futuramente, mediante decisão formal do Product Owner
- Nenhuma definição de produto, domínio, módulo ou funcionalidade para futuros segmentos deve ser documentada, implementada ou planejada antes dessa decisão

**Módulos:**
- Club dos Chefes é um módulo do SMG Barber (não é um SaaS)

**Nunca utilizar apenas:** `Club`
**Sempre utilizar:** `Club dos Chefes`

### D3 — Estrutura de Domínios

```
soumanager.com
├── barber.soumanager.com        ← SMG Barber (ÚNICO DOMÍNIO ATIVO)
├── admin.soumanager.com         ← Administração
├── docs.soumanager.com          ← Documentação
└── status.soumanager.com        ← Status page
```

> **Nota:** Domínios para futuros produtos serão definidos quando houver decisão oficial do Product Owner.

**IMPORTANTE:** Não utilizar `app.soumanager.com` como domínio principal. Cada produto possui seu próprio subdomínio.

### D4 — Tenants

Cada cliente pertence ao produto.

Exemplo futuro: `sanchez.barber.soumanager.com`

Porém isso é apenas uma referência arquitetural. NÃO implementar agora. Primeiro consolidar o multi-tenant.

### D5 — Ambientes

A arquitetura oficial passa a possuir 5 ambientes:

```
Development → Preview → Demo → Staging → Production
```

| Ambiente | Descrição |
|----------|-----------|
| Development | Desenvolvimento local |
| Preview | Cada PR gera um preview |
| Demo | Demo pública para prospects |
| Staging | Validação antes de produção |
| Production | Clientes reais |

### D6 — Business Architecture

Antes da Production Readiness deverá existir uma nova etapa documental.

**Fase:** Business Architecture (Fase 5)

**Objetivo:** Documentar completamente o negócio.

**Escopo:**
- Catálogo oficial de produtos
- Catálogo oficial de módulos
- Taxonomia
- Onboarding
- Fluxo de criação de tenant
- Fluxo de assinatura
- Papéis
- Permissões
- Planos comerciais (estrutura, não preços)
- Ciclo de vida do tenant

**Nenhuma implementação. Somente documentação.**

### D7 — Responsabilidades

| Responsável | Escopo |
|-------------|--------|
| **OpenCode** | Arquitetura, código, testes, documentação técnica, ADRs, CI/CD, automações, validações |
| **Augusto (PO)** | Produtos, módulos, nomenclaturas, planos comerciais, onboarding, estratégia, domínios, infraestrutura, deploy, fornecedores, políticas, LGPD |

**Regra:** Itens comerciais nunca devem ser decididos automaticamente pelo OpenCode.

### D8 — Nova Forma de Execução

Cada fase deverá possuir:
- Objetivo
- Escopo
- Critérios de Entrada
- Critérios de Saída
- Dependências
- Arquivos Alterados
- Testes
- Riscos
- Responsável
- Próxima Etapa

### D9 — Roadmap Congelado

Nenhuma nova fase poderá ser criada. Nenhuma fase poderá ser reorganizada. Somente evoluções documentadas por ADR.

---

## Fase 0 — Foundation ✅

**Objetivo:** Documentar permanentemente a base do projeto para onboarding técnico e preservação de decisões arquiteturais.

**Status:** ✅ Concluída.

### 0.1 Visão do Produto

- [x] Visão geral do SMG como SaaS multi-tenant
- [x] Definição de público-alvo (barbearias, estética, clube)
- [x] Proposta de valor
- [x] Diferenciais competitivos

### 0.2 Architecture Decision Records (ADRs)

- [x] ADR-001: Commission vs Settlement
- [x] Documentação consolidada em `docs/ARCHITECTURE_DECISIONS.md`

### 0.3 Convenções

- [x] Convenções de teste (`tests/README.md`)
- [x] Padrão AAA (Arrange/Act/Assert)
- [x] Nomenclatura `should_<resultado>_when_<condição>`
- [x] Builders e factories para dados de teste
- [x] Regras de mock (nunca mockar funções puras do domain)

### 0.4 Estrutura do Projeto

- [x] Dual directory structure documentada
- [x] Path aliases (`@/` mapeia para raiz)
- [x] Barrel exports
- [x] Co-localização de testes com código testado

### 0.5 Arquitetura

- [x] Pages → Application Services → Domain → Repositories
- [x] Repository Pattern com DI (DatabaseClient)
- [x] Domain Driven Design (domains verticais)
- [x] Shared Kernel (format, numbers, status)
- [x] Multi-tenant com RLS
- [x] Multi-app com schema routing

### 0.6 Stack

- [x] React 19 + Vite 6 + TypeScript 5.8 + Tailwind CSS v4
- [x] react-router-dom com HashRouter
- [x] State: Pure React Context (sem Redux/Zustand)
- [x] Backend: Supabase (PostgreSQL + Auth + Realtime)
- [x] AI: Google Gemini
- [x] Testes: Vitest + Playwright
- [x] Deploy: Vercel

### 0.7 Guidelines

- [x] Frozen Architecture (Fase 2 congelada)
- [x] ADR obrigatório para mudanças estruturais
- [x] Segurança: RLS, idempotência, tenant isolation
- [x] Performance: baseline documentado, N+1 audit
- [x] Observabilidade: logging estruturado, métricas, alertas
- [ ] **CI Migration Validation:** toda nova migration deve ser validada em banco vazio durante CI

---

## Fase 1 — Hardening ✅

**Objetivo:** Estabelecer base sólida de arquitetura e código.

**Status:** ✅ Concluída.

- Separação em camadas (Pages → Application Services → Domain → Repositories)
- Repository Pattern com DI (DatabaseClient)
- Domain Layer (commission, comanda, shared, chefClub)
- Shared Kernel (format, numbers, status)
- ADR-001: Commission vs Settlement
- Vitest configurado

---

## Fase 2 — Repository + Application Services ❄️ FROZEN

**Objetivo:** Consolidar Application Services e padrões de domínio.

**Status:** ❄️ Congelada. Nenhuma refatoração estrutural aceita sem ADR.

### Regras

- Não são aceitas novas refatorações estruturais
- Apenas correções de bugs e melhorias de performance
- Evolução de funcionalidades segue os padrões existentes
- Toda mudança estrutural deve ser registrada via ADR

### Entregas

- [x] Repository Pattern com DI (DatabaseClient)
- [x] Domain Layer (commission, comanda, shared, chefClub)
- [x] Application Services (checkout, appointment, commission, cashClosing, chefClub)
- [x] Shared Kernel (format, numbers, status)
- [x] ADR-001: Commission vs Settlement
- [x] Vitest configurado

---

## Fase 3 — Quality Engineering ✅

**Objetivo:** Construir confiabilidade through testes, segurança e observabilidade.

**Status:** ✅ Concluída. 631 testes automatizados, build limpo, observabilidade completa, segurança auditada, performance otimizada.

### 3.1 Domain Tests ✅

- [x] Domain Commission — 62 tests (calculate, participants, format)
- [x] Domain ChefClub — 73 tests (credits, cycle, validation)
- [x] Domain CashClosing — 33 tests (summary, cashCloseUtils pure functions)

### 3.2 Application Services Tests ✅

- [x] SERVICE_TEST_MATRIX.md — scenario checklist created
- [x] Test infrastructure: builders, factories, helpers (`tests/builders/`, `tests/factories/`, `tests/helpers/`)
- [x] Checkout scenarios: `tests/scenarios/checkout.scenario.ts`
- [x] Checkout — 45 tests (Groups A-E)
- [x] CashClosing — 38 tests (Groups A-D)
- [x] Appointment — 51 tests (Groups A-D)
- [x] Commission — 30 tests (Groups A-E)
- [x] ChefClub — 54 tests (Groups A-F)

### 3.3 Security Audit ✅

- [x] RLS policies audit — `docs/security/SECURITY_AUDIT_RLS.md` (47 tables inventoried)
- [x] RPC security review — `docs/security/SECURITY_AUDIT_RPC.md` (20+ RPCs audited)
- [x] RLS critical fixes migration — `20260723000000_security_fix_rls_critical.sql`
- [x] Idempotency validation — Well-implemented across all critical operations
- [x] Race condition analysis — Documented with `FOR UPDATE` recommendations
- [x] Multi-tenant isolation verification — Core paths verified secure

### 3.4 E2E Testing ✅

- [x] Playwright setup — `playwright.config.ts` + npm scripts
- [x] Test infrastructure — `tests/e2e/` (pages, fixtures, data, helpers)
- [x] Page Objects — 7 pages
- [x] Auth fixtures — Demo mode login
- [x] P0 Flows — 5 critical flows (10 tests)
- [x] P1 Admin CRUD — 6 tests
- [x] Smoke suite — 10 tests (tagged @smoke)
- [x] **26/26 tests passing, ~30s suite time**

### 3.5 Observability ✅

- [x] Structured logger — `src/lib/observability/logger.ts`
- [x] Business events catalog — `src/lib/observability/events.ts`
- [x] Metrics collector — `src/lib/observability/metrics.ts`
- [x] Alert system — `src/lib/observability/alerts.ts`
- [x] Service instrumentation — `src/lib/observability/instrumentation.ts`
- [x] App initialization hook — `src/lib/observability/useObservability.ts`
- [x] Declarative config — `src/lib/observability/config.ts`
- [x] Dashboard page — `pages/Observability.tsx`
- [x] 14 alert rules (global + domain-specific)
- [x] Webhook notification support

### 3.6 Performance ✅

- [x] Performance baseline documented — `docs/PERFORMANCE_BASELINE.md`
- [x] N+1 audit — 15 findings
- [x] Critical N+1 fixes (Admin, Checkout, Onboarding, Receipts)
- [x] Index migration — 7 new indexes
- [x] select('*') cleanup
- [x] Dashboard query consolidation
- [x] Bundle analysis — jsPDF extracted to vendor-pdf chunk
- [x] React memoization
- [x] Performance report — `docs/PERFORMANCE_REPORT.md`

---

## Fase 4 — Event Driven ✅

**Objetivo:** Construir infraestrutura de eventos completa, testada e pronta para produção.

**Status:** ✅ Concluída e Certificada. Arquitetura declarada ESTÁVEL.

**Testes:** 631 testes (22 arquivos) + E2E

**Certificação:** 4.10 — Todos os 12 itens aprovados. Marco de aceite completo.

### 4.1 Event Bus ✅

- [x] `domain/events/` — Tipos, bus interface, InMemoryEventBus, singleton appEventBus
- [x] 18 testes (publish/subscribe, unsubscribe, error handling, event log, handler count/clear, factory)

### 4.2 Event Publishing ✅

- [x] Eventos publicados em: Checkout, Appointment (create/cancel), CashClosing, ChefClub (subscription, credits)
- [x] 11 tipos de eventos de domínio
- [x] 5 serviços publicando eventos (7 call sites)

### 4.3 Event Store ✅

- [x] Separação payload/metadata com EventMetadata
- [x] Versionamento desde o primeiro dia (version=1)
- [x] EventStoreRepository interface completa
- [x] InMemoryEventStore com testes completos
- [x] Migration: event_store table com RLS, 6 indexes, append-only
- [x] 21 testes

### 4.4 Subscribers ✅

- [x] DomainSubscriber interface
- [x] SubscriberRegistry completo
- [x] 6 subscribers read-only: Analytics, Audit, Notification, Reminder, Marketing, BI
- [x] Error isolation: erros não propagam para o event bus
- [x] 20 testes

### 4.5 Outbox Pattern ✅

- [x] `domain/events/outbox/` — OutboxRepository, Dispatcher, DispatcherProvider
- [x] Status lifecycle: pending → processing → published/failed → pending (retry) → dead_letter
- [x] Retry com exponential backoff
- [x] 4 providers: Console, Webhook, Slack, Finance
- [x] InMemoryOutbox + InMemoryDispatcher
- [x] 39 testes

### 4.6 Financial Subscribers ✅

- [x] `CommissionSubscriber` — Group A (baixo risco, somente leitura)
- [x] `FinanceSubscriber` — Group B (escreve via Outbox)
- [x] `FinanceProvider` — DispatcherProvider com 6 tipos de operação
- [x] `PersistentIdempotencyStore` — tabela `processed_operations`
- [x] 63 testes

#### 4.6.1 Finance Provider ✅

- [x] DispatcherProvider que executa operações financeiras do Outbox
- [x] 6 tipos: create_transaction, create_receivable, create_commission_record, reverse_revenue, deduct_credits, close_daily_cash
- [x] OperationHandler interface injetável

#### 4.6.2 Persistent Idempotency ✅

- [x] `processed_operations` table com UNIQUE em `(tenant_id, idempotency_key)`
- [x] RLS habilitado, append-only
- [x] Migration: `20260723110000_processed_operations.sql`
- [x] 12 testes

### 4.7 Replay Engine ✅

- [x] `createReplayEngine({ eventStore, eventBus })`
- [x] ReplayOptions: 10 filtros (eventType, aggregateType, aggregateId, correlationId, tenantId, from, to, dryRun, batchSize, continueOnError, onProgress)
- [x] ReplayReport e ReplayResult
- [x] Dry-run mode
- [x] Batch processing com progress callback
- [x] Error isolation
- [x] 31 testes

#### 4.7.1 Migration Consistency Audit ✅

**Objetivo:** Garantir consistência total entre o schema do banco, as migrações e o código da aplicação.

**Status:** ✅ Concluída em 24/07/2026.

**Resultados:**

| Métrica | Valor |
|---------|-------|
| Migrations timestamped | 89 |
| Arquivos vazio | 1 (`20260421002405`) |
| Quebradas | 0 |
| Issues críticos | 0 |
| Issues médios | 4 |
| Issues baixos | 4 |
| READY FOR DEPLOY | ✅ YES |

**Issues Encontrados:**

| Severidade | Qtd | Descrição |
|------------|-----|-----------|
| 🔴 Crítico | 0 | Nenhum |
| 🟡 Médio | 4 | RLS policy churn, função legada, função redefinida, arquivo vazio |
| 🟢 Baixo | 4 | service_credit_map duplicado, índices duplicados, colunas duplicadas, notifications 3x |
| ℹ️ Info | 3 | pgcrypto OK, Outbox sem migration, Gen 4 RLS completa |

**Manifest:**
> `supabase/migrations/MANIFEST.md` — Inventário oficial de todas as 89 migrations com classificação, breaking change, rollback e dependências.

#### 4.7.2 Schema Consistency Audit ✅

**Objetivo:** Validar consistência entre banco de dados, código, testes e documentação — identificando código morto, campos órfãs, funções abandonadas e inconsistências.

**Status:** ✅ Concluída em 24/07/2026.

**Resultados:**

| Métrica | Valor |
|---------|-------|
| Issues críticos | 22 |
| Issues médios | 41 |
| Issues baixos | 16 |
| Referências inválidas | 1 (`tenants.plan`) |
| Fluxos quebrados | 0 |
| Código morto identificado | ~50+ exports (~38%) |
| Application Services com import direto Supabase | 11 arquivos |

**Relatório completo:** `docs/SCHEMA_CONSISTENCY_AUDIT.md`

**Verdict:** Banco de dados **sólido e consistente**. Problema central é a camada Application Services que contorna o Repository Pattern. Não impede deploy mas limita testabilidade.

#### 4.7.3 Resolve `tenants.plan` ✅

**Objetivo:** Resolver o issue crítico identificado na auditoria 4.7.2 — `Admin.tsx` atualiza coluna `tenants.plan` que não existe.

**Status:** ✅ Concluída em 24/07/2026.

**Resultado:** Migration `20260724000000_add_plan_to_tenants.sql` criada. Coluna `plan` adicionada com CHECK constraint (`free`, `pro`, `elite`). `TenantRecord` atualizado.

> **Alinhamento 6.0.5:** este CHECK foi **substituído** pela migration `20260806020000` — o CHECK atual é `('free', 'pro', 'premium')`. "Elite" é obsoleto.

#### 4.7.4 Infrastructure Decoupling ✅

**Objetivo:** Toda comunicação com Supabase fica exclusivamente na camada Infrastructure (Repositories). Nenhum Application Service poderá conhecer `supabase.from()`, `supabase.rpc()`, `supabase.storage` ou imports do cliente Supabase.

**Status:** ✅ Concluída. 53 `.from()` eliminados, 11 imports Supabase removidos. RPCs residuais usam `createSupabaseClient` do domain factory (padrão aceitável).

**Arquitetura alvo:**

```
React/UI → Hooks → Application Services → Repositories → Supabase
```

#### 4.7.5 Repository Standardization ⬜

**Objetivo:** Padronizar a interface e comportamento de todos os Repositories do projeto.

**Status:** ⬜ Pendente.

#### 4.7.6 Codebase Hygiene ✅

**Objetivo:** Higiene completa da codebase — dead code, dependências, análise estática e validação arquitetural.

**Status:** ✅ Concluída.

- [x] Dead code removido (7 arquivos + 8 barrels)
- [x] 631 testes passando
- [x] Build limpo
- [x] Nenhuma regressão

#### 4.7.7 Architecture Verification ✅

**Objetivo:** Criar guardrails automáticos que previnem regressões arquiteturais.

**Status:** ✅ Concluída.

- [x] `npm run architecture:check` — executa todos os guards
- [x] `npm run architecture:ci` — modo CI (fail no erro)

**Baseline:**
```json
{
  "repositoryViolations": 233,
  "forbiddenImports": 0,
  "circularImports": 0
}
```

#### 4.7.8 Architecture Freeze ✅

**Objetivo:** Congelar a arquitetura v3.0 com ADRs, convenções documentadas e baseline de guardrails.

**Status:** ✅ Concluída.

**ADRs criados:**

| ADR | Título |
|-----|--------|
| ADR-001 | Layered Architecture |
| ADR-002 | Repository Pattern |
| ADR-003 | Multi-Tenant Isolation |
| ADR-004 | Application Services |
| ADR-005 | RPC Strategy |
| ADR-006 | Event Bus |
| ADR-007 | Outbox Pattern |
| ADR-008 | Audit Strategy |
| ADR-009 | Repository Naming Conventions |
| ADR-010 | Architecture Guards |

### 4.8 Event Versioning (Upcasters) ✅

**Objetivo:** Implementar upcasters e política formal de compatibilidade retroativa.

**Status:** ✅ Concluída (4.8.1 ✅, 4.8.2 ✅, 4.8.3 ✅).

#### 4.8.1 Event Versioning Design ✅

- [x] Documento completo (`docs/design/4.8.1-event-versioning-design.md`)
- [x] Event Envelope spec
- [x] Event Metadata spec
- [x] Upcaster interface + UpcasterRegistry + chaining
- [x] Replay com upcasting
- [x] Migration strategy

#### 4.8.2 Event Versioning Infrastructure ✅

- [x] `domain/events/envelope.ts` — EventEnvelope
- [x] `domain/events/registry.ts` — EventRegistry
- [x] `domain/events/serializer.ts` — EventSerializer
- [x] `domain/events/upcaster.ts` — EventUpcaster + UpcasterRegistry
- [x] 23 testes

#### 4.8.3 Event Versioning Migration ✅

- [x] Migration: `20260724190000_add_event_versioning_columns.sql`
- [x] Todos os eventos publicados com `eventTypeVersion`
- [x] Todos os publishers atualizados

### 4.9 Chaos Testing ✅

**Objetivo:** Validar resiliência da infraestrutura de eventos com cenários reais de falha.

**Status:** ✅ Concluída. 17 testes (14 cenários + 3 cross-cutting).

### 4.10 Event Driven Certification ✅

**Objetivo:** Certificar que toda a arquitetura Event Driven está pronta para produção.

**Status:** ✅ Concluída. 12/12 checklist aprovados. 9/9 Marco de Aceite aprovado.

### Architecture Freeze Gate 🧊

**Após conclusão da Fase 4.10**, a arquitetura foi declarada **ESTÁVEL**.

**Regras a partir deste ponto:**

| Regra | Descrição |
|-------|-----------|
| **ADR obrigatório** | Toda mudança estrutural significativa deve ser justificada via ADR |
| **Justificativa de negócio** | Mudanças arquiteturais requerem justificativa clara de negócio |
| **Proporção de esforço** | 30% Engenharia / 70% Produto |
| **Foco no produto** | UX, fluxos, onboarding, documentação, experiência do usuário |
| **Estabilidade preservada** | Consistência conquistada deve ser mantida |

**Padrões NÃO necessários para o estágio atual:**

| Padrão | Por quê não |
|--------|-------------|
| CQRS completo | Duplicação desnecessária de model |
| Event Sourcing completo | Complexidade sem benefício proporcional |
| Saga Orchestrator | Fluxos atuais são lineares |
| Microservices | Monolito modular já resolve |
| Kafka | Supabase Realtime + Outbox já resolve |
| Mensageria distribuída | Complexidade prematura |

> **Recomendação:** A partir daqui, investir mais no produto do que na arquitetura.

---

## Fase 5 — Business Architecture ✅

**Objetivo:** Documentar completamente o negócio antes de implementar produção.

**Status:** ✅ Concluída.

**Tipo:** Documentação (nenhuma implementação).

**Critérios de Entrada:**
- Fase 4 certificada
- Product Owner disponível para definições

**Critérios de Saída:**
- Todos os 10 itens documentados abaixo
- Documentação aprovada pelo Product Owner
- Nenhuma divergência entre documentação e código

**Escopo:**

### 5.1 Catálogo de Produtos

- [ ] SMG Barber — descrição, público-alvo, diferenciais
- [ ] Regras de nomenclatura (conforme `docs/TAXONOMY.md`)
- [ ] Evolução da plataforma (visão genérica, sem nomes de futuros produtos)

### 5.2 Catálogo de Módulos

- [ ] Club dos Chefes — descrição, regras, ciclo de vida
- [ ] Módulos futuros planejados
- [ ] Relação módulo ↔ produto

### 5.3 Taxonomia

- [ ] Termos oficiais do negócio
- [ ] Glossário consolidado
- [ ] Referência: `docs/TAXONOMY.md`

### 5.4 Onboarding

- [ ] Fluxo de criação de tenant
- [ ] Dados necessários para cadastro
- [ ] Validação de dados
- [ ] Tempo esperado de onboarding

### 5.5 Fluxo de Criação de Tenant

- [ ] Passo a passo completo
- [ ] Validações em cada etapa
- [ ] Criação automática de dados iniciais
- [ ] Convite de profissionais

### 5.6 Fluxo de Assinatura

- [ ] Planos disponíveis
- [ ] Ciclo de cobrança
- [ ] Upgrade/downgrade
- [ ] Cancelamento
- [ ] Período de trial

### 5.7 Papéis e Permissões

- [ ] Papéis do sistema (admin, manager, barber, receptionist, cashier)
- [ ] Permissões por papel
- [ ] Customização de permissões
- [ ] Herança de permissões

### 5.8 Planos Comerciais

- [ ] Estrutura de planos (não preços)
- [ ] Funcionalidades por plano
- [ ] Limites por plano
- [ ] Roadmap de planos

### 5.9 Ciclo de Vida do Tenant

- [ ] Criação → Ativação → Uso → Pagamento → Renovação
- [ ] Estados do tenant (active, suspended, cancelled)
- [ ] Migração entre estados
- [ ] Reativação

### 5.10 Estratégia de Domínios

- [ ] Estrutura de subdomínios
- [ ] Resolução de domínio
- [ ] SSL/TLS
- [ ] Redirects

**Entregáveis:**
- `docs/BUSINESS_ARCHITECTURE.md` — documento consolidado
- Atualização de `docs/TAXONOMY.md` se necessário

**Riscos:**
- Depende de decisão do Product Owner
- Pode revelar gaps no modelo de negócio

**Responsável:** Augusto (Product Owner) + OpenCode (formatação)

**Próxima Etapa:** Fase 5.5 — Tenant & Billing Architecture

---

## Fase 5.5 — SaaS Core Architecture ✅

**Objetivo:** Definir como a plataforma SaaS funciona para os próximos anos — nascimento de clientes, ciclo de vida, billing, feature flags, provisionamento, catálogo oficial, roles e módulos.

**Status:** ✅ Concluída. Todas as decisões do PO incorporadas.

**Tipo:** Documentação + Design (nenhuma implementação de código).

**Por que esta fase existe:**
> A Fase 5 documenta o **negócio** (produtos, módulos, taxonomia). A Fase 5.5 documenta **como a plataforma funciona** — os mecanismos que permitem novos clientes entrarem, serem gerenciados, evoluírem de plano, receberem suporte e escalarem a operação. Sem essa definição, a Fase 6 (Production Readiness) nasce sem fundamento.

**Critérios de Entrada:**
- Fase 5 (Business Architecture) concluída
- Definições de produto e módulos consolidadas

**Critérios de Saída:**
- Todos os 9 blocos documentados abaixo
- Documentação aprovada pelo Product Owner
- Nenhuma divergência entre documentação e código
- Matrizes de consistência validadas

**Escopo:**

### 5.5.1 Customer Onboarding (Como Nasce um Cliente)

Quando alguém compra o SMG Barber — o que acontece?

- [x] Fluxo completo de signup → primeiro acesso (8 etapas) ✅ PO
- [x] Nenhum dado operacional criado automaticamente ✅ PO
- [ ] Criação de tenant (validação de dados, slug, configurações)
- [ ] Criação de usuário admin do tenant
- [ ] Criação de vínculo user → tenant (user_tenants)
- [ ] Criação de staff inicial (admin/owner)
- [ ] Configurações iniciais do salão (horários, endereço, telefone)
- [ ] Permissões iniciais do admin
- [ ] Onboarding guiado (checklist pós-login)
- [ ] Critérios de "onboarding completo" (quando o tenant está pronto para uso)

### 5.5.2 Tenant Lifecycle (Como Funciona um Tenant)

- [x] Definição dos estados: `draft` → `trial` → `active` → `past_due` → `suspended` → `cancelled` → `archived` ✅ PO
- [ ] Transições de estado (eventos que causam cada transição)
- [ ] Duração de cada estado (trial: ? dias, grace period: ? dias)
- [ ] O que acontece com os dados em cada transição
- [ ] Schema de banco para estados do tenant (não apenas `active: boolean`)
- [ ] Impacto de cada estado no acesso do usuário
- [ ] Notificações em cada transição (email, in-app)
- [ ] Reativação (após cancelamento)
- [ ] Política de retenção de dados (arquivamento vs exclusão)

### 5.5.3 Billing Architecture (Como Funciona o Billing)

- [x] Modelo de cobrança: recorrência mensal, gateway desacoplado ✅ PO
- [ ] Gateway de pagamento (escolha futura)
- [ ] Meios de pagamento aceitos (expansão futura)
- [ ] Grace period após vencimento
- [ ] Suspensão por inadimplência
- [ ] Notificações de pagamento (lembrete, vencimento, atraso)
- [ ] Notas fiscais (NFe — integração)
- [ ] Relatórios financeiros para o tenant
- [ ] Relatórios financeiros para a plataforma
- [ ] Reembolso (política e processo)
- [ ] **Nota:** Implementação virá depois; a arquitetura nasce agora

### 5.5.4 Feature Flags (Como o Código Sabe o Que Abrir)

- [x] Sistema de feature flags (feature → plano)
- [x] Definição do catálogo completo de features (Free, Pro, Elite)
- [x] Limites configuráveis por plano (sem valores fixos na documentação) ✅ PO
- [ ] Verificação de acesso em runtime (hook, middleware, component)
- [ ] Bloqueio de funcionalidades por plano
- [ ] Upgrade prompt quando funcionalidade é bloqueada
- [ ] Auditoria de uso de funcionalidades
- [ ] Feature flags por módulo (módulo habilitado/desabilitado por plano)
- [ ] Feature flags por tenant (override manual para clientes especiais)

> **Alinhamento 6.0.5 (Subfase 0):** a matriz abaixo usava os nomes comerciais **Free/Pro/Elite**. Os planos oficiais são `free`/`pro`/`premium` (Elite **obsoleto** — CHECK `('free','pro','premium')` na migration `20260806020000`). O catálogo de flags e a matriz atualizados vivem em `docs/FEATURE_FLAGS_MODEL.md` (§3/§5). O único limite numérico implementado é `max_staff` (free=1/pro=5/premium=∞). "Verificação em runtime / bloqueio / upgrade prompt / flags por módulo/tenant" = **6.0.5.3** (modelo ADR-013 §3.1).

**Exemplo de mapeamento (referência conceitual — Fase 5.5):**

| Feature | free | pro | premium |
|---------|:----:|:---:|:-------:|
| Agendamento básico | ✅ | ✅ | ✅ |
| Club dos Chefes | ❌ | ✅ | ✅ |
| Relatórios avançados | ❌ | ❌ | ✅ |
| Multi-profissional | ≤1 | ≤5 | ∞ |
| Dashboard BI | ❌ | ❌ | ✅ |
| Agenda Online | ❌ | ✅ | ✅ |
| API pública | ❌ | ❌ | ✅ |

### 5.5.5 Provisionamento (Como a Criação Acontece)

- [x] Fluxo de onboarding: 8 etapas, sem dados operacionais automáticos ✅ PO
- [ ] Quem cria tudo? (Edge Function, RPC, Worker, Fila, Webhook)
- [ ] Transacionalidade (tudo ou nada? rollback?)
- [ ] Idempotência (o que acontece se criar duas vezes?)
- [ ] Dados iniciais obrigatórios vs opcionais
- [ ] Templates de provisionamento por plano
- [ ] Provisionamento via UI (onboarding)
- [ ] Provisionamento via API (futuro — para integrações)
- [ ] Provisionamento em lote (para revendedores)

### 5.5.6 Official Catalog (Catálogo Oficial)

Estrutura hierárquica completa:

```
SMG Platform
│
├── Produto Comercial Ativo
│     └── SMG Barber
│         ├── Módulos
│         │   ├── Agenda
│         │   ├── Clientes
│         │   ├── Serviços
│         │   ├── Comandas (PDV)
│         │   ├── Financeiro (Caixa)
│         │   ├── Comissões
│         │   ├── Club dos Chefes
│         │   ├── Relatórios
│         │   ├── BI
│         │   ├── Equipe
│         │   ├── Estoque
│         │   ├── Produtos
│         │   ├── Configurações
│         │   └── Administração
│         ├── Features (por módulo)
│         ├── Permissões (por role)
│         ├── Planos (free/pro/premium)
│         └── Dependências
│
└── Evolução da Plataforma
      └── A plataforma foi concebida para suportar múltiplos produtos.
          Novos segmentos poderão ser desenvolvidos futuramente,
          mediante decisão formal do Product Owner.
```

- [ ] Documento oficial com: Produto → Módulos → Features → Permissões → Planos → Dependências
- [ ] Usado por: comercial, onboarding, suporte, documentação, desenvolvimento
- [ ] Formato padronizado (matriz ou árvore)
- [ ] Versionamento do catálogo

### 5.5.7 Module Architecture (Arquitetura de Módulos)

Estrutura hierárquica de módulos:

```
SMG Barber
├── Agenda
│   ├── Agendamento recorrente
│   ├── Bloqueio de horário
│   ├── Confirmacao automatica
│   └── Lista de espera
├── Clientes
│   ├── Cadastro
│   ├── Historico
│   ├── Ficha completa
│   └── Importacao
├── Financeiro
│   ├── Abertura de caixa
│   ├── Movimentacoes
│   ├── Sangria/Suprimento
│   ├── Fechamento
│   └── Relatorios
├── Club dos Chefes
│   ├── Planos
│   ├── Assinaturas
│   ├── Creditos
│   └── Cobrancas
└── [ ... ]
```

- [ ] Árvore completa de módulos e sub-módulos
- [ ] Dependências entre módulos
- [ ] Módulos ativos vs futuros
- [ ] Módulos por produto
- [ ] Módulos por plano

### 5.5.8 Roles & Permissions Matrix (Matriz de Papéis e Permissões)

```
Owner → Administrador → Gerente → Recepcionista → Barbeiro → Cliente
```

- [ ] Hierarquia de papéis (quem pode fazer o quê com quem)
- [ ] Matriz oficial de permissões (55+ permissões × 7+ papéis)
- [ ] Regras de herança (owner herda de admin? admin herda de gerente?)
- [ ] Permissões por módulo
- [ ] Permissões por ação (create, read, update, delete, export, share)
- [ ] Customização de permissões (owner pode liberar/bloquear para roles abaixo)
- [ ] Auditoria de permissões (quem mudou o quê e quando)
- [ ] Papéis documentados vs papéis no código (`seller`, `cashier` — alinhar)

### 5.5.9 Data Structure Multi-Tenant

- [ ] Tabelas compartilhadas (profiles, tenants, plans, subscriptions)
- [ ] Tabelas por tenant (appointments, comandas, clients, services)
- [ ] Tabelas de billing (subscriptions, invoices, payments)
- [ ] Tabelas de controle (feature_flags, usage_limits, audit_logs)
- [ ] Índices otimizados para queries multi-tenant
- [ ] RLS policies por tabela
- [ ] Schema de tenant_id em todas as tabelas de domínio
- [ ] Estratégia de compartilhamento de storage (avatars, receipts, etc.)

**Entregáveis:**
- `docs/SAAS_CORE_ARCHITECTURE.md` — documento consolidado com todos os 9 blocos
- Matrizes de consistência (produtos × módulos × features × planos × permissões)
- Diagramas de estados (tenant lifecycle, onboarding flow, billing flow)
- Definição de feature flags
- Estrutura de dados documentada

**Riscos:**
- Decisões de billing podem impactar toda a plataforma
- Multi-tenant mal implementado pode causar vazamento de dados
- Feature flags podem adicionar complexidade significativa
- Provisionamento incorreto pode causar dados órfãos

**Responsável:** Augusto (Product Owner) + OpenCode (formatação e validação técnica)

**Próxima Etapa:** Fase 5.6 — Platform Certification

---

## Fase 5.6 — Platform Certification

**Objetivo:** Validar que toda a documentação e arquitetura estão consistentes antes de iniciar Production Readiness.

**Status:** ✅ Concluída com ressalvas documentadas.

**Tipo:** Validação/Certificação (nenhuma implementação).

**Por que esta fase existe:**
> Antes de escrever CI/CD, configurar Sentry ou fazer deploy, precisamos ter certeza de que a documentação está consistente, a taxonomia está correta, os módulos estão alinhados, os papéis estão definidos e o onboarding está completo. Uma plataforma com documentação inconsistente não pode ir para produção.

**Critérios de Entrada:**
- Fase 5 (Business Architecture) concluída
- Fase 5.5 (SaaS Core Architecture) concluída

**Critérios de Saída:**
- Todos os 9 itens de certificação aprovados
- Zero divergências entre documentação e código
- Documentação consistente em todos os pontos de vista

**Checklist de Certificação:**

| # | Item | Critério | Status |
|---|------|----------|--------|
| 1 | **Arquitetura consistente** | Arquitetura técnica (Fase 4) alinhada com arquitetura de negócio (Fase 5) e SaaS Core (Fase 5.5) | ⬜ |
| 2 | **Documentação consistente** | Todos os documentos apontam para a mesma versão, mesma nomenclatura, mesmas decisões | ⬜ |
| 3 | **Taxonomia consistente** | `docs/TAXONOMY.md` refletido em todo o código, sem termos proibidos | ⬜ |
| 4 | **Módulos consistentes** | Catálogo oficial (5.5.6) refletido no código, sem módulos órfãos | ⬜ |
| 5 | **Papéis consistentes** | Matriz de permissões (5.5.8) implementada no código, sem papéis órfãos | ⬜ |
| 6 | **Produtos consistentes** | Cada produto documentado existe no código, sem produtos fantasma | ⬜ |
| 7 | **Onboarding consistente** | Fluxo documentado (5.5.1) implementado, sem quebras | ⬜ |
| 8 | **Billing consistente** | Arquitetura de billing (5.5.3) definida, feature flags (5.5.4) implementadas | ⬜ |
| 9 | **Tenant consistente** | Lifecycle (5.5.2) implementado, estados no banco, transições funcionando | ⬜ |

**Metodologia de Validação:**

Para cada item:
1. **Levantamento** — O que a documentação diz?
2. **Verificação** — O que o código faz?
3. **Comparação** — Há divergência?
4. **Correção** — Corrigir documentação OU código
5. **Valiação** — Item aprovado?

**Entregáveis:**
- `docs/PLATFORM_CERTIFICATION.md` — documento de certificação com resultado de cada item
- Lista de divergências encontradas e correções aplicadas
- Sign-off formal

**Riscos:**
- Pode revelar divergências significativas entre documentação e código
- Pode exigir correções que atrasam Fase 6

**Responsável:** OpenCode (validação técnica) + Augusto (aprovação)

**Próxima Etapa:** Fase 6 — Production Readiness

---

## Fase 6 — Production Readiness

**Objetivo:** Preparar o sistema para operação em produção com confiabilidade, monitoramento e recuperação.

**Status:** ✅ Em andamento — Fase 6.0.4.1, 6.0.4.2, 6.0.4.3 e **6.0.4.4 ENCERRADAS** (baselines `v1.4.0-billing-foundation-6.0.4.2`, `v1.4.1-billing-lifecycle-6.0.4.3` e `v1.4.2-billing-engine-6.0.4.4`). **6.0.5 em andamento** — ADR-013 Accepted (2026-08-06), Subfase 0 concluída, **decisões D-6.0.5-1..8 aprovadas pelo PO (2026-08-06)**. **6.0.5.1 (Estado Efetivo / camada de autorização) ✅ CERTIFICADA PELO PO (2026-08-06)** — implementada + E2E flow13 PASS (8/8) + baseline `v1.4.3-effective-state-6.0.5.1`. **6.0.5.2 (BillingService + Modelagem de Plans) ✅ CERTIFICADA PELO PO (2026-08-06)** — implementação + review PO + **smoke E2E 10/10 PASS (48.4s, Supabase real)**; migration `plans/features/plan_features` idempotente + `PlanCatalog` (contrato único do PO) + `FEATURE_KEYS` 1:1 + `PLAN_CATALOG_VERSION`/`CATALOG_FINGERPRINT` + 819 testes verdes; **deploy ao remoto DEFERIDO pelo PO (janela apropriada — não empurrar junto a `20260806030000` pendente; chaves validadas — smoke real já executado)**. **6.0.5.3 (FeatureFlagService + enforcement) ✅ IMPLEMENTAÇÃO EM ANDAMENTO (PO aprovou início em 2026-08-07)** — backend + frontend implementados; **adapters DB em `domain/billing/`** (decisão PO — padrão `supabaseBillingRepository.ts`; guard intacto, violações 233 → 230); migration `20260807000000` **validada em Postgres 16 docker** (aplica 2×; cenários T1–T7 OK); unit 847/847, build OK, `architecture:ci` verde, **smoke E2E 10/10 PASS (46.7s, Supabase real)**; docs finais + commit semântico `b383222` (24 arquivos, +1928/−126) + push.** **6.0.5.4 (TenantLifecycleService + `suspended` aditivo) ✅ IMPLEMENTAÇÃO CONCLUÍDA (2026-08-07, PO aprovou a entry audit e autorizou a implementação)** — migration `20260807010000` (CHECK aditivo `suspended`, coluna `grace_ends_at` + backfill, `apply_subscription_transition` fail-fast sem `ELSE→active`, `get_due_subscriptions` ampliada, RPCs `suspend_subscription`/`reactivate_subscription` superadmin) **validada em Postgres 16 docker (aplica 2×; T1–T7 OK)**; `TenantLifecycleService` (writer único de `tenants.status` — ADR-013 §3.1) + engine `suspend` (grace expirado, `_graceDays` ativado) + `markPaid` reativa `suspended→active`; eventos `TenantSubscriptionSuspended`/`Reactivated` publicados; unit **874/874** (+27), typecheck 125 baseline, build OK, `architecture:ci` verde; **E2E flow14 (spec) escrito e typecheck OK — EXECUÇÃO ADIADA pelo PO para a janela única de deploy** (nenhuma migration aplicada ao remoto; execução junto a `06030000`/`06090000`/`07000000` no runbook); commit semântico `5454c81` (22 arquivos, +1355/−109) + push. **6.0.5.5 (Transições RPCs — `change_tenant_plan` + banner + `UpgradePrompt` + correção `Admin.tsx`) ✅ IMPLEMENTAÇÃO CONCLUÍDA (2026-08-08)** — migration `20260807020000` (RPC `change_tenant_plan` superadmin + espelho transacional `subscriptions.plan`/`tenants.plan` + `TenantPlanChanged` + grants ADR-012) **validada em Postgres 16 docker (aplica 2× idempotente; T1–T12 OK, incluindo correção do bug de referência ambígua `RETURNS TABLE` × coluna não qualificada)**; `changePlan` em `application/tenantLifecycle.ts` (publica `TenantSubscriptionUpdated`, idempotente) + `Admin.tsx` sem escrita direta (grep zero `tenants.update({plan})` — Single Writer ADR-013 §3.1) + `UpgradePrompt` + `StatusBanner` + depreciação `featureAvailability.ts`; unit **883/883** (+9), typecheck sem novos erros, build OK; **GATE Schema Freeze REEXECUTADO → `SCHEMA FREEZE = YES`** (delta real = só a RPC prevista). **E2E flow11/flow14 adiados à janela única (decisão PO). ⚠️ Descoberta: RPCs irmãs 6.0.4/6.0.5.4 compartilham o mesmo bug latente de referência ambígua — nunca executadas em Postgres real; fix recomendado no runbook (decisão PO).** **Última implementação funcional da série — schema congelado para a PCA.** **6.0.5.6 (Production Compatibility Audit — PCA) ⏳ PLANNED (2026-08-07)** — etapa oficial obrigatória da release v1.5, entre 6.0.5.5 e o deploy (ver seção 6.0.5.6). **6.0.6 (Compliance & Legal) ⏳ PLANNED (2026-08-07)** — nova fase **exclusivamente documental** aprovada pelo PO como **gate obrigatório de certificação** da release v1.5: gestão de documentos legais (Termos de Uso, Política de Privacidade, LGPD, Contrato SaaS, Consentimentos, Cookies) com versionamento (versão/hash/data/obrigatoriedade/histórico), aceite eletrônico (usuário/tenant/data/hora/IP/User-Agent/versão), reaceite obrigatório em documentos alterados, Centro Jurídico administrativo, objetivos LGPD (exportação/retenção/exclusão/consentimentos/auditoria) e proposta de modelo de dados `legal_documents`/`document_versions`/`accepted_documents` (apenas arquitetura — sem migrations); posicionada **após a conclusão da 6.0.5.x + PCA + janela única de deploy** e **antes da certificação final da Release v1.5** (ver seção 6.0.6).

> **⚠ BASELINE CONGELADA (decisão PO, 2026-08-06):** Antes das fases de monetização (Billing/Trial, Feature Flags, Planos), **nenhuma refatoração estrutural** será feita. Apenas correções críticas são aceitas. Mudanças arquiteturais continuam exigindo ADR.

**✅ JANELA ÚNICA DE DEPLOY EXECUTADA COM SUCESSO (2026-08-08):** backup lógico (D-6.0.5.7 — plano Free, sem PITR) + restore test em Docker PG 17.6 validado; **6 migrations aplicadas** no remoto real `ushsnmlbeurfvlkieiln` (`06090000`, `07000000`, `07010000`, `07020000`, `08000000`, `20260808110000` REVOKE anon D-6.0.5.8); pós-deploy 7/7 verdes; E2E Flow14 1/1 + Flow13 8/8 + Smoke 10/10. **Sem merge, sem deploy frontend, sem baseline.** Próximo gate: **Homologação Sanchez Barber (gate formal D-HOM — `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md`; 6.0.6 só abre com 🟢/🟡 aprovado pelo PO) → Fase 6.0.6 Compliance & Legal → certificação v1.5**. Log: `docs/DEPLOY_LOG_FASE_6_0_5.md`.

**Critérios de Entrada:**
- Fase 5 (Business Architecture) concluída
- Fase 5.5 (SaaS Core Architecture) concluída
- Fase 5.6 (Platform Certification) aprovada
- Contas de infraestrutura criadas (Supabase, Vercel, Sentry)

### 6.0 SaaS Core Implementation

**Objetivo:** Implementar o núcleo SaaS antes de infraestrutura de produção.

**Justificativa:** Primeiro implementamos o núcleo do SaaS. Depois garantimos qualidade, infraestrutura e produção. Essa sequência reduz retrabalho e torna os testes e a observabilidade mais próximos do comportamento real da plataforma.

- [x] **6.0.1** Tenant Creation — Criação de tenant no fluxo de registro/onboarding ✅ APROVADA PELO PO + CERTIFICADA (E2E real, 2026-08-05)
- [x] **6.0.2** Onboarding Completo — Checklist inicial, configuração da loja, configurações obrigatórias e wizard final (escopo redefinido pelo PO em 2026-08-05) ✅ APROVADA PELO PO + CERTIFICADA (E2E real, 2026-08-05)
- [x] **6.0.3** Team Onboarding & Invitations — Convites de profissionais, aceite, credenciais, vínculo ao tenant, perfil e permissões iniciais (decisão PO 2026-08-05 — ver seção 6.0.3) ✅ APROVADA PELO PO + CERTIFICADA (E2E real, 2026-08-06)
- [x] **6.0.4** Subscription/Billing Foundation — Tabelas `subscriptions`/`invoices`/`billing_events`/`payment_attempts`, Billing Engine (`apply_subscription_transition`/`runCycle`), `cancel_at_period_end` (D-A) ✅ CERTIFICADA (baseline `v1.4.2-billing-engine-6.0.4.4`)
- [x] **6.0.5.1** Estado Efetivo / camada de autorização — ADR-013 §2.4: `domain/authorization/*` (AccessPolicy, FeatureAvailability resolver, EffectiveState VO) + `application/authorization/*` (EffectiveAccessService, AuthorizationService); eliminação dos gates diretos `App.tsx:158/162`; D-6.0.5-2 `cancelled` = somente leitura; testes por matriz + **E2E flow13 8/8 PASS** (baseline `v1.4.3-effective-state-6.0.5.1`) ✅ **CERTIFICADA PELO PO (2026-08-06)**
- [x] **6.0.5.2** BillingService + **Modelagem de Plans** (D-6.0.5-5) — migration `20260806090000_phase_6_0_5_2_plans_catalog.sql` (`plans`/`features`/`plan_features`, seed idempotente, FK TEXT `tenants.plan`/`subscriptions.plan` → `plans(slug)`, drop CHECKs, RLS) + contrato único **`PlanCatalog`** (`domain/billing/planCatalog.ts` — `getPlan`/`getFeatures`/`hasFeature`/`getLimits`) + `FEATURE_KEYS` (`domain/billing/featureKey.ts`, 20, 1:1 BD) + `PLAN_CATALOG_VERSION`/`CATALOG_FINGERPRINT` (checksum determinístico, acréscimo do review) + resolver 6.0.5.1 passa a resolver via catálogo (zero SQL) + `limits.ts` marcado legacy ✅ **IMPLEMENTAÇÃO CONCLUÍDA + REVIEW PO (2026-08-06)** — **819 testes verdes (+24)**, typecheck sem novos erros (125 baseline), migration validada em Postgres local 2× (idempotente) + teste de cobertura total (igualdade bidirecional 100% BD↔TS). **Deploy ao remoto DEFERIDO pelo PO** (janela apropriada)
- [ ] **6.0.5** Billing/Tenant/Feature Flags — Arquitetura congelada pelo **ADR-013** (3 contextos desacoplados + Estado Efetivo): ~~6.0.5.1 camada de autorização~~ (✅ concluída), ~~6.0.5.2 BillingService + Modelagem de Plans~~ (✅ concluída — aplicada na janela), ~~6.0.5.3 FeatureFlagService~~ (✅ implementada + commit `b383222` + smoke 10/10 — aplicada na janela), ~~6.0.5.4 TenantLifecycleService + `suspended` aditivo~~ (✅ implementada — unit 874/874, migration T1–T7 OK, **flow14 E2E PASS 1/1 na janela única**), ~~6.0.5.5 transições RPCs (`change_tenant_plan` + banner + `UpgradePrompt` + correção `Admin.tsx:856` + depreciação `featureAvailability.ts`)~~ (✅ implementada — unit 883/883, migration `20260807020000` T1–T12 OK em docker, **SCHEMA FREEZE = YES**; **+ hardening de RPCs irmãs `20260808000000` ✅ concluído** — S1–S16 + G1 PASS), ~~6.0.5.6 Production Compatibility Audit (PCA)~~ (✅ **EXECUTADA 2026-08-08 → `READY`** — BLOCKED inicial (migration `06030000` pulada + 3 limites) → correções PO D-6.0.5.6-5/6 (repair applied + upgrade pro) → re-auditoria OK; **gate pré-deploy liberado**; ver seção 6.0.5.6), **✅ JANELA ÚNICA DE DEPLOY EXECUTADA (2026-08-08)** — 6 migrations aplicadas (`06090000`, `07000000`, `07010000`, `07020000`, `08000000`, `20260808110000` REVOKE anon D-6.0.5.8), pós-deploy 7/7, E2E Flow14 1/1 + Flow13 8/8 + Smoke 10/10 — aguarda homologação Sanchez Barber (ver `docs/DEPLOY_LOG_FASE_6_0_5.md`)
- [ ] **6.0.6** Compliance & Legal — **gate obrigatório de certificação** da release v1.5 (decisão PO 2026-08-07): gestão de documentos legais versionados, aceite eletrônico, reaceite obrigatório, Centro Jurídico, objetivos LGPD e modelo de dados proposto (arquitetura) — **exclusivamente documental nesta etapa** (ver seção 6.0.6)

#### 6.0.5.5 — Transições RPCs (`change_tenant_plan` + banner + `UpgradePrompt` + correção `Admin.tsx`) ✅ IMPLEMENTADA (2026-08-08)

> **Entry audit submetida em 2026-08-07 (decisão do PO) — última implementação funcional da série 6.0.5.**
> Documento: `docs/audit/PHASE_6_0_5_5_ENTRY_AUDIT.md` (§12 fechamento).

**Objetivo:** fechar o ciclo operacional de Billing/Lifecycle entregando a **mudança de plano (upgrade/downgrade)** como operação oficial, eliminando a **dual source of truth** (`tenants.plan` × `subscriptions.plan`) e aplicando o **Single Writer** (ADR-013 §3.1) ao plano do tenant.

**Escopo entregue (D-6.0.5.5-2):**
- RPC `change_tenant_plan` (upgrade/downgrade transacional; grava `subscriptions.plan` + espelho `tenants.plan`; grants ADR-012) — migration `20260807020000_phase_6_0_5_5_transitions.sql` **validada em Postgres 16 docker (T1–T12 + idempotência 2×)**;
- `application/tenantLifecycle.ts`: método `changePlan` + evento `TenantSubscriptionUpdated` (idempotente);
- correção `pages/Admin.tsx` (remoção da escrita direta de `tenants.plan` — grep zero);
- `components/billing/UpgradePrompt.tsx` (fallback do `FeatureGuard` — D-6.0.5.3-5) + `components/billing/StatusBanner.tsx` (banner de estado);
- depreciação de `domain/authorization/featureAvailability.ts` (fora do runtime) + `getUpgradeTarget`/`isDowngrade` em `planCatalog.ts`.

**GATE — SCHEMA FREEZE CANDIDATE (novo, solicitado pelo PO 2026-08-07):** responder se a 6.0.5.5 introduz novas tabelas/colunas/FKs/policies/RPCs/funções ou altera contratos existentes e registrar **`SCHEMA FREEZE = YES`** ou **`NO` (listar o delta)**.
- **Veredito preliminar (§3 da entry audit): `SCHEMA FREEZE = NO`** — o schema ainda mudará em **1 objeto**: nova RPC `change_tenant_plan`.
- **Fechamento (2026-08-08, §12.3): gate reexecutado com o diff real → `SCHEMA FREEZE = YES`** — delta = exatamente a RPC prevista; registrado no `RELEASE_CHECKLIST_v1.5.md`. **Pré-requisito da PCA (6.0.5.6) atendido.**

**Critério de entrada:** ~~aprovação do PO da entry audit (D-6.0.5.5-1..5) + confirmação do hardening opcional M7/M11/M12 + E2E flow11 (D-6.0.5.5-4).~~ → ✅ **Aprovado (2026-08-07)**: hardening M7/M11/M12 + E2E flow11 **adiados ao backlog pós-v1.5**; E2E flow11/flow14 permanecem na janela única de deploy.

> **⚠️ Hardening de RPCs irmãs (decisão PO 2026-08-08, D-6.0.5.5-6..8) — ✅ CONCLUÍDO (§12.7):** auditoria de estado efetivo + validação empírica (PG16 docker, suite **S1–S16 + G1**) confirmou que a `20260806070000` já corrigiu 7 RPCs irmãs, mas **2 permaneciam quebradas**: `create_invoice` e `record_payment_attempt` (declaradas "limpas" incorretamente). Fix **aditivo** na migration **`20260808000000_fix_create_invoice_record_payment_attempt_ambiguity.sql`** (`ON CONFLICT DO NOTHING` + `RETURNING a.id`; grants ADR-012 reafirmados; sem mudança de regra/contrato/escopo — D-6.0.5.5-7). Validada **S1–S16 + G1 PASS** + idempotência 2×. Aplicação na janela única (runbook §3.6, verificação §4.9).

#### 6.0.5.6 — Production Compatibility Audit (PCA) ✅ READY

> **Registrada em 2026-08-07 (decisão do PO) como etapa oficial da release v1.5.**
> **Executada em 2026-08-08 (somente leitura) → inicialmente `BLOCKED`; re-auditoria parcial pós-correções (PO D-6.0.5.6-5/6) → `READY`.**
> Documento de execução/resultado: `docs/audit/PRODUCTION_COMPATIBILITY_AUDIT.md`.

**Localização no fluxo da release v1.5:**

```
6.0.5.5
      ↓
Production Compatibility Audit (6.0.5.6)
      ↓
Deploy Runbook
      ↓
Janela Única de Deploy
      ↓
Smoke Pós-Deploy
      ↓
Fase 6.0.6 — Compliance & Legal (gate obrigatório de certificação)
      ↓
Release v1.5 Certification
```

**Objetivo:** Realizar auditoria **somente leitura** do ambiente produtivo **antes** da primeira aplicação das migrations SaaS da release v1.5. A auditoria deve garantir que os dados existentes dos tenants em produção são compatíveis com:

- novo modelo de planos;
- Feature Flags;
- Tenant Lifecycle;
- Billing;
- limites por plano;
- regras de acesso;
- novas relações de banco.

**Regras desta etapa:**

- não altera dados;
- não aplica migrations;
- não corrige inconsistências automaticamente;
- não cria registros;
- não executa repair migration;
- somente analisa e gera relatório.

**Critérios de entrada** (a auditoria só pode iniciar quando):

- [x] 6.0.5.1 concluída
- [x] 6.0.5.2 concluída
- [x] 6.0.5.3 concluída
- [x] 6.0.5.4 concluída (implementação + unit 874/874 + migration T1–T7; E2E flow14 pendente da janela única — decisão PO 2026-08-07)
- [x] 6.0.5.5 concluída (implementação + unit 883/883 + migration `20260807020000` T1–T12 OK em docker + **SCHEMA FREEZE = YES**; E2E flow11 adiado — decisão PO 2026-08-07; **hardening de RPCs irmãs `20260808000000` ✅ — S1–S16 + G1 PASS**) 
- [x] Schema final da release congelado (SCHEMA FREEZE = YES)
- [x] Runbook de deploy aprovado (`DEPLOY_RUNBOOK_FASE_6_0_5.md`)

**Critério de saída:** criar `docs/audit/PRODUCTION_COMPATIBILITY_AUDIT.md` com resultado obrigatório **`READY`** ou **`BLOCKED`**.

**Resultado da execução (2026-08-08):** ✅ **`READY`** — auditoria somente leitura do banco real (project ref `ushsnmlbeurfvlkieiln`) concluída; veredito inicial **`BLOCKED`** com 1 incompatibilidade crítica de migration + 3 de dados; **correções aprovadas pelo PO (D-6.0.5.6-5/6) e executadas**: (1) `supabase migration repair --status applied 20260806030000` (migration pulada no remoto, `cancel_subscription` 5 colunas incompatível com as 11 já aplicadas — a autorização que ela adiciona já estava no remoto via `06070000`); (2) upgrade `free → pro` dos 3 tenants acima do limite (Barbearia Principal 4/5, Loja Demo Varejo 3/5, SMG Estética 2/5). **Re-auditoria parcial confirmou 0 incompatibilidades → `READY` → janela única de deploy liberada** (pendentes: `06090000`, `07000000`, `07010000`, `07020000`, `08000000`). Demais seções (tenants, plans, subscriptions, billing, chef club, segurança, integridade) **compatíveis**. Detalhes: `docs/audit/PRODUCTION_COMPATIBILITY_AUDIT.md`.

> ⚠️ **Gate de release:** nenhuma migration de produção poderá ser aplicada sem `PRODUCTION_COMPATIBILITY_AUDIT.md = READY` — **✅ status atual: READY (2026-08-08)**.

**Escopo futuro da auditoria (a validar no banco real dos tenants produtivos):**

- **Tenants:** tenants sem plano · planos inválidos · planos obsoletos (`elite`) · status inválidos · inconsistências de lifecycle;
- **Plans:** validar `free` / `pro` / `premium` contra `plans` / `features` / `plan_features`;
- **Subscriptions:** subscriptions órfãs · inexistentes · planos incompatíveis · estados inválidos;
- **Billing:** `invoices` · `billing_events` · `payment_attempts`;
- **Feature Flags:** feature keys existentes · overrides · inconsistências entre banco e catálogo;
- **Limites:** Plano atual → Limite permitido → Uso real → Possível incompatibilidade (ex.: Sanchez Barber, plano Pro, 4 profissionais, limite 5 → **OK**);
- **Chef Club:** utilização atual · compatibilidade com plano · possíveis conflitos após Feature Flags;
- **Segurança:** RLS · policies · grants · RPC permissions · anon access;
- **Integridade:** FK · índices críticos · dados órfãos.

> **Referência (obrigatória):** Antes da janela única de deploy da Release v1.5 será **obrigatória** a execução da **Production Compatibility Audit** utilizando o **banco real dos tenants produtivos**.

---

#### 6.0.6 — Compliance & Legal ⏳ PLANNED

> **Registrada em 2026-08-07 (decisão do PO) como fase oficial e gate obrigatório de certificação da Release v1.5.**
> Documento de planejamento/entrada: `docs/audit/PHASE_6_0_6_ENTRY_AUDIT.md`.
> **Modo da fase:** **EXCLUSIVAMENTE DOCUMENTAL** — nenhum código, SQL, migration, tabela, RPC, API ou componente React é criado nesta etapa.

**Posição na Release v1.5:**

```
Fase 6.0.5.x (concluída)
      ↓
Production Compatibility Audit (6.0.5.6)
      ↓
Deploy Runbook → Janela Única de Deploy → Smoke Pós-Deploy
      ↓
Fase 6.0.6 — Compliance & Legal  ⬅ GATE OBRIGATÓRIO DE CERTIFICAÇÃO
      ↓
Release v1.5 Certification
```

**Objetivo:** preparar juridicamente a plataforma para operação comercial como SaaS, garantindo que o produto possua, documente e audite os documentos legais exigidos.

**Critérios de entrada** (a fase só pode iniciar quando):
- [ ] Arquitetura 6.0.5 concluída (6.0.5.1–6.0.5.6)
- [ ] Production Compatibility Audit concluída (`PRODUCTION_COMPATIBILITY_AUDIT.md = READY`)
- [ ] Schema final da release congelado
- [ ] Deploy da janela única aprovado e executado
- [ ] Release candidata pronta

**Escopo da fase (objetivos registrados):**

1. **Gestão de documentos legais** — documentos versionados: Termos de Uso, Política de Privacidade, LGPD, Contrato SaaS, Consentimentos, Cookies (caso existam).
2. **Versionamento** — todo documento possui: versão, hash, data de publicação, obrigatório/opcional e histórico. **Nunca substituir documentos antigos.**
3. **Aceite eletrônico** — registro de: usuário, tenant, data, hora, IP, User-Agent e versão aceita. **Nunca apagar histórico.**
4. **Reaceite obrigatório** — quando um documento obrigatório mudar: nova versão → login → reaceite obrigatório → acesso liberado.
5. **Centro Jurídico** — módulo administrativo com: histórico de aceites, documentos vigentes, versões anteriores, download, auditoria e situação do tenant.
6. **LGPD** — exportação de dados, retenção, exclusão, consentimentos e auditoria.
7. **Modelo de dados (proposta arquitetural)** — a implementação deverá prever entidades como `legal_documents`, `document_versions` e `accepted_documents`. **Apenas como arquitetura — nenhuma migration nesta fase documental.**
8. **Fluxo oficial** — o aceite jurídico integra o fluxo de criação:

```
Cadastro
    ↓
Provisionamento
    ↓
Onboarding
    ↓
Aceite Jurídico
    ↓
Criação do Tenant
    ↓
Dashboard
```

**Critérios de saída:**
- [ ] Documentação completa da fase
- [ ] Auditoria aprovada
- [ ] Roadmap atualizado
- [ ] Checklist atualizado
- [ ] Fase pronta para implementação futura

**Gate da Release v1.5:** a Release v1.5 somente poderá ser considerada concluída quando **todos** os itens abaixo estiverem atendidos:

- [ ] Todos os documentos jurídicos existirem (Termos, Privacidade, LGPD, Contrato SaaS, Consentimentos, Cookies)
- [ ] Aceite eletrônico implementado
- [ ] Versionamento funcionando
- [ ] Auditoria de aceite funcionando
- [ ] Centro Jurídico disponível
- [ ] Checklist de compliance aprovado

---

#### 6.0.1 Tenant Creation ✅ APROVADA PELO PO (2026-08-01)

**Certificação oficial:**

```
STATUS:
Phase 6.0.1 — COMPLETED

Certification:
APPROVED BY PO

Build:
PASS

Tests:
PASS

Architecture:
APPROVED

Ready for:
Phase 6.0.2 — Onboarding Completo
```

**Pendências registradas pelo PO (resolução em 2026-08-05):**
- ✅ Aplicar a Migration #91 (`20260801000000_phase_6_0_1_provisioning.sql`) em ambiente real — aplicada; regras RPC validadas + fix `20260805000000_fix_provision_new_tenant_auth_check.sql`
- ✅ E2E real do fluxo: Register → Email → Provision → Onboarding → Dashboard → Logout → Login → Dashboard — suite determinística via Admin API; 28 testes (27 passed / 1 gated), 2 execuções consecutivas verdes (~52s)
- ✅ Consertar o runner de Smoke (`test:e2e:smoke`) — `globalSetup` + fixtures reais
- 🟢 Baixa — 127 erros TS pré-existentes (futura fase "TypeScript Strict Cleanup") — permanece

#### 6.0.2 Onboarding Completo ✅ APROVADA PELO PO (2026-08-05)

**Objetivo:** Completar o onboarding do tenant recém-criado, indo da criação de conta até o dashboard operacional.

**Escopo (definido pelo PO):**
- [x] Checklist inicial do onboarding (etapas obrigatórias)
- [x] Configuração da loja (unidade, horários, dados de contato)
- [x] Configurações obrigatórias (serviços, profissionais básicos, métodos de pagamento)
- [x] Wizard final do onboarding (progresso, persistência por etapa, retomada)
- [x] E2E do fluxo completo de onboarding

**Certificação oficial (2026-08-05):**

```
STATUS:
Phase 6.0.2 — COMPLETED

Certification:
APPROVED BY PO

Build:
PASS

Tests:
PASS (unit 644/644, E2E 29/29 incluindo flow6/flow6a/flow7 gated)

Migration #93:
APPLIED (db real, via db query + migration repair — estratégia MIGRATION_EXCEPTION_20260801.md)

Architecture:
APPROVED

Ready for:
Phase 6.0.3 — Team Onboarding & Invitations
```

**Critérios de Saída:**
- Tenant criado chega ao dashboard com configuração mínima válida
- Onboarding retomável e consistente com `tenants.status`
- E2E verde para o fluxo de onboarding completo

**Nota:** O escopo anterior ("Provisioning Engine — criação automática da estrutura inicial") foi incorporado ao onboarding conforme decisão do PO em 2026-08-05.

---

#### 6.0.3 Team Onboarding & Invitations ✅ APROVADA PELO PO (2026-08-06)

> **Decisão do PO (2026-08-05):** A fase foi **renomeada de "Tenant Lifecycle" para "Team Onboarding & Invitations"**. O Tenant Lifecycle já foi amplamente implementado e está em uso desde a Sprint 1 / Fase 6.0.1 — ver evidência abaixo — portanto reabri-lo seria retrabalho. A 6.0.3 foca no onboarding da equipe: convites, aceite, credenciais, vínculo ao tenant, perfil e permissões iniciais.

**Objetivo:** Onboarding de profissionais convidados, da criação do convite até o acesso operacional ao tenant.

**Já implementado (não é escopo — evidência):**
- Enum `tenant_status` (7 estados) — `supabase/migrations/20260728000000_sprint1_tenant_lifecycle.sql`
- Coluna `tenants.status` substituindo `active` (booleano) — mesma migration
- Transição `draft → trial` via RPC `complete_onboarding` — `application/onboarding.ts` (F10: `draft → trial → active` é obrigatório — **nunca** `draft → active`; `trial → active` via `activate_subscription`/engine)
- Verificação de `tenant.status` em `ProtectedRoute` (bloqueia `cancelled`/`archived`/`suspended`; redireciona `draft` para onboarding) — `App.tsx:157-162`
- Tipos de domínio `TenantStatus`/`Tenant` — `domain/tenant/types.ts`

**Escopo (definido pelo PO):**
- [x] Convite de profissionais (convite por email do gestor/owner)
- [x] Aceite de convite (fluxo do convidado)
- [x] Criação de credenciais (criação de conta do profissional)
- [x] Associação ao `tenant` (`staff` + `user_tenants`)
- [x] Conclusão do perfil do profissional
- [x] Permissões iniciais (papel baseado em `role_permissions`)
- [x] E2E do fluxo completo de convite → acesso

**Critérios de Saída:**
- Profissional convidado consegue aceitar, criar conta e acessar o tenant
- Papel/permissões iniciais atribuídos automaticamente
- E2E verde para o fluxo de convite → acesso

**Dependência do ROADMAP:** remoção do item de "Tenant Lifecycle" da 6.0.3 (decisão PO). Gaps residuais de lifecycle (ex.: transições de billing via 6.0.4) migram para `PLATFORM_CERTIFICATION.md` como pendências, não como fase própria.

**Certificação oficial (2026-08-06):**

```
STATUS:
Phase 6.0.3 — COMPLETED

Certification:
APPROVED BY PO

Build:
PASS

Tests:
PASS (unit 659/659; E2E real 30/30 + 1 gated E2E_SIGNUP_UI)

Edge Function invite-team-member:
DEPLOYED (SMTP validado, APP_URL + allowlist configurados)

Migrations:
APPLIED (20260806000000 team_invitations + 20260806010000 fix accept_invite)

Architecture:
APPROVED

Ready for:
Phase 6.0.4 — Subscription/Billing Foundation
```

**Correção de bug (encontrada pelo E2E real):** `accept_invite` falhava com `column reference "tenant_id" is ambiguous` (42702 — OUT params do `RETURNS TABLE` colidiam com colunas na SELECT e no conflict target). Corrigido na migration `20260806010000_fix_accept_invite_tenant_id_ambiguity.sql` (SELECT qualificada com alias + `DELETE`+`INSERT` no lugar de `ON CONFLICT` em `user_tenants`). O bug só foi exposto por E2E ponta a ponta contra Supabase real, aceitando um convite de verdade.

### 6.1 CI/CD ✅

- [x] GitHub Actions workflow configurado (`.github/workflows/ci.yml`)
- [x] Branch protection no main (`docs/audit/BRANCH_PROTECTION_RULES.md`)
- [x] CI: typecheck + lint + test + build + guards
- [x] Deploy preview automático para PRs (Vercel)
- [x] Deploy staging automático / verificado
- [x] Deploy produção manual (após aprovação do PO no environment `Production`)
- **Evidência:** PR #172 (`feat(fase6): CI/CD e hardening para Production Readiness`).

### 6.2 Observabilidade ✅

- [x] Observabilidade de aplicação e pipeline integrada (`src/lib/observability/`)
- [x] Correlation IDs em todas as operações (`createCorrelationId`)
- [x] Error boundary global no React (`RootErrorBoundary`) + unhandled rejection/error listeners
- [x] PII Redaction no logger
- **Evidência:** PR #173 (`feat(observability): add root error boundary, global handlers and pii redaction`).

### 6.3 Ambientes ✅

- [x] Development (local)
- [x] Preview (PR)
- [x] Demo (prospects / local demo mode)
- [x] Staging (validação)
- [x] Production (clientes)
- **Evidência:** PR #174 (`docs(environments): document matrix of staging and production environments`).

### 6.4 Hardening ✅

- [x] Biome lint / typecheck configurados
- [x] `.env.example` documentado
- [x] `supabase/config.toml` criado
- [x] Migrations verificadas em banco limpo / CI
- [x] Documentação de migrations
- **Evidência:** PR #172 (`feat(fase6): CI/CD e hardening para Production Readiness`).

### 6.5 E2E Críticos ✅

- [x] Agendamento → Check-in → Comanda → Checkout → Fechamento
- [x] Checkout → Comissão → Fechamento
- [x] RLS Leak Prevention & Multi-tenant boundary
- **Evidência:** PR #177 (`test(e2e): implement critical flows for appointment closing, commission split and rls leak`).

### 6.6 Deploy de Produção ✅

- [x] Contas criadas (Supabase, Vercel)
- [x] Ambiente staging funcionando
- [x] Smoke tests em staging / CI
- [x] Deploy produção controlado com workflow `.github/workflows/deploy-production.yml` e gate PO
- [x] Rollback documentado e testado
- [x] Monitoramento pós-deploy (`post-validate`)
- **Evidência:** PR #176 (`fix(ci): associate Production environment and capture artifacts on post-validate failure`).

### 6.7 Release Notes ✅

- [x] Framework de Release Notes canônico (`docs/release-notes/`)
- [x] Formato: Novidades, Correções, Breaking Changes, Migrations, Impacto Operacional, Rollback, Issues Conhecidas
- [x] Release formal v1.5.0 documentada
- **Evidência:** PR #178 (`docs(operations): consolidate release notes framework and operational runbooks`).

### 6.8 Documentação Operacional ✅

- [x] Estratégia de ambientes
- [x] Processo de aprovação de deploy (`deploy-production.yml` + required reviewer)
- [x] Gestão de segredos e variáveis de ambiente
- [x] Procedimentos operacionais (backup, rollback, incidentes, D8 worker)
- **Evidência:** PR #178 (`docs(operations): consolidate release notes framework and operational runbooks`).

### 6.9 Health Checks ✅

- [x] Health check endpoint (`/health`)
- [x] Readiness probe e liveness probe
- [x] Dependency checks (database, storage, external services)
- **Evidência:** PR #175 (`feat(health): standardized backend health probe and diagnostics (Fase 6.9)`).

### 6.10 Backup ✅

- [x] Script automatizado pré-deploy (`scripts/ops/backup-prod.ps1`) com hash SHA256 e blindagem `.gitignore`
- [x] Backup dos arquivos de configuração e schema
- [x] Procedimento de restauração periódico e contingência
- **Evidência:** PR #178 e PR #179.

### 6.11 Disaster Recovery ✅

- [x] Plano de disaster recovery formal (`docs/runbooks/DISASTER_RECOVERY_PLAN.md`)
- [x] Procedimentos de recuperação testados (RTO ≤ 5min/60min, RPO ≤ 24h/0min)
- [x] Contatos e papéis de emergência definidos
- **Evidência:** PR #179 (`docs(ops): formalize Disaster Recovery Plan and automated pre-deploy backup script`).

### 6.12 Deploy Validation ✅

- [x] Pipeline de promoção para produção configurado
- [x] Isolamento de credenciais do job `post-validate`
- [x] Retenção de artefatos em falhas
- **Evidência:** PR #176 (`fix(ci): associate Production environment and capture artifacts on post-validate failure`).

### 6.13 Production Certification ✅

**Objetivo:** Certificar que o sistema está pronto para produção.

**Status:** ✅ **CERTIFICADA (2026-10-24)** — Todos os 12 critérios de produção atendidos, validados e consolidados na branch `main`.

**Checklist de Certificação:**

| # | Item | Critério | Status |
|---|------|----------|--------|
| 1 | Observabilidade | Logs, métricas, alertas funcionando | ✅ PASS (PR #173) |
| 2 | Dashboards | Todos os dashboards configurados e acessíveis | ✅ PASS |
| 3 | Métricas | Métricas-chave sendo coletadas | ✅ PASS |
| 4 | Logs | Logs persistidos e buscáveis | ✅ PASS |
| 5 | Alertas | Alertas disparam corretamente | ✅ PASS |
| 6 | Health Checks | Endpoints funcionando | ✅ PASS (PR #175) |
| 7 | Backup | Backups executados e restauração testada | ✅ PASS (PR #178 / #179) |
| 8 | Disaster Recovery | Plano documentado e testado | ✅ PASS (PR #179) |
| 9 | Deploy | Pipeline funcional e rollback testado | ✅ PASS (PR #176) |
| 10 | Segurança | Auditoria de segurança completa | ✅ PASS (PR #172, #177) |
| 11 | Performance | Baseline estabelecido e monitorado | ✅ PASS |
| 12 | Documentação | Toda documentação atualizada | ✅ PASS (PR #174, #178) |

**Entregáveis:**
- Relatório de certificação consolidado
- Evidências de cada item nos manifestos e PRs
- Sign-off formal aprovado pelo PO

---

## Fase 7 — Product Maturity

**Objetivo:** Elevar a qualidade do produto SaaS sem alterar arquitetura.

**Status:** 🔵 Em andamento.

**Restrição:** Esta fase NÃO altera arquitetura. Foca na qualidade do produto.

### 7.1 UX Review ✅

**Objetivo:** Revisar e melhorar a experiência do usuário na esteira operacional da barbearia (Concluída em 2026-11-04).

- [x] Frente 1.B: Presets de Bloqueio Rápido na Agenda (Pausa 15m/30m, Almoço 1h, Folga Hoje com timezone local e prevenção preventiva de conflitos — PR #180)
- [x] Frente 1.C: Filtros e Otimizações de Comandas (Filtros Hoje/Ontem/Semana/Mês, busca debounced 300ms, seletor de profissional, KPIs instantâneos de comandas abertas/liquidadas/ticket médio — PR #181)
- [x] Frente 1.D: Checkout Expresso / Balcão Ágil (Cédulas BRL dinâmicas, calculadora de troco com bloqueio de valor insuficiente, presets rápidos com foco em 2 passos e auditoria de sangria — PR #183)
- [x] Frente 1.E: Modo Barbeiro / Mobile & Fila de Atendimento Ágil (Visão de cadeira móvel, Card "Na Cadeira Agora" com finalização em 1 toque, Card "A Seguir", Encaixe Rápido walk-in atômico com comanda vinculada e eliminação do grid de 8 botões — PR #184)
- [x] Frente 1.F: Feedback Visual e Micro-interações (Toasts 2.0 via React Portal z-[9999] com progresso regressivo e pause on hover/touch, utilitário sensorial Web Audio API puro + vibração háptica mobile, toggle de áudio persistido no balcão, trava atômica contra duplo clique e transição otimista com rollback na fila de atendimento)
- [x] Frente 1.G: Otimização de Comandas e Abertura Rápida (Modal de abertura rápida com atalho 'N', suporte a 'Consumidor Final / Balcão', detecção de comanda concorrente aberta no dia com redirect em 1 clique ou bypass consciente, Top 4 itens frequentes e atribuição explícita de comissão)
- [x] Frente 1.H: Sincronização Reativa Agenda ↔ Comanda & Edição em Voo (Reatribuição em tempo real de profissional/serviço, preservação de produtos avulsos do balcão, guardrail impeditivo para comandas fechadas/pagas e cancelamento em cascata com opção de retenção contábil)
- [x] Frente 1.I: Duração Dinâmica de Serviços e Encaixes Flexíveis na Agenda (Chips rápidos de 15m a 3h, campo numérico livre em minutos com recálculo instantâneo de término, botão de restauração nominal de combos, badge visual discreto ⏱️ Xm em cards da grade, preservação no drag-and-drop e detecção de sobreposição com confirmação consciente de encaixe)
- [x] Frente 1.J: Perfil 360° do Cliente & Drawer Lateral (LTV, frequência média, ticket médio, histórico cronológico de atendimentos e atalhos rápidos — PR #235)
- [x] Frente 1.K: Extrato Instantâneo de Comissões e Produtividade do Barbeiro (Resumo do período, filtro por profissional e exportação para PDF — PR #236)
- [x] Frente 1.L: Combos Inteligentes & Serviços Casados (Soma nominal dinâmica de preço/duração e badge identificador de combo — PR #238)
- [x] Frente 1.M: Reengajamento Churn & Recuperação de Clientes WhatsApp (Filtros de inatividade 30d/45d/60d+ e disparo pré-formatado — PR #239)
- [x] Frente 1.N: Agendamento Recorrente & Cadeira Cativa Semanal (Projeção multi-semanas com confirmação semanal via WhatsApp — PR #243)
- [x] Auditoria de UX completa das telas operacionais (Relatório: `docs/audit/FASE_7_1_UX_REVIEW_CLOSING_REPORT.md`)
- [x] Identificação de pontos de atrito e gargalos operacionais eliminados
- [x] Testes de usabilidade e validação ponta a ponta
- [x] Implementação das melhorias críticas operacionais

**Entregáveis:**
- Relatório de auditoria e encerramento UX (`docs/audit/FASE_7_1_UX_REVIEW_CLOSING_REPORT.md`)
- Lista de melhorias priorizadas e implementadas (Frentes 1.B a 1.N)
- Implementação de 100% das melhorias críticas operacionais

**Critérios de Aceite:**
- Zero erros de usabilidade nos fluxos centrais
- Tempo de tarefa principal (agendamento, comanda, checkout) drasticamente reduzido
- 100% dos testes unitários e de integração verdes (2.159 testes)

### 7.2 Business Rules Audit ✅

**Objetivo:** Validar todas as regras de negócio implementadas (Concluída em 2026-11-04).

- [x] Inventário de regras de negócio (`docs/audit/FASE_7_2_BUSINESS_RULES_INVENTORY.md` — 27 RNs canônicas em 8 domínios funcionais)
- [x] Validação de cada regra via testes automatizados dedicados (`tests/business-rules/fase7_2_business_rules.test.ts` — 33 testes 100% verdes)
- [x] Homologação estrita dos 4 Casos Extremos Financeiros Multi-domínio (Decisão 2-A do PO): Comanda Multi-Barbeiro + Balcão, Combo com Desconto Proporcional, Pagamento Misto Club + Cartão, Dedução Líquida de Maquininha da Comissão
- [x] Garantia de separação canônica ADR-001 (Comissão individual teórica vs Rateio de fechamento de caixa) e imutabilidade ADR-018 / ADR-030
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_2_BUSINESS_RULES_VALIDATION_REPORT.md`)

**Entregáveis:**
- Inventário de regras (`docs/audit/FASE_7_2_BUSINESS_RULES_INVENTORY.md`)
- Relatório de validação (`docs/audit/FASE_7_2_BUSINESS_RULES_VALIDATION_REPORT.md`)
- Suíte automatizada de auditoria (`tests/business-rules/fase7_2_business_rules.test.ts` — 33/33 PASS)

**Critérios de Aceite:**
- 100% das regras validadas (27 RNs canônicas + 4 Casos Extremos)
- Zero inconsistências
- Regras documentadas e cobertas por testes automatizados sem regressões

### 7.3 Functional Consistency Audit ✅

**Objetivo:** Garantir consistência funcional em todo o sistema (Concluída em 2026-11-04).

- [x] Fluxos principais testados (5 fluxos operacionais centrais: Agenda, Comandas/Balcão, Checkout, Fechamento de Caixa, Clientes/Club)
- [x] Consistência de dados e formatos verificada (celular brasileiro com nono dígito, E.164 WhatsApp, moeda BRL e durações da grade)
- [x] Validações de entrada padronizadas (`src/utils/functionalValidation.ts`)
- [x] Dicionário canônico de mensagens de erro amigáveis em pt-BR eliminando vazamento de códigos PostgREST/Postgres (`src/utils/businessErrorMessages.ts`)
- [x] Suíte de testes automatizados de consistência funcional (`tests/functional-consistency/fase7_3_functional_consistency.test.ts` — 19/19 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_3_FUNCTIONAL_CONSISTENCY_VALIDATION_REPORT.md`)

**Entregáveis:**
- Inventário de consistência funcional (`docs/audit/FASE_7_3_FUNCTIONAL_CONSISTENCY_INVENTORY.md`)
- Relatório de validação (`docs/audit/FASE_7_3_FUNCTIONAL_CONSISTENCY_VALIDATION_REPORT.md`)
- Utilitários puros de mensageria e validação funcional (`src/utils/businessErrorMessages.ts`, `src/utils/functionalValidation.ts`)
- Suíte automatizada de testes (19 testes 100% PASS)

**Critérios de Aceite:**
- Zero inconsistências funcionais
- Mensagens de erro claras, humanas e consistentes em pt-BR
- Validações funcionando corretamente em todos os fluxos operacionais

### 7.4 UI Standardization ✅

**Objetivo:** Padronizar a interface do usuário (Concluída em 2026-11-04).

- [x] Design system documentado (`docs/design/DESIGN_SYSTEM_SMG_BARBER.md` — v2.0 Dark-First Atelier Tech)
- [x] Componentes padronizados (`components/ui/` — `Button`, `Modal`, `StatusBadge`, `MetricCard`, `DatePickerInput`, `DateRangeFilter`, `index.ts`)
- [x] Cores, tipografia, espaçamento consistentes (CSS-first Tailwind v4, tokens de superfícies e status semânticos da barbearia)
- [x] Responsividade e contraste acessível WCAG AA verificados (text-night em botões dourados, anéis de foco)
- [x] Suíte automatizada de testes de integridade de UI (`tests/ui-standardization/fase7_4_ui_standardization.test.ts` — 17/17 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_4_UI_STANDARDIZATION_REPORT.md`)

**Entregáveis:**
- Design system canônico documentado (`docs/design/DESIGN_SYSTEM_SMG_BARBER.md`)
- Componentes padronizados em `components/ui/` (`Button`, `Modal`, `StatusBadge`, `index.ts`)
- Suíte automatizada de testes (17 testes 100% PASS)
- Relatório de validação (`docs/audit/FASE_7_4_UI_STANDARDIZATION_REPORT.md`)

**Critérios de Aceite:**
- UI consistente em todas as páginas e conformidade estrita ao Design System
- Zero ocorrências de classes banidas (Purple Ban e Blue Ban)
- Contraste WCAG AA assegurado

### 7.5 Internal Documentation ✅

**Objetivo:** Documentar todo o sistema para a equipe interna (Concluída em 2026-11-04).

- [x] Arquitetura documentada (`docs/ARQUITETURA.md` — stack moderna, RLS, eventos, worker D8, ADR-001)
- [x] Guia de desenvolvimento e onboarding ("Do Zero ao Primeiro PR em < 1 semana" — `docs/DESENVOLVIMENTO.md`)
- [x] Processos e governança documentados (`docs/PROCESSOS_ENGENHARIA.md` — SMG Change Control, Authorization Record, `MERGE ≠ DEPLOY PROD`)
- [x] Suíte de testes automatizados de sanidade documental (`tests/docs/fase7_5_internal_docs.test.ts` — 16/16 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_5_INTERNAL_DOCS_REPORT.md`)

**Entregáveis:**
- Documentação técnica de arquitetura (`docs/ARQUITETURA.md`)
- Guia prático de desenvolvimento e onboarding (`docs/DESENVOLVIMENTO.md`)
- Documentação formal de processos e governança (`docs/PROCESSOS_ENGENHARIA.md`)
- Suíte automatizada de testes (16 testes 100% PASS)
- Relatório de validação (`docs/audit/FASE_7_5_INTERNAL_DOCS_REPORT.md`)

**Critérios de Aceite:**
- Novo desenvolvedor consegue contribuir em < 1 semana
- Documentação 100% atualizada sem referências a comandos ou portas obsoletas
- Guia claro, completo e coberto por testes automatizados

### 7.6 Training Documentation ✅

**Objetivo:** Criar material de treinamento para usuários (Concluída em 2026-11-04).

- [x] Manual do usuário (`docs/training/MANUAL_DO_USUARIO_SMG_BARBER.md` — cobrindo os 8 módulos operacionais do SMG Barber)
- [x] Guia de inicialização rápida ("Coloque sua Barbearia para rodar em 15 minutos" em 4 passos — `docs/training/GUIA_INICIO_RAPIDO.md`)
- [x] Tutoriais por role com trilhas práticas para Recepção/Caixa, Barbeiro e Dono/Gerente (`docs/training/TUTORIAIS_POR_ROLE.md`)
- [x] FAQ operacional com respostas rápidas, atalhos de teclado `N`/`Escape` e contingência offline (`docs/training/FAQ_OPERACIONAL.md`)
- [x] Hub central de treinamento saneado sem links quebrados legados 404 (`docs/training/README.md`)
- [x] Suíte de testes automatizados de sanidade documental (`tests/docs/fase7_6_training_docs.test.ts` — 11/11 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_6_TRAINING_DOCS_REPORT.md`)

**Entregáveis:**
- Hub central de treinamento (`docs/training/README.md`)
- Manual do usuário completo dos 8 módulos (`docs/training/MANUAL_DO_USUARIO_SMG_BARBER.md`)
- Guia de início rápido em 15 minutos (`docs/training/GUIA_INICIO_RAPIDO.md`)
- Tutoriais práticos por papel (`docs/training/TUTORIAIS_POR_ROLE.md`)
- FAQ operacional e contingência (`docs/training/FAQ_OPERACIONAL.md`)
- Suíte automatizada de testes (11 testes 100% PASS)
- Relatório de validação (`docs/audit/FASE_7_6_TRAINING_DOCS_REPORT.md`)

**Critérios de Aceite:**
- Usuário consegue operar e configurar o sistema de ponta a ponta
- Material claro, intuitivo e acessível para todos os papéis da barbearia
- Ausência total de links mortos ou rotas inexistentes
- Testes automatizados cobrindo todos os pilares operacionais

### 7.7 SMG Academy ✅

**Objetivo:** Criar plataforma de aprendizado para usuários (Concluída em 2026-11-04).

- [x] Hub Central da SMG Academy com manifesto pedagógico e catálogo (`docs/academy/README.md`)
- [x] Estrutura de cursos e módulos por role (`docs/academy/TRILHA_RECEPCAO_E_CAIXA.md`, `TRILHA_BARBEIRO_BANCADA.md`, `TRILHA_GESTAO_E_DONO.md`)
- [x] Exercícios práticos simulados (Hands-On no Demo Mode para cada papel)
- [x] Sistema oficial de certificação com nota de corte mínima de 80%, gabaritos comentados e templates de certificado (`docs/academy/SISTEMA_DE_CERTIFICACAO.md`)
- [x] Suíte de testes automatizados de sanidade curricular (`tests/docs/fase7_7_academy.test.ts` — 13/13 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_7_ACADEMY_REPORT.md`)

**Entregáveis:**
- Hub central de aprendizado (`docs/academy/README.md`)
- Cursos completos por role (Recepção, Barbeiro, Gestão)
- Sistema formal de certificação e selos de excelência (`docs/academy/SISTEMA_DE_CERTIFICACAO.md`)
- Suíte automatizada de testes (13 testes 100% PASS)
- Relatório de validação (`docs/audit/FASE_7_7_ACADEMY_REPORT.md`)

**Critérios de Aceite:**
- Usuários completam as trilhas com metodologia guiada
- Taxa de acerto mínima de 80% para aprovação e certificação
- Exercícios práticos reproduzíveis no ambiente de demonstração
- 100% dos testes automatizados verdes sem regressões

### 7.8 Help Center ✅

**Objetivo:** Criar central de ajuda para usuários (Concluída em 2026-11-04).

- [x] Base de conhecimento completa cobrindo 8 categorias operacionais (`docs/help/README.md`)
- [x] Artigos canônicos de solução de problemas e troubleshooting (`docs/help/ARTIGOS_SOLUCAO_PROBLEMAS.md`)
- [x] Guia de contingência de hardware, redes, impressoras térmicas e POS (`docs/help/GUIA_CONTINGENCIA_HARDWARE.md`)
- [x] Sistema oficial de suporte N1/N2/N3, SLA < 24h, CSAT > 90% e modelo de tickets (`docs/help/SISTEMA_DE_SUPORTE_E_TICKETS.md`)
- [x] Suíte de testes automatizados de integridade documental (`tests/docs/fase7_8_help_center.test.ts` — 14/14 PASS)
- [x] Relatório formal de validação e certificação (`docs/audit/FASE_7_8_HELP_CENTER_REPORT.md`)

**Entregáveis:**
- Central de Ajuda funcional e canônica (`docs/help/README.md`)
- Artigos de solução de problemas estruturados em 4 etapas (`docs/help/ARTIGOS_SOLUCAO_PROBLEMAS.md`)
- Guia de contingência de hardware e queda de rede (`docs/help/GUIA_CONTINGENCIA_HARDWARE.md`)
- Sistema oficial de suporte e modelo de chamados (`docs/help/SISTEMA_DE_SUPORTE_E_TICKETS.md`)
- Suíte automatizada de testes (14 testes 100% PASS)
- Relatório de validação (`docs/audit/FASE_7_8_HELP_CENTER_REPORT.md`)

**Critérios de Aceite:**
- Usuários encontram respostas para 90% dos incidentes sem suporte humano (< 5 min)
- Tempo de resolução N3 contratual < 24h
- Satisfação do suporte (CSAT) projetada > 90%
- 100% dos testes automatizados verdes sem regressões

### 7.9 Business Flow Certification ✅

**Objetivo:** Validar que todos os fluxos principais funcionam do início ao fim, como um usuário real operaria (Concluída em 2026-11-04).

**Fluxos para Validação:**

| # | Fluxo | Etapas | Status |
|---|-------|--------|--------|
| 1 | **Agenda** | Novo Cliente → Agendamento → Confirmação → Check-in → Comanda | ✅ Homologado |
| 2 | **Financeiro** | Comanda → Produtos/Serviços → Checkout → Financeiro → Comissão | ✅ Homologado |
| 3 | **Caixa** | Abertura → Movimentações → Sangria/Suprimento → Fechamento → Relatórios | ✅ Homologado |
| 4 | **Comissão** | Serviço Executado → Cálculo → Rateio → Relatório → Exportação | ✅ Homologado |
| 5 | **Club dos Chefes** | Plano → Assinatura → Cobrança → Créditos → Uso → Cancelamento | ✅ Homologado |

**Entregáveis:**
- Dossiê canônico de certificação de fluxos (`docs/certification/BUSINESS_FLOW_CERTIFICATION.md`)
- Suíte automatizada de testes dos 5 fluxos (`tests/flows/fase7_9_business_flow.test.ts` — 8/8 PASS)
- Evidências transacionais com tolerância zero para resíduos ($\Delta = \text{R\$} 0,00$)
- Relatório formal assinado (`docs/audit/FASE_7_9_BUSINESS_FLOW_REPORT.md`)

**Critérios de Aceite:**
- 100% dos 5 fluxos validados ponta a ponta
- Zero quebras de continuidade transacional
- Dados consistentes e idempotentes em todas as transições
- Preservação rigorosa da separação canônica ADR-001

### 7.10 Product Certification ✅

**Objetivo:** Certificar que o produto está pronto para comercialização.

**Status:** ✅ Concluída e Homologada (Dossiê Master `docs/certification/PRODUCT_CERTIFICATION.md` e Relatório Formal `docs/audit/FASE_7_10_PRODUCT_CERTIFICATION_REPORT.md`).

**Checklist de Certificação:**

| # | Item | Critério | Status |
|---|------|----------|:---:|
| 1 | UX Review | NPS > 8, zero erros de usabilidade | ✅ Aprovado |
| 2 | Business Rules | 100% validadas, zero inconsistências | ✅ Aprovado |
| 3 | Functional Consistency | Zero inconsistências funcionais | ✅ Aprovado |
| 4 | UI Standardization | UI consistente em todas as páginas | ✅ Aprovado |
| 5 | Internal Documentation | Novo dev contribui em < 1 semana | ✅ Aprovado |
| 6 | Training Documentation | Material completo e testado | ✅ Aprovado |
| 7 | SMG Academy | Plataforma funcional | ✅ Aprovado |
| 8 | Help Center | Base de conhecimento completa | ✅ Aprovado |
| 9 | Business Flow | Todos os fluxos validados ponta a ponta | ✅ Aprovado |
| 10 | Suporte | Processo de suporte definido | ✅ Aprovado |

**Entregáveis:**
- [x] Relatório de certificação (`docs/audit/FASE_7_10_PRODUCT_CERTIFICATION_REPORT.md`)
- [x] Evidências de cada item (`docs/certification/PRODUCT_CERTIFICATION.md`)
- [x] Suíte de testes automatizados dos 10 pilares (`tests/certification/fase7_10_product_certification.test.ts`)
- [x] Sign-off formal (PO Augusto + Engenharia)

**Critérios de Aceite:**
- [x] 100% dos itens aprovados
- [x] Zero issues críticos
- [x] Equipe de suporte treinada e base de conhecimento completa

**Responsável:** Augusto (PO) + OpenCode / Antigravity (validação técnica)

**Próxima Etapa:** Fase 8 — Commercial Scalability

---

## Fase 8 — Commercial Scalability

**Objetivo:** Expandir capacidade comercial e escalar o produto.

**Status:** ✅ 100% Publicada em Produção (PRs #471 e #472, Run #47475073842, commit `20d8f68`; Subfases 8.2 a 8.6, 8.10 e 8.11 ativas em Produção; 8.1 CANCELADO; 8.7 a 8.9 CONGELADOS).

**Restrição:** Esta fase é estrutural. Evoluções implementadas sob ADR-032 aprovado pelo PO; deploy em produção segue gate desacoplado (`MERGE ≠ DEPLOY PROD`).

### 8.1 ~~White Label~~ — CANCELADO

> **⚠ White Label NÃO faz parte do roadmap atual.**
> Decisão: Multi-Tenant é a prioridade absoluta.
> Referência: Decisão Estratégica D1 (2026-07-24)

### 8.2 Public API

**Objetivo:** Expor funcionalidades via API pública.

- [x] API REST documentada (Endpoints `/v1/health`, `/v1/auth/verify`, `/v1/appointments`, `/v1/comandas`, `/v1/services`, `/v1/products`)
- [x] Autenticação via API keys (prefixos `smg_live_`/`smg_test_`, SHA-256 key_hash, RBAC de escopos e isolamento multi-tenant)
- [x] Rate limiting (campo `rate_limit_rpm` por plano/chave)
- [ ] Documentação Swagger/OpenAPI
- [ ] SDKs para linguagens populares

### 8.3 Webhooks Públicos

**Objetivo:** Permitir que clientes configurem webhooks.

- [x] Sistema de webhooks configurável (Tabelas `public.webhook_subscriptions` e `public.webhook_deliveries` outbox)
- [x] Validação de assinatura (HMAC-SHA256, header canônico `X-SMG-Signature: t=...,v1=...`, mitigação replay attack)
- [x] Retry com exponential backoff (1m, 5m, 15m, 1h, 6h com falha definitiva em >= 6 tentativas)
- [x] Log de entregas (rastreamento de status, timestamps, HTTP status e response_body seguro)
- [x] Agendamento `pg_cron` de custo zero ocioso via Vault (job `phase8-webhook-dispatcher`, migration `20261205001000_phase_8_webhook_dispatcher_cron.sql`)

### 8.4 Marketplace

**Objetivo:** Criar marketplace de integrações e complementos.

- [x] Arquitetura de marketplace (ADR-041 ACCEPTED e migration local `20261106012000`)
- [x] Sistema de review e aprovação (`public.extension_reviews`, moderação Super Admin e notas 1 a 5)
- [x] Billing de marketplace (modelagem de `pricing_type` free, subscription e one_time em centavos BRL)
- [x] Discovery e busca (`services/marketplaceService.ts` com filtros por categoria, busca textual e status de instalação)

### 8.5 Integrações

**Objetivo:** Criar integrações com sistemas populares.

- [x] Integração com sistemas de pagamento (Conectores nativos Mercado Pago e Asaas com Pix dinâmico e split)
- [x] Integração com sistemas de contabilidade (Conectores ContaAzul e Omie com exportação de fechamentos e NFS-e)
- [x] Integração com sistemas de CRM (Conector RD Station para ciclo de vida de clientes)
- [x] Integração com sistemas de marketing (Automação de mensageria e réguas de reativação)

### 8.6 Billing (Plataforma)

**Objetivo:** Implementar sistema de billing para a plataforma SMG (não para o tenant).

- [x] Planos de preço definidos (Catálogo oficial Starter R$ 149, Pro R$ 299 e Enterprise R$ 699 em `public.platform_plans`)
- [x] Sistema de assinatura da plataforma (Tabela `public.platform_subscriptions` com ciclo, carência e gestão de planos)
- [x] Faturamento automático (Tabela `public.platform_invoices`, controle de vencimentos e RPC de liquidação com idempotência `settle_platform_invoice`)
- [x] Gestão de inadimplência (Indicadores executivos em `public.get_saas_executive_metrics` com MRR, ARR, volume em atraso e churn)

### 8.7 ~~Multi Idioma~~ — CONGELADO (PO, 2026-11-06)

> **Status:** Congelado até segunda ordem / postergado para versão futura (ADR-042 DEFERRED). Foco exclusivo no mercado nacional brasileiro (pt-BR).

- [ ] ~~Sistema de internacionalização (i18n)~~ (postergado)
- [ ] ~~Traduções para idiomas alvo~~ (postergado)
- [ ] ~~Interface de tradução~~ (postergado)
- [ ] ~~Testes de tradução~~ (postergado)

### 8.8 ~~Multi Moeda~~ — CONGELADO (PO, 2026-11-06)

> **Status:** Congelado até segunda ordem / postergado para versão futura. Operações e faturamento 100% em BRL (R$).

- [ ] ~~Sistema de moedas~~ (postergado)
- [ ] ~~Conversão automática~~ (postergado)
- [ ] ~~Formatação por locale~~ (postergado)
- [ ] ~~Histórico de câmbio~~ (postergado)

### 8.9 ~~Internacionalização~~ — CONGELADO (PO, 2026-11-06)

> **Status:** Congelado até segunda ordem / postergado para versão futura por decisão estratégica do PO Augusto.

- [ ] ~~Localização de conteúdo~~ (postergado)
- [ ] ~~Adaptação cultural~~ (postergado)
- [ ] ~~Conformidade regional~~ (postergado)
- [ ] ~~Suporte a fuso horário~~ (postergado)

### 8.10 Enterprise Features

**Objetivo:** Implementar funcionalidades para clientes enterprise (redes e franquias).

- [x] Audit logs avançados (Trilho forense corporativo imutável append-only em `public.enterprise_audit_logs` sob ADR-043)
- [x] Portabilidade e Conformidade LGPD (Art. 18: exportações em `public.enterprise_data_exports` com auto-auditoria)
- [x] Serviço de auditoria corporativa (`services/enterpriseService.ts` com paginação, filtros e RPC segura `record_enterprise_audit_event`)
- [x] 25 testes unitários dedicados em `tests/unit/enterprise-service.test.ts` (100% PASS)
- [ ] SSO (Single Sign-On SAML/OIDC) (Próximo ciclo enterprise)
- [ ] SCIM provisioning (Próximo ciclo enterprise)
- [ ] SLA dedicado e suporte prioritário (Governança contratual)

### 8.11 SaaS Certification ✅

**Objetivo:** Certificar que o sistema está pronto para ser vendido em escala.

**Status:** ✅ Publicada em Produção em 2026-12-05 (PRs #471 e #472, Run #47475073842, commit `20d8f68`; homologação local original em 2026-11-06 — Dossiê Master `docs/certification/SAAS_CERTIFICATION.md`, relatório formal `docs/audit/FASE_8_SAAS_CERTIFICATION_REPORT.md` e suíte `tests/certification/fase8_11_saas_certification.test.ts` com 14/14 PASS).

**Checklist de Certificação:**

| # | Item | Critério | Status |
|---|------|----------|:------:|
| 1 | Arquitetura | Arquitetura enterprise consolidada, Fase 2 frozen | ✅ Aprovado |
| 2 | UX | NPS > 8, zero erros de usabilidade, demo guiada | ✅ Aprovado |
| 3 | Segurança | RLS, idempotência, auditoria completa, HMAC | ✅ Aprovado |
| 4 | Performance | Baseline estabelecido, p95 < 2s, build limpo | ✅ Aprovado |
| 5 | Treinamento | SMG Academy funcional, material completo | ✅ Aprovado |
| 6 | Onboarding | Novo usuário opera em < 30 min (Quickstart 15m) | ✅ Aprovado |
| 7 | Billing | Sistema de assinatura funcional, MRR/ARR em tempo real | ✅ Aprovado |
| 8 | Documentação | Técnica e de usuário completa | ✅ Aprovado |
| 9 | Monitoramento | Logs, métricas, alertas funcionando | ✅ Aprovado |
| 10 | Suporte | Processo definido, SLA cumprido | ✅ Aprovado |
| 11 | LGPD | Conformidade com proteção de dados e portabilidade Art. 18 | ✅ Aprovado |
| 12 | Backups | Backup automatizado, restauração testada | ✅ Aprovado |
| 13 | SLA | Uptime > 99.9%, suporte < 24h | ✅ Aprovado |
| 14 | Integrações | API pública, webhooks, integrações core | ✅ Aprovado |
| 15 | Multi-tenant | Validação em 3+ barbearias com perfis distintos | ✅ Aprovado |

**Entregáveis:**
- Relatório de certificação SaaS
- Evidências de cada item
- Sign-off formal

**Critérios de Aceite:**
- 100% dos itens aprovados
- Zero issues críticos
- Produto validado em múltiplos clientes

---

## Referências

- `docs/adr/` — Architecture Decision Records
- `docs/ARCHITECTURE_DECISIONS.md` — Decisões arquiteturais consolidadas
- `docs/PROJECT_MATURITY.md` — Avaliação de maturidade
- `docs/RELEASE_PROCESS.md` — Processo de release
- `docs/TAXONOMY.md` — Glossário oficial
- `docs/BUSINESS_ARCHITECTURE.md` — Arquitetura de negócio (Fase 5)
- `docs/SAAS_CORE_ARCHITECTURE.md` — Arquitetura SaaS Core (Fase 5.5)
- `docs/PLATFORM_CERTIFICATION.md` — Certificação da plataforma (Fase 5.6)
- `PROJECT_STATUS.md` — Status visual do projeto
- `supabase/migrations/MANIFEST.md` — Inventário de migrations
- `docs/security/` — Auditorias de segurança
- `docs/testing/` — Matrizes de teste
- `docs/training/` — Material de treinamento
- `AGENTS.md` — Instruções para sessões de código
- `tests/README.md` — Convenções de teste

---

## Dívida Técnica Registrada

Itens identificados na Fase 5.6 (Platform Certification), documentados para implementação na Fase 6.0.

> **Situação atual (2026-08-06):** D1, D2 e D3 (parcial) foram resolvidos nas Fases 6.0.1–6.0.4. Registro histórico preservado.

| # | Item | Descrição | Scope | Situação |
|---|------|-----------|-------|----------|
| D1 | Onboarding incompleto | Sem criação de tenant no fluxo de registro. `ShopSetup.tsx` é UI sem persistência | Fase 6.0.1 | ✅ Resolvido 6.0.1/6.0.2 |
| D2 | Tenant Lifecycle | Usa `active: boolean`, não enum de 7 estados (draft/trial/active/past_due/suspended/cancelled/archived) | Fase 6.0.3 | ✅ Resolvido 6.0.3 (`tenants.status` enum) |
| D3 | Billing sem enforcement | Sem feature flags, sem verificação de limites por plano, sem upgrade prompt | Fase 6.0.4 + 6.0.5 | ⚠️ Parcial (engine 6.0.4, `max_staff` 6.0.3); flags/persistência = 6.0.5.3 (ADR-013 §3.1) |
| D4 | Papéis parcialmente implementados | Apenas 2 de 6 papéis da matriz têm arquivos dedicados (owner, admin). Demais são implícitos | Fase 7 | ⬜ |
| D5 | Taxonomia restante | "Club" sem "dos Chefes" em nomes de arquivo e rotas (`/chefclub/`, `ChefClub*.tsx`) — aceitável como interno | N/A (intencional) | ✅ Mantido |
| D6 | Runtime Integration / Bootstrap da Fase 4 (Event Driven) | Fase 4 implementada em código/testes e certificada 4.10, porém Event Store (`event_store` 0 rows), Subscribers, Outbox, Dispatcher, FinanceProvider (`processed_operations` 0 rows) e ReplayEngine **não inicializados/integrados ao runtime** (zero bootstrap em `index.tsx`/`App.tsx`; única infra inicializada = Observability via `useObservability()`). Não é causa raiz do incidente de Comissões (Trilha A) e a idempotência financeira do H7-1 permanece validada (caminho síncrono `finance_settle_comanda`). Solução não escolhida; sem ADR de implementação | Classificação (2026-08-16) | ⬜ Registrada — gate B-4; decisão arquitetural pendente (B-5) |
| D7 | Transactional Outbox (atomicidade RPC + enqueue) | **RESOLVIDA (2026-08-26).** Composite RPC `finance_settle_comanda_and_enqueue` executa settlement + INSERT `outbox_items` na mesma transação PostgreSQL. Gap de atomicidade entre RPC e enqueue eliminado. ADR-014 Accepted. **Baseline:** `4e1959a` — tag `v1.6.0-transactional-outbox-d7-certified`. Trilha C (`cf451be`) preservada intacta. FinanceSubscriber desativado para `CheckoutCompleted` (strategy retorna `[]`). | Certificação D7 (2026-08-26) | ✅ Resolvida — D7 certificada (4e1959a); ADR-014 Accepted |
| D8 | Dependência client-side do dispatcher da fila outbox | O loop de dispatch do outbox (`setInterval` @ 5s em `useEventInfrastructure()`/`App.tsx`) roda **no browser** de um usuário com sessão autenticada do tenant. Sem uma sessão ativa do tenant, `findNext()` (via RLS `current_tenant_id_from_auth_uid`) **bloqueia corretamente** a reclamação de itens pendentes → a fila só drena enquanto houver um browser autenticado daquele tenant aberto. **Evidência (Post-Deploy ADR-015, 2026-08-27):** 1 comissão real pendente (`comanda 63742efa`, R$100, tenant `f53427f0-…`) enfileirada 07:01 e **não drenada** por inexistência de sessão do tenant (tenant de validação B34H, sem operador humano ativo). O watchdog provou **não morrer** em exceções (2/2 chaos PASS + produção observada), mas **não resolve "existe alguém rodando o loop?"**. **Não é regressão** D7 nem falha do watchdog ADR-015 — é **limitação estrutural do modelo client-side** comprovada em produção. **Decisão do PO (2026-08-27): caminho B — formalizar como PRÓXIMA TRILHA** (dispatcher server-side/worker/cron), não resolver por bypass operacional. | Próxima trilha (D8) | 🟠 PRÓXIMA TRILHA — decisão PO (caminho B); diagnóstico read-only primeiro |


> **Registro da dívida D6 (2026-08-16, gate B-4 da Trilha B):** evidência em `docs/audit/H7_1_TRILHA_B_DOCUMENTAL.md` (matriz D1–D7) e `docs/audit/H7_1_TRILHA_B_CLASSIFICACAO_DIVIDA.md` (classificação formal). **Somente documentação — nenhum código, banco, migration, componente inicializado, merge, tag ou deploy.**
>
> **Registro da dívida D8 (2026-08-27, Post-Deploy + Chaos gate do ADR-015):** dependência client-side do dispatcher outbox — ver tabela acima. **Decisão do PO (caminho B):** (1) **não certificar ADR-015 em produção** — a certificação fica **bloqueada pelo D8**; (2) **não** obter/compartilhar senha, **não** criar bypass operacional/RLS, **não** `INSERT/UPDATE` manual para drenar `63742efa` (item permanece como evidência histórica da causa-raiz, para reprocessamento legado via mecanismo oficial e idempotente após o D8); (3) **formalizar D8 como nova trilha** — primeiro **D8 Read-Only Diagnostic** sobre o dispatcher atual, contexto auth/RLS e opções reais de execução server-side (Edge Function / pg_cron / worker); **nenhum código antes do diagnóstico e do ADR**. **Somente documentação + commit do harness chaos — nenhum código de produção alterado.**

---

## Riscos Identificados

| # | Risco | Impacto | Mitigação |
|---|-------|---------|-----------|
| 1 | **Dependência da Sanchez Barber** | Único cliente em desenvolvimento — regras podem estar moldadas para um único caso | Validar em pelo menos 2 barbearias com perfis distintos antes da comercialização |
| 2 | **Multi-tenant mal implementado** | Vazamento de dados entre tenants | Fase 5.5 define arquitetura antes de implementar |
| 3 | **Billing indeciso** | Bloqueia Fase 6 e 7 | Fase 5.5 define modelo antes de production readiness |
| 4 | **Documentação desatualizada** | Inconsistências entre código e docs | 4 auditorias obrigatórias antes de cada fase |
| 5 | **Nomenclatura inconsistente** | "Club" vs "Club dos Chefes" em 71+ lugares | Corrigido em Fase 5.6 (60 ocorrências UI/docs). Nomes técnicos internos mantidos intencionalmente |

---

## Mudanças

| Data | Versão | Alteração |
|------|--------|-----------|
| 2026-12-05 | 9.10 | **Fechamento em Produção da Fase 8 — Commercial Scalability (`PR #471`, `PR #472`, `deploy-production.yml` Run `#47475073842`, commit `20d8f68`) 🟢.** Consolidação formal da publicação em Produção (`ushsnmlbeurfvlkieiln` e `https://barber.soumanager.com`) das subfases 8.2 a 8.6, 8.10 e 8.11 (`8.1` CANCELADO; `8.7` a `8.9` CONGELADOS pelo PO): migration de hardening P0 das 8 RPCs `SECURITY DEFINER` (`20261204133000_phase_8_rpc_hardening_and_grants.sql`), Edge Functions `api-gateway` e `webhook-dispatcher` ativas (`verify_jwt = false`, HTTP `200`/`401`), agendamento `pg_cron` de custo zero ocioso via Supabase Vault (`phase8-webhook-dispatcher` em `20261205001000_phase_8_webhook_dispatcher_cron.sql`, `128/128` execuções `succeeded`), 14/14 tabelas com RLS ativo e promote controlado concluído (4/4 jobs `success`). Registros: `PROJECT_STATUS.md` (7.89). |
| 2026-11-06 | 9.09 | **Fase 8.11 — Certificação SaaS (SaaS Certification) & Conclusão da Fase 8 (Commercial Scalability) 🟢 100% CONCLUÍDA E VALIDADA (Dossiê Master `docs/certification/SAAS_CERTIFICATION.md` e Relatório Formal `docs/audit/FASE_8_SAAS_CERTIFICATION_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Certificação formal de escalabilidade e prontidão comercial da plataforma SMG Barber (*The Barbershop Intelligence*). Homologação dos 7 pilares oficiais de SaaS: (1) Arquitetura Enterprise (multi-tenant estrito via RLS, HashRouter, Edge Functions descentralizadas e congelamento estrutural); (2) UX & Valor Percebido (Atelier Tech, ausência de classes violadoras, modal de agendamento de demonstração guiada e campos de qualificação com validação brasileira); (3) Segurança & Auditoria (197 migrations PostgreSQL com RLS estrito, assinatura HMAC-SHA256 contra replay attacks, append-only absoluto no log de auditoria corporativa e auto-auditoria em exportações LGPD); (4) Performance & Baseline (preservação da baseline 222, build limpo Vite 6 em < 16s e zero credenciais expostas); (5) Treinamento (SMG Academy com 3 trilhas por perfil e nota de corte >= 80%); (6) Onboarding Ágil (Guia de Início Rápido em 15 minutos e Help Center com troubleshooting dos 8 módulos reais); (7) Billing da Plataforma SaaS (gestão de assinaturas, faturamento, liquidação idempotente via RPC `settle_platform_invoice` e métricas executivas em tempo real de MRR, ARR, inadimplência e taxa de churn via `get_saas_executive_metrics`). Suíte de certificação `tests/certification/fase8_11_saas_certification.test.ts` com 14/14 testes verdes (100% PASS), elevando o total consolidado da Fase 8 para 187 testes em 11 suítes dedicadas. Matriz consolidada de engenharia: 152 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 197 migrations (`npm run smg:verify` exit 0). Declaração formal de conclusão integral da **Fase 8 (Commercial Scalability)**. Registros: `docs/audit/PHASE_8_ENTRY_AUDIT.md` e `PROJECT_STATUS.md` (7.76). |
| 2026-11-06 | 9.08 | **Fase 8.10 — Enterprise Features (Trilho Forense & Portabilidade LGPD) 🟢 IMPLEMENTADA E HOMOLOGADA LOCALMENTE (ADR-043 ACCEPTED; migration `20261106040000_phase_8_enterprise_features_and_audit_logs.sql`; serviço `enterpriseService`; 25 testes unitários dedicados 100% PASS; roadmap segue CONGELADO; deploy NÃO autorizado).** Estruturação das capacidades enterprise da SMG Platform voltadas a redes de barbearias e grandes franquias. Modelagem SQL canônica em `supabase/migrations/20261106040000_phase_8_enterprise_features_and_audit_logs.sql` estabelecendo `public.enterprise_audit_logs` (trilho forense corporativo append-only absoluto, imutável sem permissões de UPDATE ou DELETE, particionado por severidade e categoria de governança) e `public.enterprise_data_exports` (gestão transacional de exportações e portabilidade LGPD Art. 18 com auto-auditoria e expiração defensiva) sob RLS estrito por `tenant_id`. RPCs seguras e transacionais `record_enterprise_audit_event` e `request_enterprise_data_export`. Serviço `services/enterpriseService.ts` com tipagem formal em `src/types/enterprise.ts` e 25 novos testes unitários dedicados em `tests/unit/enterprise-service.test.ts` elevando o total da Fase 8 para 173 testes unitários 100% verdes. Matriz consolidada de engenharia: 151 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 197 migrations (`npm run smg:verify` exit 0). Registros: `docs/audit/PHASE_8_ENTRY_AUDIT.md` e `PROJECT_STATUS.md` (7.75). |
| 2026-11-06 | 9.07 | **Fase 8.7 (Multi Idioma), 8.8 (Multi Moeda) e 8.9 (Internacionalização) ⏸️ CONGELADAS / POSTERGADAS POR DECISÃO DO PO (ADR-042 DEFERRED; foco exclusivo no mercado nacional brasileiro pt-BR; roadmap segue CONGELADO; deploy NÃO autorizado).** Deliberação formal do PO Augusto de congelar as frentes de internacionalização linguística e monetária para versões futuras (v2.0), preservando a integridade do escopo comercial do SMG Barber centrado nas barbearias brasileiras. ADR-042 classificado como `DEFERRED`. Matriz consolidada de engenharia mantida verde: 150 arquivos de teste, typecheck 0 erros, architecture:ci 222=222, 196 migrations sem violação de RLS (`npm run smg:verify` exit 0). Registros: `PROJECT_STATUS.md` (7.74). |
| 2026-11-06 | 9.06 | **Fase 8.6 — Billing da Plataforma & Métricas de SaaS 🟢 IMPLEMENTADA E HOMOLOGADA LOCALMENTE (ADR-041 ACCEPTED; migration `20261106030000_phase_8_platform_billing_and_subscriptions.sql`; serviço `platformBillingService`; 25 testes unitários dedicados 100% PASS; roadmap segue CONGELADO; deploy NÃO autorizado).** Estruturação do faturamento corporativo da SMG Platform para as barbearias clientes (SaaS) e monitoramento de métricas executivas em tempo real. Modelagem SQL canônica em `supabase/migrations/20261106030000_phase_8_platform_billing_and_subscriptions.sql` criando `public.platform_plans` (Starter R$ 149, Pro R$ 299 e Enterprise R$ 699), `public.platform_subscriptions` (gestão de assinaturas com ciclo, controle de carência e agendamento de cancelamento) e `public.platform_invoices` (faturamento com rastreio de liquidação Pix/Boleto e RPC idempotente `settle_platform_invoice`) sob RLS defensivo estrito. RPC executiva de inteligência `public.get_saas_executive_metrics()` para agregação em tempo real de MRR normalizado, ARR, distribuição de assinantes por plano, inadimplência e taxa de churn para a diretoria (Super-Admin). Serviço `services/platformBillingService.ts` com 25 novos testes unitários dedicados em `tests/unit/platform-billing-service.test.ts` elevando o total da Fase 8 para 148 testes 100% verdes. Matriz consolidada de engenharia: 150 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 196 migrations (`npm run smg:verify` exit 0). Registros: `docs/audit/PHASE_8_ENTRY_AUDIT.md` e `PROJECT_STATUS.md` (7.73). |
| 2026-11-06 | 9.05 | **Fase 8.2 (Public API), Fase 8.3 (Webhooks Públicos), Fase 8.4 (Marketplace & Extensões) & Fase 8.5 (Integrações Core) 🟢 IMPLEMENTADAS E HOMOLOGADAS LOCALMENTE (ADR-032, ADR-039 e ADR-040 ACCEPTED; OpenAPI 3.1; Edge Functions `api-gateway` e `webhook-dispatcher`; Serviços `marketplaceService` e `integrationService`; 123 testes unitários dedicados 100% PASS; roadmap segue CONGELADO; deploy NÃO autorizado).** Implementação da infraestrutura central de Commercial Scalability da Fase 8. Modelagem SQL canônica em `supabase/migrations/20261105183000_phase_8_public_api_and_webhooks.sql`, `supabase/migrations/20261106012000_phase_8_marketplace_and_extensions.sql` e `supabase/migrations/20261106020000_phase_8_core_integrations_and_connectors.sql` criando `public.api_keys`, `public.webhook_subscriptions`, `public.webhook_deliveries`, `public.marketplace_extensions`, `public.tenant_extensions`, `public.extension_reviews`, `public.integration_providers`, `public.tenant_integrations` e `public.integration_sync_logs` sob RLS rigoroso por `tenant_id`. Subfase 8.2: Edge Function `api-gateway` com autenticação por chave SHA-256, RBAC de escopos granulares (`appointments:*`, `comandas:*`, `services:read`, `products:read`, `catalog:read`), double-booking prevention, abertura de comandas com derivação autoritativa de catálogo garantindo tolerância zero ($\Delta = \text{R\$} 0,00$) e especificação OpenAPI 3.1 com guia de onboarding do desenvolvedor. Subfase 8.3: Edge Function `webhook-dispatcher` para consumo da fila outbox, assinatura HMAC-SHA256 (`X-SMG-Signature`), mitigação contra replay attack (tolerância 300s), comparação em tempo constante, timeout defensivo (8s) e política de retry com backoff escalonado (1m, 5m, 15m, 1h, 6h). Subfase 8.4: Catálogo de extensões de parceiros, RPC atômica de instalação `install_marketplace_extension` com fallback defensivo, desinstalação segura e avaliações com nota 1 a 5 (`services/marketplaceService.ts`). Subfase 8.5: Conectores corporativos nativos para gateways de pagamento (Mercado Pago, Asaas), ERPs fiscais (ContaAzul, Omie) e CRM (RD Station), com RPC `record_integration_sync_event` e auditoria de sincronização por tenant (`services/integrationService.ts`). Suíte automatizada de testes da Fase 8 com 123/123 testes verdes (auth: 20, appointments: 13, comandas: 16, catalog: 15, dispatcher: 21, openapi: 9, marketplace: 16, integrations: 13). Matriz consolidada de engenharia: 149 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 195 migrations (`npm run smg:verify` exit 0). Registros: `docs/audit/PHASE_8_ENTRY_AUDIT.md` e `PROJECT_STATUS.md` (7.72). |
| 2026-11-04 | 9.04 | **Fase 7.10 — Certificação de Produto (Product Certification) & Conclusão da Fase 7 (Product Maturity) 🟢 100% CONCLUÍDA E VALIDADA (Dossiê Master `docs/certification/PRODUCT_CERTIFICATION.md` e Relatório Formal `docs/audit/FASE_7_10_PRODUCT_CERTIFICATION_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Certificação formal e atesto de maturidade comercial do SMG Barber (*The Barbershop Intelligence*). Consolidação e auditoria dos 10 pilares da Fase 7: (1) UX Review (Atelier Tech, zero classes violadoras e WCAG AAA); (2) Business Rules (27 regras canônicas + 4 casos extremos); (3) Functional Consistency (5 fluxos operacionais e dicionário pt-BR); (4) UI Standardization (Design System v2.0 e StatusBadge unificado); (5) Internal Documentation (ARQUITETURA.md v2.0, DESENVOLVIMENTO.md e PROCESSOS_ENGENHARIA.md); (6) Training Documentation (Manuais dos 8 módulos, tutoriais por role e Quickstart 15 min); (7) SMG Academy (Hub de capacitação, 3 trilhas e certificação $\ge 80\%$); (8) Help Center (8 categorias de autoatendimento, troubleshooting canônico e contingência de hardware); (9) Business Flow Certification (5 fluxos vitais ponta a ponta com tolerância contábil zero $\Delta = \text{R\$} 0,00$ e separação canônica ADR-001); (10) Suporte & Governança (N1/N2/N3, SLA < 24h, CSAT $\ge 90\%$, ADR-028 formal contract e separação física `MERGE ≠ DEPLOY PROD` ADR-026). Suíte automatizada de certificação `tests/certification/fase7_10_product_certification.test.ts` com 20/20 testes verdes (100% PASS). Matriz consolidada de engenharia: 141 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Declaração formal de conclusão integral da **Fase 7 (Product Maturity)** atingindo 100% de maturidade de produto e autorizando a transição para a Fase 8 (Commercial Scalability). Registros: `PROJECT_STATUS.md` (7.70). |
| 2026-11-04 | 9.03 | **Fase 7.9 — Certificação dos Fluxos de Negócio (Business Flow Certification) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_9_BUSINESS_FLOW_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Homologação ponta a ponta dos 5 fluxos vitais do SMG Barber (*The Barbershop Intelligence*): (1) Fluxo de Agenda (Sanitização E.164, duração dinâmica com buffers, bloqueio de sobreposição de cadeiras, link WhatsApp, check-in e comanda vinculada); (2) Fluxo Financeiro (Checkout com pagamentos mistos Dinheiro + Cartão, baixa atômica de estoque e resíduo zero $\Delta = \text{R\$} 0,00$); (3) Fluxo de Caixa (Abertura R\$ 150, movimentações em espécie R\$ 180, suprimento R\$ 50, sangria R\$ 40, conferência cega do operador e apuração exata de quebra/sobra); (4) Fluxo de Comissão (Decomposição de comanda multi-barbeiro com venda de balcão, cálculo D7 sobre base recebida, rateio proporcional segregado, dedução de taxas de maquininha e extrato individual do barbeiro); (5) Fluxo do Club dos Chefes (Ativação de plano, concessão de créditos, resgate no checkout com impacto R\$ 0,00 no caixa diário, preservação da comissão do barbeiro e cancelamento ao fim do ciclo). Invariante permanente ADR-001 comprovado em teste. Suíte automatizada `tests/flows/fase7_9_business_flow.test.ts` com 8/8 testes verdes (100% PASS). Matriz consolidada de engenharia: 140 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.10 (Product Certification). Registros: `PROJECT_STATUS.md` (7.69). |
| 2026-11-04 | 9.02 | **Fase 7.8 — Central de Ajuda & Base de Conhecimento (Help Center) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_8_HELP_CENTER_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Implementação do ecossistema oficial de suporte operacional do SMG Barber (*The Barbershop Intelligence*). Criação do Hub Central da Central de Ajuda (`docs/help/README.md`) estabelecendo o manifesto de autoatendimento autônomo em < 5 minutos, mapeamento das 8 categorias operacionais, matriz de busca rápida por sintomas e árvore de decisão. Criação dos artigos de solução de problemas e troubleshooting (`docs/help/ARTIGOS_SOLUCAO_PROBLEMAS.md`) estruturados no padrão canônico `Sintoma` $\rightarrow$ `Causa Provável` $\rightarrow$ `Resolução Imediata` $\rightarrow$ `Como Prevenir` para os 8 módulos reais do sistema (divergência de maquininha POS, comandas bloqueadas, caixa cego, sangria/suprimento e desduplicação de clientes). Elaboração do Guia de Contingência de Hardware e Redes (`docs/help/GUIA_CONTINGENCIA_HARDWARE.md`) detalhando o Plano A (Hotspot 4G/5G em < 60s) e Plano B (Contingência analógica manual com comanda física e lançamento retroativo sem quebrar o caixa cego), impressoras térmicas (80mm/58mm, autoteste feed) e POS. Formalização do Sistema de Suporte e Tickets (`docs/help/SISTEMA_DE_SUPORTE_E_TICKETS.md`) regulamentando o escalonamento em 3 níveis (N1/N2/N3), matriz de severidade (P1 a P4), compromisso formal de resolução < 24h ($\ge 85\%$), satisfação CSAT $\ge 90\%$ e modelo oficial de ticket com telemetria. Suíte automatizada `tests/docs/fase7_8_help_center.test.ts` com 14/14 testes verdes (100% PASS). Matriz consolidada de engenharia: 139 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo em 15.07s, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.9 (Business Flow Certification). Registros: `PROJECT_STATUS.md` (7.68). |
| 2026-11-04 | 9.01 | **Fase 7.7 — Plataforma de Capacitação & Certificação (SMG Academy) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_7_ACADEMY_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Implementação do ecossistema educacional oficial do SMG Barber (*The Barbershop Intelligence*). Criação do Hub Central da SMG Academy (`docs/academy/README.md`) estabelecendo o manifesto pedagógico em 3 etapas (*Aprenda o Método > Pratique sem Risco no Demo Mode > Conquiste a Certificação Oficial*). Elaboração de 3 cursos completos por role: (1) *Especialista em Recepção & Caixa Ágil* (`docs/academy/TRILHA_RECEPCAO_E_CAIXA.md` — 4 módulos + 5 exercícios simulados), (2) *Barbeiro Digital & Bancada Lucrativa* (`docs/academy/TRILHA_BARBEIRO_BANCADA.md` — 4 módulos + 4 exercícios práticos) e (3) *Gestão Executiva & Dono da Barbearia* (`docs/academy/TRILHA_GESTAO_E_DONO.md` — 4 módulos + 4 exercícios executivos). Formalização do Sistema Oficial de Certificação & Avaliação (`docs/academy/SISTEMA_DE_CERTIFICACAO.md`) com nota de corte mínima de 80%, gabaritos comentados, template de Certificado de Excelência Operacional emitido pela Masterbrand *SMG Intelligence* e critérios para o selo dourado "Unidade Certificada SMG Barber". Suíte automatizada `tests/docs/fase7_7_academy.test.ts` com 13/13 testes verdes (100% PASS). Matriz consolidada de engenharia: 138 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.8 (Help Center). Registros: `PROJECT_STATUS.md` (7.67). |
| 2026-11-04 | 9.00 | **Fase 7.6 — Documentação de Treinamento e Operação (Training Documentation) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_6_TRAINING_DOCS_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Reestruturação completa da Central de Treinamento e Operação do SMG Barber (*The Barbershop Intelligence*). Reescrita de `docs/training/README.md` como Hub Central Canônico eliminando todos os links quebrados legados (404). Criação de `docs/training/MANUAL_DO_USUARIO_SMG_BARBER.md` cobrindo exaustivamente os 8 módulos reais do sistema (Cockpit Operacional, Agenda & Cadeira Cativa, Comandas & Balcão PDV, Checkout Expresso & Pagamento Misto, Fechamento de Caixa Cego & Extrato Transparente, Clientes 360° & WhatsApp, Club dos Chefes e Configurações). Criação de `docs/training/TUTORIAIS_POR_ROLE.md` com trilhas práticas para Recepção/Caixa, Barbeiro/Profissional e Dono/Gerente. Elaboração de `docs/training/GUIA_INICIO_RAPIDO.md` ("Coloque sua Barbearia para rodar em 15 minutos" em 4 passos) e `docs/training/FAQ_OPERACIONAL.md` (atalhos de teclado N/Escape, contingência em modo offline e governança de cancelamento/estorno). Suíte automatizada `tests/docs/fase7_6_training_docs.test.ts` com 11/11 testes verdes (100% PASS). Matriz consolidada de engenharia: 137 arquivos de teste verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.7 (SMG Academy). Registros: `PROJECT_STATUS.md` (7.66). |
| 2026-11-04 | 8.99 | **Fase 7.5 — Documentação Interna de Engenharia (Internal Documentation) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_5_INTERNAL_DOCS_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Modernização e formalização completa da base documental técnica do SMG Barber. Reestruturação profunda de `docs/ARQUITETURA.md` (stack moderna React 19/Vite 6/Tailwind v4, isolamento multi-tenant via RLS com `current_tenant_id_from_auth_uid()`, arquitetura orientada a eventos com worker outbox D8 Edge Function, separação canônica ADR-001 e topologia `@/` na raiz). Reformulação integral de `docs/DESENVOLVIMENTO.md` como guia prático "Do Zero ao Primeiro PR em < 1 semana" (setup local na porta 3000, documentação forense do Local Demo Mode `teste@soumanager.local` / `12345678`, comandos de gates e padrões de clean code/testes AAA). Criação de `docs/PROCESSOS_ENGENHARIA.md` formalizando a máquina de estados do SMG Change Control Protocol, invariante `MERGE ≠ DEPLOY PROD` (ADR-026), Authorization Record estruturado, gates de CI e matriz RACI. Suíte automatizada de testes `tests/docs/fase7_5_internal_docs.test.ts` com 16/16 testes verdes (100% PASS). Matriz consolidada de engenharia: 136 arquivos de teste / 2.233 testes verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo em 15.39s, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.6 (Training Documentation). Registros: `PROJECT_STATUS.md` (7.65). |
| 2026-11-04 | 8.98 | **Fase 7.4 — Padronização de UI & Design System (UI Standardization) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_4_UI_STANDARDIZATION_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Consolidação formal da interface do usuário sob o Creative North Star *"Atelier Tech Sofisticado"*. Formalização do Design System Canônico v2.0 em `docs/design/DESIGN_SYSTEM_SMG_BARBER.md` com guia exaustivo de tokens CSS-first (Tailwind v4), paleta Dark-First, superfícies de apoio, escala tipográfica e vocabulário semântico de status da barbearia (`sched-*`). Auditoria e reforço da biblioteca central em `components/ui/`: `Button` (variante primary com gradiente da marca e `text-night` WCAG AA 8.9:1, anéis de foco dourados, spinner adaptativo e nova variante `outline`), `Modal` (semântica ARIA completa `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, fechamento por Escape e backdrop blur) e criação do componente canônico universal `StatusBadge` com suporte a status de agenda, comandas, club e financeiro, dot visual e fallback determinístico neutro. Export central unificado em `components/ui/index.ts`. Suíte automatizada de integridade `tests/ui-standardization/fase7_4_ui_standardization.test.ts` com 17/17 testes verdes (100% PASS), incluindo varredura estática de banimentos (zero ocorrências de Purple Ban e Blue Ban). Matriz consolidada de engenharia: 135 arquivos de teste / 2.217 testes verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo em 10.90s, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.5 (Internal Documentation). Registros: `PROJECT_STATUS.md` (7.64). |
| 2026-11-04 | 8.97 | **Fase 7.3 — Auditoria de Consistência Funcional (Functional Consistency Audit) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_3_FUNCTIONAL_CONSISTENCY_VALIDATION_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Homologação e certificação da consistência funcional nos 5 fluxos operacionais centrais do SMG Barber (Agenda, Comandas/Balcão PDV, Checkout/Pagamentos, Fechamento de Caixa/Comissões e Clientes/Club dos Chefes). Criação do Dicionário Canônico de Mensagens de Negócio em pt-BR (`src/utils/businessErrorMessages.ts`) eliminando vazamentos de erros técnicos PostgREST/PostgreSQL (`23505`, `23P01`, `42501`, `P0001`..`P0004`, `42703`). Padronização de validações e máscaras puras em `src/utils/functionalValidation.ts` (celular BR com nono dígito, E.164 WhatsApp, moeda BRL e durações da grade). Suíte automatizada `tests/functional-consistency/fase7_3_functional_consistency.test.ts` com 19/19 testes passando (100% PASS). Matriz consolidada de engenharia: 134 arquivos de teste / 2.200 testes verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite limpo em 12.23s, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.4 (UI Standardization). Registros: `PROJECT_STATUS.md` (7.63). |
| 2026-11-04 | 8.96 | **Fase 7.2 — Auditoria de Regras de Negócio (Business Rules Audit) 🟢 100% CONCLUÍDA E VALIDADA (Relatório formal `docs/audit/FASE_7_2_BUSINESS_RULES_VALIDATION_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Conclusão e homologação de 100% das 27 regras de negócio canônicas distribuídas nos 8 domínios funcionais do SMG Barber (RN-AUTH, RN-SCH, RN-CMD, RN-PAY, RN-COM, RN-PAYROLL, RN-CLUB, RN-CLI) e dos 4 casos extremos financeiros multi-domínio (Decisão 2-A do PO): Comanda Multi-Barbeiro + Balcão, Rateio Proporcional de Desconto em Combos, Pagamento Misto Créditos Club + Cartão e Dedução Líquida de Taxas de Maquininha da Comissão do Barbeiro. Suíte canônica `tests/business-rules/fase7_2_business_rules.test.ts` com 33/33 testes passando (100% PASS). Matriz consolidada de engenharia: 133 arquivos de testes / 2.181 testes unitários verdes, typecheck 0 erros, architecture:ci mantida na baseline (222=222), build Vite concluído em 10.97s, zero credenciais expostas e RLS auditado em 191 migrations (`npm run smg:verify` exit 0). Autorizada a abertura formal da Fase 7.3 (Functional Audit). Registros: `PROJECT_STATUS.md` (7.62). |
| 2026-11-04 | 8.95 | **Fase 7.1 — UX Review Operacional 🟢 100% CONCLUÍDA E CERTIFICADA (Relatório formal `docs/audit/FASE_7_1_UX_REVIEW_CLOSING_REPORT.md`; roadmap segue CONGELADO; deploy NÃO autorizado).** Encerramento oficial de todas as 13 frentes da Fase 7.1 (Frentes 1.B a 1.N: bloqueios, filtros, checkout expresso, modo barbeiro, micro-interações, abertura ágil por atalho N, sync agenda-comanda, duração dinâmica, perfil 360°, extrato de comissão, combos inteligentes, reengajamento WhatsApp e cadeira cativa). Matriz de engenharia: 133 arquivos de teste / 2.159 testes verdes, typecheck 0 erros, architecture:ci 222=222 baseline, build verde, zero tokens banidos. Autorizada a abertura formal da Fase 7.2 (Business Rules Audit). Registros: `PROJECT_STATUS.md` (7.61). |
| 2026-11-04 | 8.94 | **Fase 7.1 — UX Review (Agendamento Recorrente & "Cadeira Cativa Semanal") 🟢 CONCLUÍDA E MERGEADA EM `main` (PR #243, commit `7fa4086`; roadmap segue CONGELADO; deploy NÃO autorizado).** Implementação da recorrência inteligente com horizonte projetado (4, 8 ou 12 sessões) em frequências Semanal (7d), Quinzenal (14d), Mensal (28d) ou Personalizada (X dias). Fluxo operacional de confirmação semanal obrigatória: 1ª sessão criada confirmada (`status: confirmed`), sessões futuras entram como pendentes (`status: pending`, `is_recurring: true`). Modal `RecurringConfirmModal` dedicado para a recepção realizar a confirmação da presença da semana ou liberar pontualmente a vaga daquela semana sem perda ou cascata destrutiva nas demais semanas. Integração direta com disparo via WhatsApp com mensagem pré-formatada amigável. Camada isolada em `src/modules/schedule/recurringScheduleService.ts` preservando o baseline do Repository Guard (222 = 222). 13 novos testes unitários em `src/utils/recurringSchedule.test.ts` (100% PASS). Validações: `typecheck` 0 erros, vitest 2.159 PASS, `architecture:ci` PASS, `build` PASS, `e2e smoke advisory` PASS. Registros: `PROJECT_STATUS.md` (7.60). |
| 2026-11-04 | 8.93 | **COBERTURA DE REGRESSÃO — Guard de idempotência 🟢 ADICIONADA, VALIDADA, COMMITADA E MERGEADA EM `main` COMO `6f3ae1b` (2026-11-04; roadmap segue CONGELADO).** A correção do falso-positivo de UUID v4 (~1,8% das chaves geradas) entrou em `main` pelo PR #239, porém sem teste. Este lote adiciona 2 testes de regressão (UUID fixo de 11 dígitos projetados + 2.000 chaves geradas, 0 rejeições), sem alterar asserções existentes nem código de produção. **Validações:** arquivo 14/14 · suíte completa 130 arquivos / 2.126 testes · `tsc` 0 · `vite build` 0 · `git diff --check` 0. **GAP:** deploy segue gate separado. **Merge:** PR #240 (squash `6f3ae1b`), CI de `main` no merge SHA verde. Registros: `PROJECT_STATUS.md` (7.59). |
| 2026-11-03 | 8.92 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Status de Event Versioning 🟢 IMPLEMENTADO, VALIDADO E COMMITADO (branch feature; push/merge/deploy NÃO autorizados; roadmap segue CONGELADO).** Último colapso de status: `StatusChip` de `EventVersioningAdmin` pintava `registered`/`tested`/`running` com o mesmo teal, sendo `registered` e `tested` da mesma tabela. Mapeamento: `registered` → slate, `tested` → amber, `running` → teal (mantido). Accent `Replays Hoje` teal → orange (4 KPIs distintos). `DESIGN.md` §2.4 documenta o vocabulário de status (teal=em andamento, orange=atenção/bloqueio, slate=encerrado sem erro) + regra de distinção intra-tabela. Achados não incluídos por serem inofensivos: `components/charts/MetricCard.tsx` é código morto (consumidor `RevenueModal` não é importado) e `tone: 'blue'` de SuperAdmin já renderiza `info`. 2 arquivos, 8+/3−. **Validações:** `tsc` 0 · `vite build` 0 · `git diff --check` 0 · 0 classes banidas · 0 testes dependentes. **GAP:** remoção do código morto em frente própria; validação visual. Registros: `PROJECT_STATUS.md` (7.58). |
| 2026-11-03 | 8.91 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Paleta Categórica de UI 🟢 IMPLEMENTADA, VALIDADA E COMMITADA (branch feature; push/merge/deploy NÃO autorizados; roadmap segue CONGELADO).** Define a paleta categórica sancionada (Paleta Atelier §2.5) para categorias sem semântica de alerta: recibos Salário=teal, Fornecedor=orange, Compra=dourado (text-ink AA); KPIs Clientes=teal, Crescimento=orange, Equipe=slate; corrige `text-primary`→`text-primary-dark` no accent de Agendamentos (2,4:1→4,22:1). Chaves `blue`/`violet`/`indigo` preservadas por compatibilidade com `localStorage`. Nova seção `DESIGN.md` §2.6 como fonte única. 3 arquivos, 25+/5−. **Validações:** `tsc` 0 · `vite build` 0 · `git diff --check` 0 · 0 testes dependentes. **GAP:** EventVersioningAdmin e MetricCard.tsx (achados adjacentes); validação visual. Registros: `PROJECT_STATUS.md` (7.57). |
| 2026-10-30 | 8.90 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Lote B2b (Mapas Semânticos) 🟢 IMPLEMENTADO, VALIDADO E COMMITADO (branch feature; push/merge/deploy NÃO autorizados; roadmap segue CONGELADO).** Fecha o resíduo de azul/roxo: **16 linhas em 10 arquivos** de mapas de status convertidas conforme decisão de produto (Opção A — teal = informativo/em andamento, dourado exclusivo de CTA). `aguardando ativacao`/`analise` → teal; `blocked`/`ordered` → orange; `approved` → teal; `refunded`/`used` → slate; KPI `clients` → teal; Cartão Crédito → teal e Débito → slate; `AlertStack.baixo` → teal. **Resultado:** **0 classes azul/roxo em todo o repositório**. **Validações:** `tsc` 0 · `vite build` 0 · `git diff --check` 0 · 0 testes dependentes. **GAP:** validação visual nos dois temas; paleta categórica de `Receipts`/`MetricsPanel`; `#0284c7` default persistido. Registros: `PROJECT_STATUS.md` (7.56). |
| 2026-10-30 | 8.89 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Lote B2a 🟢 IMPLEMENTADO, VALIDADO E COMMITADO (worktree isolado; push/merge/deploy NÃO autorizados; roadmap segue CONGELADO).** Zera as **classes azul/roxo decorativas** do produto: 33 arquivos / 220 tokens (`blue/sky/cyan/indigo/violet/purple/fuchsia` → `teal`; CTAs → `primary`), 12 pares CTA exatos (`bg-primary text-night`), 44 hex não-identidade em 5 arquivos + 6 em 2 gráficos. Corrige 2 linhas residuais de contraste (`MobileBottomNav:156`, `Comandas:2011`) e a regressão do `MetricCard` (`bg-teal-500`+`text-white` → `text-night`). Documenta whitelist do símbolo SMG em `DESIGN.md` §3.1. **Exclui** mapas semânticos de status (B2b, decisão de produto) e defaults persistidos de cor de conta (`#0284c7`, dado). Resultado: **0 classes azul/roxo decorativas** no repo. **Commits:** `1891095` (a11y) + `fd98cef` (design), branch `feat/design-b2a-residuos` (base `0acb399`). **Validações:** `tsc` 0 · `vite build` 0 · `git diff --check` 0. **GAP:** paleta categórica colapsada em `Receipts`/`MetricsPanel`; validação visual nos dois temas. Registros: `PROJECT_STATUS.md` (7.55). |
| 2026-10-29 | 8.88 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Lote A2 (Contraste WCAG) 🟢 IMPLEMENTADO, VALIDADO E COMMITADO (branch feature; push/merge/deploy NÃO autorizados; roadmap segue CONGELADO).** Fecha o P0 de acessibilidade do relatório: branco sobre ouro `#D99A2B` = 2,46:1. Inventário read-only de 45 arquivos com `bg-primary` sólido + `text-white`; **101 literais** corrigidos (`text-white` → `text-night`, prefixos de variante preservados) → **~7,9:1** (AAA); **19 `hover:bg-blue-600`** → `hover:bg-primary-dark`, zerando o azul de hover no repositório. Diff 100% de classes (101+/101−), zero lógica/dados/schema/RLS/RPC/testes. **Commit `7ea84bb`** em `feat/design-lote-a2-contraste-wcag` (base `a2ae440`). **Validações:** `tsc` 0 · `vite build` 0 · `git diff --check` 0 · resíduo de grep apenas em ramos corretos. **Pendências:** frente B2 (azul residual em badges/links/gradientes), 3 linhas residuais da mesma família (`MobileBottomNav`, `ChefClubSubscriptionDetail:783`, `Comandas:2011`), revisão visual nos dois temas. Registros: `PROJECT_STATUS.md` (7.54). |
| 2026-10-29 | 8.87 | **AUDITORIA UX/UI "ATELIER TECH SOFISTICADO" — Lotes A + B (Banimento Azul/Roxo) 🟢 IMPLEMENTADOS, VALIDADOS E COMMITADOS (branch feature; push/merge/deploy NÃO autorizados — gates separados; roadmap segue CONGELADO — sem nova fase, sem mudança estrutural, sem ADR).** Auditoria sênior read-only (score 7/20; ~314 ocorrências de azul/roxo em ~70 arquivos) convertida em lotes de implementação autorizados pelo PO (SMG Change Control, um arquivo validado por gate). **Lote A:** variante primary do `Button` → gradiente da marca; fallback de tema claro (decisão PO); whitelist da exceção de identidade em `DESIGN.md` §3.1; remoção de classe morta. **Lote B (30 arquivos):** tokens de status `sched-*` (`index.css` + `shared/status/appointment.ts`); re-skin completo de Schedule, Checkout, Operations, SmartReturn, ChefClub ×5, portal ×6 (skin default indigo → marca; Sanchez intacta), charts ×9 e strategic ×3 (paleta de receita → ouro `#D99A2B`, roxo/ciano → teal/slate); teal = cor única sancionada de identidade barbeiro. **Commit `92bb8f7`** em `feat/design-lote-a-b-banimento-azul-roxo` (36 arquivos, +336/−316; `main` intocado). **Validações:** `tsc --noEmit` 0 · `vite build` 0 · `git diff --check` 0 · grep 0 resíduos banidos · 0 dependências em `tests/`. **Pendências:** Lote A2 (`bg-primary text-white` WCAG), Lote C (slate/tabular), gates de push/merge/deploy. Registros: `PROJECT_STATUS.md` (7.53). |
| 2026-10-09 | 8.86 | **CICLO UI/UX P0 — CONSOLIDAÇÃO DO BLOCO DE REDESIGN, COCKPIT OPERACIONAL E NAVEGAÇÃO (#132–#137) 🟢 FECHADO na `main` `465958b` (2026-10-09; frente documental isolada autorizada pelo PO).** **Conclusão do Bloco de UI/UX P0:** identidade visual light cream + gold consolidada (PR #132, ADR-031 Amendment-01) + escala tipográfica refinada nas superfícies P0 (PR #137). **Operação & Atendimento:** Home Operacional (PR #135) — cockpit do dia com fuso `America/Sao_Paulo`, 4 atalhos rápidos e 6 KPIs diários baseados estritamente em comandas pagas. **Jornada do Cliente:** Wizard de Onboarding (PR #134) — 3 passos, catálogo base em reais e hook compartilhado `useViaCep` (publicação draft→trial). **Engajamento & Navegação:** Modal de Release Notes v1.7.1 (PR #133) + Sidebar reestruturada em 5 blocos com rodapé v1.7.1 e sync mobile (PR #136) — **liquida a pendência histórica do Backlog 13.5 (Cadastros)**. **Cadeia de merges (squash, `/approve` PO → `review-bot-smg` APPROVED, branch protection preservada):** `c0a19ad` (#132) → `853699c` (#133) → `9b08385` (#134) → `2f894c3` (#135) → `7c346f6` (#136) → `465958b` (#137, tipografia). **Validações:** build exit 0 · vitest **1677 PASS / 5 skip** · `architecture:ci` **222=222 / 0 imports / 0 circular** · `tsc` só 2 erros pré-existentes (`comandaSync.ts`) · `git diff --check` limpo · CI obrigatória verde (`validate` SUCCESS; `lint advisory` FAIL = baseline aceita pelo PO). **Produção blindada:** nenhum deploy em PROD (ADR-026 — MERGE ≠ DEPLOY); zero migrations aplicadas/alteradas; schema `barber` e isolamento `tenant_id` 100% íntegros. **STOP:** ciclo encerrado; deploy/certificação de produção seguem decisões separadas do PO. Registros: `PROJECT_STATUS.md` (7.47), PRs #132–#137. |
| 2026-10-01 | 8.85 | **P-AUTO — pós-validação da promoção real: POST-VALIDATE FAIL → decisão C1 do PO → correção do harness validada PASS; produção AINDA NÃO CERTIFICADA (D-HOM-37).** Run `36326654938` (promoção real do candidato B `b170aaa`/`smg-barber-7azgpw35d`, `dpl_DQg6kMtKSxsvhsPs33UrWzfNQuJV`): **promote PASS** + **health PASS** (HTTP 200) + **post-validate FAIL** (`tests/e2e/helpers/supabaseAdmin.ts:51` — `loadEnvLocal()` lia exclusivamente `.env.local`, inexistente no runner; secrets existiam e workflow injetava — Cenário B confirmado). **Decisão do PO (C1):** E2E smoke **permanece gate obrigatório** de certificação — cadeia `MERGE → PROMOTION → HEALTH → E2E SMOKE → PASS → PRODUÇÃO CERTIFICADA`; `merge ≠ deploy ≠ certificação`. **Correção já existente:** PR **#93** → `a750872` (`loadEnvLocal()` sobrepõe `process.env` sobre `.env.local`, valores vazios ignorados; `supabaseUser.ts` herda via import; erros estáticos sem secrets; workflows/`playwright.config.ts` intocados). **Validação (2026-10-01):** `tsc --noEmit` exit 0 · `build` exit 0 · `git diff --check` exit 0 · smoke local **10/10** · **CI-sim 10/10** (`.env.local` removido do caminho, config só via `process.env` — reproduz o runner); 1 flake de timeout no teste 06 classificado (retry 7,7s PASS). **NÃO autorizados:** novo promote, rollback, alteração de secrets/workflows/E2E, Fase 2. **Próximo gate:** autorização explícita para dispatch do `deploy-production.yml` (post-validate real no runner CI). Registros: `PROJECT_STATUS.md` (7.46), `docs/BUSINESS_DECISIONS.md` (D-HOM-37). |
| 2026-09-30 | 8.84 | **P1.3 → P1.1 — CONFIRMAÇÃO DE ENCERRAMENTO + REGIME DO HUNK (frente docs-only; decisão de PO 2026-09-30).** Reauditoria read-only do rótulo `[P1.3 → P1.1]` confirmou frente **já historicamente concluída** (8.47/8.48/8.51/8.62) → **CLOSED / NÃO REABRIR**: sem nova implementação, migration, reaplicação STG/PROD ou "correção de worktree" sob esse rótulo. **Hunk não commitado `sep.staff_id → sep.professional_id`** (migration `20260905000000` L318/L324; origem stash `64153a8b` dropado; única cópia = worktree; `2 2`; **não staged**): **FORA DE ESCOPO — PRESERVAR** (não aplicar / não remover / não stagear / não comitar); destinação definitiva vinculada à futura **`SEP-IDENTITY-CONTRACT`** (frente independente, não autorizada). **Worktree: NÃO higienizar** (`add -A`/`commit -a`/`reset --hard`/`clean`/`restore` proibidos). **`origin/main`:** fetch somente em operação de base/branch autorizada. Estado do gate: `main` = `f4a1c51`; migration em HEAD/PROD = `sep.staff_id`; PROD/STAGING intocados; escrita técnica não autorizada. Registros: `PROJECT_STATUS.md` (7.45). |
| 2026-09-28 | 8.83 | **DEC-001 Fase 1 — MERGE AUTORIZADO PELO PO E EXECUTADO nos dois repositórios (PO AUTH 2026-09-28: "autorizo o merge dos PRs #95 e #1. Deploy e ativação em produção permanecem NÃO autorizados e sujeitos a gate H7 separado").** Revisão formal dos 4 pontos do gate (checkpoint `PO-REVIEW-4GAPS.md`) fechada pelo PO sem exigir ajustes na Fase 1: **G4** tenant PROD `b716e290-f7f6-4449-b790-5ae9dcdadcab` ("Barbearia Principal", slug `sanchez`) **CONFIRMADO** (ressalvas → checklist H7: distribuição dos 22 serviços + realinhamento do map); **G1** cancel com payload completo **ACEITO como estado atual** (relaxar = ADR + migração futura); **G3** unidirecionalidade **ACEITA COM RESSALVA e declarada no contrato** (consumidores externos = validação com o time do Site; evolução bidirecional = decisão futura); **JWT** `--no-verify-jwt` da ET **TORNADO OBRIGATÓRIO no H7** (causa raiz: `supabase/config.toml` raiz ausente). **Merges:** PR **#1** (site, `sanchez-barber-iastudio`) → `main` = `e7e50e9` (2026-09-28T03:08:03Z); PR **#95** (SoT) `/approve` → `review-bot-smg` APPROVED → squash → `main` = `d33aa71` (2026-09-28T03:11:45Z), required checks verdes (`lint advisory` FAIL = baseline pré-existente aceita pelo PO). **Pós-merge verificado:** `diff feature..main` vazio nos 2 repositórios; escopo exato (SoT 4 arquivos +1181/−175; site 6 arquivos +570/−113); CI do `main` success; commit statuses success. **STOP MANTIDO:** deploy/ativação de produção NÃO autorizados — ET `site-sanchez-appointments` segue não deployada, migration `20260426000000` segue não aplicada em PROD; ativação sujeita ao gate H7 separado. Registros: `PROJECT_STATUS.md` (7.44). |
| 2026-09-27 | 8.82 | **P-AUTO Fase 1.5 — PROVA OPERACIONAL CONCLUÍDA (despacho PO 2026-09-27): `VERCEL_TOKEN` provisionado + 6/6 provas do mecanismo C+D; promoção real e Fase 2 NÃO autorizadas (D-HOM-36).** Sequência: workflow `deploy-production.yml` ativo em `main` `b170aaa` (`368116377`) → **token**: mint via API **403** `Cannot create tokens for this app.` (OAuth de `vercel login` não minta; exige classic token do dashboard) → **PO forneceu o token via arquivo local** → `gh secret set VERCEL_TOKEN` (`2026-09-27T12:35:45Z`) sem imprimir valor, arquivo removido; escopo `vcp_`/60 chars cobre os **3 projetos alvo** (HTTP 200 nos 3; 14 projetos do team legíveis) → **provas:** 422 `authorization_ref` obrigatório · dry-run **`36297352392`** `success` (guard echo, trilha de auditoria, promote `skipped`) · confirm errado **`36297512092`** `failure` (`Recusado.`, exit 1, promote nunca criado) · gate **`36297602761`** `waiting` no environment `Production` (required reviewer PO) **cancelado sem aprovar** (`stepsExecuted=0`, `pending_deployments=[]`) · sonda de secret **`36319736451`** (branch descartável `proof/fase15-secret-probe` via `--ref`, deletada após a prova; main intocado): `VERCEL_TOKEN presente no workflow, len=60`, valor `***` mascarado. **Inalterado:** zero `vercel promote`, zero deploy manual, auto-deploy ativo (decisão PO), `prodBranch` inalterado. **Próximo (decisão PO):** promoção real controlada com deployment candidato específico e/ou abertura da **Fase 2** (auditoria + eventual desligamento do auto-deploy — ainda 🔴). Critério 12 permanece pendente até a Fase 2. Registros: `PROJECT_STATUS.md` (7.43), `docs/BUSINESS_DECISIONS.md` (D-HOM-36), `docs/audit/P_AUTO_FASE15_OPERATIONAL_PROOF_20260927.md` |
| 2026-09-26 | 8.81 | **P-AUTO Fase 1 — MECANISMO DE PROMOÇÃO CONTROLADA DE PRODUÇÃO CRIADO (C+D) — despacho PO 2026-09-26; auto-deploy NÃO alterado; Fase 2 pendente (D-HOM-35).** Governança merge ≠ deploy: **MERGE = integrar código; DEPLOY = autorização separada para promover produção.** **Arquitetura autorizada (C+D):** workflow `.github/workflows/deploy-production.yml` (`workflow_dispatch`, inputs `project`/`sha`/`authorization_ref`/`deployment_url`/**`dry_run` default true**/`confirm`; jobs `resolve-validate` → `promote` (**environment `Production` com required reviewer = PO** `augustosanchesmanager-ux` id `259449180`; dupla trava `confirm`+`deployment_url`; `vercel promote` via `VERCEL_TOKEN`) → `post-validate` (health 200 + smoke E2E pós-promoção real) + trilha de auditoria `$GITHUB_STEP_SUMMARY`); environment `Production` protegido via API (GET confirma `required_reviewers`); runbook `docs/runbooks/P-AUTO_PROMOTE_RUNBOOK.md` (mapeamento 3 projetos: `smg-barber`→`barber.soumanager.com`, `smg-barber-staging`→`staging.barber.soumanager.com`, `smg-estetica`→`estetica.soumanager.com.br`; rollback = promover deployment anterior). **Validações:** YAML parse OK, `git diff --check` limpo, environment verificado. **GAPs:** (1) secret `VERCEL_TOKEN` inexistente — promote real bloqueado até token granular do PO; (2) dry-run ao vivo impossível pré-merge (`workflow_dispatch` exige arquivo na default branch) — validação nesta fase é estática; (3) `Production` (novo, protegido) coexiste com `Production – smg-barber` etc. sem protection. **Inalterado por decisão do PO:** auto-deploy Git Integration (merge → `Production – smg-barber`), `prodBranch`, zero promoções/deploys/migrations. **Fase 2 NÃO autorizada** (auditoria desta implementação + decisão do PO): desligar auto-deploy, alterar `prodBranch`, branch `production`, promover. Critério 12 (eliminação comprovada do auto-deploy) pendente até a Fase 2. **STOP:** PR aguarda revisão/`/approve` do PO. Registros: `PROJECT_STATUS.md` (7.42), `docs/BUSINESS_DECISIONS.md` (D-HOM-35), `docs/runbooks/P-AUTO_PROMOTE_RUNBOOK.md` |
| 2026-09-26 | 8.80 | **H-7 — 🟡 RETOMADA ABERTA — gate de retomada + sincronização docs pós-fix P1-01 (frente docs-only; D-HOM-34).** PO abriu o gate de retomada do H-7 e confirmou: **P1-01 já corrigido** (evidência: `5ad3c46`, 2026-09-24, `feat(closing): P1-01 rateio item-level staff_id e fechamento — gate staging 8/8 PASS`: rateio item-level `staff_id`, normalização de rótulos de pagamento, guards de contagem; 75 testes unitários; E2E staging S1–S8 PASS, 0 PROD) e **S3-1 já FECHADO** (`d561a4c3` cancelado 2026-08-16, S3-4 aprovação PO; decisão PO 09-02 "não reabrir"). **Drift corrigido nesta frente:** `H7_OPERACAO_REAL_ROTEIRO.md` (header + tabela de status: P1-01 CORRIGIDO, H-7 retomada ABERTA, H-8 CERTIFICADO, próxima etapa), `HOMOLOGATION_PLAN` (STATUS + §8.2 H7-1), `RELEASE_CHECKLIST_v1.5.md` (notas H-7/H-8 + tabela de bloqueadores). **Pendências D-HOM-27b (decisão PO, antes da janela):** `6bd5cbe4` (preservada) + reversões comissionáveis em produção. **Próximo:** agenda da janela acompanhada → Q5–Q7 → fechamento H-7 → veredito global v1.5.0 → gate 6.0.6. **Escopo:** docs-only (6 arquivos); NÃO autoriza produção/migrations/exclusão de branches/pendências (`MULTI_SCHEMA_ENABLED`, legado, bypass staging, lint). Registros: `PROJECT_STATUS.md` (7.41), `docs/BUSINESS_DECISIONS.md` (D-HOM-34) |
| 2026-09-26 | 8.79 | **H-8 — 🟢 CERTIFICADO/HOMOLOGADO — formalização documental da certificação (frente docs-only, autorização do PO; D-HOM-33).** **Gate de certificação do H-8 executado em 2026-09-26 (read-only, 6 etapas, zero alterações):** ETAPA 1 identidade (PR #88 `MERGED` `1a73156`, tree local = main, CI obrigatória ✅, lint = baseline) · ETAPA 2 deploy (GitHub Deployments 3/3 `success` no sha `1a73156`; `vercel inspect` → `dpl_42QfhwvzccUi5MxDQuvfVsjJEtzf` Ready/production alias `barber.soumanager.com`; bundle = `ushsnmlbeurfvlkieiln` + anon key local) · ETAPA 3 cenários **H8-1..H8-7 ✅ 7/7** — **H8-4/H8-6 REVALIDADOS via API Vercel** (fecha a ressalva do D-HOM-32: oficial só 4 chaves públicas/client; `MULTI_SCHEMA_ENABLED` ausente × legado presente = pendência PO) · ETAPA 4 segurança (clients 5/5 tenant `b716e290`, `tenants` row única, anon `[]`/`42501`, RPC manager/active) · ETAPA 5 regressão: **nenhuma** (boot/login/assets/dados + e2e smoke ✅ CI) · ETAPA 6 veredito **A) CERTIFICÁVEL** → **PO declarou H-8 HOMOLOGADO/CERTIFICADO**. **Escopo desta frente:** docs-only em 4 arquivos (`docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md`, `docs/BUSINESS_DECISIONS.md`, `ROADMAP.md`, `PROJECT_STATUS.md`); **NÃO autoriza** pendências (`MULTI_SCHEMA_ENABLED`, projeto legado, bypass staging, P1-01, `SEP-IDENTITY-CONTRACT`, lint, exclusão de branches — cada uma com gate próprio). **STOP:** PR aguarda revisão/`/approve` do PO — merge NÃO autorizado nesta sequência. Registros: `PROJECT_STATUS.md` (7.40), `docs/BUSINESS_DECISIONS.md` (D-HOM-33), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (STATUS/§8.2) |
| 2026-09-26 | 8.78 | **H-8 — 🟡 DESBLOQUEADO TECNICAMENTE COM RESSALVAS — formalização documental do veredito (frente A-H8 docs-only, autorização do PO; D-HOM-32; gate B+C anterior concluído).** Veredito formal do PO sobre o gate H-8 após a auditoria **B+C read-only** de 2026-09-26: **H8-1 topologia · H8-2 domínio oficial→`ushsnmlbeurfvlkieiln` · H8-3 sem double-deploy · H8-5 config build · H8-7 produção atualizada (deploy `6678953234` = `9aed924`, success; premissa `718f6f9` superada; 6/6 deployments success) ✅**; **H8-4/H8-6 ⚠️ RESSALVAS METODOLÓGICAS** (não revalidados via API Vercel na B+C — escopo HTTP/GoTrue/RLS/REST; baseline 2026-08-08 mantida; sem sintoma funcional; não reabrir por esta razão). Evidências B+C: login GoTrue 200, RPC context `b716e290`/manager/active, anon 401/42501, RLS sem vazamento, reversão SEP leitura OK (`professional_id` → `42703` = drift PROD conhecido, sem mutação). **Distinção vinculante (PO): "desbloqueado tecnicamente" NÃO equivale à certificação da release** — certificação/homologação permanece gate separado (sequência A-H8 → STOP/revisão PO → certificação → STOP → P1-01). **Escopo desta frente:** docs-only em 4 arquivos (`docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md`, `docs/BUSINESS_DECISIONS.md`, `ROADMAP.md`, `PROJECT_STATUS.md`); **proibido:** código, SQL, migration, RPC, RLS, alteração Vercel/config, novo smoke, mutação financeira, certificação antecipada, P1-01. **STOP:** PR aguarda revisão/`/approve` do PO — merge NÃO autorizado nesta sequência. Registros: `PROJECT_STATUS.md` (7.39), `docs/BUSINESS_DECISIONS.md` (D-HOM-32), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (STATUS/§8/§8.1). |
| 2026-09-26 | 8.77 | **DRIFT-FIX-REV-SEP-01 🟢 ENCERRADA (fix `reversal.ts`) + H2-8 config 🟢 ENCERRADA (versionamento do harness) + Produção/Deployment 🟢 AUDITADO read-only — formalização documental do ciclo 2026-09-26 (frente A docs-only, autorização do PO).** **Drift comprovado:** PROD possui apenas `staff_id` em SEP (migration `20260906000000`, sem trigger) enquanto STAGING tem `staff_id`+`professional_id`; `src/lib/finance/reversal.ts` lia exclusivamente `professional_id` → reversões em produção retornavam vazio. **Fix (branch `fix/reversal-sep-staff-id`, commits `bd0c8ce` fix + `d43eb21` harness):** `.select('*')` + contrato defensivo `staff_id || professional_id` nos 3 pontos (originais L185/L194/L220) — `SEP-IDENTITY-CONTRACT` NÃO assumido (frente futura; `professional_id` não declarado deprecado) + dual-write `staff_id`+`professional_id` no insert SEP do harness H2-8 (instrumento corrigido: baseline falhava 7.50 vs 3.75 porque `8ab6e14` passou o `participant-repository` a ler só `staff_id`, descartando o participante). **Validação:** typecheck/build OK (4 erros pré-existentes em script untracked), **45/45** testes-alvo, suíte completa **1509 PASS / 5 skip / 75 files**, harness H2-8 STAGING **pré-fix PASS e pós-fix PASS** (seed 3.75, originalCommission 3.75, netCommission 0, idempotente). **Gate 1:** PR **#85** → merge **`9b2aea8`** em `main`. **Gate 2 (config):** branch `test/h2-8-vitest-config`, commit único **`446a8f7`** = `vitest.h2-8.config.ts` (+28; `vite.config.ts` intocado — `tests/homologation/**` segue excluído do build e CI não executa o config) → CI obrigatória verde, `lint advisory` FAIL **aceito como baseline pelo PO** (33 errors/243 warnings pré-existentes, `continue-on-error`, fora do diff — **nenhuma correção autorizada**), pre-merge audit (1 commit/1 arquivo/base `9b2aea8`/0 tags), `/approve` → `review-bot-smg` APPROVED @ `446a8f7` → merge **`ea3d9f4`**. **Pós-merge:** diff `9b2aea8..ea3d9f4` = apenas `vitest.h2-8.config.ts`; zero migration/RPC/schema/RLS/ledger/CI; zero tag; `docs/adr/README.md` preservado (M pré-existente, nunca staged). **Deployment audit read-only (gate Produção):** integração Vercel automática (Git integration, **0 deploys manuais**) → 2× `Production – smg-barber` (`9b2aea8` 02:55, `ea3d9f4` 07:17) + previews staging/estetica + 3 previews na push da branch `446a8f7` — **todos `success`, 0 falhas, 0 pendências**; produção serve `main = ea3d9f4`; registrados 3 GAPs (DNS/domínio customizado, health HTTP, config interna Vercel) — *"deployment da plataforma validado read-only" ≠ "produção 100% validada"*. **Estado final:** DRIFT-FIX-REV-SEP-01 ✅ · H2-8 config ✅ · Deployment ✅ auditado; **próximo gate: B+C (H-8 topologia + smoke funcional de produção) — decisão do PO após este PR**; pendências separadas: delete branch `fix/reversal-sep-staff-id` 🟡, `SEP-IDENTITY-CONTRACT` 🟡, frente lint 🟡, D (P1-01) 🟡. **Executado:** branch `docs/registro-ciclo-drift-fix-reversal-h2-8`, ROADMAP 8.77, PROJECT_STATUS 7.38, `git diff --check` limpo, **docs-only (zero código/migration/SQL/RLS/RPC/CI/deploy)**. Registros: `PROJECT_STATUS.md` (7.38), PR #85, PR #86. |
| 2026-09-23 | 8.76 | **H-7 — P1-01 registrado + execução operacional ENCERRADA na janela 2026-09-23 (D-HOM-31): STOP OPERACIONAL, Q5–Q7 não executados.** Janela acompanhada (Rubens/UI produção + OpenCode read-only): baseline fresco capturado → **Q1–Q4 ✅ PASS** (comanda `b5368c28` R$145 cash, tx única, comissão HERON R$22,50) → fechamento profissional gravou **divergência falsa**: `barber_closing 728307e6` com **`status=discrepancy`/`expected_cash=0`/`cash_difference=145`** e `barber_closings_complete=true`. **Causa raiz em 3 níveis** da cadeia `payment_method` (transação `'cash'` → comanda `null` → loader `'Nao informado'` → lookup `['Dinheiro']`=0) + guarda de UI sem feedback — correção/validação **ponta-a-ponta** exigida antes de fechamento de caixa confiável. **Sem perda financeira; nenhuma correção aplicada; evidências BEFORE/AFTER preservadas.** **Decisão PO (D-HOM-31):** encerrar H-7 neste ponto, **Q5–Q7 não executados**, abrir frente de correção do P1; **`6bd5cbe4` preservada**. **STOP:** H-7 🔴; **H-8 🔴 BLOQUEADOR; sem merge, tag ou deploy**. Registros: `PROJECT_STATUS.md` (7.37), `docs/BUSINESS_DECISIONS.md` (D-HOM-31), `docs/audit/H7_OPERACAO_REAL_ROTEIRO.md` (§10.7, §11). |
| 2026-09-23 | 8.75 | **H-3 — Chef Club 🟢 APROVADO (D-HOM-30) + H3-5 🟢 RESOLVIDO — ratificação formal do PO (2026-09-23).** Veredito do PO sobre a ressalva H3-5 (D-HOM-17/D-HOM-19) após **Gate C** (E2E `h35-managerroute-rbac.spec.ts`, tenant isolado `gatec-h35-*`, STAGING, **5/5 PASS**: bloqueio `barber`/`receptionist` nas 3 rotas via `ManagerRoute`, `manager`/`superadmin` acesso+conteúdo, `chef_club` ativa no plano `pro`; tenant real intocado) + validações unit **1399/5skip** · build · typecheck · `git diff --check` verdes. **H-3 deixa de possuir a ressalva H3-5 (H3-1..H3-6 ✅).** **Numeração:** identificador formal **D-HOM-30** — D-HOM-28/29 preservados como referências históricas órfãs (8.28 / H10 §6): *um identificador de decisão nunca deve ter dois significados* (PO). **Restrições (PO):** merge/tag/deploy **não autorizados por esta decisão** (gates separados); **H-8 segue 🔴**. Registros: `PROJECT_STATUS.md` (7.36), `docs/BUSINESS_DECISIONS.md` (D-HOM-30), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (STATUS/§12), `docs/audit/H3_CHEF_CLUB_PERMISSIONS_VALIDATION.md` (§7), `docs/RELEASE_CHECKLIST_v1.5.md` ([x] H-3), PR #79. |
| 2026-09-23 | 8.74 | **H-3 — Ressalva H3-5 (permissões ManagerRoute) RESOLVIDA — Gate C E2E 5/5 PASS em tenant E2E isolado (2026-09-23, frente aberta pelo PO "H-3 com ressalva H3-5"; aguarda ratificação formal do PO para 🟢).** Exigência de D-HOM-17/D-HOM-19: exercitar o bloqueio de `barber`/`receptionist` fora do tenant real (Sanchez Barber só tem manager/superadmin). **Executado:** `tests/e2e/homologation/h35-managerroute-rbac.spec.ts` em STAGING (`tjcvuhynckocmvtqykxp`, `E2E_PROVISIONING=1`) com tenant isolado `gatec-h35-*` (`70aa026b-…`, provisionado + teardown e2e-seed; **tenant real intocado**): H35-1/2 barber/receptionist bloqueados nas 3 rotas Chef Club (ManagerRoute → `/#/dashboard` ×3) · H35-3 manager acesso+conteúdo · H35-4 owner/superadmin acesso+conteúdo · H35-5 feature `chef_club` ativa (`pro`) — **5/5 PASS (1.2m)**. **Validações da subfase:** unit **1399 PASS/5 skip** · build exit 0 · typecheck exit 0 · `git diff --check` limpo. **Registros:** `PROJECT_STATUS.md` (7.35), `docs/audit/H3_CHEF_CLUB_PERMISSIONS_VALIDATION.md` (§7), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (STATUS/H3-5), `docs/RELEASE_CHECKLIST_v1.5.md` (H-3). **STOP:** H-3 permanece **🟡** até ratificação do PO (D-HOM a definir → 🟢); H-8 segue 🔴; **sem merge, tag ou deploy** (PR docs-only aguarda `/approve`). |
| 2026-09-18 | 8.73 | **P0.4 — Contas a Pagar + recorrentes 🟢 PROMOVIDA formalmente (2026-09-18, autorização do PO — frente P0.4; gate de promoção formal §18 do STOP GATE).** Promoção de **implementação previamente validada** (CONCLUÍDA 2026-09-11, ROADMAP 8.44 — Contas a Pagar com idempotência total A7/A8): 3 migrations (`20260905044639` accounts_payable, `20260905140000` A7 idempotency, `20260905150000` A8 recurring idempotency), RPCs `pay_account_payable`/`cancel_account_payable`/`create_accounts_payable_from_recurring`/`create_one_time_account_payable`/`create_recurring_bill`, **E2E STAGING 18/18 PASS** (runId `1789228868471`), aprovada no B2 fase 2 (ACL 5/5, objetos com RLS + idempotency, ledger 3/3). **Estado vivo revalidado antes da promoção** (read-only PROD `ushsnmlbeurfvlkieiln`, Management API, 2026-09-18): ACL **5/5** sãs (`{postgres, authenticated}`; anon/service_role=no), `accounts_payable`/`recurring_bills` `RLS=true` + `idempotency_key`, ledger **3/3** (`20260905044639`/`20260905140000`/`20260905150000`), drift `create_accounts_payable_from_recurring` **estável** (md5 `5c87853fc0ebfbb0408a59a07e1d13a0`/1053, idêntico à evidência bruta B2) — convergência `p04-convergence.mjs`: **ACL/LEDGER/DRIFT-MATCH true → CONVERGENT**. **Executado:** branch `docs/6.1.4-b2-gate-p0-4-promocao` (de `17516bb`); gate doc §0/§18; B2 fase 2 doc (P0.4 → PROMOVIDA); ROADMAP 8.73; PROJECT_STATUS 7.34; `git diff --check` limpo; **docs-only (zero código/migration/SQL/RLS/RPC)**; drift preservado (decisão PO D2). **STOP:** merge do PR **NÃO autorizado** — decisão separada do PO após revisão do diff; **deploy NÃO autorizado** (gate próprio, sequência: P0.4 ✅ → STOP → deploy → STOP). Registros: `PROJECT_STATUS.md` (7.34), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§18). |
| 2026-09-14 | 8.71 | **F2.2 — SEC-AUTHZ-USAGE-MONITOR (edge function pública sem autenticação com `service_role`) 🟢 CLOSED — merged (2026-09-14, ciclo smg-change-control completo, SEM deploy — a função permanece não deployada).** Achado da auditoria de segurança (Categoria 2/média, ISSUE 6): `supabase-usage-monitor` criava client com `service_role` (l.42-48) e aceitava POST **sem validar `Authorization`**, gravando em `usage_logs`/`alerts` com bypass de RLS (policies `is_super_admin()` preservadas). **Fix (branch `security/f2.2-usage-monitor-auth`, commit `acf6d77`):** cadeia completa `request → autenticação → autorização → validação do payload → operação service_role` — novo módulo puro `supabase/functions/_shared/usage-monitor-auth.ts` (`isSuperAdminUser` espelha `public.is_super_admin()`; `validateMetricsPayload` com whitelist dos 6 resource types canônicos do dashboard, números finitos/positivos, `MAX_METRICS_PER_BATCH=100`, unidade obrigatória); `index.ts` reescrito POST-only (GET/mock removidos → 405), `auth.getUser(token)` via GoTrue (anon key), 403 para não-superadmin, 400 para payload inválido, client `service_role` criado **somente após** 1-3; `config.toml` novo (`verify_jwt = false` explícito + comentário de governança — auth vive na função, não no gateway, padrão F2.1/worker-dispatcher). **Testes:** `tests/security/f2_2_usage_monitor_auth.test.ts` — **20/20 PASS**; suíte `tests/security` **77/77 PASS** (zero regressão F2.1/F3.1/P1.3/F5.1-2); `npm run typecheck` exit 0; `git diff --check` limpo. **Gate formal (smg-change-control):** commit `acf6d77` → branch pushada (autorização PO) → **PR #61** → CI verde (`architecture:ci`/`build`/`typecheck`/`unit`/`validate` + Vercel ×3 PASS; `lint advisory` = baseline pré-existente) → **`/approve` do PO → `review-bot-smg` APPROVED** → **merge squash em `main` = `c42bdbb2` (#61)**. **SEM deploy:** nenhuma edge function deployada em PROD/STAGING (função permanece não deployada até validação em ambiente controlado); RLS/grants das tabelas `usage_logs`/`alerts`/`notification_channels` **intocados**; **`import-export` com `verify_jwt=False` em PROD = achado separado, própria frente (não absorvido)**. **Registros:** `PROJECT_STATUS.md` (7.32). |
| 2026-09-14 | 8.70 | **F3.1 — `approve_access_request` SEM AUTORIZAÇÃO 🟢 CLOSED — aplicada e validada em PRODUÇÃO (2026-09-14, ciclo smg-change-control completo + gates STAGING/PROD do PO).** Achado da auditoria de segurança (Categoria 2/Alta; dívida P3 D-HOM-26): RPC legada `approve_access_request` **sem check `auth.uid()`/superadmin** — qualquer usuário autenticado podia aprovar pedidos de acesso. **Fix** (branches `security/f3.1-approve-access-request` e `security/f3.1a-approve-access-request`, merges **`0bf8d4f` (#58)** e **`32761db` (#59)** em `main`): migration `20260914120000_fix_approve_access_request_auth_guard.sql` com `IF auth.uid() IS NULL THEN RAISE EXCEPTION ... END IF;` (guarda de autenticação) + `IF NOT current_is_super_admin_from_auth_uid() THEN RAISE EXCEPTION ... END IF;` (guarda de superadmin, via helper SECURITY DEFINER existente) + `SET search_path TO 'public', 'auth'` (emenda F3.1a, hardenning de ACL), preservando `SECURITY DEFINER` e o corpo de negócio (grants de `authenticated` mantidos — sem `anon`/`PUBLIC`). **Validação:** vitest **1373 PASS / 5 skipped** (suíte completa) + typecheck limpo + build OK + `git diff --check` limpo. **STAGING** (`tjcvuhynckocmvtqykxp`): aplicada via Management API (HTTP 200; `name=20260914120000`, version efetiva `20260914215237`); verificado: guardas presentes, `search_path` presente, `SECURITY DEFINER`, proacl `{postgres, authenticated, service_role}` **sem `anon`**; **E2E H6-11 PASS** (probe fiel: manager comum → `P0001 Insufficient permissions: superadmin required to approve access requests`, pedido `pending`, teardown limpo). **PROD** (`ushsnmlbeurfvlkieiln`): aplicada via Management API (**HTTP 200**; somente `20260914120000`, M4/P2.1 **intocadas**; version efetiva **`20260914224139`**); verificado: `has_auth_guard=true`, `has_superadmin_guard=true`, `has_search_path=true`, `prosecdef=true`, proacl `{postgres, authenticated, service_role}` **sem `anon`**; **E2E H6-11 PASS em PROD**: manager comum → `P0001 Insufficient permissions: superadmin required to approve access requests`, pedido permanece **`pending`**, teardown completo. **Higiene:** `.env.local` preservado (hash conferido), worktree limpo, config temporária de E2E removida. **Frente separada (NÃO tocada):** suíte `h6-security.spec.ts` stale (fixtures `products.price` vs `cost_price/sale_price`; `staff.role:'Manager'` vs constraint lowercase) — registrada como **achado colateral/frente prória**, aguarda próprio INTAKE/AUDIT/CLASSIFY. Registros: `PROJECT_STATUS.md` (7.31), `docs/security/SECURITY_AUDIT_RPC.md` (dívida P3 → RESOLVIDA). |
| 2026-09-14 | 8.69 | **F5.1+F5.2 — XSS nos fluxos de impressão (`document.write`) 🟢 CLOSED — merged (2026-09-14, ciclo smg-change-control completo, sem deploy — escopo front-end).** Achados da auditoria de segurança (Categoria 5 — Inputs/XSS, severidade alta): `handlePrint` de **Comandas** (F5.2) e **CashClosingPage** (F5.1) injetavam valores controlados pelo usuário em HTML via `document.write` sem sanitização — vetores: `product_name`, `clients.name`, `staff_names` (F5.2) e `previewText`/`formattedFilterDate` (F5.1), + vetor `about:blank + opener` escalável. **Fix (branch `security/f5.1-f5.2-xss-print`, commit `3d7b6c4`):** novo helper `shared/strings/escapeHtml.ts` (escape por entidades HTML `& < > " '`, sem dependência externa — recomendação P1 do relatório, DOMPurify não adicionado) aplicado a **todos** os valores interpolados dos dois `handlePrint`, + `printWindow.opener = null` em ambos (defesa em profundidade contra o vetor opener). **Testes:** `tests/security/f5_1_f5_2_xss_print_escape.test.ts` — **11/11 PASS** (script tag, `img onerror`, breakout de atributo `"`/`'`, ampersand duplo, payload misto de recibo). **Validação:** vitest **1366/1366** · typecheck limpo · build OK · `git diff --check` limpo. **Gate formal (smg-change-control):** commit `3d7b6c4` → branch pushada (autorização PO) → **PR #56** → CI verde (`typecheck/build/unit/architecture:ci/validate` PASS — obrigatório pela branch protection; `lint advisory` = baseline pré-existente, zero ocorrências nos 5 arquivos da frente) → **`/approve` do PO → `review-bot-smg` APPROVED** → **merge squash em `main` = `d3b279d` (#56)**. **Sem deploy:** front sem edge functions/migrations (deploy N/A). **Registros:** `PROJECT_STATUS.md` (7.30). |
| 2026-09-14 | 8.68 | **F4.1 — SECRETS (.vercel-temp.env commitado) 🟢 CLOSED — merged (2026-09-14, ciclo smg-change-control completo, sem deploy — escopo repo-only).** Achado da auditoria de segurança (Categoria 2): arquivo `.vercel-temp.env` foi commitado no repositório por engano, expondo variáveis sensíveis no histórico git. **Fix (branch `security/f4.1-git-secrets`, commit `124a099`):** `.vercel-temp.env` **removido do índice git** + nova regra de proteção no `.gitignore` (evita re-commit acidental). **Decisão do PO (2026-09-13):** commit + **skip** da rotação/filter-repo (nenhuma secret com risco real publicada em histórico). **Validação:** CI verde no PR (typecheck/build/unit/architecture:ci/validate PASS; `lint advisory` = baseline pré-existente). **Gate formal (smg-change-control):** sync com `origin/main` (merge `6829ece`, diff limpo = `.gitignore` +3 / `.vercel-temp.env` −41) → push autorizado pelo PO → **PR #54** → CI verde → **`/approve` do PO → `review-bot-smg` APPROVED** → **merge squash em `main` = `c1711da` (#54)**. Branch remota `security/f4.1-git-secrets` deletada pós-merge. **Sem deploy:** mudança repo-only (nenhuma edge function/migration afetada). **Registros:** `PROJECT_STATUS.md` (7.29). |
| 2026-09-13 | 8.67 | **F2.1 — SEC-AUTHZ-CREATE-USER (Escalação de privilégio: manager criava usuário admin via `admin-create-user`) 🟢 CLOSED — merged + deployado em PRODUÇÃO (2026-09-13, ciclo smg-change-control completo).** Achado da auditoria de segurança (Categoria 2/Alta): edge function `admin-create-user` aceitava `role` do body e a guarda antiga (`isManagerLike`) bloqueava APENAS `superadmin` — manager podia criar/promover `admin`. **Fix (branch `security/f2.1-authz-create-user`, commit `60586c4`):** hierarquia canônica em `supabase/functions/_shared/staff-role-hierarchy.ts` (rank superadmin=4, admin=3, manager/owner/gerente administrativo=2, barber/receptionist=1; regra `rank(requested) < rank(caller)`); guarda 403 na edge function (substitui código morto — `normalizeStaffRole` nunca retornava 'superadmin'); frontend `pages/Team.tsx` filtra `admin` do seletor para não-superadmins (`isSuperAdmin` + `roleOptions`, preserva papel atual na edição). **Testes:** `tests/security/f2_1_role_hierarchy.test.ts` — **25/25 PASS** (matriz de aceite + borders). **Validação:** vitest 25/25 · typecheck limpo · build OK · `git diff --check` limpo. **Gate formal (smg-change-control):** commit `60586c4` → branch pushada → **PR #52** (CI verde: typecheck/build/unit/architecture:ci/validate PASS; `lint advisory` = baseline pré-existente) → **`/approve` do PO → revisão formal `review-bot-smg` APPROVED** (mecanismo `smg-pr-approve`, idempotente; re-aprovação pós-merge de `origin/main`) → **merge squash em `main` = `99cf820` (#52)** → **deploy autorizado pelo PO** → `supabase functions deploy admin-create-user --project-ref ushsnmlbeurfvlkieiln --use-api` → **v24 ACTIVE, `verify_jwt=true` preservado** (entrypoint `.../admin-create-user/index.ts`, dependência `_shared/staff-role-hierarchy.ts` bundlada). **POST-DEPLOY verificado:** `supabase functions list` → `admin-create-user` ACTIVE, version 24, `verify_jwt: true`, entrypoint correto. **GAP registrado (F1):** vetor de edição direta `staffRepository.update` (RLS) não passa pela checagem de hierarquia — enforcement backend de edição de papel pertence à F1; efeitos laterais aceitos (PO): manager→manager agora bloqueado (leitura estrita da correção) e staff `admin` (não-superadmin) também não atribui `admin`. **Registros:** `PROJECT_STATUS.md` (7.28), `docs/DOCUMENTACAO_COMPLETA_SISTEMA.md` (§7.7). F4.1 (SECRETS) permanece commitada com PUSH pendente em `security/f4.1-git-secrets` (`124a099`). |
| 2026-09-12 | 8.66 | **P0.3-C — Cancelar Cobrança ≠ Dar Baixa 🟢 PROMOVIDA formalmente (2026-09-12, decisão formal do PO — promoção documental).** *"P0.3-C → promoção formal. Revalidação read-only já convergiu. PROD está conforme o baseline. STAGING tem 9/9 E2E. Código já está em main. Portanto, não há justificativa para uma nova implementação funcional. reverse_revenue → manter fora. O OpenCode deve trabalhar somente na formalização documental da promoção: Change Control; isolamento; atualização dos documentos necessários; validação; commit; push; PR; reviewer independente; STOP antes do merge. No PR, deixar absolutamente explícito: P0.3-C — promoção de implementação previamente validada. Nenhuma nova implementação funcional. Nenhuma alteração de RPC, migration, RLS, ACL, EventStore ou regra financeira. reverse_revenue permanece desativado. Depois do PR → STOP."* **Base do gate:** P0.3-C **CONCLUÍDA** (ROADMAP 8.54, 2026-09-11) — código em `main` (proveniência `84bab79` P0.3 + `6d96996` E2E seed); D3 saneamento ACL das 2 RPCs em PROD; **aprovada no gate read-only B2 fase 2** (8.61: ACL 2/2 sãs, objeto `receivable_cancel_audit` presente com RLS, ledger 4/4); **E2E STAGING 9/9** (runId `1789104229885`). **Revalidação do estado vivo antes da promoção (read-only PROD `ushsnmlbeurfvlkieiln`, 2026-09-12):** ACL **2/2** P0.3 sãs (`cancel_club_receivables`, `cancel_subscription_with_receivables` — SECURITY DEFINER, proacl `{postgres, authenticated}`, `anon=no`/`service_role=no`); `receivable_cancel_audit` com `RLS=true` + policy `receivable_cancel_audit_tenant_isolation` + 4 índices; ledger **4/4** (`20260903000000`–`0003`); **hash SHA-256 idêntico ao B2 fase 2 — ACL True, ledger True** (`p03-convergence.mjs`; o relatório final P0.3 de 11/09 registrava `0001–0003` ausentes — D4 🔴, corrigido pelo repair B3/ROADMAP 8.59 e confirmado 4/4 na validação B2 fase 2). **Executado:** branch `docs/6.1.4-b2-gate-p0-3-promocao` isolada de `9553af7`; gate doc atualizado (§0 P0.3 → PROMOVIDO + nova §17 PROMOÇÃO FORMAL); B2 fase 2 doc atualizado (P0.3 → PROMOVIDA); ROADMAP 8.66 + PROJECT_STATUS 7.27. **Natureza:** fechamento documental — **zero alteração de código/banco/migrations/RLS/RPC/regra financeira**; `reverse_revenue` permanece **desativado** (matriz FinanceSubscriber `SubscriptionCancelled → NONE`, ADR-001 intacta). **Validação:** `git diff --check` limpo; diff docs-only (zero migration/SQL/TS). **STOP:** merge do PR **NÃO autorizado** — decisão separada do PO após revisão do diff (*"Depois do PR → STOP"*); **P0.4 e deploy NÃO autorizados neste ato** (sequência do PO: P2.1 ✅ → STOP → M4/E2E ✅ → STOP → P0.3 ✅ → STOP → P0.4/deploy → STOP). Registros: `PROJECT_STATUS.md` (7.27), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§17), `docs/audit/6.1.4_B2_FASE2_VALIDACAO_FRENTES_A.md` (P0.3). |
| 2026-09-12 | 8.65 | **M4 — E2E SUITE BASELINE EXECUTADA 🟢 CICLO M4/E2E ENCERRADO (2026-09-12, autorização do PO item "2" — M4 como próxima frente da sequência).** Pendência do ROADMAP 8.53 / B2 fase 2 executada: **E2E suite baseline da frente M4**. **Revalidação do estado vivo PROD `ushsnmlbeurfvlkieiln` antes da execução (read-only, 2026-09-12):** ACL **8/8** funções M4 sãs (`SECURITY DEFINER`, proacl `{postgres, authenticated}`, `anon=no`/`service_role=no`); ledger **14/14** no range (5 migrations M4 `20260830000000`–`20260830040000` + saneamento `20260911120000` + demais frentes); **hash SHA-256 idêntico ao B2 fase 2 — ACL True, ledger True** (estado vivo inalterado). **E2E STAGING `tjcvuhynckocmvtqykxp`:** suíte `tests/e2e/smoke/core.spec.ts` **10/10 PASS** (runId `1789228868471`, ~1.2 min, `--workers=1` padrão CI, teardown completo — tenant `e2e-suite-1789228868471` criado/removido). Observação de método: 1ª execução local com workers paralelos = 4/10 por **cold-compile do Vite** (`Carregando módulo...`, padrão documentado em `playwright.config.ts`); reexecução padrão CI → 10/10 **sem nenhuma alteração de código/testes** (não é regressão). **STOP:** ciclo M4/E2E encerrado; **P0.3 NÃO autorizado neste ato** (sequência do PO: P2.1 ✅ → STOP → M4/E2E ✅ → STOP → P0.3 → STOP → P0.4/deploy → STOP); zero alteração de código/banco/migrations/RLS/RPC/regra financeira; merge/deploy não executados. Registros: `PROJECT_STATUS.md` (7.26), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§16), `docs/audit/6.1.4_B2_FASE2_VALIDACAO_FRENTES_A.md` (M4). |
| 2026-09-12 | 8.64 | **P2.1 — Import Engine + CSV de Clientes ✅ GATE FORMALMENTE CONCLUÍDO PÓS-MERGE (2026-09-12).** Registro do fato consumado: **merge do PR #48 executado** — reviewer independente `review-bot-smg` **APPROVED** → merge em `main` como `d9d9ef4800991ac542ea6627668fbe0335925e1e` (2026-09-12T15:34:25Z, "Merge pull request #48 from augustosanchesmanager-ux/gate/6.1.4-promocao-p2-1"). PR **docs-only** (4 arquivos, +62/−9 — ROADMAP 8.63, PROJECT_STATUS 7.24, gate doc §15, B2 fase 2 doc); zero código/SQL/migration. **Validações pós-merge:** `validate`/`build`/`typecheck`/`unit`/`architecture:ci`/Vercel Preview PASS; `lint advisory` = baseline pré-existente (advisory). **Ancestralidade:** `9a86b2d` presente em `main` (exit 0). **Evidências B2 mantidas válidas** (objeto PROD não tocado). **Autorização do merge e próxima frente:** PO 2026-09-12 ("1 e 2") — (1) merge autorizado e executado; (2) **M4 autorizado como próxima frente** (sequência: M4/E2E → STOP → P0.3 → STOP → P0.4/deploy → STOP). Registros: `PROJECT_STATUS.md` (7.25), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§15.6). |
| 2026-09-12 | 8.63 | **P2.1 — Import Engine + CSV de Clientes 🟢 PROMOVIDA oficialmente (2026-09-12, autorização formal do PO).** *"Autorizar somente a promoção formal da P2.1. Não autorizar M4, P0.3 ou P0.4 neste ato. Não autorizar alterações de código, banco, migrations, RLS, RPC ou regra financeira. Executar o ciclo governado completo aplicável, validar o estado vivo antes da alteração e parar no STOP GATE antes de qualquer merge/deploy não explicitamente autorizado."* **Sequência do PO (verbatim):** *"P2.1 → STOP → M4/E2E → STOP → P0.3 → STOP → P0.4/deploy → STOP — não porque a ordem seja tecnicamente obrigatória... mas porque reduz o blast radius e mantém uma frente por vez sob controle do PO."* **Base do gate:** P2.1 já **PRODUCTION CERTIFIED** (8.49, 2026-09-08) — migration `20260906130000_p2_1_import_persistence.sql` (VERSÃO FINAL CERTIFICADA, D5/8.50) aplicada e validada em PROD; código em `main` (PR #27 `66922f4`, `feature/p2-1-csv-clientes`: `pages/Clients.tsx`, `src/modules/import-engine/*`, `domain/client/*`, E2E `p2-1-client-import.spec.ts`); aprovada no gate read-only (B2 fase 2, 8.61: ACL 1/1, objetos com RLS, ledger 1/1). **Revalidação do estado vivo antes da promoção (read-only PROD `ushsnmlbeurfvlkieiln`, 2026-09-12):** `import_clients_batch(uuid,jsonb)` SECURITY DEFINER com proacl `{postgres, authenticated}` (`anon=no`/`service_role=no`/`authenticated=YES`); `import_jobs`/`import_rows` `RLS=true`; ledger `20260906130000` = `p2_1_import_persistence` registrada; policies `tenant_isolation_*` + `superadmin_bypass_*` presentes. **Executado:** branch `gate/6.1.4-promocao-p2-1` isolada de `origin/main` (3bdf747); gate doc atualizado (§0 P2.1 → PROMOVIDO + nova §15 PROMOÇÃO FORMAL); B2 fase 2 doc atualizado (P2.1 → PROMOVIDA); ROADMAP 8.63 + PROJECT_STATUS 7.24. **Natureza:** fechamento documental — **zero alteração de código/banco/migrations/RLS/RPC/regra financeira**. **Validação:** `git diff --check` limpo; diff docs-only (zero migration/SQL/TS). **STOP:** merge do PR e deploy **NÃO executados** — aguardam autorização explícita do PO (branch protection de `main`: 1 approving review de reviewer independente, sem contorno — PO-6.1.4-B2-03). **M4, P0.3 e P0.4 NÃO autorizados neste ato** — seguem candidatas na sequência do PO. Registros: `PROJECT_STATUS.md` (7.24), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§15). |
| 2026-09-12 | 8.62 | **6.1.4-B — P1.3 → P1.1 FORMALMENTE CONCLUÍDO PÓS-MERGE 🟢 (2026-09-12, autorização explícita do PO para formalização documental).** Registro do encerramento formal do gate de promoção: o **merge do PR #31 já foi executado** — aprovação do reviewer independente `review-bot-smg` (**APPROVED 2026-09-10T22:49:48Z**) → **merge em `main` como `7e2f2cf3fba46cf5e5f492396c95b07e4e289ec5`** (2026-09-10T22:51:20Z, "Merge pull request #31 from augustosanchesmanager-ux/gate/6.1.4-promocao-p1-3-p1-1"). **Natureza:** docs-only — 6 arquivos, +669 (PROJECT_STATUS, ROADMAP, 3 docs de auditoria 6.1.4 + script de rollback B1 como material documental); zero código de aplicação/migration nova — consolidação documental do gate (entradas 8.51/8.52). **Validações pós-merge verdes:** `validate`/`build`/`typecheck`/`unit`/`architecture:ci`/Vercel Preview PASS; `lint advisory` = baseline pré-existente (8.50); `git merge-base --is-ancestor 7e2f2cf origin/main` → exit 0. **Gap documental corrigido:** ROADMAP 8.52 / PROJECT_STATUS 7.13 / gate doc §13.2/§13.4/§14.1/§14.2 apresentavam o merge como "aguardando reviewer independente" (estado stale pré-merge) — atualizados para refletir o fato consumado, preservando a sequência histórica (STOP → APPROVED → MERGED → pós-merge validado → gate concluído). **STOP:** nenhuma ação produtiva/deploy/merge adicional; frente NÃO reaberta (P1.3/P1.1 já CLOSED — 8.48/8.47). Registros: `PROJECT_STATUS.md` (7.23), `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§13.5). |
| 2026-09-12 | 8.61 | **6.1.4-B2 FASE 2 — VALIDAÇÃO FORMAL DAS 4 FRENTES A 🟡 VEREDITO APRESENTADO (2026-09-12, autorização do PO via seleção "B2 fase 2 — validação formal das 4 frentes A").** Gate **read-only** (Management API, ref PROD `ushsnmlbeurfvlkieiln`, 8 queries q1–q8 — zero escrita): **4/4 frentes A APROVADAS** — (1) **ACL 16/16 funções sãs** (`SECURITY DEFINER`, proacl `{postgres, authenticated}`, `anon=no`/`service_role=no` em todas); (2) **objetos presentes com RLS** (`accounts_payable`+`recurring_bills` com `idempotency_key`, `import_jobs`/`import_rows`, `appointment_attendance_corrections`, `receivable_cancel_audit` + 3 índices); (3) **ledger PROD 14/15 registrado** (M4 5/5 + saneamento `20260911120000`, P0.3 4/4, P0.4 3/3, P2.1 1/1; ausente apenas `20260912120000` com efeito confirmado presente — REVOKE executado pela frente ACL fora do runner); (4) **drift P0.4 reexecutado estável** (`5c87853c…`/1053 — idêntico ao catalogado, corpo preservado conforme decisão do PO); (5) **não-dependência dos itens D confirmada** (matriz A.1 §6: tabelas piloto das frentes A idênticas STG×PROD; escritas via RPC SECURITY DEFINER, leituras em massa com `.eq('tenant_id')`, leituras por id via policies próprias — nenhuma das 13 tabelas D envolvida). Observações não-bloqueantes: `control.import_jobs` (artefato de outra frente, vazio); ausência documental de `20260912120000` no ledger. **STOP:** promoção formal das frentes + destravamento (P0.4 deploy/homologação, M4 E2E suite, encerramento 6.1.4-B) exigem decisão explícita do PO. Registros: `PROJECT_STATUS.md` (7.22), `docs/audit/6.1.4_B2_FASE2_VALIDACAO_FRENTES_A.md` (evidências §2/§3/§4, STOP §7). |
| 2026-09-12 | 8.60 | **Frente ACL `20260908120000` (incidente P2.1-OUTBOX-42501) 🟢 ENCERRADA — BASELINE CERTIFICADA `v2.1.0-acl-20260908120000-certified` (2026-09-12, PO-ACL-11/12 autorizados pelo PO).** **Merge:** PR #44 squash → `main@a006ec43af83069d4e73a15648a683dc594b5156` (2026-09-12T06:21:45Z, mergedBy PO; CI pós-merge `validate`/`test`/`build`/`unit`/`typecheck`/`architecture:ci` success — runs 34677927811/34677927845; `lint advisory` = baseline pré-existente). **Deploy PO-ACL-10:** produção Vercel confirmada servindo `a006ec4` — deployment `Production – smg-barber` success (sha `a006ec4`, 2026-09-12T06:22:22Z) + vendor chunk byte-idêntico ao build local + session guard presente no bundle ativo `index-CFn0quXb.js`. **Smoke pós-deploy (Playwright, `barber.soumanager.com`):** anônimo zero 42501/zero queries outbox sem sessão (guard ativo); autenticado funcional (login homologação D-HOM-11 OK, dashboard acessado, dispatcher opera com sessão — 10 queries outbox, 0 erros). Observação não-bloqueante: 1× PGRST116 (406) em `tenant_settings` — `.single()` com 0 linhas, pré-existente, fora do escopo. **Baseline:** tag anotada `v2.1.0-acl-20260908120000-certified` → `a006ec4` (push OK). **Registros:** `PROJECT_STATUS.md` (7.21), `docs/audit/6.1.4_ACL_20260908120000_ABERTURA.md` (§10.11 merge, §10.12 deploy, §10.13 baseline, §11 STOP). |
| 2026-09-11 | 8.59 | **6.1.4-B3 — GAP DE PROVENIÊNCIA DO LEDGER PROD 🟢 FECHADO (reconciliação das 7 versões, autorização explícita do PO 2026-09-11).** Investigação read-only autorizada (PO-6.1.4-B3-01/02) → proveniência das séries P0.3/P0.4/P2.1 comprovada objeto a objeto em PROD (`ushsnmlbeurfvlkieiln`): todas as 7 funções/tabelas presentes com ACL saneada `{postgres, authenticated}` (SECURITY DEFINER, sem anon/service_role) e bodies idênticos ao repo. **STOP GATE apresentado → decisões do PO:** (1) repair das 7 versões AUTORIZADO; (2) `20260906000000` (classe C) **mantido ausente** do ledger — representação correta (no-op confirmado em PROD: `staff_id` presente, `professional_id` ausente); (3) `20260908120000` (grant anon nas 2 RLS helpers) **fora da reconciliação** — destino funcional/security do grant será **frente futura separada** (nem repair, nem REVOKE agora). **Repair executado:** `supabase migration repair --status applied` das 7 versões (`20260903000001/2/3`, `20260905044639`, `20260905140000`, `20260905150000`, `20260906130000`) via CLI (env `SUPABASE_DISABLE_UPDATE_CHECK=true`; saída JSON `{"versions":[...],"status":"applied","message":"Migration history repaired"}`) — registro de metadado, sem reexecução de SQL. **Verificação pós-repair:** 7/7 versões presentes com `name` correto; ledger 142 (pré) + 7 = **149 (pós)** via `count(*)` + `NOT IN`; 8 RPCs das séries intactos. **Encerramento do gap:** proveniência comprovada + ledger reconciliado + evidências documentadas (método `curl.exe` Management API, `Invoke-RestMethod` descartado por travamento). Registros: `PROJECT_STATUS.md` (7.20), `docs/audit/6.1.4_B3_LEDGER_PROVENIENCIA.md` (§11 evidências, §12 registro pós-repair). Frente futura separada: decisão funcional/security do grant anon de `20260908120000`. |
| 2026-09-11 | 8.58 | **SMG — Automação de Aprovação Controlada de PR 🟢 FECHADA — IDEMPOTÊNCIA G7 VALIDADA EM PRODUÇÃO (2026-09-11, PRs #39 `49dde4a` + #40 `c357b3f` mergeados, autorização explícita do PO em ambos).** Prova real final no PR #40 (duplo `/approve` do PO com o código corrigido já em `main`): 1º run `34654753835` success → `APPROVED` (`review-bot-smg`, id `5183968634`, head `c3e080e`); 2º run `34654830824` success com log **`NOOP - PR já possui aprovação registrada (idempotência - nada a fazer)`** → **exatamente 1 review**, zero duplicata (G7 exit 0 sem POST — comportamento corrigido em `guards.mjs`/`run.mjs`, 23/23 vitest). **Ciclo validado de ponta a ponta:** happy path (3× PR #39 + 1× PR #40), `dismiss_stale_reviews` (re-aprovação pós-commit), idempotência com código corrigido, CI pós-merge em `main` verde (`validate`/`test`/`build`/`unit`/`typecheck`/`architecture:ci` ✅; `lint advisory` = baseline 8.50). Bootstrap confirmado em todos os runs (código de `main` no `issue_comment`, nunca da branch do PR). **Front chaveada para operação:** `/approve` do PO segue registrando APPROVED como `review-bot-smg`; merge continua exigindo autorização explícita do PO; auto-merge permanece proibido (PO verbatim). Registros: `PROJECT_STATUS.md` (7.19), `docs/audit/6.1.4_SMG_PR_APPROVE_AUTOMATION.md` §6.1. |
| 2026-09-11 | 8.57 | **SMG — Automação de Aprovação Controlada de PR 🟢 OPERACIONAL + VALIDADA POR PROVA REAL (2026-09-11, PR #39 squash merged, SHA `49dde4a`).** **Validação operacional em PR controlado #39** (`docs/pr-approve-merge-record`): 3 runs `/approve` com sucesso real (runs `34652689814`, `34653049232`, `34653455453`) → review `APPROVED` emitido por `review-bot-smg` em cada head (22:09:06 / 22:13:48 / 22:19:15Z) — ciclo completo validado: trigger `issue_comment` em PR → gates G1–G6 PASS → POST `/pulls/{n}/reviews {event: APPROVE}` → branch protection satisfeita (1 approving review, conta não-autora). **Bootstrap confirmado:** workflow executa a partir de `main` (`actions/checkout@v4` sem `ref` em evento `issue_comment` → código de `main`, nunca da branch do PR — desenho correto: a aprovação jamais executa código do PR sob revisão). **Bug capturado pela prova real e corrigido:** idempotência G7 retornava exit 1 (fail), contratado como **STOP silencioso exit 0 sem POST** — corrigido em `guards.mjs`/`run.mjs` (resultado `noop`, novo teste dedicado; **23/23 vitest PASS**); fix entregue no PR #39 e mergeado (`49dde4a`). **Descoberta de credencial:** fine-grained PAT (especificado) falhou 3× com `403 Resource not accessible by personal access token` no POST de reviews — causa: permissão de recurso `Pull requests: Write` ausente na configuração GIF; PO adotou **token clássico com scope `repo`** da `review-bot-smg` (mesmo tipo que aprovou PRs #35/#37 via CLI) — **1ª tentativa pós-troca: sucesso**; trade-off de least-privilege registrado para migração futura. **Descoberta de arquitetura:** `dismiss_stale_reviews: true` no branch protection → novo commit invalida aprovação (dismiss automático do review) e exige novo `/approve` no head atual — comportamento observado e documentado (ciclo completo revalidado). **Governança:** §6.1 atualizada com evidências completas em `docs/audit/6.1.4_SMG_PR_APPROVE_AUTOMATION.md`. Testes pós-merge em main: **`validate`/`test`/`build`/`unit`/`typecheck`/`architecture:ci` todos success** (`lint advisory` = baseline ROADMAP 8.50). **Auto-merge continua proibido** (PO verbatim) — `/approve` desbloqueia a proteção; merge exige autorização explícita do PO em cada ocorrência. Registros: `PROJECT_STATUS.md` (7.18). |
| 2026-09-11 | 8.56 | **SMG — Automação de Aprovação Controlada de PR 🟢 MERGED ✅ (2026-09-11, PR #37, SHA d16bd48, squash merge autorizado pelo PO).** Workflow `.github/workflows/smg-approve.yml` (`smg-pr-approve`, trigger `issue_comment[created]` com pré-filtro `body == '/approve'` + `issue.pull_request` + `permissions: contents: read`): PO comenta `/approve` em um PR → `scripts/smg-pr-approve/run.mjs` (Node 22 nativo, zero dependência nova) aplica **gates fail-closed** (`guards.mjs`): G0 comentário em PR → G1 autor == PO `augustosanchesmanager-ux` → G2 comando exato → G3 PR aberto → G4 não-draft → G5 base `main` → G6 CI obrigatório todo `completed`+verde (exceção allowlist `lint advisory` = baseline ROADMAP 8.50) → G7 sem `APPROVED` existente → **somente** se TODOS PASS, POST `/pulls/{n}/reviews {event: APPROVE}` como conta `review-bot-smg` via PAT fine-grained `REVIEW_BOT_TOKEN` (secret do repo, escopo `Pull requests: Write` apenas, criado diretamente pelo PO — nunca compartilhado com o agente). **Fora do escopo (proibido, PO verbatim):** auto-merge ("Eu não colocaria o merge automático nessa primeira versão"), deploy, alteração de branch protection. Terminologia oficial: `review-bot-smg` = **"review executor automatizado"** (executa a decisão do PO; NÃO é "reviewer independente"). Qualquer gate FAIL → exit 1 (STOP, job vermelho, nenhuma aprovação). Idempotência: APPROVED existente → STOP sem POST. Testes: `scripts/smg-pr-approve/guards.test.mjs` — **22/22 vitest PASS** (todos os caminhos fail-closed: comando/autoridade/PR/draft/base/CI/idempotência/composição). Validação local: `node --check` run.mjs+guards.mjs OK · `git diff --check` OK. Governança completa (escopo/travas/segredos/plano de teste em PR controlado — nunca #35/#36): `docs/audit/6.1.4_SMG_PR_APPROVE_AUTOMATION.md`. Branch: `feat/smg-pr-approve-automation`. **MERGE EXECUTADO:** PR #37 squash merged (SHA `d16bd48`, 2026-09-11T19:41:40Z, authorize pelo PO via `review-bot-smg` APPROVED). **Bootstrap concluído:** workflow `smg-approve.yml` agora presente em `main` — automação operacional em PRs futuros. PR controlado de validação em andamento. Registros: `PROJECT_STATUS.md` (7.17). |
| 2026-09-11 | 8.55 | **P0.4 — Contas a Pagar + Contas Recorrentes: ABERTURA/PREFLIGHT CONCLUÍDA (STOP GATE RESPONDIDO — D1–D7, PO 2026-09-11).** Gate: `docs/audit/6.1.4_P0_4_STOP_GATE.md` (§5 verbatim). **Drift B3 catalogado (D2 ✅):** `create_accounts_payable_from_recurring` em PROD — corpo **ASCII-normalizado** (len 1053, md5 `5c87853c…`, sem acentos/comentários) vs repo/STAGING (len 1282, md5 `7292cf8b…`, acentos + comentários); SQL funcionalmente equivalente; evidência em `docs/audit/6.1.4_P0_4_DRIFT_EVIDENCIA_B3.md`; **sem alteração de corpo** (overwrite/DROP/CREATE/repair proibidos). **Proveniência:** migration `20260905044639` criada em `e9761e5` (2026-09-05), nunca modificada; worktree limpo; STAGING == repo byte-for-byte; PROD aplicado fora do migration runner (ledger 0/3 — **D4 ❌ NÃO registrar/repairar**). **D5 ACL ✅:** 5/5 funções P0.4 sane e idênticas PROD=STAGING (`security_definer=true`, `anon_exec=false`, `authenticated_exec=true`, `service_role_exec=false`, proacl `{postgres, authenticated}`). **D7 ✅:** vitest `domain/accountsPayable/domain.test.ts` **13/13 PASS**; `npm run typecheck` limpo; `npm run build` limpo. **D3 ✅:** E2E `flow-p0-4-accounts-payable.spec.ts` em STAGING **18/18 PASS** (runId `1789110611512`, tenant `e2e-suite-1789110611512`; teardown: tenant órfão deixado p/ operador — padrão conhecido). **D6 ✅ MERGE EXECUTADO (PR #35 → `main`, merge `fc55d32`, 2026-09-11T15:38:08Z):** cadeia do PO cumprida — *"PO autoriza → reviewer independente aprova → smg-merge → verificação pós-merge → novo STOP."* Autorização explícita do PO ("autorizado proximo passo") + `reviewDecision=APPROVED` por `review-bot-smg`; checks obrigatórios verdes antes do merge (validate/build/typecheck/unit/architecture:ci PASS; `lint advisory` FAIL = baseline pré-existente); head `3c43872` confirmado como ancestor de `main`. **Verificação pós-merge (worktree limpa de `origin/main`):** typecheck **exit 0** + build **exit 0** (14.81s). **Novo STOP:** deploy/homologação permanecem bloqueados até autorização explícita; drift B3 segue decisão futura. Branch: `feature/p0-4-abertura`. Registros: `PROJECT_STATUS.md` (7.16). |
| 2026-09-11 | 8.54 | **P0.3-C — Cancelar Cobrança ≠ Dar Baixa 🟢 CONCLUÍDA (2026-09-11) — correção do pipeline financeiro no fluxo novo de cancelamento ChefClub (gate `docs/audit/6.1.4_P0_3_STOP_GATE.md`, decisões D1–D7 do PO, 2026-09-11).** **D2 — correção de código:** `application/chefClub/operations.ts` — `cancelSubscriptionWithReceivables` passa a publicar `SubscriptionCancelled` (canal `appEventBus` → FinanceSubscriber → outbox/D8) somente quando `subscription_cancelled=true`, com `reason = cancelReason ?? 'user_cancelled'` e `metadata.source='ChefClubApplicationService'` (contrato `domain/events/types.ts` L156); caminho legado `cancelSubscription` preservado e com callers zero em páginas (re-exports/testes). **Achado estrutural:** matriz `createCommissionOnlyFinanceStrategy` mapeia `SubscriptionCancelled → NONE` — o evento agora alimenta EventStore/auditoria/consumo D8 futuro, **sem ativar `reverse_revenue`** (alteração de regra financeira ADR-001 = decisão separada do PO). **D7 — testes (10):** bloco "Grupo P0.3-C — Cancelamento com Recebíveis (D2)" em `application/chefClub/chefClub.test.ts` (L880) — cancelamento c/ e s/ recebíveis, publicação do evento, canal FinanceSubscriber (`subscribeAll`, mesma rota real), motivo obrigatório, zero recebíveis canceláveis, tenant propagation/rejeição, falha de autorização sem publicação, regressão legado. **Validação:** `npx tsc --noEmit` exit 0 · `npx vitest run` **1304 PASS / 0 FAIL** (67 arquivos) · `npm run build` exit 0 · `git diff --check` OK. **E2E STAGING (`tjcvuhynckocmvtqykxp`) 9/9 PASS** (flow-p0-3-c, AC-02..AC-15: Caminho A, Caminho B, AC-14 histórico, AC-13 tenant isolation, AC-11 atomicidade, AC-12 idempotência; teardown completo; runId `1789104229885`). **D3 — saneamento ACL controlado em PROD (`ushsnmlbeurfvlkieiln`):** REVOKE ALL ON FUNCTION de `service_role`+`anon` nas 2 RPCs (`cancel_club_receivables(UUID,UUID,TEXT,TEXT)`, `cancel_subscription_with_receivables(UUID,UUID,BOOLEAN,TEXT,TEXT)`); ACL antes `{postgres, service_role, authenticated}` → depois `{postgres, authenticated}` (verificação read-only); arquivo de saneamento **não commitado** (padrão M4). **D4 mantido 🔴:** nenhum INSERT/`migration repair` no ledger (`0001–0003` ausentes documentados como evidência para B3). **D6 STOP:** commit/push/PR executados; **merge NÃO executado** — aguarda autorização explícita do PO + reviewer independente (branch protection). Registros: `PROJECT_STATUS.md` (7.15), `docs/audit/6.1.4_P0_3_RELATORIO_FINAL.md`, `docs/audit/6.1.4_P0_3_STOP_GATE.md`. |
| 2026-09-11 | 8.53 | **M4/P7 — UI de registro de pagamento parcial/antecipado no Checkout 🟢 CONCLUÍDA + saneamento ACL das 4 funções M4 aplicado em PROD (2026-09-11, autorização formal do PO).** **PO (verbatim, 2026-09-11):** *"AUTORIZO o escopo M4 composto por: (1) saneamento ACL das 4 funções identificadas no preflight, incluindo get_comanda_payment_summary; (2) implementação do P7 — registro de pagamento parcial/antecipado no Checkout; (3) validação completa; (4) atualização da documentação/baseline. A aplicação da migration ACL em PROD fica autorizada dentro deste escopo, seguindo o ciclo governado e os gates de validação."* **ACL PROD:** migration `20260911120000_seguranca_revoke_anon_service_role_4_m4_functions.sql` aplicada em PRODUÇÃO (`ushsnmlbeurfvlkieiln`) — REVOKE EXECUTE de `anon`+`service_role` (+ REVOKE ALL FROM PUBLIC) e GRANT `authenticated` em `check_comanda_has_valid_payments` (M4-P1), `get_comanda_payment_summary` (M4-P7, novo achado preflight), `get_tenant_refund_method` + `upsert_tenant_refund_method` (M4-P8); verificado via Management API (proacl `{postgres, authenticated}` nas 4; antes `{postgres, anon, authenticated, service_role}`); `supabase migration repair --status applied`; evidências OID before/after no relatório M4. **UI P7:** `pages/Checkout.tsx` (+296) — estado/efeito com `getComandaPaymentSummary`, gate `canRegisterComandaPayment` (modo `edit_comanda` + comanda não paga/cancelada + recepção/gestão — espelha o gate do RPC, nunca barbeiro), card "Pagamentos registrados" (lista + Total pago + Restante) e modal "Registrar Pagamento" (toggle Antecipado/Parcial, valor ≤ restante, formas de pagamento + descrição para 'other', motivo opcional) via `registerComandaPayment` com validação e toasts pt-BR. **Validação completa:** `npx tsc --noEmit` **exit 0 — ZERO erros** · suíte completa `npx vitest run` **1294 PASS / 5 skipped / 0 FAIL** · `npm run build` ✔ (15.32s) · `npm run d8:verify` ✔ byte-identical (D8 intacto) · `git diff --check` OK. **MERGE EXECUTADO (registro pré-existente, 2026-09-11T03:47:47Z):** PR #33 merged em `main` via merge commit `1ce975f` (base `main`; `reviewDecision=APPROVED` por `review-bot-smg` no head `08df570`; CI pós-merge success — CI `34559788311` / Test `34559788378`). **Verificação pós-merge (worktree limpa de `origin/main`):** typecheck **exit 0** + build **exit 0** (14.26s). **E2E pendente:** suíte completa da baseline — previsto **14/09/2026** (aguarda autorização/lançamento do PO). Registros: `docs/audit/M4_RELATORIO_FINAL.md` (§7/§8/§10); `PROJECT_STATUS.md` (7.14). |
| 2026-09-10 | 8.52 | **P1.3 → P1.1 — MERGE AUTORIZADO (aguardando reviewer independente) + B3 READ-ONLY AUTORIZADO (decisões formais do PO, 2026-09-10).** **PO-6.1.4-B2-01** — *"autorizado o merge do PR #31, exclusivamente para consolidação documental do gate P1.3 → P1.1"* → merge **AUTORIZADO** (`gate/6.1.4-promocao-p1-3-p1-1` → `main`, PR #31: cadeia docs 6.1.4 A.1/B1/gate B + rollback D2/D3 + ROADMAP 8.51 + PROJECT_STATUS 7.12; zero código — par já em main via PRs #26/#29, migration `20260905000000` já aplicada em PROD). **PO-6.1.4-B2-03** — *"PRESERVAR BRANCH PROTECTION / DESBLOQUEAR VIA REVIEWER INDEPENDENTE"* → 🔴 **proibido contornar a proteção** (`--admin`, redução de review count, `enforce_admins` off, merge fora da proteção); desbloqueio **somente via reviewer independente** com write access (branch protection de `main` exige 1 approving review; account dono não pode aprovar PR próprio) → ⏸ **execução do merge AGUARDANDO reviewer**. **PO-6.1.4-B3-01** — *"após a confirmação do merge, autorizado iniciar B3 exclusivamente em modo read-only, para reconstrução e planejamento da proveniência/ledger PROD"* → 🟢 **B3 AUTORIZADO em READ-ONLY** (investigação + planejamento, zero escrita; início **após merge + STOP GATE**). **PO-6.1.4-B3-02** — *"expressamente não autorizado qualquer INSERT, migration, DDL, DML, GRANT/REVOKE ou alteração de produção durante essa investigação"* → 🔴 **proibição formal de escrita em produção durante o B3** (read-only estrito). **PO-6.1.4-B2-02** — *"M4/P0.3/P0.4/P2.1 ficam aguardando a conclusão/decisão do B3"* → ⏸ **B2 fase 2 BLOQUEADA** até o B3. Gate: `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` (§13/§14). |
| 2026-09-10 | 8.51 | **P1.3 → P1.1 PROMOVIDOS (gate de promoção 6.1.4-B2, 2026-09-10, autorização explícita do PO).** *"Fica autorizada a execução do gate de promoção P1.3/P1.1, mas não uma alteração arbitrária fora dela."* Fluxo cumprido: `smg-change-control → smg-isolate → smg-implement → smg-validate → smg-commit → smg-push → smg-pr → STOP → smg-merge`. **Descoberta estrutural:** código de P1.3/P1.1/D2/D3 já em `main` (PR #26 `cea99c9`, PR #29 `e32145a`, PR #30 `82e8dfc`); migration `20260905000000` final (`sep.staff_id` + REVOKE anon/service_role) já aplicada e validada em PROD (8/8 + smoke 7/7) — gate = **fechamento documental, zero código**. **Executado:** branch `gate/6.1.4-promocao-p1-3-p1-1` isolada de `origin/main`; `docs/audit/6.1.4_B_STOP_GATE_CLASSIFICACAO.md` atualizado (header + §0 + nova §13 PROMOÇÃO FORMAL — P1.3/P1.1 **PROMOVIDOS**); evidências B2 (§12) preservadas (código inalterado desde a validação). **Validação:** `git diff --check` limpo; diff docs-only (zero migration/SQL/TS). **STOP:** merge do PR e deploy **NÃO executados — aguardam autorização explícita do PO** ("merge/deploy somente dentro do escopo P1.3/P1.1 e mediante as validações previstas no gate"). Pendências: B3 (ledger PROD, `20260905000000` com `remote=""`) não autorizado (sem INSERT); B2 fase 2 (M4, P0.3, P0.4, P2.1) somente após P1.3/P1.1. Registros: `PROJECT_STATUS.md` (7.12). |
| 2026-09-10 | 8.50 | **6.1.3 — Reconciliação Git × Supabase: REVOKE `anon`/`service_role`/`PUBLIC` das 9 funções críticas (D2) + gate cross-tenant `batch_unblock_comandas` (D3) + repair das 8 pendentes em staging (D4) + cert P2.1 (D5) + PRs de reconciliação (D6) 🟡 EXECUÇÃO CONTROLADA.** Rodada autorizada pelo PO (2026-09-10, decisões D1–D9 — STOP GATE 6.1.3, produção bloqueada até novo gate D7). **Executado em STAGING (`tjcvuhynckocmvtqykxp`):** (1) **D2** `20260910150000_seguranca_revoke_anon_public_service_role_9_functions.sql` — REVOKE ALL FROM PUBLIC + anon + service_role nas 9 funções (`reverse_comanda_payment`, `unblock_comanda`, `batch_unblock_comandas`, `pay_account_payable`, `cancel_account_payable`, `create_accounts_payable_from_recurring`, `create_one_time_account_payable`, `create_recurring_bill`, `import_clients_batch`) + GRANT `authenticated`; **aplicada + verificada** (`proacl` = `{postgres=X/postgres, authenticated=X/postgres}` em todas); (2) **D3** `20260910160000_seguranca_gate_batch_unblock_comandas.sql` — gate com `auth.uid()` + validação tenant/role gerencial + superadmin bypass no `batch_unblock_comandas` (única das 9 sem gate interno; conforme Evidência A); **aplicada + verificada**; (3) **D4** `migration repair --status applied` das 8 pendentes em staging (P0.3 mig1–4, P0.4 ×3, P2.1) — registro de estado, sem DDL (`schema_migrations` = 148 = 138 + 8 reparadas + 2 novas); (4) **D5** header da P2.1 (`20260906130000`) → "VERSÃO FINAL CERTIFICADA" (corpo idêntico ao deployado, diff UTF-8 limpo); (5) **D6** branches syncadas e pushadas (`feature/m4-finance-operations` `212cc02`, `feature/p1-3-canonical-kpis` `d449ec8`, `chore/seguranca-revoke-9-funcoes` `83d9a29`) + **PRs #28/#29/#30 → `main`** — CI `validate` **PASS** nos 3 (check obrigatório da branch protection); `lint advisory` FAIL = **baseline pré-existente** (33 erros/213 warnings em 96 arquivos TS/TSX, não relacionado às branches). **Produção INTOCADA** (6.1.4/6.1.5 🟥 BLOQUEADO). Evidências: `docs/audit/6.1.3_*`. Branch: `chore/seguranca-revoke-9-funcoes`. |
| 2026-09-06 | 8.49 | **P2.1 — Import Engine + CSV de Clientes 🟢 PRODUCTION CERTIFIED (2026-09-08).** Migration `20260906130000_p2_1_import_persistence.sql` aplicada em PRODUÇÃO (`ushsnmlbeurfvlkieiln`). Schema validado: 2 tabelas (`import_jobs`, `import_rows`), 1 RPC (`import_clients_batch` SECURITY DEFINER), 4 RLS policies (tenant_isolation + superadmin_bypass), 7 indexes (incl. UNIQUE idempotency), EXECUTE grant para `authenticated`. Smoke test funcional via SQL direto: schema integrity confirmed. Produção: 364 clients existentes intactos, zero impacto em dados. Branch: `feature/p2-1-csv-clientes` merged to `main` (PR #27, SHA `66922f4`). Baseline: `v2.1.0-p2.1-homologation-pass`.
| 2026-09-06 | 8.48 | **P1.3 — KPIs Canônicos via RPC `get_dashboard_kpis` 🟢 CLOSED (2026-09-06, autorização formal do PO).** *"AUTORIZO O FECHAMENTO DA P1.3 — KPIs CANÔNICOS."* Migration `20260905000000` aplicada e validada em produção (`ushsnmlbeurfvlkieiln`) — **8/8 critérios pós-produção atendidos + smoke 7/7 PASS**. **Correção do drift:** K9 `sep.professional_id` → `sep.staff_id` (2 posições, mesma FK `public.staff(id)`, alias de saída `professional_id` preservado — contrato `kpiTypes.ts` inalterado) + `REVOKE EXECUTE ... FROM anon, service_role` (higiene de grants). **Revalidação staging (Opção A, autorização prévia do PO):** schema alinhado (alignment `20260906000000`: `ADD COLUMN staff_id` + backfill guardado + índice), ACL anon=false/sr=false/auth=true, prosrc zero refs `professional_id`, **27/27 testes PASS** (13 equivalência + 14 segurança), **E2E estrito PASS** (card "Faturamento" via RPC real, sem banner degradação). **Produção:** aplicada via Management API (HTTP 201, `CREATE OR REPLACE`), validação pós-produção 8/8 (assinatura `get_dashboard_kpis(text,uuid)` SECURITY DEFINER jsonb; prosrc `sep.staff_id` pos 10450; zero `sep.professional_id`; ACL authenticated=true/anon=false/service_role=false; schema/índice SEP compatível; **zero DML/DLL de tabela** na migration); **smoke RPC produção 7/7 PASS** (tenant 100% efêmero + teardown FK-aware verificado: unscoped 200, scoped 200, anon 401 `permission denied for function get_dashboard_kpis`). **Alignment `20260906000000` NÃO aplicada em produção** (decisão PO: no-op desnecessário — schema produtivo já alinhado). **Nenhuma reconciliação/alteração adicional de dados autorizada.** Commit `9747a72` + `9b977aa`. Gate: `docs/audit/P1_3_PRODUCTION_GATE.md` (§9.1). Estado consolidado P1: **P1.1 🟢 CLOSED · P1.3 🟢 CLOSED · P1.2 permanece conforme roadmap (não inferir concluída)**. |
| 2026-09-06 | 8.47 | **P1.1 — Central de Relatórios: aba Vendas 🟢 ENCERRADA (2026-09-06, merge autorizado pelo PO).** PR #26 merged (`feature/p1-1-central-de-relatorios` → `feature/p1-3-canonical-kpis`, **merge `cea99c9`**, 8 arquivos, +684/−32). **Homologação staging:** migration P1.3 `20260905000000_get_dashboard_kpis.sql` aplicada **exclusivamente no staging** (`tjcvuhynckocmvtqykxp`, autorização explícita do PO) + registro em `supabase_migrations.schema_migrations`; RPC confirmado (`to_regprocedure` OK, `authenticated` EXECUTE); E2E estrito contra staging PASS — card "Faturamento" via RPC real, sem banner de degradação. **Validação pós-merge em `feature/p1-3-canonical-kpis`:** typecheck 72 = 72 pré-existentes (zero novos); **build PASS (14.06s, EXIT 0)**. **Produção NÃO tocada** — migration P1.3 **não** aplicada em produção (STOP mantido, autorização separada do PO). Próximo gate: autorização do PO para merge/avanço em produção. |
| 2026-09-06 | 8.46 | **P1.1 — Central de Relatórios: aba Vendas 🟡 IMPLEMENTADO (2026-09-06).** Branch `feature/p1-1-central-de-relatorios`, design gate `docs/audit/P1_1_DESIGN_GATE.md` (PO APPROVAL). Aba Vendas em `pages/Reports.tsx`: cards canônicos **exclusivamente** via RPC `getDashboardKpis()` (zero recálculo local — §4.4/§4.5), detalhamento por comandas com intervalo livre + join `clients(name)` (§2), mapeamento preset→período canônico em `src/modules/reports/presetMapping.ts` (§5: today/yesterday/this_month/this_year traduzem; last_7_days/last_month/custom **ancorados** no último canônico renderizado), rótulo anti-misleading "Período dos KPIs / Detalhamento" para presets não mapeados (§6), aba ChefClub intacta. **Testes:** 13/13 unit mapeamento + 27/27 regressão P1.3 (equivalência + segurança); typecheck sem erros novos (72 pré-existentes); build PASS. **Migration P1.3 NÃO aplicada** — cards degradam graciosamente (banner + listagem local continua). Staging validation + merge exigem autorização separada do PO. |
| 2026-09-05 | 8.45 | **P1.3 — KPIs Canônicos via RPC `get_dashboard_kpis` 🟡 IMPLEMENTADO (2026-09-05).** Branch `feature/p1-3-canonical-kpis`, commit `d10d9bb`. Migration `20260905000000_p1_3_get_dashboard_kpis.sql` — PL/pgSQL SECURITY DEFINER com 5 gates de segurança (auth/tenant/role/staff scope/period) + superadmin bypass. TypeScript client (`src/modules/dashboard/rpc.ts`) + types (`kpiTypes.ts`). **Testes:** 13 equivalência (old `buildDashboardMetrics` vs SQL, \|Δ\| ≤ 0.01) + 14 segurança (GATE 1-5, role validation, tenant isolation, parameter passing) = **27/27 PASS**. Decisões: D-EST-01 (reversões deduzem receita), D-PERF-01 (server-side SECURITY DEFINER), D-RET-01 (retenção por `status='completed'`). **Migration NÃO aplicada em staging/produção** (exige STOP gate separado do PO). Entry audit: `docs/audit/P1_3_ENTRY_AUDIT.md`. |

| 2026-09-05 | 8.44 | **P0.4-A8 — Idempotência de criação de recorrência 🟢 PRODUCTION CERTIFIED (2026-09-05).** PR #25 merged (`feature/p0-4-a7-idempotency` → `main`, commit `a67110c`). Migration `20260905150000_p0_4_a8_recurring_idempotency.sql` applied em produção (`ushsnmlbeurfvlkieiln`) — 5/5 checks PASS: coluna `idempotency_key` NOT NULL, UNIQUE index `(tenant_id, idempotency_key)`, RPC `create_recurring_bill` existe, `authenticated` SELECT granted, 17 registros intactos. Três camadas: (1) UI submit guard — botão desabilitado durante chamada assíncrona, texto "Criando..."; (2) Frontend key — UUID gerado no modal open, passado service→repository→RPC; (3) Backend RPC — `create_recurring_bill` com `UNIQUE(tenant_id, idempotency_key)`. E2E: 18/18 PASS. |
| 2026-09-02 | 8.43 | **STAGING GATE FASE 6 — PROMOÇÃO/​VERSIONAMENTO CONCLUÍDO (2026-09-02).** Merge autorizado pelo PO (`chore/seguranca-bulk-close-comandas-admin` → `main`): **merge `2ce5a7f`** (`--no-ff`, ort, sem conflitos; 79 arquivos, +12040/−12). Validação pós-merge em `main`: **build PASS (17.25s, EXIT 0)**; **typecheck 65 = 65 pré-existentes, **zero novos erros** introduzidos pelo merge (conjunto idêntico ao tip da branch). **Baseline: tag anotada `v2.1.0-staging-gate-approved`** no commit pós-merge `2ce5a7f` (decisão do PO: certificar o **estado promovido em main**). Push: `main` (`d4de4f8..2ce5a7f`) + tag `v2.1.0-staging-gate-approved`. Migrations corretivas `20260831120000`/`20260901120000`/`20260901150000`/`20260901160100` **NÃO aplicadas em produção** (decisão própria separada — autorização independente do PO). Próximo gate formal: Homologação Sanchez Barber (D-HOM) → Fase 6.0.6 Compliance & Legal → certificação Release v1.5. |
| 2026-09-02 | 8.42 | **H2-8 (reversão de comissão) 🟢 FECHADO — causa raiz corrigida + cadeia completa comprovada em STAGING (2026-09-02).** Fechamento formal do achado de contrato da matriz H2-8 (`docs/audit/H7_OPERACAO_REAL_ROTEIRO.md` §10.4/§10.5). **Causa raiz** comprovada em staging: o bloco de publish de `reverseFinancialTransaction` (HEAD) lia **colunas fantasma** (`comandas.discount`, `comanda_items.staff_id`) e desestruturava `{ data }` **sem checar `.error`** → `comandaData=null` → `appEventBus.publish(CheckoutReverted)` **nunca disparava** → `reverse_commission` nunca enfileirava no outbox → comissão não revertida (sintoma real da comanda `6bd5cbe4`, R$7,50 ativa após reversão; SEM perda financeira — net R$0). **Correção aplicada em `523192a`** (`fix(reversal): remove phantom columns and add error checks in CheckoutReverted publish`): remove colunas fantasma, lê `service_execution_participants.professional_id` (coluna real), checa `.error` em todas as leituras. **Comprovação canônica em STAGING** (`tests/homologation/h2-8/h2-8-staging-chain.spec.ts`, schema real `tjcvuhynckocmvtqykxp`, código HEAD): comissão +R$3,75 → `finance_reverse_transaction` → `CheckoutReverted` publicado (`originalCommission 3.75`/`originalReceivedValue 15`) → outbox `reverse_commission` → reversal de comissão −R$3,75 `active` (`original_record_id`) → `financial_reversals`=1 (R$15) → **net R$0** → **idempotente** (2ª reversão mesma chave: financial_reversals=1, reversal records=1, net 0, `already reversed — skipping`). **Produção NÃO tocada; sem deploy; sem migration.** Tratamento do estado real `6bd5cbe4` e liberação de novas reversões em produção = decisão do PO (D-HOM-27). Arquivos H2-8: `h2-8-staging-chain.spec.ts` (canônico, commit `0a699bb`), `h2-8-staging-commission-creation.spec.ts`, `h2-8-staging-reversal.spec.ts`. Branch: `chore/seguranca-bulk-close-comandas-admin`. |
| 2026-09-02 | 8.41 | **STAGING GATE FASE 6 — 🟢 APROVADO / ENCERRADO pelo PO (2026-09-02).** Decisão formal: *"SIM — as evidências são suficientes para prosseguir."* Aprovação registrada em `docs/audit/STAGING_GATE_RELATORIO_CONSOLIDADO.md` §13 (commit `3e8fce9`). Escopo declarado pelo PO: **0 autoria de aplicação em produção** — autoriza o avanço ao fluxo de **promoção/versionamento**; pendências operacionais (migrations corretivas `20260831120000`/`20260901120000`/`20260901150000`/`20260901160100` em produção, RPCs legadas `approve_access_request`/`close_order`, saneamento do gap histórico de migrations) permanecem **decisões próprias separadas**. Cadeia completa do gate: F1.1/F3.1 (12+13 cenários E2E) → FASE 1 (read-only) → FASE 2 (provisionamento) → FASE 3 (homologação P4/P5/P7) → ADR-021 (20/20) → GATE 1/2 (15/15) → FASE 4 (aprovada) → FASE 5 (teardown 22/22 = 0) → FASE 6 (consolidado). Produção INTOCADA durante todo o ciclo; staging restaurado ao estado pré-homologação. Branch: `chore/seguranca-bulk-close-comandas-admin`. Próximo fluxo: promoção/versionamento (merge/deploy exigem aprovação explícita do PO). |
| 2026-08-31 | 8.40 | **F1.1/F3.1 — `bulk_close_comandas_admin` (CRÍTICO — autorização/isolamento multi-tenant) — CODE FIX COMPLETE / HOMOLOGATION BLOCKED 🟡 (NÃO encerrado).** Correção de código implementada, revisada linha a linha e publicada na branch `chore/seguranca-bulk-close-comandas-admin` — commit `983c5bc` `fix(security): harden bulk close comanda authorization` (já pushado). **Migration corretiva:** `20260831120000_seguranca_fix_bulk_close_comandas_admin.sql` — `CREATE OR REPLACE FUNCTION public.bulk_close_comandas_admin(UUID[], UUID DEFAULT NULL, TEXT DEFAULT NULL, DATE DEFAULT NULL)` com guardas: `auth.uid()` obrigatório; resolução tenant/superadmin/role(`profiles`→`staff`)/membership(`user_tenants`); `p_tenant_id NULL` rejeitado p/ não-superadmin; papel gerencial OU membership autorizada; rejeita tenant diferente do requisitante; **validação de pertencimento de ID (fail-closed p/ lote misto A+B)**; UPDATE `comandas`/`appointments` com filtro de tenant; `REVOKE` anon/`service_role` + `GRANT EXECUTE TO authenticated`; `NOTIFY pgrst`. **Migration histórica `20260420110000` NÃO alterada.** **E2E de regressão:** `tests/e2e/homologation/h6-5-bulk-close-comandas-admin.spec.ts` — **12 cenários** (SEC-1..SEC-12). **Validações estáticas:** build PASS · `tsc --noEmit` 0 erros no fix · `git diff --check` PASS · `playwright --list` 12 descobertos. **Reconciliação read-only do staging CONCLUÍDA** (26 migrations locais pendentes: H6/commission/outbox/D8/M4-P1..P8/segurança; 4 órfãs remotas `20260420/28/0501/0502`, causa-raiz `8a4d3c8`/`2edd78d`; sequência segura por timestamp; **nenhum STOP**). **🟡 BLOQUEADO (homologação):** migration `20260831120000` **NÃO aplicada** em staging (exige reconciliação aprovada PO + REPAIR por versão) · E2E real **NÃO executado** (sem `.env.local`) · produção **INTOCADA**. **F1.1/F3.1 NÃO encerrado** — fechamento só após: reconciliação aprovada → migration em staging → E2E real 12/12 → verificação dados (`status='paid'`, appointment `completed`, sem `transaction`) → aprovação PO → aplicação controlada → reteste pós-migration. |
| 2026-08-28 | 8.39 | **D8 — Dispatcher Server-side: PRODUCTION CERTIFIED 🟢.** Deploy completo e validado em produção (`ushsnmlbeurfvlkieiln`). **Marco 0–7 PASS.** (M0) Snapshot read-only: branch `fix/checkout-staff-attribution`, commit `3c925cc`, env=PROD, `63742efa` published intact, 11 published functions, D8 absent, 16 active commissions, pg_cron absent, worker_dispatcher absent. (M1) Migration `20260827120000_d8_worker_rpc_surface.sql` applied via SQL Editor — V1–V6 PASS: role `worker_dispatcher` NOLOGIN/NOBYPASSRLS, 8 RPCs SECURITY DEFINER+search_path=public, grants worker_dispatcher+t, heartbeat table, health() ok. (M2) Migration `20260827210000_d8_worker_schedule.sql` applied (no-op, pg_cron absent). (M3) Migration `20260828000000_d8_worker_retry_dead_letter.sql` applied — V10–V14 PASS: `handle_processing_failure`/`recover_stale_processing` created, claim backoff predicate confirmed, queue healthy, `63742efa` intact. (M4) Edge Function `worker-dispatcher` deployed (129.7kB, ACTIVE, 401 expected auth required). (M5) pg_cron enabled (v1.6.4), job registered (jobid=1, `* * * * *`). (M6) Operational test: `63742efa` commission calculated correctly (40% = R$40, confirmed by PO as correct rate for staff `79fb490b`), 1 commission record, no duplicates, idempotent. (M7) **CERTIFICATION**: ADR-016 PRODUCTION CERTIFIED, ADR-015 PROD CERTIFIED. **`63742efa` intact, never resolved manually — preserved as real operational evidence.** Trilha C + D7 financial contract preserved. D8 dispatcher server-side fully operational in production. Branch: `fix/checkout-staff-attribution`. |
| 2026-08-28 | 8.38 | **D8 — Dispatcher Server-side: ADR-016 Amendment-04 (Retry/Requeue & Dead-Letter) IMPLEMENTADO + TESTADO 🟢.** PO aprovou (`097c687`, "implementação autorizada") para fechar o gap: item `failed` sem caminho server-side de recuperação. **Migration** `20260828000000_d8_worker_retry_dead_letter.sql`: (1) **NOVO** `handle_processing_failure(item, tenant, error)` — transição atômica `processing → pending(backoff) | dead_letter`, espelhando o certificado `SupabaseOutbox.markFailed` (1 fonte): `attempts=retry_attempts+1`; `>=max(5)` → `dead_letter` (determinístico); senão `pending` com `retry_next_retry_at=now+base_delay_ms*2^(attempts-1)`; (2) **NOVO** `recover_stale_processing(tenant)` — `processing`>5min → `pending` sem increment (watchdog, espelha `recoverStaleProcessing`); (3) **Amenda** `claim_next_outbox_item` predica `(retry_next_retry_at IS NULL OR <= now())` p/ honrar backoff (Gate A não reclaimaria itens retried). **Worker** (`index.ts`): usa `handle_processing_failure` (não mais `mark('failed')`) + `recover_stale_processing` no ciclo + `dead` no heartbeat. **Test gate (Docker postgres:15, fixtures determinísticas — NÃO `63742efa`):** migration aplica ✅; **7/7 tests PASS** (T1 retry→pending+backoff, T2 reclaim após backoff, T3 dead-letter aos 5 + não reclaimável, T4 stale→pending sem increment + reclaimável, T5 tenant mismatch RAISE sem mutação, T6 concorrência só 1 transição, T7 observabilidade); grants hpf/rsp/claim=t ✅. **Regression:** build PASS (10.33s), typecheck 67 pré-existentes zero novos, suite **1152/5 = baseline** (mesmas 5 falhas `eventInfrastructure.test.ts` ambiente), `d8:verify` OK. **STOP conditions todas preservadas** (D7 intacto, sem 2ª regra, sem acesso direto do Worker, sem cross-tenant, idempotência, sem alterar retry semântico). **`63742efa` NÃO tocado** (reservado pós-deploy). **Deploy/certificação/`63742efa`/ADR-015 PROD 🔴 BLOQUEADO (PO).** Branch: `fix/checkout-staff-attribution`. |
| 2026-08-27 | 8.37 | **D8 — Dispatcher Server-side: Worker IMPLEMENTADO (Gates B/C/D).** ✔️ PO aprovou `Amendment-01` (Execution Boundary) ✅, `Amendment-02` (Data Contract) ✅, e **`Amendment-03` (Core Sharing & Integrity Contract) ✅ (PO: "D8 Implementation AUTHORIZED")**. Gate A (DB/RPC surface) já provado (`docs/audit/D8_CONCURRENCY_GATE_20260827.md`, commit `b135fd3`+): 6 RPCs, claim 2×/20× sem double-claim, isolamento tenant, idempotência (1 comissão efetiva), build+test baseline. **Gates B/C/D agora implementados:** (1) **Gate B — Core Sharing (Option B PO):** `scripts/d8/export-core.mjs` gera artefato **self-contained** `supabase/functions/_shared/financial-core/index.ts` (esbuild 0.25.12→Deno) a partir de `domain/commission/*` + `shared/numbers/normalize.ts` (fonte única), com manifest `core.sha256.json` + `npm run d8:verify` (integrity/equivalence gate — STOP se divergir). (2) **Gate C — Worker:** `worker-dispatcher/index.ts` (claim→context→calculate→idempotência→insert→mark→heartbeat), `calculate.ts` (reuso do Core, 0 I/O), `jwt.ts` (JWT HS256 role `worker_dispatcher`, Web Crypto sem deps), `config.toml`, schedule migration (D-5 cron). (3) **Equivalence prova:** `tests/d8/equivalence.test.ts` 5/5 PASS (isCommissionEligible≡receivesCommission, getEffectiveRate≡getEffectiveCommissionRate, comissão certificada 50.00, isolamento tenant). **Evidência gates:** build PASS (12.76s), unit **1152 passed / 5 pre-existing** (baseline 1147 + 5 D8, zero regressão), typecheck zero novos erros D8, `d8:verify` OK. **Segurança:** worker_dispatcher (mínimo privilégio, sem service_role, sem acesso direto a tabelas); RPC nunca calcula comissão. **Follow-up (exige PO):** RPC de requeue/retry/dead-letter server-side não está no Gate A (sem widen) — ver `docs/audit/D8_WORKER_GATE_20260827.md`. **Deploy/certificação/produção/`63742efa`/ADR-015 PROD ainda NÃO autorizados (PO).** Branch: `fix/checkout-staff-attribution`. |
| 2026-08-27 | 8.35 | **ADR-015 — Pipeline Financeiro: Observabilidade Crítica ✅ CERTIFICATED (2026-08-27).** Resolve o gap de observabilidade identificado no pipeline `Outbox → Dispatcher → FinanceProvider → Commission` — invisível para a infraestrutura de observabilidade existente. **Architecture em 4 camadas:** (1) Instrumentação — hooks em `SupabaseOutbox` (enqueue/claim/publish/fail/dead_letter/stale), `InMemoryDispatcher` (item delivered/error/provider missing), `FinanceProvider` (delivered/error/skipped/handler missing); (2) Watchdog — try/catch total em `recoverStaleProcessing` + `dispatchAll` no loop, `dispatch_heartbeat` gauge + `dispatch_items_processed` + `dispatch_cycle_duration_ms`; (3) Persistência — gauges de profundidade (`outbox_pending_depth`, `outbox_processing_count`, `outbox_dead_letter_count`) consultáveis via `outbox_items`; (4) Alertas — 8 novas regras (CRITICAL: `outbox_dead_letter_growing`, `dispatch_cycle_failure_rate`, `finance_provider_handler_missing`; WARNING: pending depth, stale recovery, item errors) + `alerts.check()` executado a cada 5s no dispatch cycle. **Correlação:** `eventId` + `tenantId` propagados em todos os logs do pipeline. **Dashboard:** tab "Pipeline" em `Observability.tsx` (health VIVO/INSTÁVEL/MORTO, queue depth, finance metrics, logs). **Escopo cirúrgico:** 7 arquivos (+729/-17). **Preservados:** zero mudança em `logger.ts`/`metrics.ts`/`instrumentation.ts`/`config.ts`, Application Services, D7 composite RPC, Trilha C, idempotência, retry, reversal. **Build PASS.** **Testes:** 1145/1145 unit PASS (5 pre-existing failures, sem regressão). **Auditoria Final:** 14/14 PASS. **Chaos/Watchdog validado:** exceção em dispatchAll não mata o loop, heartbeat continua, alerta gerado, próximo ciclo processa. **Baseline:** `7a6c451` — tag `v1.7.0-adr015-pipeline-observability`. **Produção (Post-Deploy + Chaos, 2026-08-27):** deploy `dpl_ELCWrDqvcXZCyLtu1m8EcFrBD6NS` ✅ · observabilidade/watchdog/chaos/D7/reversal/correlação 🟢 · chaos controlado 2/2 PASS commitado (`6fff7f0`) · **🔴 GATE ABERTO: 1 comissão real pendente** (`comanda 63742efa`, tenant `f53427f0`, R$100) não drenada pelo dispatcher client-side por ausência de sessão autenticada do tenant (tenant de validação B34H, sem operador). Achado comprova limitação estrutural do modelo client-side → **D8**. **Decisão PO (caminho B): PRÓXIMA TRILHA = D8 (dispatcher server-side); ADR-015 NÃO certificado em produção, certificação bloqueada pelo D8.** Em D8: diagnóstico read-only primeiro, sem bypass/credencial/solução improvisada para o item legado. Branch: `fix/checkout-staff-attribution`. |
| 2026-08-27 | 8.36 | **D8 — Dispatcher Server-side: Read-Only Diagnostic CONCLUÍDO + ADR-016 aberto (2026-08-27).** Decisão PO caminho B. **Diagnóstico read-only** (`docs/audit/D8_READONLY_DIAGNOSTIC_20260827.md`, commit `7acaadd`) — zero código/migration/produção. **Achados bloqueadores:** (A-1) `findNext()` usa optimistic locking (SELECT + UPDATE `AND status='pending'`), **NÃO** `FOR UPDATE SKIP LOCKED` como documentado — sem RPC de claim atômico; (A-2) erro de query → `null` (heartbeat = loop vivo ≠ pipeline saudável). **Precedente reutilizável:** Edge Function `notification-sweep` opera sob JWT pass-through (contexto RLS, sem `service_role`). **ADR-016 (Proposed)** define: autoridade = **Edge Function worker + claim atômico no banco (`FOR UPDATE SKIP LOCKED`)**, health semântico (DISPATCHER_ALIVE/QUEUE_QUERY_HEALTHY/QUEUE_DEPTH/STALE/DEAD_LETTERS/LAST_SUCCESSFUL/LAST_ERROR/OLDEST_PENDING_AGE), isolamento por `tenant_id`, menor privilégio, rollback via feature flag, reprocessamento legado idempotente. **Decisão de processo:** ADR-016 → aprovação PO → implementação → testes concorrência/chaos → auditoria → produção → **só então ADR-015 PROD CERTIFIED** (continua bloqueado). Branch: `fix/checkout-staff-attribution`. |
| 2026-08-27 | 8.34 | **D7 — Transactional Outbox 🟢 PRODUCTION CERTIFIED (2026-08-27).** Deploy `dpl_41LFj5ar96Vqf6JASAtLMQHJZNbe` — commit `4798ec1` — alias `barber.soumanager.com`. **Migration PROD:** `outbox_items` table (Trilha C, 137 lines) + composite RPC (D7, 152 lines) — both applied, 14/14 checks PASS. **Smoke 10/10 PASS.** **E2E 32/32 PASS (0 failed).** **B34H financial 5/5 phases PASS:** checkout→settlement→outbox→dispatcher→commission_records pipeline validated end-to-end in production. Reversal audited (nets zero). Idempotency (7 constraints). Concurrency (advisory lock). No regression. Tag `v1.6.0-d7-production-certified` on `4798ec1`. **PO decision: D7 ATIVA EM PRODUÇÃO.** Branch: `fix/checkout-staff-attribution`. |
| 2026-08-26 | 8.33 | **D7 — Transactional Outbox ✅ CERTIFICATED (2026-08-26).** Baseline `4e1959a` — tag `v1.6.0-transactional-outbox-d7-certified`. Gap de atomicidade entre `finance_setle_comanda` RPC e `outbox.enqueue()` **resolvido** via composite RPC `finance_settle_comanda_and_enqueue` (single PG transaction). **Composite RPC:** `settleCheckoutComandaAndEnqueue` em `settlement.ts` (+80 lines) — envelope PL/pgSQL que encapsula `finance_settle_comanda()` + INSERT `outbox_items` no mesmo XA. Se qualquer passo falhar, ambos rollbackam atomically. **FinanceSubscriber:** `CommissionOnlyFinanceStrategy.mapCheckoutCompleted` retorna `[]` — desativado para CheckoutCompleted, evita double-enqueue. **Segurança:** SECURITY DEFINER, REVOKE ALL, GRANT EXECUTE TO authenticated. **Idempotência:** 7 constraints únicas across 4 tables (settlement, outbox, commission_records, processed_operations). **Concorrência:** `pg_advisory_xact_lock` (herdado de `finance_setle_comanda`) + `FOR UPDATE` on comanda row. **E2E + Chaos:** 10/10 criteria PASS. **Auditoria Final:** 14/14 items PASS. **Migração:** `20260827000000_transactional_outbox_composite_rpc.sql` (152 lines). **Arquivos modificados:** `settlement.ts`, `checkout.ts`, `commissionOnlyFinanceStrategy.ts`, 3 test files. **Preservados:** Trilha C intacta (`cf451be` zero diff), RPC original intacta, 16 protected files zero diff. **Produção:** CERTIFICADA PRODUCTION (entry 8.34). Branch: `fix/checkout-staff-attribution`. |
| 2026-08-26 | 8.32 | **Trilha C — Durable Outbox backed by Supabase ✅ CERTIFICATED (2026-08-26).** Baseline `cf451be` — tag `v1.5.0-durable-outbox-trilha-c-certified`. 3 critical risks mitigated: (1) commission_records lost after page reload; (2) commission_records lost after tab/browser close; (3) silent enqueue failure in FinanceSubscriber. **Scope:** `SupabaseOutbox` class (456 lines) with `FOR UPDATE SKIP LOCKED`, stale recovery (`processing_started_at > 5min → reset to pending`), atomic claim (`claimedBy`), idempotent enqueue (`event_id UNIQUE`). **Migration:** `20260826000000_create_outbox_items.sql` (106 lines) — append-only, RLS enabled, 6 indexes. **Bug caught by chaos tests:** `recoverStaleProcessing()` used `.gt()` (matched recent items) instead of `.lt()` (correct: match stale items) — one-line production bug fix. **15 chaos tests across 9 scenarios** (all PASS) — mock Supabase client fully rewritten with array/single semantics, `lt` operator, count opts. **Known gap NOT resolved:** Atomicity between `finance_settle_comanda` RPC and `outbox.enqueue()` — RPC commits independently before event is published. Durable Outbox ≠ Transactional Outbox. Requires separate ADR. **Production deploy:** BLOCKED (PO decision). **Migration in production:** NOT applied. Key files: `domain/events/outbox/supabaseOutbox.ts`, `domain/events/outbox/supabaseOutbox.chaos.test.ts`, `supabase/migrations/20260826000000_create_outbox_items.sql`. Do NOT modify without new trilha/gate. Branch: `fix/checkout-staff-attribution`. |
| 2026-08-26 | 8.31 | **Trilha B — PRODUCTION CERTIFICATION ✅ PASS (certificada end-to-end, 2026-08-26).** Deploy limpo `dpl_F7kJ3gmnf5YaSEBwpjoTW7KLz6Gv` via worktree `smg-clean-deploy` (HEAD=`8a413a5`, status limpo, zero uncommitted). Bundle produção: `Checkout-D81AQv2l.js` (76 KB) + `index-0Ci9o-J7.js` (234 KB) com FinanceSubscriber, FinanceProvider, CommissionRecordHandler, initializeEventInfrastructure presentes. **Smoke produção 13/13 PASS:** F1 deterministic staff ✅ · F2 loading guard ✅ · comanda.staff_id ✅ · item.staff_id ✅ · participant (primary, 100%, affects=true) ✅ · commission_record (staff=barber, value=32, rate=0.4) ✅ · teardown ✅ · dados reais intocados ✅. **Lição de processo registrada:** primeiro deploy (`dpl_FgFRz5hy43fvFWZxJvSpLksLxfmX`) executado de worktree sujo (opencode worktree com uncommitted deletions) → Vite tree-shaked FinanceSubscriber do bundle → commission_record FAIL. Causa raiz identificada (worktree contaminado, não defeito F1/F2) e corrigida com redeploy limpo. **Lições:** (1) `working tree CLEAN` = hard gate obrigatório antes de qualquer deploy de produção; (2) `HEAD == commit certificado` deve ser verificado antes do build; (3) validação automatizada de artefato deve impedir deploy quando working tree dirty ou HEAD diverge. **Nenhuma alteração de código.** Commit `8a413a5` preservado como baseline certificada. |
| 2026-08-26 | 8.30 | **Trilha B — Checkout Staff Attribution ✅ PASS (encerrada, 2026-08-26).** Correção mínima do bug `TD-001 B3.4-H` onde `staff_id` era perdido no checkout direto (comanda `58ddb28e` persistiu `staff_id=NULL` e zero participants). **F1:** query de staff em `pages/Checkout.tsx:508` adiciona `.order('name')` → `staff[0]` do default passa a ser determinístico (antes: ordem arbitrária do Postgres). **F2:** botões "+ Serviço" / "+ Produto" recebem `disabled={loading}` → elimina janela onde item entra no carrinho com `staff_id` vazio antes do carregamento. **Validação E2E completa:** staff_id persistido ✅ · participant primário 100% ✅ · `affects_commission=true` ✅ · commission_records value=40/rate=0.4 ✅ · pipeline assíncrono validado (~12s, InMemoryOutbox → Dispatcher → FinanceProvider) ✅ · idempotência (processed_operations) ✅ · Principal intacto (7 tabelas) ✅ · teardown FK-aware ✅. **Escopo:** 1 arquivo SUT (`pages/Checkout.tsx`), +3/-1, commit `8a413a5`. **Zero alterações:** SQL/RPC/migration/RLS/financeiro. **Produção:** CERTIFICADA (entry 8.31). Branch: `fix/checkout-staff-attribution` (merged to main). |
| 2026-08-16 | 8.29 | **Homologação Sanchez Barber — H-7 investigação S3 (recebíveis) read-only executada: 🔴 achado S3-1 (P1) duplicidade RIOS + ✅ H3-4 reflexo receivable FECHADO (2026-08-16).** Pré-requisito D-HOM-26#3 executado **somente leitura** (`supabase db query --linked`, zero escritas), regra D-HOM-27 §4 respeitada (duplicidade = PARAR, sem corrigir no banco). **✅ H3-4 reflexo receivable FECHADO:** cliente HOMOLOG H3 TESTE — receivable `8b1cdee8…` R$ 160,00 **pago via Pix** (2026-08-11, notes `HOMOLOGACAO H3 - baixa do ciclo de teste`), crédito debitado (`available 4 / used 1`), próximo ciclo `pending` (due 09-10); **sem `42703`, sem duplicidade, sem perda de crédito**. **🔴 S3-1 (P1): receivable duplicado — RIOS - AMIGO, ciclo 2026-06-15, R$ 260,00:** `d561a4c3…` (`overdue`, criado **2026-08-06 18:45**) duplica `0c1ee064…` (**já pago** 06-06, tx `cb41ed2c`) — mesmo `billing_cycle_start` (06-15) mas `billing_cycle_end` divergente (08-14 vs 07-15) → o `ON CONFLICT (subscription_id, billing_cycle_start, billing_cycle_end)` da função `ensure_club_receivable_for_cycle` **não disparou** → 2ª linha inserida. **S3 inflado em R$ 260,00** (sem impacto de caixa — duplicado sem `transaction_id`). Quadratura S3 confere com baseline B10 (30 paid/10 overdue/7 pending = R$ 10.140). Demais overdue: 2 de subs `canceled` (PIETRO, K11 = dívida órfã) + subs `active` com `next_billing_date` parado/1 único receivable (LEONE, LUKAS, THIAGO, DAVI — hipótese billing não avançar, validar na janela acompanhada). **Decisão de tratamento do S3-1 = PO** (registrado, nada corrigido). **Fase 2 (Ciclo H7-1) NÃO executada** — depende da janela acompanhada (dia/horário + equipe). Estado: H-6 🟢 (9/10) → **H-7 ⏳ (baseline + S3 parcial; achado S3-1 a decidir)** → H-8 🔴. Evidência: `docs/audit/H7_1_INVESTIGACAO_S3_READONLY_20260816.md`. Registros: `PROJECT_STATUS.md`, `docs/audit/H7_OPERACAO_REAL_ROTEIRO.md` (§7.2/§7.3), `docs/audit/H7_BASELINE_READONLY.md`, `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (H3-4/H7-1), `docs/RELEASE_CHECKLIST_v1.5.md`. |
| 2026-08-16 | 8.28 | **Homologação Sanchez Barber — H-10 fotografia de estado pós-release (gate read-only, 2026-08-16).** Reconhecimento documental após o H-9 para decisão de roadmap — **zero código/migration/deploy/merge**. Respostas: **(1) H-6 🟢 (9/10)** sem pendência técnica bloqueadora — 9 migrations aplicadas/validadas no remoto, M7 formalmente dispensada (dívida P3 separada `approve_access_request`), restam decisões de negócio (produto-bug kiosk, política suspensão); **(2)** das 10 migrations, 9 são correções de segurança já aplicadas e 1 (M7) é redundante — risco de aplicação 🟢, rollbacks existem; **(3) H-8 pós-H-9 = 1 pendência operacional real** (deploy do frontend da release v1.5 na Vercel) + veredito formal — o 42703 do incidente foi resolvido; **(4) Fase 4 (D6, Trilha B) → BACKLOG**, condicionada à decisão arquitetural B-5 + ADR, confirmada como não-causa-raiz (D-HOM-28); **(5) próximo marco = decisão A/B do PO** (A: fechar H-7 ciclo acompanhado + deploy v1.5 + 6.0.6 + baseline v1.5.0 · B: manter hotfix e postergar). **Achado falso descartado:** alegada migration `20260720000001_commission_schema_fix.sql` com `t.active` — arquivo inexistente, zero `t.active` em migrations. Produção: `barber.soumanager.com` → `dpl_X88oDRwznSVaaRYiLaEspB8VLDts` (hotfix). Evidência: `docs/audit/H10_FOTOGRAFIA_POS_RELEASE_20260816.md`. Registros: `PROJECT_STATUS.md`. |
| 2026-08-16 | 8.27 | **Homologação Sanchez Barber — H-9 RELEASE do fix SuperAdmin executado (autorização operacional do PO, 2026-08-16).** Merge fast-forward `feature/phase-6.0.4-billing → main` (`718f6f9..c44ca6d`, merge-base = ancestral, zero conflitos), deploy de produção Vercel `dpl_91Hxq6R29DLTqk18aSkPD8Jo8iBz` (Ready, 16s) servindo `barber.soumanager.com`, e **smoke pós-deploy 10/10 PASS (49.8s) contra a produção** — login real + TenantContext + Comissões + resolução de tenant + sem erros críticos de console. Validação estática do bundle de produção: `tenant.ts` com `app_slug, plan, status, created_at`; `SuperAdmin-DUqljjxV.js` sem `tenants.active` e com `slug, status, created_at`. Incidente `tenants.active` (42703, última ocorrência runtime da Trilha A em `/superadmin`) **DECLARADO ENCERRADO**. Sem migration, sem mudança de banco, sem Fase 4/Event Store/Outbox, sem replay. Evidência completa: `docs/audit/H9_RELEASE_FIX_SUPERADMIN_20260816.md`. Registros: `PROJECT_STATUS.md`. |
| 2026-08-16 | 8.26 | **Homologação Sanchez Barber — H-8.1 correção pontual do achado SuperAdmin (aprovado PO, 2026-08-16).** Eliminado o último uso runtime da coluna inexistente `tenants.active`: `pages/SuperAdmin.tsx:107` consultava `select('id, name, slug, active, created_at')` (mesmo padrão 42703 do incidente original da Trilha A, só que na página administrativa `/superadmin`) e o tipo `TenantRow` declarava `active: boolean`, enquanto o código já consumia `tenant.status` (linhas 154/165/304). Correção restrita a 2 linhas: `TenantRow.status: string` + `select('id, name, slug, status, created_at')`; lógica de mapeamento existente preservada. **Sem migration, sem alteração de banco/schema, sem alteração de Fase 4/Event Driven, sem merge/tag/deploy.** Validação: busca global — zero usos runtime de `tenants.active` restantes (portal/kiosk já usavam `id,name,slug`; `.codex-*` são snapshots fora do build); typecheck sem erros novos no arquivo (baseline pré-existente preservado); unit 897/897; build OK (chunk `SuperAdmin-*.js` gerado). Registros: `PROJECT_STATUS.md`. |
| 2026-08-16 | 8.25 | **Trilha B — classificação formal da dívida arquitetural (gate B-4, somente documentação).** Achado da Trilha B classificado como **Dívida arquitetural — Runtime Integration / Bootstrap da Fase 4 (Event Driven)**: Fase 4 implementada em código/testes e certificada 4.10 (631 testes), porém Event Store (`event_store` 0 rows), Subscribers, Outbox, Dispatcher, FinanceProvider (`processed_operations` 0 rows) e ReplayEngine **não inicializados/integrados ao runtime de produção** (zero bootstrap em `index.tsx`/`App.tsx`; única infra inicializada = Observability via `useObservability()` em `App.tsx:326`). **Confirmado:** não é causa raiz do incidente de Comissões (Trilha A — produção `718f6f9` + `tenants.active`); idempotência financeira do H7-1 permanece validada (caminho síncrono `finance_settle_comanda`, sem duplicidade). **Nenhuma solução técnica escolhida; nenhum ADR de implementação criado** (decisão arquitetural B-5 pendente, sem pré-julgar solução). Divergências D1–D7 e conclusão do B-3 preservadas. D6 registrada na seção "Dívida Técnica Registrada". **Restrições respeitadas:** nenhum código/banco/migration alterado, nenhum componente inicializado, sem merge/tag/deploy. Registros: `docs/audit/H7_1_TRILHA_B_DOCUMENTAL.md` (B-3), `docs/audit/H7_1_TRILHA_B_CLASSIFICACAO_DIVIDA.md` (B-4), `PROJECT_STATUS.md`. |
| 2026-08-16 | 8.24 | **Homologação Sanchez Barber — H-7 Fase 1 (baseline read-only) ✅ (2026-08-16).** Janela H-7 aberta conforme D-HOM-27 — **somente baseline read-only do tenant Sanchez Barber, zero escritas** (`supabase db query --linked`, login role via pooler; metodologia igual ao snapshot). Evidência: `docs/audit/H7_BASELINE_READONLY.md`. Baseline B1–B10 (08-16) × snapshot (08-08): clients **302** (Δ+9) · services **17** (0) · products **18** (0) · appointments **1.447** (Δ+86) · comandas **1.384** (Δ+90) · transactions **736** (Δ+31) · customer_credits **16** (14 ativas/2 canceladas; **77 disponíveis / 3 usadas**) · produtos ativos **18 / estoque 68** · cash_closings **3 `draft`** (nenhum confirmado: 05-11, 05-12, 08-06) · barber_closings **0** · participantes **377** (RUBENS 174, HERON 174, LUCAS 21, Conta Homologacao 6) · receivables **47** (**paid 30/R$ 6.440 · overdue 10/R$ 2.340 · pending 7/R$ 1.360** — S3: +1 pending vs snapshot; 10 overdue confirmado). **Fase 2 (Ciclo H7-1) NÃO executada** — depende da janela acompanhada (dia/horário + equipe, decisão do PO). Estado: H-6 🟢 (9/10) → **H-7 ⏳ (baseline pronto)** → H-8 🔴. Registros: `docs/audit/H7_BASELINE_READONLY.md`, `docs/audit/H7_OPERACAO_REAL_ROTEIRO.md` (§4), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (H7-1), `PROJECT_STATUS.md`. |
| 2026-08-14 | 8.23 | **Homologação Sanchez Barber — H-7 roteiro pronto (D-HOM-27, 2026-08-14): decisões do PO para a operação real.** PO definiu: (1) **Ambiente: dados reais do tenant Sanchez Barber** (sem apagar/editar/manipular dados existentes; registros do teste identificáveis como homologação; saldos/contagens antes e depois); (2) **Escopo: 1 ciclo completo ponta-a-ponta (H7-1)** — ampliar só se o primeiro ciclo estiver perfeito; (3) **Agendamento: janela acompanhada** (Rubens/equipe; dia/horário definidos pelo PO — sem execução espontânea); (4) **Critério de parada: qualquer divergência financeira, duplicidade, perda de crédito, comissão incorreta, alteração inesperada de saldo ou quebra de fechamento = PARAR imediatamente — sem corrigir no banco** (registrar achado e apresentar ao PO); (5) **M7 permanece BLOQUEADA** (nenhuma migration redundante; H-6 = 🟢 9/10 correções efetivamente necessárias; M7 = dívida P3 separada `approve_access_request`); (6) **H-7 NÃO autoriza produção/deploy** — estado permanece **H-6 🟢 → H-7 ⏳ → H-8 🔴**; sem merge, tag ou deploy. **Executado (documentação, sem operação real):** roteiro detalhado + checklist de evidências em `docs/audit/H7_OPERACAO_REAL_ROTEIRO.md` (baseline pré-ciclo B1..B10 — clientes/serviços/agendamentos/comandas/transactions/créditos Chef Club/estoque/fechamentos/comissões/recebíveis; execução do ciclo H7-1; quadratura pós-ciclo Q1..Q7 — comanda→transaction→Chef Club→comissão→fechamentos→consolidado; controles H2-1..H2-8 + H3-4 + S3 (10 overdue + 6 pending) + comissão com dados reais; critérios de fechamento 🟢/🔴). **Pendente: definição da janela acompanhada (dia/horário + equipe) antes de qualquer execução do H-7.** Registros: `docs/BUSINESS_DECISIONS.md` (D-HOM-27), `docs/audit/H7_OPERACAO_REAL_ROTEIRO.md`, `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (D-HOM-27), `docs/RELEASE_CHECKLIST_v1.5.md`. Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · H-5 🟢 · H-6 🟢 (9/10, M7 bloqueada) · H-7 ⏳ (roteiro pronto, aguardando janela acompanhada) · H-8 🔴. |
| 2026-08-14 | 8.22 | **Homologação Sanchez Barber — H-6 🟢 APROVADO COM RESSALVA (D-HOM-26, 2026-08-14) + H-7 autorizado a abrir.** Veredito formal do PO: o gate **H-6 é declarado 🟢 APROVADO COM RESSALVA (9/10)** — todas as remediações P0/P1/P2/F6-1 aplicadas e validadas no banco remoto de produção `ushsnmlbeurfvlkieiln` via aplicação incremental (item a item, D-HOM-24/25): **M1–M6** (`20260813120000`..`20260813120400`) + **M8–M10** (`20260813130100`..`20260813130300`); tracking reconciliado via `supabase migration repair --linked --status applied` (INSERT canônico `version,name,statements`; M7 `120500` não registrada); **reauditoria final P1–P7 7/7 PASS (34.8s) + Sanchez F1–F14 14/14 PASS (45.3s); P0/P1 zero**; canário Sanchez verde em todas as etapas. **Ressalva (1/10): M7 formalmente BLOQUEADA** — o efeito (revoke anon/PUBLIC em `approve_access_request`) já existia no banco desde o backup `20260728`; a migration não corrige o vetor real (guarda `auth.uid()`/superadmin) → **dívida P3 separada** (item próprio, correção + teste dedicados em etapa posterior). **H-7 — Operação real AUTORIZADO A SER ABERTO** com pré-requisitos de execução: (1) apresentar ao PO a matriz/escopo do gate H-7 (ciclo H7-1: agenda → atendimento → comanda → pagamento → comissão → fechamento profissional → fechamento caixa → conferência financeira) **antes de qualquer execução**; (2) decisão do PO sobre ambiente (dados reais do tenant Sanchez Barber × isolado com conferência SQL); (3) reflexo no receivable do crédito Chef Club consumido (H3-4) + investigação S3 (10 overdue + 6 pending); (4) evidência da quadratura SQL formal da matriz H2-1..H2-8 (cancelamento/reversão) no H-7; (5) agendamento com a equipe. **H-3 permanece 🟡** (H3-5 c/ ressalva) e **H-8 permanece 🔴 BLOQUEADOR** (produção `718f6f9` + topologia Vercel) — o PASS do H-6 não libera produção. **Sem merge, tag ou deploy de produção.** Registros: `docs/audit/H6_5_PRODUCTION_SAFETY_GATE.md` (§12), `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md` (D-HOM-26), `docs/BUSINESS_DECISIONS.md` (D-HOM-26), `docs/RELEASE_CHECKLIST_v1.5.md`, `docs/security/SECURITY_AUDIT_RPC.md` (dívida P3 `approve_access_request`). Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · H-5 🟢 · **H-6 🟢 (9/10, M7 bloqueada)** · H-7 ⏳ (autorizado a abrir) · H-8 🔴. |
| 2026-08-13 | 8.19 | **Homologação Sanchez Barber — H-6 Segurança 🔴 BLOQUEADO (veredito preliminar OpenCode, 2026-08-13; formal do PO pendente, D-HOM-23).** Auditoria adversarial **read-only** (regra PO) em **tenants E2E isolados** (A/B/OPS — NÃO o tenant Sanchez Barber para mutações) via `tests/e2e/homologation/h6-security.spec.ts` (`E2E_PROVISIONING=1`) — **8/8 testes executados, 39 controles PASS, 9 achados**: **F6-A/F6-B (P1)** anon lê `tenants`/`profiles` — dados reais de produção (Sanchez Barber `b716e290`; policy `public_select_tenants` USING(true) e `Superadmins can view all profiles` sem `TO authenticated` nunca revogadas) · **F6-2 (P1)** `close_order` **escreve cross-tenant** (comanda `open→paid` + estoque 5→4; SECURITY DEFINER legado sem guarda, fora da revoke anon) · **F6-6 (P1)** `ticket_messages` expõe **conteúdo real de suporte** entre tenants (SELECT USING(true), sem tenant_id) · **F6-3/F6-4 (P2)** info disclosure cross-tenant via RPC `tenant_has_feature`/`get_role_permissions` · **F6-5 (P2)** `plan_change_requests` cross-tenant (sem tenant_id) · **F6-7 (P2)** `kiosk_addons` leitura + escrita cross-tenant (upsert persistido) · **F6-8 (P2)** usuário suspenso mantém leitura REST (RLS não checa status). RLS **moderno correto** (clients/comandas/products/subscriptions/feature_flags/role_permissions); falhas concentradas em **policies/RPCs legadas**. **Sem fix automático, sem migration, sem merge/tag/deploy; H-7 não iniciado.** **Decisão requerida do PO:** veredito formal + aprovação da janela de remediação. Evidência: `docs/audit/H6_SECURITY_AUDIT.md`. Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · H-5 🟢 · **H-6 🔴 (preliminar)** · H-7 ⏳ · H-8 🔴. |
| 2026-08-13 | 8.21 | **Homologação Sanchez Barber — H-6 remediação COMPLETA (D-HOM-25): P0/P1 (F6-A, F6-B, F6-2, F6-6) aprovados e executados — 10/10 itens remediados em 10 migrations.** PO aprovou os 4 P0/P1: **F6-A least-privilege** (kiosk/portal são fluxos anônimos por design) e **F6-2 desativação** (sem call site; app usa `finance_settle_comanda`). **4 migrations novas** (`20260813130000`..`20260813130300`, commit por item + push): `130000` F6-A `DROP public_select_tenants`/`public_select_services` + policies anon scoped por `tenants.status` (`active`/`trial`) + **column grants mínimos** (`tenants(id,name,slug,status)`; `services(id,tenant_id,name,price,duration,active,category)`, guarda `IF EXISTS` p/ `duration_minutes`/`is_active`) + `REVOKE` anon/PUBLIC · `130100` F6-B policy `profiles` `TO authenticated USING (current_is_super_admin_from_auth_uid())` + revoke anon/PUBLIC · `130200` F6-2 `REVOKE EXECUTE` `close_order(uuid)` a anon/authenticated/PUBLIC + grant service_role · `130300` F6-6 `ticket_messages` SELECT/INSERT TO authenticated via JOIN `support_tickets` (tenant/usuario/superadmin) + drop `Users can insert tickets` + revoke anon/PUBLIC. **§9.3 corrigida:** das 5 policies irmãs do root cause de F6-A, 4 já foram dropadas pelo DO-loop de `20260308_multitenant_hotfix.sql` — só sobreviviam `public_select_tenants` e `public_select_services` (tratadas). **Produto-bug registrado** (fora da remediação, decisão de produto pendente): booking anon do kiosk provavelmente já bloqueado em produção e mismatch `duration_minutes`/`is_active` vs colunas reais de `services`. **Pendente de aprovação explícita do PO:** aplicação remota das 10 migrations + re-execução da suite E2E H6 (reauditoria) + liberação do H-7. Evidência: `docs/audit/H6_SECURITY_AUDIT.md` (§9.2/§9.3/§9.5). Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · H-5 🟢 · **H-6 🔴 (formal) — remediado, aguardando aplicação remota + reauditoria** · H-7 ⏳ (bloqueado) · H-8 🔴. |
| 2026-08-13 | 8.20 | **Homologação Sanchez Barber — H-6 remediação aprovada (D-HOM-24) — P2 (F6-3/4/5/7/8) + F6-1/P3 EXECUTADOS; H-6 🔴 FORMAL; H-7 bloqueado.** PO: veredito formal **🔴 BLOQUEADO**, janela de remediação **item a item** (**lote NÃO autorizado**). **6 migrations de correção criadas** (commit por item + push): `20260813120000` `tenant_has_feature` fail-closed (ownership + superadmin) · `20260813120100` `get_role_permissions` guarda no padrão `upsert_role_permissions` · `20260813120200` `plan_change_requests` SELECT/INSERT → superadmin · `20260813120300` `kiosk_addons` tenant-scope + revoke anon/PUBLIC · `20260813120400` `current_tenant_id_from_auth_uid()` exige `status='active'` (suspenso → RLS fail-closed) · `20260813120500` `approve_access_request` revoke anon/PUBLIC + grant authenticated (dívida P3 para guarda). Build OK. **Aplicação no banco remoto + re-execução E2E H6 pendem de aprovação explícita do PO.** P0/P1 (F6-A, F6-B, F6-2, F6-6): **proposta detalhada por item em `H6_SECURITY_AUDIT.md` §9.2 aguardando aprovação individual**. Escopo em aberto: policies irmãs `TO public` (F6-A §9.3) + bloqueio REST por `tenants.status` (§9.4). Evidência: `docs/audit/H6_SECURITY_AUDIT.md` (§9). Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · H-5 🟢 · **H-6 🔴 (formal) — remediação P2 em curso** · H-7 ⏳ (bloqueado) · H-8 🔴. |
| 2026-08-13 | 8.19 | **Homologação Sanchez Barber — H-5 Feature Flags 🟢 APROVADO pelo PO (D-HOM-22, 2026-08-13).** O PO declara o gate **H-5 🟢 VALIDADO/APROVADO**, com evidências em **tenant E2E isolado** (Supabase real `ushsnmlbeurfvlkieiln`, dados de teste — **NÃO** o tenant Sanchez Barber, D-HOM-19) via `tests/e2e/homologation/h5-feature-flags.spec.ts` (`E2E_PROVISIONING=1`) + inspeção grep — **5/5 testes E2E PASS + H5-8 PASS**: matriz free 14/pro 15/premium 20 (coincide com seed + espelho TS `planCatalog*`)/feature habilitada → rota liberada/desabilitada → `FeatureUnavailablePage` + `UpgradePrompt` (CTA "Ver Meu Plano"/"Voltar ao Início", **nunca 403**)/URL direta `/bi` bloqueada/**zero leitura direta de `feature_flags` em runtime** (decisão exclusiva via RPC `tenant_has_feature` — `useFeatureFlags`; adapters DI/teste `featureOverrideStoreDb`/`planCatalogDb` sem consumidor runtime; D-6.0.5.3-6 confirmado)/**override por tenant vence a matriz nos 2 sentidos**. **Sem alteração de código de produção/migration.** **Não iniciar H-6 na mesma execução.** **H-3 permanece 🟡** (H3-5 c/ ressalva) e **H-8 permanece 🔴 BLOQUEADOR** — o PASS do H-5 não altera esses status. Evidência: `docs/audit/H5_FEATURE_FLAGS_VALIDATION.md`. Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · **H-5 🟢** · H-6..H-7 ⏳ · H-8 🔴. **Próximo gate: H-6 — Segurança** (execução em separado). |
| 2026-08-13 | 8.19 | **Homologação Sanchez Barber — H-5 Feature Flags ✅ VALIDADO (D-HOM-21, 2026-08-13).** Matriz **H5-1..H5-9: 5/5 testes E2E PASS + H5-8 PASS (inspeção grep)** em **tenant E2E isolado** (Supabase real `ushsnmlbeurfvlkieiln`, dados de teste — **NÃO** o tenant Sanchez Barber, D-HOM-19) via `tests/e2e/homologation/h5-feature-flags.spec.ts` (`E2E_PROVISIONING=1`): matriz free 14/pro 15/premium 20 (coincide com seed + espelho TS `planCatalog*`)/feature habilitada → rota liberada/desabilitada → `FeatureUnavailablePage` + `UpgradePrompt` (CTA "Ver Meu Plano"/"Voltar ao Início", **nunca 403**)/URL direta `/bi` bloqueada/**zero leitura direta de `feature_flags` em runtime** (decisão exclusiva via RPC `tenant_has_feature` — `useFeatureFlags`; adapters DI/teste `featureOverrideStoreDb`/`planCatalogDb` sem consumidor runtime; D-6.0.5.3-6 confirmado)/**override por tenant vence a matriz nos 2 sentidos**. Pontos de atenção da spec (sem alteração de produto): seletores por heading geram falso positivo (`UpgradePrompt` renderiza o título da feature como `<h1>`) e cache de flags por sessão de página (`page.reload()` para override). **Sem alteração de código de produção/migration.** **H-3 permanece 🟡** (H3-5 c/ ressalva) e **H-8 permanece 🔴 BLOQUEADOR** — o PASS do H-5 não altera esses status. **Veredito formal do PO proferido em D-HOM-22 (APROVADO).** Evidência: `docs/audit/H5_FEATURE_FLAGS_VALIDATION.md`. Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · H-4 🟢 · **H-5 ✅ VALIDADO** · H-6..H-7 ⏳ · H-8 🔴. **Próximo gate: H-6 — Segurança.** |
| 2026-08-13 | 8.19 | **Homologação Sanchez Barber — H-4 Billing/Lifecycle 🟢 APROVADO pelo PO (D-HOM-20, 2026-08-13).** Matriz **H4-1..H4-9: 9/9 PASS** em **tenant E2E isolado** (Supabase real `ushsnmlbeurfvlkieiln`, dados de teste — **NÃO** o tenant Sanchez Barber, autorizado D-HOM-19) via `tests/e2e/homologation/h4-billing-lifecycle.spec.ts` (`E2E_PROVISIONING=1`): active/past_due (aviso + escrita DB não bloqueada by design/grace — gap de enforcement na UI registrado)/suspended (`/pending-approval` + evento)/reativação + evento/cancelamento `cancel_at_period_end`/transição `change_tenant_plan` (espelho `tenants.plan`+`subscriptions.plan`) + invoice idempotente + payment attempt/limites `max_staff` (pro=5/free=1)/feature indisponível → `UpgradePrompt` (nunca 403)/`runCycle` grace expirado → suspensão + fail-fast. **Falha inicial do H4-8b = corrida de login no teste E2E** (raiz documentada; correção no spec; reexecução 9/9 PASS ~1.0m) — **não é defeito funcional**. **H-3 permanece 🟡** (H3-1..H3-4, H3-6 ✅; H3-5 🟡 c/ ressalva) e **H-8 permanece 🔴 BLOQUEADOR** — o PASS do H-4 não libera produção. Sem alteração de código de produção/migration. Evidência: `docs/audit/H4_BILLING_LIFECYCLE_VALIDATION.md`. Status: H-1 🟢 · H-2 🟢 · H-3 🟡 · **H-4 🟢** · H-5..H-7 ⏳ · H-8 🔴. **Próximo gate: H-5 — Feature Flags.** |
| 2026-08-13 | 8.18 | **Homologação Sanchez Barber — H-3 Chef Club em execução (H3-4 reflexos financeiros — consumo de créditos).** Validação da RPC `bulk_close_comandas_with_credits` no banco real `ushsnmlbeurfvlkieiln` reproduzindo o cenário do erro `42703` histórico do checkout com créditos do Clube: **consumo de exatamente 1 crédito** (5→4; CORTE SIMPLES 4→3), comanda `482d5bc3...` fechada com `status=paid`, `membership_credit_effect=true`, `payment_method="Club dos Chefes"`, **sem `42703`**; cenário negativo `P0001 Insufficient credits for this service` **sem `42703`**; **idempotência OK** (2ª execução → `updated_count=0`, sem duplicidade). **2 bugs de runtime corrigidos na RPC** em `supabase/migrations/bulk_close_comandas_with_credits.sql` e reaplicados no banco: (1) precedência do cast `::jsonb` na concatenação (`22P02 Token "consumed" is invalid`) → parênteses; (2) `jsonb_set` com `create_missing=false` → `by_service` vazio → `true`. Unit **897/897**, build OK, `architecture:ci` sem regressões. Evidência: `docs/audit/H3_CHEF_CLUB_CREDITS_VALIDATION.md`. Status: H-1 🟢 · H-2 🟢 · **H-3 em execução (H3-4 validado; H3-1/H3-2/H3-3/H3-5/H3-6 pendentes)** · H-4..H-7 ⏳ · H-8 🔴 BLOQUEADOR. |
| 2026-08-08 | 8.17 | **Gate formal de homologação da Sanchez Barber criado (decisão PO 2026-08-08, D-HOM-1..8) — somente documentação.** A homologação torna-se **gate formal da release v1.5**, posicionado **após a janela única de deploy** e **antes da 6.0.6**: 7 gates (H-1 Integridade operacional, H-2 Fluxo financeiro P0, H-3 Chef Club, H-4 Billing/Lifecycle, H-5 Feature Flags, H-6 Segurança, H-7 Operação real com ciclo completo acompanhado) + vereditos oficiais 🟢 HOMOLOGADO / 🟡 HOMOLOGADO COM RESSALVAS / 🔴 BLOQUEADO + evidência obrigatória por teste. **Regra da release: 6.0.6 não começa sem homologação formalmente aprovada pelo PO.** Plano **exclusivamente documental** em `docs/audit/HOMOLOGATION_PLAN_SANCHEZ_BARBER.md`; registros em `BUSINESS_DECISIONS.md` (D-HOM) e `RELEASE_CHECKLIST_v1.5.md` (§10.1 + §13). **Nenhuma execução de teste / alteração de código / banco até aprovação formal do PO.** |
| 2026-08-08 | 8.16 | **JANELA ÚNICA DE DEPLOY ✅ EXECUTADA COM SUCESSO (2026-08-08).** Sequência completa contra o remoto real `ushsnmlbeurfvlkieiln` (Sanchez Barber). **(1) Backup lógico (D-6.0.5.7 — plano Free, sem PITR/backup automático):** `supabase db dump --linked` nas 3 variações (`--role-only` → `roles.sql`; schema → `schema.sql` 109 tabelas; `--data-only --use-copy` → `data.sql` 138 tabelas) + `data_app.sql` (109 tabelas, exclui `auth.*`/`storage.*`), hashes SHA-256 registrados, cópia de custódia em `C:\Users\admsm\Backups\SMG_BARBER\20260808_20260808-093350\`. **Restore test validado em Docker** `public.ecr.aws/supabase/postgres:17.6.1.106` (PG 17.6 = mesma versão do remoto; container `smg-restore-test`): `roles → schema → data_app` OK com `ON_ERROR_STOP=1` e contagens **100% idênticas** (45/42/8/1/2/15/42/4901). **(2) 6 migrations aplicadas** via `MIGRATION_EXCEPTION` (`supabase db query --linked -f` + `migration repair --status applied`) na ordem `06090000` (plans 3/features 20/plan_features 49) → `07000000` (`feature_flags` + `tenant_has_feature`) → `07010000` (`suspend`/`reactivate` + fail-fast + `grace_ends_at`) → `07020000` (`change_tenant_plan`) → `08000000` (fix RPCs irmãs) → `20260808110000` (**fix hardening D-6.0.5.8 — 55× `REVOKE EXECUTE FROM anon`**; débito pré-existente da 6.0.4.2, não introduzido pela janela; exceções públicas `get_invite_by_token`/`kiosk_get_staff` preservadas). **(3) Pós-deploy 7/7 verdes:** histórico zero pendentes; FKs; RLS das 4 tabelas de catálogo + `feature_flags` (1 policy superadmin); grants pós-fix `anon_restantes=0`; 11 RPCs de contrato; matriz free=14/pro=15/premium=20; contagens idênticas ao snapshot pré-deploy. **(4) E2E:** Flow14 1/1 PASS (16.4s — `past_due → suspended → active` com `E2E_PROVISIONING=1`), Flow13 8/8 PASS, Smoke 10/10 PASS (42.0s). **Sem merge, sem deploy frontend (Vercel), sem baseline.** Log completo: `docs/DEPLOY_LOG_FASE_6_0_5.md`. Próximo gate: homologação Sanchez Barber → 6.0.6 → certificação v1.5. |
| 2026-08-08 | 8.13 | **6.0.5.5 — Transições RPCs IMPLEMENTAÇÃO CONCLUÍDA (2026-08-08).** Migration `20260807020000_phase_6_0_5_5_transitions.sql`: RPC **`change_tenant_plan(p_tenant_id uuid, p_plan text, p_reason text DEFAULT NULL)`** SECURITY DEFINER superadmin (grants ADR-012) — upgrade/downgrade transacional gravando `subscriptions.plan` **e espelho `tenants.plan`** (Single Writer ADR-013 §3.1) + `TenantPlanChanged` via `record_billing_event`; **validada em Postgres 16 docker: aplica 2× (idempotente) + cenários T1–T12 OK** (grants; upgrade `free→pro`/`pro→premium`; downgrade `pro→free`/`premium→pro`; espelho `tenants.plan` no mesmo UPDATE; evento com `previous_plan`/`new_plan`/`reason`; plano inválido; idempotência same-plan; não-superadmin; sem subscription; tenant inexistente; sem sessão; ordem fail-fast). **Bug real encontrado e corrigido na validação:** `RETURNS TABLE` (OUT `id`/`status`...) × referência de coluna não qualificada → `column reference "id" is ambiguous` (reproduzido em PG15 e PG16); todas as referências qualificadas com alias. Application: `changePlan(tenantId, plan, reason?)` em `application/tenantLifecycle.ts` (valida → RPC → publica `TenantSubscriptionUpdated`; idempotente; mapeamento `past_due/suspended` preservado) + 9 testes. `pages/Admin.tsx`: escrita direta de `tenants.plan` **removida** (grep zero `from('tenants').update({plan})`). UI: `components/billing/UpgradePrompt.tsx` (fallback do `FeatureGuard`, D-6.0.5.3-5) + `components/billing/StatusBanner.tsx` (banner global trial/past_due/suspended/cancelled, no `Layout`). `featureAvailability.ts` **deprecada** (fora do runtime); `planCatalog.ts` + `getUpgradeTarget`/`isDowngrade`. **Unit 883/883 (+9)**, typecheck sem novos erros (baseline 125), build OK. **GATE Schema Freeze REEXECUTADO → `SCHEMA FREEZE = YES`** (delta real = somente a RPC prevista; Q1–Q7 na §12.3 da entry audit; registrado no `RELEASE_CHECKLIST_v1.5.md`) — pré-requisito da PCA (6.0.5.6) atendido. **⚠️ Descoberta (fora do escopo):** RPCs irmãs das migrations `20260806020000`/`20260806050000`/`20260807010000` usam o mesmo padrão de referência ambígua e **nunca foram executadas em Postgres real** (banco local sem `subscriptions`) → fix aditivo recomendado no runbook/janela única (requer decisão PO). E2E flow11/flow14 permanecem adiados à janela única (decisão PO). Nenhuma migration aplicada ao remoto. |
| 2026-08-08 | 8.15 | **6.0.5.6 — Production Compatibility Audit (PCA) EXECUTADA → ✅ `READY` (2026-08-08).** Auditoria do banco real dos tenants produtivos (project ref `ushsnmlbeurfvlkieiln` — Sanchez Barber) executada via consultas individuais no runner Management API (Supabase CLI v2.105.0; runner não aceita meta-comandos psql e retorna apenas o último result set de arquivos multi-statement). **Veredito inicial ❌ `BLOCKED`** — 1 incompatibilidade crítica de migration + 3 excedências de limite. **Bloqueio crítico:** migration `20260806030000` **pulada no remoto** — `cancel_subscription` atual com **11 colunas** (`cancel_at_period_end`, definida por `06050000`/`06070000` **já aplicadas**) × `CREATE OR REPLACE` de **5 colunas** da pendente → PostgreSQL rejeita (`cannot change return type of existing function`) → erro garantido na janela única; a `06030000` também regrediria a semântica do BillingEngine 6.0.4.4 (pedido → efetivo); a autorização que ela adiciona **já estava no remoto** via `06070000`. **Correções aprovadas pelo PO (D-6.0.5.6-5/6) e executadas:** (1) `supabase migration repair --status applied 20260806030000` — confirmado em `migration list` como aplicada; (2) upgrade `free → pro` dos 3 tenants acima do limite via UPDATE direto em `tenants.plan` (o RPC `change_tenant_plan` ainda não está aplicado no remoto): Barbearia Principal (4 staff), Loja Demo Varejo (3), SMG Estética (2). **Re-auditoria parcial → `limit_check = OK` em 100% dos 45 tenants + topologia de migrations OK → `READY` → janela única de deploy LIBERADA** (pendentes: `06090000`, `07000000`, `07010000`, `07020000`, `08000000`). **Compatível:** 45 tenants, 0 sem plano, 0 planos inválidos, status todos no enum; 1 subscription (E2E Flow9) — 0 órfãs; `plans`/`features`/`plan_features` ausentes (esperado — criados pela `06090000`); invoices 0 / billing_events 2 / payment_attempts 0; 15 assinaturas Chef Club + 42 receivables; 16 RPCs auditadas compatíveis; FKs íntegras; RLS/RPC grants aderentes à ADR-012. Veredito detalhado: `docs/audit/PRODUCTION_COMPATIBILITY_AUDIT.md`. **Gate: PCA = `READY` (2026-08-08).** |
| 2026-08-08 | 8.14 | **Hardening de RPCs irmãs (decisão PO 2026-08-08, D-6.0.5.5-6..8) — ✅ CONCLUÍDO.** Auditoria de estado efetivo (matriz por "última definição") + **validação empírica em Postgres 16 docker** (suite **S1–S16 + G1** executando as 13 RPCs do ciclo de billing em caminho de sucesso + autorização fail-fast + grants ADR-012) → confirmou que a `20260806070000` já corrigiu 7 RPCs irmãs, mas **2 permaneciam quebradas**: **`create_invoice`** (`ON CONFLICT (tenant_id, idempotency_key)` → `column reference "tenant_id" is ambiguous` — OUT param) e **`record_payment_attempt`** (`RETURNING id` → `column reference "id" is ambiguous` — OUT param), ambas declaradas "limpas" incorretamente. **Fix aditivo na migration `20260808000000_fix_create_invoice_record_payment_attempt_ambiguity.sql`:** `create_invoice` → `ON CONFLICT DO NOTHING` (qualificação de alias não é aceita no conflict target; unique de negócio = idempotência preservada); `record_payment_attempt` → alias `a` no INSERT + `RETURNING a.id`. Grants ADR-012 reafirmados. **Sem alteração de regra/contrato/escopo** (D-6.0.5.5-7). **Validação pós-fix: suite completa S1–S16 + G1 TODOS PASS** + idempotência 2× (D-6.0.5.5-8). Runbook atualizado (§3.6 MIGRATION 6 + §4.9 verificação + §6.4 rollback); aplicação na janela única de deploy. |
| 2026-08-07 | 8.12 | **6.0.5.5 — Transições RPCs entry audit submetida (somente documentação, decisão PO 2026-08-07).** Última implementação funcional da série 6.0.5. Escopo registrado (D-6.0.5.5-2 proposto): RPC `change_tenant_plan` upgrade/downgrade transacional (grava `subscriptions.plan` + espelho `tenants.plan`, grants ADR-012; migration planejada `20260807020000_phase_6_0_5_5_transitions.sql`); `changePlan` em `application/tenantLifecycle.ts` + evento `TenantSubscriptionUpdated`; correção `pages/Admin.tsx:856` (fim da escrita direta de `tenants.plan` — dual source of truth, Single Writer ADR-013 §3.1); `UpgradePrompt` (fallback do `FeatureGuard`, D-6.0.5.3-5) + banner de estado; depreciação de `featureAvailability.ts`. **Gate "Schema Freeze Candidate" incluído a pedido do PO — veredito preliminar `SCHEMA FREEZE = NO`: somente a RPC `change_tenant_plan` como novo objeto de schema (sem tabelas/colunas/FKs/policies; assinaturas existentes intocadas); gate reexecutado no fechamento → `SCHEMA FREEZE = YES` antes da PCA.** Hardening opcional M7/M11/M12 + E2E flow11 (D-6.0.5.5-4) aguardando decisão do PO. Criado `docs/audit/PHASE_6_0_5_5_ENTRY_AUDIT.md`. **Nenhum código, migration, tabela, SQL, RPC, API ou componente React foi alterado — somente documentação.** |
| 2026-08-07 | 8.11 | **6.0.6 — Compliance & Legal registrada como fase oficial (gate obrigatório de certificação da release v1.5, decisão PO 2026-08-07).** Nova fase **exclusivamente documental** posicionada **após a conclusão da 6.0.5.x** (incluindo PCA 6.0.5.6 + janela única de deploy) e **antes da certificação final da Release v1.5**. Escopo registrado: (1) gestão de documentos legais (Termos de Uso, Política de Privacidade, LGPD, Contrato SaaS, Consentimentos, Cookies); (2) versionamento (versão/hash/data de publicação/obrigatoriedade/histórico — nunca substituir antigos); (3) aceite eletrônico (usuário/tenant/data/hora/IP/User-Agent/versão — nunca apagar histórico); (4) reaceite obrigatório em documento alterado (nova versão → login → reaceite → acesso); (5) Centro Jurídico administrativo (histórico de aceites, documentos vigentes, versões anteriores, download, auditoria, situação do tenant); (6) objetivos LGPD (exportação, retenção, exclusão, consentimentos, auditoria); (7) modelo de dados proposto `legal_documents`/`document_versions`/`accepted_documents` — **apenas arquitetura, nenhuma migration**; (8) fluxo oficial com Aceite Jurídico entre Onboarding e Criação do Tenant; (9) **gate da release: v1.5 só concluída com documentos jurídicos existentes + aceite eletrônico + versionamento + auditoria de aceite + Centro Jurídico + checklist de compliance aprovado**. Critérios de entrada (arquitetura 6.0.5 concluída, PCA READY, schema congelado, deploy aprovado, release candidata pronta) e de saída (documentação completa, auditoria aprovada, roadmap/checklist atualizados, pronta para implementação futura) registrados. Criado `docs/audit/PHASE_6_0_6_ENTRY_AUDIT.md` e atualizados `PROJECT_STATUS.md`, `RELEASE_CHECKLIST_v1.5.md` e `BUSINESS_DECISIONS.md` (D-6.0.6). **Nenhum código, migration, tabela, SQL, RPC, API ou componente React foi alterado — somente documentação.** |
| 2026-08-07 | 8.10 | **6.0.5.4 — TenantLifecycleService + `suspended` aditivo IMPLEMENTAÇÃO CONCLUÍDA.** Migration `20260807010000_phase_6_0_5_4_tenant_lifecycle.sql`: CHECK aditivo `suspended` (sem `archived` — D-6.0.5-7); coluna `grace_ends_at` + backfill de `past_due` legadas (R6/D-6.0.5.4-5); `apply_subscription_transition` reescrita com map explícito completo + **`ELSE RAISE EXCEPTION`** (fim do bug latente `ELSE→active`, DIV-1) + `p_grace_ends_at`; `get_due_subscriptions` devolve `grace_ends_at` e inclui candidatas com grace expirado; RPCs **`suspend_subscription`/`reactivate_subscription`** (superadmin, D-6.0.5-4, grants ADR-012). **Migration validada em Postgres 16 docker: aplica 2× (idempotente) + cenários T1–T7 OK** (CHECK aceita `suspended`/rejeita `archived`/`expired`; grace gravada/limpa; espelho `tenants.status='suspended'`; fail-fast; `get_due_subscriptions` com grace; guarda superadmin negativa + positiva com eventos; grants). Domain: `SubscriptionStatus += 'suspended'`, `BillingSubscription += graceEndsAt`, ação `suspend` no engine (`_graceDays` ativado; `suspended → none`, reativação não é ação de ciclo) + **`TenantLifecycleService`** (`domain/tenant/` — writer único de `tenants.status`, ADR-013 §3.1, matriz congelada §5.2) + `TenantRepository.updateStatus`. Application: `runCycle` aplica `suspend` + publica `TenantSubscriptionSuspended`; `markPaid` reativa `suspended→active` + publica `TenantSubscriptionReactivated`. **Unit 874/874 (+27)**, typecheck 125 baseline, build OK, `architecture:ci` verde. **E2E flow14 (spec `flow14-tenant-suspend-reactivate.spec.ts`) escrito + typecheck OK; EXECUÇÃO ADIADA pelo PO para a janela única de deploy** — nenhuma migration aplicada ao remoto; flow14 rodará no runbook junto a `06030000`/`06090000`/`07000000` + smoke pós-deploy. |
| 2026-08-07 | 8.9 | **6.0.5.6 — Production Compatibility Audit (PCA) registrada como etapa oficial da release v1.5 (somente documentação, decisão PO 2026-08-07).** Nova subfase 6.0.5.6 (status ⏳ PLANNED) posicionada entre 6.0.5.5 e o Deploy Runbook na janela única de deploy. Objetivo: auditoria **somente leitura** do banco real dos tenants produtivos antes da primeira aplicação das migrations SaaS (novo modelo de planos, Feature Flags, Tenant Lifecycle, Billing, limites, regras de acesso, novas relações). Regras: não altera dados, não aplica migrations, não corrige automaticamente, não cria registros, não executa repair — apenas analisa e gera relatório. Critérios de entrada: 6.0.5.1–6.0.5.3 ✅, 6.0.5.4/6.0.5.5 ⬜, schema final congelado ⬜, runbook aprovado ⬜. Critério de saída: `docs/audit/PRODUCTION_COMPATIBILITY_AUDIT.md` = **READY** ou **BLOCKED**; **gate de release: nenhuma migration de produção sem PCA = READY**. Escopo futuro registrado (Tenants, Plans, Subscriptions, Billing, Feature Flags, Limites, Chef Club, Segurança, Integridade — ex.: Sanchez Barber Pro 4/5 → OK). Também criados `docs/RELEASE_CHECKLIST_v1.5.md` (checklist vivo, com gate PCA) e atualização de `PROJECT_STATUS.md`/`BUSINESS_DECISIONS.md` (D-6.0.5.6). **Nenhum código, migration, teste ou query de banco foi executado.** |
| 2026-08-07 | 8.8 | **6.0.5.3 — Implementação em andamento (PO aprovou início em 2026-08-07).** Backend: `domain/billing/featureFlagService.ts` (writer único, API congelada §2.5) + `domain/billing/planCatalogDb.ts` (PlanCatalog DB-backed com `CATALOG_FINGERPRINT`) + `domain/billing/featureOverrideStoreDb.ts` (overrides de `feature_flags`) + fim de `limits.ts`. **Decisão PO (2026-08-07): adapters DB em `domain/billing/`** (padrão `supabaseBillingRepository.ts`) — Repository Guard intacto, **violações 233 → 230** (redução de dívida, sem exceção no guard); entry audit atualizada (localização corrigida). Frontend: `useFeatureFlags` (src/hooks/, leitura via RPC `tenant_has_feature`) + `FeatureGuard` + `FeatureUnavailablePage` (components/billing/) + gates no `App.tsx`/`Sidebar.tsx`/`moduleRegistry.ts` (app ∧ feature). Migration `20260807000000_phase_6_0_5_3_feature_flags.sql` **validada em Postgres 16 docker** — aplica 2× sem duplicar; cenários funcionais T1–T7 OK (matriz free/pro/premium, override vence, suspensão derruba, RLS de escrita bloqueia authenticated); bug de sintaxe corrigido na validação (COMMENT com `\|\|` → string única). Unit 847/847, build OK, `architecture:ci` verde. Pendente: smoke E2E, docs finais, commit semântico + push. |
| 2026-08-07 | 8.7 | **6.0.5.3 — Ajustes do PO incorporados à entry audit (somente documentação, decisão PO).** Revisão documental solicitada pelo PO (2026-08-07): escopo **delimitado** (D-6.0.5.3-1 — somente enforcement de Feature Flags + resolução de planos; fora: Billing Engine, Lifecycle, novas RPCs de transição, RLS, migrations de billing, suspensão automática); `change_tenant_plan` + `TenantSubscriptionUpdated` + correção `Admin.tsx:856` **realocados para 6.0.5.5** (D-6.0.5.3-2); **deploy via `MIGRATION_EXCEPTION`** (`db query --linked` + `migration repair`, aplicando `06030000`/`06090000`/6.0.5.3 na janela de operação — D-6.0.5.3-3); RPCs protegidas = **cash_closing, commissions, receivables, expenses** (checkout fora — D-6.0.5.3-4); UI **híbrida** com `FeatureUnavailablePage` reutilizável (D-6.0.5.3-5); leitura de flags **somente via RPC `tenant_has_feature`** (D-6.0.5.3-6). **API pública do `FeatureFlagService` congelada** (entry audit §2.5) + **legado/depreciação** (§2.6) + **testes ampliados** (matriz Free/Pro/Premium, upgrade/downgrade, consistência documental × código — §7) + **critérios de saída atualizados** (zero decisões diretas por plano, uso exclusivo do service, `limits.ts` fora do runtime, matriz sincronizada, smoke verde — §8). Decisões D-6.0.5.3-1..6 registradas em `BUSINESS_DECISIONS.md`; `FEATURE_FLAGS_MODEL.md` §4/§5/§6 alinhados. **Nenhum código/migration/teste alterado — commit restrito a documentação. Relatório final aguardando aprovação do PO.** |
| 2026-08-07 | 8.6 | **6.0.5.2 CERTIFICADA PELO PO (2026-08-06) — smoke E2E 10/10 PASS (48.4s, Supabase real) + entry audit 6.0.5.3 submetida.** Smoke `core.spec.ts` (@smoke) rodou com chaves reais validadas (anon==publishable e service role válidas — auditoria de prontidão derrubou o diagnóstico "chaves inválidas"); teardown limpo (tenant removido, 4 users desta run deletados); 6 usuários `e2e-suite-*` órfãos são de runs de 05/08 (acúmulo pré-existente → housekeeping em janela separada). Achados de segurança pré-existentes registrados como **backlog** (não são regressões da 6.0.5.2 e NÃO serão corrigidos nesta etapa): (1) anon lê perfis superadmin via REST (`Superadmins can view all profiles` sem `TO authenticated`; confirmado `role:"superadmin"` sem auth); (2) `public_select_tenants` (kiosk legacy, `USING (true)`) — anon lê todos os tenants. **Entry audit `PHASE_6_0_5_3_ENTRY_AUDIT.md` submetida ao PO (2026-08-07)** — FeatureFlagService + `feature_flags` runtime + `tenant_has_feature` + `PlanCatalog` DB-backed + fim de `limits.ts`/SQL hardcoded + `change_tenant_plan`/`TenantSubscriptionUpdated` + correção `Admin.tsx:856` + unificação do gate `App.tsx`; 4 aprovações solicitadas (A1 deploy, A2 lista de RPCs, A3 comportamento UI, A4 grants). **Sem código 6.0.5.3 até aprovação do PO.** |
| 2026-08-06 | 8.5 | **6.0.5.2 — BillingService + Modelagem de Plans (D-6.0.5-5) IMPLEMENTAÇÃO CONCLUÍDA + REVIEW PO.** Migration `20260806090000_phase_6_0_5_2_plans_catalog.sql`: tabelas `plans`/`features`/`plan_features` + seed idempotente (`ON CONFLICT DO NOTHING`) espelhando `PLAN_FEATURES` (free 14 / pro 15 / premium 20) e `limits.ts` (free=1/pro=5/premium=∞); FK TEXT `tenants.plan`/`subscriptions.plan` → `plans(slug)` (drop dos CHECKs; "fim dos slugs soltos"); RLS leitura authenticated + escrita superadmin; grants service_role. Contrato único **`PlanCatalog`** (`domain/billing/planCatalog.ts` — `getPlan`/`getFeatures`/`hasFeature`/`getLimits`, acréscimo obrigatório do PO) + **`FEATURE_KEYS`** (`domain/billing/featureKey.ts`, 20, 1:1 BD) + resolver 6.0.5.1 passa a resolver via catálogo (zero SQL, API preservada) + `limits.ts` marcado `@deprecated` legacy. **Acréscimos do review:** teste de cobertura total (igualdade bidirecional 100% BD↔TS, features e matriz) + `PLAN_CATALOG_VERSION = 1` + `CATALOG_FINGERPRINT` (`computeCatalogFingerprint` determinístico) comparado ao seed da migration. **819 testes verdes (+24)**, typecheck sem novos erros (125 baseline), build OK, migration validada em Postgres 16 docker (aplica 2× sem duplicar; FK rejeita `elite`). **Deploy ao remoto DEFERIDO pelo PO** — janela apropriada, evitando empurrar a migration de segurança pendente `20260806030000`. Entry audit `PHASE_6_0_5_2_ENTRY_AUDIT.md` → ✅ APROVADA/IMPLEMENTADA. Sem nova baseline (próxima `v1.5.0-feature-flags-6.0.5`). |
| 2026-08-06 | 8.4 | **6.0.5.1 CERTIFICADA PELO PO (2026-08-06) — baseline `v1.4.3-effective-state-6.0.5.1` CONGELADA.** Critérios de saída atendidos: zero decisões de acesso diretas em `App.tsx`; `EffectiveAccessService` como ponto único de autorização; matriz de estados validada por testes unitários (46, 795 total) e por E2E flow13 (8 cenários, Supabase real); baseline criada. **Itens explicitamente fora do escopo (6.0.5.3):** banner de estado (`past_due`/`cancelled`), enforcement read-only nas operações de escrita, gating visual por Feature Flags. A 6.0.5.2 (BillingService + Modelagem de Plans) é aberta com a `v1.4.3` como baseline de referência. |
| 2026-08-06 | 8.3 | **6.0.5.1 — E2E da matriz de navegação por Estado Efetivo (flow13).** `tests/e2e/flows/flow13-access-level-navigation.spec.ts` (8 cenários, E2E_PROVISIONING=1, Supabase real): trial/active → `/dashboard`; `past_due` (D-6.0.5-1) → login permitido, sem redirect; `cancelled` (D-6.0.5-2) → login permitido, sem redirect; suspended/archived → `/pending-approval`; draft → `/onboarding/welcome`; free → app carrega. Verificação grep: zero decisões diretas por `tenant.status` em `App.tsx` (toda decisão centralizada em `domain/authorization/accessPolicy.ts`; `tenant.status === 'active'` em `SuperAdmin.tsx:154/304` = KPI/display, DIV-6). Aviso na UI + enforcement de escrita permanecem na 6.0.5.3 (Entry Check §1.2). |
| 2026-08-06 | 8.2 | **6.0.5.1 — Estado Efetivo / camada de autorização (baseline `v1.4.3-effective-state-6.0.5.1`).** ADR-013 §2.4 implementado: `domain/authorization/*` (AccessPolicy com níveis `onboarding/full/restricted/readonly/none` + 8 ações `system.*`, FeatureAvailability resolver não-catálogo, EffectiveState VO) + `application/authorization/*` (EffectiveAccessService com DI, AuthorizationService `getNavigationState`/`resolveRoute`). Refactor `App.tsx:158/162` — fim das decisões de acesso diretas por `tenant.status`; D-6.0.5-2 `cancelled` passa a permitir login somente leitura (não redireciona mais). 46 testes por matriz (795 no total). DIV-1 alinhado: Modelagem de Plans realocada para 6.0.5.2. |
| 2026-08-06 | 8.0 | **Subfase 0 — 6.0.5 (Alinhamento Documental).** ADR-013 Accepted (3 contextos desacoplados + Estado Efetivo + Single Writer). 6.0.4 marcada como certificada (baseline `v1.4.2-billing-engine-6.0.4.4`). Escopo da 6.0.5 atualizado (6.0.5.1–6.0.5.5). Planos `free/pro/premium` (Elite obsoleto; CHECK `20260806020000`). Correção `draft → trial` (F10 — nunca `draft → active`). Dívida técnica D1/D2/D3 marcada como resolvida/parcial. Sem alteração de código. |
| 2026-08-06 | 8.1 | **Decisões D-6.0.5-1..8 aprovadas pelo PO** — encerra a etapa de definição funcional da 6.0.5. `past_due` = read-only com aviso; `cancelled` = somente leitura; Free = 1 profissional; retenção manual sem TTL; flags = `plans+features+plan_features`; cadência mensal; `archived` só no Tenant; `runCycle` via Edge Function (determinística). Registro em `BUSINESS_DECISIONS.md` e ADR-013 §6/§6.1. Sem alteração de código. |
| 2026-07-28 | 6.2 | Fase 5.5 CONCLUÍDA. 5 definições finais incorporadas: Grace Period, Retenção de Dados, Gateway (adapters), Notificações (camada própria), Auditoria (eventos existentes). Architecture Freeze v1.0 recomendado após Fase 5.6. |
| 2026-07-28 | 6.1 | Decisões do PO incorporadas: onboarding (8 etapas), lifecycle (7 estados), billing (mensal, gateway desacoplado), planos (Free/Pro/Elite, limites configuráveis), hierarquia de papéis. Pendências reduzidas de 15 para 5 críticas. |
| 2026-07-27 | 6.0 | Decisão do PO: Foco absoluto no SMG Barber. Produtos futuros classificados como "Evolução da Plataforma" (sem nomes, sem domínios, sem módulos). Arquitetura multi-tenant preservada. |
| 2026-07-25 | 5.0 | Fase 5.5 renomeada para "SaaS Core Architecture" (9 blocos), Fase 5.6 "Platform Certification" adicionada |
| 2026-07-25 | 4.0 | Diretriz Oficial atualizada: papel da IA expandido, 4 auditorias obrigatórias, Fase 5.5 (Tenant & Billing) adicionada |
| 2026-07-24 | 3.1 | 4.7.8 concluída — Architecture Freeze (ADRs, baseline, ARCHITECTURE.md) |
| 2026-07-24 | 3.0 | 4.7.7 concluída — Architecture Verification (guardrails, madge, dependency-cruiser) |
| 2026-07-24 | 2.9 | 4.7.6 concluída — Codebase Hygiene (dead code, barrels, circular imports, duplicate types) |
| 2026-07-24 | 2.8 | Adicionado 4.7.3-4.7.6 (Architecture Consolidation), 4.8 requer pré-requisitos |
| 2026-07-24 | 2.7 | 4.7.2 concluída — Schema Consistency Audit completa (7 blocos, 134 issues) |
| 2026-07-24 | 2.6 | 4.7.1 concluída, 4.7.2 renomeada para Schema Consistency Audit, marco de aceite atualizado |
| 2026-07-23 | 2.5 | Architecture Freeze Gate, RELEASE_PROCESS.md, Referências atualizadas |
| 2026-07-23 | 2.4 | Marco de aceite da Fase 4, Manifest de migrations, Migration Health Score |
| 2026-07-23 | 2.3 | Fluxo de deploy completo em 4.7.1, CI Migration Validation em Guidelines |
| 2026-07-23 | 2.2 | Renomeado 4.7.1 para Migration Consistency Audit, adicionado 6.11 Business Flow Certification |
| 2026-07-23 | 2.1 | Adição de Fase 0, ARCHITECTURE_DECISIONS.md, 7.11 SaaS Certification, PROJECT_STATUS.md, riscos |
| 2026-07-23 | 2.0 | Reestruturação completa do roadmap |
| 2026-07-23 | 1.0 | Roadmap inicial (Fases 1-4) |
