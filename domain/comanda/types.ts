/**
 * [SMG][DOMAIN][COMANDA] types
 *
 * Tipos centrais do domínio de comandas.
 */

export interface Comanda {
  id: string;
  tenant_id: string;
  client_id: string | null;
  /** Denormalized — NOT present in comandas select. Resolve via clients when needed. */
  client_name?: string | null;
  appointment_id: string | null;
  staff_id: string | null;
  status: string;
  total: number;
  discount?: number;
  discount_origin?: 'appointment' | 'checkout' | null;
  discount_reason?: string | null;
  discount_applied_by?: string | null;
  discount_applied_at?: string | null;
  payment_method: string | null;
  /** Explicit fiado marker (ADR-045): open comanda awaiting payment on receipt date. */
  is_fiado?: boolean;
  fiado_marked_at?: string | null;
  fiado_due_date?: string | null;
  fiado_note?: string | null;
  /** NOT a comandas column. Notes live on transactions/closure_note. */
  notes?: string | null;
  created_at: string;
  closed_at: string | null;
}

export interface ComandaItem {
  id: string;
  comanda_id: string;
  service_id: string | null;
  name: string;
  type: string;
  quantity: number;
  unit_price: number;
  total_price: number;
  staff_id: string | null;
  created_at: string;
}

export interface UpdateComandaInput {
  status?: string;
  total?: number;
  discount?: number;
  discount_origin?: 'appointment' | 'checkout' | null;
  discount_reason?: string | null;
  discount_applied_by?: string | null;
  discount_applied_at?: string | null;
  payment_method?: string | null;
  staff_id?: string | null;
  closed_at?: string | null;
  cancellation_type?: string | null;
  cancelled_at?: string | null;
  cancelled_by_user_id?: string | null;
  hidden_from_financial?: boolean;
  closure_note?: string | null;
  is_fiado?: boolean;
  fiado_marked_at?: string | null;
  fiado_due_date?: string | null;
  fiado_note?: string | null;
}

export interface ComandaListOptions {
  staffId?: string;
  status?: string;
  clientId?: string;
  appointmentId?: string;
  dateFrom?: string;
  dateTo?: string;
  ids?: string[];
}

export interface AppointmentComandaSummary {
  id: string;
  status: string;
  total: number;
}
