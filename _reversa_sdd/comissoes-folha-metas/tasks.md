# Plano de Tarefas — Módulo Comissões, Folha e Metas (`comissoes-folha-metas`)

> **Módulo:** 5 — `commissions-payroll-goals` (Módulo Pai — Unidade `13/36`)
> **Subunidades Filhas:** `calculo-comissoes-d7-d8/` · `ciclos-repasse-vales-metas/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Governança:** Qualquer alteração em canônicos D8 exige `npm run d8:verify`; alterações estruturais/DDL/PROD exigem **ADR + autorização explícita do PO**.

---

## Grupo 1 — Integridade Canônica D8 e Auditoria de Schema/PROD

- [ ] **T-CFM-01 — Validar equivalência canônica D8 de baseline (`🟢 CONFIRMADO`)**
  - Executar `npm run d8:verify` e `npx vitest run tests/d8/equivalence.test.ts` sem modificar `domain/commission/{calculate,participants,types}.ts` ou `shared/numbers/normalize.ts`.
  - Critério: saída `exit 0` confirmando paridade integral entre domínio frontend e worker `worker-dispatcher`.
- [ ] **T-CFM-02 — Auditar migrations e políticas RLS em STAGING/PROD (`🔴 LACUNA`)**
  - Verificar estado aplicado das migrations `20261003163000` (`ADR-030`), `20261004040000` (cancelamento atômico), `20261020083000` (`C1`), `20261020093000` (`C2`), `20261111161000` (`ADR-047`) e `20261130140000` (metas F4).
  - Inspecionar em banco se a policy `commission_records_tenant_isolation` (`20260820120000:103-108`) ainda permite `FOR ALL` ou se já foi endurecida para append-only (`SELECT`/`INSERT`); caso persista `FOR ALL`, propor migration dedicada ao PO (`ACH-CFM-010`).

---

## Grupo 2 — Remediação do Motor de Comissões e Extrato (`calculo-comissoes-d7-d8`)

- [ ] **T-CFM-03 — Corrigir `TypeError` de `staffById` `Record` vs `Map` (`ACH-CFM-001`)**
  - Em `application/commission.ts:250,323`, construir `new Map<string, StaffMember>()` (ou converter via `new Map(Object.entries(staffById))`) antes de chamar `normalizeCommissionParticipants`.
  - Critério: chamadas a `loadCommissionLines` com `service_execution_participants` preenchidos executam sem `TypeError` e deduplicam corretamente.
- [ ] **T-CFM-04 — Unificar pipeline de `Commissions.tsx` / `application/commission.ts` e habilitar produtos (`ACH-CFM-002` + `ACH-CFM-003`)**
  - Remover `.filter(isServiceItem)` em `application/commission.ts:289` para permitir itens de produto (`isProductComandaItem` + `isManagerProductOnly`).
  - Ratear `comanda.discount` e `comanda.paid_amount` proporcionalmente entre os itens da comanda e considerar pagamentos parciais em comandas `open`/`blocked`.
  - Corrigir `groupByProfessional` (`461-469`) para somar `line.itemValue * line.quantity` e corrigir `exportToCsv` (`552-553, 572`) para diferenciar unitário vs total e escapar aspas duplas (`""`).
  - Avaliar migração gradual de `pages/Commissions.tsx` para consumir `commissionApplicationService` (mediante aprovação de escopo).
- [ ] **T-CFM-05 — Refinar `zeroReason` para crédito do Club dos Chefes (`ACH-CFM-004`) `[GATE PO + D8]`**
  - Avaliar via **ADR + PO + `npm run d8:verify`** a passagem de `membershipCreditEffect` para `resolveFinancialBase` (`domain/commission/calculate.ts:141-143`) e tratamento quando `unit_price = 0` (`grossValue = 0`).
- [ ] **T-CFM-06 — Corrigir `barberStatementService.ts` (`ACH-CFM-009`)**
  - Agregar múltiplos `comanda_payments` por comanda em vez de sobrescrever no `Map` (`267`).
  - Substituir taxas hardcoded (`2.89%`/`1.25%`/`2.0%`) pela leitura da taxa efetiva registrada na transação/terminal e não assumir `'Cartão'` quando não houver pagamento lançado (`277-289`).
  - Incluir itens de `service_execution_participants` em `relevantItems` respeitando `payout_value`/`payout_type` (`143-165, 335-340`) e corrigir o bypass de taxa zero em produto (`389`).
- [ ] **T-CFM-07 — Padronizar janela `-03:00` em `CommissionRecordRepository.calculateDailyNet` (`ACH-CFM-010`)**
  - Alterar `startOfDay`/`endOfDay` (`domain/commission/commissionRecordRepository.ts:186-187`) para incluir offset `-03:00` (`T00:00:00.000-03:00` e `T23:59:59.999-03:00`), alinhado ao `PayoutService`.

---

## Grupo 3 — Hardening de Folha, Vales e Repasses (`ciclos-repasse-vales-metas`)

- [ ] **T-CFM-08 — Garantir `roundCents` na criação do draft (`ACH-CFM-005`)**
  - Em `domain/payout/payoutRepository.ts:453-454`, aplicar `roundCents(input.grossCommission - input.advancesDeducted + input.bonusesAdded)` antes do `INSERT` para garantir aderência estrita a `chk_net_payout_arithmetic`.
- [ ] **T-CFM-09 — Tornar atômica a geração de draft com vínculo de vales (`ACH-CFM-006`) `[GATE PO + ADR]`**
  - Propor ADR e RPC `create_payout_settlement_with_advances` executando em transação única no PostgreSQL a inserção do `barber_payout_settlements` + atualização de `barber_advances.settlement_id` para `consumedAdvanceIds`, eliminando o loop parcial em `application/payout/payoutService.ts:141-157`.
- [ ] **T-CFM-10 — Padronizar escala de alíquota no `PayoutService` e `PayoutRepository` (`ACH-CFM-007`)**
  - Substituir `normalizeRate` (`application/payout/payoutService.ts:404-407`) por `normalizePercentage` (`shared/numbers/normalize.ts`) e alinhar o contrato de `StaffProfile.commissionRate` em `PayoutRepository.listActiveProfessionals` (`payoutRepository.ts:434-435`) para sempre retornar fração normalizada `0..1`.
- [ ] **T-CFM-11 — Corrigir consultas de `PayoutRepository` (`ACH-CFM-008`)**
  - Em `listSettledPaymentItems` (`payoutRepository.ts:748-756`), adicionar `.eq('tenant_id', tenantId)` na query de `service_execution_participants`, selecionar as colunas reais (`payout_type, payout_value, affects_commission`) em vez de `percentage_share`/`split_ratio`, e remover silenciamento cego de erro estrutural.
  - Em `listSettledPaymentsInPeriod` (`654-662`), ampliar fallback legado de `comanda_items` para cobrir itens herdados via `comandas.staff_id` quando `comanda_items.staff_id IS NULL` e itens compartilhados em `service_execution_participants`.

---

## Grupo 4 — Central de Metas, Testes Unitários e E2E

- [ ] **T-CFM-12 — Completar suíte unitária AAA (`should_<resultado>_when_<condição>`)**
  - Cobrir `application/commission.ts` (incluindo `ACH-CFM-001`..`003`), `barberStatementService.ts` (`ACH-CFM-009`), `PayoutService` + `PayoutRepository` (`ACH-CFM-005`..`008`), `consumeAdvancesFifo`, `reconcileSettledCommissionsToPeriodRows`, `settlementStateMachine`, `consolidateTeamGoals`, `evaluateProductGoalTiers`, `resolveEffectiveProductGoal` e RBAC em `goalsHelpers.ts`.
  - Regra (`AGENTS.md`): nunca alterar asserção de teste existente para forçar passagem — corrigir o código ou submeter ao PO.
- [ ] **T-CFM-13 — Verificar regressão E2E e Baseline Arquitetural**
  - Validar fluxos E2E com Page Objects em `/commissions`, `/payroll` (draft → approve → paid e cancelamento com liberação de vale) e `/goals` (gestor vs barbeiro vs recepcionista).
  - Rodar gates obrigatórios (`npm run typecheck`, `npm run build`, `npm run test`, `npm run d8:verify`, `npm run architecture:ci` e guards individuais) antes de encerrar qualquer frente.

---

## Definição de Pronto (DoD) do Módulo
1. Subunidades `calculo-comissoes-d7-d8/` (`14/36`) e `ciclos-repasse-vales-metas/` (`15/36`) documentadas e revisadas na Fase 5 (`Revisor`).
2. `npm run d8:verify` e `tests/d8/equivalence.test.ts` verdes após qualquer intervenção no módulo.
3. Achados críticos (`ACH-CFM-001`, `ACH-CFM-005`, `ACH-CFM-006`, `ACH-CFM-008`) endereçados por PRs isolados dentro do protocolo `SMG Change Control` e com autorização explícita do PO para migrations/ADRs.
