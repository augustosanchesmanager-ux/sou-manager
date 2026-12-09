# `onboarding-provisionamento` — Tarefas de Implementação

> Unit `2/36` · Caso de uso aninhado em `autenticacao-acesso-tenant/`.

## Pré-requisitos
- [ ] Unit pai `autenticacao-acesso-tenant` implementada (`AuthContext`, `TenantContext`, `ProtectedRoute`, helpers RLS)
- [ ] Migrations SQL com `provision_new_tenant`, `start_trial`, `save_onboarding_step`, `complete_onboarding`, `invite_team_member`, `prepare_invite_user`, `accept_invite`, `revoke_invite`, `resend_invite`, `list_team_invitations` e trigger `handle_new_manager_profile`
- [ ] Edge Function `invite-team-member` com `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` e `APP_URL` configurada nas Redirect URLs do Supabase Auth

## Tarefas

- [ ] T-01, Implementar `TenantProvisioningServiceImpl` e tela `/onboarding/provision`
  - Origem no legado: `application/tenantProvisioning.ts:61-144`, `pages/onboarding/Provision.tsx:24-106`, `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql:16-96`
  - Critério de pronto: `provision` valida entradas, executa `provision_new_tenant` de forma idempotente via `auth.uid()`, emite `TenantCreated` apenas para novos tenants e re-resolve `AuthContext`/`TenantContext` com proteção `runRef` e fallback manual `needsForm`
  - Confiança: 🟢

- [ ] T-02, Implementar tela `/onboarding/welcome` com leitura de progresso e CTA contextual
  - Origem no legado: `pages/onboarding/Welcome.tsx:33-165`
  - Critério de pronto: exibe nome da barbearia, plano atual (`Plano Free/Pro/Premium`), % calculado por `STEP_KEYS` sem bloquear caso `getSettings` falhe, e botão para `/onboarding/shop-setup`
  - Confiança: 🟢

- [ ] T-03, Implementar `CompleteOnboardingServiceImpl` (`saveCompanyStep`, `saveOperationalStep`, `ensureInitialCatalog`, `complete`)
  - Origem no legado: `application/onboarding.ts:111-267`
  - Critério de pronto: valida `phone` e métricas `> 0`, persiste steps idempotentemente, evita seed duplicado se já houver serviços, finaliza com `complete_onboarding` + `TenantOnboardingCompleted` + `tenantLifecycleService.startTrial()`
  - Confiança: 🟢

- [ ] T-04, Implementar wizard `ShopSetup` em 3 passos com estado unificado e proteção anti-regressão
  - Origem no legado: `pages/onboarding/ShopSetup.tsx:40-420`
  - Critério de pronto: estado dos 3 passos preservado ao voltar, functional updaters não sobrescrevem entrada digitada, refetch pós-Passo 1 hidrata `settings`, "Salvar como rascunho" mantém `'draft'`, e Publicar aguarda `refreshTenant()` antes de ir para `/dashboard`
  - Confiança: 🟢

- [ ] T-05, Implementar `TeamInvitationServiceImpl` com validação de papéis convidáveis e eventos
  - Origem no legado: `application/teamInvitation.ts:45-186`
  - Critério de pronto: aceita somente `'barber'` e `'receptionist'`, normaliza e-mail, publica `StaffInvited` na criação e `StaffAccepted` no aceite, e expõe `revoke`, `resend`, `list`, `listForCurrentUser` e `getByToken`
  - Confiança: 🟢

- [ ] T-06, Implementar Edge Function `invite-team-member` com separação `callerClient` × `supabaseAdmin`
  - Origem no legado: `supabase/functions/invite-team-member/index.ts:9-119`
  - Critério de pronto: autentica token Bearer, executa RPC `invite_team_member` com JWT do chamador (respeitando `auth.uid()`, D2 e limite `maxStaff` D3) e dispara `inviteUserByEmail` apontando para `/#/accept-invite/<token>` (com fallback explícito se `APP_URL` vazio)
  - Confiança: 🟢

- [ ] T-07, Implementar tela `/accept-invite/:token` com suporte a usuário novo, existente e já autenticado
  - Origem no legado: `pages/AcceptInvite.tsx:14-199`
  - Critério de pronto: valida `status === 'pending'` e expiração, trata `prepare_invite_user`, `signUp` + confirmação de e-mail pendente, aceite atômico, `refreshAccessContext` + `refreshTenant` e redirect `/dashboard?welcome=<role>`
  - Confiança: 🟢

## Tarefas de Teste

- [ ] TT-01, Testar `TenantProvisioningServiceImpl` (validação de obrigatórios, `TenantCreated` somente em `!alreadyExists`, erro sem `auth.uid()`)
- [ ] TT-02, Testar `CompleteOnboardingServiceImpl` (seed idempotente em `ensureInitialCatalog`, validação de intervalo/duração/horizonte `<= 0` e publicação de eventos)
- [ ] TT-03, Testar `TeamInvitationServiceImpl` (bloqueio de role `'manager'`, e-mail sem `@`, publicação `StaffInvited`/`StaffAccepted`)
- [ ] TT-04, Testar proteção `stale-draft` e functional updaters em `ShopSetup` (`await refreshTenant()` antes de `/dashboard`)
- [ ] TT-05, Testar fluxo E2E de provisionamento e onboarding completo (`tests/e2e/flows/flow6-tenant-provisioning.spec.ts`, `flow6a-signup-ui.spec.ts`, `flow7-onboarding-completo.spec.ts`)
- [ ] TT-06, Testar fluxo E2E de convite e aceite de equipe (`tests/e2e/flows/flow8-team-invitations.spec.ts`), incluindo convite expirado e limite do plano

## Ordem Sugerida
1. Garantir RPCs SQL (`provision_new_tenant`, `start_trial`, `complete_onboarding`, `invite_team_member`, `accept_invite`) e Edge Function `invite-team-member` (T-06).
2. Implementar Application Services e testes unitários (`TenantProvisioningService`, `CompleteOnboardingService`, `TeamInvitationService` — T-01, T-03, T-05).
3. Implementar telas React (`Provision`, `Welcome`, `ShopSetup`, `AcceptInvite` — T-02, T-04, T-07) e validar com suíte E2E `flow6..flow8`.

## Lacunas Pendentes (🔴)
- Validar se o link de resumo no Passo 3 de `ShopSetup.tsx:300` (`/#/c/${tenantSlug}`) deve passar a exibir diretamente a rota canônica `/#/agendar/${tenantSlug}`.
- Confirmar os detalhes SQL internos de `prepare_invite_user` e `accept_invite` (regras de expiração e tratamento de usuário já vinculado) caso haja reescrita das migrations.
- Atualizar comentário legado em `application/onboarding.ts:17` ("hardcoded free") e alinhar duração de `7` dias em `docs/TAXONOMY.md`.
