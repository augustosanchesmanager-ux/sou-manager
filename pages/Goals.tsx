import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, Lock, Plus, Save, Target, Trash2, Trophy, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { staffRepository } from '../domain/staff/repository';
import type { StaffMember } from '../domain/staff/types';
import { tenantGoalsRepository } from '../domain/tenantGoals/repository';
import {
  fetchProductGoalTemplates,
  upsertProductGoalTemplate,
  deleteProductGoalTemplate,
} from '../domain/productGoals/productGoalsRepository';
import type {
  ProductGoalPeriod,
  ProductGoalTargetRole,
  ProductGoalTemplate,
  ProductGoalTier,
} from '../domain/productGoals/types';
import {
  canManageGoals,
  canViewCompanyGoals,
  consolidateTeamGoals,
  filterVisibleCampaignsForUser,
  filterVisibleStaffGoalsForUser,
  parseGoalInteger,
  parseLocalizedCurrency,
  type StaffGoalPeriodType,
  type StaffGoalRecord,
} from '../domain/goals/goalsHelpers';
import { fetchStaffGoals, upsertStaffGoal } from '../domain/goals/staffGoalsRepository';
import { filterProductiveStaff } from '../src/modules/bi/biAnalyticsHelpers';
import { createEmptyTier, ProductGoalTiersEditor } from '../components/staff/ProductGoalTiersEditor';
import { formatCurrency } from '../shared/format/currency';
import Toast from '../components/Toast';

type GoalsTab = 'company' | 'team' | 'campaigns';

interface StaffGoalDraft {
  revenueGoal: string;
  appointmentsGoal: string;
  productSalesGoal: string;
  avgTicketGoal: string;
  active: boolean;
}

const ROLE_LABELS: Record<ProductGoalTargetRole, string> = {
  receptionist: 'Recepção',
  barber: 'Barbeiros',
  all: 'Todos os Cargos',
};

const PERIOD_LABELS: Record<ProductGoalPeriod, string> = {
  monthly: 'Mensal',
  biweekly: 'Quinzenal',
  weekly: 'Semanal',
};

const Goals: React.FC = () => {
  const { tenantId, user, accessRole, canAccessSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const isManager = canManageGoals(accessRole, canAccessSuperAdmin);
  const showCompanyTab = canViewCompanyGoals(accessRole, canAccessSuperAdmin);

  const initialTab = (() => {
    const param = searchParams.get('tab') as GoalsTab | null;
    if (param === 'company' && showCompanyTab) return 'company';
    if (param === 'team' || param === 'campaigns') return param;
    return showCompanyTab ? 'company' : 'team';
  })();

  const [activeTab, setActiveTab] = useState<GoalsTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  // Aba 1: Empresa / Unidade (tenant_goals)
  const [companyRevenue, setCompanyRevenue] = useState('25000');
  const [companyAppts, setCompanyAppts] = useState('350');
  const [companyClients, setCompanyClients] = useState('60');
  const [companyAvgTicket, setCompanyAvgTicket] = useState('');
  const [companyWeeklyAppts, setCompanyWeeklyAppts] = useState('');
  const [savingCompany, setSavingCompany] = useState(false);

  // Aba 2: Equipe & Profissionais (staff_goals)
  const [teamPeriod, setTeamPeriod] = useState<StaffGoalPeriodType>('monthly');
  const [productiveStaff, setProductiveStaff] = useState<StaffMember[]>([]);
  const [staffGoals, setStaffGoals] = useState<StaffGoalRecord[]>([]);
  const [staffGoalsSchemaReady, setStaffGoalsSchemaReady] = useState(true);
  const [draftsByKey, setDraftsByKey] = useState<Record<string, StaffGoalDraft>>({});
  const [savingStaffId, setSavingStaffId] = useState<string | null>(null);

  // Aba 3: Campanhas Motivacionais (product_goal_templates)
  const [campaigns, setCampaigns] = useState<ProductGoalTemplate[]>([]);
  const [editingCampaignId, setEditingCampaignId] = useState<string | undefined>(undefined);
  const [campaignName, setCampaignName] = useState('');
  const [campaignDesc, setCampaignDesc] = useState('');
  const [campaignRole, setCampaignRole] = useState<ProductGoalTargetRole>('barber');
  const [campaignPeriod, setCampaignPeriod] = useState<ProductGoalPeriod>('monthly');
  const [campaignBaseAmount, setCampaignBaseAmount] = useState('1500');
  const [campaignTiers, setCampaignTiers] = useState<ProductGoalTier[]>([createEmptyTier(0)]);
  const [campaignActive, setCampaignActive] = useState(true);
  const [savingCampaign, setSavingCampaign] = useState(false);

  const currentStaffId = useMemo(() => {
    if (!user) return null;
    const userEmail = (user.email || '').trim().toLowerCase();
    const match = productiveStaff.find(
      (s) => s.id === user.id || (userEmail && s.email && s.email.trim().toLowerCase() === userEmail),
    );
    return match?.id ?? null;
  }, [productiveStaff, user]);

  const loadAll = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [companyGoal, staffRows, staffGoalsRes, templateList] = await Promise.all([
        showCompanyTab ? tenantGoalsRepository.getActiveByTenantId(tenantId).catch(() => null) : Promise.resolve(null),
        staffRepository.list(tenantId).catch(() => []),
        fetchStaffGoals(tenantId),
        fetchProductGoalTemplates(tenantId),
      ]);

      if (companyGoal) {
        setCompanyRevenue(String(companyGoal.revenue_goal || 0));
        setCompanyAppts(String(companyGoal.appointments_goal || 0));
        setCompanyClients(String(companyGoal.clients_goal || 0));
        setCompanyAvgTicket(companyGoal.avg_ticket_goal != null ? String(companyGoal.avg_ticket_goal) : '');
        setCompanyWeeklyAppts(
          companyGoal.weekly_appointments_goal != null ? String(companyGoal.weekly_appointments_goal) : '',
        );
      }

      const activeProductive = filterProductiveStaff(staffRows || []);
      setProductiveStaff(activeProductive);
      setStaffGoals(staffGoalsRes.goals);
      setStaffGoalsSchemaReady(staffGoalsRes.schemaReady);
      setCampaigns(templateList);

      const nextDrafts: Record<string, StaffGoalDraft> = {};
      for (const member of activeProductive) {
        for (const pType of ['monthly', 'weekly'] as const) {
          const found = staffGoalsRes.goals.find((g) => g.staff_id === member.id && g.period_type === pType);
          nextDrafts[`${member.id}::${pType}`] = {
            revenueGoal: found ? String(found.revenue_goal) : '0',
            appointmentsGoal: found ? String(found.appointments_goal) : '0',
            productSalesGoal: found ? String(found.product_sales_goal) : '0',
            avgTicketGoal: found?.avg_ticket_goal != null ? String(found.avg_ticket_goal) : '',
            active: found ? found.active : true,
          };
        }
      }
      setDraftsByKey(nextDrafts);
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao carregar metas.', type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [tenantId, showCompanyTab]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleTabChange = (tab: GoalsTab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  const handleSaveCompanyGoals = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !isManager) return;

    const rev = parseLocalizedCurrency(companyRevenue);
    if (!rev.valid) return setToast({ message: `Faturamento Bruto: ${rev.error}`, type: 'error' });
    const appts = parseGoalInteger(companyAppts);
    if (!appts.valid) return setToast({ message: `Agendamentos: ${appts.error}`, type: 'error' });
    const clients = parseGoalInteger(companyClients);
    if (!clients.valid) return setToast({ message: `Clientes Atendidos: ${clients.error}`, type: 'error' });

    let avgTicketVal: number | null = null;
    if (companyAvgTicket.trim()) {
      const parsed = parseLocalizedCurrency(companyAvgTicket);
      if (!parsed.valid) return setToast({ message: `Ticket Médio: ${parsed.error}`, type: 'error' });
      avgTicketVal = parsed.value;
    }

    let weeklyApptsVal: number | null = null;
    if (companyWeeklyAppts.trim()) {
      const parsed = parseGoalInteger(companyWeeklyAppts);
      if (!parsed.valid) return setToast({ message: `Agendamentos/Semana: ${parsed.error}`, type: 'error' });
      weeklyApptsVal = parsed.value;
    }

    setSavingCompany(true);
    try {
      await tenantGoalsRepository.saveActiveGoals(tenantId, {
        revenue_goal: rev.value,
        appointments_goal: appts.value,
        clients_goal: clients.value,
        avg_ticket_goal: avgTicketVal,
        weekly_appointments_goal: weeklyApptsVal,
      });
      setToast({ message: 'Metas da empresa salvas e sincronizadas com o BI!', type: 'success' });
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao salvar metas da empresa.', type: 'error' });
    } finally {
      setSavingCompany(false);
    }
  };

  const updateDraft = (staffId: string, patch: Partial<StaffGoalDraft>) => {
    const key = `${staffId}::${teamPeriod}`;
    setDraftsByKey((prev) => ({
      ...prev,
      [key]: {
        revenueGoal: '0',
        appointmentsGoal: '0',
        productSalesGoal: '0',
        avgTicketGoal: '',
        active: true,
        ...prev[key],
        ...patch,
      },
    }));
  };

  const handleSaveStaffGoal = async (staffId: string) => {
    if (!tenantId || !isManager) return;
    const key = `${staffId}::${teamPeriod}`;
    const draft = draftsByKey[key] || {
      revenueGoal: '0',
      appointmentsGoal: '0',
      productSalesGoal: '0',
      avgTicketGoal: '',
      active: true,
    };

    const rev = parseLocalizedCurrency(draft.revenueGoal);
    if (!rev.valid) return setToast({ message: `Faturamento individual: ${rev.error}`, type: 'error' });
    const appts = parseGoalInteger(draft.appointmentsGoal);
    if (!appts.valid) return setToast({ message: `Agendamentos: ${appts.error}`, type: 'error' });
    const prod = parseLocalizedCurrency(draft.productSalesGoal);
    if (!prod.valid) return setToast({ message: `Vendas de Produtos: ${prod.error}`, type: 'error' });

    let ticket: number | null = null;
    if (draft.avgTicketGoal.trim()) {
      const parsed = parseLocalizedCurrency(draft.avgTicketGoal);
      if (!parsed.valid) return setToast({ message: `Ticket Médio: ${parsed.error}`, type: 'error' });
      ticket = parsed.value;
    }

    setSavingStaffId(staffId);
    try {
      const saved = await upsertStaffGoal(tenantId, {
        staff_id: staffId,
        period_type: teamPeriod,
        revenue_goal: rev.value,
        appointments_goal: appts.value,
        product_sales_goal: prod.value,
        avg_ticket_goal: ticket,
        active: draft.active,
      });

      setStaffGoals((prev) => {
        const filtered = prev.filter((g) => !(g.staff_id === staffId && g.period_type === teamPeriod));
        return [...filtered, saved];
      });
      setToast({ message: 'Meta individual atualizada!', type: 'success' });
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao salvar meta individual.', type: 'error' });
    } finally {
      setSavingStaffId(null);
    }
  };

  const resetCampaignForm = () => {
    setEditingCampaignId(undefined);
    setCampaignName('');
    setCampaignDesc('');
    setCampaignRole('barber');
    setCampaignPeriod('monthly');
    setCampaignBaseAmount('1500');
    setCampaignTiers([createEmptyTier(0)]);
    setCampaignActive(true);
  };

  const handleEditCampaign = (tpl: ProductGoalTemplate) => {
    setEditingCampaignId(tpl.id);
    setCampaignName(tpl.name);
    setCampaignDesc(tpl.description || '');
    setCampaignRole(tpl.targetRole);
    setCampaignPeriod(tpl.periodType);
    setCampaignBaseAmount(String(tpl.baseGoalAmount || 0));
    setCampaignTiers(tpl.tiers.length > 0 ? tpl.tiers : [createEmptyTier(0)]);
    setCampaignActive(tpl.active);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !isManager) return;
    if (!campaignName.trim()) {
      setToast({ message: 'Informe o nome da campanha motivacional.', type: 'error' });
      return;
    }

    const baseAmount = parseLocalizedCurrency(campaignBaseAmount);
    if (!baseAmount.valid) {
      setToast({ message: `Meta base: ${baseAmount.error}`, type: 'error' });
      return;
    }

    setSavingCampaign(true);
    try {
      await upsertProductGoalTemplate(tenantId, {
        id: editingCampaignId,
        name: campaignName.trim(),
        description: campaignDesc.trim() || null,
        targetRole: campaignRole,
        periodType: campaignPeriod,
        baseGoalAmount: baseAmount.value,
        tiers: campaignTiers,
        active: campaignActive,
      });
      setToast({ message: 'Campanha motivacional salva com sucesso!', type: 'success' });
      resetCampaignForm();
      const updated = await fetchProductGoalTemplates(tenantId);
      setCampaigns(updated);
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao salvar campanha.', type: 'error' });
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    if (!tenantId || !isManager) return;
    try {
      await deleteProductGoalTemplate(tenantId, id);
      setCampaigns((prev) => prev.filter((c) => c.id !== id));
      if (editingCampaignId === id) resetCampaignForm();
      setToast({ message: 'Campanha removida.', type: 'success' });
    } catch (err: any) {
      setToast({ message: err?.message || 'Erro ao remover campanha.', type: 'error' });
    }
  };

  const productiveStaffIds = useMemo(
    () => new Set(productiveStaff.map((s) => s.id)),
    [productiveStaff],
  );

  const teamConsolidation = useMemo(
    () =>
      consolidateTeamGoals({
        staffGoals,
        productiveStaffIds,
        periodType: teamPeriod,
      }),
    [staffGoals, productiveStaffIds, teamPeriod],
  );

  const visibleStaffGoals = useMemo(
    () =>
      filterVisibleStaffGoalsForUser({
        goals: staffGoals,
        accessRole,
        canAccessSuperAdmin,
        currentStaffId,
      }).filter((g) => g.period_type === teamPeriod),
    [staffGoals, accessRole, canAccessSuperAdmin, currentStaffId, teamPeriod],
  );

  const visibleCampaigns = useMemo(
    () =>
      filterVisibleCampaignsForUser({
        templates: campaigns,
        accessRole,
        canAccessSuperAdmin,
      }),
    [campaigns, accessRole, canAccessSuperAdmin],
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-16 animate-fade-in">
      {/* Header */}
      <div className="rounded-2xl border border-line bg-card p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-gold-soft px-3 py-1 text-[11px] font-bold text-gold-deep mb-2">
            <Target className="w-3.5 h-3.5" />
            CADASTROS • CENTRAL DE METAS
          </div>
          <h1 className="text-2xl font-black text-ink">Metas & Campanhas Motivacionais</h1>
          <p className="text-xs sm:text-sm text-ink-soft mt-1">
            {isManager
              ? 'Gerencie metas da unidade (sincronizadas com o BI), metas individuais da equipe e campanhas de premiação.'
              : 'Visualize suas metas individuais e as campanhas motivacionais ativas para o seu perfil.'}
          </p>
        </div>

        {!isManager && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs font-bold text-amber-700 dark:text-amber-300 shrink-0">
            <Lock className="w-3.5 h-3.5" />
            Modo somente leitura
          </div>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {showCompanyTab && (
          <button
            type="button"
            onClick={() => handleTabChange('company')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
              activeTab === 'company'
                ? 'bg-primary text-night shadow-sm'
                : 'bg-card border border-line text-ink-soft hover:text-ink'
            }`}
          >
            <Building2 className="w-4 h-4" />
            Empresa / Unidade
          </button>
        )}

        <button
          type="button"
          onClick={() => handleTabChange('team')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
            activeTab === 'team'
              ? 'bg-primary text-night shadow-sm'
              : 'bg-card border border-line text-ink-soft hover:text-ink'
          }`}
        >
          <Users className="w-4 h-4" />
          {isManager ? 'Equipe & Profissionais' : 'Minhas Metas'}
        </button>

        <button
          type="button"
          onClick={() => handleTabChange('campaigns')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 transition-all cursor-pointer ${
            activeTab === 'campaigns'
              ? 'bg-primary text-night shadow-sm'
              : 'bg-card border border-line text-ink-soft hover:text-ink'
          }`}
        >
          <Trophy className="w-4 h-4" />
          Campanhas Motivacionais
        </button>
      </div>

      {loading ? (
        <div className="py-16 flex justify-center">
          <div className="animate-spin size-7 border-2 border-primary border-t-transparent rounded-full" />
        </div>
      ) : (
        <>
          {/* ABA 1: EMPRESA / UNIDADE */}
          {activeTab === 'company' && showCompanyTab && (
            <form onSubmit={handleSaveCompanyGoals} className="bg-card rounded-2xl border border-line p-6 shadow-sm space-y-5">
              <div>
                <h2 className="text-base font-bold text-ink">Metas da Barbearia (Sincronizadas com o /bi)</h2>
                <p className="text-xs text-ink-soft mt-0.5">
                  Os campos de Faturamento Bruto, Agendamentos e Clientes Atendidos alimentam diretamente o card Metas Mensais do Cockpit Executivo.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-ink-soft uppercase">Faturamento Bruto Mensal (R$) *</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={companyRevenue}
                    onChange={(e) => setCompanyRevenue(e.target.value)}
                    className="w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-bold text-ink focus:ring-1 focus:ring-primary outline-none"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-ink-soft uppercase">Agendamentos Mensais (Qtd.) *</span>
                  <input
                    type="number"
                    min={0}
                    value={companyAppts}
                    onChange={(e) => setCompanyAppts(e.target.value)}
                    className="w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-bold text-ink focus:ring-1 focus:ring-primary outline-none"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-ink-soft uppercase">Clientes Atendidos / Mês *</span>
                  <input
                    type="number"
                    min={0}
                    value={companyClients}
                    onChange={(e) => setCompanyClients(e.target.value)}
                    className="w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-bold text-ink focus:ring-1 focus:ring-primary outline-none"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-ink-soft uppercase">Ticket Médio Alvo (R$)</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="Ex.: 65,00"
                    value={companyAvgTicket}
                    onChange={(e) => setCompanyAvgTicket(e.target.value)}
                    className="w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-bold text-ink focus:ring-1 focus:ring-primary outline-none"
                  />
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-bold text-ink-soft uppercase">Agendamentos / Semana (Qtd.)</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="Ex.: 90"
                    value={companyWeeklyAppts}
                    onChange={(e) => setCompanyWeeklyAppts(e.target.value)}
                    className="w-full rounded-xl border border-line bg-cream px-3 py-2.5 text-sm font-bold text-ink focus:ring-1 focus:ring-primary outline-none"
                  />
                </label>
              </div>

              <div className="flex justify-end pt-3 border-t border-line">
                <button
                  type="submit"
                  disabled={savingCompany}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-night text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {savingCompany ? 'Salvando...' : 'Salvar Metas da Empresa'}
                </button>
              </div>
            </form>
          )}

          {/* ABA 2: EQUIPE & PROFISSIONAIS */}
          {activeTab === 'team' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card rounded-2xl border border-line p-4">
                <div>
                  <h2 className="text-base font-bold text-ink">
                    {isManager ? 'Metas Individuais (Profissionais Produtivos)' : 'Suas Metas Individuais'}
                  </h2>
                  <p className="text-xs text-ink-soft">
                    Apenas profissionais ativos de bancada participam das metas operacionais.
                  </p>
                </div>

                <div className="inline-flex rounded-xl border border-line bg-cream p-1 self-start sm:self-auto">
                  {(['monthly', 'weekly'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTeamPeriod(p)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        teamPeriod === p ? 'bg-primary text-night' : 'text-ink-soft hover:text-ink'
                      }`}
                    >
                      {p === 'monthly' ? 'Mensal' : 'Semanal'}
                    </button>
                  ))}
                </div>
              </div>

              {!staffGoalsSchemaReady && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
                  A tabela <code>public.staff_goals</code> aguarda aplicação da migration local no banco remoto para habilitar a persistência das metas individuais.
                </div>
              )}

              {isManager ? (
                <>
                  {/* Resumo Consolidado da Equipe */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-line bg-card p-4">
                      <span className="text-[11px] font-bold uppercase text-ink-soft">Soma Faturamento Equipe</span>
                      <p className="text-xl font-black text-ink mt-1">{formatCurrency(teamConsolidation.totalRevenueGoal)}</p>
                      {teamPeriod === 'monthly' && Number(companyRevenue) > 0 && (
                        <span className="text-[11px] text-ink-soft">
                          Meta da empresa: {formatCurrency(parseLocalizedCurrency(companyRevenue).value)}
                        </span>
                      )}
                    </div>
                    <div className="rounded-2xl border border-line bg-card p-4">
                      <span className="text-[11px] font-bold uppercase text-ink-soft">Soma Agendamentos</span>
                      <p className="text-xl font-black text-ink mt-1">{teamConsolidation.totalAppointmentsGoal}</p>
                      <span className="text-[11px] text-ink-soft">
                        {teamConsolidation.configuredStaffCount} barbeiro(s) ativo(s) com meta
                      </span>
                    </div>
                    <div className="rounded-2xl border border-line bg-card p-4">
                      <span className="text-[11px] font-bold uppercase text-ink-soft">Soma Produtos</span>
                      <p className="text-xl font-black text-ink mt-1">{formatCurrency(teamConsolidation.totalProductSalesGoal)}</p>
                      <span className="text-[11px] text-ink-soft">
                        Periodicidade: {teamPeriod === 'monthly' ? 'Mensal' : 'Semanal'}
                      </span>
                    </div>
                  </div>

                  {productiveStaff.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-line bg-card p-8 text-center text-xs text-ink-soft">
                      Nenhum profissional produtivo ativo encontrado para configurar metas.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {productiveStaff.map((member) => {
                        const key = `${member.id}::${teamPeriod}`;
                        const draft = draftsByKey[key] || {
                          revenueGoal: '0',
                          appointmentsGoal: '0',
                          productSalesGoal: '0',
                          avgTicketGoal: '',
                          active: true,
                        };

                        return (
                          <div key={member.id} className="rounded-2xl border border-line bg-card p-5 space-y-4 shadow-sm">
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <h3 className="font-bold text-ink text-sm">{member.name}</h3>
                                <p className="text-[11px] text-ink-soft capitalize">{member.role}</p>
                              </div>
                              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={draft.active}
                                  onChange={(e) => updateDraft(member.id, { active: e.target.checked })}
                                  className="size-4 rounded border-line text-primary"
                                />
                                Ativa
                              </label>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <label className="space-y-1">
                                <span className="text-[11px] font-bold text-ink-soft">Faturamento (R$)</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={draft.revenueGoal}
                                  onChange={(e) => updateDraft(member.id, { revenueGoal: e.target.value })}
                                  className="w-full rounded-xl border border-line bg-cream px-2.5 py-2 text-xs font-bold text-ink outline-none focus:ring-1 focus:ring-primary"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-bold text-ink-soft">Agendamentos</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={draft.appointmentsGoal}
                                  onChange={(e) => updateDraft(member.id, { appointmentsGoal: e.target.value })}
                                  className="w-full rounded-xl border border-line bg-cream px-2.5 py-2 text-xs font-bold text-ink outline-none focus:ring-1 focus:ring-primary"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-bold text-ink-soft">Vendas Produtos (R$)</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={draft.productSalesGoal}
                                  onChange={(e) => updateDraft(member.id, { productSalesGoal: e.target.value })}
                                  className="w-full rounded-xl border border-line bg-cream px-2.5 py-2 text-xs font-bold text-ink outline-none focus:ring-1 focus:ring-primary"
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="text-[11px] font-bold text-ink-soft">Ticket Médio (opc.)</span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="Ex.: 60,00"
                                  value={draft.avgTicketGoal}
                                  onChange={(e) => updateDraft(member.id, { avgTicketGoal: e.target.value })}
                                  className="w-full rounded-xl border border-line bg-cream px-2.5 py-2 text-xs font-bold text-ink outline-none focus:ring-1 focus:ring-primary"
                                />
                              </label>
                            </div>

                            <div className="flex justify-end pt-2 border-t border-line">
                              <button
                                type="button"
                                disabled={!staffGoalsSchemaReady || savingStaffId === member.id}
                                onClick={() => void handleSaveStaffGoal(member.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-night text-xs font-bold disabled:opacity-50 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                {savingStaffId === member.id ? 'Salvando...' : 'Salvar Meta'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : visibleStaffGoals.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-card p-8 text-center text-xs text-ink-soft">
                  Nenhuma meta individual ativa configurada para o seu usuário no período selecionado.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {visibleStaffGoals.map((goal) => (
                    <div key={`${goal.staff_id}-${goal.period_type}`} className="rounded-2xl border border-line bg-card p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-ink">
                          Meta {goal.period_type === 'monthly' ? 'Mensal' : 'Semanal'}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                          Ativa
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-xl bg-cream border border-line">
                          <span className="text-ink-soft block">Faturamento</span>
                          <strong className="text-ink text-sm">{formatCurrency(goal.revenue_goal)}</strong>
                        </div>
                        <div className="p-3 rounded-xl bg-cream border border-line">
                          <span className="text-ink-soft block">Agendamentos</span>
                          <strong className="text-ink text-sm">{goal.appointments_goal}</strong>
                        </div>
                        <div className="p-3 rounded-xl bg-cream border border-line">
                          <span className="text-ink-soft block">Vendas de Produtos</span>
                          <strong className="text-ink text-sm">{formatCurrency(goal.product_sales_goal)}</strong>
                        </div>
                        {goal.avg_ticket_goal != null && (
                          <div className="p-3 rounded-xl bg-cream border border-line">
                            <span className="text-ink-soft block">Ticket Médio</span>
                            <strong className="text-ink text-sm">{formatCurrency(goal.avg_ticket_goal)}</strong>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ABA 3: CAMPANHAS MOTIVACIONAIS */}
          {activeTab === 'campaigns' && (
            <div className={`grid grid-cols-1 ${isManager ? 'lg:grid-cols-5' : ''} gap-6`}>
              <div className={`${isManager ? 'lg:col-span-2' : ''} space-y-3`}>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-ink uppercase tracking-wider">
                    {isManager ? `Campanhas Cadastradas (${visibleCampaigns.length})` : 'Campanhas Ativas para Você'}
                  </h2>
                  {isManager && editingCampaignId && (
                    <button
                      type="button"
                      onClick={resetCampaignForm}
                      className="text-xs font-bold text-primary hover:underline flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> Nova
                    </button>
                  )}
                </div>

                {visibleCampaigns.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-line bg-card p-6 text-center text-xs text-ink-soft">
                    Nenhuma campanha motivacional encontrada.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleCampaigns.map((tpl) => (
                      <div
                        key={tpl.id}
                        className={`rounded-2xl border p-4 bg-card transition-all ${
                          editingCampaignId === tpl.id ? 'border-primary shadow-sm' : 'border-line'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-bold text-ink">{tpl.name}</h3>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  tpl.active
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : 'bg-slate-500/15 text-ink-soft'
                                }`}
                              >
                                {tpl.active ? 'Ativa' : 'Inativa'}
                              </span>
                            </div>
                            <p className="text-[11px] text-ink-soft mt-1">
                              {ROLE_LABELS[tpl.targetRole]} · {PERIOD_LABELS[tpl.periodType]} · Meta base{' '}
                              <strong className="text-ink">{formatCurrency(tpl.baseGoalAmount)}</strong>
                            </p>
                          </div>

                          {isManager && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleEditCampaign(tpl)}
                                className="px-2.5 py-1 rounded-lg bg-cream border border-line text-[11px] font-bold text-ink hover:border-primary"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteCampaign(tpl.id)}
                                className="p-1.5 rounded-lg text-ink-soft hover:text-rose-500"
                                title="Excluir campanha"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {tpl.tiers.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-line flex flex-wrap gap-1.5">
                            {tpl.tiers.map((tier, idx) => (
                              <span
                                key={tier.id || idx}
                                className="rounded-lg bg-cream border border-line px-2 py-1 text-[10px] font-semibold text-ink"
                              >
                                {tier.label || `Faixa ${idx + 1}`}:{' '}
                                {tier.triggerType === 'amount_brl'
                                  ? formatCurrency(tier.thresholdValue)
                                  : `${tier.thresholdValue}%`}{' '}
                                →{' '}
                                <strong className="text-primary-dark">
                                  {tier.rewardType === 'fixed_brl'
                                    ? formatCurrency(tier.rewardValue)
                                    : `${tier.rewardValue}%`}
                                </strong>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {isManager && (
                <form
                  onSubmit={handleSaveCampaign}
                  className="lg:col-span-3 rounded-2xl border border-line bg-card p-5 space-y-4 shadow-sm self-start"
                >
                  <h3 className="text-sm font-bold text-ink">
                    {editingCampaignId ? 'Editar Campanha Motivacional' : 'Nova Campanha Motivacional'}
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-xs font-bold text-ink-soft">Nome da Campanha *</span>
                      <input
                        type="text"
                        required
                        placeholder="Ex.: Desafio Barbeiros — Produtos Dezembro"
                        value={campaignName}
                        onChange={(e) => setCampaignName(e.target.value)}
                        className="w-full rounded-xl border border-line bg-cream px-3 py-2 text-sm text-ink outline-none focus:ring-1 focus:ring-primary"
                      />
                    </label>

                    <label className="space-y-1">
                      <span className="text-xs font-bold text-ink-soft">Cargo Alvo</span>
                      <select
                        value={campaignRole}
                        onChange={(e) => setCampaignRole(e.target.value as ProductGoalTargetRole)}
                        className="w-full rounded-xl border border-line bg-cream px-3 py-2 text-sm text-ink outline-none"
                      >
                        <option value="barber">Barbeiros</option>
                        <option value="receptionist">Recepção</option>
                        <option value="all">Todos os Cargos</option>
                      </select>
                    </label>

                    <label className="space-y-1">
                      <span className="text-xs font-bold text-ink-soft">Periodicidade</span>
                      <select
                        value={campaignPeriod}
                        onChange={(e) => setCampaignPeriod(e.target.value as ProductGoalPeriod)}
                        className="w-full rounded-xl border border-line bg-cream px-3 py-2 text-sm text-ink outline-none"
                      >
                        <option value="monthly">Mensal</option>
                        <option value="biweekly">Quinzenal</option>
                        <option value="weekly">Semanal</option>
                      </select>
                    </label>

                    <label className="space-y-1 sm:col-span-2">
                      <span className="text-xs font-bold text-ink-soft">Meta Base (R$)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={campaignBaseAmount}
                        onChange={(e) => setCampaignBaseAmount(e.target.value)}
                        className="w-full rounded-xl border border-line bg-cream px-3 py-2 text-sm font-bold text-ink outline-none focus:ring-1 focus:ring-primary"
                      />
                    </label>
                  </div>

                  <ProductGoalTiersEditor
                    tiers={campaignTiers}
                    onChange={setCampaignTiers}
                  />

                  <div className="flex items-center justify-between pt-3 border-t border-line">
                    <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                      <input
                        type="checkbox"
                        checked={campaignActive}
                        onChange={(e) => setCampaignActive(e.target.checked)}
                        className="size-4 rounded border-line text-primary"
                      />
                      Campanha ativa
                    </label>

                    <button
                      type="submit"
                      disabled={savingCampaign}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-night text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {savingCampaign ? 'Salvando...' : editingCampaignId ? 'Salvar Alterações' : 'Criar Campanha'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </>
      )}

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
};

export default Goals;
