# Diagrama C4 — Nível 3: Componentes (`c4-components`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Confiança:** `🟢 CONFIRMADO` (mapeado diretamente dos diretórios inspecionados nos 12 módulos e verificados em código e migrations).

---

## 1. Container Frontend SPA — Camadas Internas

```mermaid
flowchart TD
    subgraph Entry["Bootstrap e Casca Visual"]
        Index["index.tsx - GlobalHandlers + VitePreloadHandler + ErrorBoundary"]
        Router["App.tsx - HashRouter + RouteGuards + LazyWithRetry"]
        Shell["components/Layout.tsx - Sidebar + Topbar + RouteErrorBoundary + CommandPalette + MobileBottomNav"]
    end

    subgraph Contexts["Arvore de Contextos React"]
        C_Theme["ThemeContext - default light + LoadingContext"]
        C_App["AppContext - resolveApp por Hostname"]
        C_Auth["AuthContext - single-flight get_auth_access_context"]
        C_Tenant["TenantContext - resolveTenantForUser + trial sync"]
    end

    subgraph ModulesUI["Páginas e Módulos Visuais"]
        Pages["pages/ - Schedule, Checkout, Comandas, CashClosing, Payroll, SuperAdmin"]
        SrcMods["src/modules/ - bi, performance, intelligence, smartReturn, reports"]
    end

    subgraph AppLayer["Camada Application - Orquestração"]
        AppAppt["application/appointment - lifecycle + movement + comandaSync"]
        AppCheck["application/checkout + quickPdv - finish + PDV Dual + recovery"]
        AppFin["application/cashClosing + payoutService - ADR-001"]
        AppSaaS["application/billing + authorization + tenantLifecycle + chefClub"]
    end

    subgraph DomainLayer["Camada Domain e Shared Kernel"]
        DomComm["domain/commission + shared/numbers - Canônicos D8"]
        DomRules["domain/billing, clientWallet, chefClub, paymentTerminal, stock"]
        DomBus["domain/events - appEventBus + ReplayEngine + SupabaseOutbox"]
        Repos["Repositórios Supabase - Domain Repositories + Proxy Multi-Schema"]
    end

    Index --> Router
    Router --> Contexts
    Router --> Shell
    Shell --> Pages
    Shell --> SrcMods
    Pages --> AppLayer
    SrcMods --> AppLayer
    AppLayer --> DomainLayer
    AppCheck --> DomBus
    AppFin --> DomComm
    AppSaaS --> DomRules
    AppLayer --> Repos
    DomBus --> Repos
```

---

## 2. Container PostgreSQL Core & RPCs Críticas

```mermaid
flowchart TD
    subgraph AuthRLS["Segurança, RLS e Helpers SECURITY DEFINER"]
        HelperTenant["current_tenant_id_from_auth_uid - F6-8 perfil/staff active"]
        HelperAdmin["current_is_super_admin_from_auth_uid - F03 tabela profiles"]
        HelperCtx["get_auth_access_context e provision_new_tenant"]
        HelperFeat["tenant_has_feature - fail-closed trial/suspended"]
    end

    subgraph FinCore["Motor SQL Transacional Financeiro e Estoque"]
        RpcSettle["finance_settle_comanda_and_enqueue - Checkout + Outbox D7 atômico"]
        RpcSplit["finance_settle_comanda_split e register_comanda_payment"]
        RpcRev["finance_reverse_transaction e reverse_comanda_payment"]
        RpcFiado["mark_comanda_as_fiado - pg_advisory_xact_lock"]
        RpcStock["apply_inventory_sale_for_comanda - FOR UPDATE sem saldo negativo"]
    end

    subgraph PublicBooking["Booking Público e RBAC"]
        RpcSlots["get_public_available_slots - grade âncora + has_shorter_slots"]
        RpcBook["create_public_booking e cancel_public_booking"]
        RpcPerms["get_role_permissions, upsert_role_permissions e validate_audit_pin"]
    end

    subgraph AsyncWorkers["Outbox D8, Cron Vault e Hardening Fase 8"]
        RpcD8["claim_next_outbox_item SKIP LOCKED, recover_stale_processing, handle_processing_failure"]
        RpcCron["dispatch_pending_webhooks_cron - Vault secrets + pg_net short-circuit"]
        RpcApi["create_api_key - prefixo smg_live_ + SHA-256"]
    end

    AuthRLS --> FinCore
    AuthRLS --> PublicBooking
    RpcSettle -->|"Insere evento D7"| RpcD8
```

---

## 3. Container Edge Functions Deno (Principais Componentes)

```mermaid
flowchart LR
    subgraph GW["api-gateway v1.8.0"]
        GW_Auth["auth.ts - Bearer smg_live_/test_ SHA-256 + ApiScope"]
        GW_Cat["routes/catalog.ts - services.duration + sale_price"]
        GW_Idx["index.ts - /v1/health, /v1/auth/verify, /v1/comandas"]
        GW_Idx --> GW_Auth
        GW_Idx --> GW_Cat
    end

    subgraph WH["webhook-dispatcher"]
        WH_Idx["index.ts - x-worker-secret + lote BATCH_SIZE = 25"]
        WH_Disp["dispatcher.ts - HMAC X-SMG-Signature + timeout 8s + 5 retries"]
        WH_Idx --> WH_Disp
    end

    subgraph D8["worker-dispatcher D8"]
        D8_JWT["jwt.ts + env.ts - JWT role worker_dispatcher sem service_role"]
        D8_Calc["calculate.ts - Core D8 espelhado e verificado por d8:verify"]
        D8_Idx["index.ts - claim -> context -> insert_commission_record -> heartbeat"]
        D8_Idx --> D8_JWT
        D8_Idx --> D8_Calc
    end

    subgraph IA["IA e Exportação"]
        AI_A["ai-analyst - get_tenant_weekly_metrics + Gemini 3.5 Flash Lite + cache"]
        AI_G["gemini-assistant - rate limit 20/dia/tenant"]
        EXP["import-export - ExcelJS + bucket privado exports"]
    end

    subgraph Plat["Billing e Monitor"]
        STR["stripe-webhook - HMAC-SHA256 + anti-replay 5min"]
        MON["supabase-usage-monitor - usage-monitor-auth superadmin JWT"]
    end
```
