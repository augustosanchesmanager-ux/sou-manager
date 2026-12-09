# `comandas-checkout-pdv` — Plano de Tarefas e Verificação

> Unit `7/36` (Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Roteiro de consolidação das sub-units filhas, fechamento de lacunas `🔴`, endurecimentos de riscos `🟡` e cobertura de testes do módulo.

---

## 1. Pré-requisitos

- 🟢 Leitura integral de [requirements.md](requirements.md), [design.md](design.md) e [contracts.md](contracts.md).
- 🟢 Conformidade com `AGENTS.md`: não alterar testes para fazê-los passar; não editar arquivos canônicos de D8 (`domain/commission/*`, `shared/numbers/normalize.ts`, `supabaseOutbox.ts`) fora de mudanças autorizadas com `npm run d8:verify`.
- 🟡 Qualquer alteração em RPCs PostgreSQL ou política transacional exige aprovação explícita do PO e ADR correspondente.

---

## 2. Tarefas

### 2.1 Continuidade do Mapeamento (Sub-units Filhas do Módulo 3)
- [ ] **T-M3-01 (🟢/🔴)**: Gerar especificação completa de `comandas-checkout-pdv/checkout-split-pagamento/` inspecionando os corpos SQL das RPCs em `supabase/migrations/` (`finance_settle_comanda_split`, `finance_settle_comanda_and_enqueue`, `register_comanda_payment`, `reverse_comanda_payment`, `mark_comanda_as_fiado`) e o fluxo na UI de comandas/pagamentos.
- [ ] **T-M3-02 (🟢/🔴)**: Gerar especificação completa de `comandas-checkout-pdv/pdv-rapido-dual/` inspecionando integralmente `application/checkout/quickPdv.ts` (`121–1481`), componentes `components/checkout/{QuickCheckoutModal,QuickRegisterAndSettleModal,QuickCashCalculator,QuickPayPresets}.tsx` e `hooks/checkout/useQuickPdv.ts`.

### 2.2 Fechamento de Lacunas e Endurecimento Técnico (🟡 / 🔴)
- [ ] **T-M3-03 (🟡)**: Avaliar correção no Fallback 2 de `src/lib/finance/settlement.ts:281-286` (`settleCheckoutComanda`) para garantir envio consistente de `p_record_comanda_payment` mesmo quando `auditPin` estiver vazio.
- [ ] **T-M3-04 (🟡)**: Avaliar mecanização transacional (RPC em banco, mediante PO + ADR) para substituir a compensação em memória `deleteByComandaId -> insertBatch` de `syncItemsWithCompensation` (`application/checkout.ts:426-548`), eliminando janela de falha de rede entre remoção e reinserção.
- [ ] **T-M3-05 (🟡)**: Definir telemetria explícita / alerta estruturado para falhas não-bloqueantes pós-settlement (`syncParticipants`, `updateTerminalSnapshotForFinalPayment` e `deductChefClubCredits`), permitindo detecção rápida no painel de observabilidade sem deixar divergência silenciosa.
- [ ] **T-M3-06 (🔴)**: Auditar os trechos finais não lidos (`payment.ts:201-208`, `comandaAdminAdjust.ts:161-194`, `offlineQueue.ts:121-140`), `src/lib/payments/gatewayClient.ts` e páginas/atalhos de checkout (`pages/{Checkout,Comandas,Orders,Receipts,OfflineSync,PaymentTerminals}.tsx`, `src/hooks/useCheckoutShortcuts.ts`).

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`application/checkout*`, `domain/paymentTerminal/`, `src/lib/finance/`, `src/lib/offline/`, `src/utils/`)
- [ ] **UT-M3-01 (🟢)**: `CheckoutApplicationServiceImpl.validateFinishRequest` — validar erro por cliente/carrinho/tenant ausentes, itens com preço/quantidade inválidos, desconto/voucher negativos, divergência SEC-02 `> 0.05` BRL e obrigatoriedade de PIN `6–8` dígitos + motivo em `house_courtesy`/`administrative_adjustment`.
- [ ] **UT-M3-02 (🟢)**: `computeCheckoutFlags` — validar todas as combinações de `paymentStatus`, `total <= 0`, `creditItemCount`, `isClubMember`, `closureMode` (`standard` vs `legacy_membership`) e `zeroCloseOrigin`, garantindo `shouldDeductMembershipCredits === false` quando `shouldSettleZeroWithAudit === true`.
- [ ] **UT-M3-03 (🟢)**: `verifyComandaOpenStatus` e `syncItemsWithCompensation` — validar aborto com `CheckoutError` para status `'blocked'` / `'paid'`, rollback automático de backup em falha ou divergência de `insertBatch` e lançamento de erro fatal caso a restauração falhe.
- [ ] **UT-M3-04 (🟢)**: `settlement.ts`, `zeroClose.ts`, `payment.ts`, `paymentDecision.ts`, `comandaAdminAdjust.ts` — validar timeout (`30s`), preservação estrita de `p_audit_pin` em erro `PGRST202`, serialização/arredondamento de parcelas em `settleComandaSplit`, `reverseComandaPayment` exigindo motivo e `adminAdjustComandaAudit` bloqueando datas futuras e exigindo PIN ao editar `newPaymentDate`.
- [ ] **UT-M3-05 (🟢)**: `calculateTerminalFee` e `calculateCardFeeSplit` — cobrir cálculo percentual + taxa fixa limitado ao bruto, avanço de dias úteis pulando sábado/domingo, seleção de faixa em `credit_installment` e políticas `'gross'`, `'split'` e `'deducted'`.
- [ ] **UT-M3-06 (🟢)**: `checkoutQuickPay.ts` e `offlineQueue.ts` — validar sugestões de cédulas BRL `[exact, ...3 superiores]`, cálculo de troco `'exact' | 'over' | 'under'` e bloqueio na Fase 1 (`status: 'blocked'`) para todos os padrões de `BLOCKED_ACTION_PATTERNS`.

### 3.2 Verificações Integradas / Governança
- [ ] **INT-M3-01 (🟡)**: Caso qualquer contrato de `outboxPayload` ou assinatura de evento `CheckoutCompleted` seja revisado futuramente, executar obrigatoriamente `npm run d8:verify` e suíte `tests/d8/`.
- [ ] **E2E-M3-01 (🟡)**: Revalidar fluxos de checkout, split payment, PDV rápido e cancelamento/estorno em `tests/e2e/` respeitando Page Objects e ambiente `.env.local` real.

---

## 4. Tarefas de Migração de Dados

- 🟢 **Nenhuma migration necessária para documentar o estado atual.**
- 🟡 **Condicional futura**: eventual unificação de `syncItemsWithCompensation` ou endurecimento nas RPCs de settlement exigirá migration timestampada em `supabase/migrations/` com aprovação explícita do PO.

---

## 5. Ordem Sugerida

1. Concluir as sub-units **T-M3-01** (`checkout-split-pagamento/`) e **T-M3-02** (`pdv-rapido-dual/`), fechando os corpos SQL e o fluxo rápido de 1.481 linhas.
2. Cobrir testes unitários sobre os módulos puros e orquestração (**UT-M3-01** a **UT-M3-06**).
3. Auditar lacunas de UI e gateway externo (**T-M3-06**).
4. Planejar com o PO os endurecimentos **T-M3-03**, **T-M3-04** e **T-M3-05** e validar com `npm run d8:verify` (**INT-M3-01**) quando aplicável.

---

## 6. Lacunas Pendentes (🔴)

- `application/checkout/quickPdv.ts`: linhas `121–1481` *(cobertura dedicada na próxima sub-unit `pdv-rapido-dual/`)*.
- Corpos SQL das RPCs em `supabase/migrations/` (`finance_settle_comanda_split`, `finance_settle_comanda_and_enqueue`, `register_comanda_payment`, `reverse_comanda_payment`, `mark_comanda_as_fiado`, `bulk_close_comandas_*`, `admin_adjust_comanda_audit`) *(cobertura em `checkout-split-pagamento/`)*.
- `src/lib/finance/payment.ts` (`201–208`), `src/lib/finance/comandaAdminAdjust.ts` (`161–194`) e `src/lib/offline/offlineQueue.ts` (`121–140`).
- `src/lib/payments/gatewayClient.ts`.
- Camada de interface e hooks: `pages/{Checkout,Comandas,Orders,Receipts,OfflineSync,PaymentTerminals}.tsx`, `components/checkout/*`, `hooks/checkout/useQuickPdv.ts` e `src/hooks/useCheckoutShortcuts.ts`.
