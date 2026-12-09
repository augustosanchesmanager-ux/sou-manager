# Diagrama C4 — Nível 1: Contexto (`c4-context`)

> **Gerado por:** Reversa Architect (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Confiança:** `🟢 CONFIRMADO` (atores, plataforma central e sistemas externos extraídos diretamente de `inventory.md`, `App.tsx`, `domain/` e `supabase/functions/`).

```mermaid
flowchart LR
    subgraph Personas["Atores e Usuários"]
        P_Gestor["Gestor ou Dono da Barbearia - Papel manager"]
        P_Barbeiro["Barbeiro - Papel barber"]
        P_Recep["Recepcionista - Papel receptionist"]
        P_Cliente["Cliente Final - Agendamento Público, Totem Kiosk e Feedback"]
        P_Super["SuperAdmin SMG - Operação da Plataforma e Suporte"]
        P_Parceiro["Sistema Parceiro Externo - API REST v1 e Webhooks"]
    end

    S_SMG["SMG Barber Platform - SaaS Multi-Tenant de Gestão, PDV, Financeiro, Comissões e BI"]

    subgraph Externos["Sistemas e Serviços Externos"]
        E_Supabase["Supabase Cloud - PostgreSQL RLS, Auth, Realtime, Storage, Edge, Vault"]
        E_Gemini["Google Gemini AI - Diagnóstico BI e Copiloto Estratégico"]
        E_Stripe["Stripe - Webhooks de Cobrança SaaS"]
        E_ViaCEP["ViaCEP - Consulta de CEP no Onboarding"]
        E_Reviews["Google Reviews - Sincronização de Avaliações"]
        E_WhatsApp["WhatsApp wa.me - Envio Assistido de Mensagens e Retorno"]
        E_Vercel["Vercel - Hospedagem SPA, CDN e Analytics"]
    end

    P_Gestor -->|"Gerencia agenda, PDV, caixa, comissões, RBAC e BI via HTTPS SPA"| S_SMG
    P_Barbeiro -->|"Consulta agenda, metas e fila da cadeira via HTTPS SPA"| S_SMG
    P_Recep -->|"Opera agenda geral, clientes e baixa no PDV via HTTPS SPA"| S_SMG
    P_Cliente -->|"Agenda horários, avalia e faz check-in Totem sem login via HTTPS"| S_SMG
    P_Super -->|"Administra planos, acessos e telemetria Supabase via HTTPS SPA"| S_SMG
    P_Parceiro -->|"Consome API /v1/* com Bearer smg_live_ e recebe Webhooks HMAC"| S_SMG

    S_SMG -->|"Persiste dados isolados por tenant, RPCs e executa Edge Functions"| E_Supabase
    S_SMG -->|"Envia métricas agregadas e recebe planos JSON"| E_Gemini
    E_Stripe -->|"Envia webhooks assinados HMAC-SHA256"| S_SMG
    S_SMG -->|"Consulta endereço por CEP"| E_ViaCEP
    S_SMG -->|"Sincroniza notas e comentários"| E_Reviews
    S_SMG -->|"Abre fluxos formatados wa.me"| E_WhatsApp
    E_Vercel -->|"Serve bundle estático Vite + React 19 e coleta analytics"| P_Gestor
```

## Resumo de Relacionamentos de Contexto (`🟢 CONFIRMADO`)

| Ator / Sistema | Protocolo / Canal | Finalidade Principal |
|---|---|---|
| **Gestor, Barbeiro, Recepcionista, SuperAdmin** | HTTPS SPA (`HashRouter`, JWT Supabase Auth ou Demo Mode local) | Operação diária protegida por `ProtectedRoute`, `ManagerRoute`, `SuperAdminRoute` e `role_permissions` |
| **Cliente Final** | HTTPS anônimo (`/agendar/:slug`, `/feedback/:slug`, `/kiosk/:slug`) | Agendamento autônomo em grade âncora, avaliação pública e autoatendimento em Totem/QR |
| **Parceiro Externo (Fase 8)** | HTTPS REST (`/v1/*`) + Webhooks HMAC-SHA256 | Consulta de catálogo/criação de comandas via API Key e recebimento de eventos assinados |
| **Supabase Cloud** | HTTPS PostgREST / RPC, WSS Realtime, Vault HTTP via `pg_net` | Persistência relacional de 118 tabelas, RLS multi-tenant e execução serverless Deno |
| **Google Gemini / Stripe / ViaCEP / Google Reviews** | HTTPS JSON / HMAC | Inteligência analítica sem alucinação matemática, eventos de faturamento SaaS, CEP e reviews |
