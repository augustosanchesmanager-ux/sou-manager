# `comandas-checkout-pdv` — Requisitos

> Unit `7/36` (Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação do módulo pai derivada de `application/checkout.ts`, `application/checkout/flags.ts`, `application/checkout/quickPdv.ts`, `src/lib/finance/{settlement,payment,paymentDecision,zeroClose,comandaAdminAdjust}.ts`, `domain/paymentTerminal/{calculateFee,cardFeeSplitEngine}.ts`, `src/utils/checkoutQuickPay.ts`, `src/lib/offline/offlineQueue.ts`, `_reversa_sdd/code-analysis.md` e `_reversa_sdd/adrs/004-split-payment-quick-pdv-and-financial-rules.md`.
> **Sub-units filhas (aprofundamento dedicado):** `checkout-split-pagamento/` (pagamentos parciais, split multi-meio, estorno e ajuste gerencial) e `pdv-rapido-dual/` (PDV Express 1-Toque e Lançamento & Baixa Simultânea com recuperação idempotente).

---

## 1. Visão Geral

🟢 O módulo `comandas-checkout-pdv` governa todo o ciclo comercial de fechamento de comandas no SMG Barber — do lançamento avulso ou oriundo da agenda até a liquidação integral, parcial/dividida (*split*), em crédito do Club dos Chefes, em cortesia/baixa zero auditada ou em conta a receber (*fiado*).

🟢 A camada central garante que nenhum fechamento ocorra sem integridade matemática entre itens e descontos, verificação otimista de status aberto da comanda, compensação em caso de falha na troca de itens, registro atômico em `outbox_items` (D7/D8) para cálculo de comissões, congelamento contábil de taxas de maquininha (`ADR-036`) e bloqueio preventivo de ações financeiras na fila offline da Fase 1.

---

## 2. Responsabilidades

- 🟢 **Orquestração de Checkout (`CheckoutApplicationServiceImpl` — `application/checkout.ts`)**: validar payload e consistência financeira, derivar bandeiras puras de fechamento (`computeCheckoutFlags`), sincronizar comanda/itens/participantes com compensação, executar liquidação via RPC D7 ou *zero-close*, deduzir créditos aplicáveis do Club dos Chefes e publicar `CheckoutCompleted` no barramento.
- 🟢 **Liquidação, Split e Fiado (`src/lib/finance/settlement.ts`, `payment.ts`, `paymentDecision.ts`)**: encapsular RPCs financeiras com timeout de `30s`, tratar fallback controlado de assinaturas sem jamais omitir `auditPin`, registrar pagamentos parciais/split sem perda do saldo restante, marcar comandas como fiado (`ADR-045`) e executar estornos em modo *append-only*.
- 🟢 **Fechamento Zerado e Ajuste Gerencial (`src/lib/finance/zeroClose.ts`, `comandaAdminAdjust.ts`)**: exigir origem auditável (`club_credit`, `house_courtesy`, `administrative_adjustment`), motivo e PIN numérico de `6–8` dígitos para cortesias/ajustes/datas de pagamento (`ADR-046`).
- 🟢 **Motor de Taxas de Maquininha (`domain/paymentTerminal/{calculateFee,cardFeeSplitEngine}.ts`)**: calcular taxa percentual + taxa fixa, prever liquidação em dias úteis (`addBusinessDays`), gravar snapshot imutável pós-liquidação (`ADR-036`) e ratear custo de cartão sobre a comissão do profissional (`gross`, `split`, `deducted`).
- 🟢 **PDV Rápido Dual e Caixa em Dinheiro (`application/checkout/quickPdv.ts`, `src/utils/checkoutQuickPay.ts`)**: suportar 6 meios rápidos (`pix`, `debit`, `credit`, `cash`, `club_credit`, `fiado`), calcular sugestões de cédulas BRL e troco exato (`exact`/`over`/`under`), além dos fluxos rápidos de 1-Toque e Lançamento & Baixa Simultânea.
- 🟢 **Guarda Offline Fase 1 (`src/lib/offline/offlineQueue.ts`)**: impedir envio/sincronização silenciosa de ações financeiras ou de estoque offline marcando-as como `'blocked'` no IndexedDB.
- 🔴 **Camada Visual e Gateway (`pages/{Checkout,Comandas,Orders,Receipts,OfflineSync,PaymentTerminals}.tsx`, `components/checkout/*`, `hooks/checkout/useQuickPdv.ts`, `src/lib/payments/gatewayClient.ts`)**: bindings de interface e gateway externo ainda não inspecionados linha a linha.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-01** | 🟢 | **Validação de fechamento e tolerância SEC-02:** `validateFinishRequest` exige `client`, `cart.length > 0`, `tenantId`, preços finitos `>= 0`, quantidades `> 0`, `discountValue >= 0` e `voucherDiscount >= 0`. Exceto em `isLegacyClubSettlement`, `shouldSettleZeroWithAudit` ou `(total === 0 && Boolean(zeroCloseOrigin))`, calcula `expectedTotal = Math.max(0, itemsSum - discount - voucherDiscount)` e rejeita divergência `Math.abs(total - expectedTotal) > 0.05` BRL. | `application/checkout.ts:195-288` |
| **RN-02** | 🟢 | **Derivação pura de flags e prevenção de dupla dedução do Club:** `computeCheckoutFlags` calcula `isZeroPaidCheckout`, `canCloseWithClubCredit`, `isLegacyClubSettlement`, `isZeroAuditSettlement`, `shouldSettleZeroWithAudit`, `shouldApplyFinancialEffects`, `shouldDeductMembershipCredits` e `shouldShowPaymentMethod`. Quando `shouldSettleZeroWithAudit === true`, `shouldDeductMembershipCredits` é `false` porque `closeZeroAmountComanda` (`origin === 'club_credit'`) aciona `bulk_close_comandas_with_credits` (`p_apply_credits: true`), evitando descontar crédito duas vezes; quando `total > 0` com itens de crédito parcial, `deductChefClubCredits` consome os créditos por item via `chefClubRpcRepository.deductCredits`. | `application/checkout/flags.ts:34-69`; `application/checkout.ts:757-777,815-829`; `src/lib/finance/zeroClose.ts:130-140` |
| **RN-03** | 🟢 | **Guarda de concorrência e localização de comanda:** `verifyComandaOpenStatus` consulta o status real da comanda; se `status === 'blocked'` ou `status !== 'open'`, aborta com `CheckoutError`. Quando `comandaId` não é informado em `syncComanda`, busca comanda existente por `relatedAppointmentId` ou (se `paymentStatus === 'pending'` e `client.id`) comanda `'open'` do cliente; na ausência, cria via `comandaRepository.insertWithIdempotency`. | `application/checkout.ts:340-421` |
| **RN-04** | 🟢 | **Compensação transacional de itens e registro de participantes:** `syncItemsWithCompensation` realiza backup (`backupByComandaId`) → remoção (`deleteByComandaId`) → lote (`insertBatch`), validando quantidade inserida e contagem final no banco (`countByComandaId`). Em erro ou divergência de contagem, tenta restaurar os itens originais (lançando `CheckoutError` crítico se o rollback falhar). `syncParticipants` cria participante `'primary'` (`100%`, `affects_revenue: true`, `affects_commission: true`) para itens com `staff_id` sem lista explícita; falhas são registradas via `console.warn` sem abortar o checkout. | `application/checkout.ts:426-606` |
| **RN-05** | 🟢 | **Atomicidade Settlement + Outbox D7 e guarda de PIN retroativo (ADR-018 / ADR-059):** `settleComanda` monta payload D7 (`operationType: 'create_commission_record'`, `source: 'CheckoutApplicationService'`) e aciona `settleCheckoutComandaAndEnqueue` (`finance_settle_comanda_and_enqueue`, timeout `30s`) enviando `recordComandaPayment = paymentStatus === 'paid' && !isLegacyClubSettlement`. Se `auditPin` foi informado e o banco retornar `PGRST202` por ausência de `p_audit_pin`, o fluxo **aborta explicitamente** sem remover o PIN. | `application/checkout.ts:615-701`; `src/lib/finance/settlement.ts:129-245` |
| **RN-06** | 🟢 | **Fechamento zero auditado com PIN gerencial:** `zeroCloseOrigin` `'house_courtesy'` e `'administrative_adjustment'` exigem motivo não vazio e PIN numérico de `6 a 8` dígitos (`^\d{6,8}$`); baixa legada (`isLegacyClubSettlement`) e `administrative_adjustment` exigem permissão gerencial (`canCloseWithAdministrativeOrigin` / `isManagerLikeRole`). `closeZeroAmountComanda` valida `status === 'open'` antes de chamar `bulk_close_comandas_admin` (ou `bulk_close_comandas_with_credits`) gravando JSON estruturado (`buildZeroCloseAuditNote`). | `application/checkout.ts:205-239,731-752`; `src/lib/finance/zeroClose.ts:40-171` |
| **RN-07** | 🟢 | **Pagamentos parciais, Split multi-meio e Fiado (ADR-045 / ADR-059):** `registerComandaPayment` registra sinal/parcial (`anticipado \| no_atendimento \| posterior \| parcial \| final`) mantendo comanda aberta e sem gerar comissão imediata. `settleComandaSplit` envia array `p_payments` JSONB com valores arredondados em centavos via `finance_settle_comanda_split`, abatendo estritamente o saldo restante (`remaining`). `markComandaAsFiado` define conta a receber sem liquidar caixa nem disparar eventos de comissão até o recebimento efetivo. | `src/lib/finance/payment.ts:24-141`; `src/lib/finance/settlement.ts:320-438` |
| **RN-08** | 🟢 | **Estorno append-only e ajuste gerencial auditado (ADR-046):** `reverseComandaPayment` exige motivo e aciona `reverse_comanda_payment` gravando `reversed_at` com `refundMethod` padrão `'internal_credit'` sem alterar automaticamente o status da comanda. `adminAdjustComandaAudit` restringe troca de status a `'open' \| 'blocked'`, valida datas não futuras normalizadas ao meio-dia local via `competenceDateToIso`, e exige motivo obrigatório além de PIN (`6–8` dígitos) ao alterar `newPaymentDate`. | `src/lib/finance/paymentDecision.ts:43-140`; `src/lib/finance/comandaAdminAdjust.ts:74-160` |
| **RN-09** | 🟢 | **Taxas de maquininha, D+N útil e snapshot pós-liquidação (ADR-036):** `calculateTerminalFee` calcula `feeAmount = roundCents(min(grossAmount, (grossAmount * feePercentage / 100) + fixedFee))`, `netAmount = roundCents(max(0, grossAmount - feeAmount))` e avança `settlement_days` ignorando sábado (`6`) e domingo (`0`). `findMatchingRate` seleciona faixa `[installments_min, installments_max]` para `credit_installment`. A gravação de snapshot em `comanda_payments` ocorre em modo *best-effort* (`checkout.ts:704-716`, `payment.ts:111-128`). | `domain/paymentTerminal/calculateFee.ts:24-110`; `application/checkout.ts:704-716`; `src/lib/finance/payment.ts:111-128` |
| **RN-10** | 🟢 | **Políticas de rateio de taxa sobre comissão:** `resolveCardFeePolicyForStaff` segue a precedência `staffPolicy → tenantDefaultPolicy → 'gross'`. Em `'gross'` (ou taxa `0%`), `barberFeeDeduction = 0` e `calculateCardFeeSplit` preenche `EXEMPTION_BADGE_TEXT` (`"Isento de taxa administrativa da máquina"`) e `exemptValue`; em `'split'`, o barbeiro absorve `roundCents(feeAmount * commissionRate / 100)`; em `'deducted'`, deduz `roundCents(Math.min(baseCommission, feeAmount))`. | `domain/paymentTerminal/cardFeeSplitEngine.ts:43-160` |
| **RN-11** | 🟢 | **PDV Rápido Dual e cálculo de cédulas/troco BRL:** o motor rápido suporta `'pix' \| 'debit' \| 'credit' \| 'cash' \| 'club_credit' \| 'fiado'` com deduções na ordem voucher → desconto manual e competência retroativa às `12:00` locais (`ADR-039`). `generateCashSuggestions` retorna `[exact, ...até 3 opções superiores]` usando `[10, 20, 50, 100, 200]` e múltiplos superiores de 10/20/50/100; `calculateCashChange` devolve status `'exact' \| 'over' \| 'under'`. | `application/checkout/quickPdv.ts:1-120` + `code-analysis.md:206-220`; `src/utils/checkoutQuickPay.ts:17-116` |
| **RN-12** | 🟢 | **Bloqueio de operações financeiras na fila offline (Fase 1):** `isOfflineActionBlockedForPhaseOne` verifica substring em `actionType` (`payment`, `settle`, `settlement`, `finance`, `financial`, `transaction`, `comanda_close`, `close_comanda`, `zero_close`, `commission`, `chef_club_credit`, `cash_closing`, `stock_movement`) e enfileira no IndexedDB já com `status: 'blocked'` em `enqueueOfflineAction`. | `src/lib/offline/offlineQueue.ts:11-91` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-01** | 🟢 | Orquestrar finalização de checkout (`finish`) integrando validação, comanda, itens, participantes, liquidação D7/zero-close, créditos Club dos Chefes e evento `CheckoutCompleted`. | RN-01, RN-02, RN-03, RN-04, RN-05, RN-06 |
| **RF-02** | 🟢 | Validar consistência numérica entre soma dos itens, descontos, vouchers e total final (`±0,05` BRL), bem como auditoria de descontos (`barber_discount` exige responsável + nota). | RN-01 |
| **RF-03** | 🟢 | Proteger alterações concorrentes verificando comanda aberta (`open`) antes da persistência e aplicando rollback compensatório em falhas no lote de itens. | RN-03, RN-04 |
| **RF-04** | 🟢 | Liquidar comandas via RPC atômica com outbox D7 (`finance_settle_comanda_and_enqueue`) ou via split multi-pagamento (`finance_settle_comanda_split`), preservando `auditPin` quando retroativo. | RN-05, RN-07 |
| **RF-05** | 🟢 | Suportar fechamento zerado auditado (`club_credit`, `house_courtesy`, `administrative_adjustment`) e baixa legada de Clube com verificação de perfil e PIN gerencial. | RN-02, RN-06 |
| **RF-06** | 🟢 | Registrar pagamentos parciais/antecipados (`registerComandaPayment`), marcar fiado (`markComandaAsFiado`), estornar pagamentos (`reverseComandaPayment`) e executar ajuste gerencial auditado (`adminAdjustComandaAudit`). | RN-07, RN-08 |
| **RF-07** | 🟢 | Calcular taxas de maquininha, data prevista D+N em dias úteis, gravar snapshot contábil e computar rateio da taxa sobre comissão (`gross`, `split`, `deducted`). | RN-09, RN-10 |
| **RF-08** | 🟢 | Disponibilizar PDV Rápido Dual (Express 1-Toque e Lançamento & Baixa Simultânea) com recuperação idempotente e calculadora de cédulas/troco BRL. | RN-11 |
| **RF-09** | 🟢 | Bloquear ações offline financeiras e de estoque real na Fase 1 registrando log explicativo na fila local IndexedDB (`offlineQueue.ts`). | RN-12 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Timeouts de RPC Financeira:** `settlement.ts:5`, `payment.ts:3`, `paymentDecision.ts:3` e `comandaAdminAdjust.ts:9` impõem timeout explícito de `30.000 ms` (`30s`) por chamada RPC via `Promise.race`.
- 🟢 **Isolamento Multi-Tenant:** todas as operações em repositórios de comanda/itens/participantes, RPCs financeiras (`p_tenant_id`), `admin_adjust_comanda_audit` e fila offline IndexedDB (`tenant_id`) carregam o identificador do tenant explicitamente.
- 🟢 **Idempotência Transacional:** criação/sync de comanda usa `insertWithIdempotency`, liquidações usam `p_idempotency_key` (`finance-settle-${comandaId}-${idempotencyKey}` / `comanda-payment-...`), e o evento de outbox D7 fixa `idempotencyKey: "${eventId}_create_commission_record"`.
- 🟢 **Integridade Contábil e Prevenção de Silent-Bypass:** cálculo monetário arredondado a centavos (`roundCents` / `Math.round(x * 100) / 100`), tolerância estrita `±0,05` BRL no checkout, e bloqueio expresso caso o backend não reconheça `p_audit_pin` enviado (`settlement.ts:180-188`).
- 🟡 **Consistência Eventual de Pós-Passos Não-Bloqueantes:** gravação de snapshot de maquininha (`checkout.ts:704-716`, `payment.ts:111-128`), inserção de `service_execution_participants` (`checkout.ts:594-605`) e dedução de créditos pós-settlement (`checkout.ts:762-776`) registram falhas em log sem reverter a comanda liquidada — exige reconciliação ou monitoramento operacional.
- 🔴 **Desempenho e Usabilidade de Balcão (UI/Atalhos):** tempos de renderização e atalhos de teclado (`src/hooks/useCheckoutShortcuts.ts`, `pages/Checkout.tsx`) não foram auditados diretamente nesta unit.

---

## 6. Critérios de Aceitação

### Cenário 1: Rejeição por divergência matemática SEC-02 (🟢)
```gherkin
Dado um FinishRequest padrão ("isLegacyClubSettlement = false", "shouldSettleZeroWithAudit = false")
Quando a diferença absoluta entre "total" e "Math.max(0, itemsSum - discountValue - voucherDiscount)" excede "0.05" BRL
Então "validateFinishRequest" retorna erro de total inconsistente
E "finish" lança "CheckoutError" com código "VALIDATION_ERROR" antes de tocar o banco
```

### Cenário 2: Guarda de concorrência em comanda bloqueada ou fechada (🟢)
```gherkin
Dado uma comanda existente com status "blocked", "paid", "closed" ou "billed"
Quando "syncComanda" aciona "verifyComandaOpenStatus" antes de atualizar ou liquidar
Então o serviço lança "CheckoutError" descrevendo o estado impeditivo
E nenhuma alteração é persistida na comanda ou nos seus itens
```

### Cenário 3: Fechamento zero por cortesia sem PIN gerencial válido (🟢)
```gherkin
Dado um checkout com "paymentStatus = 'paid'", "total = 0" e "zeroCloseOrigin = 'house_courtesy'"
Quando o operador informa motivo válido mas "zeroClosePin" possui menos de 6 ou mais de 8 dígitos numéricos
Então "validateFinishRequest" e "closeZeroAmountComanda" rejeitam a operação
E nenhuma RPC de fechamento zero é invocada
```

### Cenário 4: Rateio de taxa de maquininha por política `'split'` vs `'gross'` (🟢)
```gherkin
Dado uma venda bruta de R$ 100,00 com taxa total apurada de R$ 4,00 e comissão de 50% (R$ 50,00)
Quando "calculateCardFeeSplit" avalia política "split"
Então "barberFeeDeduction" resulta R$ 2,00, "shopFeeAbsorption" resulta R$ 2,00 e "netCommission" resulta R$ 48,00
E quando avalia política "gross"
Então "barberFeeDeduction" resulta R$ 0,00, "isFeeExempt" é true e "exemptValue" é R$ 2,00
```

### Cenário 5: Bloqueio de ação financeira offline na Fase 1 (🟢)
```gherkin
Dado uma chamada para "enqueueOfflineAction" com "actionType" contendo "payment" ou "comanda_close"
Quando "isOfflineActionBlockedForPhaseOne" avalia o padrão da ação
Então o item é salvo no IndexedDB com "status = 'blocked'" e mensagem explicativa da Fase 1
E é registrado log de nível "warning" em "syncLogs"
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-01, RF-02, RF-03, RF-04 | **Must** | Motor transacional central de faturamento, consistência de comanda e disparo D7 de comissão. |
| RF-05, RF-06 | **Must** | Auditabilidade obrigatória em baixas zeradas, parciais/split, fiado e estornos imutáveis. |
| RF-07 | **Must** | Exatidão no cálculo de recebíveis e retenção/transparência das taxas com o profissional (`ADR-036`). |
| RF-08, RF-09 | **Should** | Produtividade operacional do balcão (PDV Rápido e troco) e guarda de segurança offline na Fase 1. |
| UI Checkout/Comandas, `gatewayClient.ts` e corpos SQL | **Could** / 🔴 | Frentes detalhadas nas sub-units `checkout-split-pagamento/` e `pdv-rapido-dual/` ou auditoria de lacunas. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `application/checkout.ts` | `CheckoutApplicationServiceImpl` (`validateFinishRequest` `195-288`, `prepareComandaData` `293-335`, `verifyComandaOpenStatus` `340-366`, `syncComanda` `372-421`, `syncItemsWithCompensation` `426-548`, `syncParticipants` `553-606`, `settleComanda` `615-726`, `closeZeroAmount` `731-752`, `deductChefClubCredits` `757-777`, `finish` `793-860`) | 🟢 |
| `application/checkout/flags.ts` | `computeCheckoutFlags` (`34-69`) e interfaces `CheckoutFlagsParams` / `CheckoutFlags` | 🟢 |
| `src/lib/finance/settlement.ts` | `KNOWN_SETTLEMENT_BUSINESS_ERRORS` (`7-14`), `settleCheckoutComandaAndEnqueue` (`129-245`), `settleCheckoutComanda` (`249-318`), `markComandaAsFiado` (`332-359`), `settleComandaSplit` (`365-438`) | 🟢 |
| `src/lib/finance/zeroClose.ts` | `isManagerLikeRole` (`69-73`), `buildZeroCloseAuditNote` (`75-91`), `closeZeroAmountComanda` (`93-171`) | 🟢 |
| `src/lib/finance/payment.ts` | `ComandaPaymentType` (`24`), `registerComandaPayment` (`54-141`), `getComandaPaymentSummary` (`168-200`; linhas `201-208` não lidas) | 🟢 (1-200) / 🔴 (201-208) |
| `src/lib/finance/paymentDecision.ts` | `reverseComandaPayment` (`43-93`), `checkComandaHasValidPayments` (`111-140`) | 🟢 |
| `src/lib/finance/comandaAdminAdjust.ts` | `normalizeAdminAdjustDateToIso` (`74-99`), `adminAdjustComandaAudit` (`101-160`; linhas `161-194` não lidas) | 🟢 (1-160) / 🔴 (161-194) |
| `domain/paymentTerminal/calculateFee.ts` | `addBusinessDays` (`24-44`), `findMatchingRate` (`49-68`), `calculateTerminalFee` (`73-110`) | 🟢 |
| `domain/paymentTerminal/cardFeeSplitEngine.ts` | `EXEMPTION_BADGE_TEXT` (`43`), `resolveCardFeePolicyForStaff` (`49-64`), `calculateCardFeeSplit` (`69-160`) | 🟢 |
| `src/utils/checkoutQuickPay.ts` | `COMMON_BRL_BANKNOTES` (`17`), `generateCashSuggestions` (`26-62`), `calculateCashChange` (`70-106`), `formatBrlCurrency` (`111-116`) | 🟢 |
| `src/lib/offline/offlineQueue.ts` | `BLOCKED_ACTION_PATTERNS` (`11-25`), `isOfflineActionBlockedForPhaseOne` (`35-38`), `enqueueOfflineAction` (`49-91`), `listOfflineQueueItems` / `listOfflineSyncLogs` (`93-113`); linhas `121-140` não lidas | 🟢 (1-120) / 🔴 (121-140) |
| `application/checkout/quickPdv.ts` | Tipos e cabeçalho (`1-120`); fluxo detalhado `121-1481` coberto na sub-unit `pdv-rapido-dual/` | 🟢 (1-120) / 🔴 (121-1481 nesta unit) |
| Corpos SQL das RPCs financeiras e camada UI (`pages/*`, `components/checkout/*`, `gatewayClient.ts`) | Contratos de chamada verificados nos clientes TS; implementação SQL aprofundada em `checkout-split-pagamento/` e lacunas UI a auditar | 🟡 (contratos) / 🔴 (SQL e UI) |
