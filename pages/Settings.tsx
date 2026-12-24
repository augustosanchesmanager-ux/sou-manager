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
import {
    REFUND_METHODS,
    DEFAULT_REFUND_METHOD,
    getTenantRefundMethod,
    upsertTenantRefundMethod,
    type RefundMethod,
} from '../src/lib/finance/refundConfig';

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

    // M4-P8: configuração de reembolso (refund_method por tenant)
    const [refundMethod, setRefundMethod] = useState<RefundMethod>(DEFAULT_REFUND_METHOD);
    const [refundLoading, setRefundLoading] = useState(false);
    const [refundSaving, setRefundSaving] = useState(false);
    const [refundMessage, setRefundMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
    const isManagement = authAccessRole === 'manager' || authAccessRole === 'superadmin';

    useEffect(() => {
        if (!tenantId || !isManagement) return;

        const fetchRefundMethod = async () => {
            setRefundLoading(true);
            try {
                const result = await getTenantRefundMethod({ tenantId, supabase });
                setRefundMethod(result.refundMethod);
            } catch (err) {
                console.error('[Settings][P8] Erro ao carregar método de reembolso:', err);
            } finally {
                setRefundLoading(false);
            }
        };

        void fetchRefundMethod();
    }, [tenantId, isManagement]);

    const handleSaveRefundMethod = async () => {
        if (!tenantId) return;

        setRefundSaving(true);
        setRefundMessage(null);

        try {
            await upsertTenantRefundMethod({ tenantId, refundMethod, supabase });
            setRefundMessage({ type: 'success', text: 'Método de reembolso atualizado com sucesso.' });
        } catch (err) {
            setRefundMessage({ type: 'error', text: (err as Error).message || 'Erro ao salvar método de reembolso.' });
        } finally {
            setRefundSaving(false);
        }
    };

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

    return (
        <div className="max-w-4xl mx-auto space-y-8 animate-fade-in">
            <header>
                <h2 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Configurações</h2>
                <p className="text-slate-500 mt-1">Gerencie seu perfil, segurança e acompanhe sua utilização.</p>
            </header>

            {message && (
                <div className={`p-4 rounded-xl border flex items-center gap-3 animate-fade-in ${message.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-500'
                        : 'bg-red-500/10 border-red-500/20 text-red-500'
                    }`}>
                    <span className="material-symbols-outlined">
                        {message.type === 'success' ? 'check_circle' : 'error'}
                    </span>
                    <p className="text-sm font-bold">{message.text}</p>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {/* Profile Section */}
                <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm md:col-span-2">
                    <div className="flex items-center gap-3 mb-6">
                        <span className="material-symbols-outlined text-primary">person_edit</span>
                        <h3 className="font-bold text-slate-900 dark:text-white">Dados Cadastrais</h3>
                    </div>

                    <div className={`mb-5 rounded-xl border px-4 py-3 flex items-center justify-between gap-4 ${missingRequired === 0
                        ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                        : 'bg-amber-500/10 border-amber-500/20 text-amber-600'
                        }`}>
                        <p className="text-sm font-bold">
                            {missingRequired === 0
                                ? 'Cadastro completo. Seu perfil está pronto para operação.'
                                : `Faltam ${missingRequired} campo(s) obrigatório(s) para completar seu cadastro.`}
                        </p>
                        <span className="material-symbols-outlined">{missingRequired === 0 ? 'verified' : 'rule'}</span>
                    </div>

                    <form onSubmit={handleUpdateProfile} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Nome *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.first_name}
                                    onChange={(e) => handleProfileField('first_name', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Sobrenome *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.last_name}
                                    onChange={(e) => handleProfileField('last_name', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Nome da Barbearia *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.shop_name}
                                    onChange={(e) => handleProfileField('shop_name', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Tipo de Negócio *</label>
                                <select
                                    required
                                    value={profile.business_type}
                                    onChange={(e) => handleProfileField('business_type', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm text-slate-900 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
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
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Telefone/WhatsApp *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.phone}
                                    onChange={(e) => handleProfileField('phone', e.target.value)}
                                    placeholder="(11) 99999-9999"
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Tipo de Pessoa *</label>
                                <select
                                    required
                                    value={profile.person_type}
                                    onChange={(e) => handleProfileField('person_type', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm text-slate-900 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                >
                                    <option value="pf">Pessoa Física</option>
                                    <option value="pj">Pessoa Jurídica</option>
                                </select>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">{profile.person_type === 'pf' ? 'CPF *' : 'CNPJ *'}</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.document}
                                    onChange={(e) => handleProfileField('document', e.target.value)}
                                    placeholder={profile.person_type === 'pf' ? '000.000.000-00' : '00.000.000/0000-00'}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">E-mail Fiscal/Financeiro</label>
                            <input
                                type="email"
                                value={profile.fiscal_email}
                                onChange={(e) => handleProfileField('fiscal_email', e.target.value)}
                                placeholder="financeiro@suaempresa.com"
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">CEP *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.zip_code}
                                    onChange={(e) => handleProfileField('zip_code', e.target.value)}
                                    placeholder="00000-000"
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                                {(cepLoading || cepMessage) && (
                                    <p className={`text-[11px] ${cepMessage?.includes('não') ? 'text-amber-600' : 'text-emerald-600'}`}>
                                        {cepLoading ? 'Consultando CEP...' : cepMessage}
                                    </p>
                                )}
                            </div>
                            <div className="space-y-1.5 md:col-span-2">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Rua/Avenida *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.street}
                                    onChange={(e) => handleProfileField('street', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Número *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.number}
                                    onChange={(e) => handleProfileField('number', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <div className="space-y-1.5 md:col-span-2">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Bairro *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.neighborhood}
                                    onChange={(e) => handleProfileField('neighborhood', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Cidade *</label>
                                <input
                                    type="text"
                                    required
                                    value={profile.city}
                                    onChange={(e) => handleProfileField('city', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">UF *</label>
                                <select
                                    required
                                    value={profile.state}
                                    onChange={(e) => handleProfileField('state', e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm text-slate-900 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
                                >
                                    {BR_STATES.map((state) => (
                                        <option key={state} value={state}>{state}</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Complemento</label>
                            <input
                                type="text"
                                value={profile.complement}
                                onChange={(e) => handleProfileField('complement', e.target.value)}
                                placeholder="Sala, bloco, referência..."
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Instagram</label>
                                <input
                                    type="text"
                                    value={profile.instagram}
                                    onChange={(e) => handleProfileField('instagram', e.target.value)}
                                    placeholder="@sua_barbearia"
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Site</label>
                                <input
                                    type="url"
                                    value={profile.website}
                                    onChange={(e) => handleProfileField('website', e.target.value)}
                                    placeholder="https://www.suaempresa.com.br"
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5 opacity-60">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">E-mail da Conta (Não editável)</label>
                            <input
                                type="email"
                                value={user?.email || ''}
                                readOnly
                                className="w-full bg-slate-100 dark:bg-surface-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm cursor-not-allowed"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full mt-4 bg-primary hover:bg-primary-dark text-night font-bold py-3 rounded-xl transition-all shadow-lg shadow-primary/20 disabled:opacity-50"
                        >
                            {loading ? 'Salvando...' : 'Salvar Dados Cadastrais'}
                        </button>
                    </form>
                </section>

                {/* Password Section */}
                <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm">
                    <div className="flex items-center gap-3 mb-6">
                        <span className="material-symbols-outlined text-primary">lock_reset</span>
                        <h3 className="font-bold text-slate-900 dark:text-white">Segurança</h3>
                    </div>

                    <form onSubmit={handleUpdatePassword} className="space-y-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Nova Senha</label>
                            <input
                                type="password"
                                required
                                minLength={6}
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">Confirmar Nova Senha</label>
                            <input
                                type="password"
                                required
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full mt-4 bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark hover:border-primary text-slate-700 dark:text-white font-bold py-3 rounded-xl transition-all disabled:opacity-50"
                        >
                            {loading ? 'Alterando...' : 'Alterar Senha'}
                        </button>
                    </form>
                </section>
            </div>

            {/* Notification Preferences Section */}
            <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                    <span className="material-symbols-outlined text-primary">notifications_active</span>
                    <h3 className="font-bold text-slate-900 dark:text-white">Notificações</h3>
                </div>
                <p className="text-xs text-slate-500 mb-6">
                    Escolha quais avisos operacionais devem aparecer na central de notificações.
                </p>

                {(notificationsMessage || notificationPreferences.error) && (
                    <div className={`mb-4 p-3 rounded-lg border text-sm font-bold flex items-center gap-2 ${
                        notificationsMessage?.type === 'success'
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                            : 'bg-red-500/10 border-red-500/20 text-red-500'
                    }`}>
                        <span className="material-symbols-outlined text-sm">
                            {notificationsMessage?.type === 'success' ? 'check_circle' : 'error'}
                        </span>
                        {notificationsMessage?.text || notificationPreferences.error}
                    </div>
                )}

                <form onSubmit={handleSaveNotificationPreferences} className="space-y-4">
                    {notificationPreferences.loading ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {[1, 2, 3, 4, 5, 6].map((item) => (
                                <div key={item} className="h-20 rounded-xl bg-slate-100 dark:bg-white/5 animate-pulse" />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {notificationPreferences.preferences.map((preference) => (
                                <label
                                    key={preference.type}
                                    className={`flex cursor-pointer items-center justify-between gap-4 rounded-xl border p-4 transition-all ${
                                        preference.enabled
                                            ? 'border-primary/30 bg-primary/5'
                                            : 'border-slate-200 bg-slate-50 dark:border-border-dark dark:bg-white/[0.02]'
                                    }`}
                                >
                                    <span>
                                        <span className="block text-sm font-bold text-slate-900 dark:text-white">{preference.label}</span>
                                        <span className="mt-1 block text-xs text-slate-500">{preference.description}</span>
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

                    <button
                        type="submit"
                        disabled={notificationPreferences.loading || notificationPreferences.saving || notificationPreferences.preferences.length === 0}
                        className="w-full md:w-auto px-6 bg-primary hover:bg-primary-dark text-night font-bold py-3 rounded-xl transition-all shadow-lg shadow-primary/20 disabled:opacity-50 flex items-center gap-2"
                    >
                        {notificationPreferences.saving ? (
                            <>
                                <span className="animate-spin material-symbols-outlined text-sm">progress_activity</span>
                                Salvando...
                            </>
                        ) : (
                            <>
                                <span className="material-symbols-outlined text-sm">save</span>
                                Salvar Preferências
                            </>
                        )}
                    </button>
                </form>
            </section>

            {/* Business Goals Section */}
            <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm">
                <div className="flex items-center gap-3 mb-6">
                    <span className="material-symbols-outlined text-emerald-500">track_changes</span>
                    <h3 className="font-bold text-slate-900 dark:text-white">Metas do Negócio</h3>
                </div>
                <p className="text-xs text-slate-500 mb-6">Essas metas alimentam os indicadores do Dashboard.</p>

                {goalsMessage && (
                    <div className={`mb-4 p-3 rounded-lg border text-sm font-bold flex items-center gap-2 ${
                        goalsMessage.type === 'success'
                            ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-600'
                            : 'bg-red-500/10 border-red-500/20 text-red-500'
                    }`}>
                        <span className="material-symbols-outlined text-sm">
                            {goalsMessage.type === 'success' ? 'check_circle' : 'error'}
                        </span>
                        {goalsMessage.text}
                    </div>
                )}

                <form onSubmit={handleSaveGoals} className="space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
                                Meta de Faturamento Mensal
                            </label>
                            <div className="relative">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">R$</span>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    value={goals.revenue_goal}
                                    onChange={(e) => {
                                        const value = e.target.value.replace(/[^\d,]/g, '');
                                        setGoals(prev => ({ ...prev, revenue_goal: value }));
                                    }}
                                    placeholder="0,00"
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 pl-8 pr-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
                                Meta de Agendamentos Mensal
                            </label>
                            <input
                                type="number"
                                min="0"
                                value={goals.appointments_goal}
                                onChange={(e) => setGoals(prev => ({ ...prev, appointments_goal: e.target.value }))}
                                placeholder="0"
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>

                        <div className="space-y-1.5">
                            <label className="text-xs font-bold uppercase tracking-widest text-slate-500">
                                Meta de Novos Clientes Mensal
                            </label>
                            <input
                                type="number"
                                min="0"
                                value={goals.clients_goal}
                                onChange={(e) => setGoals(prev => ({ ...prev, clients_goal: e.target.value }))}
                                placeholder="0"
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-2.5 px-3 text-sm focus:ring-1 focus:ring-primary outline-none transition-all"
                            />
                        </div>
                    </div>

                    <button
                        type="submit"
                        disabled={goalsLoading}
                        className="w-full md:w-auto px-6 bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 rounded-xl transition-all shadow-lg shadow-emerald-500/20 disabled:opacity-50 flex items-center gap-2"
                    >
                        {goalsLoading ? (
                            <>
                                <span className="animate-spin material-symbols-outlined text-sm">progress_activity</span>
                                Salvando...
                            </>
                        ) : (
                            <>
                                <span className="material-symbols-outlined text-sm">save</span>
                                Salvar Metas
                            </>
                        )}
                    </button>
                </form>
            </section>

            {/* Atalho espelhado: Horários Fixos / Cadeira Cativa */}
            {isManagement && (
                <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="material-symbols-outlined text-amber-500">event_repeat</span>
                            <h3 className="font-bold text-slate-900 dark:text-white text-lg">Horários Fixos / Cadeira Cativa</h3>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                            Gerencie clientes fixos da semana, prazo de expiração de pendentes e geração em lote direto na Agenda.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            window.location.hash = '#/schedule?openFixed=1';
                        }}
                        className="px-4 py-2.5 rounded-xl bg-primary text-night font-bold text-xs hover:bg-primary/90 transition-all shrink-0"
                    >
                        Abrir Horários Fixos na Agenda
                    </button>
                </section>
            )}

            {/* ADR-059 D-5: Central de Regras de Negócio por Tenant */}
            {isManagement && <BusinessRulesSection tenantId={tenantId} />}

            {/* M4-P8: Refund Method Section */}
            {isManagement && (
                <section className="bg-white dark:bg-card-dark p-8 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm overflow-hidden relative">
                    <div className="flex items-center gap-3 mb-6">
                        <span className="material-symbols-outlined text-primary">currency_exchange</span>
                        <h3 className="font-bold text-slate-900 dark:text-white text-lg">Configuração de Reembolso</h3>
                    </div>

                    <p className="text-sm text-slate-500 dark:text-slate-400 mb-6 max-w-xl">
                        Define como os reembolsos de pagamentos cancelados serão processados por padrão
                        (estorno de antecipação/parcial em cancelamentos de agendamento).
                    </p>

                    <div className="space-y-4 max-w-xl">
                        <div className="space-y-2">
                            <label className="text-sm font-bold text-slate-700 dark:text-slate-300">Método de reembolso padrão</label>
                            <select
                                value={refundMethod}
                                onChange={(e) => setRefundMethod(e.target.value as RefundMethod)}
                                disabled={refundLoading || refundSaving}
                                className="w-full px-4 py-3 rounded-xl border border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark text-slate-900 dark:text-white text-sm font-medium focus:ring-2 focus:ring-primary focus:border-transparent"
                            >
                                {REFUND_METHODS.map((method) => (
                                    <option key={method.value} value={method.value}>{method.label}</option>
                                ))}
                            </select>
                        </div>

                        {refundMessage && (
                            <p className={`text-sm font-medium ${refundMessage.type === 'success' ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                                {refundMessage.text}
                            </p>
                        )}

                        <button
                            onClick={handleSaveRefundMethod}
                            disabled={refundLoading || refundSaving}
                            className="px-6 py-3 rounded-xl bg-primary text-night text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50"
                        >
                            {refundSaving ? 'Salvando...' : 'Salvar configuração'}
                        </button>
                    </div>
                </section>
            )}

            {/* F10 / UXQ-001 (#389): Maquininhas consolidado na tela dedicada /payment-terminals */}
            {isManagement && (
                <section className="bg-white dark:bg-card-dark p-6 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div>
                        <h3 className="text-base font-bold text-slate-900 dark:text-white">Maquininhas e Taxas de Cartão</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                            Gerencie adquirentes, taxas de débito/crédito e política de repasse em uma única tela dedicada.
                        </p>
                    </div>
                    <a
                        href="#/payment-terminals"
                        className="inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-primary text-night text-sm font-bold hover:opacity-90 transition-opacity shrink-0"
                    >
                        Abrir Maquininhas e Taxas
                    </a>
                </section>
            )}

            {/* AUDIT-PIN-COMPETENCE: autoatendimento do PIN gerencial */}
            {isManagement && <AuditPinSection />}

            {/* Usage Stats Section */}
            <section className="bg-white dark:bg-card-dark p-8 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm overflow-hidden relative">
                <div className="absolute top-0 right-0 p-8 opacity-5">
                    <span className="material-symbols-outlined text-9xl">analytics</span>
                </div>

                <div className="flex items-center gap-3 mb-8">
                    <span className="material-symbols-outlined text-primary">monitoring</span>
                    <h3 className="font-bold text-slate-900 dark:text-white text-lg">Acompanhamento de Utilização</h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
                    <div className="space-y-2">
                        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Membro desde</p>
                        <p className="font-bold text-slate-900 dark:text-white">{formatDate(user?.created_at)}</p>
                    </div>
                    <div className="space-y-2 border-slate-100 dark:border-white/5 sm:border-l sm:pl-8">
                        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Último Acesso</p>
                        <p className="font-bold text-slate-900 dark:text-white">{formatDate(user?.last_sign_in_at)}</p>
                    </div>
                    <div className="space-y-2 border-slate-100 dark:border-white/5 sm:border-l sm:pl-8">
                        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">Plano Atual</p>
                        <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 bg-primary text-night text-[10px] font-black rounded-md uppercase tracking-wider">
                                {formatTenantPlanLabel(currentTenant?.plan)}
                            </span>
                            <button
                                type="button"
                                onClick={() =>
                                    openAssistedUpgradeChannel({
                                        tenantName: currentTenant?.name || profile.shop_name,
                                        currentPlan: currentTenant?.plan,
                                        contextReason: 'Configurações da Unidade',
                                    })
                                }
                                className="text-[10px] text-primary hover:underline font-bold uppercase tracking-widest cursor-pointer"
                            >
                                Upgrade
                            </button>
                        </div>
                    </div>
                </div>
            </section>
        </div>
    );
};

export default Settings;
