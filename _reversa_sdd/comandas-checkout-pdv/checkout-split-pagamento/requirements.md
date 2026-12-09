# Requisitos — Checkout Split, Parciais, Fiado, Estornos e Ajuste Gerencial (`checkout-split-pagamento`)

> **Módulo:** [comandas-checkout-pdv](../requirements.md)
> **Unit:** `8/36` (Sub-unit `1/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Escopo:** Pagamentos parciais/antecipados (`register_comanda_payment`), quitação multi-meio (`SplitPaymentPanel.tsx` + `Checkout.tsx` + `finance_settle_comanda_split`), leitura consolidada de parcelas (`comandaPaymentRepository.ts`), fiado (`mark_comanda_as_fiado` + carteiras `ADR-045`), estornos com propagação no fluxo de caixa (`finance_reverse_transaction` e `reverse_comanda_payment`), rotina diária de pagamento pendente (`pg_cron` `D-4`), regras financeiras por tenant (`D-5`) e ajuste gerencial auditado (`admin_adjust_comanda_audit` `ADR-046`).

---

## 1. Visão Geral

🟢 A sub-unit `checkout-split-pagamento` detalha os fluxos granulares de movimentação financeira de uma comanda além do fechamento simples de caixa único. Ela sustenta recebimentos parciais ou antecipados sem encerramento imediato, divisão de pagamento em `1..N` formas (`SplitPaymentPanel` + `finance_settle_comanda_split`), postergação identificada em conta a receber (*fiado*), recomposição de saldo aberto após estornos no `/cashflow`, marcação automática de inadimplência/pendência diária e ajustes gerenciais auditados de status e datas.

---

## 2. Responsabilidades

- 🟢 **Painel e Orquestração Split na UI (`components/checkout/SplitPaymentPanel.tsx`, `pages/Checkout.tsx:1311-1422`)**: dividir valores em `2..N` formas, validar soma contra o saldo restante (`remainingToPay`), garantir persistência prévia da comanda em `'pending'` e invocar `settleComandaSplit`.
- 🟢 **Pagamentos Parciais/Antecipados (`pages/Checkout.tsx:1540-1620`, `register_comanda_payment`)**: lançar sinal ou pagamento parcial em comanda aberta/bloqueada anexando snapshot de maquininha (`ADR-036`) e espelho atômico em `transactions` (`ADR-059 D-1`).
- 🟢 **Repositório Read-Only de Parcelas (`domain/comanda/comandaPaymentRepository.ts`)**: filtrar sempre parcelas não estornadas (`reversed_at IS NULL`) com paginação em lotes de `1.000` linhas para fechamento de caixa e impedir escritas diretas fora das RPCs.
- 🟢 **Liquidação Multi-Meio e Fiado (`finance_settle_comanda_split`, `mark_comanda_as_fiado`, `client_wallets`)**: calcular saldo remanescente em SQL com locks transacionais, gravar `comanda_payments` + `transactions` por parcela, liquidar comanda/agendamento ao completar 100% ou marcar fiado identificado (`ADR-045`).
- 🟢 **Estornos e Recomposição de Saldo (`finance_reverse_transaction`, `reverse_comanda_payment`)**: executar reversão imutável (*append-only*), propagar `reversed_at` quando originada de `/cashflow` (`D-3`) e reabrir comanda `'paid'` para `'open'` se o saldo líquido cair abaixo do total.
- 🟢 **Rotina Noturna, Regras Centrais e Ajuste Auditado (`ADR-059 D-4/D-5`, `ADR-046`)**: sinalizar comandas vencidas (`payment_pending_since`), versionar `tenants.settings.business_rules` com `audit_logs` e auditar alterações gerenciais em `comanda_admin_adjustments` com verificação de PIN em caixa fechado.
- 🔴 **Componentes e Helpers Adjuntos (`ComandaAdminAdjustModal.tsx`, `CancelComandaModal.tsx`, `unblock.ts`, `businessRules.ts`)**: ainda não inspecionados linha a linha nesta unit.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-CSP-01** | 🟢 | **Pagamento parcial com espelho atômico em caixa (`ADR-059 D-1`):** `register_comanda_payment` exige usuário autenticado e papel de recepção/gestão (`owner`, `admin`, `manager`, `gerente`, `superadmin`, `super admin`, `receptionist`), adquire lock `FOR UPDATE` na comanda, proíbe status `'cancelled'` ou `'paid'`, aplica idempotência por `idempotency_key` (`reversed_at IS NULL`) e valida `(v_total_paid + p_amount) <= (COALESCE(total, 0) + 0.01)`. Insere 1 linha em `comanda_payments` e 1 linha espelho em `transactions` (`type = 'income'`, `category = 'Receita de Comanda'`, `source_type = 'comanda_payment'`, `idempotency_key = p_idempotency_key \|\| '::tx'`) sem encerrar a comanda. No front, `handleRegisterComandaPayment` envia snapshot contábil da maquininha quando aplicável. | `20261127203500:32-210`; `pages/Checkout.tsx:1540-1620` |
| **RN-CSP-02** | 🟢 | **Regras de montagem e validação de Split na UI:** `SplitPaymentPanel` suporta `'credit' \| 'debit' \| 'pix' \| 'cash' \| 'other'`; ao ativar o modo split, inicializa 2 parcelas dividindo `remainingTotal` ao meio (`pix` e `credit`); remover parcela restando `< 2` itens desativa o modo split. Exibe status `Excede` (`diffRemaining < -0.01`), `Quita 100% no Caixa` (`\|diffRemaining\| <= 0.01`) ou `Parcial · Restam`. Ao submeter no `Checkout.tsx`, exige `>= 2` parcelas com `amount > 0` e `splitSum <= remainingToPay + 0.01`, grava/atualiza a comanda como `'pending'` via `checkoutApplicationService.finish` e chama `settleComandaSplit`. | `components/checkout/SplitPaymentPanel.tsx:4-213`; `pages/Checkout.tsx:1311-1384` |
| **RN-CSP-03** | 🟢 | **Liquidação Split em banco sobre saldo restante (`ADR-059 D-2`):** `finance_settle_comanda_split` exige papel recepção/gestão e vínculo ao tenant, adquire `pg_advisory_xact_lock` + `FOR UPDATE`, aceita somente status `'open'` ou `'blocked'` (rejeita `'paid'`), calcula `v_remaining_before = GREATEST(total - v_total_prev_paid, 0)`, proíbe array vazio quando `v_remaining_before > 0.01`, valida `v_split_sum <= v_remaining_before + 0.01` e define `v_is_fully_paid = (v_total_prev_paid + v_split_sum) >= (total - 0.01)`. Grava cada parcela em `comanda_payments` (`'final'` se quitar tudo, senão `'parcial'`, incluindo campos de taxa/terminal) e espelha cada uma em `transactions`. Ao quitar 100%, grava `comandas.status = 'paid'`, `payment_method = método único` (se 1 método distinto e `v_total_prev_paid = 0`) ou `'split'`, limpa `payment_pending_since = NULL` e conclui o `appointment_id` (`status = 'completed'`). | `20261127203500:220-474` |
| **RN-CSP-04** | 🟢 | **Bloqueio de dinheiro insuficiente sobre saldo restante:** no checkout em dinheiro fora do split, `Checkout.tsx` bloqueia a finalização quando `paymentMethod === 'cash'`, `paymentStatus === 'paid'` e `cashTendered < remainingToPay`. | `pages/Checkout.tsx:1425-1432` |
| **RN-CSP-05** | 🟢 | **Exclusão de estornados e paginação no repositório (`ADR-018` / `ADR-030`):** `ComandaPaymentRepositoryImpl` força `.is('reversed_at', null)` em todas as leituras (`getPaymentsByComandaIds` e `listValidInPeriod`), pagina `listValidInPeriod` em blocos de `1.000` registros para evitar truncamento do PostgREST, rejeita `get`/`exists`/`upsert`/`delete` e permite apenas atualização pontual de snapshot da maquininha em `payment_type = 'final'` não estornada. | `domain/comanda/comandaPaymentRepository.ts:48-144` |
| **RN-CSP-06** | 🟢 | **Marcação explícita de Fiado e estrutura de carteiras (`ADR-045`):** `mark_comanda_as_fiado` adquire `pg_advisory_xact_lock` + `FOR UPDATE`, aceita apenas comandas em `'open' \| 'blocked'` e exige `client_id IS NOT NULL`. Mantém a comanda sem baixa financeira/comissão e preenche `is_fiado = true`, `fiado_marked_at`, `fiado_marked_by`, `fiado_due_date` e `fiado_note`. A tabela `client_wallets` impõe `credit_limit >= 0` e unicidade `(tenant_id, client_id)` sob RLS multi-tenant. | `20261110195000:35-191` |
| **RN-CSP-07** | 🟢 | **Propagação de estorno do `/cashflow` para `comanda_payments` (`ADR-059 D-3`):** `finance_reverse_transaction` exige gestão + tenant, usa idempotência em `financial_reversals`, lock `pg_advisory_xact_lock` + `FOR UPDATE` em `transactions` (`type = 'income'`, `status = 'paid'`), limita `p_amount <= v_available_amount` e insere despesa compensatória (`'Devolucao de Comanda'` ou `'Estorno de Comanda'`). Quando `source_type = 'comanda_payment'` e `(v_reversed_amount + p_amount) >= (v_original.amount - 0.01)`, preenche `comanda_payments.reversed_at = v_reversal_date` e, se o novo saldo pago ficar `< (total - 0.01)`, reabre a comanda `'paid'` para `'open'` ajustando `financial_effect = (v_remaining_paid > 0)`. | `20261127203500:481-650` |
| **RN-CSP-08** | 🟢 | **Estorno direto de parcela (`reverse_comanda_payment`):** exige autenticação, `p_motivo` não vazio e papel de gestão (`owner/admin/manager/gerente/superadmin`), bloqueia re-estorno se `reversed_at IS NOT NULL` e executa `UPDATE comanda_payments SET reversed_at = now()` sem alterar o status da comanda (decisão do chamador). | `20260830000000:17-91` |
| **RN-CSP-09** | 🟢 | **Marcação diária de pagamento pendente (`ADR-059 D-4`):** `mark_overdue_comandas_pending_payment` roda via `pg_cron` diariamente às `00:05 BRT` (`'5 3 * * *'`), executada exclusivamente por `service_role`, gravando `payment_pending_since = now()` em comandas `'open'` não ocultas com saldo pendente `> 0.01`, data de atendimento/abertura anterior a hoje (`America/Sao_Paulo`) e política `overdue_open_comanda_policy = 'auto_pending_payment'`. | `20261127203500:18-26,655-713` |
| **RN-CSP-10** | 🟢 | **Regras financeiras centrais do tenant (`ADR-059 D-5`):** `get_tenant_business_rules` permite leitura a membros do tenant; `upsert_tenant_business_rules` restringe escrita à gestão, faz merge aditivo em `tenants.settings->'business_rules'`, valida `refund_method` em `('internal_credit', 'pix', 'cash', 'card_reversal', 'store_credit')` e grava evento `UPDATE_BUSINESS_RULES` em `public.audit_logs`. | `20261127203500:717-875` |
| **RN-CSP-11** | 🟢 | **Ajuste gerencial auditado (`ADR-046`):** `admin_adjust_comanda_audit` exige papel gerencial, motivo e ao menos um ajuste; permite alternar status apenas `open <-> blocked` (alimentando `comanda_unblock_audit` em `blocked -> open`); proíbe datas futuras no fuso do tenant; libera alteração de `payment_date` somente em comanda `'paid'`; e exige PIN (`verify_audit_pin`) sempre que altera data de pagamento ou atinge data cujo `cash_closings.status = 'confirmed'`, gravando trilha imutável em `comanda_admin_adjustments`. | `20261110233000:24-400` |
| **RN-CSP-12** | 🟡 | **Divergências e vulnerabilidades estruturais identificadas no legado SQL/TS:** ver Seção 8 de `design.md` e `tasks.md` quanto a: (a) ausência de enqueue em `outbox_items` (D7), check prévio de idempotência e validação de `p_audit_pin` em `finance_settle_comanda_split`; (b) omissão de snapshot de maquininha por parcela e emissão de `CheckoutCompleted` como `'pending'` no Split do `Checkout.tsx`; (c) filtro incompleto `source_type = 'comanda'` em `admin_adjust_comanda_audit` ignorando `comanda_payment`; (d) ausência de guarda `tenant_id` em `reverse_comanda_payment`, `get_comanda_payment_summary` e `check_comanda_has_valid_payments`, além de `reverse_comanda_payment` não gravar motivo/método nem despesa em `transactions`. | `20261127203500`; `pages/Checkout.tsx`; `20261110233000`; `20260830000000`; `20260830030000` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-CSP-01** | 🟢 | Registrar pagamentos parciais/antecipados em comandas abertas ou bloqueadas gerando espelho imediato no fluxo de caixa e respeitando o teto total da comanda. | RN-CSP-01 |
| **RF-CSP-02** | 🟢 | Permitir dividir a quitação (ou pagamento parcial) em `2..N` formas de pagamento na tela de checkout, abatendo exclusivamente o saldo remanescente e atualizando comanda/agendamento ao quitar 100%. | RN-CSP-02, RN-CSP-03 |
| **RF-CSP-03** | 🟢 | Impedir fechamento em dinheiro quando o valor entregue em espécie for inferior ao saldo restante (`remainingToPay`). | RN-CSP-04 |
| **RF-CSP-04** | 🟢 | Consolidar histórico de pagamentos válidos excluindo estornos (`reversed_at IS NULL`) e paginando consultas de caixa para além de 1.000 linhas. | RN-CSP-05 |
| **RF-CSP-05** | 🟢 | Marcar comandas abertas com cliente identificado como fiado (`is_fiado = true`), preservando separação contábil até a quitação real. | RN-CSP-06 |
| **RF-CSP-06** | 🟢 | Estornar transações de parcela a partir do fluxo de caixa propagando `reversed_at` para `comanda_payments` e reabrindo a comanda quando o acumulado líquido cair abaixo do total. | RN-CSP-07, RN-CSP-08 |
| **RF-CSP-07** | 🟢 | Identificar diariamente via rotina automatizada comandas vencidas com saldo pendente e permitir configuração auditada das regras financeiras do tenant. | RN-CSP-09, RN-CSP-10 |
| **RF-CSP-08** | 🟢 | Executar ajustes administrativos em status (`open <-> blocked`), data de abertura e data de pagamento com obrigatoriedade de motivo, PIN em caixa fechado/pagamento e auditoria append-only. | RN-CSP-11 |
| **RF-CSP-09** | 🟡 | Alinhar emissão D7 (`outbox_items`), segurança `SECURITY DEFINER` e sincronia contábil de `comanda_payment` entre as migrations ADR-046, M4-P1/P7 e ADR-059. | RN-CSP-12 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Controle de Concorrência:** RPCs financeiras (`register_comanda_payment`, `finance_settle_comanda_split`, `finance_reverse_transaction`, `mark_comanda_as_fiado`, `admin_adjust_comanda_audit`) empregam `SELECT ... FOR UPDATE`, e as quatro últimas empregam adicionalmente `pg_advisory_xact_lock` por `(tenant_id, entity_id)`.
- 🟢 **Auditabilidade Imutável (*Append-Only*):** `comanda_payments` não sofre `DELETE` (estorno apenas preenche `reversed_at`), `financial_reversals` e `comanda_admin_adjustments` mantêm histórico imutável com `RLS` restrito e `transactions` registra metadados de rastreio.
- 🟢 **Escalabilidade de Leitura PostgREST:** `ComandaPaymentRepositoryImpl.listValidInPeriod` utiliza cursor por faixa `.range(from, from + 999)` para não truncar períodos acima de `1.000` pagamentos.
- 🟡 **Lacuna de Isolamento / Segurança em RPCs M4 Legadas:** `get_comanda_payment_summary` (`20260830030000:158`), `check_comanda_has_valid_payments` (`20260830000000:103`) e `reverse_comanda_payment` (`20260830000000:17`) são `SECURITY DEFINER` que não validam `current_tenant_id_from_auth_uid()` / vínculo em `user_tenants` contra `p_tenant_id`.

---

## 6. Critérios de Aceitação

### Cenário 1: Split Payment após sinal parcial prévio cobra apenas o saldo restante (🟢)
```gherkin
Dado uma comanda "open" no valor total de R$ 100,00 que já possui um pagamento parcial de R$ 40,00 sem "reversed_at"
Quando o operador aciona Split Payment com duas parcelas somando R$ 60,00 ("pix" R$ 30,00 + "credit" R$ 30,00)
Então "finance_settle_comanda_split" calcula "v_remaining_before = 60.00"
E grava 2 linhas em "comanda_payments" com "payment_type = 'final'" e 2 linhas espelho em "transactions"
E atualiza a comanda para "status = 'paid'", "payment_method = 'split'" e "payment_pending_since = NULL"
```

### Cenário 2: Tentativa de split acima do saldo restante é bloqueada (🟢)
```gherkin
Dado uma comanda com saldo restante de R$ 60,00
Quando o operador tenta submeter parcelas cuja soma excede R$ 60,01
Então "SplitPaymentPanel" exibe alerta "Excede ..." e "Checkout.tsx" barra a requisição antes da RPC
E a RPC "finance_settle_comanda_split" também rejeita por "Soma das parcelas excede o saldo restante da comanda"
```

### Cenário 3: Estorno integral de parcela no fluxo de caixa reabre comanda paga (🟢)
```gherkin
Dado uma comanda "paid" de R$ 100,00 quitada via 2 parcelas ("source_type = 'comanda_payment'") de R$ 50,00 cada
Quando a gerência executa "finance_reverse_transaction" de R$ 50,00 sobre uma das transações de parcela
Então a RPC insere a despesa de estorno e o registro em "financial_reversals"
E marca "reversed_at" na respectiva linha de "comanda_payments"
E como "v_remaining_paid" (R$ 50,00) fica menor que R$ 99,99, reabre a comanda para "status = 'open'" com "financial_effect = true"
```

### Cenário 4: Marcação de fiado exige cliente identificado e mantém comanda aberta (🟢)
```gherkin
Dado uma comanda "open" ou "blocked" sem "client_id" vinculado
Quando "mark_comanda_as_fiado" é chamado
Então a RPC lança exceção "Vincule um cliente identificado antes de definir a comanda como fiado"
E quando "client_id" está preenchido, atualiza "is_fiado = true" mantendo "status" intacto
```

### Cenário 5: Ajuste gerencial de data em caixa confirmado exige PIN válido (🟢)
```gherkin
Dado uma comanda "paid" com liquidação ocorrida em uma "business_date" cujo "cash_closings.status = 'confirmed'"
Quando a gerência aciona "admin_adjust_comanda_audit" alterando "p_new_payment_date" sem informar "p_audit_pin" válido
Então a RPC bloqueia o ajuste exigindo PIN gerencial e validando via "verify_audit_pin"
E quando autorizado com PIN válido, grava snapshots antes/depois em "comanda_admin_adjustments" e marca "retroactive_adjustment = true"
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-CSP-01, RF-CSP-02, RF-CSP-03, RF-CSP-04 | **Must** | Integridade financeira de pagamentos parciais, multi-meio e leitura líquida sem dupla contagem. |
| RF-CSP-05, RF-CSP-06, RF-CSP-08 | **Must** | Operação auditada de fiado, estorno com recomposição de saldo e ajustes pós-fechamento. |
| RF-CSP-07 | **Should** | Automação noturna de cobrança visual (`payment_pending_since`) e regras configuráveis por tenant. |
| RF-CSP-09 | **Must** (Hardening) | Fecha brechas críticas descobertas no código (Outbox D7 no split, RLS de RPCs M4 e sync ADR-046 com `comanda_payment`). |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `components/checkout/SplitPaymentPanel.tsx` | `SplitPaymentPanel` (`1-219`), divisão inicial `50/50`, remoção `< 2`, conferência `Excede / Quita / Parcial` | 🟢 |
| `pages/Checkout.tsx` | Fluxo split (`1311-1422`), guarda dinheiro `< remainingToPay` (`1425-1432`), pagamento parcial com snapshot (`1540-1620`) | 🟢 |
| `domain/comanda/comandaPaymentRepository.ts` | `ComandaPaymentRepositoryImpl` (`40-146`), filtro `reversed_at IS NULL`, paginação `1000`, `updateTerminalSnapshotForFinalPayment` | 🟢 |
| `supabase/migrations/20261127203500_adr059_fase_a_split_payment_mirror_and_business_rules.sql` | `payment_pending_since` (`18-26`), `register_comanda_payment` (`32-210`), `finance_settle_comanda_split` (`220-474`), `finance_reverse_transaction` (`481-650`), `mark_overdue_comandas_pending_payment` (`655-713`), `get_tenant_business_rules` / `upsert_tenant_business_rules` (`717-875`) | 🟢 |
| `supabase/migrations/20260830030000_m4_p7_register_comanda_payment.sql` | Versão M4-P7 de `register_comanda_payment` (`18-147`) e `get_comanda_payment_summary` (`158-212`) | 🟢 |
| `supabase/migrations/20260830000000_m4_p1_reverse_comanda_payment.sql` | `reverse_comanda_payment` (`17-91`) e `check_comanda_has_valid_payments` (`103-131`) | 🟢 |
| `supabase/migrations/20261110195000_finance_ecosystem_fiado_and_wallets.sql` | Colunas fiado em `comandas` (`20-29`), `client_wallets` (`35-65`), `client_wallet_transactions` (`67-104`), `mark_comanda_as_fiado` (`110-191`) | 🟢 |
| `supabase/migrations/20261110233000_adr046_admin_adjust_comanda_audit.sql` | `comanda_admin_adjustments` (`24-75`) e `admin_adjust_comanda_audit` (`81-400`) | 🟢 |
| `components/comandas/ComandaAdminAdjustModal.tsx`, `pages/AccountsReceivable/CancelComandaModal.tsx`, `src/lib/finance/{unblock,businessRules}.ts` | Interfaces auxiliares de ajuste, cancelamento em contas a receber, desbloqueio e regras | 🔴 |
