import React, { useState, useEffect } from 'react';
import { promotionRepository, type PromotionRecord } from '../domain/promotion/repository';
import { serviceRepository } from '../domain/service/repository';
import { supplyRepository } from '../domain/supply/repository';
import Button from '../components/ui/Button';
import Toast from '../components/Toast';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import DatePickerInput from '../components/ui/DatePickerInput';
import { getLocalDayRangeIso, getTodayDateKey, toLocalDateKey } from '../src/utils/dateTimezone';
import { formatDateOnlyPtBr } from '../shared/dates/timezone';
import { useAuth } from '../context/AuthContext';

type Promotion = PromotionRecord;

interface ItemOption {
    id: string;
    name: string;
}

const Promotions: React.FC = () => {
    const { tenantId } = useAuth();
    const [promotions, setPromotions] = useState<Promotion[]>([]);
    const [services, setServices] = useState<ItemOption[]>([]);
    const [products, setProducts] = useState<ItemOption[]>([]);
    const [loading, setLoading] = useState(true);
    const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
    const [form, setForm] = useState<Partial<Promotion>>({
        title: '',
        target_type: 'all',
        target_id: '',
        discount_type: 'percentage',
        discount_value: 0,
        start_date: getTodayDateKey(),
        end_date: toLocalDateKey(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
        active: true
    });

    useEffect(() => {
        fetchData();
    }, [tenantId]);

    const fetchData = async () => {
        if (!tenantId) {
            setPromotions([]);
            setServices([]);
            setProducts([]);
            setLoading(false);
            return;
        }

        setLoading(true);
        try {
            const [promoData, servData, prodData] = await Promise.all([
                promotionRepository.list(tenantId),
                serviceRepository.listActive(tenantId),
                supplyRepository.listProductOptions(tenantId)
            ]);

            setPromotions(promoData);
            setServices(servData);
            setProducts(prodData);
        } catch (err: any) {
            setToast({ message: `Erro ao carregar promoções: ${err?.message || 'Erro desconhecido'}`, type: 'error' });
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!tenantId) return;

        const payload = {
            ...form,
            start_date: getLocalDayRangeIso(form.start_date).startIso,
            end_date: getLocalDayRangeIso(form.end_date).endIso,
        } as Record<string, unknown>;
        if (payload.target_type === 'all') payload.target_id = null;
        if ((payload.target_type === 'service' || payload.target_type === 'product') && !payload.target_id) {
            setToast({ message: 'Selecione um item alvo', type: 'error' });
            return;
        }

        try {
            await promotionRepository.create(tenantId, payload);
            setToast({ message: 'Promoção criada com sucesso!', type: 'success' });
            setIsModalOpen(false);
            setForm({
                title: '', target_type: 'all', target_id: '', discount_type: 'percentage',
                discount_value: 0,
                start_date: getTodayDateKey(),
                end_date: toLocalDateKey(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)),
                active: true
            });
            fetchData();
        } catch (err: any) {
            setToast({ message: `Erro: ${err?.message || 'Erro ao criar promoção'}`, type: 'error' });
        }
    };

    const toggleActive = async (id: string, current: boolean) => {
        if (!tenantId) return;
        try {
            await promotionRepository.setActive(id, tenantId, !current);
            fetchData();
        } catch (err: any) {
            setToast({ message: `Erro ao atualizar promoção: ${err?.message || 'Erro desconhecido'}`, type: 'error' });
        }
    };

    const deletePromo = (id: string) => {
        if (!tenantId) return;
        setConfirmDeleteId(id);
    };

    const confirmDeletePromo = async () => {
        if (!tenantId || !confirmDeleteId) return;
        const id = confirmDeleteId;
        setConfirmDeleteId(null);
        try {
            await promotionRepository.remove(id, tenantId);
            setToast({ message: 'Promoção excluída', type: 'info' });
            fetchData();
        } catch (err: any) {
            setToast({ message: `Erro ao excluir promoção: ${err?.message || 'Erro desconhecido'}`, type: 'error' });
        }
    };

    const getTargetName = (type: string, id: string | null) => {
        if (type === 'all') return 'Todos os itens';
        if (type === 'service') return services.find(s => s.id === id)?.name || 'Serviço excluído';
        if (type === 'product') return products.find(p => p.id === id)?.name || 'Produto excluído';
        return 'Desconhecido';
    };

    return (
        <div className="space-y-6 animate-fade-in">
            {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
            <ConfirmDialog
                isOpen={Boolean(confirmDeleteId)}
                onClose={() => setConfirmDeleteId(null)}
                onConfirm={confirmDeletePromo}
                title="Excluir promoção"
                message="Deseja excluir esta promoção?"
                confirmLabel="Excluir"
            />

            <div className="flex justify-between items-center sm:flex-row flex-col gap-4">
                <div>
                    <h2 className="text-3xl font-bold text-slate-900 dark:text-white tracking-tight">Promoções e Ofertas</h2>
                    <p className="text-slate-500 mt-1 flex items-center gap-2">
                        <span className="material-symbols-outlined text-sm text-amber-500">local_fire_department</span>
                        Crie estratégias de vendas e descontos
                    </p>
                </div>
                <Button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 shadow-lg shadow-primary/20">
                    <span className="material-symbols-outlined text-sm">add</span> Nova Promoção
                </Button>
            </div>

            {loading ? (
                <div className="flex justify-center py-20">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                </div>
            ) : promotions.length === 0 ? (
                <div className="bg-white dark:bg-card-dark rounded-xl border border-slate-200 dark:border-border-dark p-12 text-center text-slate-500 shadow-sm">
                    <div className="size-16 bg-slate-100 dark:bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
                        <span className="material-symbols-outlined text-3xl text-slate-400">loyalty</span>
                    </div>
                    <p className="font-bold text-slate-700 dark:text-slate-300">Nenhuma promoção ativa</p>
                    <p className="text-sm mt-1">Atraia mais clientes criando sua primeira oferta especial.</p>
                </div>
            ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {promotions.map(promo => {
                        const endDateKey = toLocalDateKey(promo.end_date);
                        const isExpired = Boolean(endDateKey) && endDateKey < getTodayDateKey();
                        const statusColor = !promo.active ? 'bg-slate-100 text-slate-600' : isExpired ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600';
                        const statusText = !promo.active ? 'Inativo' : isExpired ? 'Expirado' : 'Ativo';

                        return (
                            <div key={promo.id} className="bg-white dark:bg-card-dark rounded-xl border border-slate-200 dark:border-border-dark shadow-sm hover:shadow-md transition-all relative overflow-hidden group">
                                <div className={`absolute top-0 w-full h-1 ${promo.active && !isExpired ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-slate-300 dark:bg-slate-700'}`}></div>
                                <div className="p-6">
                                    <div className="flex justify-between items-start mb-4">
                                        <div className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${statusColor}`}>
                                            {statusText}
                                        </div>
                                        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                            <button onClick={() => toggleActive(promo.id, promo.active)} className="text-slate-400 hover:text-primary transition-colors">
                                                <span className="material-symbols-outlined text-lg">{promo.active ? 'pause_circle' : 'play_circle'}</span>
                                            </button>
                                            <button onClick={() => deletePromo(promo.id)} className="text-slate-400 hover:text-rose-500 transition-colors">
                                                <span className="material-symbols-outlined text-lg">delete</span>
                                            </button>
                                        </div>
                                    </div>

                                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mb-1 line-clamp-1">{promo.title}</h3>
                                    <p className="text-sm text-slate-500 mb-4">{getTargetName(promo.target_type, promo.target_id)}</p>

                                    <div className="flex items-end gap-2 mb-4">
                                        <span className="text-3xl font-black text-rose-500 leading-none">
                                            {promo.discount_type === 'percentage' ? `${promo.discount_value}%` : `R$ ${promo.discount_value.toFixed(2)}`}
                                        </span>
                                        <span className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-1">OFF</span>
                                    </div>

                                    <div className="bg-slate-50 dark:bg-white/5 rounded-lg p-3 flex items-center gap-3">
                                        <span className="material-symbols-outlined text-slate-400 text-lg">event</span>
                                        <div className="text-xs text-slate-600 dark:text-slate-300">
                                            Válido: <br />
                                            <span className="font-bold">{formatDateOnlyPtBr(promo.start_date)}</span> até <span className="font-bold">{formatDateOnlyPtBr(promo.end_date)}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Modal */}
            <Modal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                title="Nova Promoção"
                maxWidth="lg"
            >
                <form onSubmit={handleSave} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Título da Promoção</label>
                        <input
                            type="text"
                            required
                            value={form.title}
                            onChange={e => setForm({ ...form, title: e.target.value })}
                            placeholder="Ex: Black Friday 2024"
                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                        />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Aplica-se A</label>
                            <select
                                value={form.target_type}
                                onChange={e => setForm({ ...form, target_type: e.target.value as any, target_id: '' })}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                            >
                                <option value="all">Todo o Sistema</option>
                                <option value="service">Serviço Específico</option>
                                <option value="product">Produto Específico</option>
                            </select>
                        </div>

                        {form.target_type !== 'all' && (
                            <div>
                                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Selecione</label>
                                <select
                                    required
                                    value={form.target_id || ''}
                                    onChange={e => setForm({ ...form, target_id: e.target.value })}
                                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                                >
                                    <option value="">-- Escolha --</option>
                                    {form.target_type === 'service'
                                        ? services.map(s => <option key={s.id} value={s.id}>{s.name}</option>)
                                        : products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)
                                    }
                                </select>
                            </div>
                        )}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Tipo Desconto</label>
                            <select
                                value={form.discount_type}
                                onChange={e => setForm({ ...form, discount_type: e.target.value as any })}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                            >
                                <option value="percentage">Porcentagem (%)</option>
                                <option value="fixed">Valor Fixo (R$)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Valor</label>
                            <input
                                type="number"
                                required
                                step="0.01"
                                value={Number.isFinite(form.discount_value) ? form.discount_value : ''}
                                onChange={e => {
                                    const parsed = parseFloat(e.target.value);
                                    setForm({ ...form, discount_value: e.target.value === '' || !Number.isFinite(parsed) ? 0 : parsed });
                                }}
                                className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                          <div>
                              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Início</label>
                              <DatePickerInput
                                  required
                                  value={form.start_date}
                                  onChange={e => setForm({ ...form, start_date: e.target.value })}
                                  className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                              />
                          </div>
                          <div>
                              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Término</label>
                              <DatePickerInput
                                  required
                                  value={form.end_date}
                                  onChange={e => setForm({ ...form, end_date: e.target.value })}
                                  className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg p-3 text-sm text-slate-900 dark:text-white focus:ring-1 focus:ring-primary outline-none"
                              />
                        </div>
                    </div>

                    <div className="pt-4 flex gap-3 border-t border-slate-100 dark:border-border-dark">
                        <button
                            type="button"
                            onClick={() => setIsModalOpen(false)}
                            className="flex-1 py-3 rounded-lg text-sm font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 transition-colors"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className="flex-1 py-3 rounded-lg text-sm font-bold text-night bg-primary hover:bg-primary/90 shadow-lg shadow-primary/20 transition-all flex items-center justify-center gap-2"
                        >
                            <span className="material-symbols-outlined text-sm">save</span>
                            Salvar Promoção
                        </button>
                    </div>
                </form>
            </Modal>
        </div>
    );
};

export default Promotions;
