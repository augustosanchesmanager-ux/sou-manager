# ADR-061 — Checkout Self-Service Stripe com Feature Flag e Fallback Assistido

- **Status:** Accepted (decisão PO Augusto — 2026-12-10, `GTM-010`)
- **Data:** 2026-12-10
- **Relacionados:** ADR-055 (Billing Stack A Canônico & Upgrade Assistido), `supabase/functions/stripe-webhook/`, `docs/backlog/INDEX.md` (`GTM-010`)

---

## 1. Contexto

O SMG Barber opera atualmente com **upgrade assistido pelo SuperAdmin** (`openAssistedUpgradeChannel` + `activate_assisted_plan_upgrade`, ADR-055 / `Q-07`), enquanto o receptor de webhooks `supabase/functions/stripe-webhook` já está implementado no repositório.

Para permitir a transição controlada para **checkout self-service via Stripe** sem risco operacional, sem expor chaves Stripe no cliente React e sem quebrar o fluxo atual antes da configuração comercial de contas/preços Stripe, precisamos de uma arquitetura feature-flagged com fallback transparente.

---

## 2. Decisão Arquitetural

1. **Nova Edge Function `supabase/functions/stripe-checkout` (`verify_jwt = true`):**
   - Valida o JWT do usuário autenticado e exige role `owner`, `manager` ou `super_admin` vinculada ao `tenant_id` ativo.
   - Suporta dois modos:
     - `checkout`: cria uma Stripe Checkout Session (`POST https://api.stripe.com/v1/checkout/sessions`) em modo `subscription`, injetando `client_reference_id = tenantId` e `metadata[tenant_id]`, `metadata[plan_code]` e `metadata[billing_cycle]` para reconciliação idempotente pelo `stripe-webhook`.
     - `portal`: cria uma sessão do Stripe Billing Portal (`POST https://api.stripe.com/v1/billing_portal/sessions`) quando o tenant já possui `stripe_customer_id`.
   - **URLs de retorno seguras para `HashRouter`:** valida `returnBaseUrl` contra origens permitidas (`https://` ou `http://localhost` em desenvolvimento) e constrói `/#/settings?billing=success` e `/#/settings?billing=cancelled`.
   - **Fail-safe / Feature Flag server-side:** se `STRIPE_SELF_SERVICE_ENABLED !== 'true'` ou `STRIPE_SECRET_KEY` / `STRIPE_PRICE_<PLAN>_<CYCLE>` estiver ausente, responde HTTP `503` com `{ code: 'SELF_SERVICE_DISABLED', fallbackToAssisted: true }` — nunca gera erro 500 opaco.

2. **Serviço Frontend `services/stripeCheckoutService.ts` + Feature Flag Client-Side:**
   - Controlado por `VITE_STRIPE_SELF_SERVICE_ENABLED === 'true'` (default `false`).
   - Quando desligado (`false`), a UI mantém 100% do comportamento atual de **upgrade assistido** (`openAssistedUpgradeChannel`).
   - Quando ligado (`true`), os CTAs de upgrade (`Layout.tsx` Modal de Planos e `UpgradePrompt.tsx`) chamam `stripe-checkout` para planos pagos (`pro`, `premium`) e redirecionam para `session.url`; caso a função responda `SELF_SERVICE_DISABLED` / `503`, o fluxo faz **fallback automático** para o canal de upgrade assistido.

3. **Zero Segredos no Front-end e Zero Alteração de Schema:**
   - Todas as credenciais (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_PREMIUM_MONTHLY`, `STRIPE_PRICE_PREMIUM_ANNUAL`, `STRIPE_SELF_SERVICE_ENABLED`) residem exclusivamente nos Secrets do Supabase Edge Runtime.
   - Nenhuma migration SQL é necessária nesta etapa.

---

## 3. Checklist de Ativação Comercial (Quando o PO Decidir Ligar)

1. Configurar Secrets no Supabase (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`, `STRIPE_SELF_SERVICE_ENABLED=true`).
2. Deployar `stripe-checkout` (`verify_jwt = true`) e `stripe-webhook` (`verify_jwt = false`).
3. Registrar o endpoint `stripe-webhook` no Dashboard Stripe (`checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`).
4. Definir `VITE_STRIPE_SELF_SERVICE_ENABLED=true` nas variáveis de ambiente da Vercel e promover via `deploy-production.yml`.
