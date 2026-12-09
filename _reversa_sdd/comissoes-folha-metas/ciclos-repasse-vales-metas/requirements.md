# Requisitos — Ciclos de Repasse, Vales e Central de Metas (`ciclos-repasse-vales-metas`)

> **Subunidade:** `15/36` · **Módulo Pai:** `comissoes-folha-metas` (encerra 100% do Módulo 5)
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration lidos) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / pendente em PROD)

---

## 1. Visão Geral e Propósito (`🟢 CONFIRMADO`)

Esta subunidade especifica integralmente os dois domínios operacionais de remuneração periódica e incentivo:

1. **Ciclos de Repasse, Folha e Vales (`domain/payout/`, `application/payout/payoutService.ts`, `components/payroll/PayoutCycleConfigModal.tsx`, `pages/Payroll.tsx` — `ADR-030`):** apuração em regime de caixa puro, reconciliação `C1`/`C2` do livro-razão, abatimento FIFO estrito de vales pendentes, espelhamento de vales no caixa, recibo discriminado e máquina de estados com liquidação `paid` terminal.
2. **Central de Metas e Campanhas Motivacionais Progressivas (`domain/tenantGoals/repository.ts`, `domain/goals/`, `domain/productGoals/`, `pages/Goals.tsx` — `ADR-052` / Frente 4):** metas globais da unidade (`tenant_goals`), metas individuais da equipe produtiva (`staff_goals`) com isolamento RBAC, e campanhas de metas de produtos com avaliação de faixas **progressivas não-cumulativas** (`evaluateProductGoalTiers`).

---

## 2. Regras de Negócio (`RN-CRV-001` a `RN-CRV-014`) (`🟢 CONFIRMADO`)

- **`RN-CRV-001` — Identidade Exclusiva por `staff_id` (`domain/payout/types.ts:6-9`, `20261003163000:103,163,217`):** Toda parametrização (`barber_payout_configs`), vale (`barber_advances`) e liquidação (`barber_payout_settlements`) ancora em `public.staff(id)`, nunca em `profiles.id`.
- **`RN-CRV-002` — Regime de Caixa Puro em `-03:00` (`payoutService.ts:8-11, 72-85, 419-427`, `payoutRepository.ts:604-637`):** A apuração do período `[periodStart, periodEnd]` considera exclusivamente pagamentos em `comanda_payments` com `reversed_at IS NULL` na janela `[YYYY-MM-DDT00:00:00.000-03:00, YYYY-MM-DDT23:59:59.999-03:00]` vinculados a `comandas` com `status = 'paid'`, sem depender de `appointments.attended_at`.
- **`RN-CRV-003` — Reconciliação Contábil `C1` / `C2` (`domain/payout/settledCommission.ts:67-148`, `payoutRepository.ts:638-669`):**
  - **(C1):** Exclui da soma registros com `status = 'reversed'`, linhas `record_type = 'reversal'` e os registros originais referenciados por `original_record_id`;
  - **(C2):** Mantém todos os itens ativos de comissão do mesmo profissional dentro da mesma comanda;
  - **Reversões órfãs:** Quando `record_type = 'reversal'` não possui `original_record_id` identificado na lista, entra como débito negativo garantido (`value > 0 ? -value : value`);
  - **Fallback legado:** Para comandas pagas sem nenhum registro em `commission_records`, recorre a `comanda_items`.
- **`RN-CRV-004` — Aritmética Estrita em Centavos e Constraints SQL (`domain/payout/money.ts:36-54`, `payoutService.ts:89-139`, `20261003163000:220-239`):**
  - Cada parcela passa por `roundCents` antes de `sumCents`; `grossCommission = max(0, computedGross)`;
  - Quando a linha do ledger traz `commission_value` reconciliado, esse valor prevalece sobre o fallback `amount * itemRate` (`payoutService.ts:97-102`);
  - `generateDraft` proíbe geração quando `grossCommission <= 0 && bonusesAdded <= 0` (`payoutService.ts:137-139`);
  - Banco impõe `chk_period (period_end >= period_start)`, `chk_net_payout_arithmetic (net_payout = gross_commission - advances_deducted + bonuses_added)`, `chk_advances_not_over_gross (advances_deducted <= gross_commission + bonuses_added)` e `chk_paid_has_timestamp`.
- **`RN-CRV-005` — Consumo FIFO Estrito de Vales (`domain/payout/advanceDeduction.ts:38-77`):**
  - Ordena cronologicamente por `issuedAt` crescente no cliente (sem confiar na ordem padrão do PostgreSQL);
  - Ignora registros inválidos (`amount <= 0`);
  - Deduz integralmente cada vale enquanto `amount <= margin` (com `margin` inicial = `roundCents(grossCommission + bonusesAdded)`);
  - Ao encontrar o primeiro vale que ultrapassa `margin`, ativa `stopped = true` e preserva este vale e todos os posteriores em `remainingAdvanceIds` (`pending`) sem parcelamento parcial; apenas `consumedAdvanceIds` podem ser vinculados via `link_advance_to_settlement`.
- **`RN-CRV-006` — Modelo Append-Only e Estado Derivado em `barber_advances` (`domain/payout/types.ts:45-57`, `20261003163000:154-208`):**
  - Não há coluna `status` nem policies de `UPDATE`/`DELETE` para o cliente REST (apenas `SELECT` por tenant e `INSERT` restrito à gestão);
  - `deriveAdvanceState` computa: `'reversed'` (`reversedAt !== null`), `'settled'` (`settlementId !== null && reversedAt === null`) e `'pending'` (ambos nulos).
- **`RN-CRV-007` — Emissão e Estorno de Vales com Espelho Transacional no Caixa:**
  - `register_barber_advance` (`20261111161000:154-253`, sobrescrevendo `20261003163000:295-393`): exige gestão/superadmin, `amount > 0`, suporta `idempotency_key` (`idx_barber_advances_idem`), valida `staff.tenant_id = p_tenant_id`, insere `barber_advances` e espelha saída (`type = 'expense'`, `category = 'vale_comissao'`, `source_type = 'barber_advance'`, `date = now()`, `status = 'paid'`) em `transactions` na mesma transação. `PayoutService.registerAdvance` (`220-223`) bloqueia se `config.allowAdvances === false`;
  - `reverse_barber_advance` (`20261003163000:470-542`): exige `p_motivo` não vazio, trava com `FOR UPDATE`, recusa vale já estornado (`reversed_at IS NOT NULL`) ou já vinculado a acerto (`settlement_id IS NOT NULL`), carimba `reversed_at` e espelha entrada (`category = 'estorno_vale_comissao'`, `source_type = 'barber_advance_reversal'`) quando há `transaction_id`.
- **`RN-CRV-008` — Máquina de Estados de Liquidação (`SettlementStatus`) e Cancelamento Atômico (`settlementStateMachine.ts:29-112`, `20261004040000:36-115`, `payoutService.ts:251-333`):**
  - `draft → approve | markAsPaid | cancel`; `approved → markAsPaid | cancel`; `paid` e `cancelled` terminais (`SettlementTransitionError`);
  - `markSettlementAsPaid` exige `paymentMethod` não vazio (`requiredFieldsFor`) e grava `paidAt` (`chk_paid_has_timestamp`), enquanto `uq_settlement_paid_period` garante no máximo um acerto `'paid'` por `(tenant_id, staff_id, period_start, period_end)`;
  - `cancelSettlement` exige `reason` não vazio, trata retentativa sobre registro `'cancelled'` com retorno idempotente **antes** de `assertTransition` (`payoutService.ts:311-321`) e invoca `cancel_payout_settlement` (que na mesma transação executa `FOR UPDATE`, recusa `'paid'`, retorna idempotência em `'cancelled'`, limpa `barber_advances.settlement_id = NULL` e grava `status = 'cancelled'` + `cancel_reason`).
- **`RN-CRV-009` — Parametrização de Ciclos 1:1 e Clamp em Meses Curtos (`payoutService.ts:171-203`, `20261003163000:100-120`, `PayoutCycleConfigModal.tsx:27-78`):**
  - `weekly` e `biweekly` exigem `payout_weekday` inteiro `1..7` (ISO Segunda..Domingo) e `payout_month_day = NULL` (`chk_weekday_required`);
  - `monthly` exige `payout_month_day` inteiro `1..31` e `payout_weekday = NULL` (`chk_monthday_required`), com clamp automático `Math.min(payoutMonthDay, lastDayOfMonth)` (`PayoutCycleConfigModal.tsx:73`);
  - `daily` exige ambos nulos.
- **`RN-CRV-010` — Autorização Gerencial Multi-Tenant (`ADR-021`/`ADR-030`, `20261003163000:62-95`):**
  - `current_is_manager_from_auth_uid(p_tenant_id)` prioriza membership em `user_tenants` no tenant alvo (`owner`, `admin`, `manager`, `gerente`) e só recorre a `profiles.role` quando `current_tenant_id_from_auth_uid() = p_tenant_id`.
- **`RN-CRV-011` — Metas Globais da Unidade (`domain/tenantGoals/repository.ts:61-180`, `20261130140000:6-9`):**
  - `TenantGoalsRepositoryImpl` opera sobre o registro `active = true` de `tenant_goals` (`revenue_goal`, `appointments_goal`, `clients_goal`) com colunas estendidas opcionais (`avg_ticket_goal`, `weekly_appointments_goal`) e fallback para `42703`/`PGRST204`.
- **`RN-CRV-012` — Validação de Inputs, Consolidação por Período e RBAC de Metas (`domain/goals/goalsHelpers.ts:43-196`, `20261130140000:12-109`):**
  - `parseLocalizedCurrency` normaliza `"12.500,50"`, `"1250.50"`, `"R$ 500,00"` via `roundCents` e rejeita valores negativos/`NaN`; `parseGoalInteger` exige inteiro `>= 0`;
  - `consolidateTeamGoals` soma apenas registros `active = true` pertencentes a `productiveStaffIds` e estritamente do `periodType` selecionado (`weekly` vs `monthly`, nunca somando os dois);
  - Controle de visibilidade: `canManageGoals` / `canViewCompanyGoals` restringem gestão e aba Empresa a `manager` / `superadmin`; `filterVisibleStaffGoalsForUser` exibe para `'barber'` apenas sua meta ativa por `staffId`; `filterVisibleCampaignsForUser` filtra templates ativos para `'barber'|'all'` ou `'receptionist'|'all'`.
- **`RN-CRV-013` — Hierarquia de Resolução de Meta de Produtos (`resolveEffectiveProductGoal`, `evaluateProductGoalTiers.ts:128-181`):**
  - Precedência estrita em 3 níveis: (1) `'individual'` (`staff_product_goals` ativo com `customTiers.length > 0`); (2) `'template_override'` (`templateId` ativo em `product_goal_templates`, mantendo `individual.baseGoalAmount` se `> 0` ou fallback do template); (3) `'role_template'` (primeiro template ativo para o cargo normalizado `barber`/`receptionist`, ou fallback `'all'`).
- **`RN-CRV-014` — Avaliação Progressiva Não-Cumulativa (`evaluateProductGoalTiers`, `evaluateProductGoalTiers.ts:28-113`, `ADR-052`):**
  - Converte cada faixa (`amount_brl` direta ou `(baseGoalAmount * thresholdValue) / 100`), descarta limiares `<= 0` e ordena crescente por `effectiveThresholdBrl`;
  - Prevalece exclusivamente a **maior faixa atingida** (`soldAmount >= effectiveThresholdBrl`, sem somar faixas inferiores);
  - Bônus `'fixed_brl'` aplica `roundCurrency(rewardValue)`; bônus `'percent'` calcula sobre `soldAmount` (`percentBase = 'total_sold'`) ou sobre `effectiveThresholdBrl` (`percentBase = 'tier_target'`);
  - `progressPct` usa 1 casa decimal sobre `nextTier?.effectiveThresholdBrl ?? achievedTier?.effectiveThresholdBrl ?? baseGoalAmount`.

---

## 3. Requisitos Funcionais (`RF-CRV-001` a `RF-CRV-011`) (`🟢 CONFIRMADO`)

| ID | Descrição | Evidência | Confiança |
|---|---|---|---|
| **RF-CRV-001** | Calcular prévia de acerto (`computeSettlement`) consolidando pagamentos em regime de caixa, livro-razão (`C1`/`C2`), bônus e abatimento FIFO estrito de vales pendentes. | `application/payout/payoutService.ts:72-124` | 🟢 CONFIRMADO |
| **RF-CRV-002** | Gerar rascunho (`generateDraft`) validando base positiva, gravando `barber_payout_settlements` e vinculando cada vale de `consumedAdvanceIds`. | `application/payout/payoutService.ts:131-160` | 🟢 CONFIRMADO |
| **RF-CRV-003** | Executar ciclo completo da FSM (`approveSettlement`, `markSettlementAsPaid`, `cancelSettlement`) em `/payroll`, protegendo `paid` contra alteração ou cancelamento. | `payoutService.ts:251-333`, `settlementStateMachine.ts:29-112` | 🟢 CONFIRMADO |
| **RF-CRV-004** | Registrar e estornar vales (`registerAdvance` / `reverseAdvance`) com verificação de `allowAdvances`, idempotência por chave e lançamento espelhado em `transactions`. | `payoutService.ts:207-244`, `20261003163000`, `20261111161000` | 🟢 CONFIRMADO |
| **RF-CRV-005** | Configurar ciclo de repasse (`daily`, `weekly`, `biweekly`, `monthly`), flag `allowAdvances`, exibir badge (`formatPayoutCycleBadge`) e sinalizar vencimento no período (`isPayoutConfigDueInPeriod`). | `payoutService.ts:164-203`, `PayoutCycleConfigModal.tsx:27-105` | 🟢 CONFIRMADO |
| **RF-CRV-006** | Gerar recibo discriminado (`getSettledPaymentItems` / `listSettledPaymentItems`) com descrição do serviço/produto, cliente, quantidades e indicação de execução compartilhada. | `payoutService.ts:372-390`, `payoutRepository.ts:675-834` | 🟢 CONFIRMADO |
| **RF-CRV-007** | Listar profissionais elegíveis (`listEligibleProfessionals`) preservando a regra `FIX-001` (gestor com comissão `> 0`) via callback `resolveRate` e suporte opcional a não comissionados. | `payoutService.ts:358-367`, `payoutRepository.ts:421-439` | 🟢 CONFIRMADO |
| **RF-CRV-008** | Configurar e consultar metas ativas da unidade (`tenant_goals`) com campos base e estendidos opcionais (`avg_ticket_goal`, `weekly_appointments_goal`). | `domain/tenantGoals/repository.ts:61-180` | 🟢 CONFIRMADO |
| **RF-CRV-009** | Cadastrar e atualizar metas individuais por colaborador (`staff_goals`) para ciclos semanais/mensais (`upsert` em `(tenant_id, staff_id, period_type)`) e consolidar total produtivo da equipe. | `domain/goals/{goalsHelpers,staffGoalsRepository}.ts` | 🟢 CONFIRMADO |
| **RF-CRV-010** | Gerenciar templates de campanha de produto (`product_goal_templates`) e overrides individuais (`staff_product_goals`), avaliando faixa atingida, próxima faixa, progresso e bônus. | `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository}.ts` | 🟢 CONFIRMADO |
| **RF-CRV-011** | Aplicar isolamento visual e funcional em `/goals` de acordo com `accessRole` (`manager`/`superadmin`, `barber`, `receptionist`). | `pages/Goals.tsx:58-75`, `goalsHelpers.ts:144-196` | 🟢 CONFIRMADO |

---

## 4. Requisitos Não Funcionais (`RNF-CRV-001` a `RNF-CRV-007`) (`🟢 CONFIRMADO`)

| ID | Categoria | Especificação | Evidência |
|---|---|---|---|
| **RNF-CRV-001** | Integridade Financeira | Aritmética centavo a centavo (`roundCents`/`sumCents`) alinhada às constraints `chk_net_payout_arithmetic` e `chk_advances_not_over_gross`. | `money.ts:7-54`, `20261003163000:230-239` |
| **RNF-CRV-002** | Atomicidade via RPC | Operações multi-tabela em vales (`register_barber_advance`, `reverse_barber_advance`) e cancelamento (`cancel_payout_settlement`) executam em transação única no banco (`FOR UPDATE`). | `20261003163000:295-542`, `20261004040000:36-109` |
| **RNF-CRV-003** | Isolamento Explícito em `staff` | Como `public.staff` possui RLS permissiva `USING (true)`, queries e RPCs filtram explicitamente `tenant_id`. | `payoutRepository.ts:8-10, 418-426`, `20261003163000:343-348` |
| **RNF-CRV-004** | Timezone Canônico BRT | Conversão de intervalo `DATE` para `TIMESTAMPTZ` utiliza `-03:00` fixo (`BARBEARIA_UTC_OFFSET`). | `payoutService.ts:411-427` |
| **RNF-CRV-005** | Degradação Graciosa de Schema | `isTableMissingError` (`payoutRepository.ts:125-158`), `isMissingTableError` (`staffGoalsRepository.ts:16-21`) e `isMissingExtendedColumnsError` (`tenantGoals/repository.ts:39-49`) tratam ambientes com migrations pendentes. | Repositórios citados |
| **RNF-CRV-006** | Auditoria e Rastreabilidade | Cancelamento exige motivo não vazio gravado em `cancel_reason`; estorno de vale grava `reversal_motivo` e `reversed_at`. | `20261004040000:26-30, 99`, `20261003163000:509-512` |
| **RNF-CRV-007** | Desacoplamento UI/Domínio | `PayoutService`, `domain/payout/*`, `domain/goals/*` e `domain/productGoals/*` operam sem dependência de React/browser. | `payoutService.ts:17-19`, `money.ts:21` |

---

## 5. Achados, Bugs e Lacunas Confirmadas (`ACH-CRV-001` a `ACH-CRV-010`)

| ID | Severidade | Evidência Exata | Descrição e Impacto | Confiança |
|---|---|---|---|---|
| **ACH-CRV-001** | **CRÍTICA** | `20261003163000:240, 243-245` · `20261004040000:97-100` | **`uq_barber_payout_period` bloqueia re-emissão de período cancelado:** A tabela `barber_payout_settlements` define `CONSTRAINT uq_barber_payout_period UNIQUE (tenant_id, staff_id, period_start, period_end)` sem cláusula `WHERE` (linha `240`), além de `uq_settlement_paid_period` (`WHERE status = 'paid'`, linha `243`). Ao cancelar um `draft`/`approved` (`status = 'cancelled'`), a tupla continua ocupando a chave única — impedindo o gestor de gerar um novo `draft` para corrigir e fechar o mesmo período. | 🟢 CONFIRMADO |
| **ACH-CRV-002** | **ALTA** | `20261003163000:256-270` · `settlementStateMachine.ts:16-18` | **Falta trava de imutabilidade no banco para acertos `paid`:** A policy `barber_payout_settlements_write` (`FOR ALL`) libera `UPDATE` e `DELETE` diretos via PostgREST para qualquer gestor do tenant, sem trigger `BEFORE UPDATE OR DELETE` impedindo alterar/apagar linhas com `status = 'paid'`. | 🟢 CONFIRMADO |
| **ACH-CRV-003** | **ALTA** | `20261003163000:517-533` · `20261111161000:8-13, 220-234` | **`reverse_barber_advance` ficou defasada frente à `ADR-047`:** A `ADR-047` atualizou `register_barber_advance` para gravar `date = now()` e `status = 'paid'`, mas `reverse_barber_advance` manteve `date = timezone('utc'::text, now())::date` (sujeito a deslocamento de dia após 21h BRT), `payment_method = NULL` e `status = 'completed'`. | 🟢 CONFIRMADO |
| **ACH-CRV-004** | **ALTA** | `application/payout/payoutService.ts:141-157` | **`generateDraft` é composto e não atômico:** Grava `barber_payout_settlements` com `advances_deducted` preenchido e vincula `consumedAdvanceIds` em loop sequencial no cliente (`linkAdvanceToSettlement`). Uma falha de rede ou erro no meio do loop deixa o acerto com desconto aplicado e vales ainda em `'pending'`. | 🟢 CONFIRMADO |
| **ACH-CRV-005** | **ALTA** | `domain/payout/payoutRepository.ts:453-454` | **`createSettlementDraft` soma `net_payout` sem `roundCents()`:** Computa `input.grossCommission - input.advancesDeducted + input.bonusesAdded` em float cru antes do `INSERT`, podendo disparar violação de `chk_net_payout_arithmetic` por resíduo IEEE-754. | 🟢 CONFIRMADO |
| **ACH-CRV-006** | **CRÍTICA** | `domain/payout/payoutRepository.ts:654-662, 748-756` | **Falta de `tenant_id` e colunas erradas no recibo + fallback parcial:** Em `listSettledPaymentItems` (`748-756`), a query a `service_execution_participants` **não filtra `tenant_id`** e pede `percentage_share, split_ratio` (colunas inexistentes — reais são `payout_type, payout_value`), engolindo o erro em `try/catch`; além disso `listSettledPaymentsInPeriod` (`654-662`) no fallback legado filtra apenas `comanda_items.staff_id = staffId`, omitindo itens herdados de `comandas.staff_id` ou compartilhados. | 🟢 CONFIRMADO |
| **ACH-CRV-007** | **ALTA** | `domain/payout/payoutRepository.ts:434-435` · `application/payout/payoutService.ts:404-407` | **Contrato assimétrico de taxas e `normalizeRate` defectivo:** `listActiveProfessionals` devolve `commissionRate` em escala crua (ex.: `50`) e `productCommissionRate` em fração (`0..1`); no `PayoutService`, a função local `normalizeRate` faz `Math.min(rate, 1)` em vez de `normalizePercentage` — convertendo percentual `50` para `100%` (`1`) se chegar sem pré-normalização. | 🟢 CONFIRMADO |
| **ACH-CRV-008** | **MÉDIO** | `components/payroll/PayoutCycleConfigModal.tsx:61-66, 87` | **Bugs de calendário em `isPayoutConfigDueInPeriod`:** (a) Inicializa `let dueInPeriod = dueToday` (`87`), reportando `dueInPeriod = true` mesmo quando `todayIso` está fora do intervalo `[periodStart, periodEnd]`; (b) `biweekly` avalia apenas dia da semana (`61-66`), comportando-se identicamente ao ciclo semanal por ausência de data-âncora. | 🟢 CONFIRMADO |
| **ACH-CRV-009** | **MÉDIO** | `20261120053000:75-80, 112-117` · `20261130140000:50-55, 79-84` · `staffGoalsRepository.ts:16-21` | **RLS de Metas ignora `user_tenants` e heurística ampla de `isMissingTableError`:** As policies de `product_goal_templates`, `staff_product_goals` e `staff_goals` checam papel gerencial apenas via `public.profiles` (`p.tenant_id`), sem `current_is_manager_from_auth_uid(tenant_id)` (`ADR-021`). No repository, `msg.includes('staff_goals')` trata qualquer erro que mencione a tabela (ex.: RLS/check) como `schemaReady: false`. | 🟢 CONFIRMADO |
| **ACH-CRV-010** | **LACUNA** | `20261003163000:7` · `20261004040000:20` · `20261130140000:3` · `pages/{Payroll,Goals}.tsx` | **Estado de deploy das migrations e leitura integral das telas:** As migrations de `ADR-030` e `F4 Central de Metas` portam cabeçalho `NÃO APLICADO / HARD GATE DE BANCO` (confirmar aplicação efetiva em STAGING/PROD); além disso, as linhas `81..1135` de `pages/Payroll.tsx` e `81..940` de `pages/Goals.tsx` e os modais `BarberAdvanceModal`/`PendingAdvancesDrawer`/`PayoutReceiptModal`/`ProductGoalTiersEditor` não foram lidos integralmente nesta subunidade (`🔴 LACUNA`). | 🔴 LACUNA |

---

## 6. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Folha de Pagamento, Vales FIFO, Ciclos e Central de Metas

  Cenário 1: Cálculo do acerto em regime de caixa com corte estrito FIFO de vales
    Dado pagamentos não estornados em comanda_payments.created_at dentro da janela -03:00
    E registros em commission_records contendo dois itens ativos (R$ 60.00 e R$ 40.00) e um par reversed/reversal
    E três vales pendentes em ordem cronológica: V1 = R$ 45.00, V2 = R$ 60.00 e V3 = R$ 10.00
    Quando PayoutService.computeSettlement executa com bonusesAdded = 0
    Entao grossCommission = 100.00 (via roundCents + sumCents)
    E consumeAdvancesFifo consome apenas V1 (advancesDeducted = 45.00) e interrompe antes de V2 (stopped = true)
    E remainingAdvanceIds contém [V2, V3] preservados em status "pending"
    E netPayout = 55.00

  Cenário 2: Emissão e estorno de vale com espelho em transactions e respeito a allowAdvances
    Dado um profissional com config.allowAdvances = true
    Quando PayoutService.registerAdvance envia amount = 100.00 e idempotencyKey = "k-1"
    Entao register_barber_advance insere o vale em barber_advances e cria despesa "vale_comissao" status "paid" em transactions
    E quando o gestor executa reverseAdvance com motivo "Lançamento duplicado" antes de vincular a settlement
    Entao reverse_barber_advance carimba reversed_at e cria entrada compensatória em transactions
    E se allowAdvances for false, registerAdvance lança erro antes de chamar o banco

  Cenário 3: FSM de liquidação e imutabilidade de acerto pago
    Dado um acerto em status "approved" com 2 vales vinculados
    Quando cancelSettlement é invocado com reason = "Ajuste de comissão"
    Entao cancel_payout_settlement altera status para "cancelled", grava cancel_reason e solta ambos os vales para "pending" atomicamente
    E uma segunda chamada repetida para o mesmo ID retorna idempotent = true sem erro
    E se um acerto estiver com status = "paid", tanto assertTransition quanto cancel_payout_settlement rejeitam cancelamento

  Cenário 4: Resolução hierárquica e avaliação progressiva não-cumulativa de metas de produtos
    Dado um barbeiro sem meta individual, com um template ativo para "barber" de meta base R$ 500.00
    E faixas de 100% (bônus fixo R$ 40.00) e 150% (bônus 10% sobre tier_target)
    Quando soldAmount = R$ 800.00 (160% da base)
    Entao resolveEffectiveProductGoal seleciona source = "role_template"
    E evaluateProductGoalTiers escolhe apenas a faixa 150% (limiar R$ 750.00)
    E bonusAmount = 75.00 sem acumular os R$ 40.00 da primeira faixa

  Cenário 5: Consolidação da equipe por período e controle RBAC na Central de Metas
    Dado duas metas ativas para barbeiros produtivos: B1 mensal R$ 5000.00 e B2 semanal R$ 1500.00, além de uma meta inativa B3 mensal R$ 3000.00
    Quando consolidateTeamGoals consolida para periodType = "monthly"
    Entao totalRevenueGoal = 5000.00 e configuredStaffCount = 1
    E se o usuário autenticado for "barber", filterVisibleStaffGoalsForUser retorna apenas sua meta própria ativa
```

---

## 7. Prioridade (`MoSCoW`)

| Prioridade | Itens |
|---|---|
| **Must Have** | Substituir `uq_barber_payout_period` por índice parcial `WHERE status <> 'cancelled'` (`ACH-CRV-001`); proteger tuplas `'paid'` via trigger SQL contra mutação/deleção (`ACH-CRV-002`); corrigir `listSettledPaymentItems` (filtro `tenant_id` + colunas reais) e fallback (`ACH-CRV-006`); aplicar `roundCents` em `createSettlementDraft` (`ACH-CRV-005`). |
| **Should Have** | Tornar `generateDraft` atômico via RPC única (`ACH-CRV-004`); alinhar `reverse_barber_advance` com `ADR-047` (`ACH-CRV-003`); padronizar `normalizePercentage` e contrato de taxas no `PayoutService`/`PayoutRepository` (`ACH-CRV-007`); atualizar policies de metas para `current_is_manager_from_auth_uid` e refinar `isMissingTableError` (`ACH-CRV-009`). |
| **Could Have** | Corrigir `isPayoutConfigDueInPeriod` e adicionar suporte real de âncora `biweekly` (`ACH-CRV-008`). |
| **Won't Have (sem ADR/PO)** | Dedução parcial de vales em `barber_advances` (proibida por `ADR-030` / falta de schema de parcelamento); reversão de acerto `paid` (`ADR-030` — exige evento financeiro próprio). |

---

## 8. Rastreabilidade de Código (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Arquivo / Símbolo | Linhas Principais | Responsabilidade | Confiança |
|---|---|---|---|
| `domain/payout/types.ts` | `12–171` | Contratos `PayoutFrequency`, `SettlementStatus`, `AdvanceState`, `deriveAdvanceState` | 🟢 CONFIRMADO |
| `domain/payout/money.ts` | `36–54` | `roundCents` e `sumCents` (`chk_net_payout_arithmetic`) | 🟢 CONFIRMADO |
| `domain/payout/advanceDeduction.ts` | `38–77` | `consumeAdvancesFifo` (ordenação determinística + parada estrita) | 🟢 CONFIRMADO |
| `domain/payout/settledCommission.ts` | `67–148` | `reconcileSettledCommissionsToPeriodRows` (`C1`, `C2`, reversões órfãs, fallback) | 🟢 CONFIRMADO |
| `domain/payout/settlementStateMachine.ts` | `23–112` | FSM (`ALLOWED_TRANSITIONS`, `assertTransition`, `requiresUnlink`) | 🟢 CONFIRMADO |
| `domain/payout/payoutRepository.ts` | `125–871` | Persistência `barber_payout_*`, `barber_advances`, queries de caixa e RPCs | 🟢 CONFIRMADO |
| `application/payout/payoutService.ts` | `64–427` | `computeSettlement`, `generateDraft`, vales, ciclo, FSM, recibo | 🟢 CONFIRMADO |
| `components/payroll/PayoutCycleConfigModal.tsx` | `7–180` (`181–427` 🔴) | Helpers `formatPayoutCycleBadge`, `isPayoutConfigDueInPeriod` e UI de configuração | 🟢 / 🔴 |
| `pages/Payroll.tsx` | `1–80` (`81–1135` 🔴) | UI de folha de pagamento | 🟢 / 🔴 |
| `domain/tenantGoals/repository.ts` | `39–182` | `TenantGoalsRepositoryImpl` (`tenant_goals`) | 🟢 CONFIRMADO |
| `domain/goals/{goalsHelpers,staffGoalsRepository}.ts` | `1–196`, `1–105` | Parsing monetário/inteiro, `consolidateTeamGoals`, RBAC e CRUD `staff_goals` | 🟢 CONFIRMADO |
| `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository,types}.ts` | `1–181`, `1–179`, `1–67` | Hierarquia 3 níveis e avaliação não-cumulativa `ADR-052` | 🟢 CONFIRMADO |
| `pages/Goals.tsx` | `1–80` (`81–940` 🔴) | UI Central de Metas (abas Empresa, Equipe e Campanhas) | 🟢 / 🔴 |
| `supabase/migrations/{20261003163000,20261004040000,20261111161000,20261120053000,20261130140000}` | Integral | Schemas, constraints, RLS e RPCs de Payout (`ADR-030`/`047`) e Metas (`ADR-052`/F4) | 🟢 CONFIRMADO |
| `components/payroll/{BarberAdvanceModal,PendingAdvancesDrawer,PayoutReceiptModal}.tsx` & `ProductGoalTiersEditor.tsx` | *(Não inspecionados)* | Componentes visuais auxiliares de folha e editor de faixas | 🔴 LACUNA |
