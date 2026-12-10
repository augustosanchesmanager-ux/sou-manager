# Contratos Públicos (API Gateway & Webhooks) — Módulo 11

> **Módulo:** `api-publica-webhooks-ecossistema` (Unidade 31/36)
> **Especificação OpenAPI Completa:** `_reversa_sdd/openapi/api-gateway-v1.yaml`

---

## 1. Headers de Autenticação do API Gateway (`v1.8.0`) `🟢 CONFIRMADO`

- `Authorization: Bearer smg_live_<48-hex>` (ou `smg_test_<...>`)
- Códigos de resposta padrão:
  - `401 Unauthorized`: token ausente, inválido, revogado (`revoked_at`) ou expirado (`expires_at`)
  - `403 Forbidden`: API Key válida, porém sem o `ApiScope` exigido pela rota
  - `404 Not Found`: rota desconhecida (`NOT_FOUND`)

### Escopos (`ApiScope` — 10 valores) `🟢 CONFIRMADO`
`appointments:read`, `appointments:write`, `comandas:read`, `comandas:write`, `financial:read`, `customers:read`, `customers:write`, `services:read`, `products:read`, `catalog:read`.

---

## 2. Headers de Entrega Outbound do Webhook Dispatcher `🟢 CONFIRMADO`

| Header | Valor / Descrição |
|---|---|
| `User-Agent` | `SMG-Webhook-Dispatcher/1.0` |
| `X-SMG-Delivery-Id` | ID único da entrega em `webhook_deliveries` |
| `X-SMG-Event` | Tipo do evento disparado |
| `X-SMG-Signature` | Assinatura HMAC-SHA256 gerada com `webhook_subscriptions.secret` |

---

## 3. Contrato Interno Cron → `webhook-dispatcher` `🟢 CONFIRMADO`

- **Header:** `x-worker-secret` comparado em tempo constante (`constantTimeCompare`) contra `SUPABASE_SERVICE_ROLE_KEY`, `EDGE_JWT_SECRET`, `WEBHOOK_DISPATCH_SECRET` ou `WORKER_DISPATCH_SECRET`.
- **Segredos no Vault:** `webhook_dispatcher_url` e `webhook_dispatcher_secret`.

---

## 4. Conectores e Integrações Core (`services/integrationService.ts`) `🟢 CONFIRMADO`

> **Subfase:** 8.5 (`ADR-040`) · **Tipos:** `src/types/integrations.ts` · **UI:** `/ecosystem?tab=integrations` (`components/ecosystem/IntegrationsTab.tsx`).
> **Tabelas (RLS por `tenant_id`):** `public.integration_providers`, `public.tenant_integrations`, `public.integration_sync_logs`.
> **Categorias (`IntegrationCategory`):** `payment_gateway`, `fiscal_erp`, `crm_marketing` · **Auth (`IntegrationAuthType`):** `api_key`, `oauth2`, `webhook_secret`.

| Método | Entrada Principal | Tabela / RPC | Comportamento |
|---|---|---|---|
| `listProviders(category?, client?)` | `category?` | `integration_providers` (`active = true`) | Lista provedores homologados ordenados por `name` |
| `getProviderBySlug(slug, client?)` | `slug` | `integration_providers` | Retorna `null` em `PGRST116` ou slug vazio |
| `listTenantIntegrations(tenantId, client?)` | `tenantId` (obrigatório) | `tenant_integrations` + join `provider` | Nunca seleciona `encrypted_credentials`; retorna `status`, `settings`, `last_synced_at`, `last_error_message` |
| `configureTenantIntegration(input, client?)` | `{ tenantId, providerId, credentials?, settings? }` | `tenant_integrations` (`upsert onConflict: tenant_id,provider_id`) | Ativa conector (`status: 'active'`) e grava `encrypted_credentials` + `settings` |
| `disableTenantIntegration(tenantId, integrationId, client?)` | `tenantId`, `integrationId` | `tenant_integrations` (`update`) | Marca `status = 'disabled'` com filtro duplo `id` + `tenant_id` |
| `recordSyncLog(input, client?)` | `{ tenantId, integrationId, eventType, direction, status, ... }` | RPC `record_integration_sync_event` (fallback: insert em `integration_sync_logs` + update em `tenant_integrations`) | Registra auditoria `inbound`/`outbound` (`success`/`failed`/`ignored`) e atualiza `last_synced_at` / `status` |
| `listSyncLogs(tenantId, integrationId?, limit=50, client?)` | `tenantId`, `integrationId?`, `limit` | `integration_sync_logs` | Histórico descendente de eventos de sincronização |

---

## 5. Marketplace & Extensões (`services/marketplaceService.ts`) `🟢 CONFIRMADO`

> **Subfase:** 8.4 (`ADR-041`) · **Tipos:** `src/types/marketplace.ts` · **UI:** `/ecosystem?tab=marketplace` (`components/ecosystem/MarketplaceTab.tsx`).
> **Tabelas (RLS por `tenant_id`):** `public.marketplace_extensions`, `public.tenant_extensions`, `public.extension_reviews`.
> **Categorias:** `hardware`, `communication`, `fiscal`, `analytics`, `marketing`, `other` · **Pricing:** `free`, `subscription`, `one_time`.

| Método | Entrada Principal | Tabela / RPC | Comportamento |
|---|---|---|---|
| `listExtensions(options?, client?)` | `{ category?, search?, status='published', includeInactive=false, limit=50, offset=0 }` | `marketplace_extensions` | Ordena por `install_count DESC, rating_avg DESC` com busca `ilike` em `name`/`headline` |
| `getExtensionBySlug(slug, client?)` | `slug` | `marketplace_extensions` | Retorna `null` em `PGRST116` ou slug vazio |
| `listTenantInstalledExtensions(tenantId, client?)` | `tenantId` (obrigatório) | `tenant_extensions` (`status = 'active'`) + join `extension` | Lista extensões ativas instaladas pela unidade |
| `listExtensionsForTenant(tenantId, options?, client?)` | `tenantId`, `options?` | `listExtensions` + `listTenantInstalledExtensions` | Mescla catálogo com flags `is_installed` e `installation` |
| `installExtension(tenantId, extensionId, settings={}, client?)` | `tenantId`, `extensionId`, `settings` | RPC `install_marketplace_extension` (fallback: valida `status='published' && active` + upsert em `tenant_extensions`) | Concede `required_scopes` da extensão e ativa instalação |
| `uninstallExtension(tenantId, extensionId, client?)` | `tenantId`, `extensionId` | `tenant_extensions` (`update`) | Marca `status = 'uninstalled'` e `uninstalled_at` |
| `updateExtensionSettings(tenantId, extensionId, newSettings, client?)` | `tenantId`, `extensionId`, `newSettings` | `tenant_extensions` (`update`) | Persiste objeto JSONB `settings` isolado por tenant |
| `listExtensionReviews(extensionId, client?)` | `extensionId` | `extension_reviews` | Lista avaliações ordenadas por `created_at DESC` |
| `submitReview(tenantId, extensionId, userId, rating, comment?, client?)` | `rating` inteiro `1..5` | `extension_reviews` (`upsert onConflict: extension_id,tenant_id`) | Valida intervalo `1..5` e cria/atualiza avaliação única por tenant |

---

## 6. Enterprise: Trilho Forense & Portabilidade LGPD (`services/enterpriseService.ts`) `🟢 CONFIRMADO`

> **Subfase:** 8.10 (`ADR-043`) · **Tipos:** `src/types/enterprise.ts` · **UI:** `/ecosystem?tab=enterprise` (`components/ecosystem/EnterpriseTab.tsx`).
> **Tabelas (RLS por `tenant_id`):** `public.enterprise_audit_logs` (**append-only imutável**, sem UPDATE/DELETE), `public.enterprise_data_exports`.
> **Categorias de auditoria:** `security`, `financial`, `compliance_lgpd`, `operational`, `system` · **Severidades:** `info`, `warning`, `critical`.
> **Tipos de exportação (`ExportType`):** `customers_lgpd`, `financial_ledger`, `appointments_history`, `full_backup`.

| Método | Entrada Principal | Tabela / RPC | Comportamento |
|---|---|---|---|
| `listAuditLogs(tenantId, filters={}, page=1, pageSize=20, client?)` | `tenantId`, `{ category?, severity?, action?, resource_type?, from_date?, to_date?, search? }` | `enterprise_audit_logs` (`count: 'exact'`) | Paginação limitada a `1..100` itens, ordenação `created_at DESC`, busca `or` em `action`/`resource_type`/`actor_email` |
| `recordAuditEvent(input, client?)` | `{ action, category, severity='info', resource_type='system', ... }` | RPC `record_enterprise_audit_event` (`SECURITY DEFINER`) | Valida categoria/severidade permitidas e grava registro imutável |
| `requestDataExport(input, client?)` | `{ tenant_id?, export_type, expires_days=7 }` | RPC `request_enterprise_data_export` (`SECURITY DEFINER`) | Normaliza `expires_days` para `1..30` (default `7`) e gera auto-auditoria LGPD |
| `listDataExports(tenantId, client?)` | `tenantId` (obrigatório) | `enterprise_data_exports` | Histórico descendente com `status`, `record_count`, `file_url`, `file_checksum_sha256` e `expires_at` |
| `getExportById(exportId, tenantId?, client?)` | `exportId`, `tenantId?` | `enterprise_data_exports` (`maybeSingle`) | Consulta pontual de status e metadados |
| `updateExportStatus(exportId, status, metadata?, client?)` | `exportId`, `status`, `{ recordCount?, fileUrl?, checksumSha256?, completedAt? }` | `enterprise_data_exports` (`update`) | Uso de worker/job para concluir ou falhar exportação |

---

## 7. Motor Fiscal NFS-e (`domain/fiscal/*`) — Piloto / Homologação `🟢 CONFIRMADO`

> **Status comercial (`Q-10` / `FIN-003`):** piloto/homologação. A rota `/fiscal` e o item de menu foram deliberadamente removidos em produção (`App.tsx`, `Sidebar.tsx`) para cumprir a política **Zero Mock** até homologação de provedor fazendário real.
> **Artefatos:** `domain/fiscal/{fiscalService,fiscalTrigger,fiscalRepository}.ts`, `domain/fiscal/providers/mockFiscalProvider.ts`, `pages/Fiscal.tsx`.

### Fluxo de Emissão (`FiscalService.issueNfse`)
1. **Idempotência estrita:** monta `idempotency_key = "nfse_${tenantId}_${comandaId}"` e consulta `repo.findByIdempotencyKey`; se já existir com `status === 'issued'`, retorna imediatamente sem reemitir.
2. **Configurações do prestador:** carrega `fiscal_settings` do tenant (fallback default: CNAE `9602-5/01`, item `14.01`, Simples Nacional, `aliquota_iss = 2.0%`, `auto_issue_on_close = false`, `environment = 'sandbox'`).
3. **Cálculo de ISS:** `valor_iss = Math.round(((valorServicos * aliquotaIss) / 100) * 100) / 100`.
4. **Persistência de estado:** grava rascunho `processing` em `comanda_fiscal_invoices` → chama `provider.issueInvoice(settings, invoiceDraft)` → atualiza para `issued` (com `numero_nfse`, `codigo_verificacao`, `pdf_url`, `xml_url`, `issued_at`) ou `rejected` (com `erro_mensagem`). `retryInvoice(tenantId, invoiceId)` reprocessa apenas notas não emitidas.
5. **Disparo assíncrono (`triggerAsyncFiscalEmission`):** IIFE desacoplada chamada após fechamento de comanda; retorna imediatamente sem bloquear o caixa/checkout, só emitindo se `valorTotal > 0` e `settings.auto_issue_on_close === true`.

### Pré-requisitos para Evolução à Produção Real (Sob Demanda do PO)
- Definição comercial do provedor fazendário real (ex.: Focus NFe, Nuvem Fiscal, eNotas ou ERP fiscal).
- Aprovação de **ADR** + criação de **Edge Function** dedicada no Supabase para manter credenciais/certificado A1 exclusivamente server-side (nunca no cliente React), substituindo `MockFiscalProvider` por uma interface `FiscalProvider` injetada.
