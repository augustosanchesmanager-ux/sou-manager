# Design Técnico — Sub-unidade: Estoque 360 e Baixa de Vendas

> **Sub-unidade:** `catalogo-estoque-kiosk/estoque-360-baixa-vendas` (Unidade 20/36)
> **Artefatos de Código:** `domain/stock/stockEngine.ts`, `domain/stock/stockRepository.ts`, `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql`.

---

## 1. Diagrama de Sequência — Split Atual vs. Fluxo Transacional

```mermaid
sequenceDiagram
    participant UI as "UI Estoque 360"
    participant Repo as "StockRepository"
    participant RPC as "Supabase RPC"
    participant PG as "PostgreSQL (products / inventory_movements)"
    participant LS as "inMemory + localStorage"

    Note over UI,LS: Fluxo 1 - Ajuste Manual com PIN (Estado Atual com Bugs R-07.C1 e R-07.C2)
    UI->>Repo: adjustInventoryWithPin(tenantId, productId, delta, pin)
    Repo->>RPC: rpc("validate_audit_pin", ...)
    alt "RPC erro ou retorno nao booleano (BUG FAIL-OPEN)"
        Repo->>Repo: fallback normalized.length >= 6
    end
    Repo->>LS: Atualiza inMemoryProducts + inMemoryMovements + smg.stock360
    Note right of PG: PostgreSQL NAO e atualizado neste fluxo

    Note over RPC,PG: Fluxo 2 - Baixa de Venda de Comanda (Transacional Real)
    RPC->>PG: apply_inventory_sale_for_comanda(p_tenant_id, p_comanda_id, p_created_by_user_id)
    PG->>PG: Verifica auth.uid() (sem checar vinculo ao p_tenant_id - R-07.C3)
    PG->>PG: Debita public.products e insere public.inventory_movements
```

---

## 2. Estrutura de Módulos e Responsabilidades

| Arquivo | Responsabilidade | Observações Forenses |
|---|---|---|
| `domain/stock/stockEngine.ts` (`1-141`) | Regras puras de classificação de ruptura, giro, valorização e alertas de reposição | Código limpo, testável, sem acoplamento a Supabase `🟢 CONFIRMADO` |
| `domain/stock/stockRepository.ts` (`1-619`) | Leitura de catálogo, PIN gerencial, consumo interno e ajuste manual | Contém cache global `inMemoryProducts` (`23-24`), seed fallback (`207-209`), PIN fail-open (`506-529`) e escrita apenas local (`480-616`) `🟢 CONFIRMADO` |
| `supabase/migrations/20260602031543_...sql` (`70-240`) | Schema de `inventory_movements` e RPC `apply_inventory_sale_for_comanda` | `SECURITY DEFINER`; precisa de guard `current_tenant_id_from_auth_uid()` (`R-07.C3`) `🟢 CONFIRMADO` |

---

## 3. Recomendações de Refatoração Alvo (Estado Desejado)

1. **Fonte Única de Verdade no PostgreSQL:** Criar RPCs dedicadas `adjust_inventory_with_pin` e `register_internal_consumption` (executando validação de PIN + atualização de `products` + inserção em `inventory_movements` na mesma transação SQL). `🟡 INFERIDO`.
2. **Remoção de Cache Global Stale:** Remover `inMemoryProducts` como fonte primária em produção ou restringi-lo explicitamente ao `isLocalDemoEnabled()`. `🟢 CONFIRMADO`.
3. **Fail-Closed no PIN:** Em `validateManagerPin`, retornar `false` em qualquer erro de RPC fora do modo demo local. `🟢 CONFIRMADO`.
