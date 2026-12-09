# Design — Módulo Comissões, Folha e Metas (`comissoes-folha-metas`)

> **Módulo:** 5 — `commissions-payroll-goals` (Módulo Pai — Unidade `13/36`)
> **Subunidades Filhas:** `calculo-comissoes-d7-d8/` · `ciclos-repasse-vales-metas/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Arquitetura do Módulo e Separação de Contextos (`🟢 CONFIRMADO`)

O desenho do módulo reflete diretamente o [`ADR-002` retroativo](../adrs/002-commission-vs-settlement-separation.md): **nenhuma regra de cálculo teórico (`domain/commission/`) é executada dentro do fechamento diário de caixa (`application/cashClosing/`)**, e a **folha periódica (`application/payout/`)** consome apenas fatos financeiros liquidados em `comanda_payments` e registros contábeis já emitidos em `commission_records`, respeitando a aritmética bancária de centavos.

```mermaid
flowchart TD
    UI_Comm["pages/Commissions.tsx (Dashboard e Auditoria)"] --> App_Comm["application/commission.ts (CommissionApplicationService)"]
    UI_Comm --> Dom_Calc["domain/commission/calculate.ts (Canonico D8)"]
    UI_Stmt["Extrato do Profissional"] --> Svc_Stmt["barberStatementService.ts (Extrato + Taxa Cartao)"]

    UI_Pay["pages/Payroll.tsx (Folha e Recibo)"] --> App_Pay["application/payout/payoutService.ts (PayoutService)"]
    UI_Goals["pages/Goals.tsx (Central de Metas)"] --> Dom_Goals["domain/goals/ + domain/productGoals/ + domain/tenantGoals/"]

    App_Comm --> Dom_Calc
    App_Comm --> Dom_Part["domain/commission/participants.ts (Canonico D8)"]
    Dom_Calc --> Shared_Norm["shared/numbers/normalize.ts (Canonico D8)"]
    Dom_Part --> Dom_Calc

    Svc_Stmt --> Repo_CommRec["CommissionRecordRepository"]
    App_Pay --> Dom_Settled["domain/payout/settledCommission.ts (C1 e C2)"]
    App_Pay --> Dom_FIFO["domain/payout/advanceDeduction.ts (FIFO Estrito)"]
    App_Pay --> Dom_FSM["domain/payout/settlementStateMachine.ts (paid terminal)"]
    App_Pay --> Dom_Money["domain/payout/money.ts (roundCents / sumCents)"]
    App_Pay --> Repo_Pay["domain/payout/payoutRepository.ts (PayoutRepository)"]

    Dom_Calc -.->|"Equivalencia D8 (npm run d8:verify)"| Edge_Worker["Worker Dispatcher D8 (Outbox)"]
    Edge_Worker --> Repo_CommRec
    Repo_CommRec --> DB_Comm[("commission_records")]
    Repo_Pay --> DB_Pay[("barber_payout_configs / settlements / barber_advances")]
    Dom_Goals --> DB_Goals[("tenant_goals / staff_goals / product_goal_*")]
```

---

## 2. Pipeline Canônico de Comissão Teórica e Participantes D8 (`🟢 CONFIRMADO`)

Em `domain/commission/calculate.ts` e `domain/commission/participants.ts`, toda produção de serviço ou produto segue fluxo determinístico antes de gerar linhas de auditoria ou entradas em `commission_records`:

```mermaid
flowchart TD
    In["Item da Comanda + Desconto + paidAmount"] --> Gross["resolveCommissionBase(item) * quantity"]
    Gross --> Net["netValue = max(0, grossValue - min(discount, grossValue))"]
    Net --> Rec["receivedValue = min(netValue, effectivePaid)"]
    Rec --> Zero{"receivedValue <= 0?"}
    Zero -->|"Sim"| ZeroReason["detectZeroReason(): clube_do_chefe | desconto_integral | cortesia | comanda_nao_paga | outro"]
    Zero -->|"Nao"| PartCheck{"rawParticipants vazio?"}
    PartCheck -->|"Sim"| Solo["buildSoloParticipant (100% primary se fallbackStaffId existir)"]
    PartCheck -->|"Nao"| Dedup["Deduplica por staff_id e remove nao comissionaveis"]
    Dedup --> HasPrim{"Existe primary comissionavel?"}
    HasPrim -->|"Sim"| RateSel
    HasPrim -->|"Nao"| RemCheck{"remaining > 0.01 e fallback elegivel?"}
    RemCheck -->|"Sim"| Infer["buildInferredPrimaryParticipant (quota restante)"]
    RemCheck -->|"Nao"| RateSel
    Solo --> RateSel["getEffectiveItemRate(): produto -> product_commission_rate | servico -> commission_rate"]
    Infer --> RateSel
    RateSel --> CalcVal["calculateCommissionValue(): fixed capado ou percentage via normalizePercentage()"]
```

### 2.1 Limitações Conhecidas no Acoplamento Aplicação ↔ Domínio (`🟢 CONFIRMADO`)
- **`ACH-CFM-001` (`application/commission.ts:250,323`):** `staffById` é instanciado como objeto literal `{}` em vez de `new Map()`, quebrando `normalizeCommissionParticipants` (`participants.ts:172` chama `staffById.get(sid)`) sempre que `rawParticipants` não for vazio.
- **`ACH-CFM-002` (`application/commission.ts:289` vs `pages/Commissions.tsx`):** O service aplica `.filter(isServiceItem)` antes do loop e é contornado pela própria `pages/Commissions.tsx` (que implementa carregamento próprio diretamente contra os repositórios).

---

## 3. Fluxo de Apuração de Repasse, Vales FIFO e Ciclo de Estados (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Gestor as "Gestor (Payroll.tsx)"
    participant Svc as "PayoutService"
    participant Repo as "PayoutRepository"
    participant DB as "PostgreSQL / RPCs (ADR-030)"

    Gestor->>Svc: "computeSettlement(staffId, periodStart, periodEnd)"
    Svc->>Repo: "listSettledPaymentsInPeriod(janela -03:00)"
    Repo->>DB: "SELECT comanda_payments (reversed_at IS NULL)"
    Repo->>DB: "SELECT comandas (status = paid)"
    Repo->>DB: "SELECT commission_records (staff_id, paidComandaIds)"
    Repo->>Repo: "reconcileSettledCommissionsToPeriodRows() (C1 + C2 + fallback)"
    Svc->>Repo: "listPendingAdvances(staffId)"
    Svc->>Svc: "sumCents(roundCents) -> consumeAdvancesFifo(gross + bonus)"
    Svc-->>Gestor: "SettlementComputation (preview)"

    Gestor->>Svc: "generateDraft(params)"
    Svc->>Repo: "createSettlementDraft (status = draft)"
    loop "ACH-CFM-006: loop sequencial nao atomico"
        Svc->>Repo: "linkAdvanceToSettlement(advanceId, settlementId)"
        Repo->>DB: "RPC link_advance_to_settlement"
    end

    alt "Fluxo de Aprovacao e Pagamento"
        Gestor->>Svc: "approveSettlement(settlementId)"
        Svc->>Repo: "UPDATE status = approved"
        Gestor->>Svc: "markSettlementAsPaid(settlementId, paymentMethod)"
        Svc->>Repo: "UPDATE status = paid, paid_at, payment_method"
    else "Fluxo de Cancelamento"
        Gestor->>Svc: "cancelSettlement(settlementId, reason)"
        Svc->>Svc: "Idempotencia se status == cancelled; senao assertTransition(cancel)"
        Svc->>Repo: "RPC cancel_payout_settlement (transacao unica + unlink vales)"
    end
```

### 3.1 Máquina de Estados de Liquidação e Estados Derivados de Vale (`🟢 CONFIRMADO`)

```mermaid
stateDiagram-v2
    [*] --> draft : "generateDraft()"
    draft --> approved : "approve()"
    draft --> paid : "markAsPaid(paymentMethod)"
    draft --> cancelled : "cancel(reason) via cancel_payout_settlement"
    approved --> paid : "markAsPaid(paymentMethod)"
    approved --> cancelled : "cancel(reason) via cancel_payout_settlement"
    paid --> [*] : "Terminal e imutavel (SettlementTransitionError)"
    cancelled --> [*] : "Terminal (retentativa idempotente no service)"
```

- **Estados derivados em `barber_advances` (`domain/payout/types.ts:51-57`):**
  - `pending`: `settlementId === null && reversedAt === null`
  - `settled`: `settlementId !== null && reversedAt === null`
  - `reversed`: `reversedAt !== null` (via RPC `reverse_barber_advance`)

---

## 4. Arquitetura de Metas e Campanhas Progressivas de Produtos (`🟢 CONFIRMADO`)

1. **Resolução Multi-Nível (`resolveEffectiveProductGoal`, `evaluateProductGoalTiers.ts:128-181`):**
   - **Nível 1 (`individual`):** registro ativo em `staff_product_goals` com `customTiers` preenchido;
   - **Nível 2 (`template_override`):** registro ativo em `staff_product_goals` apontando para `templateId` ativo em `product_goal_templates`, permitindo sobrescrever `baseGoalAmount`;
   - **Nível 3 (`role_template`):** fallback para template ativo do cargo (`barber` ou `receptionist`) ou `'all'`.
2. **Avaliação Progressiva Não-Cumulativa (`evaluateProductGoalTiers`):** ordena as faixas por `effectiveThresholdBrl` crescente (`amount_brl` ou `%` de `baseGoalAmount`), marca a maior faixa onde `soldAmount >= effectiveThresholdBrl` como `achievedTier` e apura exclusivamente o bônus daquela faixa (`fixed_brl` ou `%` sobre `total_sold` vs. `tier_target`).
3. **Consolidação da Equipe (`consolidateTeamGoals`, `goalsHelpers.ts:113-142`):** agrega `revenue_goal`, `appointments_goal` e `product_sales_goal` estritamente para `productiveStaffIds` e filtrando pelo `period_type` selecionado (`weekly` vs `monthly`).

---

## 5. Modelo de Dados, Constraints e RPCs (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Tabela | Colunas / Chaves Críticas | Constraints e Índices | Mecanismo de Escrita | Confiança |
|---|---|---|---|---|
| `commission_records` (`20260820120000`) | `id`, `tenant_id`, `record_type` (`commission` \| `reversal`), `comanda_id`, `comanda_item_id`, `staff_id`, `gross_value`, `net_value`, `received_value`, `commission_rate`, `commission_value`, `original_record_id`, `idempotency_key`, `status` | Único parcial original (`tenant_id, staff_id, comanda_id WHERE record_type='commission'` na DDL inicial — alterado para granularidade por item em `C2` `20261020093000`); único (`tenant_id, idempotency_key`) | `CommissionRecordRepository.create` + RPC `create_commission_reversal` (🔴 confirmar policy `FOR ALL` vs append-only após `C1`/`C2`) | 🟢 / 🔴 |
| `barber_payout_configs` (`20261003163000`) | `tenant_id`, `staff_id`, `frequency`, `payout_weekday`, `payout_month_day`, `allow_advances` | `uq_barber_payout_config (tenant_id, staff_id)`, `chk_weekday_required`, `chk_monthday_required`, `CHECK` faixas `1..7` / `1..31` | `PayoutRepository.upsertConfig` (RLS escrita: `current_is_manager_from_auth_uid(tenant_id)` ou SuperAdmin) | 🟢 CONFIRMADO |
| `barber_advances` (`20261003163000`) | `tenant_id`, `staff_id`, `amount`, `transaction_id`, `settlement_id`, `reversed_at`, `reversal_motivo`, `issued_at` | Append-only no REST; estado derivado via `settlement_id` e `reversed_at` | Somente via RPCs `SECURITY DEFINER`: `register_barber_advance`, `link_advance_to_settlement`, `reverse_barber_advance`, `cancel_payout_settlement` | 🟢 CONFIRMADO |
| `barber_payout_settlements` (`20261003163000`) | `tenant_id`, `staff_id`, `period_start`, `period_end`, `gross_commission`, `advances_deducted`, `bonuses_added`, `net_payout`, `status`, `paid_at`, `payment_method`, `cancel_reason` | `chk_net_payout_arithmetic`, `chk_advances_not_over_gross`, `chk_paid_has_timestamp`, `uq_settlement_paid_period` (🔴 confirmar linhas `161..557` da migration DDL) | `createSettlementDraft` / `updateSettlementStatus` + RPC `cancel_payout_settlement` | 🟢 / 🔴 |
| `tenant_goals` (`tenantGoals/repository.ts`) | `tenant_id`, `period`, `revenue_goal`, `appointments_goal`, `clients_goal`, `avg_ticket_goal?`, `weekly_appointments_goal?`, `active` | Degradação graciosa para colunas estendidas ausentes (`42703`/`PGRST204`) | `TenantGoalsRepositoryImpl.saveActiveGoals` | 🟢 CONFIRMADO |
| `staff_goals` (`staffGoalsRepository.ts`) | `tenant_id`, `staff_id`, `period_type`, `revenue_goal`, `appointments_goal`, `product_sales_goal`, `avg_ticket_goal`, `active` | Conflito `onConflict: 'tenant_id,staff_id,period_type'`; fallback se tabela não existir (`42P01`/`PGRST205`) | `upsertStaffGoal` | 🟢 CONFIRMADO |
| `product_goal_templates` & `staff_product_goals` (`productGoalsRepository.ts`) | `target_role` (`receptionist`/`barber`/`all`), `period_type`, `base_goal_amount`, `tiers` / `custom_tiers` (JSON), `template_id` | Conflito `staff_product_goals` em `(tenant_id, staff_id)` | CRUD via `productGoalsRepository.ts` | 🟢 CONFIRMADO |

---

## 6. Integrações Cross-Module (`🟢 CONFIRMADO`)

| Módulo Acoplado | Ponto de Integração | Contrato / Dependência |
|---|---|---|
| **Módulo 1 (`autenticacao-acesso-tenant`)** | `ManagerRoute`, `ModuleRoute`, `FeatureRoute`, `current_is_manager_from_auth_uid`, `role_permissions` | Bloqueia `/commissions` em `estetica`; restringe `/payroll` e `/commissions` a gestão; filtra abas de `/goals` por `accessRole`/`staffId`. |
| **Módulo 3 (`comandas-checkout-pdv`)** | `comandas`, `comanda_items`, `comanda_payments`, `service_execution_participants` | Origem dos eventos de produção e pagamentos em regime de caixa; execução compartilhada gravada por item. |
| **Módulo 4 (`financeiro-fechamento-caixa`)** | `transactions`, `application/cashClosing/`, `payment_terminals` / `cardFeeSplitEngine` | Separação estrita `ADR-001`; emissão de vale (`register_barber_advance`) espelha saída em `transactions`; extrato consulta política de taxa de maquininha. |
| **Módulo 6 (`clients-crm-clube-fidelidade`)** | `membership_credit_effect`, `unit_price = 0` | Serviços pagos com crédito do Club dos Chefes zeram `receivedValue` (`FIX-001`) e não geram comissão (`ACH-CFM-004` pendente no `zeroReason`). |
| **Módulo 8 (`bi-performance-inteligencia-ia`)** | `filterProductiveStaff` (`src/modules/bi/biAnalyticsHelpers.ts`) | Usado diretamente em `pages/Goals.tsx:31` e `consolidateTeamGoals` para filtrar profissionais produtivos. |
| **Módulo 9 (`eventos-outbox-observabilidade`)** | `domain/events/`, Worker `worker-dispatcher`, `npm run d8:verify` | Worker D8 executa os canônicos de comissão em background e grava `commission_records` / reversões de forma idempotente. |

---

## 7. Decomposição em Subunidades (`🟢 CONFIRMADO`)

| Subunidade | Escopo Detalhado |
|---|---|
| **`calculo-comissoes-d7-d8/` (`14/36`)** | Detalhamento completo de `domain/commission/{calculate,participants,types}.ts`, `shared/numbers/normalize.ts`, `CommissionRecordRepository`, `CommissionApplicationServiceImpl`, `barberStatementService.ts`, `pages/Commissions.tsx`, prova D8 (`tests/d8/`) e remediação de `ACH-CFM-001`..`ACH-CFM-004`, `ACH-CFM-009`, `ACH-CFM-010`. |
| **`ciclos-repasse-vales-metas/` (`15/36`)** | Detalhamento completo de `PayoutService`, `PayoutRepository`, `money.ts`, `advanceDeduction.ts`, `settledCommission.ts`, `settlementStateMachine.ts`, DDL completo de `20261003163000`/`20261004040000`, `pages/Payroll.tsx`, `tenantGoals`/`staffGoals`/`productGoals`, `pages/Goals.tsx` e remediação de `ACH-CFM-005`..`ACH-CFM-008`. |

---

## 8. Matriz de Riscos e Remediação (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Achado | Risco Operacional | Estratégia de Remediação e Gate de Governança |
|---|---|---|
| `ACH-CFM-001` (`staffById` `Record` vs `Map`) | Crash em runtime (`TypeError`) no `CommissionApplicationServiceImpl` ao existir participantes salvos. | Passar `new Map(Object.entries(staffById))` em `application/commission.ts:323` + teste unitário de integração com `rawParticipants`. |
| `ACH-CFM-002` + `ACH-CFM-003` (`isServiceItem`, rateio, CSV) | Produtos silenciados no service, divergência UI vs Application Service, rateio errado em multi-item e CSV malformado. | Alinhar `CommissionApplicationServiceImpl` e `pages/Commissions.tsx` (removendo filtro restritivo de serviço, rateando desconto/pagamento proporcionalmente ao item, somando `itemValue * quantity` e escapando aspas CSV). |
| `ACH-CFM-004` (`zeroReason` Clube) | Relatório de auditoria exibe `zeroReason = null` quando `unit_price = 0` por crédito do Clube. | Exige **ADR + `npm run d8:verify`** (toca canônico D8 `domain/commission/calculate.ts`). |
| `ACH-CFM-005` (`createSettlementDraft` float) | Risco de erro SQL `chk_net_payout_arithmetic` em somas com decimais. | Aplicar `roundCents` ao calcular `net_payout` em `payoutRepository.ts:453-454`. |
| `ACH-CFM-006` (`generateDraft` não atômico) | Falha parcial deixa `advances_deducted > 0` sem vínculo dos vales, causando dupla dedução futura. | Introduzir RPC atômica `create_payout_settlement_with_advances` via migration aprovada por **PO + ADR** (com rollback compensatório enquanto não migrar). |
| `ACH-CFM-007` (`normalizeRate` vs `normalizePercentage`) | Conversão incorreta se percentual `0..100` for passado a `computeSettlement` sem normalização prévia. | Substituir `normalizeRate` em `payoutService.ts:404-407` por `normalizePercentage` (`shared/numbers/normalize.ts`) e uniformizar `listActiveProfessionals`. |
| `ACH-CFM-008` (`PayoutRepository` fallback e tenant check) | Query em `service_execution_participants` sem `tenant_id` e com nomes de coluna inexistentes; fallback omite herança de `comandas.staff_id`. | Corrigir colunas (`payout_type, payout_value`), adicionar `.eq('tenant_id', tenantId)` e ampliar fallback de itens em `payoutRepository.ts`. |
| `ACH-CFM-009` (`barberStatementService.ts`) | Extrato do barbeiro subestima ou distorce taxas (hardcoded `2.89%`/`1.25%`/`2.0%`), descarta split de pagamento e exclui assistentes. | Somar múltiplos `comanda_payments`, ler taxa real da transação/terminal e incluir `service_execution_participants` no filtro de itens relevantes. |
| `ACH-CFM-010` (Timezone e RLS `commission_records`) | `calculateDailyNet` desalinhado de `-03:00`; política `FOR ALL` na migration inicial permite `UPDATE`/`DELETE`. | Adicionar `-03:00` em `calculateDailyNet` e verificar/restringir política RLS em PROD mediante **aprovação do PO**. |
