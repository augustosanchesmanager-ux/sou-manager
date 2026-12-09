# Requisitos — Módulo 8: BI, Performance e Inteligência Artificial

> **Módulo:** `bi-performance-inteligencia-ia` (Unidade 22/36 — Módulo Pai)
> **Produto:** SMG Barber (SMG Platform)
> **Sub-unidades:**
> - `cockpit-bi-performance-relatorios/` (Unidade 23/36 — Cockpit BI, Janelas de Performance, Comparação Externa e Exportação XLSX)
> - `diagnostico-copiloto-ia/` (Unidade 24/36 — Diagnóstico Executivo Semanal e Copiloto Estratégico IA sobre Gemini)
> **Fontes de Evidência:** `src/modules/bi/biCockpitService.ts`, `src/modules/performance/snapshot.ts`, `domain/reports/externalComparison.ts`, `src/modules/intelligence/aiAnalystService.ts`, `supabase/functions/ai-analyst/index.ts`, `supabase/functions/gemini-assistant/index.ts`, `supabase/functions/import-export/index.ts`, `_reversa_sdd/code-analysis.md:426-468`, `_reversa_sdd/data-dictionary.md:419-458`.

---

## 1. Visão Geral e Propósito de Negócio

O Módulo 8 provê a camada analítica e de apoio à decisão gerencial da barbearia: consolida receitas e despesas em regime de caixa no **Cockpit BI**, compara janelas históricas em **Performance** (com fuso horário explícito `-03:00` / `America/Sao_Paulo`), oferece **Comparação Externa** contra planilhas/WhatsApp com proteção contra fórmula CSV, exporta relatórios `.xlsx` server-side via **ExcelJS** e entrega **Diagnóstico Executivo + Copiloto Estratégico IA** com blindagem de zero alucinação matemática sobre Gemini. `🟢 CONFIRMADO`.

---

## 2. Requisitos Funcionais (RF)

### RF-08.01 — Cockpit BI em Regime de Caixa e Radar da Equipe `🟢 CONFIRMADO`
- Consolidar simultaneamente (via `Promise.all`) transações do período atual e anterior, agendamentos, itens de comanda, comandas pagas, equipe ativa, metas mensais e assinaturas do Clube para os recortes `today | 7d | 30d | 90d`.
- Segregar categorias iniciadas em `'pessoal'` para `personalExpenses`, evitando distorcer despesas operacionais e margem líquida da barbearia.
- Calcular progresso de metas mensais (com defaults `revenue_goal = 25000`, `appointments_goal = 350`, `clients_goal = 60` quando `tenant_goals` não existir) e gerar radar normalizado (`0..100`) em 5 eixos (`Volume`, `Faturamento`, `Ticket Médio`, `Conclusão`, `Venda Balcão`) para os até 4 principais barbeiros produtivos.
- **Evidência:** `src/modules/bi/biCockpitService.ts:10-250, 420-581`, `_reversa_sdd/code-analysis.md:435, 455-457`.

### RF-08.02 — Janelas Temporais de Performance sem Deslocamento UTC `🟢 CONFIRMADO`
- Recortar janelas em `-03:00` (`T00:00:00-03:00` até `T23:59:59.999-03:00`) e chaves diárias `YYYY-MM-DD` em `'America/Sao_Paulo'`.
- Usar granularidade `'day'` quando a janela for `<= 31` dias e `'week'` acima disso; comparar mês calendário cheio com o mês calendário anterior completo.
- Sinalizar truncamento quando o volume ultrapassar `MAX_DISPLAY_RECORDS = 500` (limite de janela `MAX_WINDOW_DAYS = 10_000`).
- **Evidência:** `src/modules/performance/snapshot.ts:19, 65-149`, `_reversa_sdd/code-analysis.md:436-437, 450, 460-467`.

### RF-08.03 — Comparação Externa (Planilhas / WhatsApp) `🟢 CONFIRMADO`
- Parsear textos colados/importados com delimitadores `\t`, `;`, `,`, `|` ou formato `'whatsapp'`, normalizar texto (`NFD` sem acentos) e cruzar contra registros do SMG com tolerância financeira `AMOUNT_TOLERANCE = 0.01`.
- Classificar cada linha em `matched`, `value_divergence`, `only_in_smg` ou `only_in_external`, neutralizando prefixos de injeção de fórmula CSV (`=`, `+`, `-`, `@`).
- **Evidência:** `domain/reports/externalComparison.ts:23-110`.

### RF-08.04 — Exportação XLSX Server-Side (`import-export`) `🟢 CONFIRMADO`
- Validar JWT do chamador, consultar `profiles` e exigir `profile.status === 'active'` (negando `pending`/`suspended` com HTTP `403`, exceto `super_admin`/`superadmin`).
- Forçar isolamento multi-tenant: ignorar `body.tenantId` para usuários comuns e usar sempre `profile.tenant_id`.
- Gerar arquivo `.xlsx` via `ExcelJS` com `fileName` sanitizado (`sanitizeFileName`).
- **Evidência:** `supabase/functions/import-export/index.ts:17-140`.

### RF-08.05 — Diagnóstico Semanal e Copiloto Estratégico IA (`ai-analyst` & `gemini-assistant`) `🟢 CONFIRMADO`
- Autenticar via Bearer JWT + `get_auth_access_context`; restringir `ai-analyst` às roles `owner`, `manager`, `admin` e `superadmin`.
- Obter métricas determinísticas exclusivamente da RPC `get_tenant_weekly_metrics(p_tenant_id)` antes de chamar o modelo `'gemini-3.5-flash-lite'` com `responseSchema` JSON estrito (zero alucinação matemática).
- Aplicar cache diário em `public.ai_insights` (1 geração/dia por `(tenant_id, reference_date)` em `America/Sao_Paulo`), cold-start estático com custo zero quando `appointment_count === 0`, e rate-limit diário de `20` consultas/tenant via `ai_usage_logs` para `strategy_copilot` e `gemini-assistant` (HTTP `429`).
- **Evidência:** `supabase/functions/ai-analyst/index.ts:1-200`, `supabase/functions/gemini-assistant/index.ts:9, 27`, `_reversa_sdd/code-analysis.md:438-449, 465-466`.

---

## 3. Requisitos Não-Funcionais (RNF)

| ID | Categoria | Requisito | Evidência |
|---|---|---|---|
| **RNF-08.01** | Segurança / RBAC | `ai-analyst` exige `owner/manager/admin/superadmin`; `import-export` bloqueia perfis `pending`/`suspended` com HTTP `403` e impede cross-tenant via `body.tenantId`. | `ai-analyst/index.ts:24, 139-141`, `import-export/index.ts:103-125` `🟢 CONFIRMADO` |
| **RNF-08.02** | Controle de Custo IA | Cache diário (`0` tokens em `cache_hit`), cold-start estático (`0` tokens) e teto de `20` chamadas/dia por tenant em `ai_usage_logs`. | `ai-analyst/index.ts:6-12, 25, 173-188` `🟢 CONFIRMADO` |
| **RNF-08.03** | Consistência Temporal | Todos os recortes analíticos e datas de referência usam `America/Sao_Paulo` (`-03:00`), prevenindo deslocamento noturno por UTC. | `biCockpitService.ts:179-188`, `ai-analyst/index.ts:80-88` `🟢 CONFIRMADO` |
| **RNF-08.04** | Segurança de Planilhas | Sanitização de nome de arquivo (`sanitizeFileName`) e proteção contra CSV Formula Injection (`=`, `+`, `-`, `@`). | `import-export/index.ts:34-42`, `externalComparison.ts:101` `🟢 CONFIRMADO` |

---

## 4. Critérios de Aceite (Gherkin)

```gherkin
Funcionalidade: Inteligência Analítica, Exportação e Copiloto IA

  Cenário: Diagnóstico diário servido por cache sem consumir tokens Gemini
    Dado que já existe um registro em public.ai_insights para o tenant na data atual de America/Sao_Paulo
    Quando um manager chama POST /functions/v1/ai-analyst com mode = "daily_diagnosis"
    Então a função deve retornar cached = true sem invocar a API do Gemini
    E registrar o acesso em ai_usage_logs com status = "cache_hit"

  Cenário: Bloqueio de exportação XLSX para perfil pendente
    Dado que o usuário autenticado possui profile.status = "pending"
    Quando solicita POST /functions/v1/import-export
    Então a Edge Function deve responder HTTP 403 ("User profile is not active. Export denied.")

  Cenário: Rate limit diário do Copiloto Estratégico
    Dado que o tenant já registrou 20 execuções com status = "success" em ai_usage_logs hoje
    Quando solicita uma 21a execução em mode = "strategy_copilot"
    Então a Edge Function deve responder HTTP 429
```
