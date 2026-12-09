# Matriz de Permissões, RBAC e Segurança — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Escopo:** modelo completo de autorização em 6 camadas (Papéis, Rotas/Módulos, Estado do Tenant, RBAC Granular, Feature Flags por Plano e Banco/Edge Functions/Public API).

---

## 1. Papéis e Atores do Sistema (`🟢 CONFIRMADO`)

| Papel / Identidade | Valores no Código (`AccessRole` / `TenantRole`) | Escopo Principal | Origem |
|---|---|---|---|
| **SuperAdmin** | `'superadmin'` (`canAccessSuperAdmin === true`) | Console global da plataforma (`/superadmin`, `/admin/supabase-monitoring`, `/observability`), aprova acesso (`approve_access_request`), bypass RLS auditado em `current_is_super_admin_from_auth_uid()` | `context/AuthContext.tsx`, `20261030120200` |
| **Gestor / Dono** | `'manager'` | Acesso integral à barbearia (`ManagerRoute`), caixa, relatórios, BI, financeiro, configuração RBAC e políticas financeiras | `App.tsx:184`, `AccessControl.tsx:45` |
| **Barbeiro** | `'barber'` (`PermissionRole: 'Barber'`) | Própria agenda/fila da cadeira, metas (`/goals`), suporte e operações autorizadas via `role_permissions` | `App.tsx`, `definitions.ts` |
| **Recepcionista** | `'receptionist'` (`PermissionRole: 'Receptionist'`) | Agenda geral, recepção, abertura/baixa conforme `role_permissions` (bloqueado em rotas exclusivas de `ManagerRoute`) | `App.tsx`, `definitions.ts` |
| **Staff / Desconhecido** | `'staff'` / `'unknown'` | Sem escalação; redirecionado para `/pending-approval` ou `/accept-invite` se sem vínculo ativo | `AuthContext.tsx:436-445` |
| **Cliente Anônimo / Totem** | Sem sessão (`getPublicAnonymousClient`) | Rotas públicas `/agendar/:slug`, `/feedback/:slug`, `/r/:slug`, `/kiosk/:slug*` e webhooks públicos | `App.tsx:289-302`, `bookingService.ts` |

---

## 2. Camada 1 — Matriz de Rotas e Guards da SPA (`App.tsx`) (`🟢 CONFIRMADO`)

> Regra de bloqueio por vertical: `APP_ENABLED_MODULES` (`src/lib/apps/moduleRegistry.ts`) libera `21` módulos para `barber`, `16` para `estetica` (bloqueando `commissions`, `chef_club`, `feedback`, `portal`, `kiosk` + rota `/receipts` via `EsteticaBlockedRoute`), e `[]` para `auto`/`club`.

| Grupo de Rotas | Guard(s) Aplicado(s) | Anônimo | `pending` / `suspended` | `barber` / `receptionist` | `manager` | `superadmin` |
|---|---|---|---|---|---|---|
| `/`, `/login`, `/register`, `/legal`, `/reset-password`, `/accept-invite/:token` | Público | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/agendar/:slug`, `/feedback/:slug*`, `/r/:slug`, `/c/:slug*`, `/booking/:slug` | Público / Anônimo | ✅ | ✅ | ✅ | ✅ | ✅ |
| `/kiosk/:slug`, `/kiosk/:slug/client` | `ModuleRoute(kiosk)` | ✅ (`barber`) | ✅ (`barber`) | ✅ (`barber`) | ✅ (`barber`) | ✅ (`barber`) |
| `/pending-approval` | Público autenticado/semi-autenticado | N/A | ✅ | Redirect se ativo (🟡 INFERIDO) | ✅ | ✅ |
| `/onboarding/provision`, `/welcome`, `/shop-setup` | `ProtectedRoute` + `AuthorizationService` | ❌ | ❌ (se perfil pendente) | N/A | ✅ (`draft`/`onboarding`) | ✅ |
| `/dashboard`, `/schedule`, `/checkout/:id?`, `/comandas`, `/goals`, `/operation-success`, `/offline-sync`, `/support` | `ProtectedRoute` → `Layout` | ❌ | ❌ (`/pending-approval`) | ✅ | ✅ | ✅ |
| `/access-control`, `/team`, `/settings`, `/clients`, `/quality`, `/smart-return`, `/payroll`, `/reports`, `/daily-summary`, `/services`, `/performance`, `/operations`, `/orders`, `/products`, `/categories`, `/suppliers`, `/promotions`, `/payment-terminals` | `ProtectedRoute` + `ManagerRoute` | ❌ | ❌ | ❌ (`→ /dashboard`) | ✅ | ✅ |
| `/kiosk-admin`, `/booking-settings` | `ModuleRoute` + `ManagerRoute` | ❌ | ❌ | ❌ | ✅ (`barber`) | ✅ (`barber`) |
| `/cashflow`, `/bank-reconciliation`, `/cash-closing`, `/expenses`, `/accounts-receivable`, `/receipts` | `ManagerRoute` + `FeatureRoute` (+ `EsteticaBlockedRoute` em `/receipts`) | ❌ | ❌ | ❌ | ✅ (se plano habilitar) | ✅ |
| `/bi`, `/commissions`, `/chef-club-*` | `ModuleRoute` + `ManagerRoute` + `FeatureRoute` | ❌ | ❌ | ❌ | ✅ (se app+plano) | ✅ |
| `/superadmin`, `/admin/supabase-monitoring`, `/observability` | `ProtectedRoute` + `SuperAdminRoute` | ❌ | ❌ | ❌ | ❌ (`→ /dashboard`) | ✅ |

---

## 3. Camada 2 — Matriz de Estado do Tenant (`domain/authorization/accessPolicy.ts`) (`🟢 CONFIRMADO`)

> Mapeamento fail-fast em `accessPolicy.ts:81-116` (estado desconhecido lança exceção; sem fallback permissivo).

| `TenantStatus` | `AccessLevel` | Ações Permitidas (`SystemAction`) | Warnings | Efeito de Navegação (`AuthorizationService`) |
|---|---|---|---|---|
| *(sem tenant / `null`)* / `draft` | `onboarding` | `system.access`, `system.onboarding` | `[]` | Restrito a `/onboarding/*` |
| `trial` / `active` | `full` | Todas as 8 ações (`access`, `onboarding`, `read`, `write`, `export`, `financial`, `stock`, `cadastral`) | `[]` | Liberação integral conforme papel e plano |
| `past_due` | `restricted` | `system.access`, `system.read`, `system.export` (escrita/financeiro/estoque bloqueados) | `['readonly', 'past_due']` | Acesso em leitura + alerta de inadimplência |
| `cancelled` | `readonly` | `system.access`, `system.read`, `system.export` | `['readonly', 'cancelled']` | Somente leitura + exportação |
| `suspended` / `archived` | `none` | *(nenhuma)* | `[]` | Bloqueio total (`allowed: false`, redireciona para `/pending-approval`) |

---

## 4. Camada 3 — Matriz de Permissões Granulares RBAC (`role_permissions`) (`🟢 CONFIRMADO`)

**Origem:** `src/lib/permissions/{definitions,presets,service,types}.ts` · `pages/AccessControl.tsx`
**Mecanismo:** Somente `Manager` / `SuperAdmin` editam a matriz via RPCs `get_role_permissions`, `upsert_role_permissions` e `reset_role_permissions_to_default` (papéis enviados sempre em lowercase: `'barber'`, `'receptionist'`), com trilha imutável em `role_permissions_audit`. Ao todo existem **58 chaves em 7 módulos**, agrupadas em **4 presets** (`receptionist_basic` = 26 chaves, `receptionist_full` = 41, `barber_basic` = 19, `barber_experienced` = 30).

### 4.1 Regras Estruturais do Catálogo (`PERMISSION_DEFINITIONS`)

| Módulo (`total`) | Chaves Proibidas para `Barber` & `Receptionist` (`forbidden`) | Regras Especiais / Dependências |
|---|---|---|
| `schedule` (9) | `schedule.block_times` | — |
| `clients` (10) | `clients.block_clients` | `clients.view_own_history` é `forbidden: ['Receptionist']` (exclusiva para Barbeiro) |
| `services` (8) | `services.manage_catalog` | `services.sell_products` requer `services.view_stock` (`dependencies`); 🔴 **ACHADO:** presets de Barbeiro usam `'services.register_services'` em vez de `'services.sell_services'` |
| `financial` (8) | `financial.view_reports`, `financial.process_refunds`, `financial.reconciliation` | Demais 5 chaves (`open_close_cash`, `register_payments`, `register_basic_expenses`, `issue_receipts`, `view_daily_movement`) configuráveis |
| `team` (10) | *(nenhuma proibida estruturalmente)* | Foco em escala própria, solicitação de folga, perfil, comissão e metas individuais |
| `reports` (7) | `reports.view_managerial`, `reports.view_team_metrics` | Demais 5 chaves cobrem atendimentos, ocupação, produtividade e faturamento por serviço |
| `communication` (6) | `communication.manage_templates` | Demais 5 chaves cobrem lembretes, notificações, respostas, follow-up e histórico |

### 4.2 Distribuição Padrão nos 4 Presets Oficiais (`presets.ts`)

| Módulo | Permissão (`key`) | `barber_basic` | `barber_experienced` | `receptionist_basic` | `receptionist_full` |
|---|---|---|---|---|---|
| **Agenda** | `schedule.view_general_schedule` | — | — | ✅ | ✅ |
| **Agenda** | `schedule.view_own_schedule` | ✅ | ✅ | — | — |
| **Agenda** | `schedule.create_appointments`, `edit_appointments`, `cancel_appointments`, `manage_waitlist` | — | — | ✅ | ✅ |
| **Agenda** | `schedule.view_available_times`, `confirm_arrival` | ✅ | ✅ | ✅ | ✅ |
| **Agenda** | `schedule.block_times` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |
| **Clientes** | `clients.view_basic`, `add_notes`, `view_preferences` | ✅ | ✅ | ✅ | ✅ |
| **Clientes** | `clients.create`, `edit`, `clients.view_full_history` | — | — | ✅ | ✅ |
| **Clientes** | `clients.view_own_history` | ✅ | ✅ | ⛔ Forbidden | ⛔ Forbidden |
| **Clientes** | `clients.view_documents`, `clients.view_payment_history` | — | ✅ | — | ✅ |
| **Clientes** | `clients.block_clients` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |
| **Serviços** | `services.view_catalog`, `services.view_prices` | ✅ | ✅ | ✅ | ✅ |
| **Serviços** | `services.sell_services` | *(usa `register_services` 🟡)* | *(usa `register_services` 🟡)* | ✅ | ✅ |
| **Serviços** | `services.view_stock`, `services.sell_products`, `services.register_additions` | — | ✅ | — | ✅ |
| **Serviços** | `services.apply_discounts` | — | — | — | ✅ |
| **Serviços** | `services.manage_catalog` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |
| **Financeiro** | `financial.open_close_cash`, `register_payments`, `issue_receipts`, `view_daily_movement` | — | — | ✅ | ✅ |
| **Financeiro** | `financial.register_basic_expenses` | — | — | — | ✅ |
| **Financeiro** | `financial.view_reports`, `process_refunds`, `reconciliation` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |
| **Equipe** | `team.view_own_schedule`, `edit_own_profile`, `change_own_password` | ✅ | ✅ | ✅ | ✅ |
| **Equipe** | `team.view_own_commission`, `team.view_own_goals` | ✅ | ✅ | — | — |
| **Equipe** | `team.request_time_off`, `view_team_schedules`, `internal_communication` | — | ✅ | — | ✅ |
| **Equipe** | `team.view_training`, `team.view_own_performance` | — | — | — | — |
| **Relatórios** | `reports.view_daily_attendance`, `reports.view_schedule_overview` | ✅ | ✅ | ✅ | ✅ |
| **Relatórios** | `reports.view_personal_productivity` | ✅ | ✅ | — | — |
| **Relatórios** | `reports.view_busy_free_times` | — | ✅ | — | ✅ |
| **Relatórios** | `reports.view_service_revenue` | — | — | — | ✅ |
| **Relatórios** | `reports.view_managerial`, `reports.view_team_metrics` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |
| **Comunicação** | `communication.view_notifications` | ✅ | ✅ | ✅ | ✅ |
| **Comunicação** | `communication.respond_to_messages`, `view_communication_history` | — | ✅ | — | ✅ |
| **Comunicação** | `communication.send_reminders` | — | — | — | ✅ |
| **Comunicação** | `communication.send_followup` | — | — | — | — |
| **Comunicação** | `communication.manage_templates` | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden | ⛔ Forbidden |

*(Observação ADR-060: além desta matriz configurável, o PDV Rápido Dual possui RBAC escopado de liquidação permitindo cobrança rápida operacional dentro das regras configuradas em `TenantBusinessRules`.)* 🟢 CONFIRMADO

---

## 5. Camada 4 — Matriz de Licenciamento / Feature Flags (`planCatalog.ts` + `tenant_has_feature`) (`🟢 CONFIRMADO`)

> **Resolução em runtime:** `FeatureFlagService` + RPC `tenant_has_feature(p_tenant_id, p_feature)` (fail-closed para `suspended`/`archived`, trial vencido e acesso cross-tenant não superadmin), combinando catálogo do plano + overrides da tabela `feature_flags`.

| Categoria | `FeatureKey` | `free` (`maxStaff=1`) | `pro` (`maxStaff=5`) | `premium` (`maxStaff=∞`) |
|---|---|---|---|---|
| **Core (7)** | `appointments`, `pos`, `clients`, `services`, `products`, `team`, `dashboard` | ✅ | ✅ | ✅ |
| **Financial (5)** | `finance`, `cash_closing`, `commissions`, `receivables`, `expenses` | ✅ | ✅ | ✅ |
| **Engagement (3)** | `vouchers`, `promotions` | ✅ | ✅ | ✅ |
| **Engagement (1)** | `chef_club` | ❌ | ✅ | ✅ |
| **Integration & Admin (5)** | `bi`, `api`, `whatsapp`, `marketplace`, `multi_unit` | ❌ | ❌ | ✅ |

---

## 6. Camada 5 — PIN Gerencial, API Keys & Edge Functions (`🟢 CONFIRMADO`)

### 6.1 Operações Protegidas por PIN Gerencial (`manager_pins` / `validate_audit_pin`)
- Estorno financeiro (`require_manager_pin_rules.refund: true` default em `businessRules.ts`).
- Fechamento zerado auditado (`zero_close: true`, PIN 6–8 dígitos em `CheckoutApplicationServiceImpl.validateFinishRequest`).
- Desconto acima do limiar do tenant (`discount_above_pct: 20%`).
- Competência retroativa / fechamento de caixa já encerrado (`ADR-039`, `auditPin`).
- Ajuste gerencial de status/datas da comanda (`ADR-046`).
- Conferência física de inventário em `StockRepository.adjustInventoryWithPin` (`validate_audit_pin`).

### 6.2 Escopos da Public API (`ApiScope` em `supabase/functions/api-gateway/types.ts`)
- Prefixos `smg_live_` e `smg_test_`; lookup por SHA-256 hex em `api_keys` (criação via RPC `public.create_api_key` restrita a usuários autenticados):
  - Leitura: `appointments:read`, `comandas:read`, `financial:read`, `customers:read`, `services:read`, `products:read`, `catalog:read`.
  - Escrita: `appointments:write`, `comandas:write`, `customers:write`.
  - Erros: `401` (token ausente/revogado/expirado) · `403` (escopo ausente).

### 6.3 Segurança das Principais Edge Functions & Status de Auditoria RLS/RPC

| Superfície | Mecanismo de Autenticação | Observação de Segurança / Auditoria | Confiança |
|---|---|---|---|
| `ai-analyst`, `import-export` | `verify_jwt = true` (`supabase/config.toml`) + check de `profile`/`tenant_id`/role | `ai-analyst` restrito a gestão/superadmin; `import-export` bloqueia `pending`/`suspended` e força `profile.tenant_id` | 🟢 CONFIRMADO |
| `gemini-assistant`, `supabase-usage-monitor` | JWT + checagem interna | `supabase-usage-monitor` exige RPC `current_is_super_admin_from_auth_uid()` (corrigiu Issue 4); `gemini-assistant` impõe 20/dia | 🟢 CONFIRMADO |
| `api-gateway` | `verify_jwt = false` → Bearer API Key SHA-256 + `ApiScope` | Rota `/v1/health` pública; demais rotas tenant-scoped por `api_keys.tenant_id` | 🟢 CONFIRMADO |
| `webhook-dispatcher` | `verify_jwt = false` → header `x-worker-secret` (`constantTimeCompare`) + assinaturas HMAC `X-SMG-Signature` | Acionada pelo `pg_cron` via Vault (`dispatch_pending_webhooks_cron`, revogada de `PUBLIC`/`anon`/`authenticated`) | 🟢 CONFIRMADO |
| `worker-dispatcher` | `x-worker-secret` (`timingSafeEqual`) + JWT efêmero para role NOLOGIN `worker_dispatcher` | Nunca usa `service_role` no data path; bloqueado por Stop Conditions D8 | 🟢 CONFIRMADO |
| `stripe-webhook` | Assinatura HMAC-SHA256 `stripe-signature` + anti-replay `5min` | Sem sessão de usuário; idempotência via `record_webhook_event` | 🟢 CONFIRMADO |
| **Auditorias RLS/RPC (`2026-07-23` → `2026-12-05`)** | — | ✅ Resolvidos: `approve_access_request()` (F3.1 `20260914120000`), `close_order()` desativada (F6-2), superadmin trusted source (F03), PR #407 (`3da60d4`) e Phase 8 RPC hardening (PR #471). 🔴 **LACUNA:** confirmar em PROD aplicação da migration `20260831120000_seguranca_fix_bulk_close_comandas_admin.sql` e revisão dos RPCs de cron sem `auth.uid()` (`detect_no_show_appointments`, `validate_and_fix_comandas`, `backfill_service_execution_participants`) | 🟢 CONFIRMADO / 🔴 LACUNA |
