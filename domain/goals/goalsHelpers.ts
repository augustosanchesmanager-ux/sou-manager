/**
 * [SMG][DOMAIN][GOALS] goalsHelpers
 *
 * Funções puras de validação, consolidação de metas da equipe e RBAC
 * para a Central de Metas (Frente 4).
 */

import { roundCents } from '../payout/money';
import type { ProductGoalTemplate } from '../productGoals/types';

export type StaffGoalPeriodType = 'weekly' | 'monthly';

export interface StaffGoalRecord {
  id?: string;
  tenant_id?: string;
  staff_id: string;
  period_type: StaffGoalPeriodType;
  revenue_goal: number;
  appointments_goal: number;
  product_sales_goal: number;
  avg_ticket_goal?: number | null;
  active: boolean;
}

export interface GoalParseResult {
  value: number;
  valid: boolean;
  error?: string;
}

export interface TeamGoalsConsolidation {
  periodType: StaffGoalPeriodType;
  totalRevenueGoal: number;
  totalAppointmentsGoal: number;
  totalProductSalesGoal: number;
  configuredStaffCount: number;
}

/**
 * Parses localized monetary goal inputs ("12.500,50", "1250.50", "R$ 500,00"),
 * rejecting negative values and NaN.
 */
export function parseLocalizedCurrency(value: string | number): GoalParseResult {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) {
      return { value: 0, valid: false, error: 'Informe um valor monetário maior ou igual a zero.' };
    }
    return { value: roundCents(value), valid: true };
  }

  const raw = String(value ?? '').trim().replace(/R\$/gi, '').replace(/\s+/g, '');
  if (!raw) {
    return { value: 0, valid: true };
  }

  let normalized = raw;
  const hasComma = raw.includes(',');
  const hasDot = raw.includes('.');
  if (hasComma && hasDot) {
    if (raw.lastIndexOf(',') > raw.lastIndexOf('.')) {
      normalized = raw.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = raw.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = raw.replace(',', '.');
  }

  if (!/^-?\d+(\.\d+)?$/.test(normalized)) {
    return { value: 0, valid: false, error: 'Valor numérico inválido (ex.: 1500,00).' };
  }

  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { value: 0, valid: false, error: 'O valor não pode ser negativo.' };
  }

  return { value: roundCents(parsed), valid: true };
}

/**
 * Parses non-negative integer goal quantities (e.g. appointments, clients).
 */
export function parseGoalInteger(value: string | number): GoalParseResult {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
      return { value: 0, valid: false, error: 'Informe um número inteiro maior ou igual a zero.' };
    }
    return { value, valid: true };
  }

  const raw = String(value ?? '').trim();
  if (!raw) {
    return { value: 0, valid: true };
  }

  if (!/^-?\d+$/.test(raw)) {
    return { value: 0, valid: false, error: 'Informe apenas números inteiros.' };
  }

  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return { value: 0, valid: false, error: 'A quantidade não pode ser negativa.' };
  }

  return { value: parsed, valid: true };
}

/**
 * Consolidates individual goals strictly for productive staff members and
 * matching period_type (never mixing weekly and monthly goals).
 */
export function consolidateTeamGoals(params: {
  staffGoals: StaffGoalRecord[];
  productiveStaffIds: Set<string>;
  periodType: StaffGoalPeriodType;
}): TeamGoalsConsolidation {
  const { staffGoals, productiveStaffIds, periodType } = params;
  let totalRevenueGoal = 0;
  let totalAppointmentsGoal = 0;
  let totalProductSalesGoal = 0;
  const seenStaff = new Set<string>();

  for (const goal of staffGoals) {
    if (!goal.active) continue;
    if (goal.period_type !== periodType) continue;
    if (!productiveStaffIds.has(goal.staff_id)) continue;

    seenStaff.add(goal.staff_id);
    totalRevenueGoal += Math.max(0, Number(goal.revenue_goal) || 0);
    totalAppointmentsGoal += Math.max(0, Math.floor(Number(goal.appointments_goal) || 0));
    totalProductSalesGoal += Math.max(0, Number(goal.product_sales_goal) || 0);
  }

  return {
    periodType,
    totalRevenueGoal: roundCents(totalRevenueGoal),
    totalAppointmentsGoal,
    totalProductSalesGoal: roundCents(totalProductSalesGoal),
    configuredStaffCount: seenStaff.size,
  };
}

export function canManageGoals(accessRole: string, canAccessSuperAdmin: boolean): boolean {
  return canAccessSuperAdmin || accessRole === 'manager' || accessRole === 'superadmin';
}

export function canViewCompanyGoals(accessRole: string, canAccessSuperAdmin: boolean): boolean {
  return canManageGoals(accessRole, canAccessSuperAdmin);
}

/**
 * Filters staff goals visible to the current user:
 * - Managers/Superadmins see all goals
 * - Barbers see only their own active goal (by staffId)
 * - Receptionists/others see none
 */
export function filterVisibleStaffGoalsForUser(params: {
  goals: StaffGoalRecord[];
  accessRole: string;
  canAccessSuperAdmin: boolean;
  currentStaffId: string | null;
}): StaffGoalRecord[] {
  const { goals, accessRole, canAccessSuperAdmin, currentStaffId } = params;
  if (canManageGoals(accessRole, canAccessSuperAdmin)) {
    return goals;
  }
  if (accessRole === 'barber' && currentStaffId) {
    return goals.filter((g) => g.active && g.staff_id === currentStaffId);
  }
  return [];
}

/**
 * Filters motivational campaigns visible to the current user:
 * - Managers/Superadmins see all campaigns (active and inactive)
 * - Barbers see active campaigns targeting 'barber' or 'all'
 * - Receptionists see active campaigns targeting 'receptionist' or 'all'
 */
export function filterVisibleCampaignsForUser(params: {
  templates: ProductGoalTemplate[];
  accessRole: string;
  canAccessSuperAdmin: boolean;
}): ProductGoalTemplate[] {
  const { templates, accessRole, canAccessSuperAdmin } = params;
  if (canManageGoals(accessRole, canAccessSuperAdmin)) {
    return templates;
  }
  if (accessRole === 'barber') {
    return templates.filter((t) => t.active && (t.targetRole === 'barber' || t.targetRole === 'all'));
  }
  if (accessRole === 'receptionist') {
    return templates.filter((t) => t.active && (t.targetRole === 'receptionist' || t.targetRole === 'all'));
  }
  return [];
}
