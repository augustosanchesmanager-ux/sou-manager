# `onboarding-provisionamento` — Requisitos

> Unit `2/36` (Caso de uso aninhado em `autenticacao-acesso-tenant/`, layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> Especificação operacional derivada de `application/tenantProvisioning.ts`, `application/onboarding.ts`, `application/teamInvitation.ts`, `pages/onboarding/{Provision,Welcome,ShopSetup}.tsx`, `pages/AcceptInvite.tsx`, `supabase/functions/invite-team-member/index.ts` e `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql`.

## Visão Geral
Orquestrar a jornada completa de entrada no sistema: desde o primeiro login pós-confirmação de e-mail que provisiona o tenant com segurança autenticada, passando pelo wizard progressivo de configuração em 3 passos (com catálogo inicial idempotente e ativação `draft → trial`), até o ciclo completo de convite e aceite de colaboradores (`barber` e `receptionist`).

## Responsabilidades
- Provisionar tenant, perfil `manager`, vínculo `user_tenants` (`is_primary = true`), esqueleto de `tenant_settings` e registro inicial de `staff` via RPC autenticada e idempotente (`provision_new_tenant`). 🟢
- Conduzir a página inicial de celebração/progresso (`Welcome.tsx`) e o wizard progressivo em 3 passos (`ShopSetup.tsx`: Empresa → Operacional/Catálogo → Publicação/Rascunho) sem perda de estado entre navegação de etapas. 🟢
- Semear catálogo inicial de serviços de forma idempotente apenas quando o tenant ainda não possui serviços cadastrados (`ensureInitialCatalog`). 🟢
- Concluir o onboarding via RPC `complete_onboarding`, emitir evento `TenantOnboardingCompleted`, delegar `TenantSubscriptionCreated` + `TenantTrialStarted` ao `TenantLifecycleService` e atualizar contexto no cliente para evitar regressão `stale-draft`. 🟢
- Gerenciar convites de equipe (criação, envio SMTP via Edge Function, reenvio, revogação, consulta pública e aceite atômico com ou sem conta prévia no Auth). 🟢

## Regras de Negócio
- **RN-01 (Provisionamento autenticado obrigatório):** a RPC `provision_new_tenant` exige `auth.uid() IS NOT NULL` e `p_user_id IS NOT DISTINCT FROM auth.uid()`, rejeitando chamadas anônimas (`REVOKE` de `PUBLIC` e `anon`). Quando a confirmação de e-mail está ativa no Supabase, o `signUp` não cria sessão; o provisionamento executa no 1º login em `/onboarding/provision` (`pages/onboarding/Provision.tsx:8-20`, `20261120203000_gtm_trial_7d_pro_provisioning.sql:33-39, 94-96`). 🟢
- **RN-02 (Idempotência, slug incremental e trigger de staff):** `provision_new_tenant` retorna `already_exists: true` se o perfil já possui `tenant_id`; caso contrário gera `slug` único incremental (`-2`, `-3`), cria tenant em `status = 'draft'` e `plan = 'pro'`, perfil `'manager'`/`'active'`, `user_tenants` (`is_primary = true`) e dispara `handle_new_manager_profile` para criar o `staff` do dono. O evento `TenantCreated` só é publicado se `!result.already_exists` (`application/tenantProvisioning.ts:29-34, 107-109`, `20261120203000:43-90`). 🟢
- **RN-03 (Validações progressivas do wizard em 3 passos):** `saveCompanyStep` exige `tenantId` e `phone` não vazio (defaults: `timezone = 'America/Sao_Paulo'`, `currency = 'BRL'`). `saveOperationalStep` exige `tenantId` e valores `> 0` para `appointmentIntervalMinutes`, `defaultAppointmentDurationMinutes` e `bookingHorizonDays` (defaults `30`, `60`, `30`, `staffOwnedSchedule = true`) (`application/onboarding.ts:125-162, 179-205`). 🟢
- **RN-04 (Seed idempotente do catálogo inicial):** `ensureInitialCatalog` consulta `serviceRepository.list(tenantId)` no servidor e só chama `createMany` se `existing.length === 0 && req.services.length > 0`; a UI filtra linhas com nome vazio ou preço/duração não finitos (`application/onboarding.ts:207-217`, `pages/onboarding/ShopSetup.tsx:229-241`). 🟢
- **RN-05 (Transição obrigatória `draft → trial` na publicação vs Rascunho):** no Passo 3, escolher Publicar valida `phone`, executa `complete_onboarding` (`draft → trial` via `start_trial`), publica `TenantOnboardingCompleted`, chama `tenantLifecycleService.startTrial(tenantId)` e obrigatoriamente executa `await refreshTenant()` antes de navegar para `/dashboard` para impedir regressão `stale-draft`. Escolher "Salvar como rascunho" (`handleSaveDraft`) mantém `status = 'draft'` e retorna para `/onboarding/welcome` (`application/onboarding.ts:219-260`, `pages/onboarding/ShopSetup.tsx:251-295`). 🟢
- **RN-06 (Restrição de papéis convidáveis e validação no banco — D2/D3):** `TeamInvitationServiceImpl` aceita exclusivamente `'barber'` ou `'receptionist'` (`INVITABLE_ROLES`); e-mail é normalizado em lowercase com `@`; a RPC `invite_team_member` chamada via JWT do gestor (`callerClient`) valida papel (D2), limite `maxStaff` do plano (D3) e deduplicação de convites pendentes no PostgreSQL (`application/teamInvitation.ts:45-58, 70-82`, `supabase/functions/invite-team-member/index.ts:38-63`). 🟢
- **RN-07 (Envio SMTP vs compartilhamento manual de convite):** a Edge Function `invite-team-member` anexa o token em `<appUrl>/#/accept-invite/<token>` usando `supabaseAdmin.auth.admin.inviteUserByEmail`; caso `APP_URL` e `redirect_url` estejam vazios, retorna os metadados do convite criado com `email.error` indicando necessidade de compartilhamento manual (`supabase/functions/invite-team-member/index.ts:77-105`). 🟢
- **RN-08 (Fluxo de aceite do convite):** `AcceptInvite` verifica convite com `status === 'pending'` e `expiresAt >= now`, exige `firstName` e `lastName` não vazios e senha `>= 6` caracteres para usuários não autenticados; chama `prepare_invite_user(p_token, p_password)` para identificar `user_exists` (sign-in direto vs `signUp` + confirmação de e-mail se necessário), conclui via `teamInvitationService.accept` (`accept_invite` cria atomicamente `profiles` + `staff` + `user_tenants`, emitindo `StaffAccepted`), atualiza `refreshAccessContext` + `refreshTenant` e navega para `/dashboard?welcome=<role>` (`pages/AcceptInvite.tsx:47-148`, `application/teamInvitation.ts:116-141`). 🟢
- **RN-09 (Inconsistência plano/duração do trial em comentários vs migration):** comentário antigo em `application/onboarding.ts:17` cita "hardcoded free" e `docs/TAXONOMY.md` cita `14` dias, porém `20261120203000_gtm_trial_7d_pro_provisioning.sql` provisiona `'pro'` e configura trial de `7` dias em `start_trial`. 🟡 / 🔴

## Requisitos Funcionais

| ID | Requisito | Prioridade | Critério de Aceite |
|---|---|---|---|
| RF-01 | Provisionar novo tenant no 1º login autenticado (`/onboarding/provision`) | Must | Lê `user_metadata` (`first_name`, `last_name`, `shop_name`), cria tenant `'draft'`/`'pro'`, re-resolve `AuthContext`/`TenantContext` e navega para `/onboarding/welcome`. |
| RF-02 | Exibir progresso do onboarding e CTA de retomada em `/onboarding/welcome` | Should | Exibe nome do tenant, badge do plano (`Plano Free/Pro/Premium`), % calculado sobre `STEP_KEYS` e botão "Começar" ou "Continuar configuração". |
| RF-03 | Salvar Passo 1 (Dados da barbearia) progressivamente e recarregar `settings` | Must | `saveCompanyStep` persiste telefone obrigatório, CNPJ/endereço opcionais, regional (`timezone`, `currency`) e atualiza `settings` antes de ir ao Passo 2. |
| RF-04 | Salvar Passo 2 (Horários + Catálogo inicial) com seed idempotente | Must | `saveOperationalStep` valida intervalo/duração/horizonte `> 0`; `ensureInitialCatalog` só insere serviços se a barbearia ainda tiver `0` serviços. |
| RF-05 | Publicar estabelecimento (`draft → trial`) ou salvar rascunho no Passo 3 | Must | Publicar executa `complete_onboarding`, emite `TenantOnboardingCompleted`, inicia eventos de trial, chama `refreshTenant()` e vai ao `/dashboard`; rascunho volta para `/onboarding/welcome`. |
| RF-06 | Fornecer formulário manual fallback no provisionamento se `shop_name` ausente | Could | Quando `user_metadata.shop_name` estiver vazio no login, exibe inputs de Nome, Sobrenome e Nome da Barbearia. |
| RF-07 | Criar convite de equipe autenticado com disparo de e-mail SMTP | Must | `TeamInvitationService.invite` publica `StaffInvited`; Edge Function cria registro via RPC com JWT do chamador e envia e-mail com `/#/accept-invite/<token>`. |
| RF-08 | Aceitar convite público criando `profiles`, `staff` e `user_tenants` atomicamente | Must | `AcceptInvite` suporta conta nova, conta já existente no Auth ou usuário já logado, chama `accept_invite`, publica `StaffAccepted` e abre `/dashboard?welcome=<role>`. |
| RF-09 | Revogar, reenviar e listar convites pendentes do tenant ou do usuário | Should | `revoke`, `resend`, `list` e `listForCurrentUser` delegam às RPCs dedicadas em `InvitationRepository`. |

## Requisitos Não Funcionais

| Tipo | Requisito inferido | Evidência no código | Confiança |
|---|---|---|---|
| Segurança | Exigência de `auth.uid()` e `REVOKE` de `PUBLIC`/`anon` em `provision_new_tenant`; Edge Function `invite-team-member` executa RPC sob JWT do chamador (`callerClient`) antes de usar `service_role` apenas para envio SMTP | `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql:33-39, 94-96`, `supabase/functions/invite-team-member/index.ts:21-63, 84` | 🟢 |
| Confiabilidade / Concorrência | Execução única protegida por `runRef` em `Provision.tsx` e functional updaters em `ShopSetup.tsx` para impedir que fetch assíncrono sobrescreva digitação do usuário | `pages/onboarding/Provision.tsx:33, 82-83`, `pages/onboarding/ShopSetup.tsx:77-115` | 🟢 |
| Integridade Transacional | Operações multi-tabela agrupadas em RPCs atômicas no PostgreSQL (`provision_new_tenant`, `complete_onboarding`, `accept_invite`) e idempotência em `ensureInitialCatalog` | `application/tenantProvisioning.ts:29-34`, `application/onboarding.ts:9, 30, 207-217`, `application/teamInvitation.ts:113-114` | 🟢 |

> Inferido a partir do código. Validar SLA de entrega SMTP com equipe de operações.

## Critérios de Aceitação

```gherkin
Dado que um usuário confirmou o e-mail após o cadastro com shop_name em user_metadata e faz login sem tenantId
Quando é direcionado para /onboarding/provision
Então tenantProvisioningService.provision cria o tenant em status "draft" e plano "pro", emite TenantCreated, atualiza Auth/Tenant e abre /onboarding/welcome.

Dado que um usuário em /onboarding/provision acessa a tela sem shop_name nos metadados
Quando o efeito inicial verifica user_metadata
Então o sistema exibe o formulário manual exigindo o Nome da Barbearia antes de chamar provision().

Dado que o gestor já cadastrou 3 serviços anteriormente e acessa o Passo 2 de /onboarding/shop-setup
Quando clica em continuar no Passo 2
Então ensureInitialCatalog verifica count > 0 no servidor e retorna seeded: false sem duplicar os serviços padrão.

Dado que o gestor preencheu o Passo 1 (telefone válido), configurou horários no Passo 2 e escolheu publicar no Passo 3
Quando aciona Publicar
Então complete_onboarding ativa o tenant em "trial", TenantOnboardingCompleted e TenantTrialStarted são emitidos, refreshTenant() atualiza o status local e o usuário chega ao /dashboard.

Dado que o gestor envia convite para um e-mail com papel "manager" ou sem "@"
Quando TeamInvitationService.invite executa validateInvite
Então uma exceção de validação é lançada antes mesmo de acionar o repositório ou Edge Function.

Dado que um profissional convidado abre /accept-invite/:token com convite pendente válido e define senha de 6+ caracteres
Quando submete o formulário de aceite
Então accept_invite cria profiles, staff e user_tenants atomicamente, publica StaffAccepted e redireciona para /dashboard?welcome=<role>.

Dado que o token do convite está expirado, já foi utilizado ou pertence a usuário vinculado a outra empresa
Quando AcceptInvite carrega ou tenta aceitar o convite
Então a tela exibe estado de "Convite indisponível" ou mensagem traduzida impedindo o vínculo cruzado.
```

## Prioridade (MoSCoW)

| Requisito | MoSCoW | Justificativa |
|---|---|---|
| Provisionamento pós-login, Wizard 3 passos e transição `draft → trial` (RF-01, RF-03..RF-05) | Must | Caminho obrigatório para todo novo tenant sair de `draft` e liberar uso completo da plataforma |
| Envio e aceite de convites de equipe (`barber`/`receptionist`) (RF-07, RF-08) | Must | Única entrada segura de profissionais vinculando `profiles`, `staff` e `user_tenants` atomicamente |
| Tela `/onboarding/welcome` e gestão de revogação/reenvio de convites (RF-02, RF-09) | Should | Facilita retomada de rascunho e administração diária pela gerência |
| Formulário fallback manual no `/onboarding/provision` (RF-06) | Could | Caso de borda para cadastros antigos ou metadados incompletos |

## Rastreabilidade de Código

| Arquivo | Função / Classe | Cobertura |
|---|---|---|
| `application/tenantProvisioning.ts` | `TenantProvisioningServiceImpl.provision`, `validateProvisioning` | 🟢 |
| `application/onboarding.ts` | `CompleteOnboardingServiceImpl.{getSettings,saveCompanyStep,saveOperationalStep,ensureInitialCatalog,complete}` | 🟢 |
| `application/teamInvitation.ts` | `TeamInvitationServiceImpl.{invite,accept,revoke,getByToken,resend,list,listForCurrentUser}` | 🟢 |
| `pages/onboarding/Provision.tsx` | `Provision`, `runProvision`, `handleManualSubmit` | 🟢 |
| `pages/onboarding/Welcome.tsx` | `Welcome` (`STEP_KEYS`, indicador `%`) | 🟢 |
| `pages/onboarding/ShopSetup.tsx` | `ShopSetup` (`handleShopContinue`, `handleCatalogContinue`, `handlePublish`, `handleSaveDraft`) | 🟢 |
| `pages/AcceptInvite.tsx` | `AcceptInvite`, `loadInvite`, `handleAccept`, `finishAcceptance` | 🟢 |
| `supabase/functions/invite-team-member/index.ts` | Handler HTTP SMTP + `invite_team_member` via `callerClient` | 🟢 |
| `supabase/migrations/20261120203000_gtm_trial_7d_pro_provisioning.sql` | `provision_new_tenant`, `start_trial` (`7` dias) | 🟢 |
