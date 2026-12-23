# ADR-063: Agente de Atendimento IA no WhatsApp + Inbox em Tempo Real

- **Status:** Accepted (PO Augusto, 2026-12-14)
- **Data:** 2026-12-14
- **Relacionados:** ADR-003 (Multi-Tenant Isolation), ADR-012 (RPC EXECUTE Grants), ADR-019 (Role Authorization), ADR-021 (RPC Tenant-Scoped Authorization), ADR-048 (Supabase Migrations Gate), ADR-062 (WhatsApp Evolution API v2)

---

## 1. Contexto e Problema

Com a Fase A do [ADR-062](./ADR-062-whatsapp-evolution-api-baileys-integration.md) implementada, cada barbearia já pode parear seu número próprio de WhatsApp via Evolution API v2 (`WHATSAPP-BAILEYS`) em `public.tenant_whatsapp_instances`. Entretanto, o atendimento diário ainda ocorre exclusivamente no aparelho físico, sem caixa de entrada centralizada no SMG Barber e sem resposta automática para dúvidas recorrentes (serviços, preços, barbeiros, endereço, horários livres e link público de agendamento).

A solução precisa operar de forma multi-tenant, segura e confiável, mitigando seis riscos críticos identificados em auditoria de arquitetura:

1. **Race condition de echo no Baileys:** o webhook `MESSAGES_UPSERT` (`fromMe = true`) frequentemente chega antes do retorno HTTP do `sendText`; registrar `external_message_id` apenas após o envio faria a própria IA se auto-pausar por 60 min achando que foi um humano.
2. **Latência do debounce:** `pg_cron` tem granularidade mínima de 1 minuto, gerando até ~66s de atraso se usado como gatilho principal para debounce de 6s.
3. **Lock órfão de processamento:** timeout no Gemini ou no download de mídia deixaria `processing_locked_at` travado permanentemente.
4. **Exposição de colunas internas via RLS:** liberar `UPDATE` direto em `whatsapp_conversations` permitiria manipular `pending_ai_reply_at`, `processing_locked_at`, `remote_jid` ou `tenant_id`.
5. **Divergência de timezone:** cálculo de slots livres e verificação de `out_of_hours_only` em UTC causam respostas incorretas fora do fuso local da barbearia.
6. **Segurança de prompt e escalabilidade da Inbox:** risco de prompt injection prometer descontos ou confirmar agendamentos no chat, além de degradação de performance sem índices compostos.

---

## 2. Decisões Arquiteturais

### 2.1 Escopo Funcional V1 (Zero Escrita na Agenda)
- O agente opera exclusivamente em modo **triagem + consulta de disponibilidade real + link de agendamento público**:
  - Responde dúvidas sobre serviços, preços, barbeiros, endereço, horário de funcionamento e instruções/FAQ configuradas pela barbearia.
  - Consulta **slots livres reais** no timezone da barbearia (reaproveitando a lógica do agendamento público, sem expor PII de outros clientes) para informar horários concretos e direcionar ao link público de agendamento.
  - **Não** cria, remarca nem cancela agendamentos diretamente no chat na V1.
- **Fora da V1 (decisão PO, 2026-12-14):** botão opcional "Testar resposta do agente" (simulação dry-run na tela de configuração) permanece fora da V1 para manter o escopo enxuto.

### 2.2 Modelo de Dados Multi-Tenant sob RLS e RPCs Controladas
Todas as tabelas ficam em `public.*` com isolamento estrito por `tenant_id` (`current_tenant_id_from_auth_uid()` + bypass `current_is_super_admin_from_auth_uid()`):

1. **`public.whatsapp_agent_configs`** (`UNIQUE(tenant_id)`):
   - Campos e defaults confirmados:
     - `enabled` (`boolean`, default `false`)
     - `agent_name` (`text`, default `'Assistente'`)
     - `tone` (`text`, CHECK `('friendly', 'professional', 'casual')`, default `'friendly'`)
     - `custom_instructions` (`text`, default `''`)
     - `handoff_pause_minutes` (`integer`, CHECK `15..1440`, default `60`)
     - `debounce_seconds` (`integer`, CHECK `3..15`, default `6`)
     - `daily_ai_limit` (`integer`, CHECK `>= 0`, default `150`)
     - `monthly_ai_limit` (`integer`, CHECK `>= 0`, default `3000`)
     - `out_of_hours_only` (`boolean`, default `false`)
   - **RLS:** `SELECT` para `owner`/`manager`/`receptionist` (e `superadmin`); `INSERT`/`UPDATE` restrito a `owner`/`manager` (e `superadmin`) com `tenant_has_feature(tenant_id, 'whatsapp')`.

2. **`public.whatsapp_conversations`** (`UNIQUE(tenant_id, remote_jid)`):
   - Campos: `id`, `tenant_id`, `remote_jid`, `contact_phone`, `contact_name`, `client_id` (opcional), `status` (`'open' | 'archived'`), `ai_paused_until`, `ai_pause_reason` (`'human_reply' | 'customer_request' | 'media_handoff' | 'manual_toggle' | 'quota_exceeded' | NULL`), `pending_ai_reply_at`, `processing_locked_at`, `unread_count`, `last_message_at`, `last_message_preview`, `created_at`, `updated_at`.
   - **Índice composto obrigatório (Subfase 1):** `(tenant_id, last_message_at DESC)`.
   - **RLS:** **somente `SELECT`** para `owner`/`manager`/`receptionist` do tenant (e `superadmin`). Nenhum `INSERT`/`UPDATE`/`DELETE` direto por `authenticated`.
   - **RPCs controladas (`SECURITY DEFINER`, `SET search_path = public`, ADR-012 / ADR-021):**
     - `mark_whatsapp_conversation_read(p_conversation_id uuid)`
     - `toggle_whatsapp_ai_pause(p_conversation_id uuid, p_paused boolean, p_pause_minutes integer default null)`
     - `archive_whatsapp_conversation(p_conversation_id uuid, p_archived boolean)`
     - Todas validam `tenant_id` autenticado, role (`owner`/`manager`/`receptionist` ou `superadmin`) e `tenant_has_feature(tenant_id, 'whatsapp')`, com `REVOKE ALL FROM PUBLIC, anon` e `GRANT EXECUTE TO authenticated`.

3. **`public.whatsapp_messages`**:
   - Índice único parcial: `UNIQUE(tenant_id, external_message_id) WHERE external_message_id IS NOT NULL` (permite pré-registro `pending` antes do retorno da Evolution API).
   - Campos: `id`, `tenant_id`, `conversation_id` (FK `whatsapp_conversations`), `external_message_id`, `body_hash` (SHA-256 do texto normalizado), `direction` (`'inbound' | 'outbound'`), `sender_type` (`'customer' | 'ai_agent' | 'human_panel' | 'human_phone'`), `sender_user_id`, `message_type` (`'text' | 'audio' | 'image' | 'video' | 'document' | 'sticker' | 'other'`), `body`, `media_metadata` (`jsonb`), `delivery_status` (`'pending' | 'sent' | 'delivered' | 'read' | 'failed'`), `created_at`.
   - **Índice composto obrigatório (Subfase 1):** `(tenant_id, conversation_id, created_at DESC)`.
   - **RLS:** `SELECT` para `owner`/`manager`/`receptionist` do tenant (e `superadmin`); escrita exclusiva via `service_role` nas Edge Functions.

4. **Realtime:** `public.whatsapp_conversations` e `public.whatsapp_messages` publicadas em `supabase_realtime`, respeitando as políticas RLS de `SELECT`.

### 2.3 Echo Protection (Mitigação de Race Condition no Baileys)
- Toda mensagem outbound enviada pelo SMG (`whatsapp-inbox-send` ou `whatsapp-ai-worker`) é **pré-registrada** em `whatsapp_messages` com `delivery_status = 'pending'`, `external_message_id = NULL` e `body_hash = sha256(normalize(text))` **antes** da chamada HTTP `POST /message/sendText/{instanceName}`.
- Após a resposta da Evolution API, a Edge Function atualiza `external_message_id` e `delivery_status = 'sent'` (ou `'failed'` em caso de erro).
- Quando `evolution-webhook` recebe `MESSAGES_UPSERT` com `fromMe = true`:
  1. Se `external_message_id` já existir em `whatsapp_messages`, apenas reconcilia status e ignora.
  2. Senão, busca registro `outbound` com `delivery_status = 'pending'`, `external_message_id IS NULL`, mesmo `(tenant_id, conversation_id)` e mesmo `body_hash` criado nos **últimos 15 segundos**. Havendo match, preenche `external_message_id` e `delivery_status = 'sent'` **sem** acionar pausa humana se `sender_type = 'ai_agent'`.
  3. Somente sem match em (1) e (2), classifica como `sender_type = 'human_phone'`, grava a mensagem na Inbox e aplica pausa humana (`ai_paused_until = now() + handoff_pause_minutes`, `ai_pause_reason = 'human_reply'`).

### 2.4 Debounce (6s), Disparo Assíncrono e Lock com TTL de 2 Minutos
- `evolution-webhook` filtra `@g.us`, `@broadcast`, `status@broadcast` e payloads vazios, grava a mensagem inbound, atualiza `pending_ai_reply_at = now() + debounce_seconds` e responde `200 OK` em `< 100ms`.
- **Gatilho principal (Subfase 2):** disparo assíncrono a partir do webhook respeitando `debounce_seconds` (default 6s) para evitar latência de 1 minuto.
- **Safety net (Subfase 2):** `pg_cron` (a cada 1 minuto) atua exclusivamente como fallback para drenar conversas represadas em caso de falha do disparo assíncrono.
- **Claim com TTL de recuperação:** RPC `claim_pending_whatsapp_ai_conversations(p_limit int)` usa `FOR UPDATE SKIP LOCKED` filtrando `pending_ai_reply_at <= now()`, pausa expirada/nula e `(processing_locked_at IS NULL OR processing_locked_at < now() - interval '2 minutes')`. O worker limpa `processing_locked_at` obrigatoriamente em bloco `finally`.

### 2.5 Timezone, Mídia, Segurança de Prompt, Licenciamento e Anti-Ban
- **Timezone explícito:** cálculo de slots livres e avaliação de `out_of_hours_only` usam sempre o timezone do tenant (default `America/Sao_Paulo`).
- **Mídia:** áudios com duração `<= 120s` (e dentro do limite de payload) são transcritos via Gemini; áudios `> 120s`, imagens, vídeos e documentos recebem resposta padrão de encaminhamento para a equipe e acionam `ai_pause_reason = 'media_handoff'`.
- **Segurança de Prompt:** separação estrita entre `systemInstruction` rígido e conteúdo não confiável do cliente, proibindo explicitamente prometer descontos ou confirmar agendamentos no chat; resposta estruturada JSON `{ replyText, shouldHandoff, handoffReason }`.
- **Licenciamento e Quotas:** reutiliza `FeatureKey: 'whatsapp'` existente. Consumo registrado em `ai_usage_logs` (`feature = 'whatsapp_ai_agent'`) com enforcement de `daily_ai_limit` (150) e `monthly_ai_limit` (3.000) — ambos os medidores visíveis na UI. Ao atingir qualquer limite, apenas a IA pausa (`ai_pause_reason = 'quota_exceeded'`); a Inbox manual permanece 100% operacional.
- **RBAC:** `owner`, `manager` e `receptionist` operam a Inbox; apenas `owner` e `manager` alteram configurações do agente; `barber` não tem acesso à Inbox nem à configuração.
- **Anti-ban Baileys:** envios da IA usam `options: { delay: 1200..2500, presence: "composing" }`.

---

## 3. Fatiamento de Entrega e STOP GATES

1. **Subfase 1 — Fundação de Dados, Webhook e Inbox em Tempo Real:**
   - Migration local (`whatsapp_agent_configs`, `whatsapp_conversations`, `whatsapp_messages`, índices compostos, RLS somente `SELECT`, RPCs controladas, Realtime).
   - Evolução de `evolution-webhook` (`MESSAGES_UPSERT`, `MESSAGES_UPDATE`, filtro de grupos/broadcasts, echo protection 15s, detecção `human_phone`) + nova Edge Function `whatsapp-inbox-send`.
   - Tela de Inbox Realtime no SMG Barber (RBAC `owner`/`manager`/`receptionist`, `barber` bloqueado).
   - **STOP GATE 1:** testes unitários + `typecheck`, `test`, `architecture:ci`, `build`, `git diff --check`; revisão do PO antes da Subfase 2 (migrations apenas locais).
2. **Subfase 2 — Motor do Agente IA, Debounce, Slots Reais, Áudio e Handoff:**
   - RPC `claim_pending_whatsapp_ai_conversations` (TTL 2 min), disparo assíncrono pós-debounce + `pg_cron` 1 min fallback, Edge Function `whatsapp-ai-worker` (timezone `America/Sao_Paulo`, slots reais, áudio `<= 120s`, `systemInstruction` rígido, anti-ban).
   - **STOP GATE 2:** testes unitários completos + validação controlada em STAGING com número de teste.
3. **Subfase 3 — Configuração do Agente, Quotas e Validação E2E:**
   - Enforcement de quotas diária/mensal em `ai_usage_logs`, tela de configuração restrita a `owner`/`manager` com medidores duplos de consumo (sem botão dry-run na V1), suíte E2E Playwright em `tests/e2e/`.
   - **STOP GATE 3 (D8):** E2E verde em STAGING, sequência completa SMG e autorização explícita do PO para deploy em produção (`MERGE ≠ DEPLOY PROD`).

---

## 4. Consequências

- **Positivas:** Entrega valor imediato já na Subfase 1 (Inbox multi-atendente em tempo real), elimina risco de double-booking/alucinação na agenda na V1, neutraliza race condition de echo do Baileys e garante controle de custo previsível por barbearia.
- **Trade-offs:** Escrita direta de agendamentos no WhatsApp fica para V2; botão dry-run de teste do agente fica fora da V1 para acelerar a entrega.
- **Governança:** Aplicação de migrations e deploy de Edge Functions em STAGING/PROD permanecem sujeitos aos STOP GATES e à aprovação explícita do PO (ADR-026, ADR-048).
