# Requisitos — Módulo 7: Catálogo, Estoque 360 e Autoatendimento (Kiosk)

> **Módulo:** `catalogo-estoque-kiosk` (Unidade 19/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `estoque-360-baixa-vendas/` (Unidade 20/36 — Motor de Estoque 360, Inventário com PIN e Baixa por Comanda)
> - `autoatendimento-kiosk/` (Unidade 21/36 — Totem/Kiosk de Autoatendimento, QR Dinâmico e Gestão de Dispositivos)
> **Fontes de Evidência:** `domain/stock/stockEngine.ts`, `domain/stock/stockRepository.ts`, `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql`, `domain/kiosk/repository.ts`, `pages/kiosk/KioskPage.tsx`, `_reversa_sdd/code-analysis.md`, `_reversa_sdd/data-dictionary.md`, `_reversa_sdd/flowcharts/catalog-stock-kiosk.md`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 7 centraliza o **catálogo operacional da barbearia** (serviços, produtos de revenda e insumos de uso interno), o **controle de estoque 360** (alertas de reposição, consumo interno, inventário auditado com PIN gerencial e baixa automática de produtos vendidos em comandas) e o **canal físico de autoatendimento (Kiosk/Totem)** para check-in, agendamento presencial e exibição de mídia ambiente (`ambient_images`). `🟢 CONFIRMADO` (`domain/stock/stockEngine.ts:1-141`, `domain/kiosk/repository.ts:1-220`, `pages/kiosk/KioskPage.tsx:1-160`).

### Fronteiras de Domínio
- **Entrada:**
  - Gestão de serviços e produtos no backoffice (Manager/Admin).
  - Fechamento de comanda no Módulo 3 (`comandas-checkout-pdv`) disparando baixa de estoque via RPC `apply_inventory_sale_for_comanda`. `🟢 CONFIRMADO` (`supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73-119`).
  - Interação presencial de clientes no Totem/Kiosk via rota pública/dedicada de dispositivo (`KioskPage.tsx`). `🟢 CONFIRMADO` (`pages/kiosk/KioskPage.tsx:1-160`).
- **Saída:**
  - Movimentações de estoque (`inventory_movements`), alertas de ruptura/reposição (`StockEngine`), ajustes auditados e sessões/dispositivos de Kiosk (`kiosk_devices`). `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-07.01 — Catálogo de Serviços e Produtos Multi-Tenant `🟢 CONFIRMADO`
- O sistema deve manter catálogo isolado por `tenant_id` separando **serviços** (duração, preço, categoria, comissão base) e **produtos** (SKU/código, estoque atual `stock_quantity`, estoque mínimo `min_stock`, preço de venda, custo, tipo revenda vs. uso interno).
- **Evidência:** `domain/stock/stockRepository.ts:180-220`, `_reversa_sdd/data-dictionary.md:379-417`.

### RF-07.02 — Motor de Estoque 360 e Classificação de Ruptura `🟢 CONFIRMADO`
- O motor puro `stockEngine.ts` deve classificar o status de cada produto (`OK`, `LOW`, `CRITICAL`/`OUT_OF_STOCK`), calcular métricas agregadas de valorização de estoque e gerar recomendações de reposição sem efeitos colaterais de I/O.
- **Evidência:** `domain/stock/stockEngine.ts:1-141`.

### RF-07.03 — Baixa Automática de Estoque no Fechamento de Comanda `🟢 CONFIRMADO`
- Ao liquidar uma comanda contendo itens de produto, a RPC transacional `apply_inventory_sale_for_comanda` deve debitar o estoque na tabela `public.products` e registrar movimentações correspondentes em `public.inventory_movements`, com proteção de idempotência por comanda.
- **Evidência:** `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73-240`.

### RF-07.04 — Ajuste Manual de Inventário com PIN Gerencial e Consumo Interno `🟢 CONFIRMADO`
- Operações sensíveis de inventário (ajuste positivo/negativo, perda/quebra) devem exigir validação prévia de PIN gerencial (`validateManagerPin` → RPC `validate_audit_pin`).
- O registro de consumo interno (insumos usados no salão) deve deduzir saldo e registrar movimentação auditável.
- **Evidência:** `domain/stock/stockRepository.ts:480-616`.
- **Achado Crítico (Bug Real):** Ver **R-07.C1** e **R-07.C2** na Seção 4 (fail-open no PIN e persistência apenas em memória/`localStorage`).

### RF-07.05 — Autoatendimento Presencial (Kiosk / Totem) e Modo Ambiente `🟢 CONFIRMADO`
- O Totem deve carregar o contexto da barbearia a partir do identificador (`slug` ou `id` do tenant) via `KioskRepositoryImpl.getTenantBySlugOrId`.
- Deve gerenciar múltiplos dispositivos físicos (`kiosk_devices`: criação, ativação/desativação, exclusão) e limites de QR Code dinâmico (`updateTotemQrLimits`).
- Após 15 segundos de inatividade na tela inicial (`home`), se o tenant possuir `ambient_images`, o Kiosk deve ativar o descanso de tela ambiente (`showAmbient = true`), saindo ao toque (`handleActivity`).
- **Evidência:** `domain/kiosk/repository.ts:134-210`, `pages/kiosk/KioskPage.tsx:100-160`.

---

## 3. Requisitos Não-Funcionais (RNF)

| ID | Categoria | Requisito | Status / Evidência |
|---|---|---|---|
| **RNF-07.01** | Isolamento Multi-Tenant | Todas as consultas e mutações de produtos, movimentações e dispositivos Kiosk devem restringir explicitamente `tenant_id` no cliente e via RLS no banco. | `🔴 LACUNA` — `toggleDeviceActive` e `deleteDevice` omitem `.eq('tenant_id', tenantId)` (`domain/kiosk/repository.ts:200-208`); `apply_inventory_sale_for_comanda` não valida vínculo de `auth.uid()` ao `p_tenant_id` (`20260602031543:73-119`). |
| **RNF-07.02** | Segurança (Fail-Closed) | Falha de rede ou erro na RPC `validate_audit_pin` deve **sempre negar** o ajuste de inventário (fail-closed). | `🔴 LACUNA` — Implementação atual é **fail-open** (`domain/stock/stockRepository.ts:506-529`). |
| **RNF-07.03** | Consistência de Dados | Saldo de estoque exibido no front e baixas de venda devem compartilhar a mesma fonte da verdade (PostgreSQL `products` + `inventory_movements`). | `🔴 LACUNA` — Split entre PostgreSQL (baixa de comanda) e `inMemoryProducts`/`localStorage` (ajustes manuais e consumo interno) (`domain/stock/stockRepository.ts:23-24, 534-616`). |
| **RNF-07.04** | Confiabilidade de UX (Kiosk) | Erros de mutação em dispositivos/QR devem ser propagados à UI e o timer de descanso de tela deve reiniciar após cada interação. | `🔴 LACUNA` — `KioskRepositoryImpl` engole `{ error }` (`domain/kiosk/repository.ts:150-208`) e `KioskPage.tsx:106-117` não reinicia o timer de 15s ao limpar `showAmbient`. |

---

## 4. Riscos Críticos e Débitos Técnicos Confirmados no Código

> Todos os itens abaixo foram confirmados diretamente na leitura do código-fonte e exigem decisão/correção em frente própria (ver `questions.md`).

1. **`R-07.C1` (CRÍTICO — Segurança / Fail-Open no PIN Gerencial):** `🟢 CONFIRMADO`
   Em `domain/stock/stockRepository.ts:506-529`, `validateManagerPin` tenta chamar `supabase.rpc('validate_audit_pin', ...)`. Em caso de exceção, erro da RPC ou retorno não booleano, o fluxo cai no `return normalized.length >= 6;` (linha `528`), **aprovando qualquer PIN com 6 ou mais dígitos em produção**.
2. **`R-07.C2` (CRÍTICO — Split-Brain de Persistência no Estoque 360):** `🟢 CONFIRMADO`
   Em `domain/stock/stockRepository.ts:23-24, 187-189, 207-209, 480-500, 534-616`:
   - `listProducts` retorna cache em memória `inMemoryProducts.get(tenantId)` mesmo em produção (dados potencialmente obsoletos) e, se o banco retornar `0` linhas, faz fallback para **produtos demo hardcoded (`prod-seed-1..6`)**.
   - `adjustInventoryWithPin`, `listStockMovements` e consumo interno escrevem apenas em memória e `localStorage` (`smg.stock360.<tenantId>`), **nunca persistindo no PostgreSQL**. Enquanto isso, `apply_inventory_sale_for_comanda` atualiza `public.products` e `public.inventory_movements`.
3. **`R-07.C3` (CRÍTICO — Ausência de Checagem de Pertencimento de Tenant na RPC `SECURITY DEFINER`):** `🟢 CONFIRMADO`
   Em `supabase/migrations/20260602031543_create_inventory_movements_and_comanda_stock_settlement.sql:73-119`, `apply_inventory_sale_for_comanda` verifica `v_auth_uid IS NOT NULL` e `p_created_by_user_id IS NOT DISTINCT FROM v_auth_uid`, mas **não verifica se `v_auth_uid` pertence ao `p_tenant_id`** informado.
4. **`R-07.H1` (ALTO — PostgREST `.or()` Injection/Erro `22P02` e Falta de `tenant_id` no Kiosk):** `🟢 CONFIRMADO`
   Em `domain/kiosk/repository.ts:137`, `getTenantBySlugOrId` interpola `identifier` diretamente em `.or('slug.eq.${identifier},id.eq.${identifier}')`, causando erro de sintaxe PostgREST para caracteres especiais e erro PostgreSQL `22P02` (invalid UUID) quando `identifier` é um slug não-UUID comparado à coluna `id`. Além disso, `toggleDeviceActive` (`200-204`) e `deleteDevice` (`206-208`) não filtram por `tenant_id` e todas as mutações ignoram `{ error }`.
5. **`R-07.M1` (MÉDIO — Timer de Descanso de Tela não Reinicia no Kiosk):** `🟢 CONFIRMADO`
   Em `pages/kiosk/KioskPage.tsx:106-117`, `handleActivity` define `showAmbient = false`, mas o `useEffect` depende apenas de `[view, tenant.ambient_images]` e não de `showAmbient`, impedindo o rearmamento do timer de 15s após o primeiro toque na tela `home`.

---

## 5. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: Governança Integrada de Catálogo, Estoque 360 e Kiosk

  Cenário: Baixa automática de produto ao fechar comanda
    Dado que o tenant possui o produto "Pomada Matte" com stock_quantity = 10 no PostgreSQL
    Quando uma comanda contendo 2 unidades de "Pomada Matte" é liquidada
    Então a RPC apply_inventory_sale_for_comanda deve atualizar stock_quantity para 8
    E deve registrar uma movimentação de saída em public.inventory_movements vinculada à comanda

  Cenário: Rejeição segura de ajuste de inventário quando validação de PIN falha
    Dado que um usuário tenta ajustar manualmente o inventário com PIN "999999"
    Quando a RPC validate_audit_pin retorna erro ou indisponibilidade
    Então o sistema deve rejeitar o ajuste (comportamento alvo fail-closed; atualmente falha em aberto — ver R-07.C1)

  Cenário: Carregamento de contexto de Totem por slug válido
    Dado que o Totem acessa a rota do tenant pelo slug "barbearia-central"
    Quando o KioskRepository resolve o tenant
    Então deve consultar por slug sem provocar erro de cast UUID na coluna id (ver R-07.H1)
```
