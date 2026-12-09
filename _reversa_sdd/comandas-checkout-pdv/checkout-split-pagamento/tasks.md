# Plano de Tarefas e Verificação — Checkout Split, Parciais, Fiado e Ajustes (`checkout-split-pagamento`)

> **Módulo:** [comandas-checkout-pdv](../tasks.md)
> **Unit:** `8/36` (Sub-unit `1/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`

---

## 1. Pré-requisitos

- 🟢 Leitura completa de [requirements.md](requirements.md), [design.md](design.md) e do módulo pai [comandas-checkout-pdv/contracts.md](../contracts.md).
- 🟢 Qualquer alteração em RPCs SQL (`supabase/migrations/`) ou regra de negócio financeira exige **autorização explícita do PO e novo ADR/adendo** (`AGENTS.md` + `ROADMAP.md` congelado).
- 🟢 Nunca modificar os arquivos canônicos de D8 sem executar `npm run d8:verify` e suíte `tests/d8/`.

---

## 2. Tarefas

### 2.1 Endurecimento Técnico e Segurança (🟡 Condicionado ao PO + ADR)
- [ ] **T-CSP-01 (🟡 Crítico)**: Alinhar `finance_settle_comanda_split` e o fluxo split de `pages/Checkout.tsx:1311-1422` com o motor D7 e `ADR-036`/`ADR-059`:
  - Emitir/enfileirar evento `CheckoutCompleted` em `outbox_items` quando `v_is_fully_paid = true` (avaliando paridade de comissão em múltiplos meios);
  - Adicionar retorno idempotente amigável prévio quando `p_idempotency_key` já existir;
  - Avaliar validação de `p_audit_pin` em competência retroativa sobre caixa `'confirmed'`;
  - Avaliar suporte a seleção de maquininha/snapshot por parcela no `SplitPaymentPanel.tsx`.
- [ ] **T-CSP-02 (🟡 Crítico)**: Atualizar `admin_adjust_comanda_audit` (`20261110233000`) para incluir `source_type = 'comanda_payment'` (vinculado aos IDs de `comanda_payments` da comanda) tanto na detecção de `cash_closings.status = 'confirmed'` quanto na atualização atômica de `transactions.date`.
- [ ] **T-CSP-03 (🟡 Crítico)**: Hardening de segurança `SECURITY DEFINER` (consultar `docs/security/SECURITY_AUDIT_RPC.md`):
  - Adicionar validação explícita de `auth.uid()` e pertencimento ao `p_tenant_id` em `get_comanda_payment_summary` e `check_comanda_has_valid_payments`;
  - Fechar brecha de validação cruzada de tenant em `reverse_comanda_payment` (`v_auth_tenant_id` / `user_tenants`) e definir política de propagação contábil (unificar com `finance_reverse_transaction` ou gravar despesa espelho + metadados);
  - Validar junto ao PO se `mark_comanda_as_fiado` deve exigir papel específico (ex.: recepção/gestão) além de pertencimento ao tenant.
- [ ] **T-CSP-04 (🟡)**: Padronizar o client Supabase passado em `pages/Checkout.tsx` (`getSharedClient()` em `settleComandaSplit` vs `getScopedClient('barber')` em `registerComandaPayment` e `getComandaPaymentSummary`).

### 2.2 Auditoria de Lacunas Pendentes (🔴)
- [ ] **T-CSP-05 (🔴)**: Ler `components/comandas/ComandaAdminAdjustModal.tsx`, `pages/AccountsReceivable/CancelComandaModal.tsx`, `src/lib/finance/unblock.ts`, `src/lib/finance/businessRules.ts` e localizar a migration SQL de `finance_settle_comanda_and_enqueue` para eliminar todas as lacunas remanescentes.

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários e de UI (`SplitPaymentPanel`, `comandaPaymentRepository`, `src/lib/finance/`)
- [ ] **UT-CSP-01 (🟢)**: `SplitPaymentPanel` — validar divisão inicial `50/50`, desativação do split ao reduzir para `< 2` parcelas, exigência de descrição em `'other'` e exibição exata de status (`Excede`, `Quita 100% no Caixa`, `Parcial · Restam`).
- [ ] **UT-CSP-02 (🟢)**: `comandaPaymentRepository` — verificar exclusão obrigatória de `reversed_at IS NOT NULL`, paginação contínua em blocos de `1.000` registros em `listValidInPeriod`, bloqueio de `get`/`exists`/`upsert`/`delete` e atualização exclusiva de `payment_type = 'final'` em `updateTerminalSnapshotForFinalPayment`.
- [ ] **UT-CSP-03 (🟢)**: `pages/Checkout.tsx` (fluxo split e dinheiro) — validar rejeição de soma acima de `remainingToPay + 0.01`, bloqueio de `cash` com `cashTendered < remainingToPay` e cálculo de snapshot em `handleRegisterComandaPayment`.

### 3.2 Testes de Contrato SQL / Homologação (`ADR-045`, `ADR-046`, `ADR-059`)
- [ ] **SQL-CSP-01 (🟢)**: `register_comanda_payment` — idempotência por `idempotency_key`, bloqueio ao exceder `total + 0.01`, criação atômica em `transactions` (`::tx`) e permissão exclusiva recepção/gestão.
- [ ] **SQL-CSP-02 (🟢)**: `finance_settle_comanda_split` — abatimento estrito sobre `v_remaining_before` após pagamentos parciais prévios, definição correta de `'split'` vs método único em `comandas.payment_method`, limpeza de `payment_pending_since` e conclusão de `appointment_id`.
- [ ] **SQL-CSP-03 (🟢)**: `finance_reverse_transaction` (`D-3`) — preenchimento de `reversed_at` em `comanda_payments` e reabertura `'paid' -> 'open'` com `financial_effect` coerente quando restar saldo devedor.
- [ ] **SQL-CSP-04 (🟢)**: `mark_comanda_as_fiado`, `mark_overdue_comandas_pending_payment`, `upsert_tenant_business_rules` e `admin_adjust_comanda_audit` — cobrir cliente obrigatório no fiado, filtro de fuso `America/Sao_Paulo` em atraso, validação de `refund_method` e exigência de PIN (`verify_audit_pin`) quando tocar `cash_closings.status = 'confirmed'`.
- [ ] **INT-CSP-01 (🟡)**: Caso **T-CSP-01** venha a adicionar enqueue de `outbox_items` no split, executar `npm run d8:verify` e suíte `tests/d8/`.

---

## 4. Tarefas de Migração de Dados

- 🟢 **Sem migration imediata para documentar o legado.**
- 🟡 **Condicional futura**: todas as correções de **T-CSP-01**, **T-CSP-02** e **T-CSP-03** demandam migrations timestampadas em `supabase/migrations/` com aprovação formal do PO e atualização dos testes de contrato.

---

## 5. Ordem Sugerida

1. Executar **T-CSP-05** (leitura das lacunas UI e helpers financeiros restantes).
2. Cobrir testes unitários e de contrato SQL atuais (**UT-CSP-01..03**, **SQL-CSP-01..04**).
3. Submeter ao PO propostas de ADR/correção para os 3 achados críticos (**T-CSP-03** segurança RPC M4, **T-CSP-02** sync ADR-046, **T-CSP-01** D7/idempotência/PIN no split) antes de qualquer alteração SQL ou em `Checkout.tsx` (**T-CSP-04**).

---

## 6. Lacunas Pendentes (🔴)

- `components/comandas/ComandaAdminAdjustModal.tsx`.
- `pages/AccountsReceivable/CancelComandaModal.tsx`.
- `src/lib/finance/unblock.ts` e `src/lib/finance/businessRules.ts`.
- Migration SQL onde foi definida originalmente `public.finance_settle_comanda_and_enqueue` (para comparação completa linha a linha com `finance_settle_comanda_split`).
