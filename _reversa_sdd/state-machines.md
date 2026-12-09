# Máquinas de Estado — sou-manager (`SMG Barber`)

> **Gerado por:** Reversa Detective (`v1.1.0`) · **Fase:** Interpretação (`doc_level: completo`)
> **Data:** `2026-12-05` · **Confiança:** `🟢 CONFIRMADO` para máquinas extraídas de código/SQL · `🟡 INFERIDO` quando transições opcionais dependem de fluxos de UI/RPC não abertos na íntegra.

---

## 1. `TenantStatus` (`tenants.status`) — 🟢 CONFIRMADO

**Origem:** `domain/tenant/types.ts:15` · `domain/tenant/tenantLifecycleService.ts:33-41` · `application/tenant/tenantLifecycleService.ts`
**Valores:** `draft`, `trial`, `active`, `past_due`, `suspended`, `cancelled`, `archived`
**Invariante:** Single writer via `TenantLifecycleServiceImpl.transitionTo()`; `draft → active` é proibido (regra F10); `archived` é estado terminal; `cancelled` não retorna para `active`.

```mermaid
stateDiagram-v2
    [*] --> draft : provision_new_tenant
    draft --> trial : complete_onboarding / start_trial
    draft --> cancelled : cancelamento pré-onboarding
    trial --> active : ativação / pagamento confirmado
    trial --> past_due : trial_ends_at expirado (carência 5d)
    trial --> cancelled : cancelamento explícito
    active --> past_due : inadimplência / ciclo vencido
    active --> cancelled : cancelAtPeriodEnd / cancelamento
    past_due --> active : markPaid / regularização
    past_due --> suspended : fim da carência (graceEndsAt)
    past_due --> cancelled : cancelamento
    suspended --> active : pagamento quitado
    suspended --> cancelled : encerramento definitivo
    cancelled --> archived : arquivamento único
    archived --> [*]
```

---

## 2. `SubscriptionStatus` SaaS (`subscriptions.status`) — 🟢 CONFIRMADO

**Origem:** `domain/billing/types.ts:23` · `domain/billing/billingEngine.ts:15-133` · `application/billing.ts`
**Valores:** `trialing`, `active`, `past_due`, `suspended`, `cancelled`
**Invariante:** `processSubscription()` retorna `{ type: 'none' }` para `suspended` e `cancelled`; plano `free` expirado no trial executa `activate_free`; planos pagos (`pro`/`premium`) expirados entram em `past_due` por `5` dias antes de `suspend`; `BillingService.markPaid` reativa `past_due`/`suspended` para `active`.

```mermaid
stateDiagram-v2
    [*] --> trialing : start_trial (Pro 7d)
    trialing --> active : activate_free (plano free) ou pagamento inicial
    trialing --> past_due : trialEndsAt vencido em plano pago (grace 5d)
    trialing --> cancelled : cancelAtPeriodEnd atingido
    active --> active : renew (+30d)
    active --> past_due : invoice vencida sem baixa
    active --> cancelled : finalize_cancellation
    past_due --> active : markPaid (reativa ciclo)
    past_due --> suspended : graceEndsAt atingido
    past_due --> cancelled : finalize_cancellation
    suspended --> active : markPaid (manual)
    suspended --> cancelled : cancelamento definitivo
    cancelled --> [*]
```

---

## 3. `ProfileStatus` (`profiles.status`) — 🟢 CONFIRMADO

**Origem:** `context/AuthContext.tsx:30` · `App.tsx:161-163` · `20260813120400_h6_fix_f6_8_current_tenant_status.sql`
**Valores:** `pending`, `active`, `suspended`
**Invariante:** `ProtectedRoute` redireciona `!isSuperAdmin` em `pending` ou `suspended` para `/pending-approval`; helpers RLS (`current_tenant_id_from_auth_uid()`, `current_is_super_admin_from_auth_uid()`) exigem `status = 'active'`.

```mermaid
stateDiagram-v2
    [*] --> pending : solicitação de acesso / convite pendente
    [*] --> active : provision_new_tenant (gestor) ou aceite de convite
    pending --> active : approve_access_request (SuperAdmin)
    active --> suspended : suspensão administrativa
    suspended --> active : reativação administrativa
```

---

## 4. `Appointment.status` (`appointments.status`) — 🟢 CONFIRMADO

**Origem:** `domain/appointment/types.ts` · `application/appointment/lifecycle.ts` · `application/appointment/movement.ts` · `src/utils/barberQueue.ts`
**Valores:** `pending`, `scheduled`, `confirmed`, `in_progress`, `completed`, `cancelled`, `no_show`
**Invariante:** `cancelled` e `no_show` são terminais em `changeStatus()`; cancelamento por `registration_error` ou `test` oculta o registro via `hidden_from_schedule = true`.

```mermaid
stateDiagram-v2
    [*] --> pending : booking público sem auto_confirm
    [*] --> confirmed : booking público com auto_confirm ou recepção
    [*] --> scheduled : agenda interna padrão
    pending --> confirmed : confirmação do atendimento
    scheduled --> confirmed : confirmação
    confirmed --> in_progress : início na cadeira
    scheduled --> in_progress : início direto
    in_progress --> completed : atendimento concluído / checkout
    pending --> cancelled : cancelAppointment / cancel_public_booking
    scheduled --> cancelled : cancelAppointment
    confirmed --> cancelled : cancelAppointment / cancel_public_booking
    confirmed --> no_show : marcação de falta
    scheduled --> no_show : detect_no_show_appointments / falta
    completed --> [*]
    cancelled --> [*]
    no_show --> [*]
```

---

## 5. `Comanda.status` (`comandas.status`) — 🟢 CONFIRMADO (Ajuste pós-fechamento: 🟡 INFERIDO)

**Origem:** `domain/comanda/types.ts` · `application/checkout.ts` · `src/lib/finance/payment.ts` · `20261110195000_finance_ecosystem_fiado_and_wallets.sql`
**Valores:** `open`, `blocked`, `paid`, `closed`, `billed`, `cancelled`
**Invariante:** Pagamento parcial (`register_comanda_payment`) mantém `open`; pagamento integral (`finance_settle_comanda_and_enqueue` / `finance_settle_comanda_split`) liquida como `paid`; `blocked`/`paid`/`closed`/`billed` impedem edição de agendamento vinculado (`ADR-035`) e alteração livre no checkout (`verifyComandaOpenStatus`); reabertura/ajuste gerencial auditado exige PIN (`ADR-046`).

```mermaid
stateDiagram-v2
    [*] --> open : abertura via agendamento ou PDV
    open --> open : register_comanda_payment (pagamento parcial)
    open --> blocked : bloqueio de disputa / fila / regra de turno
    open --> paid : settleCheckout / split total / zeroClose (PIN)
    open --> closed : encerramento operacional / legacy Club
    open --> billed : faturamento em conta / fiado (🟡 INFERIDO)
    open --> cancelled : cancelAppointment (estornar)
    blocked --> open : desbloqueio auditado (comanda_unblock_audit)
    blocked --> paid : quitação pós-desbloqueio / fiado
    blocked --> cancelled : cancelamento com decisão
    paid --> open : ajuste gerencial auditado com PIN (ADR-046)
    paid --> [*]
    closed --> [*]
    billed --> [*]
    cancelled --> [*]
```

---

## 6. `CashClosingStatus` e `BarberClosingStatus` — 🟢 CONFIRMADO

**Origem:** `domain/cashClosing/types.ts:11-12` · `application/cashClosing/operations.ts:27-170`
**Valores Caixa:** `draft`, `confirmed`, `adjusted` · **Valores Barbeiro:** `open`, `closed`, `discrepancy`
**Invariante:** Barbeiro entra em `discrepancy` quando `|cashDifference| > 0.01`; caixa do dia grava evento imutável em `cash_closing_events` a cada transição.

```mermaid
stateDiagram-v2
    state "Caixa Diário (cash_closings)" as Caixa {
        [*] --> draft : openCashRegister (opening)
        draft --> confirmed : closeCashRegister (closing)
        confirmed --> adjusted : audit / adjustment (🟡 INFERIDO)
    }
    state "Caixa por Barbeiro (barber_closings)" as Barbeiro {
        [*] --> open : início do expediente
        open --> closed : closeBarberCash (|diff| <= 0.01)
        open --> discrepancy : closeBarberCash (|diff| > 0.01)
        discrepancy --> closed : conferência / ajuste gerencial (🟡 INFERIDO)
    }
```

---

## 7. `SettlementStatus` e `AdvanceState` (Repasses & Vales) — 🟢 CONFIRMADO

**Origem:** `domain/payout/types.ts:14, 51-57` · `domain/payout/settlementStateMachine.ts:23-60`
**Valores Settlement:** `draft`, `approved`, `paid`, `cancelled` · **Estado derivado do Vale:** `pending`, `settled`, `reversed`
**Invariante:** `paid` e `cancelled` são terminais; cancelar `draft` ou `approved` dispara `requiresUnlink` liberando vales de volta para `pending`; vales de um acerto `paid` nunca retornam para `pending`.

```mermaid
stateDiagram-v2
    state "Acerto de Repasse (barber_payout_settlements)" as Settlement {
        [*] --> draft : criação do lote de repasse
        draft --> approved : approve
        draft --> paid : markAsPaid (chk_paid_has_timestamp)
        draft --> cancelled : cancel (requiresUnlink = true)
        approved --> paid : markAsPaid
        approved --> cancelled : cancel (requiresUnlink = true)
        paid --> [*]
        cancelled --> [*]
    }
    state "Vale (barber_advances — derivado)" as Advance {
        [*] --> pending : settlement_id IS NULL e reversed_at IS NULL
        pending --> settled : vinculado a settlement (consumeAdvancesFifo)
        settled --> pending : cancelamento de settlement draft/approved
        pending --> reversed : reversed_at preenchido
        settled --> reversed : estorno administrativo
    }
```

---

## 8. Club dos Chefes (`customer_subscriptions` e `customer_subscription_receivables`) — 🟢 CONFIRMADO

**Origem:** `domain/chefClub/types.ts:11, 67`
**Valores Assinatura:** `active`, `past_due`, `paused`, `canceled` · **Valores Recebível:** `pending`, `paid`, `overdue`, `cancelled`, `refunded`

```mermaid
stateDiagram-v2
    state "Assinatura Club dos Chefes" as ClubSub {
        [*] --> active : create_chef_club_subscription
        active --> past_due : recebível em atraso
        active --> paused : pausa temporária
        active --> canceled : cancelamento com CancelReason
        past_due --> active : pay_club_receivable (quitação)
        past_due --> canceled : cancelamento por inadimplência
        paused --> active : retomada
        paused --> canceled : cancelamento
        canceled --> [*]
    }
    state "Recebível do Clube" as ClubRec {
        [*] --> pending : generate_club_receivables
        pending --> paid : pay_club_receivable
        pending --> overdue : refresh_club_receivable_statuses (vencimento)
        pending --> cancelled : cancelamento (receivable_cancel_audit)
        overdue --> paid : pay_club_receivable
        overdue --> cancelled : cancelamento
        paid --> refunded : estorno
    }
```

---

## 9. `OutboxStatus` D7/D8 (`outbox_items.status`) — 🟢 CONFIRMADO

**Origem:** `domain/events/outbox/types.ts:26` · `domain/events/outbox/supabaseOutbox.ts` · `supabase/functions/worker-dispatcher/index.ts`
**Valores:** `pending`, `processing`, `published`, `failed`, `dead_letter`
**Invariante:** Worker faz claim com `FOR UPDATE SKIP LOCKED`; watchdog `recover_stale_processing` devolve itens presos em `processing` há mais de `5` minutos (`STALE_THRESHOLD_MS`) para `pending`; falhas acima de `maxAttempts` (`5`) seguem para `dead_letter`.

```mermaid
stateDiagram-v2
    [*] --> pending : finance_settle_comanda_and_enqueue
    pending --> processing : claim_next_outbox_item (FOR UPDATE SKIP LOCKED)
    processing --> published : mark_outbox_item_processed
    processing --> pending : recover_stale_processing (> 5min)
    processing --> failed : handle_processing_failure (tentativas < max)
    failed --> pending : retry após retry_next_retry_at
    processing --> dead_letter : handle_processing_failure (tentativas >= 5)
    failed --> dead_letter : esgotamento de tentativas
    published --> [*]
```

---

## 10. `WebhookDeliveryStatus` (`webhook_deliveries.status`) — 🟢 CONFIRMADO

**Origem:** `supabase/functions/webhook-dispatcher/dispatcher.ts` · `20261205001000_phase_8_webhook_dispatcher_cron.sql`
**Valores:** `pending`, `delivered`, `failed`
**Invariante:** Até `5` tentativas com backoff `[60, 300, 900, 3600, 21600]` segundos e timeout HTTP `8000` ms.

```mermaid
stateDiagram-v2
    [*] --> pending : enqueue webhook_delivery
    pending --> delivered : dispatchSingleWebhook (HTTP 2xx)
    pending --> pending : HTTP != 2xx e tentativas < 5 (agenda next_retry_at)
    pending --> failed : tentativas >= 5 (MAX_RETRY_ATTEMPTS = 5)
    delivered --> [*]
    failed --> [*]
```

---

## 11. `KioskView` (`pages/kiosk/KioskPage.tsx`) — 🟢 CONFIRMADO

**Origem:** `pages/kiosk/KioskPage.tsx:12-117` · **Valores:** `home`, `identify`, `schedule`, `barber_feedback`, `shop_feedback` (+ estado visual `showAmbient`)

```mermaid
stateDiagram-v2
    [*] --> home : boot do Totem / resetToHome
    home --> home_ambient : inatividade >= 15s (slides a cada 8s)
    home_ambient --> home : toque / handleActivity
    home --> identify : iniciar atendimento
    home --> schedule : agendamento
    home --> barber_feedback : avaliar profissional
    home --> shop_feedback : avaliar barbearia
    identify --> home : timeout add-on TOTEM_QR ou resetToHome
    schedule --> home : timeout ou conclusão
    barber_feedback --> home : timeout ou envio
    shop_feedback --> home : timeout ou envio
```

---

## 12. `OfflineQueueItem.status` (`src/lib/offline/offlineQueue.ts`) — 🟢 CONFIRMADO

**Origem:** `src/lib/offline/offlineQueue.ts:11-70`
**Invariante:** Ações financeiras (`payment`, `settle`, `finance`, `comanda_close`, `zero_close`, `commission`, `chef_club_credit`, `cash_closing`, `stock_movement`) são imediatamente classificadas como `'blocked'` na Fase 1 (`isOfflineActionBlockedForPhaseOne`).

```mermaid
stateDiagram-v2
    [*] --> pending : enqueueOfflineAction (ação não-financeira)
    [*] --> blocked : enqueueOfflineAction (ação financeira na Fase 1)
```
