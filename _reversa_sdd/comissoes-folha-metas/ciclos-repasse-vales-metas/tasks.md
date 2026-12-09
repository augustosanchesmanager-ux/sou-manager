# Plano de Tarefas — Ciclos de Repasse, Vales e Central de Metas (`ciclos-repasse-vales-metas`)

> **Subunidade:** `15/36` · **Módulo Pai:** `comissoes-folha-metas`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Governança:** DDL, migrations remotas, triggers e novos ADRs exigem **autorização explícita do PO**.

---

## Grupo 1 — Hardening de Schema e RPCs `ADR-030` (`ACH-CRV-001`, `002`, `003`, `004`, `010`) `[GATE PO + ADR + MIGRATION]`

- [ ] **T-CRV-01 — Confirmar aplicação de migrations em STAGING/PROD (`ACH-CRV-010`)**
  - Checar histórico aplicado de `20261003163000`, `20261004040000`, `20261111161000`, `20261120053000` e `20261130140000` antes de propor qualquer alteração incremental.
- [ ] **T-CRV-02 — Liberar re-emissão de período cancelado (`ACH-CRV-001`)**
  - Substituir `CONSTRAINT uq_barber_payout_period UNIQUE (tenant_id, staff_id, period_start, period_end)` por `CREATE UNIQUE INDEX uq_barber_payout_period_active ON public.barber_payout_settlements (tenant_id, staff_id, period_start, period_end) WHERE status <> 'cancelled'`.
  - Critério: cancelar um `draft`/`approved` permite gerar um novo `draft` corrigido para as mesmas datas sem erro `23505`.
- [ ] **T-CRV-03 — Blindar imutabilidade de `paid` via Trigger no PostgreSQL (`ACH-CRV-002`)**
  - Criar função trigger `BEFORE UPDATE OR DELETE ON public.barber_payout_settlements` rejeitando qualquer mutação ou exclusão quando `OLD.status = 'paid'` (`RAISE EXCEPTION`).
- [ ] **T-CRV-04 — Alinhar `reverse_barber_advance` com `ADR-047` (`ACH-CRV-003`)**
  - Atualizar `reverse_barber_advance` (`20261003163000:517-533`) para gravar `date = now()` e `status = 'paid'` (e propagar `payment_method` da transação original se aplicável), evitando deslocamento de competência após 21h BRT.
- [ ] **T-CRV-05 — Unificar criação de draft e vínculo de vales em RPC atômica (`ACH-CRV-004`)**
  - Propor ADR e criar `create_payout_settlement_with_advances` executando em transação única o `INSERT` em `barber_payout_settlements`, validação de margem/FIFO e `UPDATE barber_advances SET settlement_id = ... WHERE id = ANY(p_advance_ids)`.

---

## Grupo 2 — Correções de Código em `PayoutRepository`, `PayoutService` e UI (`ACH-CRV-005`, `006`, `007`, `008`)

- [ ] **T-CRV-06 — Garantir `roundCents` na gravação do draft (`ACH-CRV-005`)**
  - Em `domain/payout/payoutRepository.ts:453-454`, alterar `net_payout` para `roundCents(input.grossCommission - input.advancesDeducted + input.bonusesAdded)`.
- [ ] **T-CRV-07 — Corrigir query de participantes e fallback do recibo (`ACH-CRV-006`)**
  - Em `domain/payout/payoutRepository.ts:748-756`, adicionar `.eq('tenant_id', tenantId)` na query de `service_execution_participants`, selecionar as colunas reais (`payout_type`, `payout_value`, `affects_commission`, `role`) em vez de `percentage_share`/`split_ratio`, e remover o silenciamento cego no `catch`.
  - Em `listSettledPaymentsInPeriod` (`654-662`), ampliar fallback legado para incluir itens com `comanda_items.staff_id IS NULL` cuja comanda pertence a `staffId` e participações em `service_execution_participants`.
- [ ] **T-CRV-08 — Padronizar normalização de alíquotas (`ACH-CRV-007`)**
  - Substituir `normalizeRate` local (`application/payout/payoutService.ts:404-407`) por `normalizePercentage` (`shared/numbers/normalize.ts`) e retornar `commissionRate` já normalizado em fração `0..1` em `PayoutRepository.listActiveProfessionals` (`434`).
- [ ] **T-CRV-09 — Corrigir lógica de vencimento em `isPayoutConfigDueInPeriod` (`ACH-CRV-008`)**
  - Em `components/payroll/PayoutCycleConfigModal.tsx:87`, inicializar `let dueInPeriod = false` antes da varredura do intervalo `[periodStart, periodEnd]`, e definir/implementar regra de âncora quinzenal explícita para `frequency === 'biweekly'` (em vez de tratar igual a `'weekly'`).

---

## Grupo 3 — Hardening da Central de Metas (`ACH-CRV-009`, `010`)

- [ ] **T-CRV-10 — Atualizar RLS de Metas para `current_is_manager_from_auth_uid` (`ACH-CRV-009`) `[GATE PO + MIGRATION]`**
  - Propor migration atualizando as policies de `product_goal_templates`, `staff_product_goals` e `staff_goals` para usar `public.current_is_manager_from_auth_uid(tenant_id)` em vez de ler apenas `public.profiles`.
- [ ] **T-CRV-11 — Refinar `isMissingTableError` em `staffGoalsRepository.ts`**
  - Em `domain/goals/staffGoalsRepository.ts:16-21`, remover a condição genérica `msg.includes('staff_goals')` mantendo detecção apenas para códigos/mensagens de relação ausente (`42P01`, `PGRST205`, `does not exist`), evitando ocultar erros de RLS ou `CHECK`.
- [ ] **T-CRV-12 — Inspecionar modais auxiliares e linhas restantes de `Payroll.tsx` / `Goals.tsx` (`ACH-CRV-010`)**
  - Ler `BarberAdvanceModal.tsx`, `PendingAdvancesDrawer.tsx`, `PayoutReceiptModal.tsx`, `ProductGoalTiersEditor.tsx` e os blocos completos de `pages/Payroll.tsx` e `pages/Goals.tsx` em eventual auditoria complementar.

---

## Grupo 4 — Cobertura de Testes Unitários (AAA) e E2E

- [ ] **T-CRV-13 — Suíte unitária completa (`should_<resultado>_when_<condição>`)**
  - `advanceDeduction`: ordenação por `issuedAt`, corte estrito no primeiro vale excedente, ignorar `<= 0`.
  - `settledCommission`: expurgo `C1`, agregação multi-item `C2`, reversão órfã negativa, fallback.
  - `settlementStateMachine`: todas as transições válidas/inválidas e terminalidade de `paid`.
  - `PayoutService` + `PayoutRepository`: `computeSettlement`, `generateDraft`, `cancelSettlement` idempotente, `roundCents` em `createSettlementDraft`, query `tenant_id` em `listSettledPaymentItems`, `normalizePercentage` com taxa `50` vs `0.5`.
  - `isPayoutConfigDueInPeriod`: `todayIso` fora do intervalo, clamp de dia `31` em fevereiro/abril, `biweekly`.
  - `goalsHelpers` & `evaluateProductGoalTiers`: `parseLocalizedCurrency`, `consolidateTeamGoals`, hierarquia 3 níveis (`individual` > `template_override` > `role_template`), faixas não-cumulativas e isolamento RBAC por papel.
- [ ] **T-CRV-14 — Regressão E2E Playwright**
  - Cobrir via Page Objects o fluxo `/payroll` (configurar ciclo → lançar vale → gerar draft → aprovar → pagar; cancelar draft → gerar novo draft) e `/goals` (gestor vs barbeiro vs recepcionista).

---

## Definição de Pronto (DoD) da Subunidade
1. Re-emissão após cancelamento desbloqueada e imutabilidade de `paid` garantida tanto em domínio quanto em trigger de banco.
2. `PayoutRepository.listSettledPaymentItems` e `PayoutService` operando com isolamento `tenant_id`, colunas reais e escala consistente de taxas.
3. Suíte unitária (`npm run test`), `npm run typecheck`, `npm run build` e `npm run architecture:ci` verdes sem regressão.
