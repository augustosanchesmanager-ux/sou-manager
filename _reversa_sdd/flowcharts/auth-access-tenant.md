# Fluxograma — Módulo `auth-access-tenant`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Boot de Sessão, Resolução de Tenant e Guardas de Rota

```mermaid
flowchart TD
    Boot["Boot da Aplicação (AppProvider + AuthProvider + TenantProvider)"] --> ResolveHost["resolveApp(window.location.hostname)"]
    ResolveHost --> SupabaseMode{"evaluateRuntimeSupabaseMode()"}
    SupabaseMode -->|"hasEnv = true"| RealClient["Cliente Supabase Real (Proxy Multi-Schema)"]
    SupabaseMode -->|"localhost sem env"| DemoClient["Local Demo Client (localStorage)"]
    SupabaseMode -->|"produção sem env"| MissingCfg["missing-config"]

    RealClient --> SessionInit["getSession + onAuthStateChange"]
    DemoClient --> SessionInit

    SessionInit --> Transition{"decideSessionTransition()"}
    Transition -->|"SIGN_OUT"| ClearAuth["Limpar sessão, single-flight e circuit breaker -> /login"]
    Transition -->|"SILENT_REFRESH"| SkipOrBg["Se TOKEN_REFRESHED retorna; senão atualiza em background"]
    Transition -->|"COLD_BOOT_OR_USER_SWITCH"| FetchCtx["fetchAccessContext() com single-flight por token"]

    FetchCtx --> TokenOk{"isSessionUsableForAccessContext?"}
    TokenOk -->|"Não"| Refresh["Tenta getSession() atualizado"]
    TokenOk -->|"Sim"| RpcCall["RPC get_auth_access_context()"]
    Refresh --> RpcCall

    RpcCall --> RpcFail{"Erro de autorização?"}
    RpcFail -->|"401 / PGRST301"| ForceLogout["signOut({ scope: 'local' }) uma vez"]
    RpcFail -->|"403 / 42501"| TerminalNoSignOut["Interrompe fallback, preserva sessão"]
    RpcFail -->|"Erro transitório"| SafeFallback["Fallback profiles/staff (SEC-10: sem superadmin)"]
    RpcFail -->|"Sucesso"| CheckTenant{"Tem tenantId?"}

    CheckTenant -->|"Não e accessRole=unknown"| CheckInvite["RPC get_my_pending_invite_token()"]
    CheckTenant -->|"Sim"| TenantCtx["TenantProvider -> resolveTenantForUser()"]

    TenantCtx --> UserTenants{"user_tenants tem registros?"}
    UserTenants -->|"Sim"| MatchApp["Seleciona tenant compatível com appSlug"]
    UserTenants -->|"Não"| LegacyFallback["Lê profiles + staff"]

    MatchApp --> TrialCheck{"tenant.status === 'trial'?"}
    TrialCheck -->|"Sim"| SyncTrial["RPC sync_expired_trial_for_current_tenant()"]
    TrialCheck -->|"Não"| ProtectedGate["ProtectedRoute (App.tsx)"]
    SyncTrial --> ProtectedGate

    ProtectedGate --> PendingReg{"pendingRegistration?"}
    PendingReg -->|"Sim"| GoProvision["Redirect /onboarding/provision"]
    PendingReg -->|"Não"| ProfileCheck{"!isSuperAdmin e profileStatus pending/suspended?"}
    ProfileCheck -->|"Sim"| GoPending["Redirect /pending-approval"]
    ProfileCheck -->|"Não"| AuthzSvc["authorizationService.getNavigationState()"]

    AuthzSvc -->|"accessLevel = onboarding"| GoWelcome["Redirect /onboarding/welcome (fora de /onboarding/*)"]
    AuthzSvc -->|"accessLevel = none"| GoPending
    AuthzSvc -->|"full / restricted / readonly"| RenderOutlet["Renderiza Outlet + InstitutionalAppRedirect"]
```

## 2. Máquina de Estados do Ciclo de Vida do Tenant (`tenantLifecycleService`)

```mermaid
stateDiagram-v2
    [*] --> draft : provision_new_tenant
    draft --> trial : Início de trial
    draft --> cancelled : Cancelamento pré-ativação
    trial --> active : Assinatura ativada
    trial --> past_due : Trial expirado / inadimplência
    trial --> cancelled : Cancelamento
    active --> past_due : Inadimplência
    active --> cancelled : Cancelamento
    past_due --> active : Regularização
    past_due --> suspended : Bloqueio por atraso
    past_due --> cancelled : Cancelamento
    suspended --> active : Reativação
    suspended --> cancelled : Cancelamento definitivo
    cancelled --> archived : Retenção terminal
    archived --> [*]
```
