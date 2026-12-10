# ADR-062: Integração Multi-Tenant WhatsApp via Evolution API v2 (`WHATSAPP-BAILEYS`) — Fase A

- **Status:** Accepted (PO Augusto, 2026-12-10)
- **Data:** 2026-12-10
- **Contexto:** Evolução de comunicação do SMG Barber (`FeatureKey: 'whatsapp'`) para permitir que cada barbearia conecte seu próprio número de WhatsApp via Evolution API v2 (`WHATSAPP-BAILEYS`) com pareamento por QR Code, preservando isolamento multi-tenant, Zero Mock e fallback gracioso para links manuais `wa.me` (`src/utils/whatsappHub.ts`).

---

## 1. Decisão Arquitetural

1. **Provedor e Modo:** Evolution API v2 com `integration: "WHATSAPP-BAILEYS"` (1 instância dedicada por `tenant_id`, convenção determinística `smg_<12_hex_do_tenant_id>`).
2. **Estado Persistido sob RLS (`public.tenant_whatsapp_instances`):**
   - Tabela com `UNIQUE(tenant_id)` e `UNIQUE(instance_name)`, RLS estrito via `current_tenant_id_from_auth_uid()` e `current_is_super_admin_from_auth_uid()`.
   - Clientes autenticados possuem apenas `SELECT`; mutações ocorrem exclusivamente nas Edge Functions (`service_role`), impedindo manipulação de `instance_name` pelo navegador.
3. **Edge Functions Dedicadas:**
   - **`evolution-manager` (`verify_jwt = true`):** valida JWT, role (`owner`/`manager`/`superadmin`) e `tenant_has_feature(tenant_id, 'whatsapp')`. Gerencia `status`, `connect` (cria instância + obtém QR Code), `refresh_qr` e `disconnect` (logout).
   - **`evolution-webhook` (`verify_jwt = false`):** recebe eventos da Evolution API (`QRCODE_UPDATED`, `CONNECTION_UPDATE`, `MESSAGES_UPSERT`, `MESSAGES_UPDATE`, `SEND_MESSAGE`) protegido por segredo `EVOLUTION_WEBHOOK_SECRET` comparado em tempo constante (`timingSafeEqual`).
4. **Segurança & Zero Mock:**
   - `EVOLUTION_API_BASE_URL`, `EVOLUTION_API_KEY` e `EVOLUTION_WEBHOOK_SECRET` residem exclusivamente nos secrets do Supabase (nunca no bundle React).
   - Validação anti-SSRF obrigatória em `EVOLUTION_API_BASE_URL` (`https://` público).
   - Quando os secrets ainda não estiverem configurados no ambiente, `evolution-manager` retorna HTTP `503` com `{ code: "EVOLUTION_NOT_CONFIGURED" }` — **nunca** gera QR Code fictício.
5. **Fallback Gracioso:**
   - Enquanto a instância não estiver `connected`, toda a operação de atendimento continua usando os links manuais `wa.me/55...` em `src/utils/whatsappHub.ts` sem impacto no balcão.

---

## 2. Fases de Entrega

- **Fase A (este ADR):** Tabela RLS `tenant_whatsapp_instances`, Edge Functions `evolution-manager` e `evolution-webhook`, registro em `supabase/config.toml`, `services/whatsappEvolutionService.ts` e card de conexão/QR Code em `/#/ecosystem?tab=integrations`.
- **Fase B (próxima):** Conectar `process-reminders` e `waitlist-notifier` ao `POST /message/sendText/{instanceName}` com `delay`/`presence` anti-ban e registro em `integration_sync_logs`.
- **Fase C (futura):** Retorno Inteligente (`SmartReturn`) automatizado e tratamento de confirmações via `MESSAGES_UPSERT`.

---

## 3. Consequências

- **Positivas:** Isolamento total por barbearia, zero exposição de credenciais no front-end, caminho limpo para automação de lembretes 2h/24h e lista de espera sem quebrar fluxos manuais.
- **Riscos mitigados:** Quedas de sessão Baileys são refletidas automaticamente via `CONNECTION_UPDATE` com botão de reconexão imediata por QR Code.
- **Governança:** Aplicação da migration e deploy das Edge Functions em produção permanecem bloqueados até autorização explícita do PO (`MERGE ≠ DEPLOY PROD`).
