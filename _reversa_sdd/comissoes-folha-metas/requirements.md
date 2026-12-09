# Requisitos — Módulo Comissões, Folha e Metas (`comissoes-folha-metas`)

> **Módulo:** 5 — `commissions-payroll-goals` (Módulo Pai — Unidade `13/36`)
> **Subunidades Filhas:** `calculo-comissoes-d7-d8/` · `ciclos-repasse-vales-metas/`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration inspecionados diretamente) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / ausente / pendente em PROD)

---

## 1. Visão Geral e Fronteiras Arquiteturais (`🟢 CONFIRMADO`)

O módulo **`comissoes-folha-metas`** governa três pilares contábeis e de incentivo da plataforma `SMG Barber`, mantendo **separação estrita de bounded contexts** definida pelos registros [`ADR-001`](../../docs/adr/ADR-001-Commission-vs-Settlement.md), [`ADR-002` retroativo](../adrs/002-commission-vs-settlement-separation.md), `ADR-030`, `ADR-047` e `ADR-052`:

1. **Motor Teórico de Comissões (`domain/commission/`, `shared/numbers/normalize.ts`, `application/commission.ts`, `src/modules/commissions/`):** responde *"quanto o profissional produziu teoricamente em serviços e produtos"* com base no valor **efetivamente recebido** (`FIX-001`) e divisão entre participantes compartilhados (`primary`, `assistant`, `co_executor`). Os arquivos canônicos `domain/commission/{calculate,participants,types}.ts` e `shared/numbers/normalize.ts` são **imutáveis em D8 (`Amendment-04`)** e validados contra o worker server-side via `npm run d8:verify`.
2. **Folha de Pagamento, Ciclos de Repasse e Vales (`domain/payout/`, `application/payout/payoutService.ts`, `pages/Payroll.tsx`):** apura o valor líquido a pagar ao profissional em **regime de caixa puro** (`comanda_payments.created_at`), reconciliado com o livro-razão (`commission_records`, regras `C1`/`C2`), com abatimento FIFO estrito de vales pendentes e ciclo de liquidação auditável (`draft → approved → paid`). Não se mistura com a comissão teórica nem com o rateio físico de caixa do Módulo 4 (`application/cashClosing/`).
3. **Central de Metas e Campanhas Motivacionais (`domain/tenantGoals/`, `domain/goals/`, `domain/productGoals/`, `pages/Goals.tsx`):** gerencia metas globais da unidade (`tenant_goals`), metas individuais da equipe produtiva (`staff_goals`) e campanhas com faixas progressivas **não-cumulativas** para venda de produtos (`product_goal_templates`, `staff_product_goals`, `evaluateProductGoalTiers` — `ADR-052`).

### 1.1 Controle de Acesso e Rotas (`_reversa_sdd/permissions.md:23,32-36,95`) (`🟢 CONFIRMADO`)

| Rota | Guards Aplicados | Acesso Gestor / SuperAdmin | Acesso Barbeiro | Acesso Recepcionista | Bloqueio Vertical (`estetica`) |
|---|---|---|---|---|---|
| `/commissions` | `ModuleRoute(commissions)` + `ManagerRoute` + `FeatureRoute` | ✅ Integral (se plano habilitar `commissions`) | ❌ Redireciona `/dashboard` | ❌ Redireciona `/dashboard` | ⛔ Bloqueado (`ModuleRoute`) |
| `/payroll` | `ProtectedRoute` + `ManagerRoute` | ✅ Integral | ❌ Redireciona `/dashboard` | ❌ Redireciona `/dashboard` | — |
| `/goals` | `ProtectedRoute` + filtro de domínio em `goalsHelpers.ts:144-196` | ✅ Abas `company`, `team` e `campaigns` | ✅ Somente própria meta ativa (`staffId`) e campanhas `barber`/`all` | ✅ Somente campanhas ativas `receptionist`/`all` (sem aba `company` nem metas individuais) | — |

> Permissões granulares em `role_permissions`: `team.view_own_commission` e `team.view_own_goals` vêm habilitadas nos presets `barber_basic` e `barber_experienced` (`_reversa_sdd/permissions.md:95`).

---

## 2. Responsabilidades do Módulo (`🟢 CONFIRMADO`)

| Camada | Artefatos Principais | Responsabilidade Primária |
|---|---|---|
| **Domínio Canônico D8 (Comissões)** | `shared/numbers/normalize.ts`, `domain/commission/{calculate,participants,types}.ts` | Normalizar percentuais, apurar `receivedValue` (`FIX-001`), classificar `zeroReason`, calcular estorno proporcional, determinar elegibilidade serviço vs produto (`ADR-047`) e inferir/deduplicar participantes compartilhados. |
| **Livro-Razão de Comissões** | `domain/commission/commissionRecordRepository.ts`, `20260820120000_create_commission_records.sql` | Persistir `commission_records` em modelo append-only com índices de idempotência e executar reversões seguras por `create_commission_reversal` (`pg_advisory_xact_lock` + `FOR UPDATE`). |
| **Aplicação & Extrato** | `application/commission.ts`, `src/modules/commissions/barberStatementService.ts`, `pages/Commissions.tsx` | Carregar produção por janela de atendimento/comanda, agrupar totais por profissional, gerar extrato individual com split de taxa de maquininha e exportar CSV. |
| **Domínio de Repasse (Payout)** | `domain/payout/{money,advanceDeduction,settlementStateMachine,settledCommission,types,payoutRepository}.ts` | Garantir aritmética em centavos (`roundCents`/`sumCents`), reconciliar livro-razão expurgando estornos (`C1`/`C2`), aplicar FIFO estrito em vales, impor FSM (`paid` terminal) e persistir configurações/vales/acertos. |
| **Serviço de Folha** | `application/payout/payoutService.ts`, `pages/Payroll.tsx` | Orquestrar `computeSettlement`, `generateDraft`, emissão/estorno de vales (`registerAdvance`/`reverseAdvance`), transições de liquidação, recibo discriminado (`getSettledPaymentItems`) e configuração de ciclos (`upsertConfig`). |
| **Domínio e Tela de Metas** | `domain/tenantGoals/repository.ts`, `domain/goals/{goalsHelpers,staffGoalsRepository}.ts`, `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository,types}.ts`, `pages/Goals.tsx` | Validar entradas monetárias/inteiras (`parseLocalizedCurrency`, `parseGoalInteger`), consolidar metas da equipe por período, aplicar matriz RBAC da Central de Metas e avaliar faixas progressivas não-cumulativas de produtos. |

---

## 3. Regras de Negócio (`RN-CFM-001` a `RN-CFM-014`) (`🟢 CONFIRMADO`)

- **`RN-CFM-001` — Normalização Unificada de Percentuais (Canônico D8):** `normalizePercentage` (`shared/numbers/normalize.ts:18-24`) converte valores `> 1` dividindo por `100` (ex.: `30 → 0.30`) e preserva valores `<= 1` já em forma decimal (ex.: `0.30 → 0.30`); valores não finitos (`NaN`, `Infinity`) retornam `0`.
- **`RN-CFM-002` — Comissão Efetivamente Recebida (`FIX-001`):** Em `resolveFinancialBase` (`domain/commission/calculate.ts:129-155`):
  - `grossValue = resolveCommissionBase(item).value * quantity` (prioridade `unit_price → price → amount/quantity → amount`, linhas `32-51`);
  - `discount = min(discountInput, grossValue)`;
  - `netValue = max(0, grossValue - discount)`;
  - `receivedValue = min(netValue, paidAmount)` (`paidAmount` default = `netValue` quando omitido).
  - Créditos do Club dos Chefes possuem `unit_price = 0` → `receivedValue = 0` → comissão igual a zero.
- **`RN-CFM-003` — Classificação Auditável de Comissão Zero:** `detectZeroReason` (`domain/commission/calculate.ts:65-87`) retorna `null` quando `paidAmount > 0`; quando `paidAmount <= 0`, avalia na ordem estrita: (1) `unitPrice === 0 && membershipCreditEffect` → `'clube_do_chefe'`; (2) `discount > 0 && discount >= grossValue && grossValue > 0` → `'desconto_integral'`; (3) `unitPrice === 0 && !membershipCreditEffect` → `'cortesia'`; (4) `grossValue > 0 && paidAmount === 0` → `'comanda_nao_paga'`; (5) fallback `'outro'`.
- **`RN-CFM-004` — Estorno Proporcional de Comissão:** `calculateCommissionReversal` (`domain/commission/calculate.ts:101-113`) calcula `proportion = min(1, reversedAmount / originalReceivedValue)` e `min(originalCommission * proportion, originalCommission)`, retornando `0` quando `originalReceivedValue <= 0` ou `reversedAmount <= 0`.
- **`RN-CFM-005` — Elegibilidade de Papel e Alíquota Serviço vs. Produto (`ADR-047`):** Em `domain/commission/calculate.ts:248-321`:
  - `barber` e `seller` são sempre elegíveis a comissão (`isCommissionEligible = true`, alíquota padrão `0.5` = `50%` via `getDefaultRateForRole`);
  - `manager` (default `0%`) só recebe comissão de serviço se `commission_rate > 0` (`isCommissionEligible`), e só recebe comissão de produto se `product_commission_rate > 0` (`isEligibleForCommissionItem`);
  - `getEffectiveItemRate` seleciona `staff.product_commission_rate` quando `isProductComandaItem(item)` é verdadeiro (`type/item_type === 'product'`, `product_id` presente, ou `product_name` sem `service_id`), e `staff.commission_rate` para serviços.
  - Em `calculateCommissionValue` (`222-237`), participantes com `affects_commission = false` recebem `0`; `payout_type = 'fixed'` usa `min(payout_value, receivedValue) * rate`, e `'percentage'` usa `receivedValue * normalizePercentage(payout_value) * rate`.
- **`RN-CFM-006` — Execução Compartilhada e Proteção na Inferência de `primary`:** Em `domain/commission/participants.ts:19-211`:
  - `isSharedExecution` é verdadeiro com mais de 1 participante ou 1 participante com `affects_commission = true` e `normalizePercentage(payout_value) < 1`;
  - Sem `rawParticipants` e havendo `item.staff_id || comanda.staff_id`, gera participante sintético `solo` `100%` `primary`;
  - Havendo `rawParticipants`, deduplica por `staff_id || professional_id` (priorizando `role === 'primary'`), remove profissionais não comissionáveis segundo `staffById` e `isCommissionEligible`, e se não houver `primary` comissionável infere um `primary` **somente** quando `remaining = 1 - totalPayout > 0.01` e sem jamais atribuir cota a terceiro aleatório se o profissional atribuído no item/comanda existir e for não-comissionável (`participants.ts:96-103, 183-195`).
- **`RN-CFM-007` — Imutabilidade dos Canônicos D8 (`Amendment-04`):** Nenhuma alteração pode ser aplicada em `domain/commission/{calculate,participants,types}.ts` ou `shared/numbers/normalize.ts` sem validação cruzada pelo script `npm run d8:verify` e suíte `tests/d8/` (`AGENTS.md`, `_reversa_sdd/code-analysis.md:299`).
- **`RN-CFM-008` — Identidade Canônica por `staff_id` (`ADR-030`):** Todo vínculo de configuração, vale, liquidação e registro contábil referencia exclusivamente `public.staff(id)` (`staffId`), nunca `profiles.id` (`domain/payout/types.ts:6-9`).
- **`RN-CFM-009` — Regime de Caixa Puro e Reconciliação Contábil `C1`/`C2` no Repasse:**
  - `PayoutService.computeSettlement` (`application/payout/payoutService.ts:8-11, 72-124`) apura pagamentos exclusivamente pela janela `comanda_payments.created_at` com offset fixo `-03:00` (`BARBEARIA_UTC_OFFSET`, linhas `419-427`), `reversed_at IS NULL` e comandas `status = 'paid'` (`payoutRepository.ts:604-637`), sem depender de `appointments.attended_at`;
  - `reconcileSettledCommissionsToPeriodRows` (`domain/payout/settledCommission.ts:67-148`) aplica: **(C1)** expurgo de registros `status = 'reversed'`, `record_type = 'reversal'` e seus originais referenciados por `original_record_id`; **(C2)** preservação integral de múltiplos itens do mesmo profissional na mesma comanda; débito negativo para reversões órfãs sem `original_record_id`; e fallback para `comanda_items` apenas quando a comanda paga não possui nenhum registro em `commission_records`.
- **`RN-CFM-010` — Aritmética Estrita em Centavos (`roundCents` / `sumCents`):** Em `domain/payout/money.ts:36-54` e `application/payout/payoutService.ts:89-105`, cada parcela individual de comissão passa por `roundCents` antes de `sumCents`, garantindo `grossCommission = max(0, computedGross)` e exatidão centavo a centavo com a constraint SQL `chk_net_payout_arithmetic` (`net_payout = gross_commission - advances_deducted + bonuses_added`).
- **`RN-CFM-011` — Consumo FIFO Estrito e Modelo Append-Only de Vales (`ADR-030`):**
  - Estado do vale é derivado, sem coluna `status` (`deriveAdvanceState`, `domain/payout/types.ts:51-57`): `reversed` (`reversedAt !== null`), `settled` (`settlementId !== null && reversedAt === null`), `pending` (ambos nulos);
  - `consumeAdvancesFifo` (`domain/payout/advanceDeduction.ts:38-77`) ordena por `issuedAt` crescente no cliente, ignora registros `<= 0`, consome integralmente enquanto `amount <= margin` (onde `margin` inicia em `roundCents(grossCommission + bonusesAdded)`), e **interrompe imediatamente** (`stopped = true`) no primeiro vale que exceder a margem restante — mantendo este e os subsequentes em `remainingAdvanceIds` (`pending`) para satisfazer `chk_advances_not_over_gross` sem fracionamento parcial. Somente `consumedAdvanceIds` podem ser vinculados via `link_advance_to_settlement`.
- **`RN-CFM-012` — Máquina de Estados da Liquidação (`SettlementStatus`):** Em `domain/payout/settlementStateMachine.ts:29-112` e `application/payout/payoutService.ts:251-333`:
  - Transições válidas: `draft → approve | markAsPaid | cancel`; `approved → markAsPaid | cancel`; `paid → []` (terminal e imutável); `cancelled → []` (terminal);
  - `markAsPaid` exige `paymentMethod` não vazio e carimba `paidAt` (`chk_paid_has_timestamp`); unicidade de acerto pago no período é imposta pelo índice parcial único `uq_settlement_paid_period`;
  - `cancel` exige `reason` não vazio, trata retentativa em registro já `cancelled` de forma idempotente **antes** de `assertTransition`, e delega à RPC atômica `cancel_payout_settlement` a mudança de status + desvinculação dos vales (`requiresUnlink = true` apenas para `draft`/`approved`, nunca para `paid`).
- **`RN-CFM-013` — Ciclos de Repasse e Bloqueio de Vales por Profissional:** `upsertConfig` (`application/payout/payoutService.ts:171-203`) e constraints DDL (`20261003163000:104-120`) exigem: `weekly`/`biweekly` → `payoutWeekday` inteiro `1..7` e `payoutMonthDay = null`; `monthly` → `payoutMonthDay` inteiro `1..31` e `payoutWeekday = null`; `daily` → ambos `null`. `registerAdvance` (`payoutService.ts:215-225`) exige `roundCents(amount) > 0` e bloqueia se `config.allowAdvances === false`.
- **`RN-CFM-014` — Hierarquia de Metas e Avaliação Progressiva Não-Cumulativa (`ADR-052`):**
  - `consolidateTeamGoals` (`domain/goals/goalsHelpers.ts:113-142`) soma exclusivamente registros `active = true` de colaboradores pertencentes a `productiveStaffIds` e no mesmo `period_type` (`weekly` ou `monthly`, nunca misturando períodos);
  - `resolveEffectiveProductGoal` (`domain/productGoals/evaluateProductGoalTiers.ts:128-181`) resolve na precedência: (1) `staff_product_goals` ativo com `customTiers.length > 0` (`source: 'individual'`); (2) `staff_product_goals` ativo vinculado a `templateId` ativo com fallback de `baseGoalAmount` do template (`source: 'template_override'`); (3) primeiro template ativo do cargo (`barber`/`receptionist`) ou `'all'` (`source: 'role_template'`);
  - `evaluateProductGoalTiers` (`evaluateProductGoalTiers.ts:28-113`) converte limiares `'amount_brl'` ou `'goal_percent'` (`(baseGoalAmount * thresholdValue) / 100`), ordena crescente, seleciona **somente a maior faixa** com `soldAmount >= effectiveThresholdBrl` (não-cumulativa) e calcula `bonusAmount` em `fixed_brl` ou percentual sobre `soldAmount` (`'total_sold'`) ou `effectiveThresholdBrl` (`'tier_target'`).

---

## 4. Requisitos Funcionais (`RF-CFM-001` a `RF-CFM-012`) (`🟢 CONFIRMADO`)

| ID | Descrição | Origem Principal | Confiança |
|---|---|---|---|
| **RF-CFM-001** | Calcular comissão teórica por item considerando quantidade, desconto, valor efetivamente pago (`receivedValue`), elegibilidade por cargo/tipo (serviço vs. produto) e detecção de motivo zero (`zeroReason`). | `domain/commission/calculate.ts:65-321` | 🟢 CONFIRMADO |
| **RF-CFM-002** | Suportar execução compartilhada (`primary`, `assistant`, `co_executor`) com rateio percentual ou fixo, deduplicação por `staff_id`, exclusão de não comissionáveis e reparo seguro de registros legados sem `primary`. | `domain/commission/participants.ts:19-229` | 🟢 CONFIRMADO |
| **RF-CFM-003** | Persistir livro-razão append-only em `commission_records` com chave única `(tenant_id, idempotency_key)`, consulta diária/por comandas e estorno transacional seguro via RPC `create_commission_reversal`. | `domain/commission/commissionRecordRepository.ts:28-245`, `20260820120000:22-234` | 🟢 CONFIRMADO |
| **RF-CFM-004** | Exibir dashboard gerencial de comissões (`/commissions`) agrupado por profissional (`Confirmadas`, `Pendentes`, `Canceladas`), com modal de auditoria detalhada e exportação CSV em `;` com BOM UTF-8. | `pages/Commissions.tsx:1-1295`, `application/commission.ts:232-593` | 🟢 CONFIRMADO |
| **RF-CFM-005** | Gerar extrato individual de comissões do profissional (`BarberStatement`) conciliando agendamentos, comandas, itens atribuídos, registros do livro-razão e política de desconto de taxa de cartão (`cardFeeSplitEngine`). | `src/modules/commissions/barberStatementService.ts:54-457` | 🟢 CONFIRMADO |
| **RF-CFM-006** | Calcular pré-visualização e emitir rascunho de acerto periódico (`computeSettlement` / `generateDraft`) em regime de caixa (`comanda_payments`), proibindo emissão com comissão bruta e bônus simultaneamente `<= 0`. | `application/payout/payoutService.ts:72-160` | 🟢 CONFIRMADO |
| **RF-CFM-007** | Operar máquina de estados do acerto em `/payroll`: aprovar (`draft → approved`), liquidar pagamento com método e timestamp (`approved/draft → paid`), e cancelar atomicamente com desvinculação de vales (`cancel_payout_settlement`). | `application/payout/payoutService.ts:251-333`, `domain/payout/settlementStateMachine.ts:29-112` | 🟢 CONFIRMADO |
| **RF-CFM-008** | Registrar vales/adiantamentos (`register_barber_advance`) espelhando saída financeira atomicamente, estornar vales (`reverse_barber_advance`) mediante motivo obrigatório e listar pendências por profissional ou período. | `application/payout/payoutService.ts:207-244`, `domain/payout/payoutRepository.ts:270-405` | 🟢 CONFIRMADO |
| **RF-CFM-009** | Parametrizar ciclo de repasse 1:1 por profissional (`daily`, `weekly`, `biweekly`, `monthly`) e flag `allow_advances` em `barber_payout_configs`. | `application/payout/payoutService.ts:164-203`, `20261003163000:100-148` | 🟢 CONFIRMADO |
| **RF-CFM-010** | Gerar recibo discriminado dos itens liquidados (`getSettledPaymentItems` / `PayoutReceiptModal`) combinando livro-razão, fallback de itens, nomes de cliente e dados de compartilhamento. | `application/payout/payoutService.ts:372-390`, `domain/payout/payoutRepository.ts:675-834` | 🟢 CONFIRMADO |
| **RF-CFM-011** | Gerenciar metas globais da unidade (`tenant_goals`) e metas individuais semanais/mensais da equipe produtiva (`staff_goals`), com consolidação somada e controle de visibilidade por papel em `/goals`. | `domain/tenantGoals/repository.ts:61-180`, `domain/goals/{goalsHelpers,staffGoalsRepository}.ts`, `pages/Goals.tsx` | 🟢 CONFIRMADO |
| **RF-CFM-012** | Criar, editar e excluir campanhas/modelos de metas de produtos com múltiplas faixas (`product_goal_templates`) e sobrescritas individuais (`staff_product_goals`), avaliando faixa atingida e bônus (`evaluateProductGoalTiers`). | `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository}.ts`, `pages/Goals.tsx` | 🟢 CONFIRMADO |

---

## 5. Requisitos Não Funcionais (`RNF-CFM-001` a `RNF-CFM-008`) (`🟢 CONFIRMADO`)

| ID | Categoria | Especificação | Evidência |
|---|---|---|---|
| **RNF-CFM-001** | Isolamento Multi-Tenant | Toda query em `staff`, `commission_records`, `barber_payout_*`, `barber_advances` e `*_goals` deve filtrar explicitamente `tenant_id`, pois `public.staff` possui RLS permissiva `USING (true)`. | `domain/payout/payoutRepository.ts:8-10, 418-426` |
| **RNF-CFM-002** | Integridade D8 | Canônicos `domain/commission/{calculate,participants,types}.ts` e `shared/numbers/normalize.ts` exigem equivalência comprovada contra o worker Edge via `npm run d8:verify`. | `AGENTS.md`, `tests/d8/equivalence.test.ts` |
| **RNF-CFM-003** | Consistência Bancária SQL | Persistência em `NUMERIC(12,2)` obriga `roundCents` por parcela + `sumCents` para honrar `chk_net_payout_arithmetic` e `chk_advances_not_over_gross`. | `domain/payout/money.ts:7-11, 36-54` |
| **RNF-CFM-004** | Degradação Graciosa de Schema | Repositórios de repasse (`isTableMissingError`), `tenantGoalsRepository` (`isMissingExtendedColumnsError`) e `staffGoalsRepository` (`isMissingTableError`) toleram `42P01`/`42703`/`PGRST204`/`PGRST205` quando migrations ainda não foram aplicadas. | `payoutRepository.ts:125-158`, `tenantGoals/repository.ts:39-49`, `staffGoalsRepository.ts:16-21` |
| **RNF-CFM-005** | Concorrência e Idempotência | `create_commission_reversal` utiliza lock transacional; `uq_settlement_paid_period` impede dupla liquidação paga no mesmo período; `register_barber_advance` e `commission_records` suportam `idempotency_key`; `cancelSettlement` é idempotente em `cancelled`. | `20260820120000:70-71,111`, `payoutService.ts:261-263, 306-321` |
| **RNF-CFM-006** | Timezone Canônico | Consultas de janela em `PayoutService` (`startOfDayIso`/`endOfDayIso`) e `barberStatementService` (`79-81`) ancoram em `-03:00` (`America/Sao_Paulo`, sem horário de verão). | `payoutService.ts:415-427`, `barberStatementService.ts:79-81` |
| **RNF-CFM-007** | Segurança de RPCs | `current_is_manager_from_auth_uid(p_tenant_id)` é `SECURITY DEFINER SET search_path = public` com escopo de tenant via `user_tenants` + fallback restrito ao tenant canônico (`ADR-021`). | `20261003163000_adr030_payout_and_advances_schema.sql:62-95` |
| **RNF-CFM-008** | Desacoplamento de Domínio | Arquivos em `domain/` e `application/` possuem zero acoplamento com React, UI, `toast` ou navegação (`navigate`). | `application/commission.ts:10-20`, `payoutService.ts:17-19` |

---

## 6. Divergências, Defeitos e Lacunas Identificadas no Código (`ACH-CFM-001` a `ACH-CFM-010`)

| ID | Severidade | Achado Concreto e Evidência | Confiança |
|---|---|---|---|
| **ACH-CFM-001** | **CRÍTICA** | `CommissionApplicationServiceImpl.loadCommissionLines` (`application/commission.ts:250, 323`) declara `staffById: Record<string, StaffMember>` (objeto JS) e o passa via `staffById as any` para `normalizeCommissionParticipants` (`domain/commission/participants.ts:146, 172`), que exige `Map` e invoca `staffById.get(sid)` — gerando **`TypeError: staffById.get is not a function`** em runtime sempre que houver `rawParticipants.length > 0`. | 🟢 CONFIRMADO |
| **ACH-CFM-002** | **ALTA** | `application/commission.ts:289` aplica `.filter(isServiceItem)` (`domain/comanda/labels.ts:80-85`), descartando todos os produtos antes do cálculo; logo, os ramos `isProductComandaItem` e `isManagerProductOnly` (`application/commission.ts:346-350, 378`) são código morto. Além disso, `pages/Commissions.tsx` (1.295 linhas) não utiliza `commissionApplicationService`, replicando pipeline paralelo próprio na UI. | 🟢 CONFIRMADO |
| **ACH-CFM-003** | **ALTA** | Em `application/commission.ts`: (a) aplica `comanda.discount` e `comanda.paid_amount` integrais por item em vez de rateio proporcional (`361-368`), inflacionando base em comandas multi-item e ignorando pagamentos parciais de comandas `open`/`blocked`; (b) `groupByProfessional` acumula `line.itemValue` unitário sem multiplicar por `line.quantity` (`461-469`); (c) `exportToCsv` duplica `line.itemValue` como `Valor Unitário` e `Valor Item` (`552-553`) e interpola `"${cell}"` sem escapar aspas internas (`572`). | 🟢 CONFIRMADO |
| **ACH-CFM-004** | **MÉDIA** | `resolveFinancialBase` (`domain/commission/calculate.ts:141-143`) só invoca `detectZeroReason` quando `receivedValue <= 0 && grossValue > 0` e envia `membershipCreditEffect = false` fixo. Quando um item usa crédito do Club dos Chefes (`unit_price = 0` → `grossValue = 0`), retorna `zeroReason: null` em vez de `'clube_do_chefe'` (qualquer correção exige revisão D8 + `npm run d8:verify`). | 🟢 CONFIRMADO |
| **ACH-CFM-005** | **ALTA** | `PayoutRepository.createSettlementDraft` (`domain/payout/payoutRepository.ts:453-454`) calcula `net_payout: input.grossCommission - input.advancesDeducted + input.bonusesAdded` em ponto flutuante sem `roundCents()`, podendo violar `chk_net_payout_arithmetic` por resíduo IEEE-754. | 🟢 CONFIRMADO |
| **ACH-CFM-006** | **ALTA** | `PayoutService.generateDraft` (`application/payout/payoutService.ts:141-157`) grava `barber_payout_settlements` com `advancesDeducted` já subtraído e depois executa loop sequencial de `linkAdvanceToSettlement` no cliente. Falha de rede ou RPC no meio do loop deixa o acerto persistido com `advances_deducted > 0` e parte dos vales ainda em `pending` (risco de dupla dedução no próximo ciclo). | 🟢 CONFIRMADO |
| **ACH-CFM-007** | **ALTA** | Inconsistência de contrato de alíquotas entre `PayoutRepository.listActiveProfessionals` (`domain/payout/payoutRepository.ts:434-435`, onde `commissionRate` sai cru em percentual e `productCommissionRate` sai normalizado em fração `0..1`) e `normalizeRate` local em `application/payout/payoutService.ts:404-407` (que usa `Math.min(rate, 1)` em vez de `normalizePercentage` — convertendo percentual `50` para `1.0` = `100%` caso o chamador não normalize antes). | 🟢 CONFIRMADO |
| **ACH-CFM-008** | **CRÍTICA** | Dois bugs em `PayoutRepository`: (a) `listSettledPaymentsInPeriod` (`payoutRepository.ts:654-662`) no fallback para `comanda_items` filtra apenas `.eq('staff_id', staffId)`, ignorando itens sem `item.staff_id` vinculados a `comandas.staff_id` ou compartilhados; (b) `listSettledPaymentItems` (`748-756`) consulta `service_execution_participants` **sem filtro `.eq('tenant_id', tenantId)`** e seleciona colunas inexistentes (`percentage_share`, `split_ratio` no lugar de `payout_type`, `payout_value`), silenciando o erro PostgREST no `catch` e zerando a detecção de compartilhamento no recibo. | 🟢 CONFIRMADO |
| **ACH-CFM-009** | **ALTA** | Em `src/modules/commissions/barberStatementService.ts`: (a) `paymentsByComandaId.set(p.comanda_id, p)` (`267`) sobrescreve pagamentos anteriores em comandas split; (b) `resolveItemCardFee` (`277-289`) aplica alíquotas hardcoded (`2.89%` crédito, `1.25%` débito, `2.0%` genérico) sem ler taxas reais/terminal e classifica comanda paga sem `comanda_payments` como `'Cartão'` (`2.0%`); (c) consulta `service_execution_participants` (`143-165`), descarta `payout_value`/`role`, depois exclui o assistente no filtro `relevantItems` (`335-340`, que só testa `it.staff_id` / `comanda.staff_id` / `appt.staff_id`), e compara `productCommissionPercentage === 0` (`389`) ignorando `commission_records` legítimos quando o parâmetro não for informado. | 🟢 CONFIRMADO |
| **ACH-CFM-010** | **MÉDIA / LACUNA** | (a) `CommissionRecordRepository.calculateDailyNet` (`domain/commission/commissionRecordRepository.ts:186-187`) consulta `${date}T00:00:00`..`T23:59:59` sem offset `-03:00`; (b) `20260820120000_create_commission_records.sql:103-108` criou `commission_records_tenant_isolation` como `FOR ALL` (permitindo `UPDATE`/`DELETE` diretos via cliente REST apesar do comentário `Append-only` nas linhas 5 e 6 do repository). **🔴 LACUNA:** confirmar nas migrations `20261020083000` (`C1`), `20261020093000` (`C2`) e hardened migrations de PROD se a policy foi substituída por `SELECT`/`INSERT` apenas e se as migrations C1/C2/ADR-030 já foram integralmente aplicadas em produção. | 🟢 CONFIRMADO / 🔴 LACUNA |

---

## 7. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Comissões Teóricas, Folha de Repasses e Central de Metas

  Cenário 1: Cálculo teórico com base recebida (FIX-001) e crédito do Club dos Chefes
    Dado um item de serviço com unit_price = 100.00, quantity = 1 e discount = 20.00
    Quando a comanda recebe pagamento efetivo de 50.00 (pagamento parcial)
    Entao resolveFinancialBase retorna grossValue = 100.00, netValue = 80.00 e receivedValue = 50.00
    E se um serviço de assinatura for lançado com unit_price = 0 e membershipCreditEffect = true
    Entao detectZeroReason retorna "clube_do_chefe" e a comissão do profissional e 0.00

  Cenário 2: Elegibilidade e alíquotas diferenciadas de gestor para serviço e produto (ADR-047)
    Dado um colaborador com role = "manager", commission_rate = 0 e product_commission_rate = 10
    Quando avaliamos sua elegibilidade em um item de serviço e em um item com product_id
    Entao isEligibleForCommissionItem retorna false para o serviço (taxa 0)
    E retorna true para o produto com getEffectiveItemRate igual a 0.10

  Cenário 3: Apuração de repasse em regime de caixa com reconciliação C1/C2 e vales FIFO (ADR-030)
    Dado pagamentos não estornados em comanda_payments.created_at na janela -03:00 de comandas "paid"
    E dois registros de comissão ativos (C2) e um par comissão+reversão (C1) para o mesmo staff_id
    E dois vales pendentes emitidos em ordem cronológica de R$ 120.00 e R$ 150.00 para margem de R$ 200.00
    Quando PayoutService.computeSettlement executa
    Entao apenas os dois registros ativos entram no grossCommission via roundCents + sumCents
    E consumeAdvancesFifo consome integralmente o vale de R$ 120.00 e interrompe antes do vale de R$ 150.00 (stopped = true)
    E netPayout e exatamente igual a roundCents(grossCommission - 120.00 + bonusesAdded)

  Cenário 4: Máquina de estados de liquidação com paid terminal e cancelamento atômico
    Dado um acerto em status "approved" vinculado a dois vales em barber_advances
    Quando o gestor aciona cancelSettlement informando motivo válido
    Entao a RPC cancel_payout_settlement altera o status para "cancelled" e desvincula ambos os vales para "pending" na mesma transação
    E se outro acerto já estiver em status "paid"
    Entao SettlementTransitionError recusa a transição "cancel" tanto no domínio quanto na RPC

  Cenário 5: Avaliação progressiva não-cumulativa de meta de produtos (ADR-052)
    Dado uma meta base de produtos de R$ 1000.00 com Faixa 1 em 80% (bônus fixo R$ 50.00) e Faixa 2 em 120% (bônus 5% sobre total_sold)
    Quando o vendedor acumula soldAmount = R$ 1300.00
    Entao evaluateProductGoalTiers seleciona somente achievedTier = Faixa 2 (limiar R$ 1200.00)
    E bonusAmount e calculado exclusivamente como 65.00 sem somar o bônus da Faixa 1

  Cenário 6: Visibilidade RBAC na Central de Metas (/goals)
    Dado um usuário autenticado com accessRole = "barber" e staffId vinculado
    Quando ele acessa a Central de Metas
    Entao canViewCompanyGoals retorna false ocultando a aba Empresa
    E filterVisibleStaffGoalsForUser retorna apenas a própria meta ativa do barbeiro
    E filterVisibleCampaignsForUser exibe somente campanhas ativas com targetRole "barber" ou "all"
```

---

## 8. Prioridade (`MoSCoW`)

| Prioridade | Escopo |
|---|---|
| **Must Have** | Preservação integral dos canônicos D8 (`npm run d8:verify`); correção crítica de `staffById` `Map` (`ACH-CFM-001`) e filtro/tenant de `PayoutRepository` (`ACH-CFM-008`); aritmética exata `roundCents` no `createSettlementDraft` (`ACH-CFM-005`); unicidade e terminalidade de `paid` (`SettlementStatus`); atomicidade no vínculo/cancelamento de vales (`ACH-CFM-006`). |
| **Should Have** | Convergência entre `pages/Commissions.tsx` e `CommissionApplicationServiceImpl` eliminando código morto de produtos (`ACH-CFM-002`) e corrigindo rateio proporcional de desconto/pagamento e CSV (`ACH-CFM-003`); padronização de `normalizePercentage` no `PayoutService` (`ACH-CFM-007`); uso de taxas reais e participantes no `barberStatementService.ts` (`ACH-CFM-009`). |
| **Could Have** | Alinhamento de timezone `-03:00` em `calculateDailyNet` (`ACH-CFM-010`); refinamento de `zeroReason: 'clube_do_chefe'` quando `unit_price = 0` sob revisão D8 (`ACH-CFM-004`). |
| **Won't Have (sem ADR/PO)** | Unificação de `domain/payout/money.ts` com `application/cashClosing/summary.ts` (dívida explícita em `money.ts:13-17`); parcelamento parcial de vales (exigiria novo schema sem suporte atual); estorno de acerto já `paid` (`ADR-030` — exige evento financeiro próprio). |

---

## 9. Rastreabilidade de Código (`🟢 CONFIRMADO`)

| Arquivo / Símbolo | Linhas Principais | Papel no Módulo | Subunidade Responsável | Confiança |
|---|---|---|---|---|
| `shared/numbers/normalize.ts` (`normalizePercentage`) | `18–42` | Normalizador canônico D8 | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `domain/commission/calculate.ts` | `32–321` | Motor teórico D8 (`FIX-001`, elegibilidade, `ADR-047`) | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `domain/commission/participants.ts` | `19–229` | Execução compartilhada e inferência de `primary` | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `domain/commission/types.ts` | `8–159` | Contratos `ZeroCommissionReason`, `FinancialBase*`, `ParticipantRow` | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `domain/commission/commissionRecordRepository.ts` | `19–248` | Livro-razão append-only e reversão RPC | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `application/commission.ts` (`CommissionApplicationServiceImpl`) | `226–596` | Orquestração 4 fases, agrupamento e CSV | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `src/modules/commissions/barberStatementService.ts` | `54–457` | Extrato individual + split taxa de cartão | `calculo-comissoes-d7-d8` | 🟢 CONFIRMADO |
| `pages/Commissions.tsx` | `1–1295` (`1–80` lidas; pipeline completo 🔴 LACUNA) | UI gerencial e exportação paralela | `calculo-comissoes-d7-d8` | 🟢 / 🔴 |
| `domain/payout/money.ts` | `36–54` | `roundCents` / `sumCents` (`chk_net_payout_arithmetic`) | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/payout/advanceDeduction.ts` | `38–77` | Consumo FIFO estrito de vales | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/payout/settledCommission.ts` | `67–148` | Reconciliação contábil `C1` / `C2` | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/payout/settlementStateMachine.ts` | `23–112` | FSM `draft/approved/paid/cancelled` | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/payout/types.ts` | `12–171` | Tipos de ciclo, vale (`deriveAdvanceState`) e acerto | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/payout/payoutRepository.ts` | `125–871` | Persistência, queries em regime de caixa e RPCs `ADR-030` | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `application/payout/payoutService.ts` | `64–427` | Motor de cálculo, emissão, ciclo e vales | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `pages/Payroll.tsx` | `1–1135` (`1–80` lidas; corpo completo 🔴 LACUNA) | UI de folha, recibo e modais de vale/ciclo | `ciclos-repasse-vales-metas` | 🟢 / 🔴 |
| `domain/tenantGoals/repository.ts` | `56–182` | Metas globais da unidade (`tenant_goals`) | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/goals/{goalsHelpers,staffGoalsRepository}.ts` | `1–196`, `1–105` | Parsing, consolidação e RBAC da equipe (`staff_goals`) | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `domain/productGoals/{evaluateProductGoalTiers,productGoalsRepository,types}.ts` | `1–181`, `1–179`, `1–67` | Campanhas e avaliação progressiva não-cumulativa (`ADR-052`) | `ciclos-repasse-vales-metas` | 🟢 CONFIRMADO |
| `pages/Goals.tsx` | `1–940` (`1–80` lidas; abas completas 🔴 LACUNA) | UI da Central de Metas | `ciclos-repasse-vales-metas` | 🟢 / 🔴 |
| `supabase/migrations/20260820120000_create_commission_records.sql` | `1–234` (`1–160` lidas) | DDL e RPC `create_commission_reversal` | `calculo-comissoes-d7-d8` | 🟢 / 🔴 |
| `supabase/migrations/20261003163000_adr030_payout_and_advances_schema.sql` | `1–557` (`1–160` lidas; DDL restante 🔴 LACUNA) | DDL `barber_payout_*`, `barber_advances` e helper `current_is_manager_from_auth_uid` | `ciclos-repasse-vales-metas` | 🟢 / 🔴 |
