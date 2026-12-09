# Fluxograma — Módulo `commissions-payroll-goals`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Pipeline Canônico de Comissão Teórica e Participantes (D8)

```mermaid
flowchart TD
    ItemIn["Item da Comanda + Desconto + paidAmount"] --> Base["resolveFinancialBase(): netValue = max(0, gross - discount)"]
    Base --> PaidCap["receivedValue = min(netValue, paidAmount)"]
    PaidCap --> ZeroCheck{"receivedValue <= 0?"}
    ZeroCheck -->|"Sim"| Reason["detectZeroReason(): clube_do_chefe | desconto_integral | cortesia | comanda_nao_paga"]
    ZeroCheck -->|"Não"| NormPart["normalizeCommissionParticipants(rawParticipants, staffById)"]

    NormPart --> HasRaw{"Participantes salvos?"}
    HasRaw -->|"Não"| Solo["buildSoloParticipant (100% primary se elegível)"]
    HasRaw -->|"Sim"| PartialCheck{"Soma < 0.99?"}
    PartialCheck -->|"Sim"| InferPrimary["buildInferredPrimaryParticipant (só staff comissionável)"]
    PartialCheck -->|"Não"| CalcSplit
    Solo --> CalcSplit
    InferPrimary --> CalcSplit

    CalcSplit["calculateCommissionValue(receivedValue, participant, rate)"] --> Eligible{"isEligibleForCommissionItem(staff, item)?"}
    Eligible -->|"Não"| ZeroComm["comissão = 0"]
    Eligible -->|"Sim"| RatePick{"Produto ou Serviço?"}
    RatePick -->|"Produto"| ProdRate["usa staff.product_commission_rate"]
    RatePick -->|"Serviço"| SvcRate["usa staff.commission_rate"]
    ProdRate --> NormRate["normalizePercentage() (D8)"]
    SvcRate --> NormRate
    NormRate --> FinalComm["commission = round(participantBase * rate)"]
```

## 2. Máquina de Estados de Repasse e Dedução FIFO de Vales (`ADR-030`)

```mermaid
flowchart LR
    Compute["PayoutService.computeSettlement(periodStart, periodEnd)"] --> LoadLedger["Lê comanda_payments + commission_records reconciliados"]
    LoadLedger --> Gross["Soma comissões via roundCents() + sumCents() -> grossCommission"]
    Gross --> LoadAdv["Lê vales pendentes e ordena cronologicamente (issuedAt ASC)"]
    LoadAdv --> FifoLoop{"Vale cabe na margem (gross + bonus)?"}
    FifoLoop -->|"Sim"| Consume["Adiciona em consumedAdvanceIds e reduz margin"]
    Consume --> FifoLoop
    FifoLoop -->|"Não (corte estrito)"| StopFifo["stopped = true; este e subsequentes vão p/ remainingAdvanceIds"]
    StopFifo --> NetOut["netPayout = roundCents(grossCommission - advancesDeducted + bonusesAdded)"]
```

```mermaid
stateDiagram-v2
    [*] --> draft : generateDraft + link_advance_to_settlement
    draft --> approved : approve
    draft --> paid : markAsPaid (requer paymentMethod)
    draft --> cancelled : cancel (desvincula vales -> pending)
    approved --> paid : markAsPaid (requer paymentMethod)
    approved --> cancelled : cancel (desvincula vales -> pending)
    paid --> [*] : Terminal e imutável (ADR-030)
    cancelled --> [*] : Terminal
```
