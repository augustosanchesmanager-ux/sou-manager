import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { usePaymentTerminals } from '../../src/hooks/usePaymentTerminals';
import type { PaymentTerminalWithRates, TerminalAcquirer, TerminalRateMethod } from '../../domain/paymentTerminal/types';
import {
  parseLocalizedPercent,
  parseSettlementDays,
  resolvePaymentTerms,
  SETTLEMENT_DAY_PRESETS,
} from '../../domain/paymentTerminal/paymentTerms';
import { cardFeeRepository } from '../../domain/paymentTerminal/cardFeeRepository';
import type { CardFeePolicy } from '../../domain/paymentTerminal/cardFeeSplitEngine';
import ConfirmDialog from '../ui/ConfirmDialog';

const POPULAR_ACQUIRERS: TerminalAcquirer[] = [
  'Stone',
  'PagBank',
  'InfinitePay',
  'Cielo',
  'Rede',
  'Mercado Pago',
  'Ton',
  'SafraPay',
  'Outro',
];

export const PaymentTerminalsSection: React.FC = () => {
  const {
    terminals,
    loading,
    error,
    createTerminal,
    updateTerminal,
    setDefaultTerminal,
    deleteTerminal,
  } = usePaymentTerminals();

  const { tenantId } = useAuth();
  const [globalPolicy, setGlobalPolicy] = useState<CardFeePolicy>('gross');
  const [policySaving, setPolicySaving] = useState(false);
  const [terminalToDelete, setTerminalToDelete] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    if (tenantId) {
      cardFeeRepository.getTenantDefaultPolicy(tenantId).then(setGlobalPolicy).catch(() => setGlobalPolicy('gross'));
    }
  }, [tenantId]);

  const handleUpdateGlobalPolicy = async (policy: CardFeePolicy) => {
    if (!tenantId) return;
    setPolicySaving(true);
    try {
      await cardFeeRepository.setTenantDefaultPolicy(tenantId, policy);
      setGlobalPolicy(policy);
    } finally {
      setPolicySaving(false);
    }
  };

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTerminalId, setEditingTerminalId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [acquirer, setAcquirer] = useState<TerminalAcquirer>('Stone');
  const [isDefault, setIsDefault] = useState(terminals.length === 0);

  // Taxas e prazos editáveis por modalidade
  const [debitRate, setDebitRate] = useState('1,25');
  const [debitDays, setDebitDays] = useState('1');

  const [creditSightRate, setCreditSightRate] = useState('2,89');
  const [creditSightDays, setCreditSightDays] = useState('30');

  const [creditInstallmentRate, setCreditInstallmentRate] = useState('4,49');
  const [creditInstallmentDays, setCreditInstallmentDays] = useState('30');

  const [pixRate, setPixRate] = useState('0');
  const [pixDays, setPixDays] = useState('0');

  const [linkRate, setLinkRate] = useState('0');
  const [linkDays, setLinkDays] = useState('30');

  const handleOpenModal = () => {
    setEditingTerminalId(null);
    setName('');
    setAcquirer('Stone');
    setIsDefault(terminals.length === 0);
    setDebitRate('1,25');
    setDebitDays('1');
    setCreditSightRate('2,89');
    setCreditSightDays('30');
    setCreditInstallmentRate('4,49');
    setCreditInstallmentDays('30');
    setPixRate('0');
    setPixDays('0');
    setLinkRate('0');
    setLinkDays('30');
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (terminal: PaymentTerminalWithRates) => {
    const debit = resolvePaymentTerms(terminal, 'debit');
    const creditSight = resolvePaymentTerms(terminal, 'credit_sight');
    const creditInst = resolvePaymentTerms(terminal, 'credit_installment');
    const pix = resolvePaymentTerms(terminal, 'pix');
    const link = resolvePaymentTerms(terminal, 'payment_link');

    setEditingTerminalId(terminal.id);
    setName(terminal.name);
    setAcquirer((terminal.acquirer as TerminalAcquirer) || 'Outro');
    setIsDefault(terminal.is_default);
    setDebitRate(String(debit.feePercent).replace('.', ','));
    setDebitDays(String(debit.settlementDays));
    setCreditSightRate(String(creditSight.feePercent).replace('.', ','));
    setCreditSightDays(String(creditSight.settlementDays));
    setCreditInstallmentRate(String(creditInst.feePercent).replace('.', ','));
    setCreditInstallmentDays(String(creditInst.settlementDays));
    setPixRate(String(pix.feePercent).replace('.', ','));
    setPixDays(String(pix.settlementDays));
    setLinkRate(String(link.feePercent).replace('.', ','));
    setLinkDays(String(link.settlementDays));
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Informe o nome da maquininha.');
      return;
    }

    const methodFields: Array<{
      label: string;
      method: TerminalRateMethod;
      rateStr: string;
      daysStr: string;
      defaultDays: number;
      minInst: number;
      maxInst: number;
    }> = [
      { label: 'Débito', method: 'debit', rateStr: debitRate, daysStr: debitDays, defaultDays: 1, minInst: 1, maxInst: 1 },
      { label: 'Crédito à Vista', method: 'credit_sight', rateStr: creditSightRate, daysStr: creditSightDays, defaultDays: 30, minInst: 1, maxInst: 1 },
      { label: 'Crédito Parcelado', method: 'credit_installment', rateStr: creditInstallmentRate, daysStr: creditInstallmentDays, defaultDays: 30, minInst: 2, maxInst: 12 },
      { label: 'Pix', method: 'pix', rateStr: pixRate, daysStr: pixDays, defaultDays: 0, minInst: 1, maxInst: 1 },
      { label: 'Link de Pagamento', method: 'payment_link', rateStr: linkRate, daysStr: linkDays, defaultDays: 30, minInst: 1, maxInst: 1 },
    ];

    const parsedRates: Array<{
      method: TerminalRateMethod;
      installments_min: number;
      installments_max: number;
      rate_percentage: number;
      settlement_days: number;
    }> = [];

    for (const field of methodFields) {
      const pct = parseLocalizedPercent(field.rateStr);
      if (!pct.valid) {
        setFormError(`${field.label}: ${pct.error}`);
        return;
      }
      const days = parseSettlementDays(field.daysStr, field.defaultDays);
      if (!days.valid) {
        setFormError(`${field.label}: ${days.error}`);
        return;
      }
      parsedRates.push({
        method: field.method,
        installments_min: field.minInst,
        installments_max: field.maxInst,
        rate_percentage: pct.value,
        settlement_days: days.value,
      });
    }

    try {
      setSubmitting(true);
      setFormError(null);

      const payload = {
        name: name.trim(),
        acquirer,
        is_default: isDefault,
        rates: parsedRates,
      };

      if (editingTerminalId) {
        await updateTerminal(editingTerminalId, payload);
      } else {
        await createTerminal(payload);
      }

      setIsModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Erro ao salvar maquininha.');
    } finally {
      setSubmitting(false);
    }
  };

  const getMethodRate = (terminalRates: any[], method: TerminalRateMethod) => {
    return terminalRates.find((r) => r.method === method);
  };

  return (
    <section className="bg-white dark:bg-card-dark p-8 rounded-2xl border border-slate-200 dark:border-border-dark shadow-sm overflow-hidden relative">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <span className="material-symbols-outlined text-primary text-2xl">point_of_sale</span>
          <div>
            <h3 className="font-bold text-slate-900 dark:text-white text-lg">
              Maquininhas de Cartão e Taxas (PDV Avançado)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Cadastre suas maquininhas e taxas para calcular o valor líquido real e prever o recebimento no banco.
            </p>
          </div>
        </div>

        <button
          onClick={handleOpenModal}
          className="px-4 py-2.5 bg-primary hover:bg-primary-hover text-night text-xs font-bold rounded-xl transition-all shadow-md shadow-primary/20 flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-sm">add</span>
          Adicionar Maquininha
        </button>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {/* Política Padrão de Rateio de Taxas da Barbearia (Frente B) */}
      <div className="mb-6 p-5 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <span className="material-symbols-outlined text-amber-500 text-lg">percent</span>
              Política Padrão de Rateio de Taxas nas Comissões
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define como as taxas de maquininha são absorvidas ou rateadas na comissão dos barbeiros. Exceções individuais podem ser definidas no cadastro de cada colaborador na aba Equipe.
            </p>
          </div>
          {policySaving && (
            <span className="text-[10px] text-amber-500 font-bold animate-pulse">Salvando...</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={() => handleUpdateGlobalPolicy('gross')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              globalPolicy === 'gross'
                ? 'border-amber-500 bg-amber-500/10 text-amber-400 shadow-sm'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] text-slate-400 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Bruto (100% Casa)</span>
              {globalPolicy === 'gross' && <span className="size-2 rounded-full bg-amber-500" />}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Barbearia absorve as taxas. Barbeiro recebe comissão integral e é sinalizado como <strong>isento</strong> no extrato.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleUpdateGlobalPolicy('split')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              globalPolicy === 'split'
                ? 'border-amber-500 bg-amber-500/10 text-amber-400 shadow-sm'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] text-slate-400 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Dividido (Rateio Proporcional)</span>
              {globalPolicy === 'split' && <span className="size-2 rounded-full bg-amber-500" />}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              A taxa da maquininha é dividida na proporção exata da comissão entre a casa e o profissional.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleUpdateGlobalPolicy('deducted')}
            className={`p-3.5 rounded-xl border text-left transition-all ${
              globalPolicy === 'deducted'
                ? 'border-amber-500 bg-amber-500/10 text-amber-400 shadow-sm'
                : 'border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.02] text-slate-400 hover:border-slate-300'
            }`}
          >
            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center justify-between">
              <span>Descontado (Profissional)</span>
              {globalPolicy === 'deducted' && <span className="size-2 rounded-full bg-amber-500" />}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              A taxa total da operadora é descontada da parcela do profissional no momento do fechamento.
            </p>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center items-center">
          <div className="animate-spin size-6 border-2 border-primary border-t-transparent rounded-full"></div>
        </div>
      ) : terminals.length === 0 ? (
        <div className="py-10 text-center border border-dashed border-slate-200 dark:border-border-dark rounded-xl bg-slate-50/50 dark:bg-white/[0.02]">
          <span className="material-symbols-outlined text-slate-400 text-4xl mb-2">credit_card_off</span>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Nenhuma maquininha cadastrada</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 mb-4">
            Ao cadastrar suas maquininhas, o checkout calcula automaticamente o desconto de operadora e registra o líquido previsto de cada venda.
          </p>
          <button
            onClick={handleOpenModal}
            className="px-4 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-200 text-white dark:text-slate-900 text-xs font-bold rounded-lg transition-colors inline-flex items-center gap-1.5"
          >
            <span className="material-symbols-outlined text-sm">add</span>
            Cadastrar Primeira Maquininha
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {terminals.map((terminal) => {
            const debit = resolvePaymentTerms(terminal, 'debit');
            const creditSight = resolvePaymentTerms(terminal, 'credit_sight');
            const creditInst = resolvePaymentTerms(terminal, 'credit_installment');
            const pix = resolvePaymentTerms(terminal, 'pix');
            const link = resolvePaymentTerms(terminal, 'payment_link');

            return (
              <div
                key={terminal.id}
                className={`p-5 rounded-xl border transition-all ${
                  terminal.is_default
                    ? 'border-emerald-500/40 bg-emerald-50/20 dark:bg-emerald-500/5'
                    : 'border-slate-200 dark:border-border-dark bg-white dark:bg-surface-dark'
                }`}
              >
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-slate-900 dark:text-white text-base">
                        {terminal.name}
                      </h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                        {terminal.acquirer}
                      </span>
                      {terminal.is_default && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500 text-white">
                          Padrão PDV
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {!terminal.is_default && (
                      <button
                        type="button"
                        onClick={() => setDefaultTerminal(terminal.id)}
                        title="Tornar maquininha padrão no checkout"
                        className="p-1.5 text-slate-400 hover:text-emerald-500 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                      >
                        <span className="material-symbols-outlined text-sm">star</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(terminal)}
                      title="Editar taxas e prazos"
                      className="p-1.5 text-slate-400 hover:text-primary rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className="material-symbols-outlined text-sm">edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTerminalToDelete({ id: terminal.id, name: terminal.name })}
                      title="Excluir maquininha"
                      className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className="material-symbols-outlined text-sm">delete</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 border-t border-slate-100 dark:border-white/5 text-xs">
                  {[
                    { label: 'Débito', term: debit },
                    { label: 'Créd. à vista', term: creditSight },
                    { label: 'Parcelado', term: creditInst },
                    { label: 'Pix', term: pix },
                    { label: 'Link Pagto', term: link },
                  ].map((item) => (
                    <div key={item.label} className="p-2 rounded-lg bg-slate-50 dark:bg-white/5">
                      <p className="text-[10px] font-bold text-slate-400 uppercase truncate">{item.label}</p>
                      <p className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                        {item.term.feePercent}%
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        D+{item.term.settlementDays}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Adicionar / Editar Maquininha */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
          <div className="bg-white dark:bg-card-dark rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 dark:border-border-dark relative my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-white/5 mb-5">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-primary">point_of_sale</span>
                <h3 className="font-bold text-slate-900 dark:text-white text-base">
                  {editingTerminalId ? 'Editar Maquininha de Cartão' : 'Nova Maquininha de Cartão'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {editingTerminalId && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200 text-xs">
                Alterações de taxa ou prazo valem apenas para <strong>futuras vendas</strong>. Transações já fechadas preservam o snapshot histórico original.
              </div>
            )}

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {formError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase">Nome de Identificação *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: Stone Balcão 1"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2 px-3 text-sm focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-500 uppercase">Operadora / Adquirente *</label>
                  <select
                    value={acquirer}
                    onChange={(e) => setAcquirer(e.target.value as TerminalAcquirer)}
                    className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-xl py-2 px-3 text-sm outline-none"
                  >
                    {POPULAR_ACQUIRERS.map((acq) => (
                      <option key={acq} value={acq}>
                        {acq}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-100 dark:border-white/5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                    Taxas Contratadas (%) & Prazos Editáveis (D+N)
                  </h5>
                  <span className="text-[10px] text-slate-400">Aceita vírgula ou ponto (ex.: 1,25)</span>
                </div>

                <div className="space-y-2.5">
                  {[
                    { key: 'debit', label: 'Débito', rate: debitRate, setRate: setDebitRate, days: debitDays, setDays: setDebitDays, placeholder: '1,25' },
                    { key: 'credit_sight', label: 'Crédito à Vista', rate: creditSightRate, setRate: setCreditSightRate, days: creditSightDays, setDays: setCreditSightDays, placeholder: '2,89' },
                    { key: 'credit_installment', label: 'Crédito Parcelado (taxa média)', rate: creditInstallmentRate, setRate: setCreditInstallmentRate, days: creditInstallmentDays, setDays: setCreditInstallmentDays, placeholder: '4,49' },
                    { key: 'pix', label: 'Pix', rate: pixRate, setRate: setPixRate, days: pixDays, setDays: setPixDays, placeholder: '0,00' },
                    { key: 'payment_link', label: 'Link de Pagamento', rate: linkRate, setRate: setLinkRate, days: linkDays, setDays: setLinkDays, placeholder: '0,00' },
                  ].map((row) => (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-xl bg-white dark:bg-surface-dark border border-slate-200/80 dark:border-border-dark"
                    >
                      <div className="sm:col-span-4 text-xs font-bold text-slate-700 dark:text-slate-200">
                        {row.label}
                      </div>

                      <div className="sm:col-span-3 flex items-center gap-1">
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder={row.placeholder}
                          value={row.rate}
                          onChange={(e) => row.setRate(e.target.value)}
                          aria-label={`${row.label} taxa (%)`}
                          className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-1.5 px-2 text-xs text-center font-bold focus:ring-1 focus:ring-primary outline-none"
                        />
                        <span className="text-[11px] font-bold text-slate-400">%</span>
                      </div>

                      <div className="sm:col-span-5 flex items-center gap-1.5 flex-wrap">
                        <div className="flex items-center gap-1 w-20 shrink-0">
                          <span className="text-[11px] font-bold text-slate-400">D+</span>
                          <input
                            type="number"
                            min={0}
                            max={365}
                            value={row.days}
                            onChange={(e) => row.setDays(e.target.value)}
                            aria-label={`${row.label} prazo em dias`}
                            className="w-full bg-slate-50 dark:bg-background-dark border border-slate-200 dark:border-border-dark rounded-lg py-1.5 px-1.5 text-xs text-center font-bold focus:ring-1 focus:ring-primary outline-none"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          {SETTLEMENT_DAY_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => row.setDays(String(preset))}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                                String(preset) === String(row.days).trim()
                                  ? 'bg-primary text-night border-primary'
                                  : 'bg-slate-50 dark:bg-background-dark text-slate-500 border-slate-200 dark:border-border-dark hover:border-primary/50'
                              }`}
                            >
                              D+{preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="is_default_check"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="size-4 text-primary rounded border-slate-300 focus:ring-primary"
                />
                <label htmlFor="is_default_check" className="text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  Definir esta maquininha como padrão no Checkout (seleção automática em 1 clique)
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-white/5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 text-xs font-bold text-night bg-primary hover:bg-primary-hover rounded-xl shadow-md shadow-primary/20 transition-all flex items-center gap-1.5 disabled:opacity-50"
                >
                  {submitting ? 'Salvando...' : editingTerminalId ? 'Salvar Alterações' : 'Cadastrar Maquininha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={Boolean(terminalToDelete)}
        onClose={() => setTerminalToDelete(null)}
        onConfirm={() => {
          if (!terminalToDelete) return;
          const id = terminalToDelete.id;
          setTerminalToDelete(null);
          void deleteTerminal(id);
        }}
        title="Excluir maquininha"
        message={terminalToDelete ? `Deseja remover a maquininha "${terminalToDelete.name}"?` : ''}
        confirmLabel="Remover"
      />
    </section>
  );
};
