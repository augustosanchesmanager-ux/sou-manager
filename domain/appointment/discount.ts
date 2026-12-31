/**
 * [SMG][DOMAIN][APPOINTMENT] discount
 *
 * Pure domain logic for pre-agreed appointment discounts (R$ or %).
 * Zero React/Supabase dependencies.
 */

export type AppointmentDiscountType = 'fixed' | 'percent';

export const APPOINTMENT_DISCOUNT_REASON_OTHER = 'Outro' as const;

export const APPOINTMENT_DISCOUNT_REASON_PRESETS = [
  'Valor combinado com cliente',
  'Fidelização / cliente recorrente',
  'Ajuste comercial',
  'Promoção',
  'Cortesia',
  'Erro operacional / compensação',
  'Autorizado pelo gestor',
  APPOINTMENT_DISCOUNT_REASON_OTHER,
] as const;

export function resolveAppointmentDiscountReason(
  preset: string,
  customNote?: string | null,
): string {
  const cleanPreset = (preset || '').trim();
  const cleanNote = (customNote || '').trim();
  if (!cleanPreset) return '';
  if (cleanPreset === APPOINTMENT_DISCOUNT_REASON_OTHER) {
    return cleanNote ? `${APPOINTMENT_DISCOUNT_REASON_OTHER}: ${cleanNote}` : '';
  }
  return cleanNote ? `${cleanPreset} — ${cleanNote}` : cleanPreset;
}

export function parseAppointmentDiscountReason(
  storedReason?: string | null,
): { preset: string; customNote: string } {
  const trimmed = (storedReason || '').trim();
  if (!trimmed) {
    return { preset: '', customNote: '' };
  }

  const otherPrefix = `${APPOINTMENT_DISCOUNT_REASON_OTHER}:`;
  if (trimmed.startsWith(otherPrefix)) {
    return {
      preset: APPOINTMENT_DISCOUNT_REASON_OTHER,
      customNote: trimmed.slice(otherPrefix.length).trim(),
    };
  }

  for (const preset of APPOINTMENT_DISCOUNT_REASON_PRESETS) {
    if (preset === APPOINTMENT_DISCOUNT_REASON_OTHER) continue;
    if (trimmed === preset) {
      return { preset, customNote: '' };
    }
    const separatorPrefix = `${preset} — `;
    if (trimmed.startsWith(separatorPrefix)) {
      return {
        preset,
        customNote: trimmed.slice(separatorPrefix.length).trim(),
      };
    }
  }

  return {
    preset: APPOINTMENT_DISCOUNT_REASON_OTHER,
    customNote: trimmed,
  };
}

export interface AppointmentDiscountSummary {
  grossTotal: number;
  discountType: AppointmentDiscountType;
  discountValue: number;
  discountAmount: number;
  netTotal: number;
}

export interface ValidateAppointmentDiscountInput {
  role?: string | null;
  type: AppointmentDiscountType;
  rawValue: number | string;
  reason?: string | null;
  grossTotal: number;
}

export type AppointmentDiscountValidationErrorCode =
  | 'FORBIDDEN'
  | 'REASON_REQUIRED'
  | 'INVALID_VALUE';

export interface ValidateAppointmentDiscountResult {
  valid: boolean;
  hasDiscount?: boolean;
  summary?: AppointmentDiscountSummary;
  reason?: string | null;
  code?: AppointmentDiscountValidationErrorCode;
  message?: string;
}

export interface ValidateCheckoutAppointmentDiscountChangeInput {
  role?: string | null;
  discountOrigin?: string | null;
  previousDiscount: number;
  nextDiscount: number;
  reason?: string | null;
}

export interface ValidateCheckoutAppointmentDiscountChangeResult {
  valid: boolean;
  changed?: boolean;
  reason?: string | null;
  code?: 'FORBIDDEN' | 'REASON_REQUIRED';
  message?: string;
}

const MANAGER_ROLES = new Set([
  'manager',
  'superadmin',
  'super_admin',
  'admin',
  'owner',
]);

export const roundCurrency = (value: number): number =>
  Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;

export function parseDiscountNumber(raw: number | string | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  if (typeof raw !== 'string') {
    return 0;
  }
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isManagerDiscountRole(role?: string | null): boolean {
  if (!role) return false;
  return MANAGER_ROLES.has(role.trim().toLowerCase());
}

export function calculateAppointmentDiscount(
  grossTotal: number,
  type: AppointmentDiscountType,
  rawValue: number | string,
): AppointmentDiscountSummary {
  const safeGross = Math.max(0, roundCurrency(grossTotal));
  const parsedValue = Math.max(0, parseDiscountNumber(rawValue));
  const normalizedType: AppointmentDiscountType = type === 'percent' ? 'percent' : 'fixed';

  const discountValue =
    normalizedType === 'percent'
      ? roundCurrency(Math.min(100, parsedValue))
      : roundCurrency(parsedValue);

  const rawAmount =
    normalizedType === 'percent'
      ? (safeGross * discountValue) / 100
      : discountValue;

  const discountAmount = roundCurrency(Math.min(safeGross, Math.max(0, rawAmount)));
  const netTotal = roundCurrency(Math.max(0, safeGross - discountAmount));

  return {
    grossTotal: safeGross,
    discountType: normalizedType,
    discountValue,
    discountAmount,
    netTotal,
  };
}

export function recalculatePreservedAppointmentDiscount(
  grossTotal: number,
  discountType?: AppointmentDiscountType | null,
  discountValue?: number | null,
  fallbackAmount?: number | null,
): number {
  const safeGross = Math.max(0, roundCurrency(grossTotal));
  const configuredValue = Math.max(0, Number(discountValue || 0));

  if (discountType === 'percent' && configuredValue > 0) {
    return calculateAppointmentDiscount(safeGross, 'percent', configuredValue).discountAmount;
  }
  if (discountType === 'fixed' && configuredValue > 0) {
    return calculateAppointmentDiscount(safeGross, 'fixed', configuredValue).discountAmount;
  }
  const safeFallback = Math.max(0, Number(fallbackAmount || 0));
  if (safeFallback > 0) {
    return roundCurrency(Math.min(safeGross, safeFallback));
  }
  return 0;
}

export function validateAppointmentDiscount(
  input: ValidateAppointmentDiscountInput,
): ValidateAppointmentDiscountResult {
  const parsedValue = parseDiscountNumber(input.rawValue);
  if (parsedValue < 0) {
    return {
      valid: false,
      code: 'INVALID_VALUE',
      message: 'O valor do desconto não pode ser negativo.',
    };
  }

  const summary = calculateAppointmentDiscount(input.grossTotal, input.type, parsedValue);
  const hasDiscount = parsedValue > 0 && summary.discountAmount > 0;

  if (!hasDiscount) {
    return {
      valid: true,
      hasDiscount: false,
      summary: {
        grossTotal: summary.grossTotal,
        discountType: summary.discountType,
        discountValue: 0,
        discountAmount: 0,
        netTotal: summary.grossTotal,
      },
      reason: null,
    };
  }

  if (!isManagerDiscountRole(input.role)) {
    return {
      valid: false,
      code: 'FORBIDDEN',
      message: 'Apenas gestores podem aplicar ou alterar desconto no agendamento.',
    };
  }

  const trimmedReason = (input.reason || '').trim();
  if (!trimmedReason) {
    return {
      valid: false,
      code: 'REASON_REQUIRED',
      message: 'Informe o motivo obrigatório para aplicar o desconto no agendamento.',
    };
  }

  return {
    valid: true,
    hasDiscount: true,
    summary,
    reason: trimmedReason,
  };
}

export function validateCheckoutAppointmentDiscountChange(
  input: ValidateCheckoutAppointmentDiscountChangeInput,
): ValidateCheckoutAppointmentDiscountChangeResult {
  const prev = Math.max(0, roundCurrency(input.previousDiscount));
  const next = Math.max(0, roundCurrency(input.nextDiscount));
  const changed = prev !== next;

  if (input.discountOrigin !== 'appointment' || !changed) {
    return { valid: true, changed, reason: (input.reason || '').trim() || null };
  }

  if (!isManagerDiscountRole(input.role)) {
    return {
      valid: false,
      code: 'FORBIDDEN',
      message: 'Somente gestor pode alterar ou remover o desconto do agendamento.',
    };
  }

  const trimmedReason = (input.reason || '').trim();
  if (!trimmedReason) {
    return {
      valid: false,
      code: 'REASON_REQUIRED',
      message: 'Informe um novo motivo para alterar ou remover o desconto do agendamento.',
    };
  }

  return { valid: true, changed: true, reason: trimmedReason };
}
