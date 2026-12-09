# ERD Completo & Arquitetura de Dados — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Base:** `118` tabelas únicas identificadas em `supabase/migrations/*.sql`, matriz de roteamento `src/lib/supabase/schemas.ts`, e `49` entidades/DTOs catalogados em `_reversa_sdd/data-dictionary.md`.
> **Confiança:** `🟢 CONFIRMADO` nas tabelas, PKs/tenant_ids e regras verificadas em SQL/código; `🟡 INFERIDO` em ligações polimórficas/lógicas entre agregados cuja constraint FK literal não foi inspecionada linha a linha nas 252 migrations.

---

## 1. Estratégia de Schemas e Isolamento Multi-Tenant (`src/lib/supabase/schemas.ts`) (`🟢 CONFIRMADO`)

- **`CORE_PUBLIC_TABLES` (23 tabelas centrais sempre em `public`):** `apps`, `audit_logs`, `barber_advances`, `barber_payout_configs`, `barber_payout_settlements`, `comanda_payments`, `commission_records`, `financial_reversals`, `notifications`, `online_booking_settings`, `otp_requests`, `payment_terminal_rates`, `payment_terminals`, `portal_sessions`, `service_execution_participants`, `staff`, `support_tickets`, `tenant_addons`, `tenant_settings`, `tenants`, `ticket_messages`, `user_tenants`, `profiles`.
- **`DOMAIN_TABLES` (20 tabelas de domínio com suporte opcional a multi-schema via `VITE_SUPABASE_MULTI_SCHEMA_ENABLED`):** `appointments`, `clients`, `comanda_items`, `comandas`, `customer_credits`, `customer_plans`, `customer_subscription_receivables`, `customer_subscriptions`, `customer_vouchers`, `feedback_barber`, `feedback_shop`, `kiosk_devices`, `kiosk_sessions`, `products`, `promotions`, `purchase_orders`, `schedule_blocks`, `services`, `suppliers`, `transactions`.
- **Demais tabelas Fases 5–8 (75 tabelas adicionais em `public`):** incluem Stack A de billing (`plans`, `features`, `plan_features`, `subscriptions`, `invoices`, `payment_attempts`, `billing_events`, `feature_flags`), Stack B deprecada (`platform_plans`, `platform_subscriptions`, `platform_invoices`), Outbox/Eventos (`outbox_items`, `event_store`, `processed_operations`, `worker_heartbeat`), Public API/Webhooks (`api_keys`, `api_idempotency_keys`, `webhook_subscriptions`, `webhook_deliveries`, `webhook_events`), Inteligência (`ai_insights`, `ai_usage_logs`), Conciliação/Payables (`accounts_payable`, `recurring_bills`, `bank_accounts`, `bank_statements`, `bank_statement_transactions`, `expense_reconciliation_logs`), Caixas/Metas (`cash_closings`, `barber_closings`, `cash_closing_events`, `tenant_goals`, `staff_goals`, `staff_product_goals`, `product_goal_templates`), Carteira/Clube/Estoque (`client_wallets`, `client_wallet_transactions`, `inventory_movements`, `subscription_recurring_slots`, `receivable_cancel_audit`), Extensões/Enterprise (`marketplace_extensions`, `tenant_extensions`, `extension_reviews`, `integration_providers`, `tenant_integrations`, `integration_sync_logs`, `enterprise_audit_logs`, `enterprise_data_exports`, `legal_acceptances`, `manager_pins`, `usage_logs`, `alerts`, `notification_channels`, `notification_preferences`, `import_jobs`, `import_rows`, etc.).

---

## 2. Bloco ERD 1 — Multi-Tenant, Identidade, RBAC e Billing SaaS (Stack A)

```mermaid
erDiagram
    tenants {
        uuid id PK
        text name
        text slug UK
        text status
        text plan
        text app_slug
    }
    profiles {
        uuid id PK
        uuid tenant_id FK
        text full_name
        text role
        text status
    }
    staff {
        uuid id PK
        uuid tenant_id FK
        uuid user_id FK
        text role
        text status
        numeric commission_rate
        numeric product_commission_rate
    }
    user_tenants {
        uuid id PK
        uuid user_id FK
        uuid tenant_id FK
        text role
        boolean is_primary
    }
    role_permissions {
        uuid id PK
        uuid tenant_id FK
        text role
        text permission_key
        boolean enabled
    }
    role_permissions_audit {
        uuid id PK
        uuid tenant_id FK
        text role
        text permission_key
        uuid changed_by
    }
    team_invitations {
        uuid id PK
        uuid tenant_id FK
        text email
        text role
    }
    plans {
        uuid id PK
        text slug UK
        text name
        integer max_staff
    }
    features {
        uuid id PK
        text key UK
    }
    plan_features {
        uuid id PK
        uuid plan_id FK
        uuid feature_id FK
    }
    subscriptions {
        uuid id PK
        uuid tenant_id FK
        text plan
        text status
        timestamptz trial_ends_at
        timestamptz grace_ends_at
    }
    invoices {
        uuid id PK
        uuid tenant_id FK
        uuid subscription_id FK
        text status
        integer amount_cents
    }
    payment_attempts {
        uuid id PK
        uuid invoice_id FK
        text status
    }
    feature_flags {
        uuid id PK
        uuid tenant_id FK
        text feature_key
        boolean enabled
    }
    tenant_settings {
        uuid tenant_id PK
        jsonb business_rules
    }
    tenant_addons {
        uuid id PK
        uuid tenant_id FK
        text addon_key
        text status
        jsonb limits
    }

    tenants ||--o{ profiles : "agrupa"
    tenants ||--o{ staff : "emprega"
    tenants ||--o{ user_tenants : "vincula"
    profiles ||--o{ user_tenants : "acessa"
    tenants ||--o{ role_permissions : "configura"
    tenants ||--o{ role_permissions_audit : "audita"
    tenants ||--o{ team_invitations : "convida"
    tenants ||--o{ subscriptions : "assina"
    plans ||--o{ plan_features : "compoe"
    features ||--o{ plan_features : "habilitada"
    subscriptions ||--o{ invoices : "fatura"
    invoices ||--o{ payment_attempts : "registra"
    tenants ||--o{ feature_flags : "sobrescreve"
    tenants ||--|| tenant_settings : "parametriza"
    tenants ||--o{ tenant_addons : "contrata"
```

---

## 3. Bloco ERD 2 — Agenda, Clientes, Club dos Chefes e Catálogo/Estoque/Kiosk

```mermaid
erDiagram
    tenants {
        uuid id PK
    }
    clients {
        uuid id PK
        uuid tenant_id FK
        uuid parent_client_id FK
        text name
        text phone
        boolean is_shared_phone
        numeric total_spent
    }
    client_wallets {
        uuid id PK
        uuid tenant_id FK
        uuid client_id FK
        numeric balance
        numeric credit_limit
    }
    client_wallet_transactions {
        uuid id PK
        uuid tenant_id FK
        uuid client_id FK
        text type
        numeric amount
        numeric balance_after
    }
    appointments {
        uuid id PK
        uuid tenant_id FK
        uuid client_id FK
        uuid staff_id FK
        uuid service_id FK
        text status
        timestamptz start_time
        boolean hidden_from_schedule
    }
    appointment_services {
        uuid id PK
        uuid appointment_id FK
        uuid service_id FK
    }
    public_booking_tokens {
        uuid id PK
        uuid tenant_id FK
        uuid appointment_id FK
        text token_hash
    }
    online_booking_settings {
        uuid tenant_id PK
        boolean is_active
        integer horizon_days
        integer min_booking_notice_minutes
    }
    services {
        uuid id PK
        uuid tenant_id FK
        integer duration
        numeric price
    }
    categories {
        uuid id PK
        uuid tenant_id FK
        text name
        boolean active
    }
    products {
        uuid id PK
        uuid tenant_id FK
        numeric sale_price
        numeric cost_price
        integer stock_quantity
        integer minimum_stock
        text purpose
    }
    inventory_movements {
        uuid id PK
        uuid tenant_id FK
        uuid product_id FK
        text type
        integer quantity
        text idempotency_key UK
    }
    customer_plans {
        uuid id PK
        uuid tenant_id FK
        jsonb service_credits
    }
    customer_subscriptions {
        uuid id PK
        uuid tenant_id FK
        uuid client_id FK
        uuid plan_id FK
        text status
    }
    customer_credits {
        uuid id PK
        uuid subscription_id FK
        jsonb service_balance_map
    }
    customer_subscription_receivables {
        uuid id PK
        uuid tenant_id FK
        uuid subscription_id FK
        text status
    }
    kiosk_devices {
        uuid id PK
        uuid tenant_id FK
        text name
        boolean is_active
    }
    kiosk_sessions {
        uuid id PK
        uuid tenant_id FK
        text channel
        text status
    }

    tenants ||--o{ clients : "possui"
    clients |o--o{ clients : "dependentes"
    clients ||--o| client_wallets : "carteira"
    clients ||--o{ client_wallet_transactions : "extrato"
    tenants ||--o{ appointments : "agenda"
    clients |o--o{ appointments : "solicita"
    appointments ||--o{ appointment_services : "itens"
    appointments ||--o{ public_booking_tokens : "token"
    tenants ||--|| online_booking_settings : "configura"
    tenants ||--o{ services : "oferece"
    tenants ||--o{ categories : "classifica"
    tenants ||--o{ products : "vende"
    products ||--o{ inventory_movements : "movimenta"
    tenants ||--o{ customer_plans : "define"
    customer_plans ||--o{ customer_subscriptions : "origina"
    clients ||--o{ customer_subscriptions : "titular"
    customer_subscriptions ||--o| customer_credits : "saldos"
    customer_subscriptions ||--o{ customer_subscription_receivables : "cobrancas"
    tenants ||--o{ kiosk_devices : "implanta"
    tenants ||--o{ kiosk_sessions : "registra"
```

---

## 4. Bloco ERD 3 — Comandas, Pagamentos, Caixa, Comissões e Folha

```mermaid
erDiagram
    comandas {
        uuid id PK
        uuid tenant_id FK
        uuid client_id FK
        uuid appointment_id FK
        text status
        numeric total
        boolean is_fiado
    }
    comanda_items {
        uuid id PK
        uuid comanda_id FK
        uuid staff_id FK
        uuid service_id FK
        uuid product_id FK
        integer quantity
        numeric total_price
    }
    comanda_payments {
        uuid id PK
        uuid comanda_id FK
        uuid tenant_id FK
        uuid terminal_id FK
        numeric amount
        numeric fee_amount
        text payment_type
        timestamptz reversed_at
    }
    service_execution_participants {
        uuid id PK
        uuid comanda_item_id FK
        uuid staff_id FK
        text role
        text payout_type
        numeric payout_value
    }
    payment_terminals {
        uuid id PK
        uuid tenant_id FK
        text card_fee_policy
    }
    payment_terminal_rates {
        uuid id PK
        uuid terminal_id FK
        text payment_method
        numeric rate_percentage
    }
    transactions {
        uuid id PK
        uuid tenant_id FK
        text type
        numeric amount
        text source_type
        uuid source_id
    }
    financial_reversals {
        uuid id PK
        uuid tenant_id FK
        uuid transaction_id FK
        text reversal_type
        numeric amount
    }
    cash_closings {
        uuid id PK
        uuid tenant_id FK
        date business_date
        text status
        numeric expected_balance
        numeric total_counted
    }
    barber_closings {
        uuid id PK
        uuid cash_closing_id FK
        uuid staff_id FK
        text status
        numeric repasse_total
    }
    commission_records {
        uuid id PK
        uuid tenant_id FK
        uuid comanda_id FK
        uuid staff_id FK
        numeric received_value
        numeric commission_value
        text zero_reason
    }
    barber_payout_configs {
        uuid id PK
        uuid tenant_id FK
        uuid staff_id FK
        text frequency
        boolean allow_advances
    }
    barber_advances {
        uuid id PK
        uuid tenant_id FK
        uuid staff_id FK
        uuid settlement_id FK
        numeric amount
        timestamptz reversed_at
    }
    barber_payout_settlements {
        uuid id PK
        uuid tenant_id FK
        uuid staff_id FK
        text status
        numeric gross_commission
        numeric advances_deducted
        numeric net_payout
    }
    bank_statements {
        uuid id PK
        uuid tenant_id FK
        text format
    }
    bank_statement_transactions {
        uuid id PK
        uuid statement_id FK
        text external_key
        numeric amount
    }

    comandas ||--o{ comanda_items : "contem"
    comandas ||--o{ comanda_payments : "liquida"
    comanda_items ||--o{ service_execution_participants : "compartilha"
    payment_terminals ||--o{ payment_terminal_rates : "taxas"
    payment_terminals |o--o{ comanda_payments : "snapshot"
    transactions ||--o{ financial_reversals : "estornada"
    cash_closings ||--o{ barber_closings : "detalha"
    comandas ||--o{ commission_records : "gera"
    barber_payout_settlements ||--o{ barber_advances : "deduz"
    bank_statements ||--o{ bank_statement_transactions : "contem"
```

---

## 5. Bloco ERD 4 — Outbox D7/D8, Inteligência IA, Public API, Webhooks e Auditoria

```mermaid
erDiagram
    tenants {
        uuid id PK
    }
    event_store {
        uuid id PK
        text event_type
        text aggregate_type
        text aggregate_id
    }
    outbox_items {
        uuid id PK
        uuid tenant_id FK
        text event_id UK
        text event_type
        text status
        integer retry_attempts
    }
    processed_operations {
        uuid id PK
        text operation_key UK
    }
    worker_heartbeat {
        text worker_id PK
        timestamptz last_run_at
    }
    ai_insights {
        uuid id PK
        uuid tenant_id FK
        date reference_date
        text model
    }
    ai_usage_logs {
        uuid id PK
        uuid tenant_id FK
        text feature
        text status
    }
    api_keys {
        uuid id PK
        uuid tenant_id FK
        text key_hash UK
        text environment
        text[] scopes
        timestamptz revoked_at
    }
    webhook_subscriptions {
        uuid id PK
        uuid tenant_id FK
        text url
        boolean is_active
    }
    webhook_deliveries {
        uuid id PK
        uuid tenant_id FK
        uuid subscription_id FK
        text status
        integer attempts
        timestamptz next_retry_at
    }
    tenant_integrations {
        uuid id PK
        uuid tenant_id FK
        uuid provider_id FK
    }
    audit_logs {
        uuid id PK
        uuid tenant_id FK
        text action
    }
    enterprise_audit_logs {
        uuid id PK
        uuid tenant_id FK
        text event_name
    }

    tenants ||--o{ outbox_items : "enfileira"
    tenants ||--o{ ai_insights : "cacheia"
    tenants ||--o{ ai_usage_logs : "limita"
    tenants ||--o{ api_keys : "emite"
    tenants ||--o{ webhook_subscriptions : "configura"
    webhook_subscriptions ||--o{ webhook_deliveries : "dispara"
    tenants ||--o{ tenant_integrations : "conecta"
    tenants ||--o{ audit_logs : "rastreia"
    tenants ||--o{ enterprise_audit_logs : "registra"
```

> **Notas sobre Ligações Lógicas (`🟡 INFERIDO`):** tabelas com referências polimórficas como `transactions(source_type, source_id)` e `event_store(aggregate_type, aggregate_id)` associam-se logicamente aos agregados `comandas`, `cash_closings` ou `financial_reversals` sem chave estrangeira rígida única no SQL. As tabelas de auditoria/observabilidade global (`usage_logs`, `alerts`, `worker_heartbeat`) atendem exclusivamente ao painel `SuperAdmin` ou watchdog de worker.
