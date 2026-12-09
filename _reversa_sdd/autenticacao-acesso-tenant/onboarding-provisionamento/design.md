# `onboarding-provisionamento` — Design Técnico

> Unit `2/36` · Caso de uso aninhado em `autenticacao-acesso-tenant/`.

## Interface

### Endpoint Serverless (`supabase/functions/invite-team-member`)

| Método | Caminho | Entrada | Saída | Status codes |
|---|---|---|---|---|
| `POST` | `/functions/v1/invite-team-member` | `{ email, role, tenant_id, redirect_url? }` + Header `Authorization: Bearer <jwt>` | `{ invite: { id, email, role, status, expires_at }, email: { sent: true } \| { error } }` | `200`, `400`, `401`, `500` |

### Application Services & RPCs (`🟢 CONFIRMADO`)

| Símbolo | Assinatura / Entrada | Retorno | Observação |
|---|---|---|---|
| `tenantProvisioningService.provision` | `(req: ProvisionTenantRequest)` | `Promise<ProvisionTenantResult>` | Valida `userId`, `tenantName`, `firstName`; chama `provision_new_tenant`; emite `TenantCreated` se novo. |
| `completeOnboardingService.saveCompanyStep` | `(req: SaveCompanyStepRequest)` | `Promise<void>` | Exige `tenantId` e `phone`; grava step `'company'` em `tenant_settings`. |
| `completeOnboardingService.saveOperationalStep` | `(req: SaveOperationalStepRequest)` | `Promise<void>` | Valida números `> 0`; grava `business_hours`, `appointment_interval_minutes`, `default_appointment_duration_minutes`, `booking_horizon_days`, `staff_owned_schedule`. |
| `completeOnboardingService.ensureInitialCatalog` | `(req: EnsureInitialCatalogRequest)` | `Promise<EnsureInitialCatalogResult>` | Checa `serviceRepository.list(tenantId)`; só chama `createMany` se contagem `=== 0`. |
| `completeOnboardingService.complete` | `(req: CompleteOnboardingRequest)` | `Promise<void>` | Chama `complete_onboarding`, publica `TenantOnboardingCompleted` e chama `tenantLifecycleService.startTrial(tenantId)`. |
| `teamInvitationService.invite` | `(req: InviteTeamMemberRequest)` | `Promise<InvitationView>` | Restringe `role` a `'barber' \| 'receptionist'`; publica `StaffInvited`. |
| `teamInvitationService.accept` | `(token: string, firstName: string, lastName: string)` | `Promise<AcceptInviteResult>` | Chama `accept_invite`; publica `StaffAccepted`. |
| RPC `provision_new_tenant` | `(p_user_id, p_tenant_name, p_first_name, p_last_name, p_app_slug = 'barber')` | `JSONB { tenant_id, slug, already_exists }` | Cria tenant `'draft'`/`'pro'`, perfil `'manager'`/`'active'`, `user_tenants` (`is_primary`) e skeleton `tenant_settings`. |
| RPCs de onboarding/convite | `save_onboarding_step`, `complete_onboarding`, `invite_team_member`, `prepare_invite_user`, `accept_invite`, `revoke_invite`, `resend_invite`, `list_team_invitations` | Conforme contrato do repositório | `invite_team_member` avalia regras D2/D3 sob `auth.uid()` do chamador. |

## Fluxo Principal
1. **Provisionamento pós-login (`pages/onboarding/Provision.tsx`):**
   - `ProtectedRoute` detecta `user_metadata.shop_name` sem `tenantId` e envia para `/onboarding/provision`.
   - `Provision` lê `first_name`, `last_name` e `shop_name` (disparo protegido por `runRef`) e invoca `tenantProvisioningService.provision(...)`.
   - Após criação idempotente, chama `refreshAccessContext()` + `refreshTenant()` e redireciona para `/onboarding/welcome`.
2. **Boas-vindas (`pages/onboarding/Welcome.tsx`):**
   - Consulta `completeOnboardingService.getSettings(tenantId)`, calcula progresso de `STEP_KEYS` (`company`, `hours`, `services`, `team`, `finish`), exibe badge do plano e navega para `/onboarding/shop-setup`.
3. **Wizard em 3 passos (`pages/onboarding/ShopSetup.tsx`):**
   - **Passo 1 (`Sua Barbearia`):** salva telefone, CNPJ, endereço e regionais via `saveCompanyStep`, relê `getSettings(tenantId)` para hidratar `settings` e avança para o Passo 2.
   - **Passo 2 (`Como você atende`):** salva grade semanal (`DEFAULT_WEEK`) e parâmetros via `saveOperationalStep`; se `existingServicesCount === 0`, aciona `ensureInitialCatalog` e avança para o Passo 3.
   - **Passo 3 (`Publicação`):** usuário revisa `PublishSummary` e aciona `handlePublish()` → `completeOnboardingService.complete(...)` → `await refreshTenant()` → `navigate('/dashboard')`.
4. **Convite e Aceite de Equipe (`invite-team-member/index.ts` → `AcceptInvite.tsx`):**
   - Gestor dispara `POST /functions/v1/invite-team-member`; a Edge Function cria `callerClient` com o Bearer JWT do gestor para executar `invite_team_member` (validando permissão D2, teto do plano D3 e deduplicação), e então usa `supabaseAdmin.auth.admin.inviteUserByEmail` com link `/#/accept-invite/<token>`.
   - Convidado abre `/accept-invite/:token`, `loadInvite` valida token público via `getByToken`, `handleAccept` executa `prepare_invite_user` / login ou signup, chama `teamInvitationService.accept(...)` (`accept_invite`), recarrega `AuthContext` + `TenantContext` e navega para `/dashboard?welcome=<role>`.

## Fluxos Alternativos
- **Metadados ausentes no 1º login (`Provision.tsx:76-81, 106`):** sem `user_metadata.shop_name`, exibe formulário manual (`needsForm`) para preenchimento antes de provisionar.
- **Salvar como rascunho (`ShopSetup.tsx:287-295`):** usuário pula publicação no Passo 3 mantendo tenant `'draft'`; `handleSaveDraft` redireciona para `/onboarding/welcome`.
- **`APP_URL` ausente na Edge Function (`invite-team-member/index.ts:81-94`):** se nem `redirect_url` nem `APP_URL` estiverem definidos, o convite continua gravado no banco e retorna alerta para envio manual do link.
- **Confirmação de e-mail exigida no aceite (`AcceptInvite.tsx:114-123`):** se `signUp` não retornar sessão e `signInWithPassword` falhar, exibe tela `needsEmailConfirmation` orientando confirmar o e-mail e reabrir o link do convite.
- **Convite inválido/expirado ou usuário já vinculado (`AcceptInvite.tsx:128-148`):** status diferente de `'pending'`, expiração vencida ou erro de vínculo cruzado exibe mensagem amigável sem executar `accept_invite`.

## Dependências
- **Repositórios de Domínio:** `domain/tenant/lifecycleRepository.ts`, `domain/tenantSettings/repository.ts`, `domain/service/repository.ts`, `domain/invitation/repository.ts`.
- **Ciclo de vida & Eventos:** `application/tenantLifecycle.ts` (`startTrial`), `domain/events/app-bus.ts` (`TenantCreated`, `TenantOnboardingCompleted`, `StaffInvited`, `StaffAccepted`).
- **Contextos React:** `context/AuthContext.tsx` (`refreshAccessContext`, `refreshTenant`, `tenant`, `tenantId`, `tenantSlug`).
- **Componentes dos passos do wizard:** `pages/onboarding/steps/{ShopDetailsStep,ServiceCatalogStep,PublishStep}.tsx`.

## Decisões de Design Identificadas

| Decisão | Evidência no código | Confiança |
|---|---|---|
| Functional updaters no carregamento de `ShopSetup` para não apagar campos já digitados caso `getSettings` resolva após entrada do usuário | `pages/onboarding/ShopSetup.tsx:77-115` | 🟢 |
| Refetch explícito de `getSettings(tenantId)` logo após Passo 1 para garantir presença do telefone no payload final de `complete()` | `pages/onboarding/ShopSetup.tsx:192-197` | 🟢 |
| `await refreshTenant()` obrigatório após `complete()` para prevenir regressão `stale-draft` no `ProtectedRoute` | `pages/onboarding/ShopSetup.tsx:274-277` | 🟢 |
| Separação de clientes na Edge Function (`callerClient` com JWT do usuário para RPC vs `supabaseAdmin` apenas para Auth/SMTP) | `supabase/functions/invite-team-member/index.ts:15-63` | 🟢 |
| Centralização dos eventos de billing (`TenantSubscriptionCreated` + `TenantTrialStarted`) no `TenantLifecycleService` chamada ao fim de `complete()` | `application/onboarding.ts:255-259` | 🟢 |

## Estado Interno
- **`Provision.tsx`:** `state` (`'idle' | 'provisioning' | 'done' | 'error'`), campos do formulário fallback e `runRef` (impede dupla chamada em re-render).
- **`ShopSetup.tsx`:** todo o estado dos 3 passos (`shopForm`, `operational`, `serviceRows`, `visibility`, `existingServicesCount`) vive no container pai para preservar dados digitados ao clicar "Voltar".
- **`AcceptInvite.tsx`:** estado local para `invite`, `loadingInvite`, `submitting`, `needsEmailConfirmation` e `accepted`.

## Observabilidade
- Eventos de domínio publicados no barramento: `TenantCreated`, `TenantOnboardingCompleted`, `StaffInvited`, `StaffAccepted`, `TenantSubscriptionCreated`, `TenantTrialStarted`.
- Logs server-side estruturados em `invite-team-member/index.ts` para falhas na RPC `invite_team_member` e `inviteUserByEmail` (`console.error`).

## Riscos e Lacunas
- 🟡 **Divergência no link de resumo do Passo 3 (`ShopSetup.tsx:300`):** `summary.publicLink` monta `${window.location.origin}/#/c/${tenantSlug}`, rota redirecionada por `BookingSlugRedirect` em `App.tsx:292` para `/agendar/:tenantSlug` (rota canônica).
- 🟡 **Comentário desatualizado em `application/onboarding.ts:17`:** cita plano "hardcoded free", superado pela migration `20261120203000` (provisiona `'pro'` com `7` dias de trial).
- 🔴 **Conteúdo detalhado dos componentes filhos (`ShopDetailsStep`, `ServiceCatalogStep`, `PublishStep`) e SQL interno de `prepare_invite_user` / `accept_invite`:** comportamentos internos exatos dos subcomponentes visuais e do SQL das RPCs de convite não foram abertos linha a linha nesta unit.
