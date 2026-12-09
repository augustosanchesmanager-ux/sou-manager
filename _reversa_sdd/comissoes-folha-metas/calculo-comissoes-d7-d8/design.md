# Design — Cálculo de Comissões Teóricas e Ledger D7/D8 (`calculo-comissoes-d7-d8`)

> **Subunidade:** `14/36` · **Módulo Pai:** `comissoes-folha-metas`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Topologia de Execução Unificada (Browser D7 vs. Worker Edge D8) (`🟢 CONFIRMADO`)

O núcleo matemático em `domain/commission/` e `shared/numbers/normalize.ts` é compartilhado entre o cliente (`CommissionApplicationServiceImpl`, `pages/Commissions.tsx`, `createCommissionRecordHandler`) e o runtime Deno (`supabase/functions/worker-dispatcher/`) por meio do pacote espelhado `_shared/financial-core` validado pelo gate `npm run d8:verify`.

```mermaid
flowchart TD
    subgraph Core["Fonte Unica Certificada (D8 Immutable Core)"]
        Norm["shared/numbers/normalize.ts"]
        Calc["domain/commission/calculate.ts"]
        Part["domain/commission/participants.ts"]
        Norm --> Calc
        Norm --> Part
        Calc --> Part
    end

    subgraph Browser["Caminho Browser / Leitura e Extrato"]
        UI_Comm["pages/Commissions.tsx (pipeline proprio)"] --> Calc
        App_Svc["application/commission.ts (ACH-CCD-006/007)"] --> Calc
        App_Svc --> Part
        Stmt["barberStatementService.ts (ACH-CCD-011)"] --> Fee["cardFeeSplitEngine.ts"]
        Stmt --> Repo_Ledger["CommissionRecordRepository"]
    end

    subgraph D7["Caminho Outbox Browser (D7)"]
        H_Create["createCommissionRecordHandler.ts"] --> Calc
        H_Create --> Part
        H_Rev["reverseCommissionHandler.ts"] --> Calc
        H_Create --> Repo_Ledger
        H_Rev --> Repo_Ledger
    end

    subgraph D8["Caminho Edge Worker (D8 - worker_dispatcher)"]
        Mirror["_shared/financial-core (espelho de Core)"] -.->|"npm run d8:verify"| Core
        Worker_Idx["worker-dispatcher/index.ts"] --> Worker_Calc["worker-dispatcher/calculate.ts"]
        Worker_Calc --> Mirror
        Worker_Idx -->|"RPCs SQL (sem service_role)"| DB[("commission_records / outbox_items")]
    end

    Repo_Ledger --> DB
```

---

## 2. Sequência do Ciclo Assíncrono do Worker D8 (`worker-dispatcher`) (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    participant Cron as "pg_cron / pg_net"
    participant Edge as "worker-dispatcher/index.ts"
    participant Calc as "worker-dispatcher/calculate.ts"
    participant DB as "PostgreSQL (role worker_dispatcher)"

    Cron->>Edge: "POST (header x-worker-secret)"
    Edge->>Edge: "timingSafeEqual(WORKER_DISPATCH_SECRET) + mintWorkerJwt(EDGE_JWT_SECRET)"
    Edge->>DB: "RPC recover_stale_processing()"
    loop "Ate MAX_TARGETS_PER_CYCLE = 25"
        Edge->>DB: "RPC claim_next_outbox_item(worker-dispatcher)"
        DB-->>Edge: "outbox_item (status = processing) ou null"
        Edge->>DB: "RPC get_financial_operation_context(item_id, tenant_id)"
        DB-->>Edge: "comanda + comanda_items + participants (sem p.role: ACH-CCD-002) + staff"
        Edge->>Calc: "calculateCommissionRecordsFromContext(context)"
        alt "operation_type == create_commission_record"
            Calc-->>Edge: "records[] (> 0)"
            loop "Para cada CommissionRecordToCreate"
                Edge->>DB: "RPC exists_commission_record(staffId, comandaId, tenantId, comandaItemId)"
                alt "Nao existe registro active"
                    Edge->>DB: "RPC insert_commission_record(...)"
                end
            end
        else "operation_type == reverse_commission (ACH-CCD-001)"
            Calc-->>Edge: "records = [] (silenciado!)"
        end
        Edge->>DB: "RPC mark_outbox_item_processed(published)"
    end
    Edge->>DB: "RPC upsert_worker_heartbeat(cycleReport)"
```

> **Ponto de falha operacional documentado (`AGENTS.md`):** Se `WORKER_DISPATCH_SECRET` ou `EDGE_JWT_SECRET` estiver ausente no Edge Runtime (`worker-dispatcher/index.ts:250-273`), todas as invocações retornam HTTP `503 worker unavailable` sem consumir a fila do outbox.

---

## 3. Fluxo de Estorno Proporcional e Reabertura (`C1` / `C2`) (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    participant Evt as "CheckoutReverted Event"
    participant RevH as "reverseCommissionHandler.ts"
    participant Repo as "CommissionRecordRepository"
    participant RPC as "RPC create_commission_reversal"

    Evt->>RevH: "comandaId, reversedAmount, originalReceivedValue"
    RevH->>Repo: "list(tenant_id, comanda_id, record_type = commission)"
    Repo-->>RevH: "activeRecords[]"
    loop "Para cada registro active"
        RevH->>RevH: "calculateCommissionReversal(recordComm, reversedAmount, effectiveTotalReceived)"
        RevH->>Repo: "list(record_type = reversal) [N+1 + bloqueia 2a parcial: ACH-CCD-004]"
        RevH->>Repo: "createReversal(commissionValue = -reversalAmount, idempotencyKey)"
        Repo->>RPC: "RPC create_commission_reversal(...)"
        RPC->>RPC: "Check idempotency_key -> pg_advisory_xact_lock -> SELECT FOR UPDATE"
        RPC->>RPC: "Valida ABS(v_total_reversed + p_val) <= ABS(original.commission_value)"
        RPC->>RPC: "INSERT reversal; se estorno >= 100%, UPDATE original SET status = reversed"
    end
```

---

## 4. Motor de Split de Taxa de Maquininha (`cardFeeSplitEngine`) (`🟢 CONFIRMADO`)

```mermaid
flowchart LR
    In["CardFeeSplitInput (grossAmount, commissionRate, feePercentage, fixedFee, policy)"] --> Base["baseCommission = roundCents(grossAmount * commissionRate / 100)"]
    Base --> FeeCalc["feeAmount = roundCents(min(grossAmount, (grossAmount * feePct / 100) + fixedFee))"]
    FeeCalc --> ZeroFee{"feeAmount <= 0?"}
    ZeroFee -->|"Sim"| OutExempt0["barberDeduction = 0, net = baseCommission, isFeeExempt = true"]
    ZeroFee -->|"Nao"| Pol{"policy efetiva?"}
    Pol -->|"gross"| OutGross["shopAbsorption = feeAmount, barberDeduction = 0, exemptValue = roundCents(fee * rate / 100), isFeeExempt = true"]
    Pol -->|"split"| OutSplit["barberDeduction = roundCents(fee * rate / 100), shopAbsorption = fee - barberDeduction, net = base - barberDeduction"]
    Pol -->|"deducted"| OutDed["barberDeduction = roundCents(min(base, fee)), shopAbsorption = max(0, fee - barberDeduction), net = max(0, base - barberDeduction)"]
```

---

## 5. Contratos de Interface e Superfície SQL (`🟢 CONFIRMADO` / `🔴 LACUNA`)

### 5.1 RPCs de Banco de Dados (`20261020083000`, `20261020093000`, `20261111161000`)

| RPC / Índice | Assinatura / Definição | Roles com `GRANT` | Observação / Achado |
|---|---|---|---|
| `get_financial_operation_context` | `(p_item_id UUID, p_tenant_id UUID) → JSONB` | `worker_dispatcher` | Valida `v_item.tenant_id = p_tenant_id` e `status = 'processing'`; retorna `comanda`, `comanda_items`, `participants` (**sem `p.role` — `ACH-CCD-002`**) e `staff`. |
| `exists_commission_record` | `(p_staff_id UUID, p_comanda_id UUID, p_tenant_id UUID, p_comanda_item_id UUID DEFAULT NULL) → BOOLEAN` | `worker_dispatcher`, `authenticated`, `service_role` | Sem verificação de `auth.uid()`/tenant para `authenticated` (`ACH-CCD-003`). |
| `create_commission_reversal` | `(p_tenant_id, p_original_record_id, p_commission_value, p_idempotency_key, p_event_id?, p_event_type?) → JSONB` | `authenticated` | Falta validar vínculo do usuário ao `p_tenant_id`/gestão e exigir `p_commission_value < 0` (`ACH-CCD-003`). |
| `idx_commission_records_staff_item` | `UNIQUE (tenant_id, staff_id, comanda_id, comanda_item_id) WHERE record_type = 'commission' AND status = 'active'` | — | Ausência de `NULLS NOT DISTINCT` quando `comanda_item_id IS NULL` (`ACH-CCD-008`). |
| `insert_commission_record` | Chamada por `worker-dispatcher/index.ts:150-167` | `worker_dispatcher` (🟡) | Definição SQL completa não inspecionada nesta subunidade (`🔴 LACUNA`). |

### 5.2 Contratos TypeScript Centrais

- **`FinancialBaseInput` / `FinancialBaseResult` (`domain/commission/types.ts:30-58`):** rastreia `grossValue`, `discount`, `netValue`, `receivedValue`, `quantity`, `source`, `reason` e `zeroReason: ZeroCommissionReason | null`.
- **`CommissionRecord` (`domain/commission/commissionRecordTypes.ts:10-32`):** registro append-only com `record_type`, `comanda_id`, `comanda_item_id`, `staff_id`, `gross_value`, `discount`, `net_value`, `received_value`, `commission_rate`, `commission_value`, `participant_share`, `payout_type`, `affects_commission`, `original_record_id`, `idempotency_key`, `event_id`, `event_type`, `status`.
- **`WorkerOperationContext` (`worker-dispatcher/calculate.ts:67-79`):** `event_id`, `tenant_id`, `operation_type`, `idempotency_key`, `source_event`, `receivedValue`, `comandaId`, `comanda`, `comanda_items`, `participants`, `staff`.

---

## 6. Estratégia de Remediação por Severidade (`🟢 CONFIRMADO`)

1. **Bloqueio de Perda Contábil (`ACH-CCD-001` & `ACH-CCD-002` — Gate PO + D8):**
   - Criar/expor RPC de listagem + reversão para `worker_dispatcher` (ou implementar tratamento explícito em `worker-dispatcher/index.ts` para `'reverse_commission'` sem jamais marcar `'published'` quando nenhuma reversão for executada);
   - Adicionar `'role', p.role` no JSON de `get_financial_operation_context` e em `WorkerParticipantRow`.
2. **Hardening de Segurança em RPCs e RLS (`ACH-CCD-003`, `008`, `012` — Gate PO + Migration):**
   - Exigir `current_is_manager_from_auth_uid(p_tenant_id)` (ou `current_is_super_admin_from_auth_uid()`) e `p_commission_value < 0` em `create_commission_reversal`;
   - Revogar `exists_commission_record` de `authenticated` (uso exclusivo `worker_dispatcher`/`service_role`) ou restringir ao tenant da sessão;
   - Endurecer `idx_commission_records_staff_item` para cobrir `comanda_item_id IS NULL` e revisar policy `FOR ALL` em `commission_records`.
3. **Precisão Multi-Item e Unificação (`ACH-CCD-004`, `005`, `006`, `007`, `009`, `010`, `011`):**
   - Corrigir `staffById` `Map` em `application/commission.ts`, remover `.filter(isServiceItem)`, ratear desconto/pagamento proporcionalmente ao item em todo o pipeline (via ADR + `d8:verify`), permitir estornos parciais cumulativos em `reverseCommissionHandler`, corrigir `barberStatementService.ts` para ler split e taxa real de maquininha, e adicionar `-03:00` em `calculateDailyNet`.
