# Design Técnico — Checkout Split, Parciais, Fiado, Estornos e Ajuste Gerencial (`checkout-split-pagamento`)

> **Módulo:** [comandas-checkout-pdv](../design.md)
> **Unit:** `8/36` (Sub-unit `1/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Foco técnico:** Contratos UI/repositório/SQL de `ADR-059` (D-1 a D-5), `ADR-045` (Fiado + Carteiras), `ADR-046` (Ajuste Gerencial Auditado) e `M4-P1/P7`.

---

## 1. Interface e Contratos

### 1.1 Componente `SplitPaymentPanel` (`components/checkout/SplitPaymentPanel.tsx:4-29`) — `🟢 CONFIRMADO`
- **Tipos:** `SplitMethodId = 'credit' | 'debit' | 'pix' | 'cash' | 'other'` e `SplitPaymentDraft { id, paymentMethod, amount, description? }`.
- **Props:** `{ enabled, isSplitMode, onToggleSplitMode, remainingTotal, splits, onChangeSplits, disabled? }`.
- **Comportamento interno:** quando `enabled === false`, retorna `null`; quando `isSplitMode === false`, renderiza botão que particiona `remainingTotal` igualmente em 2 rascunhos (`pix` e `credit`).

### 1.2 Repositório `ComandaPaymentRepositoryImpl` (`domain/comanda/comandaPaymentRepository.ts:22-146`) — `🟢 CONFIRMADO`
- **`list(comandaId, tenantId, appSlug?)`** / **`getPaymentsByComandaIds(comandaIds, tenantId, appSlug?)`**: consulta `.is('reversed_at', null)` por tenant e lista de comandas.
- **`listValidInPeriod(tenantId, rangeStartIso, rangeEndIso, appSlug?)`**: consulta intervalo `[gte, lte]` ordenado decrescentemente por `created_at` com paginação em janela de `1.000` itens (`.range(from, from + 999)`).
- **`updateTerminalSnapshotForFinalPayment(tenantId, comandaId, snapshot)`**: grava `terminal_id`, `fee_percentage`, `fee_amount`, `net_amount`, `estimated_settlement_date` na parcela `'final'` não estornada.
- **`get`, `exists`, `upsert`, `delete`**: lançam `Error` explícito forçando escrita exclusiva via RPC.

### 1.3 Catálogo de RPCs SQL Cobertas nesta Sub-unit — `🟢 CONFIRMADO`

| RPC | Parâmetros Principais | Locks & Guards | Retorno / Efeito |
|---|---|---|---|
| `register_comanda_payment` (`20261127203500:32`) | `p_tenant_id, p_comanda_id, p_payment_type, p_amount, p_payment_method, p_motivo, p_idempotency_key` | Role recepção/gestão + tenant + `FOR UPDATE` em `comandas` + idempotência | Insere em `comanda_payments` + espelho `transactions` (`source_type = 'comanda_payment'`); comanda continua `'open'`/`'blocked'`. |
| `finance_settle_comanda_split` (`20261127203500:220`) | `p_tenant_id, p_comanda_id, p_payments (JSONB), p_payment_date_real, p_source, p_notes, p_idempotency_key` | Role recepção/gestão + tenant + `pg_advisory_xact_lock` + `FOR UPDATE` | Valida saldo restante, insere `1..N` parcelas em `comanda_payments` + `transactions`, e quita comanda (`'paid'`, `'split'` se `>= 2` métodos ou pré-pago) + agendamento `'completed'`. |
| `finance_reverse_transaction` (`20261127203500:481`) | `p_tenant_id, p_original_transaction_id, p_reversal_type, p_amount, p_reason_type, p_reason_note, p_refund_method, p_reversal_date, p_idempotency_key` | Gestão + tenant + idempotência `financial_reversals` + `pg_advisory_xact_lock` + `FOR UPDATE` | Cria despesa compensatória + `financial_reversals`; em `source_type = 'comanda_payment'`, marca `reversed_at` e reabre comanda `'paid' -> 'open'` se saldo cair abaixo do total. |
| `reverse_comanda_payment` (`20260830000000:17`) | `p_tenant_id, p_comanda_payment_id, p_motivo, p_refund_method, p_actor_id` | Gestão + verificação `reversed_at IS NULL` | Marca `reversed_at = now()` em `comanda_payments` sem tocar `comandas` ou `transactions`. |
| `get_comanda_payment_summary` (`20260830030000:158`) | `p_tenant_id, p_comanda_id` | Leitura por `(tenant_id, comanda_id)` *(sem auth check interno)* | Retorna `{ comanda_id, comanda_total, total_paid, remaining, payment_count, has_valid_payments, payments }`. |
| `check_comanda_has_valid_payments` (`20260830000000:103`) | `p_tenant_id, p_comanda_id` | Leitura por `(tenant_id, comanda_id)` *(sem auth check interno)* | Retorna `{ has_valid_payments, payment_count, total_paid }`. |
| `mark_comanda_as_fiado` (`20261110195000:110`) | `p_tenant_id, p_comanda_id, p_due_date, p_note` | Tenant access + `pg_advisory_xact_lock` + `FOR UPDATE` + `client_id IS NOT NULL` | Define `is_fiado = true` e metadados de fiado mantendo comanda em `'open'`/`'blocked'`. |
| `mark_overdue_comandas_pending_payment` (`20261127203500:655`) | *(sem args — executada por `pg_cron`)* | `REVOKE authenticated`, `GRANT service_role` | Preenche `payment_pending_since = now()` em comandas vencidas com saldo `> 0.01`. |
| `get_tenant_business_rules` / `upsert_tenant_business_rules` (`20261127203500:717`) | `p_tenant_id`, `p_rules (JSONB)` | Leitura: membro do tenant; Escrita: gestão + `FOR UPDATE` | Lê/atualiza `tenants.settings->'business_rules'`, sincroniza `refund_method` e audita em `audit_logs`. |
| `admin_adjust_comanda_audit` (`20261110233000:81`) | `p_tenant_id, p_comanda_id, p_reason, p_new_status, p_new_created_at, p_new_payment_date, p_audit_pin` | Gestão + tenant + `pg_advisory_xact_lock` + `FOR UPDATE` + `verify_audit_pin` condicional | Altera `open <-> blocked` e/ou datas com snapshot em `comanda_admin_adjustments` e registro em `comanda_unblock_audit`. |

---

## 2. Fluxo Principal

### 2.1 Execução de Split Payment e Espelhamento em Caixa (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    UI["SplitPaymentPanel + Checkout.tsx (isSplitMode = true)"] --> CheckUI{"Parcelas >= 2, > 0 e soma <= remainingToPay + 0.01?"}
    CheckUI -->|"Nao"| ToastErr["Exibe toast de erro e libera lock"]
    CheckUI -->|"Sim"| FinishPending["checkoutApplicationService.finish (paymentStatus = 'pending')"]
    FinishPending --> CallSplit["settleComandaSplit -> RPC finance_settle_comanda_split"]
    CallSplit --> Lock["pg_advisory_xact_lock + SELECT comandas FOR UPDATE"]
    Lock --> CalcRem["Calcular v_remaining_before = total - sum(comanda_payments validos)"]
    CalcRem --> ValidSum{"v_split_sum <= v_remaining_before + 0.01?"}
    ValidSum -->|"Nao"| ErrSql["Raise exception saldo excedido"]
    ValidSum -->|"Sim"| Loop["Para cada parcela: INSERT comanda_payments + INSERT transactions (comanda_payment)"]
    Loop --> PaidCheck{"v_is_fully_paid?"}
    PaidCheck -->|"Sim"| SetPaid["comandas.status = 'paid' ('split' ou metodo unico) + appointment = 'completed'"]
    PaidCheck -->|"Nao"| KeepOpen["Mantem status atual; retorna remaining > 0"]
```

### 2.2 Propagação de Estorno no Fluxo de Caixa (`ADR-059 D-3` — `🟢 CONFIRMADO`)

```mermaid
flowchart TD
    Rev["finance_reverse_transaction(tenant, tx_id, amount, ...)"] --> LockTx["pg_advisory_xact_lock + SELECT transactions FOR UPDATE"]
    LockTx --> InsRev["INSERT transactions ('expense') + INSERT financial_reversals"]
    InsRev --> SrcCheck{"source_type == 'comanda_payment' e reversao >= valor da parcela?"}
    SrcCheck -->|"Sim"| MarkCp["UPDATE comanda_payments SET reversed_at = v_reversal_date"]
    MarkCp --> SumRem["Somar pagamentos restantes com reversed_at IS NULL"]
    SumRem --> ReopenCheck{"v_remaining_paid < (comanda.total - 0.01) e status == 'paid'?"}
    ReopenCheck -->|"Sim"| Reopen["UPDATE comandas SET status = 'open', financial_effect = (v_remaining_paid > 0)"]
    ReopenCheck -->|"Nao"| Done["Retorna sucesso e IDs da reversao"]
    SrcCheck -->|"Nao (legado source_type = 'comanda')"| LegCheck["Se wrong_settlement integral -> reabre comanda para 'open'"]
```

---

## 3. Fluxos Alternativos

- 🟢 **Registro de pagamento parcial avulso (`Checkout.tsx:1540-1620`)**: disponível em modo `edit_comanda`; valida `amount <= paymentSummary.remaining + 0.01`, computa `computePaymentFeeSnapshot` no front quando o meio envolve maquininha/pix/link, chama `registerComandaPayment` (RPC + best-effort `UPDATE comanda_payments`) e recarrega `getComandaPaymentSummary`.
- 🟢 **Fiado e Carteira de Crédito (`20261110195000`)**: `mark_comanda_as_fiado` preserva `status = 'open' | 'blocked'` sem criar linhas em `transactions` ou `comanda_payments`, adiando o evento de caixa/comissão para a liquidação futura no módulo de Contas a Receber; paralelamente `client_wallets` e `client_wallet_transactions` modelam saldo pré-pago/limite por cliente com RLS multi-tenant.
- 🟢 **Ajuste gerencial de desbloqueio vs data (`admin_adjust_comanda_audit`)**: quando altera somente `blocked -> open` em comanda de dia cujo caixa não está `'confirmed'`, não exige `PIN`, mas grava em ambas as tabelas `comanda_unblock_audit` e `comanda_admin_adjustments`.

---

## 4. Dependências

| Tipo | Dependência | Uso |
|---|---|---|
| Tabelas SQL | `comandas`, `comanda_payments`, `transactions`, `financial_reversals`, `comanda_admin_adjustments`, `comanda_unblock_audit`, `cash_closings`, `client_wallets`, `client_wallet_transactions`, `tenants`, `audit_logs` | Espelhamento, trilhas imutáveis, carteiras e checagem de caixa fechado. |
| Helpers SQL | `current_tenant_id_from_auth_uid()`, `current_is_super_admin_from_auth_uid()`, `verify_audit_pin()` | Isolamento multi-tenant, autorização RBAC e validação criptográfica do PIN gerencial. |
| Front / Domínio | `checkoutApplicationService`, `getSharedClient`, `getScopedClient('barber')`, `computePaymentFeeSnapshot`, `formatBrlCurrency` | Persistência prévia no split, cálculo de taxa parcial e formatação BRL. |
| Agendamento SQL | `pg_cron` (`cron.unschedule` + `cron.schedule` `'5 3 * * *'`) | Execução noturna de `mark_overdue_comandas_pending_payment`. |

---

## 5. Decisões de Design Identificadas

- 🟢 **Espelhamento Granular em `transactions` (`source_type = 'comanda_payment'`)**: unifica pagamentos parciais (`D-1`) e parcelas split (`D-2`) sob `source_type = 'comanda_payment'` e `source_id = comanda_payments.id`, viabilizando que o estorno no fluxo de caixa (`D-3`) localize e invalide exatamente a parcela estornada via `reversed_at`.
- 🟢 **Preservação do `CHECK` de `comandas.status` (`D-4`)**: ao invés de criar um novo status `'pending_payment'` que quebraria integrações existentes (`ADR-017 D-1`), a flag de vencimento usa uma coluna ortogonal indexada (`payment_pending_since TIMESTAMPTZ`).
- 🟢 **Leitura estrita de caixa realizado (`ADR-018` / `ADR-030`)**: `comandaPaymentRepository` isola a regra `.is('reversed_at', null)` no repositório único para impedir que telas de caixa ou repasse incluam valores estornados por esquecimento.

---

## 6. Estado Interno

- 🟢 **`Checkout.tsx` (`isSplitMode`, `splitPayments`, `paymentSummary`)**: mantém rascunho de parcelas em memória sincronizado com `SplitPaymentPanel`; usa `finishLockRef` e `registerPaymentLockRef` contra duplo clique.
- 🟢 **Idempotência de Split no Front (`Checkout.tsx:1375-1384`)**: envia `comandaRequestKeyRef.current` para salvar a comanda aberta e `${comandaRequestKeyRef.current}::split` para `settleComandaSplit`.

---

## 7. Observabilidade

- 🟢 **Trilhas Append-Only em Banco**: `comanda_admin_adjustments` (`before_snapshot`, `after_snapshot`, `adjusted_fields`, `pin_authorized`, `retroactive_adjustment`), `comanda_unblock_audit`, `financial_reversals` e `audit_logs` (`UPDATE_BUSINESS_RULES`).
- 🟢 **Metadados Ricos em `transactions`**: espelhos de `register_comanda_payment` e `finance_settle_comanda_split` gravam `comanda_id`, `comanda_payment_id`, `split_index`, `split_count`, `payment_date_real` e `settled_at`; ajustes de `admin_adjust_comanda_audit` acrescentam `admin_payment_date_adjusted`, `admin_adjustment_reason` e `retroactive_adjustment` em `metadata`.

---

## 8. Riscos e Lacunas

- 🟡 **Risco Crítico 1 — Split Payment sem Outbox D7, idempotência prévia e trava de caixa fechado (`20261127203500:220-474`, `pages/Checkout.tsx:1337-1385`)**:
  - `finance_settle_comanda_split` atualiza `comandas.status = 'paid'`, mas **não** insere registro em `outbox_items` (ao contrário de `finance_settle_comanda_and_enqueue`). Como o front (`Checkout.tsx:1347,1353`) chama `finish(baseOpenRequest)` com `paymentStatus: 'pending'` e `shouldApplyFinancialEffects: false`, o evento `CheckoutCompleted` publicado no barramento sai com estado `'pending'` e sem disparo D7 equivalente em `paid`.
  - A RPC recebe `p_idempotency_key` (`v_key_base`), grava `::split:idx` no INSERT, mas não faz `SELECT ... WHERE idempotency_key = ...` antes de criar os registros (retornaria erro de chave única em vez de retorno idempotente amigável se houver índice único).
  - A RPC não recebe `p_audit_pin` nem verifica `cash_closings.status = 'confirmed'` caso receba `p_payment_date_real` retroativo. Além disso, `Checkout.tsx:1312-1318` envia apenas `{ amount, paymentMethod, description }` sem campos de terminal/taxa por parcela.
- 🟡 **Risco Crítico 2 — Dessincronização de `admin_adjust_comanda_audit` com `comanda_payment` (`20261110233000:250-257,329-345`)**: a RPC de `ADR-046` consulta e atualiza `transactions` filtrando apenas `source_type = 'comanda' AND source_id = p_comanda_id`, portanto ajustes de `p_new_payment_date` em comandas quitadas via `register_comanda_payment` / `finance_settle_comanda_split` (`source_type = 'comanda_payment'`) atualizam `comandas` e `comanda_payments`, mas deixam `transactions.date` e a detecção de caixa fechado dessincronizadas.
- 🟡 **Risco Crítico 3 — Hardening pendente em RPCs M4 legadas (`20260830000000`, `20260830030000`, `20261110195000`)**:
  - `get_comanda_payment_summary` e `check_comanda_has_valid_payments` são `SECURITY DEFINER` sem checagem de `auth.uid()` ou vínculo do chamador ao `p_tenant_id`.
  - `reverse_comanda_payment` confere papel em `profiles`/`user_tenants`, mas não rejeita quando um gestor de outro tenant passa outro `p_tenant_id` (depende apenas de `WHERE id = p_comanda_payment_id AND tenant_id = p_tenant_id` caso tenha `profiles.role`), além de não gravar `p_motivo`/`p_refund_method` nem lançar despesa compensatória em `transactions`.
  - `mark_comanda_as_fiado` verifica pertencimento ao tenant sem exigir distinção de papel operacional/gerencial.
- 🟡 **Inconsistência de Client Supabase no Checkout (`pages/Checkout.tsx:1379 vs 1596`)**: `settleComandaSplit` é chamado passando `getSharedClient()` enquanto `registerComandaPayment` e `getComandaPaymentSummary` recebem `getScopedClient('barber')`.
- 🔴 **Lacunas Não Inspecionadas nesta Sub-unit**:
  - `components/comandas/ComandaAdminAdjustModal.tsx`.
  - `pages/AccountsReceivable/CancelComandaModal.tsx`.
  - `src/lib/finance/unblock.ts` e `src/lib/finance/businessRules.ts`.
  - Definição SQL exata de `finance_settle_comanda_and_enqueue` (em qual migration foi criada/alterada).
