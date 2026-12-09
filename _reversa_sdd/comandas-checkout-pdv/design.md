# `comandas-checkout-pdv` — Design Técnico

> Unit `7/36` (Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Documenta a arquitetura técnica do núcleo de checkout, sincronização de comandas, liquidação atômica D7, pagamento split, fechamento zero auditado, taxas de maquininha e fila offline da Fase 1.

---

## 1. Interface e Contratos Internos

### 1.1 Serviço de Aplicação (`application/checkout.ts` & `flags.ts`)

- 🟢 **`CheckoutApplicationServiceImpl.finish(req: FinishRequest, idempotencyKey: string): Promise<FinishResult>`**: ponto de entrada único do checkout padrão (`checkout_mode`: `'pdv' | 'open_comanda' | 'edit_comanda'`), retornando `{ comandaId, paymentStatus, isLegacyClubSettlement }`.
- 🟢 **`CheckoutError(message, code?, cause?)`**: erro tipado de negócio (`code` `'VALIDATION_ERROR'` usado na etapa 1; erros de concorrência/compensação lançados como `CheckoutError` sem código específico em `350, 362, 417, 478, 513, 519, 535`).
- 🟢 **`computeCheckoutFlags(params: CheckoutFlagsParams): CheckoutFlags`** (`application/checkout/flags.ts:34-69`): função pura sem efeitos colaterais que determina todas as rotas de fechamento (`isZeroPaidCheckout`, `canCloseWithClubCredit`, `isLegacyClubSettlement`, `isZeroAuditSettlement`, `shouldSettleZeroWithAudit`, `shouldApplyFinancialEffects`, `shouldDeductMembershipCredits`, `shouldShowPaymentMethod`).

### 1.2 Clientes Financeiros (`src/lib/finance/`)

- 🟢 **`settleCheckoutComandaAndEnqueue(input)`** (`settlement.ts:129-245`): liquida a comanda e insere item na `outbox_items` na mesma transação RPC, com fallback controlado para 13 parâmetros ou `finance_settle_comanda` (exceto quando `auditPin` exige ADR-059).
- 🟢 **`settleComandaSplit(input)`** (`settlement.ts:365-438`): recebe `payments: SplitPaymentEntry[]`, normaliza parcelas a 2 casas decimais e retorna `{ success, idempotent, comandaId, transactionId, transactionIds, comandaPaymentIds, status, totalPaid, remaining, message }`.
- 🟢 **`markComandaAsFiado(input)`** (`settlement.ts:332-359`): marca a comanda como conta a receber (`ADR-045`) via `mark_comanda_as_fiado`.
- 🟢 **`registerComandaPayment(input)`** / **`getComandaPaymentSummary(input)`** (`payment.ts:54-200`): registra pagamento parcial/antecipado + snapshot opcional em `comanda_payments` e consulta resumo consolidado.
- 🟢 **`reverseComandaPayment(input)`** / **`checkComandaHasValidPayments(input)`** (`paymentDecision.ts:43-140`): estorna pagamento em modo *append-only* (`refundMethod = 'internal_credit'`) e verifica presença de pagamentos válidos não estornados.
- 🟢 **`closeZeroAmountComanda(input)`** (`zeroClose.ts:93-171`): valida `status === 'open'`, motivo/PIN (`6–8` dígitos para cortesia/ajuste) e aciona RPCs `bulk_close_comandas_with_credits` ou `bulk_close_comandas_admin`.
- 🟢 **`adminAdjustComandaAudit(input)`** (`comandaAdminAdjust.ts:101-160`): valida status permitido (`'open' | 'blocked'`), normaliza datas não futuras ao meio-dia local (`normalizeAdminAdjustDateToIso`), exige PIN ao alterar data de pagamento e chama `admin_adjust_comanda_audit`.

### 1.3 Motores de Domínio, Troco e Offline

- 🟢 **`calculateTerminalFee(params)`** / **`findMatchingRate(rates, method, installments)`** / **`addBusinessDays(startDate, businessDays)`** (`domain/paymentTerminal/calculateFee.ts:24-110`).
- 🟢 **`calculateCardFeeSplit(input)`** / **`resolveCardFeePolicyForStaff(staffPolicy, tenantDefaultPolicy)`** (`domain/paymentTerminal/cardFeeSplitEngine.ts:49-160`).
- 🟢 **`generateCashSuggestions(total)`** / **`calculateCashChange(total, tendered)`** / **`formatBrlCurrency(value)`** (`src/utils/checkoutQuickPay.ts:26-116`).
- 🟢 **`isOfflineActionBlockedForPhaseOne(actionType)`** / **`enqueueOfflineAction(params)`** (`src/lib/offline/offlineQueue.ts:35-91`).
- 🟢 **PDV Rápido Dual (`application/checkout/quickPdv.ts:1-120`)**: expõe `QuickPayMethod`, `QUICK_PAYMENT_LABELS`, `SettleExistingComandaQuickInput` e orquestra os fluxos detalhados na sub-unit `pdv-rapido-dual/`.

---

## 2. Fluxo Principal e Ciclo de Estados

### 2.1 Pipeline Orquestrado (`CheckoutApplicationServiceImpl.finish`) — `🟢 CONFIRMADO`

```mermaid
flowchart TD
    Start["finish(req, idempotencyKey)"] --> Val["1. validateFinishRequest(req) e regra SEC-02 (+-0.05)"]
    Val -->|"Erros > 0"| ErrVal["Throw CheckoutError('VALIDATION_ERROR')"]
    Val -->|"OK"| Prep["2. prepareComandaData(req) (staff único ou null)"]
    Prep --> SyncC["3. syncComanda(req, comandaData, idempotencyKey)"]
    SyncC -->|"Comanda existente != open ou blocked"| ErrConc["Throw CheckoutError (guarda concorrência)"]
    SyncC -->|"Comanda sincronizada"| SyncI["4. syncItemsWithCompensation(comandaId, tenantId, cart)"]
    SyncI -->|"Falha ou count != expectedItems"| Rollback["Restaurar backup ou CheckoutError crítico"]
    SyncI -->|"Contagem validada"| SyncP["5. syncParticipants (non-blocking console.warn)"]
    SyncP --> Branch{"6. Modo de encerramento"}
    Branch -->|"paid e !legacy e !zeroAudit"| RpcD7["settleComanda -> finance_settle_comanda_and_enqueue (outbox D7)"]
    RpcD7 --> Snap{"Tem terminalSnapshot e paid?"}
    Snap -->|"Sim"| SnapUp["updateTerminalSnapshotForFinalPayment (best-effort)"]
    Snap -->|"Não"| Credits
    SnapUp --> Credits
    Branch -->|"shouldSettleZeroWithAudit"| ZeroRpc["closeZeroAmount -> bulk_close_comandas_* (PIN 6-8)"]
    ZeroRpc --> Credits
    Branch -->|"pending / legacy_membership"| Credits
    Credits{"7. shouldDeductMembershipCredits?"} -->|"Sim e creditItems > 0"| Deduct["deductChefClubCredits (Promise.allSettled)"]
    Credits -->|"Não"| Bus
    Deduct --> Bus["8. appEventBus.publish('CheckoutCompleted')"]
    Bus --> Out["Retornar FinishResult"]
```

### 2.2 Máquina de Estados de `Comanda.status` (`_reversa_sdd/state-machines.md:105-128`) — `🟢 CONFIRMADO`

```mermaid
stateDiagram-v2
    [*] --> open : abertura por agendamento ou PDV
    open --> open : register_comanda_payment (parcial)
    open --> blocked : regra de turno / agendamento futuro / disputa
    open --> paid : finance_settle_comanda_and_enqueue / split / zeroClose
    open --> closed : legacy_membership / encerramento operacional
    open --> billed : faturamento em conta / fiado (inferido)
    open --> cancelled : cancelamento (decisao estornar)
    blocked --> open : admin_adjust_comanda_audit / desbloqueio
    blocked --> cancelled : cancelamento de agendamento
    paid --> open : admin_adjust_comanda_audit com PIN (ADR-046)
    paid --> [*]
    closed --> [*]
    billed --> [*]
    cancelled --> [*]
```

---

## 3. Fluxos Alternativos

- 🟢 **Fallback de assinatura em `settleCheckoutComandaAndEnqueue` (`settlement.ts:180-213`)**:
  - Se `auditPin` estiver preenchido e ocorrer `PGRST202` mencionando `p_audit_pin`, aborta imediatamente orientando aplicar a migration ADR-059 (**proibido** remover o PIN).
  - Se ocorrer `PGRST202` por `p_record_comanda_payment`, tenta novamente com os 13 parâmetros base.
  - Se `finance_settle_comanda_and_enqueue` não existir (`does not exist`), reverte para `settleCheckoutComanda` (`finance_settle_comanda`).
- 🟢 **Compensação de itens no client (`checkout.ts:426-548`)**: se `comandaItemRepository.insertBatch` lançar exceção ou devolver menos itens que `expectedItems`, o serviço tenta reinserir o backup obtido antes da deleção; falhando o rollback, lança `CheckoutError` crítico informando que a comanda ficou sem itens e exige intervenção de suporte.
- 🟢 **Fechamento zero com crédito vs cortesia (`zeroClose.ts:130-149`)**: para `origin === 'club_credit'`, não exige PIN numérico e aciona `bulk_close_comandas_with_credits` (`p_apply_credits: true`, `p_payment_method: 'Club dos Chefes'`); para `'house_courtesy'` e `'administrative_adjustment'`, exige PIN de `6–8` dígitos + motivo e chama `bulk_close_comandas_admin`.
- 🟢 **Comanda com múltiplos profissionais (`checkout.ts:294-297`)**: `prepareComandaData` calcula o conjunto único de `staff_id` presentes no carrinho; se houver exatamente 1 profissional, atribui `staff_id` à comanda, caso contrário grava `null` (mantendo o rateio individual em `comanda_items` e `service_execution_participants`).
- 🟢 **Baixa offline bloqueada (`offlineQueue.ts:58-90`)**: ações financeiras ou de estoque em modo offline não são rejeitadas com throw, mas gravadas em `offlineDb.offlineQueue` com `status: 'blocked'` para visibilidade na tela de sincronização.

---

## 4. Dependências

| Camada / Módulo | Artefatos | Relação com `M3` |
|---|---|---|
| **Domínio Comanda (`domain/comanda/`)** | `comandaRepository`, `comandaItemRepository`, `comandaPaymentRepository`, `serviceExecutionParticipantRepository`, `comandaSettlementRepository` | Persistência, verificação de status, rollback de itens e snapshot `ADR-036`. |
| **Clube & Créditos (`domain/chefClub/`)** | `chefClubRpcRepository` (`deductCredits`) | Dedução de créditos em checkouts mistos pós-pagamento. |
| **M2 (`agenda-agendamento-publico`)** | `relatedAppointmentId`, `ADR-035` | Liquidação em `paid` trava edição protegida no agendamento; sincronização de comandas futuras (`blocked`). |
| **M4 (`finance-cash-closing`)** | `transactions`, `mark_comanda_as_fiado`, `adminAdjustComandaAudit`, `PIN gerencial` | Liquidações e splits espelham em caixa; ajuste retroativo respeita caixa confirmado (`ADR-059`). |
| **M5 (`commissions-payroll-goals`) + M9 (`outbox`)** | `outbox_items` D7 (`CheckoutCompleted` -> `create_commission_record`), `appEventBus`, `cardFeeSplitEngine` | Consome `CheckoutCompleted` para gerar comissões respeitando taxa de cartão e portador de desconto. |
| **M6 / M7 / M11** | `vouchers`, `apply_inventory_sale_for_comanda` (estoque), `triggerAsyncFiscalEmission` | Consumo de voucher/carteira no quickPdv, baixa de produtos e emissão fiscal assíncrona. |

---

## 5. Decisões de Design Identificadas

- 🟢 **`ADR-004` Retroativo / `ADR-018` (`recordComandaPayment`)**: separação estrita entre baixas comerciais reais em `comanda_payments` (que alimentam repasse ao barbeiro) e baixas legadas/administrativas (`recordComandaPayment: false`).
- 🟢 **`ADR-036` (Snapshot Contábil Imutável)**: taxas percentuais, fixas, valor líquido e data estimada D+N são congelados em `comanda_payments` para proteger o histórico contra mudanças futuras nas tabelas de maquininha.
- 🟢 **`ADR-059` (Outbox D7 + Split + PIN Retroativo)**: liquidação padrão insere `outbox_items` na mesma transação RPC, split payment aceita múltiplas parcelas abatendo apenas o saldo remanescente, e o cliente rejeita degradar se o banco ainda não suportar validação de PIN retroativo.
- 🟢 **Pureza funcional no roteamento de fechamento**: regras booleanas isoladas em `computeCheckoutFlags` (`flags.ts`) facilitam teste determinístico sem dependências do Supabase ou React.

---

## 6. Estado Interno

- 🟢 **`CheckoutApplicationServiceImpl`**: serviço *stateless* por instância; todo estado transacional reside nas variáveis locais de execução de `finish` (`comandaId`, `existingItems`, `insertedItemIds`) e no PostgreSQL.
- 🟢 **IndexedDB Offline (`offlineDb`)**: armazena itens em `offlineQueue` (estados `'pending'` vs `'blocked'`, etc.) e histórico em `syncLogs` indexados por `tenant_id` e `created_at`.

---

## 7. Observabilidade

- 🟢 **Eventos publicados**:
  - `outbox_items` D7: `eventType: 'CheckoutCompleted'`, `operationType: 'create_commission_record'`, `correlationId: idempotencyKey`, `causationId: eventId`, `source: 'CheckoutApplicationService'`.
  - `appEventBus`: `CheckoutCompletedEvent` (`aggregateType: 'comanda'`, `aggregateId: comandaId`) com `financialEffect`, `hasClubCredit`, `paymentStatus`, `closureMode`, `itemCount`.
- 🟢 **Logs estruturados e prefixos observados**:
  - `[SMG][CHECKOUT][CONCURRENCY]` (`checkout.ts:344,356`) — tentativa de sync em comanda `blocked` ou não aberta.
  - `[SMG][CHECKOUT][COMPENSATION]` / `[FATAL]` (`checkout.ts:456,468,473,491,503,508`) — falhas e rollbacks de itens.
  - `[SMG][CHECKOUT][CHECKPOINT][INCONSISTENCY]` (`checkout.ts:529,541`) — divergência na contagem pós-insert.
  - `[SMG][CHECKOUT][PARTICIPANTS][WARN]` (`checkout.ts:598`), `[SMG][CHECKOUT][SETTLE][ERROR]` (`718`), `[SMG][CHECKOUT][CREDITS]` (`775`).
  - Prefixos `logSupabaseError`: `[settlement]`, `[payment]`, `[zeroClose]`, `[comandaAdminAdjust]` e `offlineDb.syncLogs`.

---

## 8. Riscos e Lacunas

- 🟡 **Risco no Fallback 2 de `settlement.ts:281-286`**: na função legada `settleCheckoutComanda` (chamada caso `finance_settle_comanda_and_enqueue` não exista no backend), o parâmetro `p_record_comanda_payment` só é incluído no payload RPC quando `normalizedAuditPin` está preenchido (`...(normalizedAuditPin ? { p_record_comanda_payment, p_audit_pin } : {})`). Se esse fallback ocorrer sem PIN, `recordComandaPayment` pode não ser repassado conforme esperado pela RPC.
- 🟡 **Compensação em memória fora de transação SQL única (`checkout.ts:426-548`)**: `syncItemsWithCompensation` deleta e reinsere itens via chamadas sequenciais ao repositório; queda de conexão entre `deleteByComandaId` e a conclusão do rollback pode deixar a comanda sem itens.
- 🟡 **Passos pós-liquidação silenciosos (`console.warn` / `console.error`)**: falhas em `syncParticipants`, `updateTerminalSnapshotForFinalPayment` e `deductChefClubCredits` não propagam erro ao operador após o `paid`, exigindo monitoramento ativo dos logs para evitar omissão de comissão secundária, taxa de maquininha ou débito de crédito do Clube.
- 🟡 **Acoplamento textual em `KNOWN_SETTLEMENT_BUSINESS_ERRORS` (`settlement.ts:7-22`)**: a whitelist que exibe mensagens de negócio ao usuário depende de substring literal sem acentuação vinda do PostgreSQL (`'PIN de autorizacao invalido'`, `'Caixa do dia ja esta confirmado'`, etc.), ficando sensível a alterações de texto nas RPCs SQL.
- 🔴 **Lacunas Reservadas / Não Inspecionadas nesta Unit**:
  - `application/checkout/quickPdv.ts` linhas `121–1481` (objeto específico da sub-unit `pdv-rapido-dual/`).
  - Definições SQL completas das RPCs de settlement, split, pagamento parcial, fiado e estorno (objeto específico da sub-unit `checkout-split-pagamento/`).
  - Trechos finais de `src/lib/finance/payment.ts` (`201–208`), `comandaAdminAdjust.ts` (`161–194`) e `src/lib/offline/offlineQueue.ts` (`121–140`).
  - Camada UI (`pages/{Checkout,Comandas,Orders,Receipts,OfflineSync,PaymentTerminals}.tsx`, `components/checkout/*`, `hooks/checkout/useQuickPdv.ts`, `src/hooks/useCheckoutShortcuts.ts`) e cliente de gateway `src/lib/payments/gatewayClient.ts`.
