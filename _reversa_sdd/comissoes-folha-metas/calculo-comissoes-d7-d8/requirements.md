# Requisitos — Cálculo de Comissões Teóricas e Ledger D7/D8 (`calculo-comissoes-d7-d8`)

> **Subunidade:** `14/36` · **Módulo Pai:** `comissoes-folha-metas`
> **Gerado por:** Reversa Writer (`v1.1.0`) · **Nível:** `completo` · **Data:** `2026-12-05`
> **Escala de Confiança:** `🟢 CONFIRMADO` (código/migration lidos) · `🟡 INFERIDO` (derivado com evidência parcial) · `🔴 LACUNA` (não inspecionado / pendente em PROD)

---

## 1. Visão Geral e Propósito (`🟢 CONFIRMADO`)

Esta subunidade especifica integralmente o **motor teórico de comissões (`D7`/`D8`)**, o **livro-razão contábil append-only (`commission_records`, `C1`/`C2`)**, os **handlers assíncronos de outbox/Edge Worker (`worker-dispatcher`)**, o **painel gerencial (`pages/Commissions.tsx` / `application/commission.ts`)** e o **extrato individual do profissional com split de taxa de cartão (`barberStatementService.ts` + `cardFeeSplitEngine.ts`)**.

Seguindo o [`ADR-002` retroativo](../../adrs/002-commission-vs-settlement-separation.md) e o `ADR-016` (`Amendments 01–04`), a lógica matemática pura reside em fonte única neutra (`domain/commission/{calculate,participants,types}.ts` e `shared/numbers/normalize.ts`), espelhada como artefato verificado por hash no worker Edge (`supabase/functions/worker-dispatcher/`) e validada pelo gate `npm run d8:verify` e pela suíte `tests/d8/equivalence.test.ts`.

---

## 2. Regras de Negócio (`RN-CCD-001` a `RN-CCD-013`) (`🟢 CONFIRMADO`)

- **`RN-CCD-001` — Normalização Canônica D8 (`shared/numbers/normalize.ts:18-42`):**
  - `normalizePercentage` (e os aliases `normalizeRate`, `normalizeParticipantPercentage`, `normalizePercentageValue`) converte valores `> 1` dividindo por `100` (`30 → 0.30`) e mantém valores `<= 1` (`0.30 → 0.30`); `NaN`, `Infinity` ou `null`/`undefined` resultam em `0`.
- **`RN-CCD-002` — Base Bruta e Valor Efetivamente Recebido (`FIX-001`, `domain/commission/calculate.ts:32-51, 129-155`):**
  - `resolveCommissionBase(item)` resolve o valor unitário bruto na ordem `unit_price → price → amount/quantity → amount → 0`;
  - `resolveFinancialBase(input)` apura:
    - `grossValue = resolveCommissionBase(item).value * quantity`
    - `itemDiscount = min(discount, grossValue)`
    - `netValue = max(0, grossValue - itemDiscount)`
    - `effectivePaid = paidAmount !== undefined ? max(0, paidAmount) : netValue`
    - `receivedValue = min(netValue, effectivePaid)`
- **`RN-CCD-003` — Taxonomia de Comissão Zero (`domain/commission/calculate.ts:65-87`, `types.ts:15-22`):**
  - `detectZeroReason` retorna `null` se `paidAmount > 0`; para `paidAmount <= 0`, classifica na ordem estrita:
    1. `unitPrice === 0 && membershipCreditEffect === true` → `'clube_do_chefe'`
    2. `discount > 0 && discount >= grossValue && grossValue > 0` → `'desconto_integral'`
    3. `unitPrice === 0 && !membershipCreditEffect` → `'cortesia'`
    4. `grossValue > 0 && paidAmount === 0` → `'comanda_nao_paga'`
    5. Demais casos → `'outro'`.
- **`RN-CCD-004` — Elegibilidade Serviço vs. Produto (`ADR-047`, `calculate.ts:248-321` & `src/lib/staff/roles.ts:55-103`):**
  - `barber` e `seller` são sempre elegíveis (`getDefaultRateForRole = 0.5` em `calculate.ts:319` / `50` em `roles.ts:102`);
  - `manager` (default `0`) recebe serviço somente se `commission_rate > 0` e produto somente se `product_commission_rate > 0`; `receptionist` e outros retornam `false` (`0`);
  - `isProductComandaItem(item)` classifica como produto quando `type/item_type === 'product'`, `product_id` está preenchido, ou `product_name` existe sem `service_id`;
  - `getEffectiveItemRate(staff, item)` usa `product_commission_rate` em produtos e `commission_rate` em serviços.
- **`RN-CCD-005` — Execução Compartilhada e Inferência Segura (`domain/commission/participants.ts:19-229`):**
  - `isSharedExecution` é verdadeiro para `participants.length > 1` ou participante único com `affects_commission === true` e `normalizePercentage(payout_value) < 1`;
  - Sem `rawParticipants`, cria `buildSoloParticipant` (`100%`, `role: 'primary'`) usando `item.staff_id || comanda.staff_id`;
  - Com `rawParticipants`, `normalizeCommissionParticipants` deduplica por `staff_id || professional_id` (dando precedência a `role === 'primary'`), remove staffs não comissionáveis segundo `isCommissionEligible`, e só invoca `buildInferredPrimaryParticipant` quando não há `primary` comissionável e `remaining = 1 - totalPayout > 0.01`;
  - Se `fallbackStaffId` existir e **não** for comissionável (ex.: gestor com taxa `0%`), é **proibido** atribuir a quota restante a terceiro aleatório (`participants.ts:96-103, 183-195`).
- **`RN-CCD-006` — Fórmula por Participante e Formatação (`calculate.ts:222-237`, `format.ts:18-52`):**
  - Se `!participant.affects_commission`, comissão é `0`;
  - `payout_type === 'fixed'`: `min(participant.payout_value, receivedValue) * normalizePercentage(commissionRate)`;
  - `payout_type === 'percentage'`: `receivedValue * normalizePercentage(participant.payout_value) * normalizePercentage(commissionRate)`;
  - `formatParticipantPayout` e `formatRatePercent` exibem valor em `BRL` (quando fixo) ou inteiro percentual arredondado.
- **`RN-CCD-007` — Regra de PO para Fonte de Verdade no Outbox (`createCommissionRecordHandler.ts:9-10`):**
  - `CheckoutCompleted.staffId` **nunca** deve ser usado diretamente como verdade contábil; o worker e o handler sempre resolvem os beneficiários a partir de `comanda_items → service_execution_participants`.
- **`RN-CCD-008` — Resolução de `paidAmount` por Presença de Campo (`TD-001 B3.4-H`, `createCommissionRecordHandler.ts:162-169`):**
  - Avalia `paid_amount → amount_paid → total` verificando `!== undefined && !== null` (nunca por falsy/truthy), garantindo que ausência de coluna no payload não seja interpretada como pagamento zero.
- **`RN-CCD-009` — Ciclo de Reabertura `C1` (`ADR-033`) e Granularidade por Item `C2` (`ADR-034`):**
  - **`C1` (`20261020083000:14-182`):** `create_commission_reversal` serializa estornos com `pg_advisory_xact_lock` por `(tenant_id, original_record_id)` + `SELECT ... FOR UPDATE`, verifica idempotência via `(tenant_id, idempotency_key)`, valida `ABS(v_total_reversed + p_commission_value) <= ABS(v_original.commission_value)`, grava registro `record_type = 'reversal'` e, quando a reversão acumulada atinge `>= 100%` da comissão original, atualiza o registro original para `status = 'reversed'` (liberando novo fechamento ativo após reabertura da comanda);
  - **`C2` (`20261020093000:13-46`):** substitui o índice único parcial para `(tenant_id, staff_id, comanda_id, comanda_item_id) WHERE record_type = 'commission' AND status = 'active'` (permitindo vários serviços/produtos do mesmo barbeiro na mesma comanda) e parametriza `exists_commission_record(..., p_comanda_item_id UUID DEFAULT NULL)`.
  - Chave de idempotência por item/profissional: `${baseIdem}_${staffId}_${item.id}` (`createCommissionRecordHandler.ts:308`, `worker-dispatcher/calculate.ts:237`).
- **`RN-CCD-010` — Estorno Proporcional (`FIX-001 R7`, `calculate.ts:101-113`, `reverseCommissionHandler.ts:150-154`):**
  - `calculateCommissionReversal(originalCommission, reversedAmount, originalReceivedValue)` aplica `proportion = min(1, reversedAmount / originalReceivedValue)` e limita o estorno a `originalCommission`; `reverseCommissionHandler` calcula proporcionalmente sobre `effectiveTotalReceived`.
- **`RN-CCD-011` — Fronteira de Execução e Equivalência D8 (`worker-dispatcher/index.ts:1-278`, `tests/d8/equivalence.test.ts:1-242`):**
  - `worker-dispatcher` autentica o scheduler por header `x-worker-secret` com `timingSafeEqual` contra `WORKER_DISPATCH_SECRET`, cunha JWT efêmero com `EDGE_JWT_SECRET` para a role NOLOGIN `worker_dispatcher` e opera estritamente via RPCs autorizadas (zero `service_role` no data path);
  - Por ciclo processa até `MAX_TARGETS_PER_CYCLE = 25` itens após executar `recover_stale_processing`, gravando ao final `upsert_worker_heartbeat`.
- **`RN-CCD-012` — Motor de Split de Taxa de Maquininha (`domain/paymentTerminal/cardFeeSplitEngine.ts:49-160`):**
  - `resolveCardFeePolicyForStaff` resolve `'gross' | 'split' | 'deducted'` nesta precedência: `staffPolicy > tenantDefaultPolicy > 'gross'`;
  - Quando `feeAmount <= 0` ou política `'gross'`: `barberFeeDeduction = 0`, `shopFeeAbsorption = feeAmount`, `isFeeExempt = true` com selo `'Isento de taxa administrativa da máquina'` e cálculo de `exemptValue = roundCents(feeAmount * commissionRate / 100)`;
  - Política `'split'`: `barberFeeDeduction = roundCents(feeAmount * commissionRate / 100)` e `shopFeeAbsorption = roundCents(feeAmount - barberFeeDeduction)`;
  - Política `'deducted'`: `barberFeeDeduction = roundCents(min(baseCommission, feeAmount))` e `netCommission = roundCents(max(0, baseCommission - barberFeeDeduction))`.
- **`RN-CCD-013` — Derivação de Status de Comissão para Exibição (`shared/status/commission.ts:24-39`):**
  - `'paid' → 'confirmed' / 'Pago'`; `'cancelled' → 'cancelled' / 'Cancelado'`; `isFiado → 'fiado' / 'Fiado Pendente'`; demais → `'pending' / 'Pendente'`.

---

## 3. Requisitos Funcionais (`RF-CCD-001` a `RF-CCD-010`) (`🟢 CONFIRMADO`)

| ID | Descrição | Evidência | Confiança |
|---|---|---|---|
| **RF-CCD-001** | Calcular base financeira, comissão teórica por item/participante (`fixed` ou `percentage`), alíquota diferenciada produto vs. serviço e motivo de comissão zero. | `domain/commission/calculate.ts:32-321` | 🟢 CONFIRMADO |
| **RF-CCD-002** | Normalizar execução compartilhada (`primary`, `assistant`, `co_executor`), deduplicar por `staff_id`, filtrar não comissionáveis e inferir `primary` legado sem promoção indevida. | `domain/commission/participants.ts:19-229` | 🟢 CONFIRMADO |
| **RF-CCD-003** | Carregar produção por janela de atendimento (`appointment_start` → `comanda_closed_at` → `comanda_created_at`), agrupar por profissional e exportar CSV (`;`, BOM UTF-8). | `application/commission.ts:196-594`, `pages/Commissions.tsx` | 🟢 CONFIRMADO |
| **RF-CCD-004** | Processar eventos `CheckoutCompleted` e `CheckoutReverted` no outbox (handler in-process D7 e Edge worker D8 `worker-dispatcher`) mantendo idempotência por `(tenant_id, staff_id, comanda_id, comanda_item_id)` e `idempotency_key`. | `createCommissionRecordHandler.ts`, `reverseCommissionHandler.ts`, `worker-dispatcher/` | 🟢 CONFIRMADO |
| **RF-CCD-005** | Emitir evento `CommissionCalculated` no barramento de domínio para assinantes downstream quando `financialEffect = true` e `staffId` válido. | `domain/events/subscribers/commissionSubscriber.ts:69-148` | 🟢 CONFIRMADO |
| **RF-CCD-006** | Persistir lançamentos append-only em `commission_records`, consultar saldo líquido diário (`calculateDailyNet`) e executar estornos seriais via `create_commission_reversal`. | `domain/commission/commissionRecordRepository.ts:28-245`, `20261020083000` | 🟢 CONFIRMADO |
| **RF-CCD-007** | Recuperar itens travados em `'processing'` (> 5 min), reportar falhas com backoff/`dead_letter` e emitir telemetria via `upsert_worker_heartbeat`. | `supabase/functions/worker-dispatcher/index.ts:90-230` | 🟢 CONFIRMADO |
| **RF-CCD-008** | Prover extrato individual do barbeiro consolidando agendamentos, comandas, itens, registros oficiais de `commission_records`, agendamentos ainda não faturados e dedução/isenção de taxa de maquininha. | `src/modules/commissions/barberStatementService.ts:69-457` | 🟢 CONFIRMADO |
| **RF-CCD-009** | Formatar porcentagens e divisão de participantes na UI mantendo consistência entre taxa percentual inteira e decimal. | `domain/commission/format.ts:18-52` | 🟢 CONFIRMADO |
| **RF-CCD-010** | Validar equivalência automatizada de elegibilidade, alíquota e cálculo ponta-a-ponta do worker contra a regra certificada (`tests/d8/equivalence.test.ts`). | `tests/d8/equivalence.test.ts:32-242` | 🟢 CONFIRMADO |

---

## 4. Requisitos Não Funcionais (`RNF-CCD-001` a `RNF-CCD-007`) (`🟢 CONFIRMADO`)

| ID | Categoria | Requisito | Evidência |
|---|---|---|---|
| **RNF-CCD-001** | Integridade D8 | Core compartilhado em `_shared/financial-core` deve permanecer idêntico bit a bit aos arquivos de `domain/commission/` e `shared/numbers/normalize.ts` (`npm run d8:verify`). | `worker-dispatcher/calculate.ts:13-31`, `tests/d8/equivalence.test.ts:19-20` |
| **RNF-CCD-002** | Menor Privilégio no Worker | Worker D8 usa exclusivamente role NOLOGIN `worker_dispatcher` e RPCs restritas (`get_financial_operation_context`, `exists_commission_record`, `insert_commission_record`), jamais `service_role` no data path. | `worker-dispatcher/index.ts:26-27, 69-76`, `20261111161000:149-150` |
| **RNF-CCD-003** | Segurança de Secrets no Edge | Validação de segredo de invocação em tempo constante (`timingSafeEqual`); ausência de `WORKER_DISPATCH_SECRET` ou `EDGE_JWT_SECRET` retorna HTTP `503` sem vazar stack SQL ao chamador. | `worker-dispatcher/index.ts:48-56, 250-273, 280-308` |
| **RNF-CCD-004** | Concorrência de Estorno | `create_commission_reversal` adquire lock transacional `pg_advisory_xact_lock` + `FOR UPDATE` para serializar estornos parciais concorrentes sobre o mesmo registro. | `20261020083000:65-73` |
| **RNF-CCD-005** | Degradação Graciosa no Extrato | `barberStatementService.ts` trata ausência de `service_execution_participants` ou `comanda_payments` sem interromper a renderização do extrato. | `barberStatementService.ts:166-168, 270-272` |
| **RNF-CCD-006** | Isolamento por Tenant | Consultas do worker e repositórios devem filtrar explicitamente `tenant_id` (`p_tenant_id`), rejeitando divergência (`tenant mismatch`) na RPC de contexto. | `20261111161000:45-48`, `commissionRecordRepository.ts:71, 109` |
| **RNF-CCD-007** | Auditoria de Comissão Zero | Todo zero de produção calculado via `resolveFinancialBase` deve preservar trilha `source`, `reason` e `zeroReason` tipado (`ZeroCommissionReason`). | `domain/commission/calculate.ts:145-154` |

---

## 5. Achados, Bugs e Lacunas Críticas Confirmadas (`ACH-CCD-001` a `ACH-CCD-012`)

| ID | Severidade | Evidência Exata | Impacto e Detalhamento Técnico | Confiança |
|---|---|---|---|---|
| **ACH-CCD-001** | **CRÍTICA** | `supabase/migrations/20261111161000:62` · `worker-dispatcher/calculate.ts:134-136` · `worker-dispatcher/index.ts:131-184` | **Worker D8 descarta silenciosamente `reverse_commission`:** `get_financial_operation_context` autoriza `'reverse_commission'` e monta contexto, mas `calculateCommissionRecordsFromContext` retorna `{ records: [], sourceStaffIds: [] }` se `operation_type !== 'create_commission_record'`. Em `runCycle`, o loop `for (const rec of records)` não roda e o worker marca o item como `'published'` (`177-184`), **consumindo e descartando estornos de comissão sem gravar reversão no ledger**. | 🟢 CONFIRMADO |
| **ACH-CCD-002** | **CRÍTICA** | `20261111161000:100-108` · `worker-dispatcher/calculate.ts:42-48, 178-188` · `domain/commission/participants.ts:165, 182-194` | **`get_financial_operation_context` omite `p.role` dos participantes:** O JSON de `participants` só inclui `comanda_item_id`, `staff_id`, `payout_type`, `payout_value` e `affects_commission`. Sem `role`, `normalizeCommissionParticipants` enxerga `hasPrimary = false`, ignora `rawPrimary` e pode inferir um participante extra se `remaining > 0.01`, além de marcar incorretamente participantes principais quando há split parcial. | 🟢 CONFIRMADO |
| **ACH-CCD-003** | **CRÍTICA** | `20261020083000:14-126, 45-48` · `20261020093000:20-46` | **Autorização incompleta e validação de sinal em RPCs `SECURITY DEFINER`:** (a) `create_commission_reversal` (`GRANT TO authenticated`) só valida `auth.uid() IS NULL`, sem verificar se o usuário pertence a `p_tenant_id` nem se é gestão (`current_is_manager_from_auth_uid`); além disso, testa apenas `ABS(p_commission_value) > 0` (`45-48`), permitindo valor positivo que soma comissão em vez de subtrair; (b) `exists_commission_record` (`GRANT TO authenticated`) não checa `auth.uid()` nem pertencimento ao `p_tenant_id`, permitindo sondagem booleana cross-tenant. | 🟢 CONFIRMADO |
| **ACH-CCD-004** | **ALTA** | `domain/events/outbox/providers/reverseCommissionHandler.ts:158-186` | **`reverseCommissionHandler` bloqueia 2º estorno parcial e tem query N+1:** O handler consulta `record_type = 'reversal'` dentro do loop de `activeRecords` (N+1) e pula qualquer registro se existir *alguma* reversão com `original_record_id === record.id && status === 'active'` (`178-186`), impedindo múltiplos estornos parciais em sequência que a RPC SQL explicitamente suporta. | 🟢 CONFIRMADO |
| **ACH-CCD-005** | **ALTA** | `worker-dispatcher/calculate.ts:126, 155-157, 204-205` · `createCommissionRecordHandler.ts:169, 244-245` · `application/commission.ts:361-368` | **Desconto e valor pago globais não rateados em comandas multi-item + `receivedValue` ignorado no Worker:** (a) Os três caminhos passam `comandaDiscount` e `comandaPaidAmount` totais da comanda para *cada item*, superestimando desconto ou pagamento recebido quando há 2+ itens; (b) `worker-dispatcher/calculate.ts:126` desestrutura `receivedValue` do contexto mas usa exclusivamente `comanda.total` (`155-156`), ignorando pagamento parcial ou desconto/crédito Clube no payload do evento. | 🟢 CONFIRMADO |
| **ACH-CCD-006** | **CRÍTICA** | `application/commission.ts:250, 323` · `domain/commission/participants.ts:146, 172` | **`TypeError` em runtime no `CommissionApplicationServiceImpl`:** `loadCommissionLines` declara `staffById` como `Record<string, StaffMember>` e passa `staffById as any` para `normalizeCommissionParticipants`, que executa `staffById.get(sid)` — quebrando sempre que houver registros em `service_execution_participants`. | 🟢 CONFIRMADO |
| **ACH-CCD-007** | **ALTO** | `application/commission.ts:289, 346-350, 461-469, 552-553, 572` · `pages/Commissions.tsx:229, 470` | **Código morto de produtos, erros de soma/CSV e pipeline duplicado na UI:** `application/commission.ts:289` filtra `.filter(isServiceItem)`, descartando produtos e inutilizando linhas `346-350, 378`; `groupByProfessional` acumula `itemValue` sem multiplicar por `quantity`; CSV repete `itemValue` nas duas colunas monetárias e não escapa `"`. Paralelamente, `pages/Commissions.tsx` não chama o application service e duplica `normalizeCommissionParticipants` (`229`). | 🟢 CONFIRMADO |
| **ACH-CCD-008** | **MÉDIA** | `20261020093000_c2_commission_item_granularity.sql:13-15` | **Unicidade frágil quando `comanda_item_id IS NULL`:** `idx_commission_records_staff_item` sobre `(tenant_id, staff_id, comanda_id, comanda_item_id)` não declara `NULLS NOT DISTINCT`, permitindo inserções concorrentes duplicadas se `comanda_item_id` vier nulo. | 🟢 CONFIRMADO |
| **ACH-CCD-009** | **MÉDIA** | `src/lib/staff/roles.ts:67-76, 100-103` · `domain/commission/calculate.ts:248-321` · `tests/d8/equivalence.test.ts:42` | **Contrato assimétrico entre `roles.ts` e `calculate.ts`:** JSDoc de `getEffectiveCommissionRate` (`roles.ts:70`) promete fallback para taxa padrão do cargo, mas o código retorna `0` se `commission_rate` for `null` (`75`); `getDefaultCommissionRateForRole` retorna `50` enquanto `getDefaultRateForRole` retorna `0.5`; `receivesCommission` aplica `.trim()` no papel enquanto `isCommissionEligible` não aplica. | 🟢 CONFIRMADO |
| **ACH-CCD-010** | **MÉDIA** | `domain/commission/calculate.ts:141-143` | **`zeroReason` de Club dos Chefes retorna `null`:** `resolveFinancialBase` só invoca `detectZeroReason` quando `grossValue > 0` e passa `membershipCreditEffect = false` fixo, impedindo detecção automática de `'clube_do_chefe'` quando `unit_price = 0`. Qualquer alteração exige gate D8 + `npm run d8:verify`. | 🟢 CONFIRMADO |
| **ACH-CCD-011** | **ALTO** | `src/modules/commissions/barberStatementService.ts:143-165, 267, 277-289, 335-340, 389` | **Distorções no extrato do profissional:** (a) `paymentsByComandaId.set` descarta múltiplas formas de pagamento em comandas split; (b) `resolveItemCardFee` usa taxas hardcoded (`2.89%` / `1.25%` / `2.0%`) sem ler snapshot de maquininha e rotula comanda paga sem `comanda_payments` como `'Cartão'`; (c) carrega `service_execution_participants`, joga fora `payout_value`/`role`, depois filtra `relevantItems` apenas por `staff_id` de item/comanda/agendamento (excluindo assistentes); (d) `isProduct && productCommissionPercentage === 0` sobrepõe `commission_records` sem considerar taxa efetiva do item. | 🟢 CONFIRMADO |
| **ACH-CCD-012** | **MÉDIA / LACUNA** | `commissionRecordRepository.ts:186-187` · `20260820120000:103-108` | (a) `calculateDailyNet` consulta `${date}T00:00:00`..`T23:59:59` sem offset `-03:00`; (b) policy `commission_records_tenant_isolation` foi definida como `FOR ALL`, permitindo `UPDATE`/`DELETE` diretos via API se não houver restrição posterior. **🔴 LACUNA:** confirmar conteúdo de `supabase/functions/_shared/financial-core/`, `insert_commission_record` RPC e estado efetivo das policies em PROD. | 🟢 / 🔴 |

---

## 6. Critérios de Aceitação (`Gherkin`) (`🟢 CONFIRMADO`)

```gherkin
Funcionalidade: Motor de Cálculo D7/D8, Ledger de Comissões e Extrato Individual

  Cenário 1: Cálculo teórico unificado de serviço e produto (ADR-047) no worker e no browser
    Dado um colaborador com role = "manager", commission_rate = 0 e product_commission_rate = 15
    E uma comanda paga com 1 serviço (R$ 80.00) e 1 produto (R$ 100.00)
    Quando calculateCommissionRecordsFromContext e createCommissionRecordHandler processam a comanda
    Entao isEligibleForCommissionItem rejeita o serviço e aprova o produto
    E ambos produzem exatamente 1 registro de comissão com commissionRate = 0.15 e commissionValue = 15.00

  Cenário 2: Execução compartilhada e proteção contra promoção indevida de terceiro
    Dado um item executado por gestor (role = "manager", commission_rate = 0) como staff_id principal
    E um assistente cadastrado em service_execution_participants com 30%
    Quando normalizeCommissionParticipants executa com fallbackStaffId apontando para o gestor
    Entao buildInferredPrimaryParticipant retorna null sem desviar os 70% restantes para outro barbeiro da equipe

  Cenário 3: Estorno integral (C1) habilitando novo ciclo de comissão após reabertura (C2)
    Dado um registro ativo em commission_records de R$ 50.00 para o item I1
    Quando a RPC create_commission_reversal registra reversão de -50.00 com idempotency_key único
    Entao uma linha record_type = "reversal" é inserida e a linha original transiciona para status = "reversed"
    E um novo fechamento futuro do item I1 é aceito pelo índice parcial idx_commission_records_staff_item

  Cenário 4: Split de taxa de maquininha no extrato do barbeiro
    Dado um serviço de R$ 100.00 com commissionRate = 50% e taxa de cartão de 2.89% (feeAmount = 2.89)
    Quando calculateCardFeeSplit roda com política "gross"
    Entao barberFeeDeduction = 0.00, shopFeeAbsorption = 2.89, isFeeExempt = true e exemptValue = 1.45
    E quando roda com política "split"
    Entao barberFeeDeduction = 1.45, shopFeeAbsorption = 1.44 e netCommission = 48.55

  Cenário 5: Idempotência e proteção contra estorno excedente
    Dado um registro original de R$ 40.00 já estornado em R$ -25.00
    Quando ocorre nova tentativa de reversão de R$ -20.00
    Entao create_commission_reversal lança exceção bloqueando estorno acima de R$ 40.00
    E quando uma requisição repete o mesmo idempotency_key já gravado
    Entao retorna success = true e idempotent = true sem duplicar lançamento
```

---

## 7. Prioridade (`MoSCoW`)

| Prioridade | Itens |
|---|---|
| **Must Have** | Corrigir perda silenciosa de `'reverse_commission'` no worker D8 (`ACH-CCD-001`); incluir `p.role` em `get_financial_operation_context` (`ACH-CCD-002`); endurecer autorização/validação de sinal em `create_commission_reversal` e `exists_commission_record` (`ACH-CCD-003`); corrigir `staffById` `Map` em `application/commission.ts` (`ACH-CCD-006`). |
| **Should Have** | Habilitar múltiplos estornos parciais sem N+1 em `reverseCommissionHandler` (`ACH-CCD-004`); ratear desconto/pagamento entre múltiplos itens (`ACH-CCD-005`); unificar pipeline de produtos e CSV entre `Pages` e `ApplicationService` (`ACH-CCD-007`); corrigir split/taxas/assistentes em `barberStatementService.ts` (`ACH-CCD-011`). |
| **Could Have** | Cobrir `comanda_item_id IS NULL` no índice único (`ACH-CCD-008`), alinhar `roles.ts` vs `calculate.ts` (`ACH-CCD-009`), tratar `zeroReason` Clube (`ACH-CCD-010`), padronizar `-03:00` e policy append-only (`ACH-CCD-012`). |
| **Won't Have (sem ADR/PO)** | Cálculo financeiro de caixa em `domain/commission/` (`ADR-001`) ou acesso direto a tabelas / `service_role` dentro do `worker-dispatcher` (`Stop Condition D8`). |

---

## 8. Rastreabilidade de Código (`🟢 CONFIRMADO` / `🔴 LACUNA`)

| Arquivo / Símbolo | Linhas Principais | Responsabilidade | Confiança |
|---|---|---|---|
| `shared/numbers/normalize.ts` (`normalizePercentage`) | `18–42` | Normalizador canônico D8 de alíquotas | 🟢 CONFIRMADO |
| `domain/commission/calculate.ts` | `32–321` | Motor teórico D8 (`FIX-001`, elegibilidade, `ADR-047`, estorno proporcional) | 🟢 CONFIRMADO |
| `domain/commission/participants.ts` | `19–229` | Execução compartilhada e inferência de `primary` | 🟢 CONFIRMADO |
| `domain/commission/format.ts` | `18–52` | Formatação de payout e taxa | 🟢 CONFIRMADO |
| `domain/commission/types.ts` & `commissionRecordTypes.ts` | `8–159`, `8–69` | Contratos de base, auditoria e ledger | 🟢 CONFIRMADO |
| `domain/commission/commissionRecordRepository.ts` | `19–248` | Persistência em `commission_records`, `calculateDailyNet` e `createReversal` | 🟢 CONFIRMADO |
| `src/lib/staff/roles.ts` | `38–103` | Helpers certificados de papel e taxa (`receivesCommissionForItem`) | 🟢 CONFIRMADO |
| `shared/status/commission.ts` | `8–47` | Mapeamento de status visual e labels | 🟢 CONFIRMADO |
| `application/commission.ts` (`CommissionApplicationServiceImpl`) | `226–596` | Orquestração 4 fases, agrupamento e CSV | 🟢 CONFIRMADO |
| `pages/Commissions.tsx` | `1–80, 229, 463–585` (`1–1295` totais) | UI gerencial (trecho restante 🔴 não lido integralmente) | 🟢 / 🔴 |
| `src/modules/commissions/barberStatementService.ts` | `54–457` | Extrato individual + integração com split de cartão | 🟢 CONFIRMADO |
| `domain/paymentTerminal/cardFeeSplitEngine.ts` | `49–160` | Motor puro `gross` / `split` / `deducted` | 🟢 CONFIRMADO |
| `domain/events/subscribers/commissionSubscriber.ts` | `69–148` | Subscriber de domínio (`CheckoutCompleted → CommissionCalculated`) | 🟢 CONFIRMADO |
| `domain/events/outbox/providers/{createCommissionRecordHandler,reverseCommissionHandler}.ts` | `129–340`, `69–231` | Handlers outbox D7 browser/in-process | 🟢 CONFIRMADO |
| `supabase/functions/worker-dispatcher/{calculate,index}.ts` | `1–249`, `1–310` | Edge Worker D8 e ciclo de outbox | 🟢 CONFIRMADO |
| `tests/d8/equivalence.test.ts` | `1–242` (`1–120` lidas) | Prova automatizada de equivalência D8 | 🟢 / 🔴 |
| `supabase/migrations/{20260820120000,20261020083000,20261020093000,20261111161000}` | Integral (`20260820120000` lida `1–160`) | DDL `commission_records`, ciclos `C1`, granularidade `C2` e RPC `get_financial_operation_context` | 🟢 / 🔴 |
| `supabase/functions/_shared/financial-core/` & RPC `insert_commission_record` | *(Não lidos diretamente)* | Artefato espelho D8 no Edge Runtime e RPC de insert do worker | 🔴 LACUNA |
