---
name: evolution-api-smg
description: >-
  Referência técnica da Evolution API v2 (WHATSAPP-BAILEYS) e arquitetura oficial
  para integrar WhatsApp multi-tenant no SMG Barber (instâncias por barbearia,
  pareamento via QR Code, envio de texto/mídia, proteção anti-ban, webhooks e
  automação de lembretes/retorno). Use quando planejar, implementar ou depurar
  qualquer integração de WhatsApp ou Evolution API no SMG.
---

# Evolution API v2 (`WHATSAPP-BAILEYS`) no SMG Barber

> **Fonte oficial:** https://docs.evolutionfoundation.com.br/evolution-api
> **Integração adotada (decisão PO):** `WHATSAPP-BAILEYS` (WhatsApp Web multidevice pareado via QR Code — cada barbearia conecta seu próprio número).
> **Governança SMG:** Toda criação de nova Edge Function ou tabela/migration exige ADR aprovado pelo PO (`AGENTS.md`). Nunca expor `apikey` global ou token de instância no front-end React.

---

## 1. Autenticação e Modelo Multi-Tenant

- **Autenticação Evolution API:** Header `apikey: <GLOBAL_API_KEY ou INSTANCE_TOKEN>` + `Content-Type: application/json`.
- **1 instância isolada por `tenant_id`:**
  - Convenção de nome: `smg_<primeiros_12_chars_do_tenant_id>` (determinístico, sem colisão entre barbearias).
  - Mapear `tenant_id ↔ instanceName` no PostgreSQL (via `public.tenant_integrations` ou tabela dedicada sob RLS com `current_tenant_id_from_auth_uid()`).
  - **Nunca** aceitar `instanceName` arbitrário vindo do front-end — sempre resolver no servidor a partir do `tenant_id` do JWT autenticado (`owner`/`manager`).
- **Segredos apenas server-side:** `EVOLUTION_API_BASE_URL` e `EVOLUTION_API_KEY` ficam exclusivamente nos secrets das Edge Functions do Supabase (nunca com prefixo `VITE_` nem `SUPABASE_`).

---

## 2. Cheatsheet de Endpoints REST (`WHATSAPP-BAILEYS` v2)

### Ciclo de Vida da Instância e QR Code
- **Criar instância:** `POST {BASE_URL}/instance/create`
  ```json
  {
    "instanceName": "smg_<tenant_id_prefix>",
    "integration": "WHATSAPP-BAILEYS",
    "qrcode": true,
    "webhook": {
      "enabled": true,
      "url": "https://<project>.supabase.co/functions/v1/evolution-webhook",
      "webhookByEvents": false,
      "webhookBase64": false,
      "events": [
        "QRCODE_UPDATED",
        "CONNECTION_UPDATE",
        "MESSAGES_UPSERT",
        "MESSAGES_UPDATE",
        "SEND_MESSAGE"
      ]
    }
  }
  ```
- **Gerar/obter QR Code:** `GET {BASE_URL}/instance/connect/{instanceName}` → retorna `qrcode.base64` para renderizar na tela da barbearia.
- **Consultar estado da conexão:** `GET {BASE_URL}/instance/connectionState/{instanceName}` → `open` | `connecting` | `close`.
- **Listar instâncias:** `GET {BASE_URL}/instance/fetchInstances`
- **Desconectar sessão (Logout):** `DELETE {BASE_URL}/instance/logout/{instanceName}`
- **Excluir instância:** `DELETE {BASE_URL}/instance/delete/{instanceName}`

### Webhooks
- **Configurar/atualizar webhook:** `POST {BASE_URL}/webhook/set/{instanceName}`
  - `QRCODE_UPDATED`: novo QR Code base64 gerado (renovar na UI enquanto `connecting`).
  - `CONNECTION_UPDATE`: transição `connecting` → `open` (conectado) ou `close` (desconectado — alertar gestor).
  - `MESSAGES_UPSERT`: mensagem recebida (ex.: cliente respondendo confirmação de horário).
  - `MESSAGES_UPDATE` / `SEND_MESSAGE`: status de envio, entrega e leitura.

### Envio de Mensagens
- **Texto:** `POST {BASE_URL}/message/sendText/{instanceName}`
  ```json
  {
    "number": "5511999999999",
    "text": "Fala *João*, passando pra confirmar seu horário hoje às *15:00*.",
    "options": {
      "delay": 1500,
      "presence": "composing"
    }
  }
  ```
- **Mídia (imagem/PDF/áudio):** `POST {BASE_URL}/message/sendMedia/{instanceName}`
  ```json
  {
    "number": "5511999999999",
    "mediatype": "image",
    "media": "https://...",
    "caption": "Legenda opcional"
  }
  ```

---

## 3. Regras Obrigatórias para `WHATSAPP-BAILEYS` (Anti-Ban & Resiliência)

1. **Normalização de número:** sempre usar o padrão `55` + DDD + número (apenas dígitos), reutilizando `cleanPhoneNumber()` de `src/utils/whatsappHub.ts`.
2. **Comportamento humano no envio:** enviar `options: { delay: 1200..2500, presence: "composing" }` e espaçar lotes em crons (nunca rajadas simultâneas de dezenas de mensagens no mesmo segundo).
3. **Idempotência estrita:** manter `FOR UPDATE SKIP LOCKED` e logs de disparo (`claim_due_reminders` / `integration_sync_logs`) para impedir envio duplicado em retries.
4. **Monitoramento de queda de sessão:** `WHATSAPP-BAILEYS` pode desconectar se o aparelho ficar offline ou revogar dispositivos; tratar `CONNECTION_UPDATE` (`state: 'close'`) marcando `tenant_integrations.status = 'error'` e exibindo botão de reconexão por QR Code.
5. **Fallback gracioso:** se o plano não tiver `FeatureKey: 'whatsapp'` ou a instância não estiver `open`, manter o fluxo manual via `generateWhatsAppLink()` (`wa.me/55...`) em `src/utils/whatsappHub.ts`.

---

## 4. Pontos de Encaixe no SMG Barber

| Fase | Escopo | Arquivos / Recursos SMG |
|---|---|---|
| **Fase A — Conexão & QR Code** | Edge Function `evolution-manager` (criar instância, obter QR, status, logout) + `evolution-webhook` (`QRCODE_UPDATED` / `CONNECTION_UPDATE`) + card na UI | `/#/ecosystem?tab=integrations`, `services/integrationService.ts`, `public.tenant_integrations` |
| **Fase B — Lembretes & Lista de Espera** | Substituir `[MOCK DISPATCH]` por `sendText` real com log em `integration_sync_logs` | `supabase/functions/process-reminders/index.ts`, `supabase/functions/waitlist-notifier/index.ts` |
| **Fase C — Retorno Inteligente & Confirmação** | Disparos controlados de reengajamento e leitura de confirmação simples via `MESSAGES_UPSERT` | `pages/SmartReturn.tsx`, `src/utils/whatsappHub.ts` |

---

## 5. Checklist de Validação Antes de Entregar Integração

- [ ] ADR aprovado pelo PO antes de criar Edge Functions ou migrations.
- [ ] `FeatureKey: 'whatsapp'` verificado (`tenant_has_feature`) no servidor e na UI.
- [ ] Zero credenciais Evolution API no bundle cliente (`src/`, `pages/`, `components/`).
- [ ] Testes unitários cobrindo payload `sendText`, normalização `55...`, idempotência e fallback quando instância estiver `close`.
- [ ] `npm run typecheck`, `npm run test`, `npm run architecture:ci` e `npm run build` verdes.
