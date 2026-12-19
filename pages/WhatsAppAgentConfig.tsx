import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, MessageSquare, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  DEFAULT_WHATSAPP_AGENT_CONFIG,
  validateWhatsAppAgentConfigInput,
  whatsappAgentConfigService,
  type WhatsAppAgentConfigInput,
  type WhatsAppAiQuotaSummary,
} from '../services/whatsappAgentConfigService';
import WhatsAppAgentConfigPanel from '../components/whatsapp/WhatsAppAgentConfigPanel';
import Button from '../components/ui/Button';

const WhatsAppAgentConfig: React.FC = () => {
  const { tenantId } = useAuth();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schemaUnavailable, setSchemaUnavailable] = useState(false);
  const [onlineBookingEnabled, setOnlineBookingEnabled] = useState(true);
  const [timezone, setTimezone] = useState(DEFAULT_WHATSAPP_AGENT_CONFIG.timezone);

  const [form, setForm] = useState<WhatsAppAgentConfigInput>({
    enabled: DEFAULT_WHATSAPP_AGENT_CONFIG.enabled,
    agent_name: DEFAULT_WHATSAPP_AGENT_CONFIG.agent_name,
    tone: DEFAULT_WHATSAPP_AGENT_CONFIG.tone,
    custom_instructions: DEFAULT_WHATSAPP_AGENT_CONFIG.custom_instructions,
    handoff_pause_minutes: DEFAULT_WHATSAPP_AGENT_CONFIG.handoff_pause_minutes,
    out_of_hours_only: DEFAULT_WHATSAPP_AGENT_CONFIG.out_of_hours_only,
  });

  const [quota, setQuota] = useState<WhatsAppAiQuotaSummary>({
    dailyUsed: 0,
    dailyLimit: DEFAULT_WHATSAPP_AGENT_CONFIG.daily_ai_limit,
    monthlyUsed: 0,
    monthlyLimit: DEFAULT_WHATSAPP_AGENT_CONFIG.monthly_ai_limit,
    timezone: DEFAULT_WHATSAPP_AGENT_CONFIG.timezone,
  });

  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof WhatsAppAgentConfigInput, string>>
  >({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadAll = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setFeedback(null);
    try {
      const [configRes, quotaRes, bookingActive] = await Promise.all([
        whatsappAgentConfigService.getConfig(tenantId),
        whatsappAgentConfigService.getQuotaSummary(),
        whatsappAgentConfigService.getOnlineBookingEnabled(tenantId).catch(() => true),
      ]);

      setSchemaUnavailable(configRes.schemaUnavailable);
      setTimezone(configRes.config.timezone || DEFAULT_WHATSAPP_AGENT_CONFIG.timezone);
      setForm({
        enabled: configRes.config.enabled,
        agent_name: configRes.config.agent_name,
        tone: configRes.config.tone,
        custom_instructions: configRes.config.custom_instructions,
        handoff_pause_minutes: configRes.config.handoff_pause_minutes,
        out_of_hours_only: configRes.config.out_of_hours_only,
      });
      setQuota({
        ...quotaRes,
        dailyLimit: quotaRes.dailyLimit || configRes.config.daily_ai_limit,
        monthlyLimit: quotaRes.monthlyLimit || configRes.config.monthly_ai_limit,
      });
      setOnlineBookingEnabled(bookingActive);
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível carregar as configurações do Agente IA.',
      });
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFieldChange = <K extends keyof WhatsAppAgentConfigInput>(
    field: K,
    value: WhatsAppAgentConfigInput[K],
  ) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!tenantId || saving) return;

    const validation = validateWhatsAppAgentConfigInput(form);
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
      const saved = await whatsappAgentConfigService.saveConfig(tenantId, form);
      setForm({
        enabled: saved.enabled,
        agent_name: saved.agent_name,
        tone: saved.tone,
        custom_instructions: saved.custom_instructions,
        handoff_pause_minutes: saved.handoff_pause_minutes,
        out_of_hours_only: saved.out_of_hours_only,
      });
      setFeedback({
        type: 'success',
        message: 'Configurações do Agente IA salvas com sucesso.',
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Não foi possível salvar as configurações do Agente IA.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-night text-[#B88A44] border border-[#B88A44]/40 flex items-center justify-center shrink-0 shadow-xs">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink tracking-tight">Agente IA · WhatsApp</h1>
            <p className="text-xs text-ink-soft">
              Personalize o atendimento automático e acompanhe as quotas diária e mensal da unidade.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <nav
            aria-label="Navegação Inbox WhatsApp"
            className="inline-flex items-center rounded-xl border border-line bg-card p-1 text-xs"
          >
            <Link
              to="/whatsapp-inbox"
              data-testid="whatsapp-tab-inbox"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold text-ink-soft hover:text-ink transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Conversas
            </Link>
            <Link
              to="/whatsapp-inbox/config"
              data-testid="whatsapp-tab-config"
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 font-bold text-night shadow-xs"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Configuração IA
            </Link>
          </nav>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={loading}
            onClick={() => void loadAll()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar
          </Button>
        </div>
      </header>

      <WhatsAppAgentConfigPanel
        form={form}
        quota={quota}
        onlineBookingEnabled={onlineBookingEnabled}
        timezone={timezone}
        loading={loading}
        saving={saving}
        schemaUnavailable={schemaUnavailable}
        fieldErrors={fieldErrors}
        feedback={feedback}
        onChange={handleFieldChange}
        onSubmit={(e) => void handleSubmit(e)}
      />
    </div>
  );
};

export default WhatsAppAgentConfig;
