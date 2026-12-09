# Fluxograma — Módulo `comandas-checkout-pdv`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Pipeline Orquestrado de Finalização (`CheckoutApplicationService.finish`)

```mermaid
flowchart TD
    Start["finish(FinishRequest, idempotencyKey)"] --> Validate["validateFinishRequest() + validação matemática (±0,05 BRL)"]
    Validate -->|"Erros"| ErrVal["Throw CheckoutError('VALIDATION_ERROR')"]
    Validate -->|"Válido"| Prep["prepareComandaData() + computeCheckoutFlags()"]
    Prep --> SyncComanda["syncComanda() — verifyComandaOpenStatus()"]
    SyncComanda -->|"blocked ou != open"| ErrConc["Throw CheckoutError (concurrency guard)"]
    SyncComanda -->|"open / criada com idempotency"| SyncItems["syncItemsWithCompensation() (backup -> delete -> insertBatch)"]
    SyncItems -->|"Falha ou contagem != esperada"| Rollback["Restaura backup de itens (ou erro FATAL)"]
    SyncItems -->|"Contagem OK"| SyncPart["syncParticipants() (non-blocking warning)"]
    SyncPart --> BranchSettle{"Tipo de fechamento"}

    BranchSettle -->|"paid padrão (RPC)"| RpcSettle["settleCheckoutComandaAndEnqueue() (comanda + tx + outbox D7)"]
    RpcSettle --> SnapCheck{"Tem terminalSnapshot?"}
    SnapCheck -->|"Sim"| SaveSnap["Atualiza snapshot de taxa/liquidação em comanda_payments (best-effort)"]
    SnapCheck -->|"Não"| CreditsCheck
    SaveSnap --> CreditsCheck

    BranchSettle -->|"zero-close auditado"| ZeroRpc["closeZeroAmountComanda() (PIN + motivo)"]
    ZeroRpc --> CreditsCheck

    BranchSettle -->|"pending / legacy_membership"| CreditsCheck

    CreditsCheck{"shouldDeductMembershipCredits?"} -->|"Sim"| DeductClub["chefClubRpcRepository.deductCredits()"]
    CreditsCheck -->|"Não"| EmitBus
    DeductClub --> EmitBus["appEventBus.publish('CheckoutCompleted')"]
    EmitBus --> ReturnRes["Retorna FinishResult (comandaId, paymentStatus)"]
```

## 2. Cálculo de Taxa de Maquininha e Rateio (`cardFeeSplitEngine`)

```mermaid
flowchart TD
    FeeIn["Input: grossAmount, commissionRate, feePercentage, fixedFee, policy"] --> BaseCalc["baseCommission = roundCents(gross * rate / 100); feeAmount = roundCents(min(gross, pct + fixed))"]
    BaseCalc --> ZeroFee{"feeAmount <= 0?"}
    ZeroFee -->|"Sim"| Exempt0["barberFeeDeduction = 0; netCommission = baseCommission; isFeeExempt = true"]
    ZeroFee -->|"Não"| PolicySwitch{"Política efetiva (staff -> tenant -> 'gross')"}
    PolicySwitch -->|"'gross'"| GrossPol["Casa absorve 100%; barberFeeDeduction = 0; exemptValue calculado"]
    PolicySwitch -->|"'split'"| SplitPol["barberFeeDeduction = roundCents(fee * commissionRate / 100); shop absorve restante"]
    PolicySwitch -->|"'deducted'"| DedPol["barberFeeDeduction = roundCents(min(baseCommission, feeAmount))"]
```
