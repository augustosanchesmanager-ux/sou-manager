# Design Técnico — Sub-unidade: Cockpit BI, Performance e Relatórios

> **Sub-unidade:** `bi-performance-inteligencia-ia/cockpit-bi-performance-relatorios` (Unidade 23/36)
> **Artefatos de Código:** `src/modules/bi/biCockpitService.ts`, `src/modules/bi/biAnalyticsHelpers.ts`, `src/modules/performance/snapshot.ts`, `domain/reports/externalComparison.ts`, `supabase/functions/import-export/index.ts`.

---

## 1. Fluxo de Exportação XLSX (`import-export`)

```mermaid
sequenceDiagram
    participant UI as "UI Relatorios"
    participant Edge as "Edge Function import-export"
    participant Auth as "Supabase Auth"
    participant DB as "PostgreSQL (adminClient)"

    UI->>Edge: POST /functions/v1/import-export (Bearer JWT + ExcelExportRequest)
    Edge->>Auth: userClient.auth.getUser()
    alt "Sessao invalida"
        Edge-->>UI: HTTP 401
    end
    Edge->>DB: SELECT id, tenant_id, role, status FROM profiles WHERE id = user.id
    alt "status != active e nao superadmin"
        Edge-->>UI: HTTP 403
    end
    Edge->>Edge: effectiveTenantId = isSuperAdmin && body.tenantId ? body.tenantId : profile.tenant_id
    Edge->>DB: Query fallback por reportType (se rows vazio) filtrando effectiveTenantId
    Edge->>Edge: ExcelJS gera workbook + sanitizeFileName()
    Edge-->>UI: HTTP 200 (.xlsx binary)
```

---

## 2. Estratégia de Roteamento Multi-Schema no BI

Em `src/modules/bi/biCockpitService.ts:190-194`, as tabelas de domínio (`transactions`, `appointments`, `comanda_items`, `comandas`) são consultadas via `getClientForTable(tableName, 'barber')`, enquanto `staff` (tabela central em `public`) é consultada diretamente via `supabase` (`line 246`), respeitando integralmente o contrato multi-schema do projeto (`AGENTS.md` §2). `🟢 CONFIRMADO`.

---

## 3. Tipos e Contratos Críticos

- `BiCockpitData`: `{ metrics, timeline, composition, compositionNote?, paidComandaItems, goals, radar }` (`biCockpitService.ts:62-73`). `🟢 CONFIRMADO`.
- `ComparisonReportResult`: `{ rows, matched, valueDivergences, onlyInSmg, onlyInExternal, summary }` (`externalComparison.ts:91-98`). `🟢 CONFIRMADO`.
- `ExcelExportRequest`: suporta `reportType` em `'sales' | 'clients' | 'cashflow' | 'commissions' | 'schedule' | 'custom'` (`import-export/index.ts:19`). `🟢 CONFIRMADO`.
