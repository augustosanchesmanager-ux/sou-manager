import type React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gauge,
  Moon,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  computeQuotaMeterState,
  MAX_AGENT_NAME_LENGTH,
  MAX_CUSTOM_INSTRUCTIONS_LENGTH,
  MAX_HANDOFF_PAUSE_MINUTES,
  MIN_HANDOFF_PAUSE_MINUTES,
  resolveOverallQuotaAlertLevel,
  type WhatsAppAgentConfigInput,
  type WhatsAppAgentTone,
  type WhatsAppAiQuotaSummary,
} from '../../services/whatsappAgentConfigService';
import Button from '../ui/Button';
import StatusBadge from '../ui/StatusBadge';

export interface WhatsAppAgentConfigPanelProps {
  form: WhatsAppAgentConfigInput;
  quota: WhatsAppAiQuotaSummary;
  onlineBookingEnabled: boolean;
  timezone: string;
  loading: boolean;
  saving: boolean;
  schemaUnavailable: boolean;
  fieldErrors: Partial<Record<keyof WhatsAppAgentConfigInput, string>>;
  feedback: { type: 'success' | 'error'; message: string } | null;
  onChange: <K extends keyof WhatsAppAgentConfigInput>(
    field: K,
    value: WhatsAppAgentConfigInput[K],
  ) => void;
  onSubmit: (event: React.FormEvent) => void;
}

const TONE_OPTIONS: Array<{
  value: WhatsAppAgentTone;
  title: string;
  description: string;
}> = [
  {
    value: 'friendly',
    title: 'Cordial e Natural',
    description: 'Acolhedor, próximo e direto — padrão ideal para a maioria das barbearias.',
  },
  {
    value: 'professional',
    title: 'Profissional e Objetivo',
    description: 'Postura executiva, formal na medida certa e sem gírias.',
  },
  {
    value: 'casual',
    title: 'Descontraído',
    description: 'Linguagem leve de barbearia moderna mantendo respeito e clareza.',
  },
];

const PAUSE_PRESETS = [
  { label: '30 min', minutes: 30 },
  { label: '1 hora', minutes: 60 },
  { label: '2 horas', minutes: 120 },
  { label: '24 horas', minutes: 1440 },
];

function meterBarColorClass(level: 'normal' | 'warning' | 'exceeded'): string {
  switch (level) {
    case 'exceeded':
      return 'bg-red-600';
    case 'warning':
      return 'bg-[#B88A44]';
    default:
      return 'bg-emerald-600';
  }
}

const WhatsAppAgentConfigPanel: React.FC<WhatsAppAgentConfigPanelProps> = ({
  form,
  quota,
  onlineBookingEnabled,
  timezone,
  loading,
  saving,
  schemaUnavailable,
  fieldErrors,
  feedback,
  onChange,
  onSubmit,
}) => {
  const dailyMeter = computeQuotaMeterState(quota.dailyUsed, quota.dailyLimit);
  const monthlyMeter = computeQuotaMeterState(quota.monthlyUsed, quota.monthlyLimit);
  const overallLevel = resolveOverallQuotaAlertLevel(dailyMeter, monthlyMeter);

  if (loading) {
    return (
      <section className="rounded-2xl border border-line bg-card p-8 text-center text-xs text-ink-soft">
        Carregando configurações do Agente IA e consumo de quotas...
      </section>
    );
  }

  if (schemaUnavailable) {
    return (
      <section className="rounded-2xl border border-line bg-card p-8 text-center space-y-3">
        <Bot className="h-10 w-10 text-[#B88A44] mx-auto opacity-85" />
        <h2 className="text-base font-bold text-ink">
          Configuração do Agente aguardando ativação no banco
        </h2>
        <p className="text-xs text-ink-soft max-w-md mx-auto">
          As tabelas e RPCs do Agente IA WhatsApp (ADR-063) ainda não foram aplicadas neste ambiente.
          Assim que as migrations forem promovidas, os controles e medidores serão habilitados aqui.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* Dual Quota Meters — Atelier Tech Card */}
      <section
        aria-label="Consumo de quotas do Agente IA"
        data-testid="whatsapp-quota-meters-section"
        className="rounded-2xl border border-primary/35 bg-card overflow-hidden shadow-xs"
      >
        <div className="p-4 sm:p-5 border-b border-line bg-gold-pale/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-night text-[#B88A44] border border-[#B88A44]/40 flex items-center justify-center shrink-0">
              <Gauge className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-ink">Consumo de Quotas do Agente IA</h2>
              <p className="text-xs text-ink-soft">
                Janela contabilizada no fuso <code className="font-mono">{quota.timezone || timezone}</code> ·
                respostas automáticas via Gemini.
              </p>
            </div>
          </div>

          <StatusBadge
            status={
              overallLevel === 'exceeded'
                ? 'failed'
                : overallLevel === 'warning'
                  ? 'pending'
                  : 'active'
            }
            customLabel={
              overallLevel === 'exceeded'
                ? 'Limite atingido (IA pausada)'
                : overallLevel === 'warning'
                  ? 'Próximo do limite'
                  : 'Dentro da quota'
            }
            size="sm"
          />
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Daily Quota Meter */}
          <div
            data-testid="quota-meter-daily"
            className="rounded-xl border border-line bg-cream/60 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                Consumo Diário
              </span>
              <span className="text-sm font-bold text-ink font-mono" data-testid="quota-daily-value">
                {dailyMeter.used.toLocaleString('pt-BR')} / {dailyMeter.limit.toLocaleString('pt-BR')}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Consumo diário do Agente IA"
              aria-valuenow={dailyMeter.used}
              aria-valuemin={0}
              aria-valuemax={dailyMeter.limit}
              className="h-2.5 w-full rounded-full bg-line/70 overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${meterBarColorClass(dailyMeter.level)}`}
                style={{ width: `${dailyMeter.clampedPercentage}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-soft">
              <span>{dailyMeter.percentage}% utilizado hoje</span>
              <span>Renova às 00:00 ({quota.timezone || timezone})</span>
            </div>
          </div>

          {/* Monthly Quota Meter */}
          <div
            data-testid="quota-meter-monthly"
            className="rounded-xl border border-line bg-cream/60 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-ink-soft">
                Consumo Mensal
              </span>
              <span className="text-sm font-bold text-ink font-mono" data-testid="quota-monthly-value">
                {monthlyMeter.used.toLocaleString('pt-BR')} / {monthlyMeter.limit.toLocaleString('pt-BR')}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Consumo mensal do Agente IA"
              aria-valuenow={monthlyMeter.used}
              aria-valuemin={0}
              aria-valuemax={monthlyMeter.limit}
              className="h-2.5 w-full rounded-full bg-line/70 overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${meterBarColorClass(monthlyMeter.level)}`}
                style={{ width: `${monthlyMeter.clampedPercentage}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-ink-soft">
              <span>{monthlyMeter.percentage}% utilizado no mês</span>
              <span>Renova dia 1º às 00:00</span>
            </div>
          </div>
        </div>

        {overallLevel !== 'normal' && (
          <div
            role="alert"
            data-testid="quota-alert-banner"
            className={`mx-4 sm:mx-5 mb-4 sm:mb-5 rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
              overallLevel === 'exceeded'
                ? 'border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200'
                : 'border-[#B88A44]/45 bg-gold-pale/70 text-ink'
            }`}
          >
            <AlertTriangle
              className={`h-4 w-4 shrink-0 mt-0.5 ${
                overallLevel === 'exceeded' ? 'text-red-600' : 'text-[#B88A44]'
              }`}
            />
            <p>
              {overallLevel === 'exceeded' ? (
                <>
                  <strong>Limite de quota atingido:</strong> o Agente IA pausou automaticamente novas
                  respostas automáticas para evitar custos extras. A <strong>Inbox manual continua 100% ativa</strong>{' '}
                  para sua equipe responder clientes normalmente.
                </>
              ) : (
                <>
                  <strong>Consumo elevado ({'>='} 80%):</strong> ao atingir 100% do limite diário ou mensal,
                  a IA pausa automaticamente enquanto a <strong>Inbox manual segue 100% operacional</strong>.
                </>
              )}
            </p>
          </div>
        )}
      </section>

      {/* Main Agent Configuration Form */}
      <form
        onSubmit={onSubmit}
        data-testid="whatsapp-agent-config-form"
        className="rounded-2xl border border-line bg-card overflow-hidden shadow-xs"
      >
        <div className="p-5 border-b border-line bg-cream/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-primary text-night flex items-center justify-center shrink-0">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Configuração do Agente de Atendimento IA</h2>
              <p className="text-xs text-ink-soft">
                Triagem automática com consulta real de serviços, preços, slots livres e link de agendamento (V1 sem escrita na agenda).
              </p>
            </div>
          </div>

          <label className="inline-flex items-center gap-3 cursor-pointer select-none rounded-xl border border-line bg-card px-3.5 py-2">
            <span className="text-xs font-bold text-ink">
              {form.enabled ? 'Agente Ativado' : 'Agente Desativado'}
            </span>
            <input
              type="checkbox"
              data-testid="agent-enabled-toggle"
              checked={form.enabled}
              onChange={(e) => onChange('enabled', e.target.checked)}
              className="h-4 w-4 accent-[#B88A44] rounded cursor-pointer"
            />
          </label>
        </div>

        <div className="p-5 space-y-5">
          {/* Online booking disabled warning (Phase 2 mapped risk) */}
          {form.enabled && !onlineBookingEnabled && (
            <div
              role="status"
              data-testid="online-booking-disabled-warning"
              className="rounded-xl border border-[#B88A44]/50 bg-gold-pale/60 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-[#B88A44] shrink-0 mt-0.5" />
                <p className="text-ink">
                  <strong>Agendamento Online está desativado:</strong> sem o agendamento público ativo,
                  o agente não conseguirá consultar slots livres em tempo real nem enviar o link de marcação.
                </p>
              </div>
              <Link
                to="/booking-settings"
                className="inline-flex items-center gap-1 shrink-0 font-bold text-[#B88A44] hover:underline"
              >
                Ativar Agendamento Online
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {/* Feedback banner */}
          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              data-testid="agent-config-feedback"
              className={`rounded-xl border p-3.5 flex items-center gap-2.5 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-red-500/35 bg-red-500/10 text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Row 1: Agent Name & Handoff Pause Timeout */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-1.5">
              <label htmlFor="whatsapp-agent-name" className="block text-xs font-bold text-ink">
                Nome do Assistente
              </label>
              <input
                id="whatsapp-agent-name"
                data-testid="agent-name-input"
                type="text"
                maxLength={MAX_AGENT_NAME_LENGTH}
                value={form.agent_name}
                onChange={(e) => onChange('agent_name', e.target.value)}
                placeholder="Ex.: Assistente, Chef Bot, Recepção Virtual"
                className="w-full rounded-xl border border-line bg-cream/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              {fieldErrors.agent_name ? (
                <p className="text-xs text-red-600">{fieldErrors.agent_name}</p>
              ) : (
                <p className="text-[11px] text-ink-soft">
                  Nome com que o agente se apresenta aos clientes no WhatsApp.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="whatsapp-handoff-minutes"
                className="flex items-center gap-1.5 text-xs font-bold text-ink"
              >
                <Clock className="h-3.5 w-3.5 text-[#B88A44]" />
                Pausa de Handoff Humano (minutos)
              </label>
              <input
                id="whatsapp-handoff-minutes"
                data-testid="agent-handoff-input"
                type="number"
                min={MIN_HANDOFF_PAUSE_MINUTES}
                max={MAX_HANDOFF_PAUSE_MINUTES}
                step={1}
                value={form.handoff_pause_minutes}
                onChange={(e) => onChange('handoff_pause_minutes', Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-cream/60 px-3.5 py-2.5 text-sm text-ink font-mono focus:outline-none focus:ring-2 focus:ring-primary/40"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {PAUSE_PRESETS.map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => onChange('handoff_pause_minutes', preset.minutes)}
                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      form.handoff_pause_minutes === preset.minutes
                        ? 'border-primary bg-primary text-night'
                        : 'border-line bg-card text-ink-soft hover:text-ink'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              {fieldErrors.handoff_pause_minutes ? (
                <p className="text-xs text-red-600">{fieldErrors.handoff_pause_minutes}</p>
              ) : (
                <p className="text-[11px] text-ink-soft">
                  Tempo que a IA permanece em silêncio após resposta humana ou pedido de atendente ({MIN_HANDOFF_PAUSE_MINUTES} a {MAX_HANDOFF_PAUSE_MINUTES} min).
                </p>
              )}
            </div>
          </div>

          {/* Row 2: Tone selector */}
          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
              <Sparkles className="h-3.5 w-3.5 text-[#B88A44]" />
              Tom de Voz
            </span>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {TONE_OPTIONS.map((option) => {
                const selected = form.tone === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    data-testid={`agent-tone-${option.value}`}
                    aria-pressed={selected}
                    onClick={() => onChange('tone', option.value)}
                    className={`text-left rounded-xl border p-3.5 transition-colors space-y-1 ${
                      selected
                        ? 'border-[#B88A44] bg-gold-pale/70 ring-1 ring-[#B88A44]/40'
                        : 'border-line bg-cream/40 hover:bg-cream'
                    }`}
                  >
                    <p className="text-xs font-bold text-ink">{option.title}</p>
                    <p className="text-[11px] text-ink-soft leading-relaxed">{option.description}</p>
                  </button>
                );
              })}
            </div>
            {fieldErrors.tone && <p className="text-xs text-red-600">{fieldErrors.tone}</p>}
          </div>

          {/* Row 3: Custom Instructions / FAQ */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="whatsapp-custom-instructions" className="text-xs font-bold text-ink">
                Instruções e FAQ da Barbearia
              </label>
              <span className="text-[11px] font-mono text-ink-soft">
                {form.custom_instructions.length}/{MAX_CUSTOM_INSTRUCTIONS_LENGTH}
              </span>
            </div>
            <textarea
              id="whatsapp-custom-instructions"
              data-testid="agent-instructions-textarea"
              rows={5}
              maxLength={MAX_CUSTOM_INSTRUCTIONS_LENGTH}
              value={form.custom_instructions}
              onChange={(e) => onChange('custom_instructions', e.target.value)}
              placeholder="Ex.: Aceitamos Pix, débito e crédito. Temos estacionamento gratuito nos fundos. Tolerância máxima de 10 minutos de atraso. Atendemos corte infantil a partir de 5 anos."
              className="w-full rounded-xl border border-line bg-cream/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {fieldErrors.custom_instructions ? (
              <p className="text-xs text-red-600">{fieldErrors.custom_instructions}</p>
            ) : (
              <p className="text-[11px] text-ink-soft flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#B88A44] shrink-0" />
                Serviços, preços, barbeiros e horários livres vêm automaticamente do cadastro. A IA
                nunca cria descontos fora do catálogo nem confirma agendamentos sem o link.
              </p>
            )}
          </div>

          {/* Row 4: Out-of-hours only toggle */}
          <label className="flex items-start justify-between gap-4 rounded-xl border border-line bg-cream/50 p-4 cursor-pointer">
            <div className="flex items-start gap-3">
              <Moon className="h-4 w-4 text-[#B88A44] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="block text-xs font-bold text-ink">
                  Atuar apenas fora do horário de funcionamento
                </span>
                <span className="block text-[11px] text-ink-soft">
                  Quando ativado, o agente permanece em silêncio durante o expediente (fuso{' '}
                  <code className="font-mono">{timezone}</code>) e responde automaticamente apenas
                  quando a barbearia estiver fechada.
                </span>
              </div>
            </div>
            <input
              type="checkbox"
              data-testid="agent-out-of-hours-toggle"
              checked={form.out_of_hours_only}
              onChange={(e) => onChange('out_of_hours_only', e.target.checked)}
              className="h-4 w-4 mt-0.5 accent-[#B88A44] rounded cursor-pointer shrink-0"
            />
          </label>
        </div>

        <div className="px-5 py-4 border-t border-line bg-cream/50 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-ink-soft">
            Alterações passam a valer imediatamente nas próximas mensagens recebidas pelo webhook.
          </p>
          <Button
            type="submit"
            data-testid="agent-config-save-button"
            isLoading={saving}
            disabled={saving}
          >
            <Save className="h-4 w-4" />
            Salvar Configurações
          </Button>
        </div>
      </form>
    </div>
  );
};

export default WhatsAppAgentConfigPanel;
