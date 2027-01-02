/**
 * [SMG][APPLICATION][APPOINTMENT] types
 *
 * Tipos compartilhados do AppointmentApplicationService.
 */

// ─── Params ───────────────────────────────────────────────────────

export interface CreateAppointmentParams {
    tenantId: string;
    appSlug: string;
    schema: string;
    userId: string;

    // Client
    clientId?: string;
    clientName: string;
    clientPhone?: string;

    // Staff
    staffId: string;

    // Services
    serviceIds: string[];
    serviceNames: string[];
    totalPrice: number;
    duration: number;

    // Schedule
    startTime: string;
    endTime: string;
    notes?: string;

    // Idempotency
    idempotencyKey: string;

    // Single-service only
    isOverbooked?: boolean;

    // Pre-agreed appointment discount (manager-only)
    discount?: {
        type: 'fixed' | 'percent';
        value: number;
        reason: string;
        actorRole?: string | null;
        actorUserId?: string | null;
    };
}

export interface UpdateAppointmentParams {
    tenantId: string;
    appointmentId: string;
    updates: {
        staff_id?: string | null;
        staff_name?: string;
        service_id?: string | null;
        service_name?: string;
        start_time?: string;
        end_time?: string;
        duration?: number;
        price?: number;
        notes?: string;
    };
    syncComandaStaff?: boolean;
}

export type ComandaSyncStatus = 'synced' | 'no_comanda' | 'blocked_closed' | 'blocked_payment';

export interface ComandaSyncResult {
    status: ComandaSyncStatus;
    comandaId?: string;
    comandaStatus?: 'open' | 'blocked';
    message?: string;
}

export interface ResolveFinalPriceParams {
    tenantId: string;
    serviceId: string;
    basePrice: number;
    promotions: Array<{
        target_type: 'all' | 'service';
        target_id?: string;
        discount_type: 'fixed' | 'percentage';
        discount_value: number;
    }>;
}

export interface OpenComandasByAppointment {
    [appointmentId: string]: string;
}

export interface CancelAppointmentParams {
    tenantId: string;
    appointmentId: string;
    cancellationType: 'client_request' | 'no_show' | 'registration_error' | 'test' | 'other';
    cancellationReason?: string;
    userId: string;
    /**
     * M4-P1: 'remarcar' preserva comandas com pagamento válido (cancela apenas as sem pagamento);
     * 'estornar' reverte pagamentos (append-only) e cancela todas. Obrigatório quando há pagamento válido.
     */
    paymentDecision?: 'remarcar' | 'estornar';
}

export interface RescheduleAppointmentParams {
    tenantId: string;
    appointmentId: string;
    newStaffId: string;
    newStaffName?: string;
    newStartTime: string;
    newEndTime: string;
}

export interface ChangeStatusParams {
    tenantId: string;
    appointmentId: string;
    newStatus: 'confirmed' | 'in_progress' | 'completed';
}

export interface CreateAppointmentResult {
    appointmentId: string;
    comandaId: string | null;
    totalPrice: number;
    discountAmount?: number;
}

// ─── Errors ──────────────────────────────────────────────────────

export class AppointmentError extends Error {
    constructor(
        message: string,
        public readonly code?: string,
        public readonly cause?: unknown,
    ) {
        super(message);
        this.name = 'AppointmentError';
    }
}
