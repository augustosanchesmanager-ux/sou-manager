# AGENTS.md — SOU MANA.GER (SMG Platform)

> **Princípio (PO, 2026-09-28):** este arquivo ensina **como trabalhar** no projeto; o repositório e `docs/` são a **fonte da verdade** sobre o que o projeto contém.
> Se a informação é descoberta corretamente olhando código, tipos ou docs, ela **não** pertence aqui. Não copie inventários para o `AGENTS.md`.
> Antes de alterar um módulo, consulte a implementação e a documentação vigente — nunca assuma contrato (API, RPC, eventos) por este arquivo.
> Manutenção deste arquivo é frente documental isolada: não misturar com alteração de código, banco ou produto.

---

## 1. Identidade do projeto

- **Produto comercial ativo:** apenas **SMG Barber**. "Club dos Chefes" é módulo do SMG Barber, não um SaaS.
- **Decisão arquitetural permanente:** arquitetura sempre genérica, modular e multi-tenant; regras de negócio, docs e implementação consideram **somente** o produto ativo. Nada de feature/doc para segmentos futuros por hipótese. *"Arquitetura pensa no futuro. Negócio pensa no presente."*
- **Roadmap CONGELADO desde 2026-07-24** (`ROADMAP.md`, decisões D1–D9): nenhuma fase nova, nenhuma reorganização. Só evolução documentada por ADR.
- **Stack:** React 19 · Vite 6 · TypeScript 5.8 · Tailwind v4 (config via CSS — **não existe** `tailwind.config`) · Supabase (PG + Auth + Realtime) · Google Gemini (`@google/generative-ai`) · deploy Vercel.
- **Router: `HashRouter`, nunca `BrowserRouter`** — exigido pelo rewrite SPA do `vercel.json`.
- **Estado:** só React Context (`AuthContext` → `TenantProvider` → `AppProvider` → `ThemeProvider`). Sem Redux/Zustand.
- **Glossário obrigatório:** `docs/TAXONOMY.md` (SMG Platform = ecossistema, SMG Core = arquitetura técnica). Domínios: `{produto}.soumanager.com` — **nunca** `app.soumanager.com`.
- **Idioma:** documentação funcional/de negócio em pt-BR; código e identificadores em inglês.

### Estrutura de diretórios (fonte clássica de erro)

- Alias **`@/` aponta para a RAIZ do repositório**, não para `src/` (`vite.config.ts`).
- Existem **duas árvores de código**: na raiz (`components/`, `context/`, `hooks/`, `pages/`, `services/`, `domain/`, `application/`) **e** sob `src/`. Verifique ambas antes de criar arquivo — evite duplicatas.
- Barrel: `services/supabaseClient.ts` re-exporta tudo de `src/lib/supabase/`.

---

## 2. Regras invioláveis

### Multi-tenant e RLS

- Isolamento por `tenant_id` via RLS; helpers centrais `current_tenant_id_from_auth_uid()` e bypass `current_is_super_admin_from_auth_uid()` (ambos `SECURITY DEFINER`).
- `AuthContext` resolve o tenant efetivo pela RPC `get_auth_access_context`; `TenantContext` carrega o registro via `resolveTenantForUser()`.
- **Bug de dado entre tenants quase sempre é** regressão de política RLS ou filtro `tenant_id` ausente na query do front — nunca roteamento de schema.
- Nunca afrouxar RLS, remover filtro de `tenant_id` ou criar RPC sem autorização. Antes de mexer em RLS/RPC: ler `docs/security/SECURITY_AUDIT_RLS.md` e `docs/security/SECURITY_AUDIT_RPC.md`.
- **Hardening a confirmar antes de tocar RPC/RLS** (verificar estado — pode já estar aplicado): migration `20260723000000_security_fix_rls_critical.sql` em PROD · check de `auth.uid()` em `approve_access_request()` · destino de `close_order()` (legado) · `FOR UPDATE` em SELECTs críticos de RPCs.

### Cliente Supabase

- Importar de `services/supabaseClient.ts` ou `src/lib/supabase/client.ts`.
- `getSharedClient()` → tabelas em `public`; `getSchemaClient(schema)` / `getScopedClient({schema, tenantId})` → tabelas de domínio quando multi-schema ligado; `getClientForTable(tableName, tenantId)` escolhe sozinho.
- **Nunca** instanciar `createClient` cru em componente/página.

### Multi-schema (opcional)

- `VITE_SUPABASE_MULTI_SCHEMA_ENABLED=true` roteia tabelas de domínio para schema `barber`/`auto`/`club`; caso contrário tudo fica em `public`. Tabelas centrais (`profiles`, `tenants`, `staff`, `audit_logs`…) são sempre `public`.
- Resolução de app: `src/middleware/resolveApp.ts` (mapa explícito → heurística de subdomínio → fallback `barber`); roteamento em `src/lib/supabase/schemas.ts`.

### Migrations e banco

- Mudança de schema = arquivo **timestampado** em `supabase/migrations/`. Não há runner automático no build do front.
- **Aplicar migration no banco remoto de produção exige aprovação explícita do PO.**

### Financeiro

- **ADR-001:** `domain/commission/` (comissão teórica) e `application/cashClosing/` (rateio efetivo de fechamento de caixa) são domínios **distintos**. **Nunca** substituir um pelo outro sem decisão de negócio que altere o ADR. Ver `docs/adr/ADR-001-Commission-vs-Settlement.md`.
- D8 (worker de outbox): canônicos **não se editam** em D8 — `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `domain/events/outbox/supabaseOutbox.ts`. Divergência = **STOP**: `npm run d8:verify`. Data path do worker nunca usa `service_role`.

### D8 — worker de outbox (Edge Function)

- Arquitetura: `pg_cron → pg_net → worker-dispatcher Edge Function → RPCs` via role **worker_dispatcher** (NOLOGIN, sem bypass RLS). **Nunca `service_role` no data path.**
- Secrets lidos pelo worker: `SUPABASE_PUBLISHABLE_KEYS` (auto-injetado), `APP_URL` e `EDGE_JWT_SECRET` (**custom secrets** no dashboard). Bloqueio conhecido (2026-08): `EDGE_JWT_SECRET` setado no dashboard mas não injetado no Edge Runtime → worker responde 503 e não completa o ciclo — verificar status antes de diagnosticar. **Nunca criar secret custom com prefixo `SUPABASE_`** (a plataforma rejeita).
- pg_cron: registrar com `cron.unschedule()` + `cron.schedule()` — **nunca** `UPDATE` direto em `cron.job` (permission denied). Harness em `tests/d8/harness/*.ps1` e prova de equivalência em `tests/d8/equivalence.test.ts`.
- **Stop conditions D8 (Amendment-04) — violação quebra a certificação PROD:** sem alteração no cálculo de comissão D7 · sem segunda regra financeira · sem acesso direto às tabelas do worker · sem cross-tenant · sem quebra de idempotência · sem claim antes de `retry_next_retry_at` · sem perda de item.

### Testes

- **Nunca alterar teste para fazê-lo passar.** Corrigir o código ou propor mudança de comportamento ao PO.

### Local Demo Mode (crítico para debugar)

Se **não há env do Supabase** e o host é `localhost`/`127.0.0.1`, o app sobe em modo demo silencioso: sessão falsa em `soumanager.local.demo.session`, usuário/tenant hardcoded, tudo emulado em `soumanager.local.demo.db`.

- Login demo: `teste@soumanager.local` / `12345678`.
- **Implicação forense:** bug de auth/dados em localhost pode ser artefato do modo demo. Verifique `hasSupabaseEnv` e `isLocalDemoEnabled()` em `src/lib/supabase/client.ts` antes de culpar RLS/RPC.

---

## 3. Governança e autorização

### Governança Unificada (Antigravity + OpenCode) — Frente P02-D

> **Status da Frente P02-D:** **IMPLEMENTADA** no tocante à definição da arquitetura unificada de governança (decisão PO, 2026-10-22).

- **Fonte Única de Verdade (Single Source of Truth):** O arquivo `AGENTS.md` na raiz do projeto é a **Fonte Única de Verdade** normativa para o fluxo de engenharia da SMG, vinculando integralmente tanto o **Antigravity (ambiente principal)** quanto o **OpenCode (ambiente alternativo)**.
- **Proibição de Duplicação e Espelhamento:** É **expressamente proibida a duplicação ou o espelhamento de arquivos de governança** entre `.agent/` e `.opencode/`. A máquina de estados, o ciclo de transição e os invariantes de governança residem centralizadamente neste `AGENTS.md` (e no contrato formal referenciado em `docs/adr/ADR-028-smg-gate-formal-contract.md`), eliminando qualquer risco de fragmentação ou divergência entre ferramentas.
- **Isolamento de Infraestrutura (`MERGE ≠ DEPLOY PROD`):** O princípio de que *Merge autorizado não significa Deploy de produção autorizado* é sustentado pela **aprovação manual no Environment `Production`** do workflow `deploy-production.yml` e pela promoção explícita via `vercel promote` — **não** pelo Ignored Build Step, que está inativo por decisão (ADR-049). O repositório permanece conectado ao Git: a branch de produção continua sendo `main` e os **preview builds seguem ativos**; o build de produção acontece normalmente, mas **sem receber o domínio público** até o promote. O **único caminho para produção** é `.github/workflows/deploy-production.yml` (`Deploy Production (Promote Controlado)`), disparado por `workflow_dispatch`, com aprovação humana no Environment `Production`. Mecânica e verificação em [Mecânica real de deploy](#mecânica-real-de-deploy-vercel-smg-barber).

### Authorization Record (Token de Autorização)

Todo Pull Request de transição de fase/subfase ou solicitação formal de aprovação de deploy deve conter obrigatoriamente, no corpo de sua descrição, um bloco YAML estruturado de **Authorization Record**:

```yaml
authorization_record:
  ticket: "P02-D"              # identificador da frente ou tarefa (ex: P02-D, H2-8, P-AUTO)
  authorized_by: "Augusto (PO)" # responsável formal pela deliberação
  date: "2026-10-22"          # data da autorização formal (YYYY-MM-DD)
  target_env: "prod"          # ambiente alvo: "local" | "ci" | "staging" | "prod"
  merge_approved: true        # boolean (true | false)
  deploy_approved: false      # boolean (true | false) — merge aprovado NÃO autoriza deploy
```

Nenhum merge em `main` e nenhuma promoção para ambiente de produção pode ser executada sem a presença e validação deste registro estruturado.

### Papéis

| Responsável | Escopo |
|---|---|
| **Antigravity / OpenCode** | Arquitetura, código, testes, docs técnicas, ADRs, CI/CD, automações, validações |
| **Augusto (PO)** | Produtos, módulos, nomenclatura, planos, onboarding, estratégia, domínios, infra, deploy, fornecedores, políticas, LGPD |

Itens comerciais **nunca** são decididos automaticamente pelo Antigravity ou OpenCode.

### Protocolo SMG Change Control (precedência)

Todo trabalho de engenharia segue o **SMG Change Control Protocol** — `.opencode/SMG_CHANGE_CONTROL.md` + `.opencode/AGENTS.md` (carregado automaticamente nas sessões) + skills `smg-*` em `.opencode/skills/`:

```
INTAKE → AUDIT → CLASSIFY → STOP/GATE → ISOLATE → IMPLEMENT → VALIDATE → STOP/GATE
  → COMMIT AUTHORIZATION → COMMIT → STOP/GATE → PUSH AUTHORIZATION → PUSH → PR
  → CI/E2E → STOP/GATE → MERGE AUTHORIZATION → MERGE → POST-MERGE
  → DEPLOY AUTHORIZATION → DEPLOY → POST-DEPLOY → CLOSE
```

- Não pular etapa nem STOP/GATE; nunca misturar frentes não relacionadas; nunca implementar fora do escopo autorizado.
- Invariantes: diff isolado antes de commit · `git diff --check` sempre · separar **EVIDENCE / INTERPRETATION / GAP / DECISION** · nunca modificar produção durante investigação.
- Execução P.02 nova: começar por `smg-change-control` fazendo só `INTAKE → AUDIT → CLASSIFY → STOP` e aguardar autorização do PO.

> **Precedência registrada (decisão do PO, 2026-09-28):** o protocolo SMG (set/2026) **governa commit, push, merge e deploy**, que exigem autorização explícita. A Política de Versionamento de 2026-08-06 ("commit semântico e `git push` automáticos") fica **superada nesses pontos**, pendente de formalização em documento/ADR pelo PO. Quando os dois documentos divergirem, vale o mais restritivo: **parar e perguntar ao PO**.

### Sempre exigir aprovação explícita do PO

- Merge em `main` (merge só no encerramento da fase completa, nunca durante subfases) · deploy em produção · migration em produção · novo ADR · mudança de regra de negócio · operação destrutiva (rollback, exclusões).
- **`MERGE ≠ DEPLOY PROD`** (ADR-026): merge em main não implica deploy. O bloqueio é a **aprovação manual no Environment `Production`** + o `vercel promote` + o guard anti-regressão do workflow de promote. O Ignored Build Step (`commandForIgnoringBuildStep`) está **deliberadamente vazio** — ver (B) abaixo e ADR-049; não é pendência e **não deve ser restaurado**.
- **Deploy de produção só pelo workflow.** `vercel --prod` / `vercel deploy --prod` por CLI é **proibido**: o Ignored Build Step não é avaliado em deploys de CLI, então esse caminho contorna o ADR-026, o Environment `Production` e o guard anti-regressão. Detecção e incidente registrado em [Mecânica real de deploy](#mecânica-real-de-deploy-vercel-smg-barber).

### Sempre executar automaticamente (sem perguntar)

Atualizar `ROADMAP.md`, `PROJECT_STATUS.md`, ADRs, Entry Checks (`docs/audit/`), documentos da fase e changelog; commit semântico e push **somente após a autorização do gate correspondente** (ver precedência acima).

### Sequência obrigatória por subfase (PO, 2026-08-06)

`Implementação → Testes unitários → Build → Typecheck → E2E → Auditoria → Atualização da documentação → Commit semântico → Push da branch → Push das tags`

**A subfase só é considerada encerrada após essa sequência completa** (commit/push após autorização do gate).

### Antes de iniciar qualquer nova fase (regra de entrada)

1. Auditoria documental · 2. Auditoria arquitetural · 3. Auditoria de nomenclatura · 4. Auditoria de consistência.

Cada fase documenta: objetivo, escopo, critérios de entrada/saída, dependências, arquivos alterados, testes, riscos, responsável, próxima etapa.

Baseline certificada = commit semântico + tag anotada + push da branch e da tag + ROADMAP/PROJECT_STATUS/docs da fase atualizados.

### Mudança estrutural exige ADR antes de implementar

Roadmap congelado: sem ADR não há mudança estrutural. Sem ADR também não se cria novo Repository, Application Service, camada ou abstração — na dúvida, resolver dentro do padrão existente e **interromper para propor** antes de escrever código (duplicação, inconsistência, nomenclatura errada, fluxo confuso, doc divergente).

---

## 4. Como o agente trabalha

- **Investigar primeiro, alterar minimamente.** Bugfix = correção mínima, sem refactor junto.
- **Checklist forense** (aplicar a todo bug): (1) é localhost / modo demo? (2) `tenant_id` consistente na query e na RLS? (3) `profileStatus` travado em `pending`? (4) mismatch de `VITE_SUPABASE_MULTI_SCHEMA_ENABLED` vs ambiente? (5) listener/subscription duplicado (`onAuthStateChange`, `useEffect` sem cleanup)? (6) a causa raiz é efeito colateral ou sintoma — rastreie UI → contexto → RPC/query.
- **Padrões já observados:** `setState` duplo em bloco `finally` (cadeia de re-render) · provider sem array de dependência · retry sem backoff (nenhuma chamada embutida — verificar manualmente) · replay de eventos do Supabase Realtime se habilitado.
- **Alvos de debug** (loops, execução dupla, cascata): `src/lib/supabase/client.ts` (demo mode, subscribers) · `context/AuthContext.tsx` (session listener, `fetchAccessContext`) · `src/context/TenantContext.tsx` (`refreshTenant`) · `src/context/AppContext.tsx` (hostname, `setActiveAppContext`) · `App.tsx` (rotas e guards).
- **Guardas de rota:** `ProtectedRoute` (redireciona `pending`/`suspended` para `/pending-approval`), `ManagerRoute` (bloqueia `barber`/`receptionist`), `SuperAdminRoute`. Loop de redirect / loading infinito = corrida entre `AuthContext.loading` e `TenantContext.loading`, ou `profileStatus` preso.
- **Infra de eventos/observabilidade:** existe e está madura (`domain/events/` com bus, event store, subscribers, outbox com retry/dead-letter, finance provider idempotente, replay engine; `src/lib/observability/` com dashboard em `/#/observability`). Para contratos exatos, **ler o código** — não confiar em cópia histórica deste arquivo.

---

## 5. Comandos e gates

### Comandos

```bash
npm install
npm run dev                # Vite, porta 3000, host 0.0.0.0
npm run build              # produção → dist/
npm run typecheck          # tsc --noEmit
npm run lint               # biome — APENAS src/  (lint:fix para auto-correção)
npm run test               # vitest run (unit); exclui tests/e2e e tests/homologation
npx vitest run <caminho>   # um arquivo de teste
npm run test:e2e           # Playwright (sobe dev server se baseURL for localhost)
npm run test:e2e:smoke     # suíte @smoke
npm run test:e2e:ui        # modo interativo
npm run architecture:ci    # gate de CI (modo baseline)
npx vitest run --config vitest.h2-8.config.ts tests/homologation/h2-8/<spec>  # harness H2-8 sob demanda
npm run d8:verify          # integridade do core exportado p/ Edge Function — STOP em divergência
git diff --check           # obrigatório antes do commit
```

### Gates de CI (`.github/workflows/ci.yml`, ADR-022)

- **Bloqueadores** (job agregado `validate`): `typecheck` · `build` · `unit` · `architecture:ci`.
- **Advisory** (`continue-on-error`): `lint` · `e2e-smoke`.
- E2E é obrigatório quando há mudança de fluxo crítico P0/P1 e antes de promoção final.
- Alterar workflows/CI exige PO + ADR (ADR-024 está *Proposed*).
- Override de gate: somente para **falha de infraestrutura** (nunca de lógica) e só com autorização do PO — `docs/runbooks/ci-gate-override.md`.

### Armadilhas de verificação

- **`npm run lint` só cobre `src/`.** `domain/`, `application/`, `components/`, `pages/`, `hooks/` (raiz) **não** são lintados — lint verde não significa repo limpo.
- **Nenhum formatter ativo** (biome com `formatter.enabled: false`). Não reformatar arquivos por conta própria.
- **`architecture:ci` pode passar mascarado.** O runner conta violações pela regex `Total: N violation`; guards que reportam `Total: N error(s)` (Forbidden Imports) ou `Found N circular dependency` são contados como 0. *Evidência (2026-09-28):* `architecture:ci` sai com exit 0, mas `guard-imports.mjs` e `guard-circular.mjs` saem com exit 1 (1 forbidden import: `components/billing/StatusBanner.tsx`; 1 circular: `domain/billing/repository.ts ↔ supabaseBillingRepository.ts`). Para verificação real, rodar os guards individuais. **Corrigir o runner é mudança de CI → PO + ADR.**
- Baseline de arquitetura: `architecture-baseline.json` (repo 233 / imports 0 / circular 0) — violações não podem aumentar.
- **Verificação de estado externo exige resolução ao vivo — nunca eco de constante.** Nenhuma checagem de infraestrutura/ambiente pode depender de ID estático, deployment fixo ou valor cacheado em script. A cadeia obrigatória é **domínio/alias público → `deploymentId` → commit SHA / metadados**, resolvida em tempo real: `GET /v4/aliases/<domínio>?teamId=…` → `GET /v13/deployments/<deploymentId>?teamId=…`. *Incidente (2026-11-17):* script com `dpl_…` hardcoded reimprimia sempre o mesmo SHA sob o rótulo do domínio; produção havia sido promovida em sequência (`071dee4` → `893c578` → `65a13d4` → `8686463`) e o registro documental afirmou "alias fixo, não se moveu". **Valor que não varia entre execuções é suspeito, não confirmação.** Registro completo: `docs/audit/ERRATA_20261117_PRODUCTION_BASELINE.md`.

### E2E (Playwright)

- Testes em `tests/e2e/` (fixtures, Page Objects, flows, smoke, regression). **Nunca** acessar seletor direto no teste — usar Page Objects e fixtures de auth. Dados demo estáticos (`tests/e2e/data/`) para reprodutibilidade.
- Roda contra a app real: exige `.env.local` com `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (login real via Supabase; helpers lançam erro sem isso). CI injeta também `SUPABASE_SERVICE_ROLE_KEY`.
- `PLAYWRIGHT_BASE_URL=<url deploy>` roda contra ambiente publicado e **não** sobe dev server.
- `expect.timeout: 30_000` de propósito — páginas são `React.lazy` compiladas sob demanda; timeout curto gera flake.

### Convenções de teste unitário

`tests/README.md` é a referência: nomes `should_<resultado>_when_<condição>()`, builders de `tests/builders/` (nunca objetos literais grandes), AAA com comentários em cenários > 5 linhas, `vi.mock` no topo do arquivo, **nunca** mockar funções puras de domínio, `vi.clearAllMocks()` em `beforeEach`. Testes de `application/` e `domain/` ficam co-localizados com o código testado.

### Ambiente (`.env.local` na raiz, não commitar)

```env
VITE_SUPABASE_URL=...          VITE_SUPABASE_ANON_KEY=...
VITE_GEMINI_API_KEY=...        # vite.config.ts injeta em process.env no build
VITE_SUPABASE_MULTI_SCHEMA_ENABLED=false   # opcional
VITE_APP_HOSTNAME_MAP={"custom.domain":"barber"}   # opcional
```

---

## 6. Referências

| Assunto | Onde |
|---|---|
| Roadmap, decisões D1–D9 | `ROADMAP.md` · status: `PROJECT_STATUS.md` |
| Nomenclatura oficial | `docs/TAXONOMY.md` |
| Arquitetura / dados / funcionalidades / contribuição | `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/FUNCIONALIDADES.md`, `docs/DESENVOLVIMENTO.md` |
| ADRs (índice) | `docs/adr/README.md` |
| Auditorias de segurança | `docs/security/SECURITY_AUDIT_RLS.md`, `docs/security/SECURITY_AUDIT_RPC.md` |
| Evidências de fase, Entry Checks, governança | `docs/audit/` |
| Testes (convenções, builders, mocks) | `tests/README.md` |
| Protocolo de mudança e skills | `.opencode/SMG_CHANGE_CONTROL.md`, `.opencode/AGENTS.md`, `.opencode/skills/` |
| Governança unificada e contrato formal | `AGENTS.md` (raiz) · `docs/adr/ADR-028-smg-gate-formal-contract.md` (Frente P02-D IMPLEMENTADA) |
| Eventos / outbox / replay / observabilidade | `domain/events/`, `src/lib/observability/` (ler o código) |
| D8 worker + harness | `supabase/functions/worker-dispatcher/`, `tests/d8/` |

**Deploy:** Vercel, saída `dist/`, rewrite de paths para `index.html` (por isso HashRouter). Deploy em produção = decisão do PO.

### Mecânica real de deploy (Vercel `smg-barber`)

- **(A) Produção = branch `main`.** O projeto está conectado ao repositório (`link.productionBranch = main`, `gitProviderOptions.createDeployments = enabled`). Os **preview builds** de PR/branch continuam ativos e **não devem ser desativados**.
- **Previews de commit não assinado ficam `BLOCKED`.** Com `gitProviderOptions.requireVerifiedCommits = true`, commit cuja verificação no GitHub é `unverified` gera deployment em `BLOCKED` (nenhum preview é publicado e o check `Vercel – smg-barber` falha). Merge commits gerados pelo próprio GitHub são `verified` e passam. É mecanismo **distinto** do Ignored Build Step: um governa *se* o build acontece, o outro *se o artefato é publicado*.
- **(B) O Ignored Build Step está desativado por decisão — NÃO restaurar.** O campo `commandForIgnoringBuildStep` do projeto está **vazio** (`""`), e isso é **decisão registrada** (ADR-049, 2026-11-17), não configuração esquecida.

  **Por que:** o job `promote` consome um deployment `target=production` que a Vercel builda no merge. O comando abaixo, quando `VERCEL_ENV=production`, executa `exit 0` — e `exit 0` **cancela** o build. Aplicá-lo **eliminaria o candidato**: não existiria artefato `target=production` para o `vercel promote` promover, e o único caminho de publicação deixaria de funcionar. A existência do build desacoplado do alias é a fundação do gate Blue/Green.

  ```bash
  # NÃO APLICAR — incompatível com o fluxo de promote (ADR-049).
  # exit 0 = cancela o build; exit 1 = mantém o build.
  if [ "$VERCEL_ENV" = "production" ]; then echo "production: apenas via promote controlado"; exit 0; fi; exit 1
  ```

  Verificação read-only do estado atual (esperado: campo vazio):

  ```bash
  curl -sS -H "Authorization: Bearer $VERCEL_TOKEN" \
    "https://api.vercel.com/v9/projects/<projectId>?teamId=<teamId>" | jq -r '.commandForIgnoringBuildStep // "AUSENTE"'
  ```

  **Estado verificado em 2026-11-17 (read-only):** `""`. Consequência: cada merge em `main` gera deployment `target=production` `READY` **sem alias de domínio** — o domínio só é atribuído pelo `promote`. O invariante `MERGE ≠ DEPLOY` é sustentado pela aprovação manual no Environment `Production` + `vercel promote`, não por este mecanismo. Evidência: `docs/audit/ERRATA_20261117_PRODUCTION_BASELINE.md` e [ADR-049](./docs/adr/ADR-049-deploy-gate-pre-atribuicao.md) (R1/R2).
- **(C) Único caminho para produção = aprovação manual no GitHub Actions.** `.github/workflows/deploy-production.yml` (`Deploy Production (Promote Controlado)`): `workflow_dispatch` → Environment `Production` (reviewer obrigatório) → `vercel promote <deployment>`. `dry_run=true` por padrão; `dry_run=false` exige `confirm` idêntico ao projeto e `deployment_url`.
  - **Guard anti-regressão (bloqueante):** antes do promote, compara `$GITHUB_SHA` com o HEAD atual de `main` e falha com `🚨 Regressão evitada: O commit que você está tentando promover não é o mais recente da main`.
  - **Aviso de deployment defasado (não bloqueante):** se o SHA do deployment alvo difere do HEAD de `main`, emite `::warning::` — rollback documentado (promover deployment anterior) é permitido, ver `docs/runbooks/P-AUTO_PROMOTE_RUNBOOK.md`.
  - **Timeouts:** todos os jobs (`resolve-validate`, `promote`, `post-validate`) têm `timeout-minutes: 15`.
- **(D) Deploy por CLI é proibido — bypass conhecido.** O Ignored Build Step só é avaliado no caminho Git. `vercel --prod` / `vercel deploy --prod` a partir de checkout local publica direto em produção e **não** é bloqueado por ele. Assinatura no histórico: deployment com `source: "cli"`, `meta.actor` preenchido e `meta.githubCommitVerification` ausente.
  - **Incidente observado (2026-11-08):** o merge `577237a` foi corretamente `CANCELED` pelo Ignored Build Step às `09:08:29Z`; 26s depois (`09:08:52Z`) um deploy `source: cli` (actor `antigravity`) republicou `46144ec`, SHA **anterior** ao HEAD de `main`. O delta funcional foi zero (só `.github/` e `AGENTS.md`), mas o caminho de bypass é real e não é coberto pelo bloqueio.

---

## Governança de Backlog (`docs/backlog/`)

- **Fonte Única de Verdade (SSOT):** O diretório `docs/backlog/` é a **Fonte Única de Verdade** do backlog operacional e técnico do projeto, organizado em:
  - `docs/backlog/INDEX.md` — índice executivo (legenda de status, prioridades atuais e mapa de frentes);
  - `docs/backlog/<frente>.md` — detalhamento técnico por frente (`financeiro.md`, `agendamento.md`, `seguranca-rls.md`, etc.);
  - `docs/backlog/_ARCHIVE.md` — arquivo histórico para itens concluídos (`DONE`) há mais de 30 dias.
- **Leitura obrigatória antes de codar:** Antes de iniciar qualquer tarefa, ler `docs/backlog/INDEX.md` e **apenas** o arquivo `<frente>.md` correspondente à frente ativa.
- **Fluxo obrigatório em 4 etapas:**
  1. **Diagnóstico:** mapear causa raiz, escopo e dependências (sem alterar código);
  2. **Planejamento:** definir plano técnico e critérios de aceite — **parar para aprovação explícita do PO** em decisões de produto, regra de negócio ou arquitetura;
  3. **Implementação (`IN_PROGRESS`):** executar exclusivamente na branch da frente, mantendo o status atualizado;
  4. **Validação (`REVIEW` / `DONE`):** comprovar execução dos gates, registrar evidências na frente e abrir PR.
- **Proibições expressas:**
  - É **proibido** marcar um item como `DONE` sem evidência verificável registrada na frente;
  - É **proibido** criar tarefas paralelas fora de `docs/backlog/`;
  - É **proibido** presumir autorização para deploy em produção (`MERGE ≠ DEPLOY PROD`).
- **Definition of Done (DoD) padrão:**
  - Isolamento multi-tenant (`tenant_id` / RLS) preservado;
  - Zero dados mockados em produção;
  - Comandos de validação passando: `npm run typecheck`, `npm run lint`, `npm run test` e `npm run build` (e, quando aplicável, os gates do projeto `npm run smg:verify` / `npm run architecture:ci`);
  - Evidência de validação preenchida no arquivo `<frente>.md` e status sincronizado em `docs/backlog/INDEX.md`.


---

# Reversa

> Framework de Engenharia Reversa instalado neste projeto.

## Como usar

Use o fluxo adequado no chat:

- `reversa` — descobrir e documentar um sistema existente
- `reversa-new` — criar PRD e specs para um projeto novo
- `reversa-forward` — implementar ou evoluir código a partir das specs
- `reversa-migrate` — planejar a migração de um sistema legado
- `reversa-docs` — gerar o mini-site visual da documentação
- `impeccable` — design de front-end: criticar, auditar e polir interfaces (Impeccable, Apache 2.0)
- `reversa-agents-help` — consultar o catálogo completo de agentes

## Comportamento ao ativar

Quando o usuário digitar `reversa` sozinho em uma mensagem:

1. Ative o skill `reversa` disponível em `.agents/skills/reversa/SKILL.md`
2. Leia o SKILL.md na íntegra e siga exatamente as instruções do Reversa

## Regra não-negociável

Por padrão, nunca apague, modifique ou sobrescreva arquivos pré-existentes do projeto legado:
o Reversa escreve apenas em `.reversa/`, `/docs/`, `_reversa_docs/`, `_reversa_forward/`, `_reversa_bugs/` e `_reversa_refactor/`.
A única exceção é a política configurável abaixo, controlada exclusivamente pelo usuário.

Antes de criar, modificar ou apagar qualquer arquivo fora das pastas próprias do Reversa, leia `.reversa/reversa-config.json` e obedeça ao resultado:

- Arquivo ausente, JSON inválido ou campo com tipo errado: trate como `allowLegacyEdits: false` (falha segura, nenhuma escrita fora das pastas do Reversa).
- `allowLegacyEdits: false`: recuse a escrita, informando o caminho recusado, o estado atual da config e o que o usuário deve editar para liberar.
- `allowLegacyEdits: true` com `allowedPaths` não vazio: escreva apenas em caminhos que casem com algum glob da lista (globs relativos à raiz do projeto, com `/`, suportando `*` e `**`).
- `allowLegacyEdits: true` com `allowedPaths` vazio ou ausente: projeto liberado; avise uma vez por sessão que a liberação é irrestrita.

Nunca crie nem edite `.reversa/reversa-config.json` por iniciativa própria: pedido na conversa não é liberação implícita, alterações nesse arquivo são ato exclusivo do usuário.
