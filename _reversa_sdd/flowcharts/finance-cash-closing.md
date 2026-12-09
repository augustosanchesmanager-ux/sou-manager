# Fluxograma — Módulo `finance-cash-closing`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Fluxo de Abertura, Conferência e Fechamento de Caixa

```mermaid
flowchart TD
    Open["openCashRegister(tenantId, date, userId)"] --> UpsertDraft["Upsert cash_closings (status = 'draft')"]
    UpsertDraft --> LogOpen["Insere cash_closing_events ('opening')"]

    LoadDay["buildBarberSummaries + computeDaySummary"] --> Segregate["Separa paidAmount (totalReceived) vs pendingAmount (fiado retido)"]
    Segregate --> Totals["calculateTotals(): saldoAtual + suprimentos - sangrias = totalExpected"]

    BarberClose["closeBarberCash(barberId, countedCash, expectedCash)"] --> DiffCheck{"|counted - expected| > 0.01?"}
    DiffCheck -->|"Sim"| BarberDisc["barber_closings status = 'discrepancy'"]
    DiffCheck -->|"Não"| BarberOk["barber_closings status = 'closed'"]
    BarberDisc --> UpdateCount["Atualiza barber_closings_count e grava evento"]
    BarberOk --> UpdateCount

    CloseDay["closeCashRegister(countedCash, extras, totals)"] --> ExtrasCheck{"Há sangrias/suprimentos?"}
    ExtrasCheck -->|"Sim"| BulkTx["transactionRepository.createBulk (source_type = 'cash_closing')"]
    ExtrasCheck -->|"Não"| ConfirmCash
    BulkTx --> ConfirmCash["Upsert cash_closings (status = 'confirmed', total_difference)"]
    ConfirmCash --> LogClose["Grava evento 'closing' + publica CashClosingCompleted"]
```

## 2. Reversão Financeira Auditada e Conciliação Bancária

```mermaid
flowchart TD
    RevReq["reverseFinancialTransaction(originalTransactionId, amount, reason, pin)"] --> RpcRev["RPC finance_reverse_transaction (append-only + valida PIN)"]
    RpcRev -->|"Erro ou success != true"| ErrRev["Throw erro sem alterar saldo"]
    RpcRev -->|"Sucesso"| CheckSource{"originalTx.source_type === 'comanda'?"}
    CheckSource -->|"Sim"| ReadComanda["Lê comanda + comanda_items + participants (select *)"]
    ReadComanda --> CalcOrigComm["Recalcula comissão original proporcional (domain/commission/calculate)"]
    CalcOrigComm --> EmitRev["Publica CheckoutReverted no appEventBus (H2-8)"]
    CheckSource -->|"Não"| DoneRev["Retorna ReverseFinancialTransactionResult"]

    BankFile["parseBankStatementFile(filename, content)"] --> FormatCheck{"Extensão/tags OFX?"}
    FormatCheck -->|"Sim"| ParseOfx["Extrai STMTTRN de débito (FITID ou hash FNV-1a)"]
    FormatCheck -->|"Não"| ParseCsv["Extrai linhas CSV de débito + hash FNV-1a"]
    ParseOfx --> MatchLoop
    ParseCsv --> MatchLoop["matchBankEntriesToPayables (±0,01 BRL e ±3 dias)"]
    MatchLoop -->|"Chave já conciliada"| StAlready["already_reconciled"]
    MatchLoop -->|"Sem candidato"| StUnmatched["unmatched"]
    MatchLoop -->|"Candidatos encontrados"| ScorePick["Ranqueia (dateScore + tokenSimilarity) -> suggested (high/medium)"]
```
