import type React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Moon,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Sunrise,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  ALL_B2B_ALERT_EVENTS,
  B2B_ALERT_EVENT_LABELS,
  DEFAULT_AUTOMATION_SETTINGS,
  dailySummaryService,
  formatBrazilWhatsAppPhone,
  normalizeBrazilWhatsAppPhone,
  validateB2BCopilotSettings,
  type B2BSettingsValidationResult,
} from '../services/dailySummaryService';
import type { AutomationSettings, B2BAlertEventType } from '../src/types/dailySummary';
import WhatsAppHubTabs from '../components/whatsapp/WhatsAppHubTabs';
import Button from '../components/ui/Button';

const ALERT_EVENT_DESCRIPTIONS: Record<B2BAlertEventType, string> = {
  comanda_cancelled: 'Avisa imediatamente quando uma comanda é cancelada na recepção ou PDV.',
  cash_closing_completed: 'Envia o resumo do fechamento de caixa assim que o turno é encerrado.',
  subscription_overdue:
    'Avisa quando uma assinatura do Clube dos Chefes vence (respeita janela silenciosa 22:00–08:00 BRT).',
  high_discount_applied:
    'Dispara alerta quando um desconto concedido atinge ou ultrapassa os limiares definidos abaixo.',
};

const WhatsAppCopilotConfig: React.FC = () => {
  const { tenantId } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savedSnapshot, setSavedSnapshot] = useState<AutomationSettings>(DEFAULT_AUTOMATION_SETTINGS);
  const [form, setForm] = useState<AutomationSettings>(DEFAULT_AUTOMATION_SETTINGS);
  const [phoneInput, setPhoneInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState<B2BSettingsValidationResult['errors']>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadSettings = useCallback(async () => {
    if (!tenantId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    setFeedback(null);
    try {
      const data = await dailySummaryService.getAutomationSettings(tenantId);
      setSavedSnapshot(data);
      setForm(data);
      setPhoneInput(formatBrazilWhatsAppPhone(data.managerWhatsappPhone));
      setFieldErrors({});
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Não foi possível carregar as configurações do Copiloto Gestor B2B.';
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const hasUnsavedChanges = useMemo(() => {
    return (
      form.b2bWhatsappEnabled !== savedSnapshot.b2bWhatsappEnabled ||
      normalizeBrazilWhatsAppPhone(form.managerWhatsappPhone) !==
        normalizeBrazilWhatsAppPhone(savedSnapshot.managerWhatsappPhone) ||
      form.morningEnabled !== savedSnapshot.morningEnabled ||
      form.morningTime !== savedSnapshot.morningTime ||
      form.eveningEnabled !== savedSnapshot.eveningEnabled ||
      form.eveningTime !== savedSnapshot.eveningTime ||
      form.skipEmptyEveningSummary !== savedSnapshot.skipEmptyEveningSummary ||
      form.realtimeAlertsEnabled !== savedSnapshot.realtimeAlertsEnabled ||
      form.highDiscountThresholdPct !== savedSnapshot.highDiscountThresholdPct ||
      form.highDiscountThresholdAmount !== savedSnapshot.highDiscountThresholdAmount ||
      form.realtimeAlertEvents.join(',') !== savedSnapshot.realtimeAlertEvents.join(',')
    );
  }, [form, savedSnapshot]);

  const clearFieldError = (field: keyof B2BSettingsValidationResult['errors']) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handlePhoneChange = (rawValue: string) => {
    const formatted = formatBrazilWhatsAppPhone(rawValue);
    setPhoneInput(formatted);
    setForm((prev) => ({
      ...prev,
      managerWhatsappPhone: normalizeBrazilWhatsAppPhone(rawValue),
    }));
    clearFieldError('managerWhatsappPhone');
    setFeedback(null);
  };

  const toggleAlertEvent = (eventKey: B2BAlertEventType) => {
    setForm((prev) => {
      const exists = prev.realtimeAlertEvents.includes(eventKey);
      const nextEvents = exists
        ? prev.realtimeAlertEvents.filter((item) => item !== eventKey)
        : [...prev.realtimeAlertEvents, eventKey];
      return { ...prev, realtimeAlertEvents: nextEvents };
    });
    setFeedback(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tenantId || saving) return;

    const validation = validateB2BCopilotSettings(form);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setFeedback({
        type: 'error',
        message: 'Revise os campos destacados antes de salvar.',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const persisted = await dailySummaryService.saveAutomationSettings(tenantId, form);
      setSavedSnapshot(persisted);
      setForm(persisted);
      setPhoneInput(formatBrazilWhatsAppPhone(persisted.managerWhatsappPhone));
      setFieldErrors({});
      setFeedback({
        type: 'success',
        message: 'Configurações do Copiloto Gestor B2B salvas com sucesso.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível salvar as configurações do Copiloto Gestor B2B.',
      });
    } finally {
      setSaving(false);
    }
  };

  const highDiscountSelected = form.realtimeAlertEvents.includes('high_discount_applied');

  return (
    <div className="space-y-5 pb-16 sm:pb-6">
      <header className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-11 w-11 rounded-xl bg-night text-[#B88A44] border border-[#B88A44]/40 flex items-center justify-center shrink-0 shadow-xs">
              <BellRing className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xl font-bold text-ink tracking-tight">Copiloto Gestor B2B</h1>
              <p className="text-xs text-ink-soft">
                Configure os resumos diários e alertas operacionais enviados ao WhatsApp da gestão.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              isLoading={loading}
              onClick={() => void loadSettings()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Atualizar
            </Button>
          </div>
        </div>

        <WhatsAppHubTabs activeTab="copilot" />
      </header>

      {loadError && (
        <div
          role="alert"
          data-testid="copilot-load-error"
          className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-red-700 dark:text-red-300">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{loadError}</span>
          </div>
          <Button type="button" size="sm" variant="secondary" onClick={() => void loadSettings()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid={
            feedback.type === 'error' ? 'copilot-save-error' : 'copilot-save-success'
          }
          className={
            feedback.type === 'error'
              ? 'rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-center gap-2.5'
              : 'rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300 flex items-center gap-2.5'
          }
        >
          {feedback.type === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 animate-pulse">
          <div className="lg:col-span-6 h-80 rounded-2xl border border-line bg-card" />
          <div className="lg:col-span-6 h-80 rounded-2xl border border-line bg-card" />
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5" noValidate>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Coluna 1 — Resumos Diários & Destinatário */}
            <section className="lg:col-span-6 rounded-2xl border border-line bg-card p-5 space-y-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#B88A44]" />
                    <span>Resumos Diários (WhatsApp B2B)</span>
                  </h2>
                  <p className="text-xs text-ink-soft mt-0.5">
                    Enviados pela instância oficial SMG no fuso de Brasília (America/Sao_Paulo).
                  </p>
                </div>
                <span
                  className={
                    form.b2bWhatsappEnabled
                      ? 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shrink-0'
                      : 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-stone-500/15 text-ink-soft border border-line shrink-0'
                  }
                >
                  {form.b2bWhatsappEnabled ? 'Ativo' : 'Pausado'}
                </span>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-line bg-cream/60 dark:bg-[#171411] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="toggle-b2b-whatsapp-enabled"
                  checked={form.b2bWhatsappEnabled}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, b2bWhatsappEnabled: e.target.checked }));
                    clearFieldError('managerWhatsappPhone');
                    setFeedback(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-sm font-semibold text-ink block">
                    Ativar resumos automáticos no WhatsApp
                  </span>
                  <span className="text-xs text-ink-soft block">
                    Dispara briefing da manhã e fechamento da noite direto para o número do gestor.
                  </span>
                </div>
              </label>

              <div className="space-y-1.5">
                <label
                  htmlFor="copilot-manager-phone"
                  className="text-xs font-semibold text-ink flex items-center gap-1.5"
                >
                  <Smartphone className="h-3.5 w-3.5 text-[#B88A44]" />
                  <span>WhatsApp do Dono / Gestor</span>
                </label>
                <input
                  id="copilot-manager-phone"
                  data-testid="input-manager-whatsapp-phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="+55 (11) 99999-9999"
                  value={phoneInput}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  className={`w-full rounded-xl border bg-background-light dark:bg-[#0B0A09] px-3.5 py-2.5 text-sm font-mono text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-primary/40 ${
                    fieldErrors.managerWhatsappPhone ? 'border-red-500' : 'border-line'
                  }`}
                />
                {fieldErrors.managerWhatsappPhone ? (
                  <p className="text-xs text-red-600 dark:text-red-400">
                    {fieldErrors.managerWhatsappPhone}
                  </p>
                ) : (
                  <p className="text-[11px] text-ink-soft">
                    Número brasileiro com DDD. Usado tanto nos resumos diários quanto nos alertas em tempo real.
                  </p>
                )}
              </div>

              <div className="space-y-3 pt-1">
                <div className="p-3.5 rounded-xl border border-line bg-cream/40 dark:bg-[#171411] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="toggle-morning-enabled"
                      checked={form.morningEnabled}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, morningEnabled: e.target.checked }));
                        setFeedback(null);
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                    />
                    <div>
                      <span className="text-sm font-semibold text-ink flex items-center gap-1.5">
                        <Sunrise className="h-4 w-4 text-[#B88A44]" />
                        Briefing da Manhã
                      </span>
                      <span className="text-xs text-ink-soft block">
                        Previsão da agenda, ocupação e pendências do dia.
                      </span>
                    </div>
                  </label>
                  <input
                    type="time"
                    data-testid="input-morning-time"
                    aria-label="Horário do Briefing da Manhã"
                    value={form.morningTime}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, morningTime: e.target.value }));
                      clearFieldError('morningTime');
                      setFeedback(null);
                    }}
                    className="w-full sm:w-28 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="p-3.5 rounded-xl border border-line bg-cream/40 dark:bg-[#171411] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="toggle-evening-enabled"
                      checked={form.eveningEnabled}
                      onChange={(e) => {
                        setForm((prev) => ({ ...prev, eveningEnabled: e.target.checked }));
                        setFeedback(null);
                      }}
                      className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                    />
                    <div>
                      <span className="text-sm font-semibold text-ink flex items-center gap-1.5">
                        <Moon className="h-4 w-4 text-[#B88A44]" />
                        Fechamento da Noite
                      </span>
                      <span className="text-xs text-ink-soft block">
                        Faturamento líquido, comissões e comandas abertas.
                      </span>
                    </div>
                  </label>
                  <input
                    type="time"
                    data-testid="input-evening-time"
                    aria-label="Horário do Fechamento da Noite"
                    value={form.eveningTime}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, eveningTime: e.target.value }));
                      clearFieldError('eveningTime');
                      setFeedback(null);
                    }}
                    className="w-full sm:w-28 rounded-lg border border-line bg-card px-2.5 py-1.5 text-xs font-mono text-ink focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-line/80 bg-background-light/60 dark:bg-[#0F0D0B] cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="toggle-skip-empty-evening"
                    checked={form.skipEmptyEveningSummary}
                    onChange={(e) => {
                      setForm((prev) => ({ ...prev, skipEmptyEveningSummary: e.target.checked }));
                      setFeedback(null);
                    }}
                    className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                  />
                  <span className="text-xs text-ink-soft leading-relaxed">
                    <strong className="text-ink">Trava de dia sem movimento:</strong> não enviar fechamento noturno quando a barbearia tiver 0 atendimentos e R$ 0,00 no caixa.
                  </span>
                </label>
              </div>
            </section>

            {/* Coluna 2 — Alertas em Tempo Real */}
            <section className="lg:col-span-6 rounded-2xl border border-line bg-card p-5 space-y-5 shadow-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-ink flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#B88A44]" />
                    <span>Alertas em Tempo Real</span>
                  </h2>
                  <p className="text-xs text-ink-soft mt-0.5">
                    Notificações determinísticas de eventos sensíveis no caixa e nas assinaturas.
                  </p>
                </div>
                <span
                  className={
                    form.realtimeAlertsEnabled
                      ? 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shrink-0'
                      : 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-stone-500/15 text-ink-soft border border-line shrink-0'
                  }
                >
                  {form.realtimeAlertsEnabled
                    ? `${form.realtimeAlertEvents.length} ativo(s)`
                    : 'Pausado'}
                </span>
              </div>

              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-line bg-cream/60 dark:bg-[#171411] cursor-pointer">
                <input
                  type="checkbox"
                  data-testid="toggle-realtime-alerts-enabled"
                  checked={form.realtimeAlertsEnabled}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, realtimeAlertsEnabled: e.target.checked }));
                    clearFieldError('managerWhatsappPhone');
                    setFeedback(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-sm font-semibold text-ink block">
                    Ativar alertas operacionais no WhatsApp
                  </span>
                  <span className="text-xs text-ink-soft block">
                    Cada evento selecionado é enfileirado com idempotência e reenvio seguro.
                  </span>
                </div>
              </label>

              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-ink block">Eventos monitorados</span>
                {ALL_B2B_ALERT_EVENTS.map((eventKey) => {
                  const checked = form.realtimeAlertEvents.includes(eventKey);
                  return (
                    <label
                      key={eventKey}
                      className="flex items-start gap-3 p-3 rounded-xl border border-line bg-cream/30 dark:bg-[#171411] cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        data-testid={`checkbox-alert-${eventKey}`}
                        checked={checked}
                        onChange={() => toggleAlertEvent(eventKey)}
                        className="mt-0.5 h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
                      />
                      <div>
                        <span className="text-xs sm:text-sm font-semibold text-ink block">
                          {B2B_ALERT_EVENT_LABELS[eventKey]}
                        </span>
                        <span className="text-[11px] text-ink-soft block mt-0.5">
                          {ALERT_EVENT_DESCRIPTIONS[eventKey]}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div
                className={`rounded-xl border border-line p-4 space-y-3 transition-opacity ${
                  highDiscountSelected ? 'opacity-100' : 'opacity-60'
                }`}
              >
                <div>
                  <span className="text-xs font-semibold text-ink block">
                    Limiares para Desconto Alto
                  </span>
                  <span className="text-[11px] text-ink-soft">
                    Dispara quando o desconto atingir o percentual mínimo OU o valor mínimo em reais.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label
                      htmlFor="copilot-discount-pct"
                      className="text-xs font-medium text-ink block"
                    >
                      Percentual mínimo (%)
                    </label>
                    <input
                      id="copilot-discount-pct"
                      data-testid="input-discount-threshold-pct"
                      type="number"
                      min={1}
                      max={100}
                      step={1}
                      value={form.highDiscountThresholdPct}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          highDiscountThresholdPct: Number.isNaN(val) ? 0 : val,
                        }));
                        clearFieldError('highDiscountThresholdPct');
                        setFeedback(null);
                      }}
                      className={`w-full rounded-xl border bg-background-light dark:bg-[#0B0A09] px-3 py-2 text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-primary/40 ${
                        fieldErrors.highDiscountThresholdPct ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.highDiscountThresholdPct && (
                      <p className="text-[11px] text-red-600 dark:text-red-400">
                        {fieldErrors.highDiscountThresholdPct}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="copilot-discount-amount"
                      className="text-xs font-medium text-ink block"
                    >
                      Valor mínimo (R$)
                    </label>
                    <input
                      id="copilot-discount-amount"
                      data-testid="input-discount-threshold-amount"
                      type="number"
                      min={0}
                      step={1}
                      value={form.highDiscountThresholdAmount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          highDiscountThresholdAmount: Number.isNaN(val) ? -1 : val,
                        }));
                        clearFieldError('highDiscountThresholdAmount');
                        setFeedback(null);
                      }}
                      className={`w-full rounded-xl border bg-background-light dark:bg-[#0B0A09] px-3 py-2 text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-primary/40 ${
                        fieldErrors.highDiscountThresholdAmount ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.highDiscountThresholdAmount && (
                      <p className="text-[11px] text-red-600 dark:text-red-400">
                        {fieldErrors.highDiscountThresholdAmount}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Barra explícita de salvamento (sem autosave) — pr-16 evita sobreposição do botão flutuante de suporte */}
          <div className="rounded-2xl border border-line bg-card p-4 sm:pr-16 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
            <div className="text-xs text-ink-soft">
              {hasUnsavedChanges ? (
                <span className="font-semibold text-[#B88A44]">
                  Você tem alterações não salvas. Clique em Salvar para aplicar.
                </span>
              ) : (
                <span>Configurações sincronizadas com o banco da unidade.</span>
              )}
            </div>

            <div className="flex items-center gap-2 justify-end">
              {hasUnsavedChanges && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    setForm(savedSnapshot);
                    setPhoneInput(formatBrazilWhatsAppPhone(savedSnapshot.managerWhatsappPhone));
                    setFieldErrors({});
                    setFeedback(null);
                  }}
                >
                  Descartar
                </Button>
              )}
              <Button
                type="submit"
                size="sm"
                data-testid="btn-save-copilot-settings"
                isLoading={saving}
                disabled={saving}
              >
                <Save className="h-3.5 w-3.5" />
                Salvar Configurações
              </Button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};

export default WhatsAppCopilotConfig;
