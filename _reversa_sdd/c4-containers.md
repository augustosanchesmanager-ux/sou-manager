# Diagrama C4 — Nível 2: Containers (`c4-containers`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Confiança:** `🟢 CONFIRMADO` (containers derivados de `inventory.md`, `dependencies.md`, `vite.config.ts`, `vercel.json`, `src/lib/supabase/client.ts` e `supabase/`).

```mermaid
flowchart TD
    Usuario["Navegadores Web e Totem Kiosk - Desktop, Mobile e Tablet"]
    Parceiro["Parceiros e Receptores Webhook Externos"]

    subgraph VercelHost["Infraestrutura Vercel"]
        SPA["Container Web SPA - React 19, Vite 6, TypeScript 5.8, Tailwind v4, HashRouter"]
        LocalDB["Armazenamento Local do Navegador - IndexedDB Dexie Offline Queue e LocalStorage Demo/Tema"]
    end

    subgraph SupabasePlatform["Supabase Platform"]
        Auth["Supabase Auth - JWT e Sessões"]
        PostgREST["PostgREST e Realtime - Proxy Multi-Schema public ou barber"]
        PG["PostgreSQL Database - 118 Tabelas, RLS, RPCs SECURITY DEFINER, pg_cron, pg_net e Vault"]
        Storage["Supabase Storage - Bucket exports XLSX e Mídia"]
        EdgeAPI["Edge Functions API e IA - api-gateway, ai-analyst, gemini-assistant, import-export"]
        EdgeWorkers["Edge Functions Assíncronas e Billing - worker-dispatcher D8, webhook-dispatcher, stripe-webhook, crons"]
        EdgePortal["Edge Functions Auth e Operação - portal-auth, admin-create-user, invite-team-member, reminders, reviews"]
    end

    subgraph ExtCloud["APIs Externas"]
        Gemini["Google Gemini AI API"]
        Stripe["Stripe Billing"]
        ViaCEP["ViaCEP e Google Reviews"]
    end

    Usuario -->|"Carrega SPA e navega via HashRouter HTTPS"| SPA
    SPA <-->|"Enfileira ações offline Dexie e salva tema ou sessão demo"| LocalDB
    SPA -->|"Autentica e renova sessão JWT HTTPS"| Auth
    SPA -->|"Queries isoladas por tenant e RPCs transacionais HTTPS e WSS"| PostgREST
    SPA -->|"Invoca análises IA e exportação XLSX JWT HTTPS"| EdgeAPI
    SPA -->|"Invoca convites e auth de portal HTTPS"| EdgePortal
    SPA -->|"Busca CEP público HTTPS"| ViaCEP

    PostgREST -->|"Executa SQL sob policies RLS e SECURITY DEFINER"| PG
    PG -->|"Dispara worker D8 e webhook-dispatcher via pg_cron + pg_net + Vault"| EdgeWorkers
    EdgeAPI -->|"Lê métricas e persiste XLSX"| PG
    EdgeAPI -->|"Armazena planilhas assinadas"| Storage
    EdgeAPI -->|"Prompt estruturado JSON"| Gemini
    EdgeWorkers -->|"Grava comissões D8 via role NOLOGIN worker_dispatcher"| PG
    EdgeWorkers -->|"Entrega payload HMAC-SHA256 timeout 8s"| Parceiro
    Parceiro -->|"Consome REST Bearer SHA-256 HTTPS"| EdgeAPI
    Stripe -->|"Webhook HMAC stripe-signature HTTPS"| EdgeWorkers
    EdgePortal -->|"Sincroniza avaliações e envia convites"| ViaCEP
    EdgePortal -->|"Atualiza tabelas de operação"| PG
```

## Catálogo de Containers (`🟢 CONFIRMADO`)

| Container | Tecnologia / Runtime | Responsabilidade Principal |
|---|---|---|
| **Web SPA (`index.tsx` → `App.tsx`)** | React 19.3, Vite 6.2, Tailwind v4, React Router 7 (`HashRouter`), 7 chunks vendor | Renderiza UI multi-tenant, executa regras de domínio no cliente (`domain/`, `application/`), valida guards e controla fila offline |
| **Navegador Local (`Dexie` + `localStorage`)** | IndexedDB (`Dexie 4.4`) + Web Storage | Fila offline Fase 1 (bloqueando mutações financeiras), cache de cooldown de chunks (`15s`), tema e Demo Mode em `localhost` |
| **PostgreSQL Core (`supabase/migrations/`)** | PostgreSQL 16 + RLS + `pg_cron` + `pg_net` + Vault | Fonte da verdade de dados (`118` tabelas), RPCs transacionais atômicas, helpers `SECURITY DEFINER` e agendadores zero-idle |
| **Supabase Auth, PostgREST & Storage** | GoTrue + PostgREST + Realtime WSS + Storage | Autenticação JWT, roteamento dinâmico multi-schema e bucket privado `exports` |
| **Edge Functions (16 funções Deno)** | Supabase Edge Runtime (`Deno`, Web Crypto API, `exceljs`) | API Gateway `/v1/*`, Dispatcher D8 sem `service_role`, Webhooks HMAC, IA Gemini sem alucinação, Stripe Webhook e monitor de uso |
