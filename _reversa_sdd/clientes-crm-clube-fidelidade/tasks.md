# Plano de Tarefas — Módulo Clientes, CRM, Clube dos Chefes e Fidelidade (`clientes-crm-clube-fidelidade`)

> **Módulo:** 6 — `clients-crm-club-loyalty` (Módulo Pai — Unidade `16/36`)
> **Subunidades Filhas:** `clube-dos-chefes-assinaturas/` · `carteira-vouchers-retorno-inteligente/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-06`
> **Governança:** Alterações de schema, novas RPCs, triggers ou mudanças em regra de negócio exigem **ADR + autorização explícita do PO**.

---

## Grupo 1 — Auditoria de Schema/PROD e Segurança Transacional

- [ ] **T-CCF-01 — Verificar estado de migrations em STAGING/PROD (`ACH-CCF-008`) `[GATE PO]`**
  - Confirmar aplicação efetiva de `20261110195000` (`client_wallets` / `mark_comanda_as_fiado`), `20261114230000` (reestruturação de recebíveis), `20261119190000`/`200000` (dependentes familiares) e `20261121150000`.
- [ ] **T-CCF-02 — Remover cache em memória em produção e atomicizar `ClientWalletRepository` (`ACH-CCF-001`) `[GATE PO + ADR + MIGRATION]`**
  - Restringir `inMemoryWallets`/`inMemoryTransactions` estritamente a `isDemoOrTestMode() === true` em `domain/clientWallet/walletRepository.ts:53-55, 318-320`.
  - Propor RPC transacional no PostgreSQL (`record_client_wallet_transaction` com `FOR UPDATE` em `client_wallets`) garantindo atualização atômica de `balance` + `client_wallet_transactions` sem lost update.

---

## Grupo 2 — Correções no Club dos Chefes (`clube-dos-chefes-assinaturas`)

- [ ] **T-CCF-03 — Agregar quantidades por `service_id` em `checkClientCreditEligibility` (`ACH-CCF-002`)**
  - Em `domain/chefClub/clientCreditCheck.ts:165-178`, somar as quantidades de todos os itens com o mesmo `service_id` em um mapa antes de confrontar `entry.available`, evitando aprovação indevida quando houver múltiplas linhas do mesmo serviço.
  - Avaliar inclusão de verificação de vigência do ciclo (`isCycleActive`) e adimplência da assinatura.
- [ ] **T-CCF-04 — Alinhar `resolveSubscription` com herança familiar e ciclo vigente (`ACH-CCF-003`)**
  - Em `application/chefClub/credits.ts:44-70`, suportar fallback de `clients.parent_client_id` quando o cliente não tiver assinatura própria e filtrar recebíveis `paid` pertencentes ao ciclo atual (`billing_cycle_start`/`billing_cycle_end`).
- [ ] **T-CCF-05 — Padronizar timezone `-03:00` em `receivables.ts` (`ACH-CCF-006`)**
  - Atualizar `toDateInput` e `toPaidAtIso` em `application/chefClub/receivables.ts:81-96` para usar `businessDateInTimeZone` (`America/Sao_Paulo` / `-03:00`).

---

## Grupo 3 — Correções em Vouchers, CRM e Smart Return (`carteira-vouchers-retorno-inteligente`)

- [ ] **T-CCF-06 — Corrigir `max_uses`, exclusividade e depreciação legada em `vouchers/index.ts` (`ACH-CCF-004`)**
  - Em `markCustomerVoucherUsed` (`184-196`), incrementar `used_count` e transicionar `status` para `'used'` somente quando `used_count + 1 >= max_uses` (idealmente via RPC atômica).
  - Em `validateVoucherByCode` (`254`), rejeitar cupom com `voucher.customer_id !== null` quando `customerId` não for informado ou for distinto do dono.
  - Avaliar remoção/depreciação de `fecharComandaViaRpc` (`283-298`).
- [ ] **T-CCF-07 — Corrigir distorções de RFM e herança do Clube em `smartReturnService.ts` (`ACH-CCF-005`)**
  - Somar visitas reais combinando `appointments` e `comandas` avulsas sem agendamento vinculado (`235-244`), remover `Math.max(1, rfmStats.visitsCount)` (`271`) para não inventar visita em cliente novo, e considerar `parent_client_id` ao preencher `clubSubMap` (`178-184`).
- [ ] **T-CCF-08 — Proteger sintaxe PostgREST em `ClientRepositoryImpl.findByPhoneOrName` (`ACH-CCF-006`)**
  - Em `domain/client/repository.ts:172-191`, substituir interpolação crua em `.or(...)` por queries parametrizadas separadas (ou escape rigoroso conforme padrão do repositório).

---

## Grupo 4 — Cobertura de Testes Unitários (AAA) e E2E

- [ ] **T-CCF-09 — Ampliar testes unitários (`should_<resultado>_when_<condição>`)**
  - Cobrir `checkClientCreditEligibility` (titular, dependente herdado, produto bloqueante, múltiplas linhas do mesmo serviço), `credits.ts`, `cycle.ts`, `walletEngine.ts`, `walletRepository.ts` (sem cache stale em modo produção), `vouchers/index.ts` (`max_uses > 1`, `customer_id` exclusivo), `recurringScheduleService.ts` (colisões e janela 12h) e `smartReturnService.ts` (0 visitas, comandas avulsas e RFM).
- [ ] **T-CCF-10 — Regressão E2E Playwright**
  - Cobrir `/clients` (dependentes familiares e herança de telefone), `/client-account` (fiado + depósito), `/chef-club-*` (assinatura, recebíveis, uso de crédito por dependente no checkout), `/promotions` e `/smart-return`.

---

## Definição de Pronto (DoD) do Módulo
1. Subunidades `clube-dos-chefes-assinaturas/` (`17/36`) e `carteira-vouchers-retorno-inteligente/` (`18/36`) geradas e revisadas na Fase 5 (`Revisor`).
2. `ACH-CCF-001` a `ACH-CCF-006` priorizados e remediados dentro do protocolo `SMG Change Control` com autorização explícita do PO quando houver migration/RPC.
3. Gates `npm run typecheck`, `npm run build`, `npm run test` e `npm run architecture:ci` verdes sem regressão.
