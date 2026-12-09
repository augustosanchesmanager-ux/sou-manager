# Requisitos — PDV Rápido Dual (`pdv-rapido-dual`)

> **Módulo:** [comandas-checkout-pdv](../requirements.md)
> **Unit:** `9/36` (Sub-unit `2/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`
> **Escopo:** Motor unificado de atendimento rápido de balcão (`application/checkout/quickPdv.ts:1-1481`), hook React de estado/recuperação (`hooks/checkout/useQuickPdv.ts:1-309`) e utilitários de cédulas e troco BRL (`src/utils/checkoutQuickPay.ts:1-116`), cobrindo **Modal A (Express 1-Toque)** e **Modal B (Lançamento & Baixa Simultânea)**.

---

## 1. Visão Geral

🟢 A sub-unit `pdv-rapido-dual` documenta a camada de alta agilidade do balcão do SMG Barber (`ADR-059` / `ADR-060`), que reaproveita o motor canônico `CheckoutApplicationService` para liquidar comandas já abertas em poucos toques (*Modal A — Express 1-Toque*) ou criar inline cliente + agendamento (*overbooked*) + comanda + itens + liquidação imediata inclusive com data retroativa auditada por PIN (*Modal B — Lançamento & Baixa Simultânea*), oferecendo retomada idempotente em caso de falha parcial após a criação da comanda.

---

## 2. Responsabilidades

- 🟢 **Motor de Aplicação (`application/checkout/quickPdv.ts`)**: validar papéis RBAC e competência retroativa, calcular totais/descontos (voucher antes do manual), normalizar duração e data `ADR-039`, montar snapshot da maquininha padrão `ADR-036`, hidratar comandas da agenda, executar `settleExistingComandaQuick` (Modal A) e `quickRegisterAndSettle` (Modal B), além de encapsular estado de recuperação em `QuickPdvPartialFailureError`.
- 🟢 **Hook de Interface e Recuperação (`hooks/checkout/useQuickPdv.ts`)**: carregar terminais ativos silenciosamente, expor bandeiras de permissão (`canUseRetroactive`, `canSelectStaff`, `isBarberRestricted`), atualizar contexto paralelo (créditos Club, carteira e caixa fechado), preservar `pendingRecovery` em erro parcial para reenvio automático em `resumeState`, e contabilizar produtividade da sessão (`sessionCount`, `sessionTotal`).
- 🟢 **Cédulas e Troco em Espécie (`src/utils/checkoutQuickPay.ts`)**: gerar até 4 sugestões práticas de pagamento em BRL (`exato + até 3 valores superiores`) com base nas cédulas `[10, 20, 50, 100, 200]` e múltiplos de 10/20/50/100, e calcular troco ou saldo faltante com 2 casas decimais.
- 🔴 **Componentes Visuais de PDV (`components/checkout/{QuickCheckoutModal,QuickRegisterAndSettleModal,QuickCashCalculator,QuickPayPresets,ChairSelfCheckoutModal}.tsx`)**: layout, seletores e atalhos visuais ainda não inspecionados linha a linha nesta unit.

---

## 3. Regras de Negócio

| ID | Confiança | Regra | Fonte |
|---|---|---|---|
| **RN-PDV-01** | 🟢 | **Guardrails RBAC e competência retroativa:** `canRoleUseRetroactiveCompetence` delega para `isManagerLikeRole`; `canRoleSelectOtherStaff` libera gestores + `'receptionist' \| 'recepcionista' \| 'cashier' \| 'caixa'`; `isBarberOnlyRole` identifica `'barber' \| 'barbeiro'`. Em `quickRegisterAndSettle`, barbeiro restrito **só** pode lançar para sua própria cadeira (`staffId === actorUserId`), **não** pode aplicar desconto manual (`discountValue > 0` → `FORBIDDEN`) e **não** pode lançar com `competenceDate < todayStr` (exclusivo de gestores). | `application/checkout/quickPdv.ts:226-250,1000-1020` |
| **RN-PDV-02** | 🟢 | **Ordem estrita de descontos e duração nominal:** `calculateQuickPdvTotals` arredonda em 2 casas e limita primeiro `voucherDiscount` a `grossTotal`, para então limitar `manualDiscount` ao saldo restante (`grossTotal - voucherDiscount`), garantindo `netTotal >= 0`. `normalizeDurationHours` assume `0.5h` se inválido/`<= 0`, converte números `>= 5` de minutos para horas (`num / 60`) e restringe o resultado a `[0.25h, 8h]`. | `application/checkout/quickPdv.ts:260-289` |
| **RN-PDV-03** | 🟢 | **Competência temporal retroativa (`ADR-039`):** `buildQuickPdvCompetenceIso` rejeita datas inválidas/futuras via `isValidCompetenceDate`. Quando `optionalTime` (`HH:mm`, `00:00–23:59`) é informado, fixa o horário local; sem horário explícito, utiliza `now.toISOString()` para hoje e `12:00` local (`competenceDateToIso`) para dias anteriores. | `application/checkout/quickPdv.ts:297-332` |
| **RN-PDV-04** | 🟢 | **Snapshot da maquininha padrão (`ADR-036`):** `buildDefaultTerminalSnapshot` seleciona terminal `is_default && is_active` (ou primeiro `is_active`), mapeia `'debit' -> 'debit'`, `'credit' -> 'credit_sight'` (1x) e `'pix' -> 'pix'`; caso `'pix'` não possua taxa configurada (`!matchedRate`), degrada silenciosamente retornando `null`. | `application/checkout/quickPdv.ts:339-386` |
| **RN-PDV-05** | 🟢 | **Contexto consolidado e pré-validação de caixa fechado:** `checkQuickPdvContext` consulta em paralelo (`Promise.allSettled`) elegibilidade Club (`checkClientCreditEligibility`), carteira do cliente (`clientWalletRepository.getWallet` → `validateChargeToAccount`) e status `'confirmed'` em `cashClosingRepository.getByBusinessDate`. No Modal B (`1025-1048`), lançar em dia com caixa confirmado exige papel gerencial + PIN `6–8` dígitos validado via `validateManagerAuditPin`. | `application/checkout/quickPdv.ts:390-437,1025-1048` |
| **RN-PDV-06** | 🟢 | **Hidratação de comanda a partir de agendamento:** `findOpenComandaForAppointment` lista comandas do `appointmentId` priorizando status `'open'`, depois `'blocked'`, depois `'paid'`; devolve `status: 'paid' \| 'blocked' \| 'none'` com `comanda: null` caso não esteja aberta, ou carrega itens (com fallback de item único via `fallback.serviceName`/`total`) e complementa nome/telefone em `clientRepository.getOneById`. | `application/checkout/quickPdv.ts:500-588` |
| **RN-PDV-07** | 🟢 | **Fluxo Modal A — Express 1-Toque (`settleExistingComandaQuick`):** reconstrói carrinho canônico + desconto pré-existente (`max(0, existingSum - originalComandaTotal)`), anexa `addedItems` (associando `userId` se barbeiro restrito) e executa conforme `paymentMethod`: (a) `'club_credit'` atualiza comanda/itens se houve acréscimos, chama `settleComandaWithClubCredits` + `triggerAsyncFiscalEmission` e devolve `total: 0`; (b) `'fiado'` exige `client_id` + PIN `6–8` dígitos, valida PIN e executa `comandaRepository.markAsFiado` + `clientWalletRepository.recordTransaction` (`'debit_comanda'`); (c) demais meios (`pix \| debit \| credit \| cash`) liquidam via `checkoutApplicationService.finish` (`settlementSource: 'quick_pdv_express'`) + emissão fiscal assíncrona. | `application/checkout/quickPdv.ts:608-702,777-964` |
| **RN-PDV-08** | 🟢 | **Fluxo Modal B — Lançamento & Baixa Simultânea (`quickRegisterAndSettle`):** valida RBAC/competência/caixa fechado; cria cliente inline (`preferred_staff_id: staffId`) se solicitado e sem `clientId`; se ainda sem `comandaId` e houver item `'service'`, cria agendamento (`isOverbooked: true`) + comanda via `appointmentApplicationService.createAppointment` (vendas só de produto pulam agendamento); liquida por `club_credit`, `fiado`, baixa zero auditada (`isZeroNetNonClub`: gestor + PIN `house_courtesy`) ou pagamento canônico (`settlementSource: 'quick_pdv_batch'`); marca voucher como usado (`markCustomerVoucherUsed`, best-effort) e dispara `triggerAsyncFiscalEmission` (exceto `fiado`). | `application/checkout/quickPdv.ts:968-1481` |
| **RN-PDV-09** | 🟢 | **Recuperação idempotente em falha parcial:** se a etapa 3 de liquidação em `quickRegisterAndSettle` falhar após `comandaId \|\| appointmentId` já terem sido criados, lança `QuickPdvPartialFailureError` (`code: 'PARTIAL_SETTLEMENT_FAILURE'`) contendo `QuickRegisterRecoveryState` (`clientId`, `clientName`, `clientPhone`, `appointmentId`, `comandaId`, `idempotencyKey`). `useQuickPdv` guarda o estado em `pendingRecovery` e o injeta em `resumeState` na próxima tentativa para não duplicar cliente, agendamento nem comanda. | `application/checkout/quickPdv.ts:129-136,190-199,1463-1479`; `hooks/checkout/useQuickPdv.ts:213-254` |
| **RN-PDV-10** | 🟢 | **Sugestões de cédulas e troco BRL:** `generateCashSuggestions` retorna `[exact, ...até 3 opções superiores]` usando notas `[10, 20, 50, 100, 200]` e próximos múltiplos de `10`, `20`, `50` e `100`. `calculateCashChange` calcula troco (`diff > 0` → `'over'`), exato (`'exact'`) ou insuficiente (`diff < 0` → `'under'`). | `src/utils/checkoutQuickPay.ts:17-106` |
| **RN-PDV-11** | 🟡 | **Vulnerabilidade Crítica (`fail-open`) em `validateManagerAuditPin`:** quando `supabase.rpc('validate_audit_pin', ...)` retorna erro contendo `'function'`, `'cache'` ou `'does not exist'`, o código executa `if (pin !== '123456' && pin.length < 6)` — condição impossível porque `isAuditPinFormatValid(pin)` já rejeitou `< 6` dígitos na linha `444` — retornando `{ valid: true }` para **qualquer PIN numérico de 6–8 dígitos**, inclusive em produção. | `application/checkout/quickPdv.ts:439-470` |
| **RN-PDV-12** | 🟡 | **Riscos operacionais adicionais identificados:** (a) `useQuickPdv.refreshContext` envia `clientId: null` para `checkQuickPdvContext` quando `skipCreditCheck = true`, suprimindo indevidamente `walletValidation`; (b) no Express 1-Toque, `club_credit` e `fiado` atualizam comanda/itens se `addedItems.length > 0` sem chamar `verifyComandaOpenStatus`; (c) Modal B envia apenas o 1º serviço (`[primaryServiceEntry.item.id]`) ao agendamento, omite `markCustomerVoucherUsed` no ramo `club_credit` e não protege `createdClient` em `QuickPdvPartialFailureError` se falhar no Passo 2 (`createAppointment`) após criar cliente inline no Passo 1. | `hooks/checkout/useQuickPdv.ts:127-138`; `application/checkout/quickPdv.ts:840-898,1164-1273` |

---

## 4. Requisitos Funcionais

| ID | Confiança | Requisito | Regras Associadas |
|---|---|---|---|
| **RF-PDV-01** | 🟢 | Restringir seleção de outro profissional, concessão de desconto manual e lançamentos retroativos de acordo com o papel RBAC (`barber`, `receptionist`/`cashier`, `manager`). | RN-PDV-01 |
| **RF-PDV-02** | 🟢 | Calcular descontos na ordem `voucher -> desconto manual`, normalizar duração nominal de serviços e resolver competência UTC com fallback meio-dia (`ADR-039`). | RN-PDV-02, RN-PDV-03 |
| **RF-PDV-03** | 🟢 | Anexar automaticamente snapshot contábil da maquininha padrão ativa (`ADR-036`) para débito, crédito à vista e PIX (quando houver taxa). | RN-PDV-04 |
| **RF-PDV-04** | 🟢 | Consultar em paralelo créditos Club, saldo de carteira e status de caixa confirmado para a data de competência, exigindo PIN gerencial quando caixa confirmado. | RN-PDV-05, RN-PDV-11 |
| **RF-PDV-05** | 🟢 | Hidratar comanda aberta de um agendamento existente e suportar quitação em 1-Toque (`settleExistingComandaQuick`) incluindo acréscimo de itens, Club, Fiado e meios pagos. | RN-PDV-06, RN-PDV-07 |
| **RF-PDV-06** | 🟢 | Executar Lançamento & Baixa Simultânea (`quickRegisterAndSettle`) com cliente inline opcional, venda exclusiva de produto ou serviço+comanda, cortesia R$ 0,00 com PIN e retomada via `QuickPdvPartialFailureError`. | RN-PDV-08, RN-PDV-09 |
| **RF-PDV-07** | 🟢 | Fornecer calculadora rápida de cédulas e troco BRL e manter métricas acumuladas da sessão no hook `useQuickPdv`. | RN-PDV-09, RN-PDV-10 |
| **RF-PDV-08** | 🟡 | Corrigir fallback *fail-open* de `validateManagerAuditPin`, guarda `verifyComandaOpenStatus` no Express (`club_credit`/`fiado`) e separação de `skipCreditCheck` vs carteira. | RN-PDV-11, RN-PDV-12 |

---

## 5. Requisitos Não Funcionais

- 🟢 **Idempotência de Lançamento e Retomada:** `settleExistingComandaQuick` usa chaves `quick-express-${comandaId}`; `quickRegisterAndSettle` gera `quick-batch-${tenantId}` e deriva `${idempotencyKey}-apt` (agendamento) e `${idempotencyKey}-cmd` (comanda), reutilizando a mesma chave através de `resumeState` em retentativas.
- 🟢 **Degradação Graciosa Não-Bloqueante:** falhas ao buscar terminais (`useQuickPdv:92-94`), checar `cash_closings` (`quickPdv.ts:398-400`), marcar voucher utilizado (`1351,1435`), completar status do agendamento (`1248,1359`) ou emitir documento fiscal assíncrono não interrompem a liquidação já efetivada.
- 🟡 **Segurança Crítica (`PIN` Gerencial):** a existência do fallback defeituoso em `validateManagerAuditPin` (`quickPdv.ts:459-470`) compromete a exigência de PIN real em cenários onde a RPC `validate_audit_pin` esteja ausente ou indisponível no schema cache.

---

## 6. Critérios de Aceitação

### Cenário 1: Barbeiro bloqueado ao conceder desconto manual ou alterar competência retroativa (🟢)
```gherkin
Dado um usuário com papel "barber" ("isSuperAdmin = false") no Modal B
Quando tenta submeter "quickRegisterAndSettle" com "discountValue > 0" ou "competenceDate < hoje" ou "staffId !== actorUserId"
Então o serviço lança "CheckoutError" com código "FORBIDDEN" antes de criar cliente, agendamento ou comanda
```

### Cenário 2: Ordem de descontos voucher antes de desconto manual (🟢)
```gherkin
Dado "grossTotal = 100.00", "voucherDiscount = 70.00" e "manualDiscount = 50.00"
Quando "calculateQuickPdvTotals" processa os descontos
Então "voucherDiscount" aplicado é "70.00", "manualDiscount" limitado ao restante é "30.00" e "netTotal" resulta "0.00"
```

### Cenário 3: Falha parcial no pagamento preserva agendamento e comanda para retomada (🟢)
```gherkin
Dado uma chamada "useQuickPdv.registerAndSettle" onde o Passo 2 cria "appointmentId" e "comandaId"
Quando a liquidação financeira no Passo 3 lança um erro
Então "quickRegisterAndSettle" lança "QuickPdvPartialFailureError" com "recovery" contendo "appointmentId", "comandaId" e "idempotencyKey"
E "useQuickPdv" salva "pendingRecovery" e pula a recriação de agendamento/comanda na próxima chamada
```

### Cenário 4: Lançamento em dia com caixa confirmado sem PIN válido é bloqueado (🟢 / 🟡)
```gherkin
Dado uma data "competenceDate" cujo "cash_closings.status = 'confirmed'"
Quando um gestor submete "quickRegisterAndSettle" sem PIN de 6 a 8 dígitos válido
Então o fluxo lança "CheckoutError" com código "PIN_REQUIRED" ou "PIN_INVALID" antes de criar agendamento ou comanda
E (hardening pendente RN-PDV-11) caso "validate_audit_pin" retorne erro de ausência/cache em ambiente real, o fallback precisa recusar em vez de aprovar
```

### Cenário 5: Fechamento Express 1-Toque com acréscimo de itens e Fiado (🟢)
```gherkin
Dado uma comanda "open" com cliente cadastrado e um item adicional em "addedItems"
Quando "settleExistingComandaQuick" é chamado com "paymentMethod = 'fiado'" e "auditPin" válido
Então o serviço atualiza a comanda, sincroniza os itens adicionais com compensação e registra "markAsFiado" + "clientWalletRepository.recordTransaction" ('debit_comanda')
```

### Cenário 6: Calculadora de cédulas e troco em dinheiro (🟢)
```gherkin
Dado uma venda total de R$ 35,00 em dinheiro
Quando "generateCashSuggestions(35)" e "calculateCashChange(35, 50)" são executados
Então as sugestões retornam "[35, 40, 50, 60]" e o troco calculado resulta "change = 15", "remaining = 0" e "status = 'over'"
```

---

## 7. Prioridade (MoSCoW)

| Item | Prioridade | Justificativa |
|---|---|---|
| RF-PDV-01, RF-PDV-02, RF-PDV-05, RF-PDV-06 | **Must** | Guardrails de segurança/papel, integridade de cálculo, baixa rápida e recuperação idempotente. |
| RF-PDV-03, RF-PDV-04, RF-PDV-07 | **Should** | Snapshot contábil automático `ADR-036`, visibilidade prévia de caixa/carteira e troco rápido de balcão. |
| RF-PDV-08 (Hardening `fail-closed` + guards) | **Must** | Correção imediata da brecha *fail-open* em `validateManagerAuditPin` e proteção contra escrita em comanda bloqueada. |
| Inspeção de UI (`components/checkout/Quick*`) | **Could** / 🔴 | Complemento visual dos modais A e B e atalhos de tela. |

---

## 8. Rastreabilidade de Código

| Artefato | Símbolos / Escopo Observado | Confiança |
|---|---|---|
| `application/checkout/quickPdv.ts` | Tipos e guardrails (`59-250`), cálculos puros (`260-386`), contexto e PIN (`390-498`), hidratação (`500-588`), helpers internos (`592-808`), `settleExistingComandaQuick` (`812-964`), `quickRegisterAndSettle` (`968-1481`) | 🟢 |
| `hooks/checkout/useQuickPdv.ts` | `useQuickPdv` (`42-301`): carregamento de terminais (`81-99`), `refreshContext` (`101-148`), `checkDateClosedCash`, `validatePin`, `settleExisting`, `markComandaAsFiado`, `registerAndSettle` com `pendingRecovery` (`213-243`), `hydrateComandaFromAppointment` (`256-272`) | 🟢 |
| `src/utils/checkoutQuickPay.ts` | `COMMON_BRL_BANKNOTES` (`17`), `generateCashSuggestions` (`26-62`), `calculateCashChange` (`70-106`), `formatBrlCurrency` (`111-116`) | 🟢 |
| `components/checkout/{QuickCheckoutModal,QuickRegisterAndSettleModal,QuickCashCalculator,QuickPayPresets,ChairSelfCheckoutModal}.tsx` | Componentes de apresentação e interação dos modais do PDV Rápido | 🔴 |
