# SMG Copilot B2B via n8n — Guia de Importação e Critérios de Aceite (Fase B)

## 1. Arquitetura Isolada (B2B ≠ B2C)
- **Instância Evolution API exclusiva:** `smg_oficial` (nunca reutiliza instâncias B2C de `tenant_whatsapp_instances` do ADR-063).
- **100% Determinístico (Zero LLM na V1):** formatação de mensagens em Code Nodes nativos do n8n a partir de payloads canônicos do Postgres.
- **Padrão PULL/OUTBOX:** tanto `B2B_Resumo_Diario` quanto `B2B_Alertas_Realtime` iniciam conexões **de saída** do `smgserveracer` para o Supabase (`b2b-copilot-gateway`) — **zero webhook push de entrada no `smgserveracer`**, resiliente a quedas temporárias de rede/túnel.
- **Fail-Closed & Zero `service_role` no n8n:** o n8n autentica exclusivamente via header `x-b2b-copilot-secret` (`timingSafeEqual` contra `B2B_COPILOT_N8N_SECRET` no Supabase) com allowlist fechada de 4 ações (`fetch_daily_summaries`, `record_summary_dispatch`, `claim_pending_alerts`, `ack_alert_dispatch`).

---

## 2. Variáveis de Ambiente no `smgserveracer` (n8n)
Cadastrar no `.env` / variáveis do container n8n (nunca commitar valores reais):

| Variável no n8n | Descrição |
| :--- | :--- |
| `SMG_B2B_GATEWAY_URL` | STAGING: `https://tjcvuhynckocmvtqykxp.supabase.co/functions/v1/b2b-copilot-gateway` |
| `SMG_B2B_COPILOT_SECRET` | Mesmo segredo cadastrado em `B2B_COPILOT_N8N_SECRET` no Supabase Edge Function Secrets |
| `SMG_EVOLUTION_BASE_URL` | URL da Evolution API no `smgserveracer` (ex.: `http://evolution-api:8080` na rede Docker interna ou HTTPS) |
| `SMG_EVOLUTION_API_KEY` | API Key da Evolution API |
| `SMG_EVOLUTION_B2B_INSTANCE` | `smg_oficial` |

No Supabase (**somente STAGING** primeiro; **PROD bloqueada**):
- Secret de Edge Function: `B2B_COPILOT_N8N_SECRET` (segredo aleatório de 32+ bytes exclusivo do ambiente).

---

## 3. Workflows Exportáveis
1. [B2B_Resumo_Diario.workflow.json](./workflows/B2B_Resumo_Diario.workflow.json) — turnos default `07:30` (manhã) e `22:00` (noite) em `America/Sao_Paulo`, paridade D-EST-01 com `get_dashboard_kpis`, trava anti-resumo noturno zerado (`skip_empty_evening_summary = true`) e trava de idempotência em `summary_dispatch_logs`.
2. [B2B_Alertas_Realtime.workflow.json](./workflows/B2B_Alertas_Realtime.workflow.json) — polling PULL/OUTBOX a cada 1 min (`claim_pending_b2b_alerts` com `FOR UPDATE SKIP LOCKED` + TTL 2 min + `ack_b2b_alert_dispatch`), cobrindo:
   - `comanda_cancelled`
   - `cash_closing_completed`
   - `subscription_overdue` (dedupe ciclo/dia + janela silenciosa noturna `22:00–08:00 America/Sao_Paulo`, liberando às `08:00`)
   - `high_discount_applied` (limiar configurável por tenant em `daily_summary_settings`)

---

## 4. Critérios Objetivos de Aceite em STAGING (`tjcvuhynckocmvtqykxp`)
Antes de considerar a Fase B certificada em STAGING (e sempre sem tocar PROD):

1. **Segurança `fail-closed` do Gateway (`b2b-copilot-gateway`):**
   - `POST` sem `x-b2b-copilot-secret` → **HTTP `401`**
   - `POST` com secret inválido → **HTTP `401`**
   - `POST` com secret válido e `action` fora da allowlist (ex.: `"raw_sql"`) → **HTTP `400`** (`FORBIDDEN_ACTION`)
2. **Hardening RLS:**
   - Usuário `barber` ou `receptionist` tentando `SELECT/UPDATE` em `daily_summary_settings` → bloqueado (0 linhas / erro RLS).
   - Usuário `manager` tentando `INSERT/UPDATE` direto em `summary_dispatch_logs` ou `b2b_alert_dispatch_logs` → bloqueado (tabelas `SELECT`-only para clientes).
   - Chamada direta às RPCs (`get_daily_whatsapp_summaries`, `claim_pending_b2b_alerts`, `record_b2b_summary_dispatch`, `ack_b2b_alert_dispatch`) com token `anon` ou `authenticated` → **permission denied** (ACL restrita a `service_role`).
3. **Paridade Financeira D-EST-01 & Anti-Resumo Zerado:**
   - Comparar `net_revenue`, `reversals`, `expenses_paid`, `net_result` de `get_daily_whatsapp_summaries` com `get_dashboard_kpis('today')` no mesmo tenant → **diferença R\$ 0,00**.
   - Testar data sem expediente (`0` agendamentos e `R$ 0`) no turno `evening` com `skip_empty_evening_summary = true` → tenant omitido e `meta.skipped_empty_count >= 1`.
   - Executar `B2B_Resumo_Diario` duas vezes seguidas no mesmo dia/turno → apenas **1 mensagem enviada** (2ª execução retorna `eligible_count = 0`).
4. **PULL/OUTBOX dos 4 Alertas Realtime + Janela Silenciosa:**
   - Cancelar comanda de teste → `b2b_alert_dispatch_logs` recebe `PENDING` → n8n reivindica, envia via `smg_oficial` e marca `SENT`.
   - Fechar comanda com desconto acima do limiar → `high_discount_applied` enviado; abaixo do limiar → **0 alertas**.
   - Confirmar fechamento de caixa → `cash_closing_completed` enviado com esperado/contado/diferença.
   - Simular recebível vencido do Clube às `23:30 BRT` → `available_at` gravado para **`08:00 BRT`** do dia seguinte (não disparado de madrugada); após `08:00`, entregue 1 única vez no dia (`UNIQUE(tenant_id, idempotency_key)`).
   - Simular pausa do n8n por 5 min durante cancelamento de comanda → ao religar o n8n, o alerta pendente na tabela outbox é drenado e entregue sem perda.
