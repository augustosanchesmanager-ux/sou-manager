# Design Técnico — Módulo 7: Catálogo, Estoque 360 e Autoatendimento (Kiosk)

> **Módulo:** `catalogo-estoque-kiosk` (Unidade 19/36 — Módulo Pai)
> **Arquitetura:** React 19 + TypeScript (Domínio Puro + Repositórios Supabase) + PostgreSQL RPC (`SECURITY DEFINER`)
> **Referências:** `domain/stock/stockEngine.ts`, `domain/stock/stockRepository.ts`, `domain/kiosk/repository.ts`, `pages/kiosk/KioskPage.tsx`, `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql`.

---

## 1. Arquitetura de Componentes e Fluxo de Dados

O módulo divide-se em dois subdomínios com acoplamento distinto ao PostgreSQL:
1. **Estoque 360 (`domain/stock/`):** motor puro de cálculo (`stockEngine.ts`) + repositório híbrido (`stockRepository.ts`) + RPC transacional de baixa por comanda (`apply_inventory_sale_for_comanda`). `🟢 CONFIRMADO`.
2. **Autoatendimento Kiosk (`domain/kiosk/` + `pages/kiosk/`):** repositório de dispositivos/configuração (`KioskRepositoryImpl`) + máquina de estados visual de totem (`KioskPage.tsx`). `🟢 CONFIRMADO`.

```mermaid
flowchart TD
    UI_Stock["UI Backoffice Estoque 360"] --> Repo_Stock["StockRepository (domain/stock/stockRepository.ts)"]
    Repo_Stock --> Engine["StockEngine (domain/stock/stockEngine.ts)"]
    Repo_Stock -->|"listProducts (leitura inicial)"| PG_Prod["PostgreSQL: public.products"]
    Repo_Stock -->|"adjustInventoryWithPin / consumo interno (BUG SPLIT)"| LocalMem["inMemoryProducts + localStorage (smg.stock360)"]
    Repo_Stock -->|"validateManagerPin (BUG FAIL-OPEN)"| RPC_Pin["RPC: validate_audit_pin"]

    M3_Checkout["Modulo 3: Fechamento de Comanda"] --> RPC_Sale["RPC: apply_inventory_sale_for_comanda"]
    RPC_Sale --> PG_Prod
    RPC_Sale --> PG_Mov["PostgreSQL: public.inventory_movements"]

    UI_Kiosk["KioskPage (pages/kiosk/KioskPage.tsx)"] --> Repo_Kiosk["KioskRepositoryImpl (domain/kiosk/repository.ts)"]
    Repo_Kiosk --> PG_Tenant["PostgreSQL: public.tenants"]
    Repo_Kiosk --> PG_Dev["PostgreSQL: public.kiosk_devices"]
```

---

## 2. Modelo de Dados (Tabelas Principais)

| Tabela | Schema | Responsabilidade | Evidência |
|---|---|---|---|
| `products` | `public` (ou schema de domínio se multi-schema ativo) | Catálogo de produtos, preços, `stock_quantity`, `min_stock`, flags de revenda/insumo | `20260602031543`, `_reversa_sdd/data-dictionary.md:379-417` `🟢 CONFIRMADO` |
| `inventory_movements` | `public` | Ledger de entradas, saídas por venda de comanda, ajustes e consumo interno | `20260602031543:1-70` `🟢 CONFIRMADO` |
| `services` | `public` | Catálogo de serviços da barbearia (duração, preço, categoria) | `_reversa_sdd/data-dictionary.md:379-417` `🟢 CONFIRMADO` |
| `kiosk_devices` | `public` | Registro de totens/tablets vinculados ao `tenant_id`, status ativo/inativo e configurações | `domain/kiosk/repository.ts:150-210` `🟢 CONFIRMADO` |
| `tenants` | `public` | Metadados de Kiosk (`slug`, `ambient_images`, limites de QR do totem) | `domain/kiosk/repository.ts:134-160`, `pages/kiosk/KioskPage.tsx:100-120` `🟢 CONFIRMADO` |

---

## 3. Contratos Principais

### 3.1 `StockRepository` (`domain/stock/stockRepository.ts`) `🟢 CONFIRMADO`
- `listProducts(tenantId)`: retorna `inMemoryProducts.get(tenantId)` se já populado; caso contrário consulta Supabase `products` e, se vier vazio (`data.length === 0`), popula com 6 itens demo hardcoded (`prod-seed-1..6`).
- `validateManagerPin(tenantId, pin)`: chama `supabase.rpc('validate_audit_pin', ...)`; em erro ou retorno não-booleano, executa fallback inseguro `return normalized.length >= 6;` (`line 528`).
- `adjustInventoryWithPin(...)` / `registerInternalConsumption(...)` / `listStockMovements(...)`: operam sobre `inMemoryProducts`, `inMemoryMovements` e `localStorage` (`smg.stock360.<tenantId>`).

### 3.2 `apply_inventory_sale_for_comanda` (PostgreSQL RPC) `🟢 CONFIRMADO`
- Definida em `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73-240`.
- `SECURITY DEFINER`, recebe `p_tenant_id`, `p_comanda_id`, `p_created_by_user_id`.
- Valida `auth.uid() IS NOT NULL` e correspondência de `p_created_by_user_id`, mas não checa vínculo de `auth.uid()` ao `p_tenant_id` (`R-07.C3`).

### 3.3 `KioskRepositoryImpl` (`domain/kiosk/repository.ts`) `🟢 CONFIRMADO`
- `getTenantBySlugOrId(identifier)`: usa `.or('slug.eq.${identifier},id.eq.${identifier}')` (`line 137`) — vulnerável a erro `22P02` em slugs e injeção de filtro PostgREST.
- `createDevice`, `toggleDeviceActive`, `deleteDevice`, `updateTotemQrLimits`: executam chamadas ao Supabase sem validar `if (error) throw error`, e `toggleDeviceActive`/`deleteDevice` não passam `.eq('tenant_id', tenantId)`.

---

## 4. Pontos de Integração com Outros Módulos

- **Módulo 1 (`autenticacao-acesso-tenant`):** resolução de `tenant_id`, guards de acesso (`ManagerRoute` para gestão de estoque e dispositivos Kiosk). `🟢 CONFIRMADO`.
- **Módulo 2 (`agenda-agendamento-publico`):** fluxo de agendamento/check-in a partir do Totem Kiosk. `🟡 INFERIDO` (`pages/kiosk/KioskPage.tsx`).
- **Módulo 3 (`comandas-checkout-pdv`):** liquidação de comanda dispara `apply_inventory_sale_for_comanda`. `🟢 CONFIRMADO` (`20260602031543`).
- **Módulo 4 (`financeiro-fechamento-caixa`):** custo de insumos e receita de revenda impactam margem operacional. `🟡 INFERIDO`.
