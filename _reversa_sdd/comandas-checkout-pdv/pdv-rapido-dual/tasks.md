# Plano de Tarefas e Verificação — PDV Rápido Dual (`pdv-rapido-dual`)

> **Módulo:** [comandas-checkout-pdv](../tasks.md)
> **Unit:** `9/36` (Sub-unit `2/2` do Módulo `3/12` — Layout `hybrid` em Português) · **Confiança geral:** `🟢 CONFIRMADO`

---

## 1. Pré-requisitos

- 🟢 Leitura completa de [requirements.md](requirements.md), [design.md](design.md) e [comandas-checkout-pdv/requirements.md](../requirements.md).
- 🟢 Qualquer alteração em lógica de negócio, RBAC ou PIN exige preservação rigorosa das regras `AGENTS.md` e validação junto ao PO.

---

## 2. Tarefas

### 2.1 Correções Críticas e Endurecimentos Identificados (🟡)
- [ ] **T-PDV-01 (🟡 Crítico Segurança)**: Corrigir o fallback *fail-open* em `validateManagerAuditPin` (`application/checkout/quickPdv.ts:459-470`) para **falhar fechado (`valid: false`)** fora do modo demo explícito (`isLocalDemoEnabled()`), e corrigir a expressão booleana defeituosa `pin !== '123456' && pin.length < 6`.
- [ ] **T-PDV-02 (🟡)**: Corrigir `useQuickPdv.refreshContext` (`hooks/checkout/useQuickPdv.ts:127-138`) para não anular `clientId` ao chamar `checkQuickPdvContext` quando `skipCreditCheck === true`, preservando a verificação de `walletValidation`.
- [ ] **T-PDV-03 (🟡)**: Invocar `checkoutApplicationService.verifyComandaOpenStatus(comanda.id, tenantId)` antes de atualizar `comandas.total` e sincronizar itens extras nos caminhos `'club_credit'` e `'fiado'` de `settleExistingComandaQuick` (`application/checkout/quickPdv.ts:839-898`).
- [ ] **T-PDV-04 (🟡)**: Endurecer `quickRegisterAndSettle` (`application/checkout/quickPdv.ts:1057-1479`):
  - Avaliar preservação do `createdClient` no estado de recuperação se o Passo 2 (`createAppointment`) falhar após `clientRepository.create`;
  - Avaliar chamada de `markCustomerVoucherUsed` também no ramo `club_credit` caso haja `voucherId` combinado;
  - Avaliar repasse de todos os serviços selecionados em `items` para `appointmentApplicationService.createAppointment`.
- [ ] **T-PDV-05 (🟡)**: Avaliar suporte à seleção explícita de maquininha/parcelamento (`credit_installment`) no PDV Rápido além do terminal padrão `credit_sight` 1x.

### 2.2 Auditoria de Lacunas de Interface (🔴)
- [ ] **T-PDV-06 (🔴)**: Ler `components/checkout/QuickCheckoutModal.tsx`, `QuickRegisterAndSettleModal.tsx`, `QuickCashCalculator.tsx`, `QuickPayPresets.tsx` e `ChairSelfCheckoutModal.tsx` para mapear atalhos, fluxos de erro parcial na UI e fechamento das lacunas visuais.

---

## 3. Tarefas de Teste

### 3.1 Testes Unitários (`application/checkout/quickPdv.ts`, `hooks/checkout/useQuickPdv.ts`, `src/utils/checkoutQuickPay.ts`)
- [ ] **UT-PDV-01 (🟢)**: Helpers puros RBAC & cálculos — `canRoleUseRetroactiveCompetence`, `canRoleSelectOtherStaff`, `isBarberOnlyRole`, `calculateQuickPdvTotals` (ordem voucher -> manual e piso zero), `normalizeDurationHours` (`<5` vs `>=5` min e limites `0.25..8`) e `buildQuickPdvCompetenceIso` (hoje vs retroativo `12:00` local vs horário explícito vs data futura).
- [ ] **UT-PDV-02 (🟢)**: `buildDefaultTerminalSnapshot` — escolha do terminal `is_default && is_active`, fallback para primeiro ativo e retorno `null` quando `pix` não tem taxa configurada.
- [ ] **UT-PDV-03 (🟡 Regressão Segurança)**: `validateManagerAuditPin` — teste de regressão garantindo que erro `'does not exist'` / `'cache'` / `'function'` da RPC `validate_audit_pin` retorna `{ valid: false }` em ambiente produtivo após **T-PDV-01**.
- [ ] **UT-PDV-04 (🟢)**: `findOpenComandaForAppointment` e `settleExistingComandaQuick` — cobertura de status `'open' | 'blocked' | 'paid' | 'none'`, reconstrução de `addedItems` + desconto prévio e fluxos `'club_credit'`, `'fiado'` (exigência de cliente + PIN) e pago canônico.
- [ ] **UT-PDV-05 (🟢)**: `quickRegisterAndSettle` — bloqueios `FORBIDDEN` (barbeiro em outra cadeira, desconto manual por barbeiro, retroativo não gestor), `PIN_REQUIRED`/`PIN_INVALID` em caixa confirmado, venda só de produtos (`appointmentId = null`), cortesia zero `house_courtesy` e lançamento de `QuickPdvPartialFailureError` + retomada idempotente via `resumeState`.
- [ ] **UT-PDV-06 (🟢)**: `useQuickPdv` — persistência e limpeza de `pendingRecovery`, incremento de `sessionCount`/`sessionTotal`, degradação em erro de terminais e regressão de **T-PDV-02** (`skipCreditCheck = true` mantendo `walletValidation`).
- [ ] **UT-PDV-07 (🟢)**: `checkoutQuickPay.ts` — `generateCashSuggestions` (notas `[10, 20, 50, 100, 200]` e múltiplos) e `calculateCashChange` (`'exact' | 'over' | 'under'`).

---

## 4. Tarefas de Migração de Dados

- 🟢 **Nenhuma migration requerida pelo PDV Rápido Dual.** Todos os comandos reutilizam RPCs e repositórios já existentes no banco (`validate_audit_pin`, `create_appointment_with_*`, `finance_settle_comanda_and_enqueue`, `bulk_close_comandas_*`, `mark_comanda_as_fiado` / `client_wallet_transactions`).

---

## 5. Ordem Sugerida

1. Implementar teste de caracterização e correção imediata **T-PDV-01** (`validateManagerAuditPin` *fail-closed*) com **UT-PDV-03**.
2. Aplicar correções pontuais **T-PDV-02** (`skipCreditCheck` vs carteira) e **T-PDV-03** (`verifyComandaOpenStatus`).
3. Completar bateria unitária **UT-PDV-01**, **UT-PDV-02**, **UT-PDV-04..07**.
4. Auditar componentes de UI (**T-PDV-06**) e avaliar com PO as melhorias **T-PDV-04** e **T-PDV-05**.

---

## 6. Lacunas Pendentes (🔴)

- `components/checkout/QuickCheckoutModal.tsx`.
- `components/checkout/QuickRegisterAndSettleModal.tsx`.
- `components/checkout/QuickCashCalculator.tsx`.
- `components/checkout/QuickPayPresets.tsx`.
- `components/checkout/ChairSelfCheckoutModal.tsx`.
