# Plano de Tarefas — Carteira do Cliente, Vouchers e Retorno Inteligente (`carteira-vouchers-retorno-inteligente`)

> **Subunidade:** `18/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-09`
> **Governança:** Novas RPCs e alterações de schema/RLS exigem **ADR + autorização explícita do PO**.

---

## Grupo 1 — Hardening Transacional da Carteira (`ACH-CVR-001`, `005`)

- [ ] **T-CVR-01 — Desativar cache em memória em modo produção (`ACH-CVR-001`)**
  - Em `domain/clientWallet/walletRepository.ts:52-55, 317-320`, condicionar a leitura de `inMemoryWallets` e `inMemoryTransactions` a `if (isDemoOrTestMode())`, garantindo leitura fresca do banco em produção.
- [ ] **T-CVR-02 — Criar RPC atômica `record_client_wallet_transaction` (`ACH-CVR-001`) `[GATE PO + ADR + MIGRATION]`**
  - Encapsular em transação única no PostgreSQL (`SELECT ... FOR UPDATE` em `client_wallets`, cálculo de `balance_after`, `UPSERT` em `client_wallets` e `INSERT` em `client_wallet_transactions`), eliminando lost updates concorrentes.
- [ ] **T-CVR-03 — Corrigir roteamento de schema em `ClientWalletRepository` (`ACH-CVR-005`)**
  - Trocar `getClientForTable('clients')` por `getClientForTable('client_wallets')` e `getClientForTable('client_wallet_transactions')` nas operações correspondentes.

---

## Grupo 2 — Correções em Vouchers, Promoções e CRM (`ACH-CVR-002`, `003`, `006`)

- [ ] **T-CVR-04 — Corrigir exclusividade e `max_uses` em `src/lib/vouchers/index.ts` (`ACH-CVR-002`)**
  - Em `validateVoucherByCode` (`254`), alterar condição para `if (voucher.customer_id && voucher.customer_id !== customerId)` (rejeitando também quando `customerId` não for informado).
  - Em `markCustomerVoucherUsed` (`184-204`), incrementar `used_count` e definir `status = 'used'` somente ao atingir `max_uses` (via RPC atômica quando `max_uses > 1`).
  - Depreciar/remover `fecharComandaViaRpc` (`283-298`) após verificar ausências de chamadores.
- [ ] **T-CVR-05 — Refinar detecção de erro de tabela ausente em vouchers (`ACH-CVR-003`)**
  - Remover `message.includes('customer_vouchers')` de `isCustomerVouchersUnavailableError` (`vouchers/index.ts:21`) para não mascarar violações de `CHECK` ou RLS.
- [ ] **T-CVR-06 — Corrigir `.or()` não escapado em `ClientRepositoryImpl.findByPhoneOrName` (`ACH-CVR-006`)**
  - Substituir interpolação direta de `name` em `domain/client/repository.ts:172-191` por consultas parametrizadas seguras.

---

## Grupo 3 — Correções no Smart Return RFM (`ACH-CVR-004`)

- [ ] **T-CVR-07 — Corrigir contagem de visitas e herança do Clube em `smartReturnService.ts`**
  - Em `src/modules/smartReturn/smartReturnService.ts:235-244, 271`, incluir `appointment_id` na consulta de `comandas` para somar apenas comandas avulsas (`!cmd.appointment_id`), remover `Math.max(1, rfmStats.visitsCount)` para preservar `0` visitas em clientes novos, e incluir `parent_client_id` na consulta de `clients` para propagar `isClubMember` a dependentes.

---

## Grupo 4 — Testes Unitários (AAA) e E2E

- [ ] **T-CVR-08 — Ampliar cobertura unitária (`should_<resultado>_when_<condição>`)**
  - Cobrir `walletEngine` (pré-pago, fiado parcial, saldo negativo), `walletRepository` (sem cache stale em produção), `vouchers/index.ts` (`customer_id` omitido, `max_uses > 1`, `discount_bearer`) e `smartReturnService` (0 visitas, comandas avulsas, dependente do Clube).
- [ ] **T-CVR-09 — Regressão E2E Playwright**
  - Validar `/client-account` (limite, depósito, quitação), `/promotions` (promoções e vouchers) e `/smart-return` (filtros RFM e link WhatsApp).

---

## Definição de Pronto (DoD) da Subunidade
1. `ClientWalletRepository` sem leitura de cache stale em produção e transações atômicas aprovadas pelo PO.
2. Vouchers respeitando `customer_id` exclusivo e `max_uses`.
3. `npm run typecheck`, `npm run test`, `npm run build` e `npm run architecture:ci` verdes.
