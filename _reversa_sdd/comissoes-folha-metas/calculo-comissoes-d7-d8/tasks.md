# Plano de Tarefas — Cálculo de Comissões Teóricas e Ledger D7/D8 (`calculo-comissoes-d7-d8`)

> **Subunidade:** `14/36` · **Módulo Pai:** `comissoes-folha-metas`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Regra de Governança:** Alterações em `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `_shared/financial-core/` ou migrations exigem **ADR + autorização explícita do PO + validação `npm run d8:verify`**.

---

## Grupo 1 — Segurança Crítica em SQL/RPCs e Integridade D8 (`ACH-CCD-001`, `002`, `003`, `008`, `012`)

- [ ] **T-CCD-01 — Tratar `'reverse_commission'` no `worker-dispatcher` (`ACH-CCD-001`) `[GATE PO + D8]`**
  - Implementar execução completa de reversão no `worker-dispatcher/index.ts` (ou lançar erro explícito para acionar `handle_processing_failure`, proibindo `mark_outbox_item_processed('published')` quando `operation_type = 'reverse_commission'` não tiver sido efetivado).
  - Critério: evento `CheckoutReverted` enfileirado no outbox resulta em registro `'reversal'` persistido (e transição `'reversed'` quando `>= 100%`) ou em `dead_letter` após tentativas, nunca em descarte silencioso.
- [ ] **T-CCD-02 — Incluir `p.role` em `get_financial_operation_context` (`ACH-CCD-002`) `[GATE PO + MIGRATION]`**
  - Atualizar `supabase/migrations/20261111161000` (nova migration timestampada) adicionando `'role', p.role` ao `jsonb_build_object` de `service_execution_participants`, e atualizar `WorkerParticipantRow` em `worker-dispatcher/calculate.ts:42-48`.
  - Critério: execuções compartilhadas processadas pelo worker preservam `primary` e `assistant`/`co_executor` com comportamento idêntico ao `createCommissionRecordHandler`.
- [ ] **T-CCD-03 — Endurecer `create_commission_reversal` e `exists_commission_record` (`ACH-CCD-003`) `[GATE PO + MIGRATION]`**
  - Em `create_commission_reversal`, exigir que `auth.uid()` pertença a `p_tenant_id` com papel autorizado (`current_is_manager_from_auth_uid(p_tenant_id)` ou superadmin) e substituir validação por `p_commission_value < 0` explícito.
  - Em `exists_commission_record`, revogar `EXECUTE` de `authenticated` (se não usado diretamente pelo cliente) ou aplicar verificação estrita de tenant (`current_tenant_id_from_auth_uid()`).
- [ ] **T-CCD-04 — Auditar índice `NULL` e policy RLS de `commission_records` (`ACH-CCD-008`, `012`) `[GATE PO]`**
  - Confirmar estado efetivo da tabela `commission_records` e da RPC `insert_commission_record` em STAGING/PROD (`🔴 LACUNA`).
  - Propor `CREATE UNIQUE INDEX ... NULLS NOT DISTINCT` (ou índice parcial complementar `WHERE comanda_item_id IS NULL`) e restrição da policy `commission_records_tenant_isolation` de `FOR ALL` para `SELECT`/`INSERT`.

---

## Grupo 2 — Exatidão Financeira e Estornos Parciais (`ACH-CCD-004`, `005`, `010`)

- [ ] **T-CCD-05 — Permitir estornos parciais cumulativos e eliminar N+1 em `reverseCommissionHandler` (`ACH-CCD-004`)**
  - Mover `deps.commissionRecordRepository.list(tenantId, { comanda_id, record_type: 'reversal' })` para fora do loop em `reverseCommissionHandler.ts:159-167`.
  - Substituir a trava binária `alreadyReversed = existingReversals.some(...)` (`178-186`) por checagem de `idempotency_key` do evento atual e cálculo do saldo remanescente reversível antes de invocar `createReversal`.
- [ ] **T-CCD-06 — Ratear desconto, `paid_amount` e `receivedValue` em comandas multi-item (`ACH-CCD-005`) `[GATE ADR + PO + D8]`**
  - Definir regra proporcional via ADR para distribuir `comanda.discount` e `paidAmount` entre múltiplos itens em `worker-dispatcher/calculate.ts`, `createCommissionRecordHandler.ts` e `application/commission.ts`.
  - Garantir que `worker-dispatcher/calculate.ts` respeite `context.receivedValue` quando menor que `comanda.total` (pagamentos parciais / créditos).
- [ ] **T-CCD-07 — Refinar `zeroReason` Clube em `resolveFinancialBase` (`ACH-CCD-010`) `[GATE ADR + PO + D8]`**
  - Receber `membershipCreditEffect?: boolean` em `FinancialBaseInput` e ajustar `resolveFinancialBase` (`domain/commission/calculate.ts:141-143`) para classificar `'clube_do_chefe'` quando `unit_price = 0` por crédito do Clube, atualizando `_shared/financial-core` com prova `npm run d8:verify`.

---

## Grupo 3 — Convergência Application/UI, Extrato e Alinhamento (`ACH-CCD-006`, `007`, `009`, `011`, `012`)

- [ ] **T-CCD-08 — Corrigir `staffById` `Map` e bugs de `CommissionApplicationServiceImpl` (`ACH-CCD-006`, `007`)**
  - Alterar `staffById` para `new Map<string, StaffMember>()` em `application/commission.ts:250,323`.
  - Remover `.filter(isServiceItem)` (`289`), multiplicar `line.itemValue * line.quantity` em `groupByProfessional` (`461-469`), distinguir unitário vs total no CSV (`552-553`) e escapar aspas duplas com `replace(/"/g, '""')` (`572`).
  - Eliminar a duplicação de `normalizeCommissionParticipants` em `pages/Commissions.tsx:229` migrando para `domain/commission/participants.ts`.
- [ ] **T-CCD-09 — Corrigir extrato individual do barbeiro (`ACH-CCD-011`)**
  - Em `src/modules/commissions/barberStatementService.ts`:
    - Trocar `Map<string, payment>` (`267`) por `Map<string, payment[]>` para não perder pagamentos split.
    - Consultar taxas reais gravadas na transação/maquininha em vez de hardcoded `2.89%` / `1.25%` / `2.0%`, e não classificar comanda sem pagamento registrado como `'Cartão'` (`277-289`).
    - Incluir itens via `service_execution_participants` no filtro `relevantItems` (`335-340`), aplicando `payout_type`/`payout_value`.
- [ ] **T-CCD-10 — Alinhar `src/lib/staff/roles.ts` e timezone `-03:00` (`ACH-CCD-009`, `012`)**
  - Alinhar JSDoc e retorno de `getEffectiveCommissionRate` (`roles.ts:70-75`), uniformizar `.trim()` entre `receivesCommission` e `isCommissionEligible`, e adicionar offset `-03:00` em `CommissionRecordRepository.calculateDailyNet` (`commissionRecordRepository.ts:186-187`).

---

## Grupo 4 — Verificação e Testes D8/Unitários

- [ ] **T-CCD-11 — Validar `npm run d8:verify` e ampliar `tests/d8/equivalence.test.ts`**
  - Executar `npm run d8:verify` e `npx vitest run tests/d8/equivalence.test.ts` após qualquer edição autorizada.
  - Adicionar casos de equivalência para `role` em `participants`, produtos (`ADR-047`) para `manager` com `product_commission_rate > 0`, e `reverse_commission` no worker.
- [ ] **T-CCD-12 — Adicionar testes unitários AAA (`should_<resultado>_when_<condição>`)**
  - Cobrir `application/commission.ts` (com `rawParticipants`, produtos, CSV com aspas), `reverseCommissionHandler` (múltiplos estornos parciais), `barberStatementService.ts` (split payments e assistentes) e `cardFeeSplitEngine.ts` (`gross` / `split` / `deducted`).

---

## Definição de Pronto (DoD) da Subunidade
1. `npm run d8:verify` e `tests/d8/equivalence.test.ts` aprovados (`exit 0`).
2. `worker-dispatcher` não marca mais `'reverse_commission'` como `'published'` sem persistir reversão, e recebe `p.role` completo no contexto.
3. `CommissionApplicationServiceImpl` opera sem `TypeError` em execuções compartilhadas e reflete produtos (`ADR-047`) de forma consistente com `pages/Commissions.tsx`.
