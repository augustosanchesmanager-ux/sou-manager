# Design — Carteira do Cliente, Vouchers e Retorno Inteligente (`carteira-vouchers-retorno-inteligente`)

> **Subunidade:** `18/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-09`
> **Escala de Confiança:** `🟢 CONFIRMADO` · `🟡 INFERIDO` · `🔴 LACUNA`

---

## 1. Arquitetura de Componentes da Subunidade (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    UI_Acc["pages/ClientAccount.tsx + Checkout"] --> WEng["domain/clientWallet/walletEngine.ts"]
    UI_Acc --> WRepo["domain/clientWallet/walletRepository.ts"]
    UI_Promo["pages/Promotions.tsx + Checkout"] --> Vouch["src/lib/vouchers/index.ts"]
    UI_Promo --> PromoRepo["domain/promotion/repository.ts"]
    UI_SR["pages/SmartReturn.tsx"] --> SRSvc["src/modules/smartReturn/smartReturnService.ts"]

    WRepo --> DB_W[("client_wallets / client_wallet_transactions")]
    Vouch --> DB_V[("customer_vouchers")]
    PromoRepo --> DB_P[("promotions")]
    SRSvc --> DB_SR[("clients / appointments / comandas / customer_subscriptions / tenant_settings")]
```

---

## 2. Sequência de Movimentação da Carteira e Fiado (`🟢 CONFIRMADO`)

```mermaid
sequenceDiagram
    autonumber
    actor Operador as "Operador / Gestor"
    participant Eng as "walletEngine.ts"
    participant Repo as "ClientWalletRepository"
    participant DB as "PostgreSQL (client_wallets / comandas)"

    Operador->>Eng: "validateChargeToAccount(wallet, amountToCharge)"
    Eng-->>Operador: "{ allowed, availableLimit, reason? }"
    alt "Debito na Carteira (ACH-CVR-001: 2 escritas nao atomicas)"
        Operador->>Repo: "recordTransaction(debit_comanda, amount)"
        Repo->>Repo: "getWallet() [cache stale em producao!]"
        Repo->>DB: "UPSERT client_wallets (balance = balanceAfter)"
        Repo->>DB: "INSERT client_wallet_transactions (append-only)"
    else "Fiado Explicito em Comanda Aberta"
        Operador->>DB: "RPC mark_comanda_as_fiado(tenant_id, comanda_id, due_date, note)"
        DB->>DB: "pg_advisory_xact_lock + FOR UPDATE -> is_fiado = true (status permanece open)"
    end
```

---

## 3. Pipeline de Validação de Voucher e Motor RFM (`🟢 CONFIRMADO`)

```mermaid
flowchart TD
    subgraph VoucherFlow["Validacao de Voucher (vouchers/index.ts)"]
        VIn["validateVoucherByCode(tenantId, code, customerId?, subtotal)"] --> VQ["SELECT customer_vouchers (ilike code, status = available)"]
        VQ --> VExp{"expires_at < now?"}
        VExp -->|"Sim"| VFail["valid = false (expirado)"]
        VExp -->|"Nao"| VCust{"customer_id exclusivo e != customerId? (ACH-CVR-002)"}
        VCust -->|"Sim"| VFail
        VCust -->|"Nao"| VUses{"used_count >= max_uses?"}
        VUses -->|"Sim"| VFail
        VUses -->|"Nao"| VCalc["Calcula desconto: fixed / percentage / free_service + bearer"]
    end

    subgraph SmartFlow["Pipeline Smart Return (smartReturnService.ts)"]
        SR1["Promise.all: clients, appointments, comandas, upcoming, subs, settings"] --> SR2["Monta clientVisitMap + clientRfmMap (ACH-CVR-004)"]
        SR2 --> SR3["determineInactivityStatus() + determineRfmSegment()"]
        SR3 --> SR4["Gera suggestedMessage + link wa.me/55... + /#/agendar/:slug"]
    end
```

---

## 4. Esquema de Dados, Constraints e Políticas RLS (`🟢 CONFIRMADO`)

| Tabela | Colunas Críticas | Constraints e Índices | RLS / Acesso |
|---|---|---|---|
| `client_wallets` (`20261110195000:35-65`) | `tenant_id`, `client_id`, `balance`, `credit_limit`, `last_movement_at` | `UNIQUE (tenant_id, client_id)`; `credit_limit >= 0` | `FOR ALL TO authenticated` por tenant/superadmin (`SELECT`, `INSERT`, `UPDATE`) |
| `client_wallet_transactions` (`20261110195000:67-105`) | `type`, `amount`, `balance_before`, `balance_after`, `comanda_id`, `payment_method`, `description`, `created_by` | `type IN (...)`; `amount >= 0`; índice `(tenant_id, client_id, created_at DESC)` | Append-only: apenas `SELECT` e `INSERT` para `authenticated` |
| `customer_vouchers` (`20260520171707..09`) | `customer_id`, `voucher_code`, `benefit_type`, `discount_amount`, `discount_percentage`, `status`, `expires_at`, `used_at`, `used_comanda_id`, `cancellation_reason` | `status IN ('available','used','expired','cancelled')`; `cancel_reason_check`; `used_at_check` | `FOR ALL TO authenticated` por tenant/superadmin |
| `promotions` (`domain/promotion/repository.ts`) | `title`, `target_type`, `target_id`, `discount_type`, `discount_value`, `start_date`, `end_date`, `active` | Filtro explícito `tenant_id` | Isolado por tenant |

---

## 5. Estratégia de Remediação (`🟢 CONFIRMADO`)

1. **`ACH-CVR-001` (Carteira):** Restringir leitura/escrita de `inMemoryWallets`/`inMemoryTransactions` a `isDemoOrTestMode()` e encapsular `recordTransaction` em RPC transacional (`FOR UPDATE` em `client_wallets`) via migration + PO.
2. **`ACH-CVR-002` (Vouchers):** Atualizar `validateVoucherByCode` para exigir `customerId === voucher.customer_id` sempre que `voucher.customer_id` não for nulo; suportar incremento atômico de `used_count` quando `max_uses > 1`; depreciar `fecharComandaViaRpc`.
3. **`ACH-CVR-004` (Smart Return):** Contar visitas de `comandas` avulsas (sem `appointment_id`), remover `Math.max(1, visitsCount)` e propagar assinatura do titular para dependentes (`parent_client_id`) no `clubSubMap`.
4. **`ACH-CVR-005` & `ACH-CVR-006`:** Usar `getClientForTable('client_wallets')` e escapar/separar filtros em `ClientRepositoryImpl.findByPhoneOrName`.
