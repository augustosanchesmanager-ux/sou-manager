# Design — Módulo Clientes, CRM, Clube dos Chefes e Fidelidade (`clientes-crm-clube-fidelidade`)

> **Módulo:** 6 — `clients-crm-club-loyalty` (Módulo Pai — Unidade `16/36`)
> **Subunidades Filhas:** `clube-dos-chefes-assinaturas/` · `carteira-vouchers-retorno-inteligente/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Arquitetura do Módulo e Topologia de Componentes (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    UI["Pages: Clients / ClientAccount / ChefClub* / Promotions / SmartReturn"] --> ClientRepo["domain/client/repository.ts (CRM e Familia)"]
    UI --> AppChef["application/chefClub/ (operations, credits, receivables, subscriptions)"]
    UI --> DomWallet["domain/clientWallet/ (walletEngine + walletRepository)"]
    UI --> ModVoucher["src/lib/vouchers/index.ts + domain/promotion/repository.ts"]
    UI --> ModSmart["src/modules/smartReturn/smartReturnService.ts"]

    AppChef --> DomChef["domain/chefClub/ (clientCreditCheck, credits, cycle, recurringSchedule)"]
    DomChef --> ClientRepo
    AppChef --> EventBus["appEventBus (SubscriptionCreated/Cancelled, CreditsDeducted)"]

    ClientRepo --> DB_Clients[("clients + triggers parent_dependent")]
    DomChef --> DB_Club[("customer_plans / subscriptions / credits / receivables")]
    AppChef --> DB_Club
    DomWallet --> DB_Wallet[("client_wallets + client_wallet_transactions")]
    ModVoucher --> DB_Vouch[("customer_vouchers / promotions")]
    ModSmart --> DB_Clients
    ModSmart --> DB_Club
```

---

## 2. Fluxo Familiar, Herança de Telefone e Créditos do Clube (`🟢 CONFIRMADO`)

A relação familiar (`parent_client_id`) foi projetada como árvore estritamente rasa (máximo **1 nível**: Titular → Dependentes) validada simultaneamente na camada de domínio (`domain/client/repository.ts:243-369`) e por triggers no PostgreSQL (`20261119190000:49-198`):

```mermaid
flowchart TD
    In["checkClientCreditEligibility(tenantId, clientId, comandaItems)"] --> OwnSub["Busca customer_subscriptions active de clientId"]
    OwnSub --> HasOwn{"Assinatura propria encontrada?"}
    HasOwn -->|"Sim"| ReadCredits
    HasOwn -->|"Nao"| ReadParent["Consulta clients.parent_client_id"]
    ReadParent --> HasParent{"Tem titular?"}
    HasParent -->|"Nao"| OutNotMember["isClubMember = false"]
    HasParent -->|"Sim"| ParentSub["Busca assinatura active do titular (isInheritedFromParent = true)"]
    ParentSub -->|"Nao encontrada"| OutNotMember
    ParentSub -->|"Encontrada"| ReadCredits["Consulta customer_credits (available_credits, service_balance_map)"]

    ReadCredits --> HasProd{"Comanda tem product_id?"}
    HasProd -->|"Sim"| OutNotCov["isFullyCoveredByCredits = false (produto fora do Clube)"]
    HasProd -->|"Nao"| HasSvc{"Possui servicos e totalAvailable >= qtd?"}
    HasSvc -->|"Nao"| OutNotCov
    HasSvc -->|"Sim"| HasMap{"serviceBalances.length > 0?"}
    HasMap -->|"Nao (credito geral)"| OutCov["isFullyCoveredByCredits = true"]
    HasMap -->|"Sim"| CheckMap["Valida available >= qty por service_id (ACH-CCF-002)"]
    CheckMap -->|"Todos cobertos"| OutCov
    CheckMap -->|"Saldo insuficiente"| OutNotCov
```

---

## 3. Fluxo de Carteira (Pré-Pago + Fiado) e Smart Return / RFM (`🟢 CONFIRMADO`)

```mermaid
flowchart LR
    subgraph Wallet["Carteira do Cliente (walletEngine.ts)"]
        WIn["validateChargeToAccount(wallet, amountToCharge)"] --> WLim["availableLimit = balance + credit_limit"]
        WLim --> WPre{"balance >= amountToCharge?"}
        WPre -->|"Sim"| WOkPre["allowed = true (saldo pre-pago)"]
        WPre -->|"Nao"| WCred{"credit_limit > 0 e availableLimit >= amount?"}
        WCred -->|"Sim"| WOkFiado["allowed = true (fiado autorizado)"]
        WCred -->|"Nao"| WDeny["allowed = false"]
    end

    subgraph RFM["Smart Return & Matriz RFM (smartReturnService.ts)"]
        SIn["Cliente (daysSinceLastVisit, visits, spent)"] --> SInact{"Faixa de inatividade"}
        SInact -->|"< 20d"| S1["up_to_date"]
        SInact -->|"20..35d"| S2["attention"]
        SInact -->|"36..60d"| S3["risk"]
        SInact -->|"> 60d"| S4["inactive"]

        SIn --> SRfm{"Regras RFM"}
        SRfm -->|"visits >= 4 & spent >= 200 & days <= 35"| R1["champion"]
        SRfm -->|"visits >= 4 & spent >= 200 & days > 35"| R2["at_risk (VIP em Risco)"]
        SRfm -->|"visits >= 2 & days <= 35"| R3["loyal"]
        SRfm -->|"visits <= 2 & days <= 20"| R4["promising"]
        SRfm -->|"days > 60"| R5["hibernating"]
    end
```

---

## 4. Fluxo de Cancelamento Auditado de Assinatura e Recebíveis (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Gestor as "Gestor"
    participant App as "application/chefClub/operations.ts"
    participant RPC as "chefClubRpcRepository / PostgreSQL"
    participant Bus as "appEventBus (Outbox D8)"

    Gestor->>App: "cancelSubscriptionWithReceivables(subscriptionId, cancelReceivables, reason)"
    App->>RPC: "RPC cancel_subscription_with_receivables"
    RPC->>RPC: "Cancela assinatura e recebiveis abertos gravando receivable_cancel_audit"
    RPC-->>App: "{ subscription_cancelled, receivables_cancelled }"
    alt "subscription_cancelled == true"
        App->>Bus: "publish(SubscriptionCancelledEvent)"
    end
```

---

## 5. Modelo de Dados, Constraints e Triggers (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Tabela / Artefato | Chaves, Índices e Constraints Críticas | Mecanismo / Segurança | Confiança |
|---|---|---|---|
| `clients` (`20261119190000`) | `parent_client_id → clients(id) ON DELETE SET NULL`; `clients_parent_not_self_chk`; `clients_tenant_parent_client_idx`; `clients_tenant_canon_phone_uidx` | Triggers `trg_clients_guard_and_sync_dependent` (isolamento tenant + 1 nível + sync telefone) e `trg_clients_propagate_parent_phone`. | 🟢 CONFIRMADO |
| `client_wallets` (`20261110195000:35-65`) | `client_wallets_tenant_client_unique (tenant_id, client_id)`; `credit_limit >= 0` | RLS `FOR ALL TO authenticated` isolado por `tenant_id` / superadmin; cache stale + write não atômico no client (`ACH-CCF-001`). | 🟢 CONFIRMADO |
| `client_wallet_transactions` (`20261110195000:67-105`) | `type IN ('credit_deposit','debit_comanda','payment_settlement','adjustment')`; `amount >= 0`; `idx_client_wallet_transactions_tenant_client_created` | Append-only no RLS: apenas policies `SELECT` e `INSERT` concedidas a `authenticated`. | 🟢 CONFIRMADO |
| `customer_plans`, `customer_subscriptions`, `customer_credits`, `customer_subscription_receivables` | Status `active`/`past_due`/`canceled`/`paused`; recebíveis `pending`/`paid`/`overdue`/`cancelled`/`refunded`; `receivable_cancel_audit` | `ensure_club_receivable_for_cycle` (`20261114230000:73-140`) bloqueia geração para `canceled`; checar migrations anteriores para DDL base (`🔴 LACUNA`). | 🟢 / 🔴 |
| `customer_vouchers` (`src/lib/vouchers/index.ts`) & `promotions` | Status `'available' \| 'used' \| 'cancelled'`; `discount_bearer`; `max_uses`; `used_count` | `vouchers/index.ts` com fallback gracioso para tabela ausente; bugs em `max_uses > 1` e `customer_id` (`ACH-CCF-004`). | 🟢 CONFIRMADO |
| `comandas` (fiado explícito, `20261110195000:20-29, 110-180`) | `is_fiado`, `fiado_marked_at`, `fiado_due_date`, índice `idx_comandas_fiado_open` | RPC `mark_comanda_as_fiado` com `pg_advisory_xact_lock`, `FOR UPDATE` e exigência de `client_id IS NOT NULL`. | 🟢 CONFIRMADO |

---

## 6. Integrações Cross-Module (`🟢 CONFIRMADO`)

| Módulo Acoplado | Ponto de Integração | Comportamento |
|---|---|---|
| **Módulo 1 (`autenticacao-acesso-tenant`)** | `ModuleRoute(chef_club)`, `FeatureRoute`, `role_permissions` | Bloqueia `/chef-club-*` no plano `free` e na vertical `estetica`; aplica `clients.block_clients` e `clients.view_own_history`. |
| **Módulo 2 (`agenda-agendamento-publico`)** | `appointments`, `ScheduleBlock`, URL `/#/agendar/:slug` | Portal público faz lookup/unificação de cliente e herança de dependente (`20261112..20261121`); agenda fixa recorrente verifica `ScheduleBlock`; Smart Return linka agendamento público. |
| **Módulo 3 (`comandas-checkout-pdv`)** | `checkClientCreditEligibility`, `settleComandaWithClubCredits`, `validateChargeToAccount`, `validateVoucherByCode`, `mark_comanda_as_fiado` | Checkout consome créditos do Clube (`zeroClose`), debita carteira pré-paga/fiado, aplica cupom e marca fiado em comanda aberta. |
| **Módulo 4 (`financeiro-fechamento-caixa`)** | Fiado (`is_fiado`) e baixas de recebíveis do Clube | Recebíveis pagos e quitação de fiado alimentam entradas financeiras em caixa (`transactions`); fiado em aberto não entra como recebido no fechamento do dia. |
| **Módulo 5 (`comissoes-folha-metas`)** | `unit_price = 0` / `membership_credit_effect` em `resolveFinancialBase` | Créditos do Club dos Chefes zeram `receivedValue` (`FIX-001`) para não gerar comissão indevida (`ACH-CFM-004`). |

---

## 7. Decomposição em Subunidades (`🟢 CONFIRMADO`)

| Subunidade | Escopo Detalhado |
|---|---|
| **`clube-dos-chefes-assinaturas/` (`17/36`)** | Planos, assinaturas, elegibilidade titular/dependente, normalização de créditos (`credits.ts`), ciclos e recebíveis (`20261114230000`, `20260903000002`, etc.), horários fixos recorrentes (`ADR-038`), `application/chefClub/*`, eventos de domínio e telas `ChefClub*`. |
| **`carteira-vouchers-retorno-inteligente/` (`18/36`)** | `clientWallet` (`walletEngine`, `walletRepository`, `20261110195000`), `customer_vouchers` (`src/lib/vouchers/index.ts`, migrations `20260520*`, `20261026060000`), `promotions`, `smartReturnService.ts`, CRM/dependentes (`domain/client/` completo) e páginas `Clients`, `ClientAccount`, `Promotions`, `SmartReturn`. |

---

## 8. Matriz de Riscos e Remediação (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Achado | Risco | Mitigação Recomendada | Gate |
|---|---|---|---|
| `ACH-CCF-001` (`ClientWalletRepository`) | Cache em memória serve saldo stale entre abas/sessões; `recordTransaction` não-atômico causa lost update. | Desativar cache em memória quando `isDemoOrTestMode() === false` e encapsular débito/crédito/saldo em RPC transacional `FOR UPDATE`. | PO + Migration para RPC |
| `ACH-CCF-002` (`clientCreditCheck.ts`) | Comanda com 2 linhas do mesmo serviço pode aprovar cobertura sem saldo real. | Agregar `quantity` por `service_id` antes de comparar com `entry.available` e validar ciclo/recebível vigente. | Correção isolada |
| `ACH-CCF-003` (`application/chefClub/credits.ts`) | `resolveSubscription` ignora dependentes (`parent_client_id`) e aceita recebível pago antigo. | Alinhar com fallback de titular e filtrar recebível do ciclo atual. | Correção isolada |
| `ACH-CCF-004` (`vouchers/index.ts`) | Vouchers `max_uses > 1` queimam no 1º uso; omissão de `customerId` ignora exclusividade; `fechar_comanda` legado exposto. | Incrementar `used_count` e só marcar `'used'` ao atingir `max_uses`; exigir validação de `customer_id`; depreciar `fecharComandaViaRpc`. | Correção isolada / PO p/ RPC |
| `ACH-CCF-005` & `ACH-CCF-006` (`SmartReturn` / `ClientRepo` / `Receivables`) | Contagem RFM distorcida (`Math.max(1)`), query `.or()` não escapada e fuso local sem `-03:00`. | Somar visitas distintas de agendamentos + comandas avulsas, preservar `0` visitas, incluir dependentes no Clube, escapar `.or()` e fixar `-03:00`. | Correção isolada |
