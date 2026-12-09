# Requisitos — Sub-unidade: Roteamento, Resiliência de Chunks e Offline

> **Sub-unidade:** `shell-frontend-design-system/roteamento-resiliencia-offline` (Unidade 35/36)
> **Módulo Pai:** `shell-frontend-design-system`
> **Fontes de Evidência:** `index.tsx`, `App.tsx`, `src/lib/routing/lazyWithRetry.ts`, `src/lib/apps/moduleRegistry.ts`, `components/RouteErrorBoundary.tsx`, `src/components/ErrorBoundary.tsx`, `vercel.json`.

---

## 1. Regras de Negócio (RN)

### RN-12A.01 — Cadeia de Guards de Rota (`App.tsx`) `🟢 CONFIRMADO`
- `ProtectedRoute`: exige sessão autenticada, redireciona cadastro pendente para `/onboarding/provision` e `pending`/`suspended` para `/pending-approval`, aplicando `authorizationService.getNavigationState`.
- `ManagerRoute`: bloqueia `barber` e `receptionist`.
- `SuperAdminRoute`: restringe console de plataforma a superadmins.
- `ModuleRoute` + `FeatureRoute`: validam habilitação do módulo no vertical (`APP_ENABLED_MODULES`) e feature flag do plano (`<FeatureGuard>`).
- Redirects legados: `BookingSlugRedirect` redireciona `/c/:tenantSlug*` e `/booking/:tenantSlug` para `/agendar/:tenantSlug`.

### RN-12A.02 — Chunk Recovery Pós-Deploy (`lazyWithRetry.ts`) `🟢 CONFIRMADO`
- Reconhece `7` padrões de erro de carregamento de chunk (`isChunkLoadError`).
- Usa chave `smg:chunk_reload_at` em `sessionStorage` com cooldown de `15_000` ms para evitar loop infinito de recarga.
- Em caso de reload disparado, retorna Promise pendente para impedir renderização transitória de tela de erro antes do navegador recarregar.

### RN-12A.03 — Isolamento de Falhas e Status Offline `🟢 CONFIRMADO`
- `RouteErrorBoundary` isola exceções por rota com reset automático via `resetKey` (mudança de rota) e ação dedicada para `isChunkError`.
- `ErrorBoundary` raiz registra erro via `logger` com `safeRedact` fail-open (`src/components/ErrorBoundary.tsx`).
- `OfflineStatusBanner` informa perda de conectividade ao operador no `Layout.tsx`.

---

## 2. Cenários de Aceite (Gherkin)

```gherkin
Funcionalidade: Roteamento Protegido e Resiliência de Chunks

  Cenário: Prevenção de loop infinito de reload em falha persistente de chunk
    Dado que smg:chunk_reload_at foi gravado há menos de 15 segundos em sessionStorage
    Quando lazyWithRetry captura nova falha de chunk
    Então não deve chamar window.location.reload() novamente
    E deve propagar o erro para o RouteErrorBoundary exibir o botão de recarga manual

  Cenário: Redirecionamento de URL legada de agendamento
    Dado que um cliente acessa "/#/booking/barbearia-central"
    Quando BookingSlugRedirect processa a rota
    Então deve redirecionar para "/#/agendar/barbearia-central"
```
