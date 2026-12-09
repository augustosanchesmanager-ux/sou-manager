# Design — Ciclos de Repasse, Vales e Central de Metas (`ciclos-repasse-vales-metas`)

> **Subunidade:** `15/36` · **Módulo Pai:** `comissoes-folha-metas`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Arquitetura dos Bounded Contexts (`Payout` e `Goals`) (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    subgraph UI["Camada de Apresentacao"]
        Page_Pay["pages/Payroll.tsx + Modais de Folha"]
        Page_Goals["pages/Goals.tsx + ProductGoalTiersEditor"]
    end

    subgraph PayoutCtx["Bounded Context: Payout (ADR-030)"]
        Svc_Pay["application/payout/payoutService.ts (PayoutService)"]
        Dom_Settle["domain/payout/settledCommission.ts (C1 e C2)"]
        Dom_Fifo["domain/payout/advanceDeduction.ts (FIFO Estrito)"]
        Dom_Fsm["domain/payout/settlementStateMachine.ts (FSM paid terminal)"]
        Dom_Money["domain/payout/money.ts (roundCents / sumCents)"]
        Repo_Pay["domain/payout/payoutRepository.ts (PayoutRepository)"]

        Svc_Pay --> Dom_Settle
        Svc_Pay --> Dom_Fifo
        Svc_Pay --> Dom_Fsm
        Svc_Pay --> Dom_Money
        Svc_Pay --> Repo_Pay
        Repo_Pay --> Dom_Settle
    end

    subgraph GoalsCtx["Bounded Context: Central de Metas (ADR-052 / Frente 4)"]
        Dom_GoalHelp["domain/goals/goalsHelpers.ts (RBAC e Consolidacao)"]
        Dom_ProdEval["domain/productGoals/evaluateProductGoalTiers.ts"]
        Repo_TenantGoal["domain/tenantGoals/repository.ts"]
        Repo_StaffGoal["domain/goals/staffGoalsRepository.ts"]
        Repo_ProdGoal["domain/productGoals/productGoalsRepository.ts"]
    end

    subgraph DB["PostgreSQL / RPCs SECURITY DEFINER"]
        Tbl_Pay[("barber_payout_configs / settlements / barber_advances")]
        Tbl_Cash[("transactions (espelho de vale)")]
        Tbl_Ledger[("comanda_payments / comandas / commission_records")]
        Tbl_Goals[("tenant_goals / staff_goals / product_goal_templates / staff_product_goals")]
    end

    Page_Pay --> Svc_Pay
    Page_Goals --> Dom_GoalHelp
    Page_Goals --> Dom_ProdEval
    Page_Goals --> Repo_TenantGoal
    Page_Goals --> Repo_StaffGoal
    Page_Goals --> Repo_ProdGoal

    Repo_Pay --> Tbl_Pay
    Repo_Pay --> Tbl_Ledger
    Repo_Pay -.->|"register/reverse_barber_advance"| Tbl_Cash
    Repo_TenantGoal --> Tbl_Goals
    Repo_StaffGoal --> Tbl_Goals
    Repo_ProdGoal --> Tbl_Goals
```

---

## 2. Sequência de Vales, Geração de Draft e Liquidação (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Gestor as "Gestor (Payroll.tsx)"
    participant Svc as "PayoutService"
    participant Repo as "PayoutRepository"
    participant DB as "PostgreSQL / RPCs ADR-030"

    Note over Gestor,DB: "1. Emissao / Estorno de Vale (espelhado em transactions)"
    Gestor->>Svc: "registerAdvance(staffId, amount, paymentMethod, idempotencyKey)"
    Svc->>Repo: "getConfigByStaff() -> valida allowAdvances != false"
    Svc->>Repo: "RPC register_barber_advance (ADR-047)"
    Repo->>DB: "INSERT barber_advances + INSERT transactions (vale_comissao, status = paid)"

    Note over Gestor,DB: "2. Previa e Emissao do Acerto"
    Gestor->>Svc: "generateDraft(periodStart, periodEnd, bonusesAdded)"
    Svc->>Repo: "listSettledPaymentsInPeriod() + listPendingAdvances()"
    Svc->>Svc: "sumCents(roundCents) + consumeAdvancesFifo()"
    Svc->>Repo: "createSettlementDraft() [ACH-CRV-005: falta roundCents em net_payout]"
    Repo->>DB: "INSERT barber_payout_settlements [ACH-CRV-001: uq_barber_payout_period]"
    loop "ACH-CRV-004: loop sequencial nao atomico"
        Svc->>Repo: "RPC link_advance_to_settlement(advanceId, settlementId)"
        Repo->>DB: "FOR UPDATE vale/settlement -> UPDATE settlement_id"
    end

    Note over Gestor,DB: "3. Liquidacao ou Cancelamento Atomico"
    alt "Aprovar e Pagar"
        Gestor->>Svc: "approveSettlement() -> markSettlementAsPaid(paymentMethod)"
        Svc->>Repo: "UPDATE status = paid, paid_at, payment_method (uq_settlement_paid_period)"
    else "Cancelar draft ou approved"
        Gestor->>Svc: "cancelSettlement(settlementId, reason)"
        Svc->>Svc: "Idempotencia em cancelled; senao assertTransition(cancel)"
        Svc->>Repo: "RPC cancel_payout_settlement()"
        Repo->>DB: "FOR UPDATE -> recusa paid -> unlink vales -> status = cancelled"
    end
```

---

## 3. Máquinas de Estados (`SettlementStatus` e `AdvanceState`) (`🟢 CONFIRMADO`)

### 3.1 Liquidação de Repasse (`settlementStateMachine.ts:29-112`)

```mermaid
stateDiagram-v2
    [*] --> draft : "generateDraft()"
    draft --> approved : "approve"
    draft --> paid : "markAsPaid (paymentMethod obrigatorio)"
    draft --> cancelled : "cancel (reason -> unlink vales)"
    approved --> paid : "markAsPaid (paymentMethod obrigatorio)"
    approved --> cancelled : "cancel (reason -> unlink vales)"
    paid --> [*] : "Terminal (SettlementTransitionError)"
    cancelled --> [*] : "Terminal (idempotente no service e na RPC)"
```

### 3.2 Estado Derivado de Vale (`barber_advances` — append-only, `types.ts:45-57`)

```mermaid
stateDiagram-v2
    [*] --> pending : "register_barber_advance (settlement_id = NULL, reversed_at = NULL)"
    pending --> settled : "link_advance_to_settlement (settlement_id != NULL)"
    pending --> reversed : "reverse_barber_advance (reversed_at != NULL)"
    settled --> pending : "cancel_payout_settlement (settlement_id = NULL)"
    reversed --> [*] : "Imutavel (estorno ja espelhado)"
```

---

## 4. Pipeline de Metas Progressivas de Produtos (`ADR-052`) (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    Start["resolveEffectiveProductGoal(staffId, staffRole, staffGoals, templates)"] --> CheckInd{"staff_product_goals ativo com customTiers > 0?"}
    CheckInd -->|"Sim"| SrcInd["source = individual"]
    CheckInd -->|"Nao"| CheckTpl{"staff_product_goals ativo tem templateId ativo?"}
    CheckTpl -->|"Sim"| SrcTpl["source = template_override (baseGoalAmount > 0 sobrescreve)"]
    CheckTpl -->|"Nao"| CheckRole["Busca template ativo do cargo (barber/receptionist) ou all"]
    CheckRole --> SrcRole["source = role_template (ou null se ausente)"]

    SrcInd --> Eval["evaluateProductGoalTiers(soldAmount, baseGoalAmount, tiers)"]
    SrcTpl --> Eval
    SrcRole --> Eval

    Eval --> CalcTh["Converte thresholdValue: amount_brl ou (baseGoalAmount * pct) / 100"]
    CalcTh --> Sort["Ordena faixas por effectiveThresholdBrl ASC"]
    Sort --> Pick["Seleciona apenas maior faixa com soldAmount >= effectiveThresholdBrl (nao cumulativa)"]
    Pick --> Bonus{"achievedTier existe?"}
    Bonus -->|"Nao"| Zero["bonusAmount = 0"]
    Bonus -->|"Sim - fixed_brl"| Fix["bonusAmount = roundCurrency(rewardValue)"]
    Bonus -->|"Sim - percent"| PctBase{"percentBase == tier_target?"}
    PctBase -->|"Sim"| PctTarget["bonusAmount = roundCurrency(effectiveThresholdBrl * rewardValue / 100)"]
    PctBase -->|"Nao (total_sold)"| PctSold["bonusAmount = roundCurrency(soldAmount * rewardValue / 100)"]
```

---

## 5. Modelo de Dados, Constraints, RLS e RPCs (`🟢 CONFIRMADO`)

### 5.1 Tabelas, Índices e Constraints

| Tabela | Chaves & Índices Principais | Constraints / Invariantes | RLS |
|---|---|---|---|
| `barber_payout_configs` (`20261003163000:100-148`) | `uq_barber_payout_config (tenant_id, staff_id)` | `frequency IN ('daily','weekly','biweekly','monthly')`; `chk_weekday_required`; `chk_monthday_required`; ranges `1..7` / `1..31` | `SELECT`: tenant; `FOR ALL`: `current_is_manager_from_auth_uid(tenant_id)` ou SuperAdmin |
| `barber_advances` (`20261003163000:160-208`) | `idx_barber_advances_pending`, `idx_barber_advances_settlement`, `idx_barber_advances_idem` | `amount > 0`; FK `settlement_id → barber_payout_settlements(id)` (`fk_advances_settlement`) | `SELECT`: tenant; `INSERT`: gestor (`current_is_manager_from_auth_uid`); **sem `UPDATE`/`DELETE`** |
| `barber_payout_settlements` (`20261003163000:214-270`, `20261004040000:26`) | `uq_barber_payout_period (tenant_id, staff_id, period_start, period_end)` (**`ACH-CRV-001`**); `uq_settlement_paid_period WHERE status = 'paid'` | `chk_period`; `chk_net_payout_arithmetic`; `chk_advances_not_over_gross`; `chk_paid_has_timestamp`; coluna `cancel_reason` | `SELECT`: tenant; `FOR ALL`: gestor (**`ACH-CRV-002`**: falta trigger protegendo `paid`) |
| `tenant_goals` (`20261130140000:6-9`) | Chave por tenant + `active = true` | `avg_ticket_goal >= 0`, `weekly_appointments_goal >= 0` | Isolado por tenant |
| `staff_goals` (`20261130140000:12-109`) | `staff_goals_tenant_staff_period_unique (tenant_id, staff_id, period_type)` | `period_type IN ('weekly','monthly')`; metas `>= 0` | `SELECT`: gestor ou próprio colaborador (`s.id = auth.uid()` ou email JWT); `manage`: **`profiles.role` (`ACH-CRV-009`)** |
| `product_goal_templates` (`20261120053000:5-94`) | `product_goal_templates_tenant_idx` | `target_role IN ('receptionist','barber','all')`; `period_type IN ('monthly','biweekly','weekly')`; `tiers` JSONB | `SELECT`: tenant; `manage`: **`profiles.role` (`ACH-CRV-009`)** |
| `staff_product_goals` (`20261120053000:22-131`) | `staff_product_goals_tenant_staff_unique (tenant_id, staff_id)` | `template_id ON DELETE SET NULL`; `custom_tiers` JSONB | `SELECT`: tenant; `manage`: **`profiles.role` (`ACH-CRV-009`)** |

### 5.2 Superfície de RPCs `SECURITY DEFINER` (`SET search_path = public`)

| RPC | Origem | Operação e Proteções | Achado Associado |
|---|---|---|---|
| `current_is_manager_from_auth_uid(p_tenant_id)` | `20261003163000:62-95` | Checa `user_tenants` no tenant alvo + fallback `profiles` para tenant canônico | Base `ADR-021` (ausente em Metas: `ACH-CRV-009`) |
| `register_barber_advance` | `20261111161000:154-253` | Gestão/superadmin; `idempotency_key`; checa `staff.tenant_id`; insere vale + `transactions` (`date = now()`, `status = 'paid'`) | — |
| `link_advance_to_settlement` | `20261003163000:401-462` | Gestão/superadmin; `FOR UPDATE` em vale pendente e acerto `draft`/`approved` do mesmo `staff_id` | Chamada em loop (`ACH-CRV-004`) |
| `reverse_barber_advance` | `20261003163000:470-542` | Gestão/superadmin; exige `p_motivo`; recusa se `settlement_id IS NOT NULL`; espelha entrada | Defasada vs `ADR-047` (`ACH-CRV-003`) |
| `cancel_payout_settlement` | `20261004040000:36-115` | Gestão/superadmin; `FOR UPDATE`; recusa `paid`; idempotente em `cancelled`; desvincula vales e cancela atomicamente | Re-emissão bloqueada (`ACH-CRV-001`) |

---

## 6. Matriz de Remediação e Governança (`🟢 CONFIRMADO`)

| Achado | Solução Arquitetural Proposta | Requer Gate PO / Migration / ADR? |
|---|---|---|
| `ACH-CRV-001` | Trocar `CONSTRAINT uq_barber_payout_period` por `UNIQUE INDEX ... WHERE status <> 'cancelled'` | **Sim (PO + Migration)** |
| `ACH-CRV-002` | Trigger `BEFORE UPDATE OR DELETE` em `barber_payout_settlements` impedindo alterar/remover tupla `OLD.status = 'paid'` | **Sim (PO + Migration)** |
| `ACH-CRV-003` | Atualizar `reverse_barber_advance` com `date = now()`, `status = 'paid'` e `payment_method` | **Sim (PO + Migration)** |
| `ACH-CRV-004` | Nova RPC `create_payout_settlement_with_advances` englobando `INSERT settlement` + `UPDATE barber_advances` | **Sim (PO + ADR + Migration)** |
| `ACH-CRV-005` | Envolver cálculo de `net_payout` em `roundCents()` em `PayoutRepository.createSettlementDraft` | Não (correção isolada) |
| `ACH-CRV-006` | Adicionar `.eq('tenant_id', tenantId)` e colunas reais em `listSettledPaymentItems`; ampliar fallback em `listSettledPaymentsInPeriod` | Não (correção isolada) |
| `ACH-CRV-007` | Usar `normalizePercentage` em `PayoutService` e uniformizar escala de `commissionRate` em `listActiveProfessionals` | Não (correção isolada) |
| `ACH-CRV-008` | Corrigir `dueInPeriod = false` inicial e implementar âncora quinzenal real para `biweekly` | Não (correção isolada) |
| `ACH-CRV-009` | Atualizar RLS de Metas para usar `current_is_manager_from_auth_uid(tenant_id)` + refinar `isMissingTableError` | **Sim para DDL (PO + Migration)** |
| `ACH-CRV-010` | Validar status de aplicação em STAGING/PROD e auditar UI completa de `Payroll.tsx`/`Goals.tsx` | Preflight em banco + leitura complementar |
