# Plano de Tarefas — Clube dos Chefes: Planos, Assinaturas, Recebíveis e Créditos (`clube-dos-chefes-assinaturas`)

> **Subunidade:** `17/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Governança:** Alterações de schema, RPCs `SECURITY DEFINER`, novas migrations e mudanças em regra de negócio exigem **ADR + autorização explícita do PO**.

---

## Grupo 1 — Correções Críticas de Código (`ACH-CCA-001`, `002`, `003`, `006`, `007`, `009`, `010`)

- [ ] **T-CCA-01 — Corrigir mapeamento de `loadCredits` (`ACH-CCA-001`)**
  - Em `application/chefClub/loaders.ts:122-128`, substituir `getBySubscription` + `normalizeCreditBalances(rows)` por leitura via `getActiveBySubscription` passando `row?.service_balance_map`, `Number(row?.available_credits) || 0`, `Number(row?.used_credits) || 0`.
- [ ] **T-CCA-02 — Agregar quantidades repetidas por `service_id` em `checkClientCreditEligibility` (`ACH-CCA-002`)**
  - Em `domain/chefClub/clientCreditCheck.ts:165-178`, acumular `quantity` total por `service_id` antes de comparar com `entry.available`.
- [ ] **T-CCA-03 — Unificar resolução de dependente e ciclo pago vigente (`ACH-CCA-003`)**
  - Alinhar `application/chefClub/credits.ts:44-88` (`resolveSubscription`), `application/chefClub/loaders.ts:395-470` (`resolveMembershipContext`) e `domain/chefClub/clientCreditCheck.ts` para aplicar a mesma regra: assinatura própria ou herdada de `parent_client_id`, validando janela do ciclo e existência de recebível `'paid'` vigente (sem regressar cobertura de testes existentes).
- [ ] **T-CCA-04 — Reforçar `tenant_id` explícito em `ChefClubPlanRepositoryImpl` (`ACH-CCA-006`)**
  - Em `domain/chefClub/plan-repository.ts:100-133`, adicionar `.eq('tenant_id', tenantId)` no `.update()` de `save()` (quando `editingPlanId` presente) e aceitar `tenantId` em `toggleStatus(id, tenantId, active)`, atualizando a chamada em `application/chefClub/loaders.ts:252-263`.
- [ ] **T-CCA-05 — Corrigir `updateBillingDate`, `updateCreditMap` e cancelamento direto em `subscriptions.ts` (`ACH-CCA-007`)**
  - Em `application/chefClub/subscriptions.ts:116-164`, calcular `+1 mês` calendário em `updateBillingDate`, usar `normalizeCreditBalances(serviceBalanceMap)` em `updateCreditMap`, e direcionar cancelamentos via fluxo auditado (`cancelSubscriptionWithReceivables`).
- [ ] **T-CCA-06 — Ajustar `isFutureOrOpenDate` e timezone `-03:00` (`ACH-CCA-009`, `010`)**
  - Revisar tratamento de data inválida em `domain/chefClub/cycle.ts:24-28`, aplicar `businessDateInTimeZone` em `application/chefClub/receivables.ts:81-96`, e avaliar exibição de serviços com saldo zero em `normalizeServiceBalanceEntry` (`credits.ts:180`).

---

## Grupo 2 — Hardening SQL e RPCs do Clube (`ACH-CCA-004`, `005`, `008`, `011`) `[GATE PO + MIGRATION]`

- [ ] **T-CCA-07 — Bloquear pagamento de recebível de assinatura cancelada e reforçar papel em RPCs (`ACH-CCA-004`)**
  - Em `pay_club_receivable`, recusar baixa quando `v_subscription.status = 'canceled'` e aplicar verificação explícita de `auth.uid()` / `current_is_manager_from_auth_uid` nas RPCs financeiras (`pay_club_receivable`, `generate_club_receivables`, `refresh_club_receivable_statuses`, `cancel_club_receivables`).
- [ ] **T-CCA-08 — Auditar e garantir trilha + idempotência em `deduct_chef_club_credits` (`ACH-CCA-005`)**
  - Confirmar se migration posterior já inseriu gravação em `customer_credit_transactions` e guarda de `p_reference`; caso contrário, propor migration para registrar histórico e idempotência com `auth.uid() IS NOT NULL`.
- [ ] **T-CCA-09 — Suportar `parent_client_id` em `preview_plan_credit_for_service` e validar ciclo pago em `bulk_close_comandas_with_credits` (`ACH-CCA-003`, `008`)**
  - Atualizar `preview_plan_credit_for_service` (`20260510160820`) com fallback para `parent_client_id` e verificar obrigatoriedade de recebível pago do ciclo vigente em `bulk_close_comandas_with_credits` (`20261119200000`).
- [ ] **T-CCA-010 — Auditoria complementar de DDL base e páginas React (`ACH-CCA-011`)**
  - Inspecionar `20260311`, `20260418193000`, `20260421002405`, `20260506234034`, `20260510160816..19` e `pages/ChefClub*.tsx` na Auditoria/Revisão antes de modificações estruturais.

---

## Grupo 3 — Suíte de Testes Unitários (AAA) e E2E

- [ ] **T-CCA-011 — Cobrir achados e fluxos puros (`should_<resultado>_when_<condição>`)**
  - Testar `loadCredits` (formato `CreditRow` com `service_balance_map`), `checkClientCreditEligibility` (múltiplas linhas com o mesmo `service_id`, dependente herdado, produto físico), `resolveMembershipContext`, `ChefClubPlanRepositoryImpl` (filtro `tenant_id` em `save`/`toggleStatus`), `updateCreditMap` (mapa objeto e array) e `recurringScheduleService` (interseção, bloqueios e janela 12h).
- [ ] **T-CCA-012 — Regressão E2E Playwright**
  - Validar em `/chef-club-plans`, `/chef-club-subscriptions` e `/chef-club-receivables` criação de plano, ativação, baixa em janela de 5 dias, cancelamento com motivo em `receivable_cancel_audit` e baixa com crédito para titular + dependente.

---

## Definição de Pronto (DoD) da Subunidade
1. `loadCredits`, `checkClientCreditEligibility` e `ChefClubPlanRepositoryImpl` sem regressão multi-tenant nem falhas de mapeamento.
2. Invariantes SQL (`pay_club_receivable`, `deduct_chef_club_credits`) revisadas e aprovadas pelo PO antes de qualquer migration.
3. Testes unitários (`npm run test`), `npm run typecheck`, `npm run build` e `npm run architecture:ci` verdes.
