# Tarefas — Sub-unidade: Cockpit BI, Performance e Relatórios

> **Sub-unidade:** `bi-performance-inteligencia-ia/cockpit-bi-performance-relatorios` (Unidade 23/36)

---

## Backlog de Execução

- [ ] **ST-08A.01 — Testes Unitários de Janelas Temporais (`getBiDateRange` e `snapshot.ts`)**
  - Cobrir `today`, `7d`, `30d`, `90d`, mês cheio (28/29/30/31 dias) e timestamps próximos à meia-noite UTC (`America/Sao_Paulo`).
- [ ] **ST-08A.02 — Testes Unitários de `externalComparison.ts`**
  - Cobrir parsing de `\t`, `;`, `,`, `|`, `'whatsapp'`, tolerância `0.01` e neutralização de fórmulas CSV (`=`, `+`, `-`, `@`).
- [ ] **ST-08A.03 — Validação de Erros nas 11 Queries Paralelas de `fetchBiCockpitData`** (`src/modules/bi/biCockpitService.ts:196-250`)
  - Garantir log/telemetria quando qualquer subconsulta retornar `{ error }` para evitar métricas zeradas silenciosamente.
- [ ] **ST-08A.04 — Teste de Segurança da Edge Function `import-export`** (`supabase/functions/import-export/index.ts`)
  - Verificar HTTP `401` sem token, HTTP `403` para `pending`/`suspended`, e rejeição de tentativa de troca de `tenantId` por não-superadmin.
