/**
 * [SMG][APPLICATION][APPOINTMENT] lifecycle
 *
 * Operações de ciclo de vida: create, update, cancel.
 *
 * 4.7.4: Refactored to use domain repositories instead of direct Supabase calls.
 */

import { appointmentRepository } from '../../domain/appointment/repository';
import { appointmentRpcRepository } from '../../domain/appointment/rpc-repository';
import { comandaRepository } from '../../domain/comanda/repository';
import { serviceRepository } from '../../domain/service/repository';
import { tenantRepository } from '../../domain/tenant/repository';
import { appEventBus } from '../../domain/events/app-bus';
import { createEvent } from '../../domain/events/types';
import type { AppointmentCreatedEvent, AppointmentCancelledEvent, TenantFirstAppointmentReachedEvent } from '../../domain/events/types';
import type {
    CreateAppointmentParams,
    CreateAppointmentResult,
    UpdateAppointmentParams,
    CancelAppointmentParams,
    ResolveFinalPriceParams,
    ComandaSyncResult,
} from './types';
import { AppointmentError } from './types';
import { syncComandaForAppointmentUpdate } from './comandaSync';
import { validateAppointmentDiscount } from '../../domain/appointment/discount';

export async function createAppointment(params: CreateAppointmentParams): Promise<CreateAppointmentResult> {
    const {
        tenantId, clientId, clientName, clientPhone, staffId,
        serviceIds, totalPrice,
        startTime, endTime, notes, idempotencyKey, isOverbooked,
        discount,
    } = params;

    if (!clientName.trim()) {
        throw new AppointmentError('Nome do cliente é obrigatório.', 'VALIDATION_ERROR');
    }
    if (!staffId || !staffId.trim()) {
        throw new AppointmentError('Selecione um profissional para o agendamento.', 'VALIDATION_ERROR');
    }
    if (serviceIds.length === 0) {
        throw new AppointmentError('Pelo menos um serviço é obrigatório.', 'VALIDATION_ERROR');
    }

    let validatedDiscount: { type: 'fixed' | 'percent'; value: number; reason: string; amount: number } | null = null;
    if (discount && Number(discount.value) > 0) {
        const check = validateAppointmentDiscount({
            role: discount.actorRole,
            type: discount.type,
            rawValue: discount.value,
            reason: discount.reason,
            grossTotal: totalPrice,
        });
        if (!check.valid) {
            throw new AppointmentError(check.message, 'VALIDATION_ERROR');
        }
        if (check.hasDiscount && check.reason) {
            validatedDiscount = {
                type: check.summary.discountType,
                value: check.summary.discountValue,
                reason: check.reason,
                amount: check.summary.discountAmount,
            };
        }
    }

    const isMultiService = serviceIds.length > 1;
    const rpcName = isMultiService
        ? 'create_appointment_with_services'
        : 'create_appointment_with_comanda';

    // TTFA (Time to First Appointment): se o tenant ainda não tem o primeiro
    // agendamento, publicamos TenantFirstAppointmentReached após a criação.
    // A coluna tenants.first_appointment_at é gravada por trigger no banco
    // (fonte de verdade); o evento é a observabilidade do KPI (best-effort).
    // Um fallback aqui nunca pode bloquear a criação do agendamento.
    let wasFirstAppointment = false;
    let tenantCreatedAt: string | null = null;
    try {
        const tenantBefore = await tenantRepository.getById(tenantId);
        wasFirstAppointment = Boolean(tenantBefore && !tenantBefore.first_appointment_at);
        tenantCreatedAt = tenantBefore?.created_at ?? null;
    } catch (err) {
        console.warn('[SMG][APPOINTMENT][CREATE] Falha ao ler tenant para TTFA (best-effort):', err);
    }

    const rpcParams: Record<string, unknown> = {
        p_tenant_id: tenantId,
        p_client_id: clientId || null,
        p_client_name: clientName.trim(),
        p_client_phone: clientPhone || null,
        p_staff_id: staffId,
        p_start_time: startTime,
        p_notes: notes || null,
        p_idempotency_key: idempotencyKey,
    };

    if (isMultiService) {
        rpcParams.p_services = serviceIds.map((id) => ({ service_id: id }));
    } else {
        rpcParams.p_service_id = serviceIds[0] || null;
        rpcParams.p_price = totalPrice;
        rpcParams.p_is_overbooked = isOverbooked || false;
    }

    if (validatedDiscount) {
        rpcParams.p_discount_type = validatedDiscount.type;
        rpcParams.p_discount_value = validatedDiscount.value;
        rpcParams.p_discount_reason = validatedDiscount.reason;
    }

    const { data, error } = await appointmentRpcRepository.createAppointmentRpc(rpcName, rpcParams);

    if (error) {
        console.error('[SMG][APPOINTMENT][CREATE] RPC failed:', error);
        throw new AppointmentError(
            `Falha ao criar agendamento: ${error.message}`,
            'RPC_ERROR',
            error,
        );
    }

    const result = data as any;

    const appointmentId = result?.appointment_id || result?.id || '';
    const comandaId = result?.comanda_id || null;

    // Publish domain event
    await appEventBus.publish(createEvent<AppointmentCreatedEvent>({
        eventType: 'AppointmentCreated',
        aggregateId: appointmentId,
        aggregateType: 'appointment',
        payload: {
            appointmentId,
            clientId: clientId || undefined,
            staffId,
            serviceIds,
            startTime,
            endTime,
            price: totalPrice,
            hasComanda: Boolean(comandaId),
            comandaId: comandaId || undefined,
        },
        metadata: {
            tenantId,
            correlationId: idempotencyKey,
            source: 'AppointmentApplicationService',
        },
    }));

    // TTFA: primeiro agendamento do tenant → evento para observabilidade/analytics
    if (wasFirstAppointment) {
        const ttfaMs = Math.max(0, Date.now() - new Date(tenantCreatedAt ?? Date.now()).getTime());
        await appEventBus.publish(createEvent<TenantFirstAppointmentReachedEvent>({
            eventType: 'TenantFirstAppointmentReached',
            aggregateId: tenantId,
            aggregateType: 'tenant',
            payload: {
                tenantId,
                appointmentId,
                ttfaMs,
            },
            metadata: {
                tenantId,
                correlationId: idempotencyKey,
                source: 'AppointmentApplicationService',
            },
        }));
    }

    const resolvedDiscountAmount = Number(result?.discount_amount ?? validatedDiscount?.amount ?? 0);
    return {
        appointmentId,
        comandaId,
        totalPrice: result?.total_price ?? (validatedDiscount ? Math.max(0, totalPrice - validatedDiscount.amount) : totalPrice),
        ...(resolvedDiscountAmount > 0 ? { discountAmount: resolvedDiscountAmount } : {}),
    };
}

export async function updateAppointment(params: UpdateAppointmentParams): Promise<ComandaSyncResult> {
    const { tenantId, appointmentId, updates, syncComandaStaff } = params;

    if (!appointmentId) {
        throw new AppointmentError('ID do agendamento é obrigatório.', 'VALIDATION_ERROR');
    }

    const hasSyncFields =
        updates.staff_id !== undefined ||
        updates.service_id !== undefined ||
        updates.service_name !== undefined ||
        updates.price !== undefined ||
        updates.start_time !== undefined;

    if (!syncComandaStaff || !hasSyncFields) {
        await appointmentRepository.update(appointmentId, updates, tenantId);
        return { status: 'no_comanda' };
    }

    let previous = null;
    try {
        previous = (await appointmentRepository.get(appointmentId, tenantId)) ?? null;
    } catch {
        previous = null;
    }

    const hasProtectedChanges = previous
        ? (updates.staff_id !== undefined && updates.staff_id !== previous.staff_id) ||
          (updates.service_id !== undefined && updates.service_id !== previous.service_id) ||
          (updates.service_name !== undefined && updates.service_name !== previous.service_name) ||
          (updates.price !== undefined && Number(updates.price) !== Number(previous.price))
        : updates.staff_id !== undefined ||
          updates.service_id !== undefined ||
          updates.service_name !== undefined ||
          updates.price !== undefined;

    const hasScheduleChanges = previous
        ? updates.start_time !== undefined && updates.start_time !== previous.start_time
        : updates.start_time !== undefined;

    if (!hasProtectedChanges && !hasScheduleChanges) {
        await appointmentRepository.update(appointmentId, updates, tenantId);
        return { status: 'no_comanda' };
    }

    let comandas: Awaited<ReturnType<typeof comandaRepository.list>> = [];
    try {
        comandas = (await comandaRepository.list(tenantId, { appointmentId })) || [];
    } catch (err) {
        console.warn('[SMG][APPOINTMENT][UPDATE] Falha ao listar comandas vinculadas:', {
            appointmentId,
            error: err,
        });
    }

    const finalizedComanda = comandas.find((c) => ['paid', 'closed', 'billed'].includes(c.status));
    if (finalizedComanda && hasProtectedChanges) {
        if (updates.notes !== undefined && (!previous || updates.notes !== previous.notes)) {
            await appointmentRepository.update(appointmentId, { notes: updates.notes }, tenantId);
        }
        return {
            status: 'blocked_closed',
            comandaId: finalizedComanda.id,
            message: 'Comanda vinculada já foi finalizada/liquidada. Ajustes de serviço, valor ou profissional exigem reabertura contábil prévia da comanda.',
        };
    }

    await appointmentRepository.update(appointmentId, updates, tenantId);

    try {
        return await syncComandaForAppointmentUpdate({
            tenantId,
            appointmentId,
            staffId: updates.staff_id,
            serviceId: updates.service_id,
            serviceName: updates.service_name,
            unitPrice: updates.price,
            startTime: updates.start_time,
            previousAppointment: previous,
            comandas,
        });
    } catch (err) {
        console.warn('[SMG][APPOINTMENT][UPDATE] Falha ao sync comanda:', {
            appointmentId,
            error: err,
        });
        return { status: 'no_comanda' };
    }
}

export async function resolveFinalPrice(params: ResolveFinalPriceParams): Promise<number> {
    const { tenantId, serviceId, basePrice, promotions } = params;

    const servicePrice = await serviceRepository.getPrice(serviceId);
    let finalPrice = servicePrice || basePrice || 0;

    const promo = promotions.find(p =>
        (p.target_type === 'all') ||
        (p.target_type === 'service' && p.target_id === serviceId)
    );

    if (promo) {
        if (promo.discount_type === 'fixed') {
            finalPrice = Math.max(0, finalPrice - promo.discount_value);
        } else {
            finalPrice = finalPrice * (1 - (promo.discount_value / 100));
        }
    }

    return finalPrice;
}

export async function cancelAppointment(params: CancelAppointmentParams): Promise<void> {
    const { tenantId, appointmentId, cancellationType, cancellationReason, userId, paymentDecision } = params;

    if (!appointmentId) {
        throw new AppointmentError('ID do agendamento é obrigatório.', 'VALIDATION_ERROR');
    }

    const status = cancellationType === 'no_show' ? 'no_show' : 'cancelled';
    const hiddenFromSchedule = cancellationType === 'registration_error' || cancellationType === 'test';

    await appointmentRepository.cancel(appointmentId, {
        status,
        cancellation_reason: cancellationReason || null,
        cancellation_type: cancellationType,
        hidden_from_schedule: hiddenFromSchedule,
        cancelled_at: new Date().toISOString(),
        cancelled_by_user_id: userId,
    }, tenantId);

    const openComandas = await comandaRepository.list(tenantId, {
        appointmentId,
        status: 'open',
    });
    const blockedComandas = await comandaRepository.list(tenantId, {
        appointmentId,
        status: 'blocked',
    });

    const seen = new Set<string>();
    const comandas = [...openComandas, ...blockedComandas].filter((c) => {
        if (!c.id || seen.has(c.id)) return false;
        seen.add(c.id);
        return true;
    });

    // M4-P1: detecta comandas com pagamento válido (comanda_payments sem reversed_at).
    // Se houver pagamento, o cancelamento exige decisão explícita: REMARCAR ou ESTORNAR.
    const comandasWithPayment: typeof comandas = [];
    for (const comanda of comandas) {
        try {
            const { data: paymentCheck } = await appointmentRpcRepository.checkComandaHasValidPayments(
                tenantId,
                comanda.id,
            );
            if (paymentCheck && paymentCheck.has_valid_payments === true) {
                comandasWithPayment.push(comanda);
            }
        } catch (err) {
            console.warn('[SMG][APPOINTMENT][CANCEL] Falha ao verificar pagamentos da comanda:', {
                comandaId: comanda.id,
                appointmentId,
                error: err,
            });
        }
    }

    if (comandasWithPayment.length > 0 && !paymentDecision) {
        throw new AppointmentError(
            'Pagamento detectado nas comandas vinculadas. Escolha REMARCAR (manter pagamento) ou ESTORNAR (reembolsar) antes de cancelar.',
            'PAYMENT_DECISION_REQUIRED',
        );
    }

    const failedComandas: string[] = [];

    for (const comanda of comandas) {
        if (comanda.status === 'cancelled') {
            continue;
        }

        // M4-P1 'remarcar': preserva comandas com pagamento válido (mantém open/blocked).
        if (paymentDecision === 'remarcar' && comandasWithPayment.some((c) => c.id === comanda.id)) {
            continue;
        }

        // M4-P1 'estornar': reverte pagamento antes de cancelar a comanda (append-only).
        if (paymentDecision === 'estornar' && comandasWithPayment.some((c) => c.id === comanda.id)) {
            try {
                const { data: paymentSummary } = await appointmentRpcRepository.getComandaPaymentSummary(
                    tenantId,
                    comanda.id,
                );
                const payments = paymentSummary?.payments || [];
                for (const payment of payments) {
                    await appointmentRpcRepository.reverseComandaPayment({
                        tenantId,
                        comandaPaymentId: payment.id,
                        motivo: cancellationReason || `Cancelamento de agendamento (${cancellationType})`,
                        refundMethod: 'internal_credit',
                        actorId: userId,
                    });
                }
            } catch (err) {
                console.warn('[SMG][APPOINTMENT][CANCEL] Falha ao estornar pagamento da comanda:', {
                    comandaId: comanda.id,
                    appointmentId,
                    error: err,
                });
                failedComandas.push(comanda.id);
                continue;
            }
        }

        try {
            await comandaRepository.update(comanda.id, {
                status: 'cancelled',
                cancellation_type: cancellationType,
                cancelled_at: new Date().toISOString(),
                cancelled_by_user_id: userId,
                closure_note: cancellationReason || null,
            }, tenantId);
        } catch (err) {
            console.warn('[SMG][APPOINTMENT][CANCEL] Falha ao cancelar comanda vinculada:', {
                comandaId: comanda.id,
                appointmentId,
                error: err,
            });
            failedComandas.push(comanda.id);
        }
    }

    // Publish domain event
    await appEventBus.publish(createEvent<AppointmentCancelledEvent>({
        eventType: 'AppointmentCancelled',
        aggregateId: appointmentId,
        aggregateType: 'appointment',
        payload: {
            appointmentId,
            staffId: '',
            cancelledBy: userId,
            reason: cancellationReason,
            hadComanda: comandas.length > 0,
            comandaId: comandas[0]?.id,
            comandaCancelFailed: failedComandas.length > 0,
            failedComandaIds: failedComandas.length > 0 ? failedComandas : undefined,
        },
        metadata: {
            tenantId,
            source: 'AppointmentApplicationService',
        },
    }));
}
