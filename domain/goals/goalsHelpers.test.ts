import { describe, it, expect } from 'vitest';
import {
  canManageGoals,
  canViewCompanyGoals,
  consolidateTeamGoals,
  filterVisibleCampaignsForUser,
  filterVisibleStaffGoalsForUser,
  parseGoalInteger,
  parseLocalizedCurrency,
  type StaffGoalRecord,
} from './goalsHelpers';
import { evaluateProductGoalTiers } from '../productGoals/evaluateProductGoalTiers';
import type { ProductGoalTemplate } from '../productGoals/types';

describe('domain/goals/goalsHelpers', () => {
  describe('parseLocalizedCurrency & parseGoalInteger', () => {
    it('should_parse_brazilian_and_dot_monetary_inputs_and_reject_negatives', () => {
      expect(parseLocalizedCurrency('12.500,50')).toEqual({ value: 12500.5, valid: true });
      expect(parseLocalizedCurrency('1500.75')).toEqual({ value: 1500.75, valid: true });
      expect(parseLocalizedCurrency('R$ 300,00')).toEqual({ value: 300, valid: true });
      expect(parseLocalizedCurrency('')).toEqual({ value: 0, valid: true });

      expect(parseLocalizedCurrency('-100').valid).toBe(false);
      expect(parseLocalizedCurrency('abc').valid).toBe(false);
      expect(parseLocalizedCurrency(Number.NaN).valid).toBe(false);
    });

    it('should_parse_non_negative_integers_only', () => {
      expect(parseGoalInteger('350')).toEqual({ value: 350, valid: true });
      expect(parseGoalInteger(0)).toEqual({ value: 0, valid: true });
      expect(parseGoalInteger('-5').valid).toBe(false);
      expect(parseGoalInteger('12.5').valid).toBe(false);
    });
  });

  describe('consolidateTeamGoals', () => {
    it('should_sum_only_productive_active_staff_for_the_selected_period', () => {
      const staffGoals: StaffGoalRecord[] = [
        { staff_id: 'b1', period_type: 'monthly', revenue_goal: 8000, appointments_goal: 120, product_sales_goal: 1000, active: true },
        { staff_id: 'b2', period_type: 'monthly', revenue_goal: 7000, appointments_goal: 100, product_sales_goal: 800, active: true },
        // Weekly goal must NOT mix with monthly
        { staff_id: 'b1', period_type: 'weekly', revenue_goal: 2000, appointments_goal: 30, product_sales_goal: 250, active: true },
        // Non-productive staff must be ignored
        { staff_id: 'rec-1', period_type: 'monthly', revenue_goal: 5000, appointments_goal: 50, product_sales_goal: 500, active: true },
        // Inactive goal must be ignored
        { staff_id: 'b3', period_type: 'monthly', revenue_goal: 4000, appointments_goal: 60, product_sales_goal: 400, active: false },
      ];

      const productiveIds = new Set(['b1', 'b2', 'b3']);
      const monthly = consolidateTeamGoals({
        staffGoals,
        productiveStaffIds: productiveIds,
        periodType: 'monthly',
      });

      expect(monthly).toEqual({
        periodType: 'monthly',
        totalRevenueGoal: 15000,
        totalAppointmentsGoal: 220,
        totalProductSalesGoal: 1800,
        configuredStaffCount: 2,
      });

      const weekly = consolidateTeamGoals({
        staffGoals,
        productiveStaffIds: productiveIds,
        periodType: 'weekly',
      });
      expect(weekly.totalRevenueGoal).toBe(2000);
      expect(weekly.totalAppointmentsGoal).toBe(30);
    });
  });

  describe('RBAC visibility rules', () => {
    const goals: StaffGoalRecord[] = [
      { staff_id: 'b1', period_type: 'monthly', revenue_goal: 8000, appointments_goal: 120, product_sales_goal: 1000, active: true },
      { staff_id: 'b2', period_type: 'monthly', revenue_goal: 7000, appointments_goal: 100, product_sales_goal: 800, active: true },
    ];

    const campaigns: ProductGoalTemplate[] = [
      { id: 'c1', tenantId: 't1', name: 'Barbeiros Ouro', targetRole: 'barber', periodType: 'monthly', baseGoalAmount: 1000, tiers: [], active: true },
      { id: 'c2', tenantId: 't1', name: 'Recepção VIP', targetRole: 'receptionist', periodType: 'monthly', baseGoalAmount: 1500, tiers: [], active: true },
      { id: 'c3', tenantId: 't1', name: 'Geral Inativa', targetRole: 'all', periodType: 'monthly', baseGoalAmount: 500, tiers: [], active: false },
    ];

    it('should_allow_manager_and_superadmin_full_access', () => {
      expect(canManageGoals('manager', false)).toBe(true);
      expect(canViewCompanyGoals('manager', false)).toBe(true);
      expect(
        filterVisibleStaffGoalsForUser({ goals, accessRole: 'manager', canAccessSuperAdmin: false, currentStaffId: null }),
      ).toHaveLength(2);
      expect(
        filterVisibleCampaignsForUser({ templates: campaigns, accessRole: 'manager', canAccessSuperAdmin: false }),
      ).toHaveLength(3);
    });

    it('should_restrict_barber_to_own_active_goals_and_active_barber_campaigns_readonly', () => {
      expect(canManageGoals('barber', false)).toBe(false);
      expect(canViewCompanyGoals('barber', false)).toBe(false);

      const visibleGoals = filterVisibleStaffGoalsForUser({
        goals,
        accessRole: 'barber',
        canAccessSuperAdmin: false,
        currentStaffId: 'b1',
      });
      expect(visibleGoals.map((g) => g.staff_id)).toEqual(['b1']);

      const visibleCampaigns = filterVisibleCampaignsForUser({
        templates: campaigns,
        accessRole: 'barber',
        canAccessSuperAdmin: false,
      });
      expect(visibleCampaigns.map((c) => c.id)).toEqual(['c1']);
    });

    it('should_restrict_receptionist_to_active_receptionist_campaigns_and_no_barber_goals', () => {
      expect(canManageGoals('receptionist', false)).toBe(false);
      expect(
        filterVisibleStaffGoalsForUser({ goals, accessRole: 'receptionist', canAccessSuperAdmin: false, currentStaffId: 'rec-1' }),
      ).toEqual([]);
      expect(
        filterVisibleCampaignsForUser({ templates: campaigns, accessRole: 'receptionist', canAccessSuperAdmin: false }).map((c) => c.id),
      ).toEqual(['c2']);
    });
  });

  describe('evaluateProductGoalTiers compatibility', () => {
    it('should_preserve_non_cumulative_tier_evaluation', () => {
      const evaluation = evaluateProductGoalTiers({
        soldAmount: 1500,
        baseGoalAmount: 1000,
        tiers: [
          {
            id: 't1',
            label: 'Meta Batida',
            triggerType: 'goal_percent',
            thresholdValue: 100,
            rewardType: 'fixed_brl',
            rewardValue: 100,
            percentBase: 'total_sold',
          },
          {
            id: 't2',
            label: 'Super Meta',
            triggerType: 'goal_percent',
            thresholdValue: 150,
            rewardType: 'fixed_brl',
            rewardValue: 250,
            percentBase: 'total_sold',
          },
        ],
      });

      expect(evaluation.progressPct).toBe(100);
      expect(evaluation.bonusAmount).toBe(250);
      expect(evaluation.achievedTier?.label).toBe('Super Meta');
    });
  });
});
