# Questões em Aberto e Decisões Pendentes — Módulo 7: Catálogo, Estoque 360 e Kiosk

> **Módulo:** `catalogo-estoque-kiosk` (Unidade 19/36)
> **Destinatário:** Augusto (PO) / Arquitetura SMG

---

## Q-07.01 — Persistência Real de Ajustes Manuais e Consumo Interno no Estoque 360 `🔴 LACUNA`
- **Evidência:** `domain/stock/stockRepository.ts:480-616` persiste ajustes de inventário (`adjustInventoryWithPin`) e consumo interno apenas em `inMemoryProducts`/`localStorage` (`smg.stock360.<tenantId>`), enquanto vendas de comanda baixam `public.products` e gravam `public.inventory_movements` no PostgreSQL (`20260602031543`).
- **Pergunta para o PO:** O Estoque 360 deve ser migrado integralmente para RPCs transacionais no PostgreSQL (criando `adjust_inventory_with_pin` e `register_internal_consumption` com gravação em `public.inventory_movements`) ou existe algum fluxo planejado de modo offline-first com sincronização posterior?
- **Impacto:** Sem persistência em banco, ajustes manuais feitos em um dispositivo somem ao limpar cache e divergem das baixas de PDV/comanda.

## Q-07.02 — Política de Fallback do PIN Gerencial (`validate_audit_pin`) `🔴 LACUNA`
- **Evidência:** `domain/stock/stockRepository.ts:506-529` possui fallback `return normalized.length >= 6;` caso a RPC falhe em produção.
- **Pergunta para o PO:** Confirmar que a política oficial é **100% fail-closed** em produção (rejeitar ajuste se a RPC falhar ou se o tenant ainda não tiver PIN cadastrado), mantendo o bypass apenas sob `isLocalDemoEnabled()`?

## Q-07.03 — Comportamento de Catálogo Vazio em Novos Tenants `🟡 INFERIDO`
- **Evidência:** `domain/stock/stockRepository.ts:207-209` injeta 6 produtos demo (`prod-seed-1..6`) quando `products` retorna 0 registros.
- **Pergunta para o PO:** Para um tenant real recém-criado sem produtos cadastrados, a tela deve exibir **empty state** orientando o primeiro cadastro (removendo o fallback de seed em produção) ou manter produtos de exemplo apenas durante onboarding explícito?

## Q-07.04 — Escopo de Acesso Público do Totem Kiosk (`getTenantBySlugOrId` e `kiosk_devices`) `🟡 INFERIDO`
- **Evidência:** `domain/kiosk/repository.ts:134-210` e `pages/kiosk/KioskPage.tsx`.
- **Pergunta para o PO:** O Totem físico em produção opera sempre com uma sessão autenticada de dispositivo/recepção ou deve suportar acesso anônimo via token de dispositivo + slug? A definição impacta as políticas RLS de `kiosk_devices` e o endpoint de resolução do tenant.
