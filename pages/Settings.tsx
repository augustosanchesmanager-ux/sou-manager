import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { useTenantOptional } from '../src/context/TenantContext';
import {
    formatTenantPlanLabel,
    openAssistedUpgradeChannel,
} from '../src/lib/billing/assistedUpgrade';
import { supabase } from '../services/supabaseClient';
import { tenantGoalsRepository } from '../domain/tenantGoals/repository';
import { useNotificationPreferences } from '../src/hooks/useNotificationPreferences';
import { useViaCep } from '../src/hooks/useViaCep';
import { AuditPinSection } from '../components/settings/AuditPinSection';
import { BusinessRulesSection } from '../components/settings/BusinessRulesSection';

const BR_STATES = [
    'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA',
    'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN',
    'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
];

const cleanDigits = (value: string) => value.replace(/\D/g, '');

const formatPhone = (value: string) => {
    const digits = cleanDigits(value).slice(0, 11);
    if (digits.length <= 2) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
};

const formatZip = (value: string) => {
    const digits = cleanDigits(value).slice(0, 8);
    if (digits.length <= 5) return digits;
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
};

type PersonType = 'pf' | 'pj';

const formatDocument = (value: string, personType: PersonType) => {
    const maxLength = personType === 'pf' ? 11 : 14;
    const digits = cleanDigits(value).slice(0, maxLength);

    if (personType === 'pf') {
        if (digits.length <= 3) return digits;
        if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
        if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
        return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
    }

    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
};

const validateProfileFields = (profile: Record<string, string>) => {
    const requiredFields: Array<{ key: string; label: string }> = [
        { key: 'first_name', label: 'Nome' },
        { key: 'last_name', label: 'Sobrenome' },
        { key: 'shop_name', label: 'Nome da Barbearia' },
        { key: 'phone', label: 'Telefone/WhatsApp' },
        { key: 'person_type', label: 'Tipo de Pessoa' },
        { key: 'document', label: profile.person_type === 'pf' ? 'CPF' : 'CNPJ' },
        { key: 'zip_code', label: 'CEP' },
        { key: 'street', label: 'Rua/Avenida' },
        { key: 'number', label: 'Número' },
        { key: 'neighborhood', label: 'Bairro' },
        { key: 'city', label: 'Cidade' },
        { key: 'state', label: 'UF' },
        { key: 'business_type', label: 'Tipo de Negócio' }
    ];

    const missing = requiredFields.find((field) => !(profile[field.key] || '').trim());
    if (missing) return `Preencha o campo obrigatório: ${missing.label}.`;

    const phoneDigits = cleanDigits(profile.phone || '');
    if (phoneDigits.length < 10) return 'Informe um telefone válido com DDD.';

    const documentDigits = cleanDigits(profile.document || '');
    if (profile.person_type === 'pf' && documentDigits.length !== 11) {
        return 'Informe um CPF válido com 11 dígitos.';
    }
    if (profile.person_type === 'pj' && documentDigits.length !== 14) {
        return 'Informe um CNPJ válido com 14 dígitos.';
    }

    const zipDigits = cleanDigits(profile.zip_code || '');
    if (zipDigits.length !== 8) return 'Informe um CEP válido com 8 dígitos.';

    return null;
};

const Settings: React.FC = () => {
    const { user, tenantId, accessRole: authAccessRole } = useAuth();
    const tenantContext = useTenantOptional();
    const currentTenant = tenantContext?.tenant ?? null;
    const [loading, setLoading] = useState(false);
    const [activeTab, setActiveTab] = useState<'profile' | 'goals_rules' | 'notifications' | 'security'>('profile');
    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
    const { loading: cepLoading, message: cepMessage, fetchAddress } = useViaCep();
    const notificationPreferences = useNotificationPreferences();
    const [notificationsMessage, setNotificationsMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

    const initialDocument = cleanDigits(user?.user_metadata?.document || '');
    const initialPersonType: PersonType = user?.user_metadata?.person_type === 'pf' || user?.user_metadata?.person_type === 'pj'
        ? user.user_metadata.person_type
        : initialDocument.length > 11
            ? 'pj'
            : 'pf';

    const [profile, setProfile] = useState({
        first_name: user?.user_metadata?.first_name || '',
        last_name: user?.user_metadata?.last_name || '',
        shop_name: user?.user_metadata?.shop_name || '',
        phone: formatPhone(user?.user_metadata?.phone || ''),
        person_type: initialPersonType as PersonType,
        document: formatDocument(user?.user_metadata?.document || '', initialPersonType),
        business_type: user?.user_metadata?.business_type || 'Barbearia',
        zip_code: formatZip(user?.user_metadata?.zip_code || ''),
        street: user?.user_metadata?.street || '',
        number: user?.user_metadata?.number || '',
        complement: user?.user_metadata?.complement || '',
        neighborhood: user?.user_metadata?.neighborhood || '',
        city: user?.user_metadata?.city || '',
        state: user?.user_metadata?.state || 'SP',
        instagram: user?.user_metadata?.instagram || '',
        website: user?.user_metadata?.website || '',
        fiscal_email: user?.user_metadata?.fiscal_email || ''
    });

    // Password State
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const missingRequired = useMemo(() => {
        const requiredKeys = ['first_name', 'last_name', 'shop_name', 'phone', 'document', 'zip_code', 'street', 'number', 'neighborhood', 'city', 'state', 'business_type'] as const;
        return requiredKeys.filter((key) => !(profile[key] || '').trim()).length;
    }, [profile]);

    const handleProfileField = (field: keyof typeof profile, value: string) => {
        if (field === 'person_type') {
            const nextType = value as PersonType;
            setProfile((prev) => ({
                ...prev,
                person_type: nextType,
                document: formatDocument(cleanDigits(prev.document), nextType)
            }));
            return;
        }
        if (field === 'phone') {
            setProfile((prev) => ({ ...prev, phone: formatPhone(value) }));
            return;
        }
        if (field === 'document') {
            setProfile((prev) => ({ ...prev, document: formatDocument(value, prev.person_type) }));
            return;
        }
        if (field === 'zip_code') {
            setProfile((prev) => ({ ...prev, zip_code: formatZip(value) }));
            return;
        }
        if (field === 'state') {
            setProfile((prev) => ({ ...prev, state: value.toUpperCase().slice(0, 2) }));
            return;
        }
        setProfile((prev) => ({ ...prev, [field]: value }));
    };

    useEffect(() => {
        const zipDigits = cleanDigits(profile.zip_code);
        if (zipDigits.length !== 8) {
            return;
        }

        let isCancelled = false;

        const fetchCep = async () => {
            const address = await fetchAddress(zipDigits);
            if (isCancelled || !address) return;

            setProfile((prev) => ({
                ...prev,
                street: prev.street || address.street || '',
                neighborhood: prev.neighborhood || address.neighborhood || '',
                city: prev.city || address.city || '',
                state: (prev.state && prev.state !== 'SP') ? prev.state : (address.state || prev.state || 'SP'),
            }));
        };

        void fetchCep();

        return () => {
            isCancelled = true;
        };
    }, [profile.zip_code, fetchAddress]);

    const handleUpdateProfile = async (e: React.FormEvent) => {
        e.preventDefault();

        const validationError = validateProfileFields(profile);
        if (validationError) {
            setMessage({ type: 'error', text: validationError });
            return;
        }

        setLoading(true);
        setMessage(null);

        try {
            const { error } = await supabase.auth.updateUser({
                data: {
                    ...profile,
                    phone: cleanDigits(profile.phone),
                    document: cleanDigits(profile.document),
                    zip_code: cleanDigits(profile.zip_code)
                }
            });

            if (error) throw error;
            setMessage({ type: 'success', text: 'Dados cadastrais atualizados com sucesso!' });
        } catch (err: any) {
            setMessage({ type: 'error', text: err.message || 'Erro ao atualizar dados cadastrais.' });
        } finally {
            setLoading(false);
        }
    };

    const [goalsLoading, setGoalsLoading] = useState(false);
    const [goalsMessage, setGoalsMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
    const [goals, setGoals] = useState({
        revenue_goal: '',
        appointments_goal: '',
        clients_goal: '',
    });

    useEffect(() => {
        if (!tenantId) return;

        const fetchGoals = async () => {
            try {
                const data = await tenantGoalsRepository.getActiveByTenantId(tenantId);

                if (data) {
                    setGoals({
                        revenue_goal: String(Number(data.revenue_goal || 0)),
                        appointments_goal: String(Number(data.appointments_goal || 0)),
                        clients_goal: String(Number(data.clients_goal || 0)),
                    });
                }
            } catch (err) {
                console.error('Error loading goals:', err);
            }
        };

        void fetchGoals();
    }, [tenantId]);

    const isManagement = authAccessRole === 'manager' || authAccessRole === 'superadmin';

    const handleSaveGoals = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tenantId) return;

        setGoalsLoading(true);
        setGoalsMessage(null);

        try {
            const revenueGoal = parseFloat(goals.revenue_goal.replace(',', '.')) || 0;
            const appointmentsGoal = parseInt(goals.appointments_goal, 10) || 0;
            const clientsGoal = parseInt(goals.clients_goal, 10) || 0;

            await tenantGoalsRepository.saveActiveGoals(tenantId, {
                revenue_goal: revenueGoal,
                appointments_goal: appointmentsGoal,
                clients_goal: clientsGoal,
            });

            setGoalsMessage({ type: 'success', text: 'Metas salvas com sucesso!' });
        } catch (err: any) {
            setGoalsMessage({ type: 'error', text: err.message || 'Erro ao salvar metas.' });
        } finally {
            setGoalsLoading(false);
        }
    };

    const handleSaveNotificationPreferences = async (e: React.FormEvent) => {
        e.preventDefault();
        setNotificationsMessage(null);

        try {
            await notificationPreferences.save();
            setNotificationsMessage({ type: 'success', text: 'Preferências de notificação salvas com sucesso!' });
        } catch (err: any) {
            setNotificationsMessage({ type: 'error', text: err.message || 'Erro ao salvar preferências de notificação.' });
        }
    };

    const handleUpdatePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (newPassword !== confirmPassword) {
            setMessage({ type: 'error', text: 'As senhas não coincidem' });
            return;
        }

        setLoading(true);
        setMessage(null);

        try {
            const { error } = await supabase.auth.updateUser({
                password: newPassword
            });

            if (error) throw error;
            setMessage({ type: 'success', text: 'Senha alterada com sucesso!' });
            setNewPassword('');
            setConfirmPassword('');
        } catch (err: any) {
            setMessage({ type: 'error', text: err.message || 'Erro ao alterar senha' });
        } finally {
            setLoading(false);
        }
    };

    const formatDate = (dateString?: string) => {
        if (!dateString) return 'N/A';
        return new Date(dateString).toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const totalRequiredFields = 13;
    const filledRequiredFields = Math.max(0, totalRequiredFields - missingRequired);
    const completionPct = Math.round((filledRequiredFields / totalRequiredFields) * 100);

    const settingsTabs: Array<{ key: 'profile' | 'goals_rules' | 'notifications' | 'security'; label: string }> = [
        { key: 'profile', label: 'Cadastro da Barbearia' },
        { key: 'goals_rules', label: 'Metas & Regras' },
        { key: 'notifications', label: 'Notificações' },
        { key: 'security', label: 'Segurança & Plano' },
    ];

    return (
        <div className="max-w-5xl mx-auto space-y-6 animate-fade-in pb-16">
            {/* Cabeçalho + 1 Ação Principal contextual */}
            <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-ink dark:text-white tracking-tight">
                        Configurações
                    </h2>
                    <p className="text-sm text-ink-soft mt-1">
                        Dados da barbearia, metas, regras de operação, notificações e segurança.
                    </p>
                </div>

                {activeTab === 'profile' ? (
                    <button
                        type="submit"
                        form="settings-profile-form"
                        disabled={loading}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-night text-sm font-bold shadow-xs transition-colors disabled:opacity-50 shrink-0"
                    >
                        {loading ? 'Salvando...' : 'Salvar Cadastro'}
                    </button>
                ) : activeTab === 'notifications' ? (
                    <button
                        type="submit"
                        form="settings-notifications-form"
                        disabled={notificationPreferences.loading || notificationPreferences.saving || notificationPreferences.preferences.length === 0}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-night text-sm font-bold shadow-xs transition-colors disabled:opacity-50 shrink-0"
                    >
                        {notificationPreferences.saving ? 'Salvando...' : 'Salvar Preferências'}
                    </button>
                ) : missingRequired > 0 ? (
                    <button
                        type="button"
                        onClick={() => setActiveTab('profile')}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-night text-sm font-bold shadow-xs transition-colors shrink-0"
                    >
                        Completar Cadastro
                    </button>
                ) : null}
            </header>

            {/* Bloco Dominante: Pendência cadastral grita quando > 0; senão status completo + resumo */}
            <section
                className={`rounded-xl border p-4 sm:p-6 shadow-xs space-y-4 ${
                    missingRequired > 0
                        ? 'border-amber-500/40 bg-amber-500/[0.05] dark:bg-amber-500/10'
                        : 'border-line dark:border-border-dark bg-card dark:bg-card-dark'
                }`}
            >
                <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
                    <div>
                        <span className={`text-xs font-semibold block ${missingRequired > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-ink-soft'}`}>
                            {missingRequired > 0 ? 'Pendências no cadastro da barbearia' : 'Cadastro da barbearia'}
                        </span>
                        <div
                            className={`mt-1 font-display text-[32px] sm:text-[40px] font-extrabold tabular-nums tracking-tight leading-none ${
                                missingRequired > 0 ? 'text-amber-700 dark:text-amber-300' : 'text-success'
                            }`}
                        >
                            {missingRequired > 0 ? `Faltam ${missingRequired} campo(s)` : '100% completo'}
                        </div>
                        <p className="mt-2 text-xs text-ink-soft">
                            {missingRequired > 0
                                ? `${filledRequiredFields} de ${totalRequiredFields} campos obrigatórios preenchidos (${completionPct}%). Complete para liberar emissão e atendimento completo.`
                                : 'Todos os dados obrigatórios da barbearia estão preenchidos.'}
                        </p>
                    </div>
                </div>

                <div className="border-t border-line dark:border-border-dark pt-4 grid grid-cols-3 gap-4">
                    <div>
                        <span className="text-xs text-ink-soft block">Plano atual</span>
                        <span className="mt-1 block font-display text-lg font-bold text-ink dark:text-white">
                            {formatTenantPlanLabel(currentTenant?.plan)}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Notificações ativas</span>
                        <span className="mt-1 block font-display text-lg font-bold tabular-nums text-ink dark:text-white">
                            {notificationPreferences.preferences.filter((p) => p.enabled).length}/{notificationPreferences.preferences.length || 0}
                        </span>
                    </div>
                    <div>
                        <span className="text-xs text-ink-soft block">Último acesso</span>
                        <span className="mt-1 block font-display text-sm font-bold text-ink dark:text-white truncate">
                            {formatDate(user?.last_sign_in_at)}
                        </span>
                    </div>
                </div>
            </section>

            {/* Abas limpas em linha única */}
            <div className="flex items-center gap-1 p-1 bg-card dark:bg-card-dark border border-line dark:border-border-dark rounded-xl overflow-x-auto custom-scrollbar">
                {settingsTabs.map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        onClick={() => setActiveTab(tab.key)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                            activeTab === tab.key
                                ? 'bg-primary/15 text-primary-dark dark:text-primary border border-primary/30'
                                : 'text-ink-soft hover:text-ink border border-transparent'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {message && (
                <div className={`p-4 rounded-xl border flex items-center gap-3 animate-fade-in ${message.type === 'success'
                        ? 'bg-success/10 border-success/25 text-success'
                        : 'bg-danger/10 border-danger/25 text-danger'
                    }`}>
                    <span className="material-symbols-outlined">
                        {message.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <p className="text-sm font-semibold">{message.text}</p>
                </div>
            )}

            {/* ABA 1: CADASTRO */}
            {activeTab === 'profile' && (
                <section className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs">
                    <form id="settings-profile-form" onSubmit={handleUpdateProfile} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Nome *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.first_name}
                                    onChange={(e) => handleProfileField('first_name', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Sobrenome *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.last_name}
                                    onChange={(e) => handleProfileField('last_name', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Nome da Barbearia *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.shop_name}
                                    onChange={(e) => handleProfileField('shop_name', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Tipo de Negócio *</label>
                                <select
                                    required
                                    value={profile.business_type}
                                    onChange={(e) => handleProfileField('business_type', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                >
                                    <option value="Barbearia">Barbearia</option>
                                    <option value="Barbearia e Salão">Barbearia e Salão</option>
                                    <option value="Salão">Salão</option>
                                    <option value="Clínica de Estética">Clínica de Estética</option>
                                    <option value="Outro">Outro</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div className="space-y-1.5 md:col-span-2">
                                <label className="text-xs font-semibold text-ink-soft">Telefone / WhatsApp *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.phone}
                                    onChange={(e) => handleProfileField('phone', e.target.value)}
                                    placeholder="(11) 99999-9999"
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Tipo de Pessoa *</label>
                                <select
                                    required
                                    value={profile.person_type}
                                    onChange={(e) => handleProfileField('person_type', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                >
                                    <option value="pf">Pessoa Física</option>
                                    <option value="pj">Pessoa Jurídica</option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">{profile.person_type === 'pf' ? 'CPF *' : 'CNPJ *'}</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.document}
                                    onChange={(e) => handleProfileField('document', e.target.value)}
                                    placeholder={profile.person_type === 'pf' ? '000.000.000-00' : '00.000.000/0000-00'}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">CEP *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.zip_code}
                                    onChange={(e) => handleProfileField('zip_code', e.target.value)}
                                    placeholder="00000-000"
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                                {(cepLoading || cepMessage) && (
                                    <p className={`text-xs ${cepMessage?.includes('não') ? 'text-amber-600' : 'text-success'}`}>
                                        {cepLoading ? 'Consultando CEP...' : cepMessage}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5 md:col-span-2">
                                <label className="text-xs font-semibold text-ink-soft">Rua / Avenida *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.street}
                                    onChange={(e) => handleProfileField('street', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Número *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.number}
                                    onChange={(e) => handleProfileField('number', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div className="space-y-1.5 md:col-span-2">
                                <label className="text-xs font-semibold text-ink-soft">Bairro *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.neighborhood}
                                    onChange={(e) => handleProfileField('neighborhood', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Cidade *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.city}
                                    onChange={(e) => handleProfileField('city', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">UF *</label>
                                <select
                                    required
                                    value={profile.state}
                                    onChange={(e) => handleProfileField('state', e.target.value)}
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                >
                                    {BR_STATES.map((state) => (
                                        <option key={state} value={state}>{state}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Complemento</label>
                                <input
                                    type="text"
                                    value={profile.complement}
                                    onChange={(e) => handleProfileField('complement', e.target.value)}
                                    placeholder="Sala, bloco, referência..."
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">E-mail Financeiro</label>
                                <input
                                    type="email"
                                    value={profile.fiscal_email}
                                    onChange={(e) => handleProfileField('fiscal_email', e.target.value)}
                                    placeholder="financeiro@suaempresa.com"
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Instagram</label>
                                <input
                                    type="text"
                                    value={profile.instagram}
                                    onChange={(e) => handleProfileField('instagram', e.target.value)}
                                    placeholder="@sua_barbearia"
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-semibold text-ink-soft">Site</label>
                                <input
                                    type="url"
                                    value={profile.website}
                                    onChange={(e) => handleProfileField('website', e.target.value)}
                                    placeholder="https://www.suaempresa.com.br"
                                    className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                />
                            </div>
                            <div className="space-y-1.5 opacity-60">
                                <label className="text-xs font-semibold text-ink-soft">E-mail da Conta</label>
                                <input
                                    type="email"
                                    value={user?.email || ''}
                                    readOnly
                                    className="w-full bg-cream/60 dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink-soft cursor-not-allowed"
                                />
                            </div>
                        </div>
                    </form>
                </section>
            )}

            {/* ABA 2: METAS & REGRAS */}
            {activeTab === 'goals_rules' && (
                <div className="space-y-6">
                    <section className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div>
                                <h3 className="font-display text-lg font-bold text-ink dark:text-white">Metas do Mês</h3>
                                <p className="text-xs text-ink-soft mt-0.5">Alimentam os indicadores de acompanhamento do Dashboard.</p>
                            </div>
                        </div>

                        {goalsMessage && (
                            <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                                goalsMessage.type === 'success'
                                    ? 'bg-success/10 border-success/25 text-success'
                                    : 'bg-danger/10 border-danger/25 text-danger'
                            }`}>
                                {goalsMessage.text}
                            </div>
                        )}

                        <form onSubmit={handleSaveGoals} className="space-y-4">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-ink-soft">Faturamento Mensal (R$)</label>
                                    <input
                                        type="text"
                                        inputMode="decimal"
                                        value={goals.revenue_goal}
                                        onChange={(e) => {
                                            const value = e.target.value.replace(/[^\d,]/g, '');
                                            setGoals(prev => ({ ...prev, revenue_goal: value }));
                                        }}
                                        placeholder="0,00"
                                        className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-ink-soft">Agendamentos Mensais</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={goals.appointments_goal}
                                        onChange={(e) => setGoals(prev => ({ ...prev, appointments_goal: e.target.value }))}
                                        placeholder="0"
                                        className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-ink-soft">Novos Clientes Mensais</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={goals.clients_goal}
                                        onChange={(e) => setGoals(prev => ({ ...prev, clients_goal: e.target.value }))}
                                        placeholder="0"
                                        className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end">
                                <button
                                    type="submit"
                                    disabled={goalsLoading}
                                    className="px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-night text-xs font-bold transition-colors disabled:opacity-50"
                                >
                                    {goalsLoading ? 'Salvando...' : 'Salvar Metas'}
                                </button>
                            </div>
                        </form>
                    </section>

                    {isManagement && <BusinessRulesSection tenantId={tenantId} />}

                    {isManagement && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <section className="bg-card dark:bg-card-dark p-4 rounded-xl border border-line dark:border-border-dark flex items-center justify-between gap-4">
                                <div>
                                    <h3 className="font-display text-sm font-bold text-ink dark:text-white">Horários Fixos / Cadeira Cativa</h3>
                                    <p className="text-xs text-ink-soft mt-0.5">Gerencie clientes fixos da semana na Agenda.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { window.location.hash = '#/schedule?openFixed=1'; }}
                                    className="px-3 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs font-semibold text-ink dark:text-white hover:border-primary/40 shrink-0"
                                >
                                    Abrir
                                </button>
                            </section>

                            <section className="bg-card dark:bg-card-dark p-4 rounded-xl border border-line dark:border-border-dark flex items-center justify-between gap-4">
                                <div>
                                    <h3 className="font-display text-sm font-bold text-ink dark:text-white">Maquininhas e Taxas</h3>
                                    <p className="text-xs text-ink-soft mt-0.5">Taxas de débito, crédito e repasse.</p>
                                </div>
                                <a
                                    href="#/payment-terminals"
                                    className="px-3 py-2 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark text-xs font-semibold text-ink dark:text-white hover:border-primary/40 shrink-0"
                                >
                                    Abrir
                                </a>
                            </section>
                        </div>
                    )}
                </div>
            )}

            {/* ABA 3: NOTIFICAÇÕES */}
            {activeTab === 'notifications' && (
                <section className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs space-y-4">
                    <div>
                        <h3 className="font-display text-lg font-bold text-ink dark:text-white">Avisos Operacionais</h3>
                        <p className="text-xs text-ink-soft mt-0.5">
                            Escolha quais avisos aparecem na central de notificações.
                        </p>
                    </div>

                    {(notificationsMessage || notificationPreferences.error) && (
                        <div className={`p-3 rounded-xl border text-xs font-semibold ${
                            notificationsMessage?.type === 'success'
                                ? 'bg-success/10 border-success/25 text-success'
                                : 'bg-danger/10 border-danger/25 text-danger'
                        }`}>
                            {notificationsMessage?.text || notificationPreferences.error}
                        </div>
                    )}

                    <form id="settings-notifications-form" onSubmit={handleSaveNotificationPreferences} className="space-y-4">
                        {notificationPreferences.loading ? (
                            <p className="text-sm text-ink-soft">Carregando preferências...</p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {notificationPreferences.preferences.map((preference) => (
                                    <label
                                        key={preference.type}
                                        className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 transition-colors ${
                                            preference.enabled
                                                ? 'border-primary/40 bg-primary/5'
                                                : 'border-line dark:border-border-dark bg-cream/40 dark:bg-surface-dark'
                                        }`}
                                    >
                                        <span>
                                            <span className="block text-sm font-bold text-ink dark:text-white">{preference.label}</span>
                                            <span className="mt-0.5 block text-xs text-ink-soft">{preference.description}</span>
                                        </span>
                                        <input
                                            type="checkbox"
                                            checked={preference.enabled}
                                            onChange={() => {
                                                setNotificationsMessage(null);
                                                notificationPreferences.togglePreference(preference.type);
                                            }}
                                            className="size-5 shrink-0 accent-primary"
                                        />
                                    </label>
                                ))}
                            </div>
                        )}
                    </form>
                </section>
            )}

            {/* ABA 4: SEGURANÇA & PLANO */}
            {activeTab === 'security' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <section className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs">
                            <h3 className="font-display text-lg font-bold text-ink dark:text-white mb-4">Alterar Senha</h3>
                            <form onSubmit={handleUpdatePassword} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-ink-soft">Nova Senha</label>
                                    <input
                                        type="password"
                                        required
                                        minLength={6}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <label className="text-xs font-semibold text-ink-soft">Confirmar Nova Senha</label>
                                    <input
                                        type="password"
                                        required
                                        value={confirmPassword}
                                        onChange={(e) => setConfirmPassword(e.target.value)}
                                        className="w-full bg-cream dark:bg-surface-dark border border-line dark:border-border-dark rounded-xl py-2.5 px-3 text-sm text-ink dark:text-white focus:border-primary outline-none"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full bg-primary hover:bg-primary-dark text-night font-bold py-2.5 rounded-xl text-sm transition-colors disabled:opacity-50"
                                >
                                    {loading ? 'Alterando...' : 'Atualizar Senha'}
                                </button>
                            </form>
                        </section>

                        <section className="bg-card dark:bg-card-dark p-4 sm:p-6 rounded-xl border border-line dark:border-border-dark shadow-xs flex flex-col justify-between gap-4">
                            <div className="space-y-4">
                                <h3 className="font-display text-lg font-bold text-ink dark:text-white">Plano e Conta</h3>
                                <div className="space-y-3 text-sm">
                                    <div className="flex items-center justify-between border-b border-line dark:border-border-dark pb-2">
                                        <span className="text-ink-soft">Plano atual</span>
                                        <span className="font-bold text-ink dark:text-white">{formatTenantPlanLabel(currentTenant?.plan)}</span>
                                    </div>
                                    <div className="flex items-center justify-between border-b border-line dark:border-border-dark pb-2">
                                        <span className="text-ink-soft">Membro desde</span>
                                        <span className="font-semibold text-ink dark:text-white">{formatDate(user?.created_at)}</span>
                                    </div>
                                    <div className="flex items-center justify-between">
                                        <span className="text-ink-soft">Último acesso</span>
                                        <span className="font-semibold text-ink dark:text-white">{formatDate(user?.last_sign_in_at)}</span>
                                    </div>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() =>
                                    openAssistedUpgradeChannel({
                                        tenantName: currentTenant?.name || profile.shop_name,
                                        currentPlan: currentTenant?.plan,
                                        contextReason: 'Configurações da Unidade',
                                    })
                                }
                                className="w-full py-2.5 rounded-xl border border-line dark:border-border-dark bg-cream/60 dark:bg-surface-dark hover:border-primary/40 text-xs font-bold text-ink dark:text-white transition-colors"
                            >
                                Solicitar Upgrade de Plano
                            </button>
                        </section>
                    </div>

                    {isManagement && <AuditPinSection />}
                </div>
            )}
        </div>
    );
};

export default Settings;
