# Design — Clube dos Chefes: Planos, Assinaturas, Recebíveis e Créditos (`clube-dos-chefes-assinaturas`)

> **Subunidade:** `17/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Arquitetura do Subdomínio e Camada de Aplicação (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    UI["Pages ChefClub* (Plans / Subscriptions / Detail / Receivables)"] --> App_Ops["application/chefClub/operations.ts"]
    UI --> App_Load["application/chefClub/loaders.ts"]
    UI --> App_Rec["application/chefClub/receivables.ts"]
    UI --> App_RecSlot["application/chefClub/recurringSchedule.ts"]

    App_Ops --> App_Sub["application/chefClub/subscriptions.ts"]
    App_Ops --> App_Rec
    App_Ops --> Bus["appEventBus (SubscriptionCreated / Cancelled / CreditsDeducted)"]

    App_Sub --> Dom_Val["domain/chefClub/validation.ts (FSM)"]
    App_Load --> Dom_Cred["domain/chefClub/credits.ts + cycle.ts"]
    App_RecSlot --> Dom_Slot["domain/chefClub/recurringScheduleService.ts (ADR-038)"]

    App_Sub --> Repo_Rpc["ChefClubRpcRepositoryImpl"]
    App_Rec --> Repo_Rpc
    App_Load --> Repos["Plan / Subscription / Credit / CreditTx / Receivable Repos"]
    Dom_Check["domain/chefClub/clientCreditCheck.ts (Checkout / Dependente)"] --> ZeroClose["closeZeroAmountComanda"]

    Repo_Rpc --> DB_RPC["RPCs SECURITY DEFINER (pay, generate, cancel, deduct, create)"]
    Repos --> DB_Tables[("customer_plans / subscriptions / credits / receivables / cancel_audit")]
    DB_RPC --> DB_Tables
    DB_RPC -.->|"Receita mensalidade"| DB_Tx[("transactions")]
```

---

## 2. Máquina de Estados da Assinatura e Recebíveis (`🟢 CONFIRMADO`)

### 2.1 Assinatura (`domain/chefClub/validation.ts:32-63`)

```mermaid
stateDiagram-v2
    [*] --> active : "activatePlan() / create_chef_club_subscription"
    active --> paused : "pauseSubscription()"
    active --> canceled : "cancelSubscription*()"
    past_due --> active : "pay_club_receivable()"
    past_due --> paused : "updateSubscriptionStatus(paused)"
    past_due --> canceled : "cancelSubscription*()"
    paused --> active : "resumeSubscription()"
    paused --> canceled : "cancelSubscription*()"
    canceled --> [*] : "Terminal (isTerminalStatus = true)"
```

### 2.2 Recebível de Assinatura (`domain/chefClub/types.ts:67`, `20261114230000`)

```mermaid
stateDiagram-v2
    [*] --> pending : "ensure_club_receivable_for_cycle (due_date >= hoje)"
    [*] --> overdue : "ensure_club_receivable_for_cycle (due_date < hoje)"
    pending --> overdue : "refresh_club_receivable_statuses (due_date < current_date)"
    pending --> paid : "pay_club_receivable()"
    overdue --> paid : "pay_club_receivable()"
    pending --> cancelled : "cancel_club_receivables / cancel_single_club_receivable (+ audit)"
    overdue --> cancelled : "cancel_club_receivables / cancel_single_club_receivable (+ audit)"
    paid --> refunded : "ReceivableStatus (suporte em tipo; fluxo de estorno 🔴 LACUNA)"
```

---

## 3. Fluxo Transacional de Baixa de Recebível e Renovação de Créditos (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Gestor as "Gestor (ChefClubReceivables)"
    participant App as "application/chefClub/receivables.ts"
    participant Rpc as "ChefClubRpcRepositoryImpl"
    participant PG as "RPC pay_club_receivable"

    Gestor->>App: "settleReceivableWithDetails(receivableId, method, paidAt, notes)"
    App->>Rpc: "payReceivable(...)"
    Rpc->>PG: "pay_club_receivable(p_receivable_id, p_payment_method, p_paid_at, p_notes)"
    PG->>PG: "Valida tenant + tenant_has_feature(receivables)"
    PG->>PG: "SELECT FOR UPDATE receivable (pending/overdue, transaction_id NULL)"
    PG->>PG: "SELECT FOR UPDATE subscription + valida client_id e plan_id"
    Note right of PG: "ACH-CCA-004: nao bloqueia subscription.status == canceled"
    PG->>PG: "build_chef_club_service_balance_map(plan_id)"
    PG->>PG: "INSERT transactions (income, paid)"
    PG->>PG: "UPSERT customer_credits (reseta available = total, used = 0)"
    PG->>PG: "UPDATE receivable SET status = paid, transaction_id"
    PG->>PG: "UPDATE subscription SET active, cycle_start/end (preserva canceled)"
    alt "Assinatura != canceled E next_cycle_start <= current_date + 5"
        PG->>PG: "ensure_club_receivable_for_cycle(proximo ciclo)"
    end
    PG-->>Gestor: "{ receivable, transaction, credits }"
```

---

## 4. Fluxo de Elegibilidade e Consumo de Créditos (Titular + Dependente) (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Checkout as "Checkout / Comanda"
    participant Check as "checkClientCreditEligibility()"
    participant Resolv as "resolveMembershipContext() / preview_plan_credit"
    participant Deduct as "RPC deduct_chef_club_credits"

    Checkout->>Check: "checkClientCreditEligibility(tenantId, clientId, comandaItems)"
    Check->>Check: "Busca assinatura active de clientId ou fallback clients.parent_client_id"
    Check->>Check: "Bloqueia se comandaItems possui product_id"
    Check->>Check: "Valida service_balance_map por service_id (ACH-CCA-002)"
    Check-->>Checkout: "ClientCreditEligibility (isInheritedFromParent)"

    Note over Checkout,Resolv: "ACH-CCA-003: loaders/preview nao fazem fallback de dependente"
    Checkout->>Deduct: "deduct_chef_club_credits(subscription_id, service_id, amount, ref)"
    Deduct->>Deduct: "FOR UPDATE subscription -> exige recebivel paid vigente (now entre billing_cycle_start/end)"
    Deduct->>Deduct: "FOR UPDATE customer_credits -> abate available_credits e service_balance_map"
    Note right of Deduct: "ACH-CCA-005: p_reference nao e gravado em customer_credit_transactions"
```

---

## 5. Contratos de Dados e RPCs (`🟢 CONFIRMADO` / `🔴 LACUNA`)

### 5.1 RPCs Encapsuladas por `ChefClubRpcRepositoryImpl` (`domain/chefClub/rpc-repository.ts`)

| RPC | Migration Inspecionada | Garantias Atuais | Lacunas / Achados |
|---|---|---|---|
| `ensure_club_receivable_for_cycle` | `20261114230000:73-199` | Bloqueia `canceled`; idempotente via `ON CONFLICT (subscription_id, billing_cycle_start, billing_cycle_end)`; revogada de `authenticated`. | — |
| `pay_club_receivable` | `20261114230000:202-434` | `FOR UPDATE`, checa `tenant_has_feature('receivables')`, gera receita, renova créditos e próximo ciclo em `<= 5d`. | Não checa `subscription.status = 'canceled'` nem papel gerencial (`ACH-CCA-004`). |
| `generate_club_receivables` & `refresh_club_receivable_statuses` | `20261114230000:437-566` | Tenant isolation + feature flag `receivables`; janela `5d`; ignora `canceled`. | Sem verificação explícita de papel gerencial. |
| `cancel_club_receivables` | `20260903000002:9-107` | Motivo obrigatório; grava `receivable_cancel_audit` antes de cancelar `pending`/`overdue`. | Não checa papel gerencial além de `tenant_id`. |
| `cancel_single_club_receivable` | `20261114230000:569-708` | Cancela 1 fatura `pending`/`overdue` com auditoria e opcionalmente encerra assinatura + demais faturas abertas. | — |
| `preview_plan_credit_for_service` & `deduct_chef_club_credits` | `20260510160820:8-252` | Exigem ciclo pago vigente (`status = 'paid'`, `transaction_id IS NOT NULL`). | Sem fallback `parent_client_id` em `preview`; sem gravação de `customer_credit_transactions`/idempotência em `deduct` (`ACH-CCA-003`, `005`). |
| `create_chef_club_subscription` & `cancel_subscription_with_receivables` | Invocadas em `rpc-repository.ts:104-139` | — | Definições SQL completas não lidas nesta subunidade (`🔴 LACUNA`). |
| `generate_subscription_recurring_appointments` & `evict_overdue_subscription_appointments` | Invocadas em `recurringScheduleRepository.ts:98-136` | — | Definições SQL completas não lidas (`🔴 LACUNA`). |

---

## 6. Estratégia de Remediação Priorizada (`🟢 CONFIRMADO`)

1. **`ACH-CCA-001` (`loadCredits`):** Alterar `application/chefClub/loaders.ts:122-128` para ler `chefClubCreditRepository.getActiveBySubscription` e passar `row.service_balance_map` (com `fallbackAvailable`/`fallbackUsed`) para `normalizeCreditBalances`, em alinhamento com `loadSubscriptionDetail`.
2. **`ACH-CCA-002` (`checkClientCreditEligibility`):** Agregar quantidades exigidas por `service_id` em um `Map<string, number>` antes de validar `entry.available >= requiredQty`.
3. **`ACH-CCA-003` (Consistência Titular/Dependente + Adimplência):** Extrair helper unificado que resolva assinatura própria ou herdada de `parent_client_id` e valide ciclo pago vigente em `checkClientCreditEligibility`, `resolveSubscription`, `resolveMembershipContext` e na RPC `preview_plan_credit_for_service` (esta última via migration + PO).
4. **`ACH-CCA-004` & `ACH-CCA-005` (Migrations RPC — Gate PO):**
   - Bloquear em `pay_club_receivable` quando `v_subscription.status = 'canceled'` e exigir `current_is_manager_from_auth_uid`;
   - Garantir registro de `customer_credit_transactions` + chave de idempotência `p_reference` dentro de `deduct_chef_club_credits`.
5. **`ACH-CCA-006` & `ACH-CCA-007` (Repositório de Planos e Assinaturas):** Adicionar `.eq('tenant_id', tenantId)` em `ChefClubPlanRepositoryImpl.save`/`toggleStatus`, repassar `tenantId` em `loaders.togglePlanStatus`, usar soma calendário de 1 mês em `updateBillingDate`, suportar mapa objeto em `updateCreditMap` e unificar cancelamento auditado em `updateSubscriptionStatus`.
