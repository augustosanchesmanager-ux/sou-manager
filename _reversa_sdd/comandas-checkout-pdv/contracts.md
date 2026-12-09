# `comandas-checkout-pdv` — Contratos Externos, RPCs e Eventos

> Unit `7/36` (Módulo `3/12`) · **Confiança geral:** `🟢 CONFIRMADO`
> Catálogo de contratos observados na camada TypeScript/cliente (`application/checkout.ts`, `src/lib/finance/{settlement,payment,paymentDecision,zeroClose,comandaAdminAdjust}.ts`, `src/lib/offline/offlineQueue.ts`, `data-dictionary.md`).

---

## 1. RPCs de Settlement e Fiado (`src/lib/finance/settlement.ts`)

> Timeout padrão de cliente: `SETTLEMENT_TIMEOUT_MS = 30000` (`30s`).

### 1.1 `finance_settle_comanda_and_enqueue` (`settlement.ts:129-245`) — `🟢 CONFIRMADO`
- **Entrada:**
  - Obrigatórios/Contexto: `p_tenant_id`, `p_comanda_id`, `p_payment_method`, `p_paid_amount` (`> 0`), `p_payment_date_real`, `p_source` (`'checkout'` padrão), `p_notes` (`string | null`), `p_idempotency_key` (`finance-settle-${comandaId}-...`).
  - Outbox D7: `p_outbox_event_id`, `p_outbox_event_type` (`'CheckoutCompleted'`), `p_outbox_payload` (`{ operationType, operationData, sourceEvent, idempotencyKey }`), `p_outbox_metadata` (`{ tenantId, userId, correlationId, causationId, source }`), `p_outbox_targets` (`null` ou alvos).
  - Extensões ADR-018 / ADR-059: `p_record_comanda_payment` (`boolean`), `p_audit_pin?` (`string`).
- **Saída esperada (`result.success === true`):** `{ success, idempotent, comanda_id, transaction_id, status, message }`.
- **Fallback & Guarda de Segurança:**
  - `p_audit_pin` informado + erro `PGRST202`: **aborta** exigindo migration ADR-059 (não omite PIN).
  - Erro `PGRST202` em `p_record_comanda_payment`: reenvia com os 13 parâmetros base.
  - Função inexistente (`does not exist` / `PGRST202`): degrada para `finance_settle_comanda` (atenção ao risco `🟡` quando sem PIN em `settlement.ts:281-286`).
- **Whitelist de erros de negócio repassados (`KNOWN_SETTLEMENT_BUSINESS_ERRORS`):** `'PIN de autorizacao invalido'`, `'Lancamento retroativo em caixa fechado exige PIN de gerente'`, `'Data de competencia nao pode ser futura'`, `'Barbeiro so pode liquidar comandas proprias'`, `'Lancamento retroativo permitido apenas para gestores'`, `'Caixa do dia ja esta confirmado'`.

### 1.2 `finance_settle_comanda_split` (`settlement.ts:365-438`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id, p_payments, p_payment_date_real, p_source, p_notes, p_idempotency_key }`, onde cada item de `p_payments` (`JSONB`) contém `{ amount (> 0), payment_method, description, terminal_id, fee_percentage, fee_amount, net_amount, estimated_settlement_date }`.
- **Saída esperada:** `{ success, idempotent, comanda_id, transaction_id, transaction_ids, comanda_payment_ids, status, total_paid, remaining, message }`.

### 1.3 `mark_comanda_as_fiado` (`settlement.ts:332-359`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id, p_due_date, p_note }`.
- **Semântica (`ADR-045`):** marca a comanda como fiado sem liquidar caixa nem disparar evento de comissão imediato.

---

## 2. RPCs de Pagamento Parcial, Resumo e Estorno (`payment.ts`, `paymentDecision.ts`)

> Timeout padrão de cliente: `RPC_TIMEOUT_MS = 30000` (`30s`).

### 2.1 `register_comanda_payment` (`payment.ts:54-141`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id, p_payment_type, p_amount, p_payment_method, p_motivo, p_idempotency_key }` (`p_payment_type`: `'anticipado' | 'no_atendimento' | 'posterior' | 'parcial' | 'final'`).
- **Pós-chamada best-effort (`ADR-036`):** quando `terminalId` é informado, executa `UPDATE comanda_payments SET terminal_id, fee_percentage, fee_amount, net_amount, estimated_settlement_date` filtrando por `tenant_id`, `comanda_id` e `idempotency_key`.
- **Saída:** `{ success, idempotent, comanda_id, payment_type, amount, total_paid, comanda_total, remaining, message }`.

### 2.2 `get_comanda_payment_summary` (`payment.ts:168-200`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id }`.
- **Saída:** `{ comanda_id, comanda_total, total_paid, remaining, payment_count, has_valid_payments, payments }`.

### 2.3 `check_comanda_has_valid_payments` (`paymentDecision.ts:111-140`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id }`.
- **Saída:** `{ has_valid_payments, payment_count, total_paid }`.

### 2.4 `reverse_comanda_payment` (`paymentDecision.ts:43-93`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_payment_id, p_motivo, p_refund_method, p_actor_id }` (`p_refund_method` padrão `'internal_credit'`; motivo obrigatório).
- **Saída:** `{ success, idempotent, comanda_payment_id, comanda_id, amount, payment_type, reversed_at, message }`.

---

## 3. RPCs de Fechamento Zero e Ajuste Gerencial (`zeroClose.ts`, `comandaAdminAdjust.ts`)

### 3.1 `bulk_close_comandas_with_credits` (`zeroClose.ts:130-140`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_comanda_ids: [comandaId], p_tenant_id, p_closure_note, p_payment_method: 'Club dos Chefes', p_apply_credits: true }`.
- **Pré-condição no client:** comanda deve estar em `status === 'open'`; `p_closure_note` carrega JSON de `buildZeroCloseAuditNote`.

### 3.2 `bulk_close_comandas_admin` (`zeroClose.ts:132,141-150`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_comanda_ids: [comandaId], p_tenant_id, p_closure_note, p_legacy_reference_month, p_audit_pin }` (`origin` em `'house_courtesy' | 'administrative_adjustment'`).
- **Pré-condição no client:** comanda `'open'`, motivo obrigatório e `p_audit_pin` numérico de `6–8` dígitos.

### 3.3 `admin_adjust_comanda_audit` (`comandaAdminAdjust.ts:101-160`) — `🟢 CONFIRMADO`
- **Entrada:** `{ p_tenant_id, p_comanda_id, p_reason, p_new_status ('open' | 'blocked' | null), p_new_created_at, p_new_payment_date, p_audit_pin }`.
- **Regras de contrato:** pelo menos um campo ajustável obrigatório; datas normalizadas para meio-dia local via `competenceDateToIso` quando informadas como `YYYY-MM-DD`; alteração de `p_new_payment_date` obriga envio de PIN (`6–8` dígitos).

---

## 4. Eventos de Domínio & Outbox D7 (`application/checkout.ts`)

### 4.1 Item de Outbox D7 (`checkout.ts:638-662`) — `🟢 CONFIRMADO`
- **`eventType`:** `'CheckoutCompleted'`
- **`payload.operationType`:** `'create_commission_record'`
- **`payload.operationData`:** `{ tenantId, comandaId, clientId, staffId, receivedValue, paymentMethod, hasClubCredit }`
- **`payload.sourceEvent`:** `'CheckoutCompleted'`
- **`payload.idempotencyKey`:** `"${eventId}_create_commission_record"`
- **`metadata`:** `{ tenantId, userId?, correlationId: idempotencyKey, causationId: eventId, source: 'CheckoutApplicationService' }`

### 4.2 Evento In-Process (`appEventBus.publish` — `checkout.ts:832-853`) — `🟢 CONFIRMADO`
- **`eventType`:** `'CheckoutCompleted'` · **`aggregateType`:** `'comanda'` · **`aggregateId`:** `comandaId`
- **`payload`:** `{ comandaId, clientId, staffId, total, paymentMethod, paymentStatus, closureMode, itemCount, hasClubCredit, financialEffect }`
- **`metadata`:** `{ tenantId, correlationId: idempotencyKey, source: 'CheckoutApplicationService' }`

---

## 5. Entidades & Fila Offline

- 🟢 **Tabelas principais (`_reversa_sdd/data-dictionary.md:183-219`):** `comandas` (`status`, `total`, `discount`, `voucher_id`, `voucher_code`, `voucher_discount`, `discount_bearer`, `payment_method`, `closure_mode`, `closure_note`, `financial_effect`, `membership_credit_effect`, `legacy_reference_month`, `closed_at`, marcadores fiado), `comanda_items`, `comanda_payments`, `service_execution_participants`.
- 🟢 **IndexedDB (`offlineDb` — `src/lib/offline/offlineQueue.ts:11-91`):** store `offlineQueue` (ações com padrões financeiros/estoque recebem `status: 'blocked'` na Fase 1) e store `syncLogs`.
- 🔴 **Gateway externo (`src/lib/payments/gatewayClient.ts`) e corpo SQL das RPCs:** contratos detalhados pendentes de leitura nas sub-units / revisão de lacunas.
