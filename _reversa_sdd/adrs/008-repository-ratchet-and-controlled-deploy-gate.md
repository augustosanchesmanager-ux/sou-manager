# ADR-008 (Retroativo): Ratchet Arquitetural a Zero, Governança P02-D e Deploy Gate (`MERGE ≠ DEPLOY PROD`)

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Status:** Aceito e ativo em Produção (com revert documentado no histórico Git) · **Confiança:** `🟢 CONFIRMADO`

## Contexto
Durante a evolução do repositório, chamadas diretas ao Supabase (`.from()`) proliferaram nas camadas de UI (`233` → `222` violações legadas), enquanto incidentes operacionais mostraram o risco de associar automaticamente qualquer `merge` em `main` à publicação imediata em produção ou de fragmentar regras entre ferramentas de IA distintas. Além disso, o PR `#451` (PO Copilot `ADR-051`) demonstrou na prática o uso de revert formal (`07f1273` / `ded4a12`) quando escopo/governança precisaram recuar.

## Evidências no Git e no Código
- [`docs/adr/ADR-010-architecture-guards.md`](../../docs/adr/ADR-010-architecture-guards.md), [`ADR-022`](../../docs/adr/ADR-022-ci-policy-quality-gates.md), [`ADR-026`](../../docs/adr/ADR-026-merge-not-equal-deploy-prod-gate.md), [`ADR-049`](../../docs/adr/ADR-049-deploy-gate-pre-atribuicao.md), [`ADR-053`](../../docs/adr/ADR-053-batch-7-domain-repositories.md), [`ADR-054`](../../docs/adr/ADR-054-kiosk-repository.md), [`ADR-056`](../../docs/adr/ADR-056-application-layer-repository-pattern-migration.md).
- Commits `6d39244` (`2026-11-22`, batch 7 108→24), `182c098` (`2026-11-22`, Kiosk refactor zerando violações), `5c44e9b` / `ac52707` (`2026-11-17`, ADR-049), `02235e9` (`2026-11-17`, resolução ao vivo), `07f1273` / `ded4a12` (`2026-11-28`, Revert PR `#451`).
- Arquivo `architecture-baseline.json`, `scripts/architecture/check.mjs`, `.github/workflows/{ci,deploy-production,cd-migrations,smg-approve}.yml`.

## Decisão
1. **Ratchet de Arquitetura (`architecture:ci` fail-closed):** após migrações em lotes (`ADR-053`, `ADR-054`, `ADR-056`), `architecture-baseline.json` foi zerado (`repositoryViolations: 0`, `forbiddenImports: 0`, `circularImports: 0`) — verificado ao vivo neste projeto.
2. **Isolamento `MERGE ≠ DEPLOY PROD` (ADR-026 / ADR-049):** builds na Vercel permanecem ativos na `main` sem Ignored Build Step para gerar artefato candidato, mas a atribuição do domínio público exige aprovação humana no Environment `Production` do workflow `deploy-production.yml` (`vercel promote`) e resolução ao vivo do alias/SHA. Deploy manual por CLI `vercel --prod` é proibido.
3. **Governança Unificada (`AGENTS.md` / P02-D):** `AGENTS.md` na raiz e o `Authorization Record` em YAML vinculam Antigravity e OpenCode sob uma única máquina de estados (Change Control Protocol) e proibição de espelhamento duplicado.

## Consequências
- UI (`pages/`, `components/`, `hooks/`) não pode mais introduzir chamadas `.from()` diretas ou dependências circulares sem falhar no CI (`validate`).
- **Dívida documental observada:** texto descritivo em `AGENTS.md` (menção histórica a `233` violações e suposto bug antigo do `check.mjs`) e `architecture-baseline.json.notes` (`222`) ficaram defasados frente ao estado real zerado e corrigido do `scripts/architecture/check.mjs`.
