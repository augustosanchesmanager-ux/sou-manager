# Tarefas — Sub-unidade: Estoque 360 e Baixa de Vendas

> **Sub-unidade:** `catalogo-estoque-kiosk/estoque-360-baixa-vendas` (Unidade 20/36)

---

## Backlog de Execução

- [ ] **ST-07A.01 — Corrigir `validateManagerPin` para Fail-Closed** (`domain/stock/stockRepository.ts:506-529`)
  - Remover `return normalized.length >= 6;` fora de `isLocalDemoEnabled()`.
  - Garantir log estruturado (sem vazar o valor do PIN) em caso de falha da RPC.
- [ ] **ST-07A.02 — Eliminar Seed Demo Fallback em Produção** (`domain/stock/stockRepository.ts:187-209`)
  - Retornar lista vazia `[]` quando `products` tiver 0 linhas no banco real.
  - Remover bypass de cache `inMemoryProducts` para consultas em produção.
- [ ] **ST-07A.03 — Migrar `adjustInventoryWithPin`, Consumo Interno e `listStockMovements` para PostgreSQL** (`domain/stock/stockRepository.ts:480-616`)
  - Substituir leitura/escrita de `localStorage` (`smg.stock360.<tenantId>`) por RPC/queries escopadas em `public.products` e `public.inventory_movements`.
- [ ] **ST-07A.04 — Adicionar Validação de Tenant em `apply_inventory_sale_for_comanda`** (nova migration + aprovação PO)
  - Validar que `auth.uid()` pertence a `p_tenant_id` (ou é super admin) dentro da função `SECURITY DEFINER`.
- [ ] **ST-07A.05 — Suíte de Testes Unitários (`domain/stock/`)**
  - Testar `stockEngine.ts` (limites de `min_stock`, estoque zerado, negativo, valorização).
  - Testar `stockRepository.ts` com mocks do cliente Supabase garantindo comportamento fail-closed e ausência de seed fallback.
