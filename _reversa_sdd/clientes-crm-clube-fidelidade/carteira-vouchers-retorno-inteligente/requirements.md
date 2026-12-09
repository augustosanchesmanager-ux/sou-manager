# Requisitos — Carteira do Cliente, Vouchers e Retorno Inteligente (`carteira-vouchers-retorno-inteligente`)

> **Subunidade:** `18/36` · **Módulo Pai:** `clientes-crm-clube-fidelidade` (encerra 100% do Módulo 6)
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-09`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration lidos) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / pendente em PROD)

---

## 1. Visão Geral e Propósito (`🟢 CONFIRMADO`)

Esta subunidade detalha três pilares operacionais de fidelização, crédito e retenção de clientes do `SMG Barber`:

1. **Carteira do Cliente — Pré-Pago e Fiado Manual (`domain/clientWallet/`, `20261110195000`):** gerencia saldo pré-pago positivo, dívida em aberto (saldo negativo), limite de crédito manual autorizado pelo gestor (`credit_limit`), razão append-only de movimentações (`client_wallet_transactions`), cobrança WhatsApp com PIX e marcação explícita de comanda como fiado (`mark_comanda_as_fiado`).
2. **Vouchers de Cliente e Promoções (`src/lib/vouchers/index.ts`, `domain/promotion/repository.ts`, `20260520171707..09`):** emissão, contagem, validação por código, baixa de uso, cancelamento auditado de `customer_vouchers` e CRUD de campanhas gerais em `promotions`.
3. **Motor de Retorno Inteligente e Segmentação RFM (`src/modules/smartReturn/`):** análise preditiva de recência, frequência e valor monetário sobre a base ativa de clientes, filtrando quem já tem agendamento futuro e gerando links `wa.me` prontos com URL da vitrine pública de agendamento.

---

## 2. Regras de Negócio (`RN-CVR-001` a `RN-CVR-011`) (`🟢 CONFIRMADO`)

- **`RN-CVR-001` — Fórmula de Limite Disponível na Carteira (`domain/clientWallet/walletEngine.ts:25-85`):**
  - `availableLimit = currentBalance >= 0 ? currentBalance + creditLimit : creditLimit + currentBalance`;
  - Rejeita `amountToCharge <= 0`;
  - Se `currentBalance >= amountToCharge`, autoriza consumo imediato via saldo pré-pago mesmo com `credit_limit = 0`;
  - Caso contrário, exige `creditLimit > 0` (fiado autorizado manualmente pelo gestor) e `availableLimit >= amountToCharge`, retornando valor faltante formatado em `BRL` quando insuficiente.
- **`RN-CVR-002` — Atualização de Saldo da Carteira (`walletEngine.ts:90-112`):**
  - `debit_comanda`: `round2(cur - abs(amount))` (reduz saldo / gera dívida);
  - `credit_deposit` e `payment_settlement`: `round2(cur + abs(amount))` (aumenta saldo / quita dívida);
  - `adjustment`: `round2(cur + amount)` (preserva sinal recebido).
- **`RN-CVR-003` — Consolidação Executiva e Mensagem PIX (`walletEngine.ts:117-177`):**
  - `calculateWalletSummary` segrega `totalDebt`/`debtorsCount` (`balance < 0`) e `totalCredit`/`creditorsCount` (`balance > 0`), apurando `netBalance = totalCredit - totalDebt`;
  - `generateWhatsAppDebtMessage` gera mensagem personalizada com primeiro nome, valor formatado `pt-BR` e chave PIX opcional.
- **`RN-CVR-004` — Imutabilidade do Razão da Carteira no Banco (`20261110195000:67-105`):**
  - `client_wallet_transactions` impõe `amount >= 0`, `type IN ('credit_deposit', 'debit_comanda', 'payment_settlement', 'adjustment')` e concede apenas `SELECT` e `INSERT` para `authenticated` (sem `UPDATE`/`DELETE` via REST).
- **`RN-CVR-005` — Marcação Explícita de Comanda como Fiado (`20261110195000:110-180`):**
  - `mark_comanda_as_fiado` exige usuário autenticado e membro do tenant (ou superadmin), adquire `pg_advisory_xact_lock` + `FOR UPDATE`, aceita somente comandas `status IN ('open', 'blocked')` com `client_id IS NOT NULL`, grava `is_fiado = true`, `fiado_marked_at`, `fiado_marked_by`, `fiado_due_date` e `fiado_note` sem antecipar receita ou comissão (`ADR-045`).
- **`RN-CVR-006` — Constraints e Ciclo de Vida de Vouchers (`20260520171707:5-41`, `src/lib/vouchers/index.ts:82-204`):**
  - `status IN ('available', 'used', 'expired', 'cancelled')`;
  - `benefit_type IN ('free_service', 'discount_fixed', 'discount_percentage', 'custom_benefit')`;
  - `discount_amount >= 0`, `discount_percentage BETWEEN 0 AND 100`;
  - Cancelamento exige `cancellation_reason` não vazio (`customer_vouchers_cancel_reason_check`); uso exige `used_at IS NOT NULL` (`customer_vouchers_used_at_check`);
  - `cancelCustomerVoucher` e `markCustomerVoucherUsed` operam condicionalmente apenas em registros com `status = 'available'`.
- **`RN-CVR-007` — Validação de Código e Cálculo de Desconto de Voucher (`src/lib/vouchers/index.ts:213-281`):**
  - Busca por `ilike('voucher_code', cleanCode)` dentro do `tenant_id` com `status = 'available'`;
  - Rejeita se `expires_at < now`, se exclusivo de outro cliente ou se `(used_count || 0) >= max_uses`;
  - Calcula desconto: `'discount_fixed' → min(subtotal, discount_amount)`; `'discount_percentage' → min(subtotal, subtotal * discount_percentage / 100)`; `'free_service' → subtotal`; arredondado em 2 casas decimais; `discount_bearer` padrão `'split'`.
- **`RN-CVR-008` — Degradação Graciosa de Vouchers (`src/lib/vouchers/index.ts:10-26`):**
  - Erros `42P01`, `42703`, `PGRST204`, `PGRST205` ou mensagens de tabela ausente retornam mensagem amigável `CUSTOMER_VOUCHERS_UNAVAILABLE_MESSAGE`.
- **`RN-CVR-009` — Campanhas Promocionais (`domain/promotion/repository.ts:13-94`):**
  - `promotions` isola por `tenant_id`, suporta `target_type ('service' | 'product' | 'all')`, `discount_type ('percentage' | 'fixed')`, período `start_date..end_date` e toggle `active`.
- **`RN-CVR-010` — Régua de Inatividade e Matriz RFM (`src/modules/smartReturn/smartReturnService.ts:44-82`):**
  - Inatividade por dias desde última visita (meia-noite local): `< 20 → up_to_date`, `20..35 → attention`, `36..60 → risk`, `> 60 → inactive`;
  - RFM: `visits >= 4 && spent >= 200` → `'champion'` (se `days <= 35`) ou `'at_risk'` (*VIP em Risco*); `visits >= 2 && days <= 35` → `'loyal'`; `visits <= 2 && days <= 20` → `'promising'`; `days > 60` → `'hibernating'`; demais → `'at_risk'`.
- **`RN-CVR-011` — Consolidação Smart Return e WhatsApp (`smartReturnService.ts:84-360`):**
  - Consulta em paralelo `clients` (`active`), `appointments` concluídos/confirmados, `comandas` (`paid`/`closed`), agendamentos futuros a partir de `YYYY-MM-DDT00:00:00-03:00`, `customer_subscriptions` (`active`/`trial`) e `tenant_settings.booking_enabled`;
  - Ordena registros por `daysSinceLastVisit` decrescente, monta `suggestedMessage` adaptada ao segmento/status, anexa `/#/agendar/${tenantSlug}` quando `booking_enabled = true` e gera `https://wa.me/55${digits}?text=...` se `isPhoneValid`.

---

## 3. Requisitos Funcionais (`RF-CVR-001` a `RF-CVR-009`) (`🟢 CONFIRMADO`)

| ID | Descrição | Evidência | Confiança |
|---|---|---|---|
| **RF-CVR-001** | Consultar carteira individual (`getWallet`) e listar carteiras de todos os clientes do tenant (`listWallets`) com resumo consolidado (`calculateWalletSummary`). | `domain/clientWallet/{walletRepository,walletEngine}.ts` | 🟢 CONFIRMADO |
| **RF-CVR-002** | Ajustar manualmente `credit_limit` (`updateCreditLimit`) e validar consumo na conta (`validateChargeToAccount`). | `walletRepository.ts:194-223`, `walletEngine.ts:25-85` | 🟢 CONFIRMADO |
| **RF-CVR-003** | Registrar movimentações (`recordTransaction`: débito, depósito, quitação, ajuste) e consultar extrato cronológico decrescente (`getTransactions`). | `walletRepository.ts:228-357` | 🟢 CONFIRMADO |
| **RF-CVR-004** | Marcar comanda aberta como fiado explícito via RPC `mark_comanda_as_fiado` e gerar texto de cobrança WhatsApp com PIX. | `20261110195000:110-180`, `walletEngine.ts:150-177` | 🟢 CONFIRMADO |
| **RF-CVR-005** | Listar, contar disponíveis não expirados, criar, validar por código, marcar como usado e cancelar vouchers (`customer_vouchers`). | `src/lib/vouchers/index.ts:36-281` | 🟢 CONFIRMADO |
| **RF-CVR-006** | Cadastrar, listar, listar ativas, ativar/desativar e remover promoções (`promotions`). | `domain/promotion/repository.ts:35-94` | 🟢 CONFIRMADO |
| **RF-CVR-007** | Carregar painel Smart Return com classificação de inatividade, segmentação RFM, KPIs agregados e sinalização de agendamento futuro / assinatura do Clube. | `src/modules/smartReturn/smartReturnService.ts:84-360` | 🟢 CONFIRMADO |
| **RF-CVR-008** | Validar telefone brasileiro (`normalizePhone`) e gerar link direto WhatsApp com mensagem contextual e URL de agendamento público. | `smartReturnService.ts:280-305` | 🟢 CONFIRMADO |
| **RF-CVR-009** | Apurar `last_visit` efetiva em `ClientRepositoryImpl` e gerir dependentes familiares com propagação de telefone. | `domain/client/repository.ts:77-134, 229-369` | 🟢 CONFIRMADO |

---

## 4. Requisitos Não Funcionais (`RNF-CVR-001` a `RNF-CVR-006`) (`🟢 CONFIRMADO`)

| ID | Categoria | Especificação | Evidência |
|---|---|---|---|
| **RNF-CVR-001** | Isolamento Multi-Tenant | `client_wallets`, `client_wallet_transactions`, `customer_vouchers` e `promotions` aplicam RLS por `current_tenant_id_from_auth_uid()` + bypass auditado superadmin e filtros `.eq('tenant_id', tenantId)`. | `20261110195000:50-104`, `20260520171709:3-20` |
| **RNF-CVR-002** | Menor Privilégio SQL | `REVOKE ALL FROM PUBLIC, anon` em `client_wallets`, `client_wallet_transactions` e `customer_vouchers`; razão da carteira sem `UPDATE`/`DELETE`. | `20261110195000:64-65, 103-104`, `20260520171709:19-20` |
| **RNF-CVR-003** | Concorrência em Fiado | `mark_comanda_as_fiado` usa `pg_advisory_xact_lock` e `FOR UPDATE` por `(tenant_id, comanda_id)`. | `20261110195000:149-157` |
| **RNF-CVR-004** | Timezone Seguro | Smart Return calcula dias sobre meia-noite local e filtra agendamentos futuros com offset `-03:00`. | `smartReturnService.ts:36-41, 113` |
| **RNF-CVR-005** | Fallback Demo/Testes | `ClientWalletRepository` suporta execução isolada em memória para Vitest e Local Demo Mode (`isDemoOrTestMode()`). | `walletRepository.ts:18-33` |
| **RNF-CVR-006** | Degradação de Schema | `vouchers/index.ts` traduz códigos SQL de tabela/coluna ausente sem quebrar o checkout. | `vouchers/index.ts:12-26` |

---

## 5. Achados, Bugs e Lacunas Confirmadas (`ACH-CVR-001` a `ACH-CVR-007`)

| ID | Severidade | Evidência Exata | Descrição e Impacto | Confiança |
|---|---|---|---|---|
| **ACH-CVR-001** | **CRÍTICA** | `domain/clientWallet/walletRepository.ts:18-19, 52-55, 273-305, 317-320` | **Cache global em memória ativo em produção + escrita não-atômica em carteira:** `getWallet` e `getTransactions` devolvem direto de `inMemoryWallets`/`inMemoryTransactions` mesmo quando `isDemoOrTestMode() === false`, servindo saldos obsoletos entre abas/sessões; e `recordTransaction` faz `client_wallets.upsert` seguido de `client_wallet_transactions.insert` em 2 chamadas separadas sem lock/RPC, criando risco de **lost update** e divergência entre saldo e extrato. | 🟢 CONFIRMADO |
| **ACH-CVR-002** | **ALTA** | `src/lib/vouchers/index.ts:107, 184-204, 254-261, 283-298` | **Múltiplas falhas em `vouchers/index.ts`:** (a) `markCustomerVoucherUsed` marca `status = 'used'` imediatamente no 1º uso sem incrementar `used_count`, quebrando cupons com `max_uses > 1`; (b) `validateVoucherByCode` (`254`) ignora exclusividade de `voucher.customer_id` quando `customerId` não é passado pelo chamador; (c) `fecharComandaViaRpc` (`283-298`) expõe RPC legada `fechar_comanda` sem `tenantId`. | 🟢 CONFIRMADO |
| **ACH-CVR-003** | **MÉDIA** | `20260520171707:5-41` vs `src/lib/vouchers/index.ts:106-107, 259, 273` | **Colunas adicionadas posteriormente em `customer_vouchers` (`discount_bearer`, `max_uses`, `used_count`):** Não existem na DDL inicial `20260520171707`, dependendo da migration `20261026060000_f11_checkout_voucher_and_commission_ledger.sql` (`🔴 LACUNA`: confirmar aplicação em PROD). Além disso, `isCustomerVouchersUnavailableError` (`21`) inclui `message.includes('customer_vouchers')`, podendo mascarar violações de `CHECK`/RLS como tabela ausente. | 🟢 / 🔴 |
| **ACH-CVR-004** | **MÉDIA** | `src/modules/smartReturn/smartReturnService.ts:178-184, 235-244, 271` | **Distorções no cálculo RFM e cobertura do Clube:** (a) `rawComandas` só incrementa `visitsCount` se o cliente tiver 0 agendamentos (ignorando comandas avulsas de clientes agendados); (b) `Math.max(1, rfmStats.visitsCount)` (`271`) atribui 1 visita a clientes com zero comparecimentos; (c) `clubSubMap` ignora dependentes (`parent_client_id`) herdeiros de assinatura do titular. | 🟢 CONFIRMADO |
| **ACH-CVR-005** | **MÉDIA** | `domain/clientWallet/walletRepository.ts:71, 133, 206, 274, 326` | **Roteamento de schema por tabela `'clients'`:** Todas as queries a `client_wallets` e `client_wallet_transactions` obtêm o client via `getClientForTable('clients')` em vez de `getClientForTable('client_wallets')`, podendo rotear erroneamente caso multi-schema seja habilitado com tabelas em schemas diferentes. | 🟢 CONFIRMADO |
| **ACH-CVR-006** | **MÉDIA** | `domain/client/repository.ts:172-191` | **`findByPhoneOrName` sem escape em `.or()`:** Interpola `name` cru na expressão PostgREST `name.eq.${name}`, quebrando se o nome contiver vírgulas ou parênteses. | 🟢 CONFIRMADO |
| **ACH-CVR-007** | **LACUNA** | `pages/{Clients,ClientAccount,Promotions,SmartReturn}.tsx`, `20260520171708`, `20261026060000` | **Telas React e trigger de vouchers não lidos integralmente nesta subunidade:** Confirmar validações de UI e triggers SQL de `customer_vouchers` antes de refatorações. | 🔴 LACUNA |

---

## 6. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Carteira do Cliente, Vouchers e Retorno Inteligente (Smart Return)

  Cenário 1: Consumo na Carteira combinando saldo pré-pago e limite de fiado
    Dado um cliente com balance = 40.00 e credit_limit = 60.00
    Quando validateChargeToAccount avalia uma cobrança de R$ 90.00
    Entao availableLimit = 100.00 e allowed = true
    E se o saldo passar para -50.00 e uma nova cobrança de R$ 20.00 for solicitada
    Entao availableLimit = 10.00 e allowed = false informando que faltam R$ 10,00

  Cenário 2: Marcação explícita de comanda como fiado sem antecipar receita
    Dado uma comanda aberta com client_id preenchido no tenant A
    Quando mark_comanda_as_fiado executa para a comanda
    Entao status permanece "open", is_fiado passa para true e fiado_marked_by recebe auth.uid()
    E nenhuma receita ou comissão é gerada antes da quitação

  Cenário 3: Validação e uso de voucher de desconto percentual
    Dado um voucher "VIP20" disponível com discount_percentage = 20, expires_at futuro e discount_bearer = "split"
    Quando validateVoucherByCode valida "vip20" sobre subtotal = 100.00
    Entao valid = true, calculatedDiscount = 20.00 e bearer = "split"
    E markCustomerVoucherUsed grava used_at e used_comanda_id

  Cenário 4: Classificação de inatividade e RFM no Smart Return
    Dado um cliente ativo com última visita há 45 dias, 4 visitas e R$ 260,00 gastos, sem agendamento futuro
    Quando fetchSmartReturnData processa o cliente
    Entao status = "risk" ("Em Risco"), rfmSegment = "at_risk" ("VIP em Risco") e hasUpcomingAppointment = false
    E whatsAppUrl inclui o link público /#/agendar/:slug quando booking_enabled = true
```

---

## 7. Prioridade (`MoSCoW`)

| Prioridade | Itens |
|---|---|
| **Must Have** | Isolar cache em memória de `ClientWalletRepository` apenas a `isDemoOrTestMode()` e criar RPC atômica para `recordTransaction` (`ACH-CVR-001`); corrigir exclusividade `customer_id` e `max_uses` em `vouchers/index.ts` (`ACH-CVR-002`). |
| **Should Have** | Corrigir contagem de visitas avulsas, `Math.max(1)` e herança familiar do Clube em `smartReturnService.ts` (`ACH-CVR-004`); usar `getClientForTable('client_wallets')` (`ACH-CVR-005`); corrigir `.or()` em `findByPhoneOrName` (`ACH-CVR-006`). |
| **Could Have** | Refinar `isCustomerVouchersUnavailableError` para não mascarar erros de constraint/RLS (`ACH-CVR-003`). |
| **Won't Have (sem ADR/PO)** | Liberar `UPDATE`/`DELETE` em `client_wallet_transactions` (razão append-only); manter `fechar_comanda` legado para novos fluxos. |

---

## 8. Rastreabilidade de Código (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Arquivo / Símbolo | Linhas Principais | Responsabilidade | Confiança |
|---|---|---|---|
| `domain/clientWallet/{types,walletEngine}.ts` | `1–53`, `1–177` | Contratos, validação de limite, cálculo de saldo, resumo e PIX WhatsApp | 🟢 CONFIRMADO |
| `domain/clientWallet/walletRepository.ts` | `1–360` | Persistência `client_wallets` / `client_wallet_transactions` e cache local | 🟢 CONFIRMADO |
| `src/lib/vouchers/index.ts` | `1–298` | CRUD, validação de código, desconto e uso de `customer_vouchers` | 🟢 CONFIRMADO |
| `domain/promotion/repository.ts` | `1–104` | CRUD de `promotions` | 🟢 CONFIRMADO |
| `src/modules/smartReturn/{types,smartReturnService}.ts` | `1–70`, `1–360` | Régua de inatividade, matriz RFM, KPIs e links WhatsApp | 🟢 CONFIRMADO |
| `domain/client/repository.ts` | `77–191, 229–369` | `listWithEffectiveLastVisit`, `findByPhoneOrName` e vínculo familiar | 🟢 CONFIRMADO |
| `supabase/migrations/20261110195000_finance_ecosystem_fiado_and_wallets.sql` | `1–180` | DDL `client_wallets`, `client_wallet_transactions` e `mark_comanda_as_fiado` | 🟢 CONFIRMADO |
| `supabase/migrations/20260520171707..09_customer_vouchers_*.sql` | `1–58`, `1–24` | DDL, constraints e RLS de `customer_vouchers` (`171708` triggers 🔴) | 🟢 / 🔴 |
| `pages/{Clients,ClientAccount,Promotions,SmartReturn}.tsx` | *(Não inspecionadas)* | Camada de UI da subunidade | 🔴 LACUNA |
