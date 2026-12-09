# Fluxograma — Módulo `clients-crm-club-loyalty`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Elegibilidade de Créditos do Club dos Chefes (Titular + Dependente)

```mermaid
flowchart TD
    InCheck["checkClientCreditEligibility(tenantId, clientId, comandaItems)"] --> OwnSub["Busca assinatura active de clientId"]
    OwnSub --> HasOwn{"Assinatura própria encontrada?"}
    HasOwn -->|"Sim"| ReadCredits
    HasOwn -->|"Não"| CheckParent["Lê clients.parent_client_id"]
    CheckParent --> HasParent{"Tem responsável?"}
    HasParent -->|"Não"| NotMember["isClubMember = false"]
    HasParent -->|"Sim"| ParentSub["Busca assinatura active do titular (isInheritedFromParent = true)"]
    ParentSub -->|"Não encontrada"| NotMember
    ParentSub -->|"Encontrada"| ReadCredits["Lê customer_credits (available_credits, service_balance_map)"]

    ReadCredits --> CheckItems{"Comanda possui produtos físicos?"}
    CheckItems -->|"Sim"| NotCovered["isFullyCoveredByCredits = false (produtos fora da cobertura)"]
    CheckItems -->|"Não"| CheckAvail{"totalAvailable >= qtd serviços?"}
    CheckAvail -->|"Não"| NotCovered
    CheckAvail -->|"Sim"| CheckMap{"service_balance_map por serviço?"}
    CheckMap -->|"Vazio (crédito geral)"| Covered["isFullyCoveredByCredits = true"]
    CheckMap -->|"Com mapa por serviço"| CheckEach{"Cada serviço tem saldo available >= quantity?"}
    CheckEach -->|"Sim"| Covered
    CheckEach -->|"Não"| NotCovered
```

## 2. Carteira do Cliente (`validateChargeToAccount`) e Régua Smart Return / RFM

```mermaid
flowchart TD
    WalletIn["validateChargeToAccount(wallet, amountToCharge)"] --> CalcLimit["availableLimit = balance + credit_limit"]
    CalcLimit --> Prepaid{"balance >= amountToCharge?"}
    Prepaid -->|"Sim"| AllowPrepaid["allowed = true (saldo pré-pago)"]
    Prepaid -->|"Não"| HasCreditLimit{"credit_limit > 0 e availableLimit >= amount?"}
    HasCreditLimit -->|"Sim"| AllowFiado["allowed = true (fiado dentro do limite)"]
    HasCreditLimit -->|"Não"| DenyCharge["allowed = false (sem limite ou insuficiente)"]

    SmartIn["SmartReturn: dias desde última visita + visitas + gasto"] --> InactRule{"Faixa de dias"}
    InactRule -->|"< 20d"| StUp["up_to_date (No Prazo)"]
    InactRule -->|"20..35d"| StAtt["attention (Janela de Retorno)"]
    InactRule -->|"36..60d"| StRisk["risk (Em Risco)"]
    InactRule -->|"> 60d"| StInact["inactive (Inativo)"]
```
