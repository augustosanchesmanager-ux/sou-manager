import type React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Instagram,
  MessageCircle,
  Scissors,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import type { PublicService, PublicTenantRatingSummary } from '../hooks/types';
import { buildPublicFeedbackHref, resolveRatingDisplayData } from '../ratingHelpers';

export interface BookingDesktopSidebarProps {
  selectedServices: PublicService[];
  totalPrice: number;
  totalDuration: number;
  clientNotes: string;
  onChangeClientNotes: (notes: string) => void;
  onRemoveService: (serviceId: string) => void;
  onContinue: () => void;
  formatDuration: (minutes: number) => string;
  formatPriceBRL: (price: number) => string;
  whatsappUrl: string | null;
  instagramUrl: string | null;
  primaryColor?: string;
  tenantSlug?: string;
  ratingSummary?: PublicTenantRatingSummary | null;
}

export const BookingDesktopSidebar: React.FC<BookingDesktopSidebarProps> = ({
  selectedServices,
  totalPrice,
  totalDuration,
  clientNotes,
  onChangeClientNotes,
  onRemoveService,
  onContinue,
  formatDuration,
  formatPriceBRL,
  whatsappUrl,
  instagramUrl,
  primaryColor = '#B88A44',
  tenantSlug,
  ratingSummary,
}) => {
  const hasSelected = selectedServices.length > 0;
  const feedbackHref = buildPublicFeedbackHref(tenantSlug);
  const ratingDisplay = resolveRatingDisplayData(ratingSummary);

  return (
    <aside
      className="hidden lg:flex lg:flex-col gap-4 lg:sticky lg:top-6"
      aria-label="Resumo do agendamento"
    >
      <div className="rounded-2xl border border-neutral-800 bg-neutral-950/95 p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-800/80 pb-3">
          <div>
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-white flex items-center gap-2">
              <Scissors className="w-4 h-4" style={{ color: primaryColor }} />
              Seu Atendimento
            </h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              {hasSelected
                ? `${selectedServices.length} ${selectedServices.length === 1 ? 'serviço escolhido' : 'serviços escolhidos'}`
                : 'Selecione os serviços ao lado'}
            </p>
          </div>
          {hasSelected && totalDuration > 0 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-bold text-neutral-200 tabular-nums">
              <Clock size={12} className="text-amber-400" />
              {formatDuration(totalDuration)}
            </span>
          )}
        </div>

        {/* Lista de serviços selecionados */}
        {hasSelected ? (
          <ul className="space-y-2 max-h-56 overflow-y-auto pr-1 list-none m-0 p-0">
            {selectedServices.map((service) => (
              <li
                key={service.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-neutral-900/90 border border-neutral-800 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-white truncate">{service.name}</p>
                  <span className="text-[11px] text-neutral-400">{service.duration} min</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-extrabold text-amber-400 tabular-nums">
                    {formatPriceBRL(service.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveService(service.id)}
                    aria-label={`Remover ${service.name}`}
                    className="p-1.5 rounded-lg text-neutral-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-xl border border-dashed border-neutral-800 bg-neutral-900/40 p-5 text-center space-y-1.5">
            <Scissors className="w-6 h-6 text-neutral-600 mx-auto" />
            <p className="text-xs font-semibold text-neutral-300">
              Nenhum serviço selecionado ainda
            </p>
            <p className="text-xs text-neutral-500">
              Clique nos cards ao lado para montar seu atendimento.
            </p>
          </div>
        )}

        {/* Preferências rápidas / observações */}
        <div className="space-y-1.5">
          <label
            htmlFor="desktop-booking-notes"
            className="block text-[11px] font-bold uppercase tracking-wider text-neutral-400"
          >
            Observações para o barbeiro (opcional)
          </label>
          <textarea
            id="desktop-booking-notes"
            rows={2}
            maxLength={300}
            value={clientNotes}
            onChange={(e) => onChangeClientNotes(e.target.value)}
            placeholder="Ex: Degradê na zero, barba alinhada na navalha..."
            className="w-full rounded-xl bg-neutral-900 border border-neutral-800 focus:border-amber-500 px-3 py-2 text-xs text-white placeholder:text-neutral-500 outline-none resize-none transition-colors"
          />
        </div>

        {/* Total & CTA */}
        <div className="pt-3 border-t border-neutral-800 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="text-xs font-semibold text-neutral-400">Total estimado</span>
            <span className="text-2xl font-extrabold text-white tabular-nums">
              {formatPriceBRL(totalPrice)}
            </span>
          </div>

          <button
            type="button"
            onClick={onContinue}
            disabled={!hasSelected}
            className={`w-full py-3.5 px-4 rounded-xl text-sm font-extrabold transition-all flex items-center justify-center gap-2 ${
              hasSelected
                ? 'bg-amber-500 hover:bg-amber-400 text-neutral-950 shadow-lg shadow-amber-500/20 active:scale-[0.98] cursor-pointer'
                : 'bg-neutral-800 text-neutral-500 opacity-50 cursor-not-allowed'
            }`}
          >
            <span>Escolher Profissional e Horário</span>
            <ArrowRight size={16} />
          </button>
        </div>

        {/* Garantias */}
        <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-neutral-400">
          <div className="flex items-center gap-1.5 rounded-xl bg-neutral-900/70 px-2.5 py-2">
            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
            <span>Pague na barbearia</span>
          </div>
          <div className="flex items-center gap-1.5 rounded-xl bg-neutral-900/70 px-2.5 py-2">
            <Sparkles size={13} className="text-amber-400 shrink-0" />
            <span>Aviso no WhatsApp</span>
          </div>
        </div>
      </div>

      {/* Atalhos diretos integrados no desktop */}
      {(whatsappUrl || instagramUrl) && (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950/90 p-3.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-300">Dúvidas ou encaixe?</span>
          <div className="flex items-center gap-2">
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Instagram da barbearia"
                className="p-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 hover:border-amber-500/60 hover:text-amber-400 transition-colors"
              >
                <Instagram size={16} />
              </a>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-bold transition-colors"
              >
                <MessageCircle size={15} />
                <span>WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      )}
      {/* Destaque rápido de avaliação no desktop */}
      {feedbackHref && (
        <div className="rounded-2xl border border-amber-500/25 bg-neutral-950/90 p-3.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-white">
              <Star size={14} className="fill-amber-400 text-amber-400 shrink-0" />
              {ratingDisplay.hasReviews ? (
                <span className="tabular-nums">
                  {ratingDisplay.formattedAvg}{' '}
                  <span className="font-medium text-neutral-400">
                    ({ratingDisplay.countLabel})
                  </span>
                </span>
              ) : (
                <span>Avalie seu atendimento</span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400 truncate mt-0.5">
              Sua opinião ajuda a barbearia
            </p>
          </div>
          <a
            href={feedbackHref}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500 border border-amber-400/45 text-amber-200 hover:text-neutral-950 text-xs font-extrabold transition-all shrink-0"
          >
            <Star size={13} className="fill-current shrink-0" />
            <span>Avaliar</span>
          </a>
        </div>
      )}
    </aside>
  );
};
