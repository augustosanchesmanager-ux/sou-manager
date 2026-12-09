# Tarefas — Sub-unidade: Autoatendimento Kiosk (Totem)

> **Sub-unidade:** `catalogo-estoque-kiosk/autoatendimento-kiosk` (Unidade 21/36)

---

## Backlog de Execução

- [ ] **ST-07B.01 — Corrigir `getTenantBySlugOrId` com Detecção de UUID** (`domain/kiosk/repository.ts:134-140`)
  - Substituir `.or('slug.eq.${identifier},id.eq.${identifier}')` por branch explícito via regex UUID (`.eq('id', identifier)` vs `.eq('slug', identifier)`).
- [ ] **ST-07B.02 — Adicionar `tenant_id` e Propagação de Erros em `KioskRepositoryImpl`** (`domain/kiosk/repository.ts:150-210`)
  - Incluir `.eq('tenant_id', tenantId)` em `toggleDeviceActive` e `deleteDevice`.
  - Lançar `error` em todas as mutações (`updateTotemQrLimits`, `createDevice`, `toggleDeviceActive`, `deleteDevice`).
- [ ] **ST-07B.03 — Corrigir Timer de Modo Ambiente em `KioskPage.tsx`** (`pages/kiosk/KioskPage.tsx:106-117`)
  - Adicionar `showAmbient` (ou estado `lastActivityAt`) às dependências do `useEffect` para rearmar o timeout de 15s após cada toque em `'home'`.
- [ ] **ST-07B.04 — Testes Unitários para `KioskRepositoryImpl` e `KioskPage`**
  - `should_query_by_slug_when_identifier_is_not_uuid()`
  - `should_include_tenant_id_filter_when_toggling_or_deleting_kiosk_device()`
  - `should_rearm_ambient_screensaver_timer_after_touch_on_home_view()`
