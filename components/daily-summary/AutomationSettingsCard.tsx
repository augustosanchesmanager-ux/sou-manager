import React from 'react';
import { ArrowRight, BellRing, Clock, Smartphone } from 'lucide-react';
import type { AutomationSettings } from '../../src/types/dailySummary';
import { formatBrazilWhatsAppPhone } from '../../services/dailySummaryService';

interface AutomationSettingsCardProps {
  cardRef: React.RefObject<HTMLDivElement | null>;
  settings: AutomationSettings;
  onConfigureInWhatsApp: () => void;
}

export const AutomationSettingsCard: React.FC<AutomationSettingsCardProps> = ({
  cardRef,
  settings,
  onConfigureInWhatsApp,
}) => {
  const isCopilotActive = settings.b2bWhatsappEnabled || settings.realtimeAlertsEnabled;

  const scheduleParts: string[] = [];
  if (settings.b2bWhatsappEnabled && settings.morningEnabled) {
    scheduleParts.push(settings.morningTime);
  }
  if (settings.b2bWhatsappEnabled && settings.eveningEnabled) {
    scheduleParts.push(settings.eveningTime);
  }

  const scheduleLabel =
    scheduleParts.length > 0
      ? scheduleParts.join(' e ')
      : settings.b2bWhatsappEnabled
        ? 'Turnos pausados'
        : 'Resumos pausados';

  const activeAlertsCount = settings.realtimeAlertsEnabled
    ? settings.realtimeAlertEvents.length
    : 0;

  const alertsLabel =
    activeAlertsCount > 0
      ? `Alertas: ${activeAlertsCount} ${activeAlertsCount === 1 ? 'ativo' : 'ativos'}`
      : 'Alertas: pausados';

  const formattedPhone = formatBrazilWhatsAppPhone(settings.managerWhatsappPhone);

  return (
    <div
      ref={cardRef}
      data-testid="daily-summary-copilot-shortcut-card"
      className="rounded-2xl bg-white dark:bg-[#12100E] border border-[#E8DFC9] dark:border-[#29241D] p-5 space-y-4 transition-all shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-night text-[#B88A44] border border-[#B88A44]/40 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-[#191611] dark:text-[#F4EFE6]">
              {isCopilotActive ? 'Copiloto WhatsApp ativo' : 'Copiloto WhatsApp pausado'}
            </h2>
            <p className="text-xs text-[#6B6252] dark:text-[#A69D8E] mt-0.5">
              Envio automático de resumos e alertas gerenciado na Central WhatsApp.
            </p>
          </div>
        </div>
        <span
          data-testid="daily-summary-copilot-status-badge"
          className={
            isCopilotActive
              ? 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 shrink-0'
              : 'text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-stone-500/15 text-[#6B6252] dark:text-[#A69D8E] border border-[#E8DFC9] dark:border-[#29241D] shrink-0'
          }
        >
          {isCopilotActive ? 'Ativo' : 'Pausado'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#171411] border border-[#E8DFC9] dark:border-[#29241D] flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-[#B88A44] shrink-0" />
          <div className="min-w-0">
            <span className="text-[11px] text-[#6B6252] dark:text-[#A69D8E] block">
              Resumos (BRT)
            </span>
            <span
              data-testid="daily-summary-copilot-schedule"
              className="text-xs font-mono font-semibold text-[#191611] dark:text-[#F4EFE6] block leading-snug break-words"
            >
              {scheduleLabel}
            </span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-stone-50 dark:bg-[#171411] border border-[#E8DFC9] dark:border-[#29241D] flex items-center gap-2.5">
          <BellRing className="w-4 h-4 text-[#B88A44] shrink-0" />
          <div className="min-w-0">
            <span className="text-[11px] text-[#6B6252] dark:text-[#A69D8E] block">
              Monitoramento
            </span>
            <span
              data-testid="daily-summary-copilot-alerts"
              className="text-xs font-mono font-semibold text-[#191611] dark:text-[#F4EFE6] block leading-snug break-words"
            >
              {alertsLabel}
            </span>
          </div>
        </div>
      </div>

      {formattedPhone && (
        <div className="flex items-center gap-2 text-xs text-[#6B6252] dark:text-[#A69D8E]">
          <Smartphone className="w-3.5 h-3.5 text-[#B88A44] shrink-0" />
          <span>
            Destino: <strong className="font-mono text-[#191611] dark:text-[#F4EFE6]">{formattedPhone}</strong>
          </span>
        </div>
      )}

      <button
        type="button"
        data-testid="btn-open-whatsapp-copilot"
        onClick={onConfigureInWhatsApp}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary/90 text-night font-bold text-xs sm:text-sm px-4 py-2.5 transition-colors cursor-pointer shadow-xs"
      >
        <span>Configurar na Central WhatsApp</span>
        <ArrowRight className="w-4 h-4 shrink-0" />
      </button>
    </div>
  );
};
