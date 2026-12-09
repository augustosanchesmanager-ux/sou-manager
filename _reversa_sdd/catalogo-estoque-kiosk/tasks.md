# Plano de Tarefas (Backlog Técnico) — Módulo 7: Catálogo, Estoque 360 e Autoatendimento (Kiosk)

> **Módulo:** `catalogo-estoque-kiosk` (Unidade 19/36 — Módulo Pai)
> **Nota de Governança:** Qualquer alteração de código, RPC ou migration decorrente deste backlog exige frente formal autorizada pelo PO e ADR quando estrutural (`AGENTS.md`).

---

## 1. Tarefas Críticas de Segurança e Consistência (P0)

- [ ] **T-07.01 — Corrigir Fail-Open em `StockRepository.validateManagerPin`** `🟢 CONFIRMADO`
  - **Alvo:** `domain/stock/stockRepository.ts:506-529`
  - **Ação:** Remover fallback `return normalized.length >= 6;` em produção; retornar `false` (ou lançar erro explícito) sempre que a RPC `validate_audit_pin` falhar ou retornar valor não booleano. Restringir bypass apenas quando `isLocalDemoEnabled()` for `true`.
  - **Critério de Aceite:** Teste unitário garantindo que erro de RPC resulta em `false`.

- [ ] **T-07.02 — Unificar Persistência do Estoque 360 no PostgreSQL (Eliminar Split-Brain)** `🟢 CONFIRMADO`
  - **Alvo:** `domain/stock/stockRepository.ts:23-24, 187-209, 480-616`
  - **Ação:** Persistir `adjustInventoryWithPin`, consumo interno e leitura de `listStockMovements` diretamente em `public.products` e `public.inventory_movements` (via RPC transacional ou queries escopadas com RLS), remover retorno de `prod-seed-1..6` em produção quando `data.length === 0` e invalidar/remover cache stale `inMemoryProducts`.
  - **Critério de Aceite:** Ajuste manual e venda de comanda refletem imediatamente no mesmo registro PostgreSQL entre sessões/abas.

- [ ] **T-07.03 — Hardening de Tenant na RPC `apply_inventory_sale_for_comanda`** `🟢 CONFIRMADO`
  - **Alvo:** Nova migration timestampada em `supabase/migrations/` (aprovação explícita do PO obrigatória)
  - **Ação:** Adicionar verificação de pertencimento de `auth.uid()` ao `p_tenant_id` (via `current_tenant_id_from_auth_uid()` / `current_is_super_admin_from_auth_uid()`) antes de processar baixa de comanda.
  - **Critério de Aceite:** Chamada cross-tenant autenticada é rejeitada com erro de autorização.

---

## 2. Tarefas de Correção Alta/Média (P1 / P2)

- [ ] **T-07.04 — Corrigir `getTenantBySlugOrId` e Erros Silenciados no `KioskRepositoryImpl`** `🟢 CONFIRMADO`
  - **Alvo:** `domain/kiosk/repository.ts:134-210`
  - **Ação:** Validar formato UUID antes de consultar `id` (ou fazer query condicional `.eq('id', identifier)` vs `.eq('slug', identifier)`), adicionar `.eq('tenant_id', tenantId)` em `toggleDeviceActive` e `deleteDevice`, e propagar todos os `{ error }` retornados pelo Supabase.
  - **Critério de Aceite:** Slug não-UUID não gera `22P02`; falha de banco exibe erro na UI.

- [ ] **T-07.05 — Corrigir Rearmamento do Timer de Modo Ambiente no `KioskPage`** `🟢 CONFIRMADO`
  - **Alvo:** `pages/kiosk/KioskPage.tsx:106-117`
  - **Ação:** Incluir `showAmbient` (ou contador de atividade) nas dependências do `useEffect` do timer de 15 segundos com cleanup adequado de `clearTimeout`.
  - **Critério de Aceite:** Após tocar na tela em modo ambiente e ficar 15s sem interação em `home`, o modo ambiente volta a ativar.

---

## 3. Cobertura de Testes Recomendada

- **Unitários (`domain/stock/`):**
  - `should_return_false_when_validate_audit_pin_rpc_fails()`
  - `should_not_fallback_to_seed_products_when_production_database_returns_empty()`
  - `should_classify_stock_alerts_correctly_in_stock_engine()`
- **Unitários (`domain/kiosk/`):**
  - `should_query_by_slug_without_uuid_cast_error_when_identifier_is_slug()`
  - `should_throw_error_when_kiosk_device_mutation_fails()`
- **Integração / SQL:**
  - Validar rejeição cross-tenant e idempotência em `apply_inventory_sale_for_comanda`.
