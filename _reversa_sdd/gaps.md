# Registro de Lacunas e Riscos Técnicos — SMG Barber (Reversa SDD)

> **Gerado por:** `reversa-reviewer` (Fase 5)
> **Nível (`doc_level`):** `completo`
> **Data:** `2026-12-09`
> **Última atualização:** `2026-12-09` (consolidação pós-decisões PO e abertura dos PRs `#476`, `#477` e `#478`)

---

## 1. Achados Críticos Confirmados no Código (Prioridade P0)

| ID | Módulo | Arquivo / Evidência | Descrição do Problema | Status / Ação |
|---|---|---|---|---|
| **GAP-01** | `M7` (`catalogo-estoque-kiosk`) | `domain/stock/stockRepository.ts:506-529` | **PIN Gerencial Fail-Open:** erro na RPC `validate_audit_pin` caía em `return normalized.length >= 6;`. | **Corrigido no PR #476** (100% fail-closed em produção; bypass restrito a demo/test). |
| **GAP-02** | `M7` (`catalogo-estoque-kiosk`) | `domain/stock/stockRepository.ts:23-24, 187-209, 480-616` | **Split-Brain de Persistência:** ajustes/consumo gravavam em `localStorage` e `listProducts` retornava `prod-seed-1..6`. | **Corrigido no PR #476** (RPCs PostgreSQL + empty state + `migrateLocalStock360.ts`; migration pendente aplicação em PROD). |
| **GAP-03** | `M7` (`catalogo-estoque-kiosk`) | `supabase/migrations/20260602031543_...sql:73-119` | **Ausência de Check de Pertencimento de Tenant na RPC `SECURITY DEFINER`:** `apply_inventory_sale_for_comanda` não validava `p_tenant_id`. | **Corrigido no PR #476** (`20261209020000_bloco_a_stock360_rpcs_and_tenant_guard.sql` — pendente aplicação em PROD). |

---

## 2. Achados Altos e Médios Confirmados no Código (P1 / P2)

| ID | Módulo | Arquivo / Evidência | Descrição do Problema | Status / Ação |
|---|---|---|---|---|
| **GAP-04** | `M7` (`catalogo-estoque-kiosk`) | `domain/kiosk/repository.ts:134-210` | `.or(...)` em `getTenantBySlugOrId` (`22P02`/PostgREST), omissão de `tenantId` em mutações de device e erros ignorados. | **Corrigido no PR #476** (+ `/kiosk/:tenantSlug` protegido por `<ProtectedRoute />`). |
| **GAP-05** | `M7` (`catalogo-estoque-kiosk`) | `pages/kiosk/KioskPage.tsx:106-117` | Timer de 15s do modo ambiente (`showAmbient`) não rearmava após toque em `'home'`. | **Corrigido no PR #476.** |
| **GAP-06** | `M10` (`faturamento-plataforma-superadmin`) | `components/billing/StatusBanner.tsx`, `domain/billing/repository.ts`, `scripts/architecture/check.mjs` | Registro histórico de 1 forbidden import, 1 ciclo em billing e runner `architecture:ci` permissivo. | **Verificado já resolvido (2026-12-09):** `guard-imports.mjs = 0`, `guard-circular.mjs = 0`, `check.mjs` já em modo FAIL-CLOSED (HARDENING-01). |
| **GAP-07** | `M10` (`faturamento-plataforma-superadmin`) | `docs/TAXONOMY.md` vs `20261120203000_*` | Divergência documental: `TAXONOMY.md` citava 14 dias de trial; código/banco aplicam 7 dias PRO. | **Corrigido nesta frente documental** (`docs/TAXONOMY.md` atualizado para 7 dias de trial PRO). |
| **GAP-08** | `M9` (`eventos-outbox-observabilidade`) | `supabase/functions/worker-dispatcher/` | Dependência operacional conhecida: se `EDGE_JWT_SECRET` não for injetado no Edge Runtime, o worker D8 retorna HTTP `503`. | **Operacional (monitorar):** validar secrets no checklist de ambiente antes de ativar `pg_cron`. |

---

## 3. Lacunas de Cobertura Documental e Política

| ID | Módulo | Escopo Pendente | Status / Impacto |
|---|---|---|---|
| **GAP-09** | `M11` (`api-publica-webhooks-ecossistema`) | `services/{integrationService,marketplaceService,enterpriseService}.ts` e miolo de `fiscalService.issueNfse` | **Resolvido (`FIS-001` trilha documental, 2026-12-10):** contratos completos e fluxo do motor fiscal catalogados em `_reversa_sdd/api-publica-webhooks-ecossistema/contracts.md` (§4–§7); integração de provedor NFS-e real permanece sob demanda comercial do PO (`Q-10`). |
| **GAP-10** | `M12` (`shell-frontend-design-system`) | Tabela completa de props de `components/ui/*` e trechos finais de `Layout.tsx` / `Sidebar.tsx` / `CommandPalette.tsx` | **Resolvido (`UXQ-011`, 2026-12-10):** catalogado integralmente em `_reversa_sdd/shell-frontend-design-system/design-system-componentes-ui/design.md`. |
| **GAP-11** | `M11` (`api-publica-webhooks-ecossistema`) | Rate limiting por API Key no `api-gateway` e filtro anti-SSRF em `webhook-dispatcher` | **Corrigido no PR #478** (cotas Free Tier + anti-SSRF no cadastro e dispatcher; migration/deploy pendentes em PROD). |
