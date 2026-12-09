# Fluxograma — Módulo `schedule-public-booking`

> Gerado pelo agente **Archaeologist** (Reversa) em `2026-12-05` | Confiança: `🟢 CONFIRMADO`

## 1. Fluxo Público de Agendamento Online (`PublicBookingPage` + RPCs)

```mermaid
flowchart TD
    Visit["Cliente acessa link público da barbearia"] --> ClientAnon["getPublicAnonymousClient() (sem sessão admin)"]
    ClientAnon --> GetProfile["RPC get_public_tenant_profile(tenantIdentifier)"]
    GetProfile --> Enabled{"booking_enabled = true?"}
    Enabled -->|"Não"| DisabledUI["Exibe agendamento público desabilitado"]
    Enabled -->|"Sim"| SelectSvcStaff["Seleciona serviços + profissional + data"]

    SelectSvcStaff --> GetSlots["RPC get_public_available_slots(tenant, staff, services, date)"]
    GetSlots --> HorizonCheck{"Data dentro do horizonte e expediente?"}
    HorizonCheck -->|"Não"| EmptySlots["slots = [], has_shorter_slots = false"]
    HorizonCheck -->|"Sim"| ComputeGrid["Grade âncora + antecedência mínima + buffer híbrido 1x"]
    ComputeGrid --> HasSlots{"Retornou slots?"}
    HasSlots -->|"Não"| ShorterCheck["Verifica early-exit serviço mais curto -> has_shorter_slots"]
    HasSlots -->|"Sim"| PhoneLookup["Usuário informa telefone -> lookup_public_booking_client()"]

    PhoneLookup --> SameDay{"Já possui reserva no mesmo dia?"}
    SameDay -->|"Sim"| DepFlow["Exige beneficiary_name ou dependent_client_id"]
    SameDay -->|"Não"| CreateRpc["RPC create_public_booking(idempotency_key)"]
    DepFlow --> CreateRpc

    CreateRpc --> RpcOutcome{"Resultado PostgreSQL"}
    RpcOutcome -->|"23P01 / slot_occupied"| ErrOccupied["Mapeia PublicBookingError('slot_occupied')"]
    RpcOutcome -->|"same_day_booking_limit"| ErrSameDay["Exige beneficiário/dependente"]
    RpcOutcome -->|"Sucesso"| Voucher["Retorna appointment_id + public_token (1x) + status confirmed/pending"]
```

## 2. Ciclo de Vida Interno e Cancelamento com Pagamento (`lifecycle.ts`)

```mermaid
flowchart TD
    StartCreate["createAppointment(params)"] --> ValidateInput{"clientName e serviceIds válidos?"}
    ValidateInput -->|"Não"| ThrowVal["AppointmentError('VALIDATION_ERROR')"]
    ValidateInput -->|"Sim"| CheckTTFA["Lê tenant.first_appointment_at (best-effort)"]
    CheckTTFA --> MultiCheck{"serviceIds.length > 1?"}
    MultiCheck -->|"Sim"| RpcMulti["RPC create_appointment_with_services"]
    MultiCheck -->|"Não"| RpcSingle["RPC create_appointment_with_comanda"]
    RpcMulti --> EmitCreated["Publica AppointmentCreated no EventBus"]
    RpcSingle --> EmitCreated
    EmitCreated --> FirstApt{"Era o primeiro agendamento?"}
    FirstApt -->|"Sim"| EmitTTFA["Publica TenantFirstAppointmentReached (ttfaMs)"]
    FirstApt -->|"Não"| DoneCreate["Retorna appointmentId + comandaId + totalPrice"]

    StartCancel["cancelAppointment(params)"] --> MarkApt["appointmentRepository.cancel (cancelled/no_show + hidden se test/erro)"]
    MarkApt --> ListComandas["Lista comandas open/blocked vinculadas"]
    ListComandas --> CheckPay["RPC check_comanda_has_valid_payments para cada comanda"]
    CheckPay --> HasPay{"Há pagamento válido sem estorno?"}
    HasPay -->|"Sim e sem paymentDecision"| ThrowPay["Throw PAYMENT_DECISION_REQUIRED"]
    HasPay -->|"Sim + remarcar"| KeepPaid["Preserva comanda paga (mantém open/blocked)"]
    HasPay -->|"Sim + estornar"| ReversePay["RPC reverse_comanda_payment -> cancela comanda"]
    HasPay -->|"Não"| CancelComanda["Atualiza comanda para cancelled"]
    KeepPaid --> EmitCancel["Publica AppointmentCancelled"]
    ReversePay --> EmitCancel
    CancelComanda --> EmitCancel
```
