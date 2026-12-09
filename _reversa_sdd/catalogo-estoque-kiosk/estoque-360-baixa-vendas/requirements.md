# Requisitos — Sub-unidade: Estoque 360 e Baixa de Vendas

> **Sub-unidade:** `catalogo-estoque-kiosk/estoque-360-baixa-vendas` (Unidade 20/36)
> **Módulo Pai:** `catalogo-estoque-kiosk`
> **Fontes de Evidência:** `domain/stock/stockEngine.ts:1-141`, `domain/stock/stockRepository.ts:1-250, 480-619`, `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:70-240`.

---

## 1. Escopo Funcional

Esta sub-unidade especifica o motor analítico de estoque (`StockEngine`), o repositório de gestão de inventário (`StockRepository`) e o mecanismo transacional de baixa automática de produtos vendidos em comandas (`apply_inventory_sale_for_comanda`). `🟢 CONFIRMADO`.

---

## 2. Regras de Negócio (RN)

### RN-07A.01 — Classificação de Saúde de Estoque (Motor Puro) `🟢 CONFIRMADO`
- Implementada em `domain/stock/stockEngine.ts:1-141`.
- Avalia `stock_quantity` contra `min_stock` para cada item do catálogo, classificando níveis de criticidade (ruptura/zerado, estoque baixo/alerta, saudável) e calculando indicadores agregados de reposição e valor imobilizado (custo vs. preço de venda).
- Função pura determinística: não depende de rede, relógio ou estado global.

### RN-07A.02 — Baixa Transacional de Estoque por Comanda (`apply_inventory_sale_for_comanda`) `🟢 CONFIRMADO`
- Implementada em `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73-240`.
- Requer usuário autenticado (`v_auth_uid := auth.uid(); IF v_auth_uid IS NULL THEN RAISE EXCEPTION ...`) e consistência entre `p_created_by_user_id` e `v_auth_uid`.
- Percorre os itens de produto da comanda informada (`p_comanda_id`), debita `stock_quantity` em `public.products` e grava registros auditáveis em `public.inventory_movements` vinculados à comanda, evitando duplicidade de baixa na mesma comanda.
- **Falha de Segurança Identificada (`R-07.C3`):** `🔴 LACUNA` — A função `SECURITY DEFINER` não valida se `v_auth_uid` pertence ao `p_tenant_id` fornecido.

### RN-07A.03 — Validação de PIN Gerencial para Ajustes de Inventário `🟢 CONFIRMADO`
- Implementada em `domain/stock/stockRepository.ts:506-529`.
- Normaliza o PIN informado e invoca `supabase.rpc('validate_audit_pin', ...)`.
- **Bug Crítico (`R-07.C1`):** Em caso de erro da RPC ou retorno não-booleano, o código executa `return normalized.length >= 6;` (`line 528`), aprovando qualquer PIN de 6+ dígitos em modo fail-open.

### RN-07A.04 — Cache em Memória, Fallback de Seed e Persistência Local `🟢 CONFIRMADO`
- Implementada em `domain/stock/stockRepository.ts:23-24, 187-209, 480-616`.
- `listProducts(tenantId)` retorna `inMemoryProducts.get(tenantId)` se presente, ignorando alterações feitas no banco por outras sessões ou pela RPC de venda.
- Quando a query em `products` retorna 0 registros (`data.length === 0`), o repositório injeta 6 produtos demo hardcoded (`prod-seed-1..6`) (`lines 207-209`).
- `adjustInventoryWithPin` (`534-596`), consumo interno (`480-500`) e `listStockMovements` (`610-616`) leem e gravam exclusivamente em `inMemoryProducts`/`inMemoryMovements` + `localStorage` (`smg.stock360.<tenantId>`), causando divergência real em relação ao PostgreSQL (`R-07.C2`).

---

## 3. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Estoque 360 e Baixa Automática de Vendas

  Cenário: Cálculo puro de alertas de reposição no StockEngine
    Dado uma lista de produtos com stock_quantity igual a 0, abaixo de min_stock e acima de min_stock
    Quando o StockEngine processa o resumo de estoque
    Então deve classificar corretamente os itens em ruptura, baixo e normal sem mutar o array de entrada

  Cenário: Idempotência da baixa de estoque na liquidação da comanda
    Dado que a comanda "CMD-100" já teve sua baixa processada por apply_inventory_sale_for_comanda
    Quando apply_inventory_sale_for_comanda for chamada novamente para "CMD-100"
    Então o estoque em public.products não deve ser debitado em duplicidade

  Cenário: Rejeição de ajuste de inventário quando validate_audit_pin falha (estado alvo)
    Dado que a RPC validate_audit_pin retorna erro de conexão ou exceção
    Quando adjustInventoryWithPin chama validateManagerPin em produção
    Então deve retornar false e impedir a alteração do saldo (substituindo o fallback atual da linha 528)
```
