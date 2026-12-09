# Design Técnico — PDV Rápido Dual (`pdv-rapido-dual`)

> **Módulo:** [comandas-checkout-pdv](../design.md)
> **Unit:** `9/36` (Sub-unit `2/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Foco técnico:** Orquestração Express 1-Toque e Lançamento & Baixa Simultânea, recuperação de estado parcial (`QuickRegisterRecoveryState`), integração `useQuickPdv` e utilitários BRL.

---

## 1. Interface e Contratos

### 1.1 Tipos e Pontos de Entrada (`application/checkout/quickPdv.ts:59-220`) — `🟢 CONFIRMADO`
- **`QuickPayMethod`**: `'pix' | 'debit' | 'credit' | 'cash' | 'club_credit' | 'fiado'` (`QUICK_PAYMENT_LABELS` mapeia nomes em pt-BR).
- **`settleExistingComandaQuick(input: SettleExistingComandaQuickInput): Promise<SettleExistingComandaQuickResult>`** (`812-964`): aceita comanda pré-carregada, `addedItems?`, `paymentMethod`, `terminals?`, `auditPin?`, `idempotencyKey?`.
- **`quickRegisterAndSettle(input: QuickRegisterAndSettleInput): Promise<QuickRegisterAndSettleResult>`** (`968-1481`): aceita `staffId`, `clientId?`/`inlineNewClient?`, `competenceDate`, `optionalTime?`, `items[]`, `paymentMethod`, `discountValue?`/`discountBearer?`/`discountReasonNote?`, `voucherId?`/`voucherCode?`/`voucherDiscount?`, `terminals?`, `auditPin?`, `notes?`, `resumeState?`.
- **`QuickPdvPartialFailureError`** (`190-199`): estende `CheckoutError` com `code = 'PARTIAL_SETTLEMENT_FAILURE'` e `recovery: QuickRegisterRecoveryState`.
- **Helpers puros e de contexto:**
  - `canRoleUseRetroactiveCompetence`, `canRoleSelectOtherStaff`, `isBarberOnlyRole` (`226-250`)
  - `calculateQuickPdvTotals(rawGross, rawManualDiscount?, rawVoucherDiscount?)` (`260-281`)
  - `normalizeDurationHours(rawDuration?)` (`283-289`)
  - `buildQuickPdvCompetenceIso(dateStr, timeStr?, now?)` (`297-332`)
  - `buildDefaultTerminalSnapshot(terminals, paymentMethod, amount, paymentDateIso)` (`339-386`)
  - `checkClosedCashForDate`, `checkQuickPdvContext`, `validateManagerAuditPin`, `findOpenComandaForAppointment` (`390-588`)

### 1.2 Hook React (`hooks/checkout/useQuickPdv.ts:42-301`) — `🟢 CONFIRMADO`
- **Estado exposto:** `terminals`, `defaultTerminal`, `creditEligibility`, `checkingCredits`, `walletValidation`, `isClosedCashDay`, `checkingClosedCash`, `submitting`, `error`, `pendingRecovery`, `sessionCount`, `sessionTotal`, `canUseRetroactive`, `canSelectStaff`, `isBarberRestricted`.
- **Ações expostas:** `refreshContext`, `checkDateClosedCash`, `validatePin`, `settleExisting`, `markComandaAsFiado`, `registerAndSettle`, `clearPendingRecovery`, `resetSession`, `hydrateComandaFromAppointment`.

### 1.3 Utilitários em Dinheiro (`src/utils/checkoutQuickPay.ts:8-116`) — `🟢 CONFIRMADO`
- **`generateCashSuggestions(total: number): number[]`**: exato + até 3 valores superiores (`[10, 20, 50, 100, 200]` + múltiplos de 10/20/50/100).
- **`calculateCashChange(total: number, tendered: number): ChangeCalculationResult`**: devolve `{ total, tendered, change, remaining, isSufficient, status: 'exact' | 'over' | 'under' }`.

---

## 2. Fluxo Principal

### 2.1 Pipeline do Modal B (`quickRegisterAndSettle`) com Recuperação Idempotente (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    Start["useQuickPdv.registerAndSettle(input, pendingRecovery)"] --> Guard["0. Validar RBAC, competência ADR-039 e caixa confirmado (+ PIN)"]
    Guard -->|"Violacao"| ErrRBAC["Throw CheckoutError (FORBIDDEN / VALIDATION_ERROR / PIN_*)"]
    Guard -->|"OK"| ClientStep["1. Resolver cliente (resumeState / clientId / clientRepository.create inline)"]
    ClientStep --> AptCheck{"Ja tem comandaId ou nao ha servico?"}
    AptCheck -->|"Nao (1o servico)"| CreateApt["2. appointmentApplicationService.createAppointment (isOverbooked = true)"]
    AptCheck -->|"Sim / so produtos"| SettleTry["3. Iniciar bloco try de liquidacao"]
    CreateApt --> SettleTry

    SettleTry --> PaySwitch{"paymentMethod?"}
    PaySwitch -->|"club_credit"| ClubPath["syncComanda (se sem ID) + syncItems + settleComandaWithClubCredits"]
    PaySwitch -->|"fiado"| FiadoPath["syncComanda (se sem ID) + syncItems + settleWithFiado (PIN + wallet debit)"]
    PaySwitch -->|"pix / debit / credit / cash"| FinishPath["checkoutApplicationService.finish (paid ou house_courtesy PIN se netTotal <= 0)"]

    ClubPath --> OkClear
    FiadoPath --> OkClear
    FinishPath --> OkClear["Sucesso: voucher + fiscal async + limpa pendingRecovery + incrementa sessao"]

    SettleTry -->|"Excecao com appointmentId ou comandaId"| CatchPartial["Throw QuickPdvPartialFailureError (guarda recovery state)"]
    CatchPartial --> HookSave["useQuickPdv captura e salva pendingRecovery para retentativa idempotente"]
```

---

## 3. Fluxos Alternativos

- 🟢 **Modal A — Express 1-Toque (`settleExistingComandaQuick:812-964`)**: recebe comanda já existente (frequentemente hidratada por `findOpenComandaForAppointment`), reconstrói itens e desconto original em `resolveCanonicalExistingCart`, anexa `addedItems` opcionais e executa `'club_credit'`, `'fiado'` ou liquidação paga padrão via `checkoutApplicationService.finish` (`settlementSource: 'quick_pdv_express'`).
- 🟢 **Venda exclusiva de produtos no Modal B (`quickPdv.ts:1164,1196,1277,1401`)**: quando `items` contém apenas produtos (`!primaryServiceEntry`), nenhum agendamento é criado (`appointmentId = null`), seguindo direto para `syncComanda` / `finish` criando apenas a comanda avulsa de balcão.
- 🟢 **Fechamento líquido `R$ 0,00` fora de `club_credit` (`quickPdv.ts:1131-1154,1381-1424`)**: quando `voucherDiscount` ou `manualDiscount` zera `netTotal`, o sistema restringe a operação a papel gerencial com PIN (`zeroCloseOrigin: 'house_courtesy'`) e cria auditoria automática de desconto (`discountAuditDraft`).

---

## 4. Dependências

| Camada / Serviço | Símbolos Consumidos | Finalidade |
|---|---|---|
| **Checkout & Agenda** | `checkoutApplicationService`, `appointmentApplicationService` | Criação `isOverbooked` (`M2`) e liquidação canônica (`M3`). |
| **Repositórios de Domínio** | `comandaRepository`, `comandaItemRepository`, `comandaSettlementRepository`, `clientRepository`, `cashClosingRepository`, `clientWalletRepository` | Persistência, verificação de caixa confirmado e débito em carteira (`fiado`). |
| **Clube, Maquininha & Fiscal** | `checkClientCreditEligibility`, `settleComandaWithClubCredits`, `calculateTerminalFee`, `findMatchingRate`, `triggerAsyncFiscalEmission` | Elegibilidade/consumo de créditos, taxa `ADR-036` e NF assíncrona. |
| **Competência, Vouchers & Audit** | `competenceDateToIso`, `isValidCompetenceDate`, `isAuditPinFormatValid`, `isManagerLikeRole`, `markCustomerVoucherUsed`, `fetchPaymentTerminalsByTenant` | Regras temporais `ADR-039`, consumo de voucher e lista de terminais. |

---

## 5. Decisões de Design Identificadas

- 🟢 **Reaproveitamento Integral do Motor Canônico (`ADR-059` / `ADR-060`)**: ao delegar para `checkoutApplicationService.finish` e `appointmentApplicationService.createAppointment`, o PDV Rápido herda automaticamente outbox D7 (`CheckoutCompleted`), snapshot contábil `ADR-036` e compensação de itens, evitando duplicar lógica financeira.
- 🟢 **Competência de Meio-Dia Local (`ADR-039`)**: datas anteriores sem horário explícito assumem `12:00` local para blindar o fechamento contra deslocamento de fuso UTC ao gravar no PostgreSQL.
- 🟢 **Recuperação Semântica por Chave de Idempotência**: `QuickPdvPartialFailureError` preserva exatamente `appointmentId`, `comandaId` e `idempotencyKey` no estado React de `useQuickPdv` permitindo retentativa segura em caso de falha na última etapa.

---

## 6. Estado Interno

- 🟢 **`useQuickPdv` (React Hook)**: gerencia estados de rede (`submitting`, `checkingCredits`, `checkingClosedCash`, `error`), contexto carregado (`terminals`, `creditEligibility`, `walletValidation`, `isClosedCashDay`), estado de retomada (`pendingRecovery`) e contadores da sessão atual (`sessionCount`, `sessionTotal`).
- 🟢 **`quickPdv.ts`**: módulo totalmente *stateless*; todo estado intermediário reside em variáveis locais da chamada assíncrona.

---

## 7. Observabilidade

- 🟢 **Telemetria de Sessão (`useQuickPdv:59-60,228-229`)**: incrementa `sessionCount` e soma `sessionTotal` em cada operação bem-sucedida de `registerAndSettle`.
- 🟢 **Avisos de Falha Não-Bloqueante**: console warn com prefixo `[quickPdv]` caso `markCustomerVoucherUsed` falhe após liquidação (`quickPdv.ts:1352,1436`).
- 🟢 **Identificadores de Rastreio**: `settlementSource` distingue `'quick_pdv_express'` (Modal A) de `'quick_pdv_batch'` (Modal B) nas transações e auditorias.

---

## 8. Riscos e Lacunas

- 🟡 **Risco Crítico 1 — Fallback *fail-open* em `validateManagerAuditPin` (`quickPdv.ts:459-470`)**: caso a RPC `validate_audit_pin` devolva erro contendo `'function'`, `'cache'` ou `'does not exist'`, a condição `if (pin !== '123456' && pin.length < 6)` nunca é verdadeira (pois a linha `444` já exigiu `6–8` dígitos), retornando `{ valid: true }` para **qualquer** PIN de 6 a 8 dígitos mesmo em produção.
- 🟡 **Risco 2 — `skipCreditCheck` bloqueia também `walletValidation` (`hooks/checkout/useQuickPdv.ts:127-138`)**: quando `refreshContext` recebe `skipCreditCheck = true`, passa `clientId: null` para `checkQuickPdvContext`, o que anula a busca da carteira do cliente (`clientWalletRepository.getWallet`) usada na validação de limites.
- 🟡 **Risco 3 — Falta de `verifyComandaOpenStatus` no Express (`quickPdv.ts:840-898`)**: nos caminhos `'club_credit'` e `'fiado'` de `settleExistingComandaQuick`, quando `addedItems.length > 0`, `comandaRepository.update` e `syncItemsWithCompensation` rodam sem verificar se a comanda continua `'open'` (ao contrário do caminho pago que passa por `checkoutApplicationService.finish`).
- 🟡 **Risco 4 — Lacunas parciais no Modal B (`quickPdv.ts:1164-1273`)**:
  - Se houver múltiplos serviços no carrinho, apenas `primaryServiceEntry` (primeiro item `'service'`) é registrado na criação de `appointmentApplicationService.createAppointment` (embora todos os itens entrem depois na comanda? Observação: em `quickPdv.ts:1178-1180`, `createAppointment` cria o agendamento e a comanda inicial com 1 serviço, e nos caminhos `club_credit` (`1231`) e `fiado` (`1329`) e pago (`1426`), `syncItemsWithCompensation` substitui todos os itens do `cart`!).
  - Se o Passo 1 criar um cliente inline (`clientRepository.create`) e o Passo 2 (`createAppointment`) falhar antes de existir `appointmentId`/`comandaId`, `QuickPdvPartialFailureError` **não** é lançado (`1464` testa apenas `if (comandaId || appointmentId)`), podendo criar cliente duplicado na próxima tentativa.
  - O caminho `'club_credit'` do Modal B (`1195-1274`) não chama `markCustomerVoucherUsed` caso `voucherId` tenha sido enviado em conjunto.
- 🟡 **Risco 5 — Limitação a `credit_sight` 1x em `buildDefaultTerminalSnapshot` (`quickPdv.ts:352-367`)**: sempre busca taxa à vista (`1` parcela) no terminal padrão sem selecionar taxa parcelada (`credit_installment`) nem alternar terminal específico por pagamento.
- 🔴 **Lacuna Visual**: arquivos React de modais (`QuickCheckoutModal.tsx`, `QuickRegisterAndSettleModal.tsx`, `QuickCashCalculator.tsx`, `QuickPayPresets.tsx`, `ChairSelfCheckoutModal.tsx`) ainda não foram lidos diretamente nesta etapa.
