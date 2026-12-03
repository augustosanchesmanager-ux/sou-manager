/**
 * [SMG][DOMAIN][GOALS] staffGoalsRepository
 *
 * Acesso a dados da tabela public.staff_goals com fallback gracioso
 * caso a migration local ainda não tenha sido aplicada no ambiente remoto.
 */

import { getSharedClient, logSupabaseError } from '../../services/supabaseClient';
import type { StaffGoalPeriodType, StaffGoalRecord } from './goalsHelpers';

export interface StaffGoalsFetchResult {
  goals: StaffGoalRecord[];
  schemaReady: boolean;
}

const isMissingTableError = (error: unknown): boolean => {
  const err = error as { code?: string; message?: string } | null;
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || msg.includes('staff_goals');
};

export async function fetchStaffGoals(tenantId: string): Promise<StaffGoalsFetchResult> {
  if (!tenantId) return { goals: [], schemaReady: true };
  const supabase = getSharedClient();

  const { data, error } = await supabase
    .from('staff_goals')
    .select('id, tenant_id, staff_id, period_type, revenue_goal, appointments_goal, product_sales_goal, avg_ticket_goal, active')
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingTableError(error)) {
      return { goals: [], schemaReady: false };
    }
    logSupabaseError('fetchStaffGoals', error);
    return { goals: [], schemaReady: true };
  }

  const goals: StaffGoalRecord[] = (data || []).map((row: any) => ({
    id: String(row.id),
    tenant_id: String(row.tenant_id),
    staff_id: String(row.staff_id),
    period_type: (row.period_type === 'weekly' ? 'weekly' : 'monthly') as StaffGoalPeriodType,
    revenue_goal: Number(row.revenue_goal || 0),
    appointments_goal: Number(row.appointments_goal || 0),
    product_sales_goal: Number(row.product_sales_goal || 0),
    avg_ticket_goal:
      row.avg_ticket_goal !== undefined && row.avg_ticket_goal !== null
        ? Number(row.avg_ticket_goal)
        : null,
    active: Boolean(row.active ?? true),
  }));

  return { goals, schemaReady: true };
}

export async function upsertStaffGoal(
  tenantId: string,
  input: Omit<StaffGoalRecord, 'id' | 'tenant_id'>,
): Promise<StaffGoalRecord> {
  if (!tenantId) throw new Error('tenantId obrigatório');
  const supabase = getSharedClient();

  const payload = {
    tenant_id: tenantId,
    staff_id: input.staff_id,
    period_type: input.period_type,
    revenue_goal: Number(input.revenue_goal) || 0,
    appointments_goal: Math.max(0, Math.floor(Number(input.appointments_goal) || 0)),
    product_sales_goal: Number(input.product_sales_goal) || 0,
    avg_ticket_goal:
      input.avg_ticket_goal !== undefined && input.avg_ticket_goal !== null
        ? Number(input.avg_ticket_goal)
        : null,
    active: input.active,
  };

  const { data, error } = await supabase
    .from('staff_goals')
    .upsert(payload, { onConflict: 'tenant_id,staff_id,period_type' })
    .select('id, tenant_id, staff_id, period_type, revenue_goal, appointments_goal, product_sales_goal, avg_ticket_goal, active')
    .single();

  if (error) {
    logSupabaseError('upsertStaffGoal', error);
    throw new Error(error.message || 'Erro ao salvar meta do profissional.');
  }

  return {
    id: String(data.id),
    tenant_id: String(data.tenant_id),
    staff_id: String(data.staff_id),
    period_type: (data.period_type === 'weekly' ? 'weekly' : 'monthly') as StaffGoalPeriodType,
    revenue_goal: Number(data.revenue_goal || 0),
    appointments_goal: Number(data.appointments_goal || 0),
    product_sales_goal: Number(data.product_sales_goal || 0),
    avg_ticket_goal:
      data.avg_ticket_goal !== undefined && data.avg_ticket_goal !== null
        ? Number(data.avg_ticket_goal)
        : null,
    active: Boolean(data.active ?? true),
  };
}
