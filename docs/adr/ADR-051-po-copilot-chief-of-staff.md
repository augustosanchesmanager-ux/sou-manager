# ADR-051: PO Copilot — SMG Chief of Staff (Arquitetura e Governança do Agente)

**Status:** Accepted (2026-11-28 — decisão e autorização do PO Augusto)
**Date:** 2026-11-19 (Accepted: 2026-11-28)
**Deciders:** PO (Augusto) + Antigravity
**References:**
- [`AGENTS.md`](../../AGENTS.md) — Fonte Única de Verdade de governança, multi-tenancy e Change Control
- [`.agent/agents/po-copilot.md`](../../.agent/agents/po-copilot.md) — Definição operacional do agente

---

## Context

O PO do SMG gerencia simultaneamente entregas de engenharia (PRs, CI/CD, Vercel, Supabase), operação e métricas do produto ativo (SMG Barber), comunicação diária (Gmail/Calendar) e documentação de decisões na pasta `Cérebro Virtual` no Google Drive. Sem um agente transversal, cada sessão exige reconstrução manual de contexto e aumenta o risco de gargalos passarem despercebidos.

## Problem

Como estruturar um agente executivo único para o PO sem:
1. duplicar ou fragmentar as regras normativas de [`AGENTS.md`](../../AGENTS.md);
2. permitir ações destrutivas ou envios externos sem aprovação humana;
3. criar múltiplos agentes concorrentes para manter o `Cérebro Virtual` no Google Drive.

## Decision

1. **Agente Único Transversal (`po-copilot`):**
   - Definido em `.agent/agents/po-copilot.md`, referenciando `AGENTS.md` como Fonte Única de Verdade.
   - Atua em 3 pilares: **Engenharia & Governança**, **Negócio & Dados (SMG Barber)** e **Rotina, Comunicação & Cérebro Virtual**.

2. **Postura Crítica (Perfil do PO):**
   - Atua proativamente como caçador de gargalos operacionais/de produto, auditor de decisões (confrontando entregas com ADRs e ROI) e guardião de código (identificando riscos de RLS, duplicação e regressões).

3. **Acesso a Dados do SMG Barber:**
   - Exclusivamente via consultas **read-only / RPCs determinísticas no Supabase** (ex.: `get_tenant_weekly_metrics`, `ai_insights`, `ai_usage_logs`), respeitando isolamento por `tenant_id`, RLS e **ADR-001**.

4. **Rotina Proativa (Briefing Diário):**
   - Horário planejado: **08:00 BRT (`America/Sao_Paulo`)**.
   - Canal de entrega: **chat nativo do Antigravity** (custo zero de integração; Gmail, Slack via webhook e WhatsApp MCP ficam como extensões futuras opcionais).
   - Alertas críticos prioritários: falha em `deploy-production.yml` ou `validate` na `main`, erro de autenticação/`GEMINI_API_KEY` ou `5xx`/`503` em Edge Functions, e regressão de RLS/saúde do Supabase.

5. **Consolidação no Cérebro Virtual (Google Drive):**
   - O próprio `po-copilot` consolida decisões, aprendizados e notas na pasta **`Cérebro Virtual`** (`gdrive`/`gdocs`, conta `sanchesfotografias@gmail.com`), dispensando um agente separado.
   - **Regra obrigatória de taxonomia:** antes de gravar ou mover qualquer arquivo, o agente deve ler os arquivos de regras/índice dentro da própria pasta `Cérebro Virtual` para salvar cada registro no local exato.

6. **Matriz de Permissões (Menor Privilégio):**
   - **Autônomo:** leitura de código/logs/PRs/Gmail/Calendar/Drive, diagnósticos read-only, criação de rascunhos (`create-draft`) e redação de planos/ADRs `Proposed`.
   - **Gate PO obrigatório:** envio de mensagens/e-mails externos, commits/merges em `main`, `deploy-production.yml` (`dry_run=false`), migrations remotas, regras comerciais e operações destrutivas.

## Consequences

### Positivas
- Unifica engenharia, dados de negócio e rotina do PO em um único ponto de governança.
- Elimina custo adicional de canais externos na fase inicial ao usar o chat nativo.
- Garante organização fiel do `Cérebro Virtual` no Google Drive sem duplicar agentes.

### Negativas / Trade-offs
- A automação **`PO Copilot — Briefing Diário (08:00 BRT)`** (`CRON_TZ=America/Sao_Paulo 0 8 * * *`, estritamente read-only) exige ativação explícita pelo PO no painel de Automações.
- Integrações com Slack ou WhatsApp exigirão webhook ou MCP server próprio em etapa posterior.
