# Registro de Lacunas e Riscos Técnicos — SMG Barber (Reversa SDD)

> **Gerado por:** `reversa-reviewer` (Fase 5)
> **Nível (`doc_level`):** `completo`
> **Data:** `2026-12-09`

---

## 1. Achados Críticos Confirmados no Código (Prioridade P0)

| ID | Módulo | Arquivo / Evidência | Descrição do Problema | Ação Recomendada |
|---|---|---|---|---|
| **GAP-01** | `M7` (`catalogo-estoque-kiosk`) | `domain/stock/stockRepository.ts:506-529` | **PIN Gerencial Fail-Open:** erro na RPC `validate_audit_pin` cai em `return normalized.length >= 6;` aprovando qualquer PIN de 6+ dígitos em produção. | Corrigir para **fail-closed** (`return false`) fora de `isLocalDemoEnabled()`. |
| **GAP-02** | `M7` (`catalogo-estoque-kiosk`) | `domain/stock/stockRepository.ts:23-24, 187-209, 480-616` | **Split-Brain de Persistência:** ajustes manuais e consumo interno gravam apenas em memória/`localStorage` (`smg.stock360.*`); `listProducts` usa cache stale e retorna `prod-seed-1..6` se banco vier vazio. | Migrar mutações de estoque para RPCs PostgreSQL em `public.products` / `public.inventory_movements` e remover seed fallback em produção. |
| **GAP-03** | `M7` (`catalogo-estoque-kiosk`) | `supabase/migrations/20260602031543_...sql:73-119` | **Ausência de Check de Pertencimento de Tenant na RPC `SECURITY DEFINER`:** `apply_inventory_sale_for_comanda` valida `auth.uid() IS NOT NULL`, mas não valida se `auth.uid()` pertence a `p_tenant_id`. | Criar migration timestampada (com aprovação PO) adicionando check via `current_tenant_id_from_auth_uid()` / `current_is_super_admin_from_auth_uid()`. |

---

## 2. Achados Altos e Médios Confirmados no Código (P1 / P2)

| ID | Módulo | Arquivo / Evidência | Descrição do Problema | Ação Recomendada |
|---|---|---|---|---|
| **GAP-04** | `M7` (`catalogo-estoque-kiosk`) | `domain/kiosk/repository.ts:134-210` | `.or('slug.eq.${identifier},id.eq.${identifier}')` provoca erro `22P02` em slugs não-UUID e risco de injeção PostgREST; `toggleDeviceActive`/`deleteDevice` omitem `.eq('tenant_id', tenantId)`; todas as mutações ignoram `{ error }`. | Separar consulta UUID vs slug, exigir `tenantId` em todas as mutações e propagar `{ error }`. |
| **GAP-05** | `M7` (`catalogo-estoque-kiosk`) | `pages/kiosk/KioskPage.tsx:106-117` | Timer de 15s do modo ambiente (`showAmbient`) não rearma após o primeiro toque em `'home'` pois `showAmbient` não está no array de dependências do `useEffect`. | Incluir `showAmbient` (ou timestamp de atividade) nas dependências do `useEffect`. |
| **GAP-06** | `M10` (`faturamento-plataforma-superadmin`) | `components/billing/StatusBanner.tsx`, `domain/billing/repository.ts` | Baseline de arquitetura (`AGENTS.md` §5) registra 1 forbidden import em `StatusBanner.tsx` e 1 ciclo `repository.ts ↔ supabaseBillingRepository.ts`, mascarados pelo runner `architecture:ci`. | Sanear forbidden import e quebrar ciclo em frente dedicada; evolução do runner CI exige PO + ADR. |
| **GAP-07** | `M10` (`faturamento-plataforma-superadmin`) | `docs/TAXONOMY.md` vs `20261120203000_*` | Divergência documental: `TAXONOMY.md` cita 14 dias de trial; código e banco aplicam 7 dias de trial PRO. | Atualizar `docs/TAXONOMY.md` com aprovação do PO. |
| **GAP-08** | `M9` (`eventos-outbox-observabilidade`) | `supabase/functions/worker-dispatcher/` | Dependência operacional conhecida: se `EDGE_JWT_SECRET` não for injetado no Edge Runtime, o worker D8 retorna HTTP `503`. | Validar secrets no checklist de ambiente antes de ativar `pg_cron`. |

---

## 3. Lacunas de Cobertura Documental (Não Escavadas Linha a Linha)

| ID | Módulo | Escopo Pendente | Motivo / Impacto |
|---|---|---|---|
| **GAP-09** | `M11` (`api-publica-webhooks-ecossistema`) | `services/{integrationService,marketplaceService,enterpriseService}.ts` e implementação interna de `fiscalService.issueNfse` | Não priorizados na escavação inicial; detalhar sob demanda antes de evoluir integrações fiscais ou marketplace. |
| **GAP-10** | `M12` (`shell-frontend-design-system`) | Tabela completa de props de `components/ui/*` e trechos finais de `Layout.tsx` / `Sidebar.tsx` / `CommandPalette.tsx` | Baixo risco funcional; catalogar quando houver frente formal de Design System. |
| **GAP-11** | `M11` (`api-publica-webhooks-ecossistema`) | Rate limiting por API Key no `api-gateway` e filtro anti-SSRF em `webhook-dispatcher` | Pendente definição de política com o PO (`questions.md` Q-08 e Q-09). |
