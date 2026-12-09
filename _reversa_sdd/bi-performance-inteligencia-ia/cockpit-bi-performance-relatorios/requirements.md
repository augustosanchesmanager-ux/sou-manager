# Requisitos — Sub-unidade: Cockpit BI, Performance e Relatórios

> **Sub-unidade:** `bi-performance-inteligencia-ia/cockpit-bi-performance-relatorios` (Unidade 23/36)
> **Módulo Pai:** `bi-performance-inteligencia-ia`
> **Fontes de Evidência:** `src/modules/bi/biCockpitService.ts:1-250, 420-581`, `src/modules/performance/snapshot.ts:19, 65-149`, `domain/reports/externalComparison.ts:1-110`, `supabase/functions/import-export/index.ts:1-140`.

---

## 1. Regras de Negócio (RN)

### RN-08A.01 — Cálculo de Períodos e Comparativo Anterior (`getBiDateRange`) `🟢 CONFIRMADO`
- Implementada em `src/modules/bi/biCockpitService.ts:154-173`.
- Suporta `today`, `7d`, `30d` e `90d`.
- A janela anterior (`prevFrom`, `prevTo`) tem exatamente a mesma duração em milissegundos imediatamente anterior a `from` (`prevTo = from - 1ms`).

### RN-08A.02 — Regime de Caixa e Segregação de Despesas Pessoais `🟢 CONFIRMADO`
- Implementada em `src/modules/bi/biCockpitService.ts` + `biAnalyticsHelpers.ts:87-90`.
- Transações com categoria iniciando em `'pessoal'` são computadas separadamente em `personalExpenses` para que a margem operacional (`netProfitMargin`) e `totalExpenses` reflitam apenas a operação da barbearia.

### RN-08A.03 — Metas Mensais com Defaults e Radar da Equipe `🟢 CONFIRMADO`
- Quando não há configuração em `tenant_goals`, aplica defaults: `revenue_goal = 25000`, `appointments_goal = 350`, `clients_goal = 60` (`_reversa_sdd/code-analysis.md:456`).
- Seleciona até os 4 primeiros profissionais produtivos (`productiveStaff.slice(0, 4)`) e normaliza os 5 eixos (`Volume`, `Faturamento`, `Ticket Médio`, `Conclusão`, `Venda Balcão`) na escala `0..100` em relação ao máximo observado.

### RN-08A.04 — Janelas de Performance e Anti-Truncamento `🟢 CONFIRMADO`
- Implementada em `src/modules/performance/snapshot.ts:19, 80, 100, 139`.
- `resolveWindow` define granularidade `'day'` se janela `<= 31` dias e `'week'` acima de 31 dias.
- `resolvePreviousWindow` compara mês calendário cheio com o mês calendário anterior completo.
- `dateKeyInSaoPaulo` converte timestamps para `YYYY-MM-DD` em `'America/Sao_Paulo'`.
- `MAX_DISPLAY_RECORDS = 500` aciona indicador de truncamento na UI; `MAX_WINDOW_DAYS = 10_000`.

### RN-08A.05 — Comparação Externa e Proteção de Exportação XLSX `🟢 CONFIRMADO`
- `externalComparison.ts:23-110`: aceita delimitadores `\t`, `;`, `,`, `|`, `'whatsapp'`; tolerância `AMOUNT_TOLERANCE = 0.01`; classifica em `matched`, `value_divergence`, `only_in_smg`, `only_in_external`; protege contra fórmulas CSV (`=`, `+`, `-`, `@`).
- `import-export/index.ts:34-140`: autentica JWT, exige `profile.status === 'active'` (exceto superadmin), trava `effectiveTenantId` no `profile.tenant_id` (exceto superadmin), sanitiza `fileName` para `.xlsx` e gera planilha via `ExcelJS`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Cockpit BI, Performance e Exportação XLSX

  Cenário: Separação de despesas pessoais no Cockpit BI
    Dado que existem transações de despesa na categoria "Pessoal - Retirada" e na categoria "Aluguel"
    Quando fetchBiCockpitData consolida o período de 30 dias
    Então "Pessoal - Retirada" deve ser somada em personalExpenses e não inflar totalExpenses operacionais

  Cenário: Isolamento multi-tenant na exportação XLSX
    Dado que um manager do Tenant A envia POST /functions/v1/import-export com body.tenantId = "tenant-b"
    Quando a Edge Function resolve effectiveTenantId
    Então ela deve ignorar body.tenantId e exportar apenas dados do Tenant A

  Cenário: Conciliação externa com tolerância de centavos
    Dado um lançamento no SMG de R$ 50,00 e uma linha externa de R$ 50,01 na mesma data e cliente
    Quando o motor externalComparison executa o cruzamento
    Então a linha deve ser classificada como "matched" (diferença <= 0.01)
```
