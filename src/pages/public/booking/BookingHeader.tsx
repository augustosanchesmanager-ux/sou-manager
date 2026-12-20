/**
 * BookingHeader - Mobile-first header with cover background, tenant profile and navigation tabs.
 * Includes ~170px cover image with dark gradient overlay, overlapping avatar with amber border,
 * high-contrast pure white typography, direct WhatsApp/Instagram buttons,
 * and top navigation tabs (Agendamento, Serviços, Sobre nós, Fale conosco).
 */

import type React from 'react';
import {
  Calendar as CalendarIcon,
  Scissors,
  Info,
  MessageCircle,
  MapPin,
  Instagram,
  ExternalLink,
  Sparkles,
  Camera,
  UserCheck,
  Star,
} from 'lucide-react';
import type { PublicTenantProfile } from './hooks/types';
import { buildPublicFeedbackHref, resolveRatingDisplayData } from './ratingHelpers';
import { useThemeOptional } from '../../../../context/ThemeContext';
import { isHolidaySeason as checkHolidaySeason } from '../../../lib/theme/seasonalTheme';

export type BookingNavigationTab =
  | 'agendamento'
  | 'portfolio'
  | 'servicos'
  | 'sobre'
  | 'minha_conta'
  | 'contato';

interface BookingHeaderProps {
  tenant: PublicTenantProfile;
  activeTab: BookingNavigationTab;
  onTabChange: (tab: BookingNavigationTab) => void;
  onViewReviews?: () => void;
  whatsappUrl: string | null;
  instagramUrl: string | null;
  mapsUrl: string | null;
}

export const buildSafeInstagramUrl = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    const secureUrl = trimmed.replace(/^http:\/\//i, 'https://');
    try {
      const parsed = new URL(secureUrl);
      return parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  }

  const handle = trimmed
    .replace(/^@+/, '')
    .replace(/^(www\.)?instagram\.com\//i, '')
    .replace(/\/+$/, '')
    .trim();

  if (!handle) return null;
  return `https://instagram.com/${encodeURIComponent(handle)}`;
};

export const buildSafeWhatsAppUrl = (raw?: string | null, customMsg?: string): string | null => {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  const normalized =
    digits.length === 10 || digits.length === 11
      ? `55${digits}`
      : digits;

  const query = customMsg ? `?text=${encodeURIComponent(customMsg)}` : '';
  return `https://wa.me/${normalized}${query}`;
};

export const buildSafeHttpsUrl = (raw?: string | null): string | null => {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^http:\/\//i, 'https://')
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
};

const DEFAULT_BARBER_COVER =
  'https://images.unsplash.com/photo-1585747860715-2ba37e788b70?auto=format&fit=crop&w=1200&q=80';

const BookingHeader: React.FC<BookingHeaderProps> = ({
  tenant,
  activeTab,
  onTabChange,
  onViewReviews,
  whatsappUrl,
  instagramUrl,
  mapsUrl,
}) => {
  const themeContext = useThemeOptional();
  const isHolidaySeason = themeContext?.isHolidaySeason ?? checkHolidaySeason();
  // Generate monogram from tenant name
  const getMonogram = (name: string): string => {
    const words = name.trim().split(/\s+/);
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  };

  const displayName = tenant.display_name || tenant.name;
  const displayAddress = tenant.display_address || tenant.address;
  const primaryColor = tenant.primary_color || '#B88A44';
  const monogram = getMonogram(displayName);
  const coverImage = tenant.cover_banner_url || tenant.cover_url || DEFAULT_BARBER_COVER;
  const ratingDisplay = resolveRatingDisplayData(tenant.rating_summary);
  const feedbackHref = buildPublicFeedbackHref(tenant.slug);

  return (
    <header className={`bg-neutral-950 border-b border-neutral-800 flex-shrink-0 ${isHolidaySeason ? 'holiday-header-surface' : ''}`}>
      {/* 1. Background Superior (Cover/Hero responsivo) */}
      <div className="relative h-40 sm:h-52 lg:h-60 w-full overflow-hidden bg-neutral-950">
        <img
          src={coverImage}
          alt={`Capa ${displayName}`}
          className="w-full h-full object-cover"
          width={1200}
          height={480}
        />
        {/* Soft dark gradient overlay for seamless merge to page background */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-neutral-950/60 to-neutral-950" />

        {/* Top Badges & Social Links */}
        <div className="absolute top-3 left-3 right-3 sm:top-4 sm:left-6 sm:right-6 flex items-center justify-between">
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md border border-neutral-700/80 text-[11px] font-bold tracking-wider uppercase"
            style={{ color: primaryColor }}
          >
            <Sparkles size={12} style={{ color: primaryColor }} />
            Agendamento Online
          </span>

          {/* Social Quick Shortcuts */}
          <div className="flex items-center gap-2">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Conversar no WhatsApp"
                aria-label="Conversar no WhatsApp"
                className="size-9 rounded-full bg-black/65 backdrop-blur-md border border-emerald-500/50 text-emerald-400 flex items-center justify-center hover:bg-emerald-600 hover:text-white transition-all active:scale-95 shadow-md"
              >
                <MessageCircle size={16} />
              </a>
            )}

            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Visitar Instagram"
                aria-label="Visitar Instagram"
                className="size-9 rounded-full bg-black/65 backdrop-blur-md border border-pink-500/50 text-pink-400 flex items-center justify-center hover:bg-gradient-to-tr hover:from-amber-500 hover:to-pink-600 hover:text-white transition-all active:scale-95 shadow-md"
              >
                <Instagram size={16} />
              </a>
            )}
          </div>
        </div>
      </div>

      {/* 2. Overlapping Profile Area */}
      <div className="px-4 sm:px-6 lg:px-8 pb-4 -mt-12 sm:-mt-14 relative z-10">
        <div className="flex items-end justify-between gap-4">
          <div className="flex items-end gap-3.5 sm:gap-4 min-w-0 flex-1">
            {/* Logo / Avatar with Primary Brand Ring */}
            <div
              className="size-18 sm:size-22 lg:size-24 rounded-full border-2 p-0.5 flex-shrink-0 overflow-hidden bg-neutral-950 flex items-center justify-center shadow-xl ring-4 ring-neutral-950"
              style={{ borderColor: primaryColor }}
            >
              {tenant.logo_url ? (
                <img
                  src={tenant.logo_url}
                  alt={displayName}
                  className="w-full h-full object-cover rounded-full"
                  loading="lazy"
                  width={96}
                  height={96}
                />
              ) : (
                <div
                  className="size-full rounded-full flex items-center justify-center text-neutral-950 font-display font-black text-xl shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  {monogram}
                </div>
              )}
            </div>

            {/* Identity & Location */}
            <div className="min-w-0 flex-1 pb-1">
              <h1 className="text-white font-extrabold text-lg sm:text-2xl tracking-tight leading-tight truncate drop-shadow-sm">
                {displayName}
              </h1>

              {tenant.slogan && (
                <p
                  className="text-xs sm:text-sm font-semibold line-clamp-2 sm:line-clamp-none mt-0.5 leading-snug"
                  style={{ color: primaryColor }}
                >
                  {tenant.slogan}
                </p>
              )}

              {/* Address with Google Maps link */}
              {displayAddress && (
                <div className="flex items-center gap-1.5 text-xs text-neutral-300 mt-1">
                  <MapPin size={13} className="flex-shrink-0" style={{ color: primaryColor }} />
                  {mapsUrl ? (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate hover:text-amber-400 transition-colors flex items-center gap-1"
                      title={displayAddress}
                    >
                      <span className="truncate">{displayAddress}</span>
                      <ExternalLink size={11} className="flex-shrink-0 opacity-70" />
                    </a>
                  ) : (
                    <span className="truncate">{displayAddress}</span>
                  )}
                </div>
              )}

              {/* Nota real da barbearia + destaque rápido para avaliação */}
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                {ratingDisplay.hasReviews ? (
                  <button
                    type="button"
                    onClick={onViewReviews}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900/95 border border-amber-500/35 hover:border-amber-400 text-xs transition-colors cursor-pointer"
                    title="Ver avaliações dos clientes"
                  >
                    <Star size={13} className="fill-amber-400 text-amber-400 shrink-0" />
                    <span className="font-extrabold text-white tabular-nums">
                      {ratingDisplay.formattedAvg}
                    </span>
                    <span className="text-neutral-300 text-[11px] tabular-nums">
                      ({ratingDisplay.countLabel})
                    </span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-neutral-900/90 border border-neutral-800 text-[11px] font-medium text-neutral-400">
                    <Star size={12} className="text-amber-400/80 shrink-0" />
                    <span>Sem avaliações ainda</span>
                  </span>
                )}

                {feedbackHref && (
                  <a
                    href={feedbackHref}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500 border border-amber-400/50 text-amber-200 hover:text-neutral-950 text-[11px] font-extrabold transition-all shadow-sm active:scale-95"
                  >
                    <Star size={11} className="fill-current shrink-0" />
                    <span>Avaliar</span>
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Desktop Quick Button for Client Area */}
          <button
            type="button"
            onClick={() => onTabChange('minha_conta')}
            className={`hidden md:inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold border transition-all cursor-pointer shrink-0 ${
              activeTab === 'minha_conta'
                ? 'bg-amber-500 text-neutral-950 border-amber-400 shadow-lg shadow-amber-500/20'
                : 'bg-neutral-900/90 text-white border-neutral-700 hover:border-amber-500/60 hover:text-amber-300'
            }`}
          >
            <UserCheck size={15} />
            <span>Área do Cliente</span>
          </button>
        </div>
      </div>

      {/* 3. Navigation Tabs Bar (Accessible pure tablist + external contact shortcut separated) */}
      <div className="bg-neutral-950 border-t border-neutral-800 px-2 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
        <div
          role="tablist"
          className="flex-1 grid grid-cols-5 sm:flex sm:items-center sm:gap-2 py-1.5"
          aria-label="Menu da Barbearia"
        >
          {/* Agendamento */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'agendamento'}
            onClick={() => onTabChange('agendamento')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'agendamento'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={activeTab === 'agendamento' ? { color: primaryColor } : undefined}
          >
            <CalendarIcon size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Agendar</span>
          </button>

          {/* Portfólio de Cortes */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'portfolio'}
            onClick={() => onTabChange('portfolio')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'portfolio'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={activeTab === 'portfolio' ? { color: primaryColor } : undefined}
          >
            <Camera size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Cortes</span>
          </button>

          {/* Serviços */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'servicos'}
            onClick={() => onTabChange('servicos')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'servicos'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={activeTab === 'servicos' ? { color: primaryColor } : undefined}
          >
            <Scissors size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Serviços</span>
          </button>

          {/* Área do Cliente */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'minha_conta'}
            onClick={() => onTabChange('minha_conta')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'minha_conta'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={activeTab === 'minha_conta' ? { color: primaryColor } : undefined}
          >
            <UserCheck size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Minha Área</span>
          </button>

          {/* Sobre nós */}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'sobre'}
            onClick={() => onTabChange('sobre')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'sobre'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={activeTab === 'sobre' ? { color: primaryColor } : undefined}
          >
            <Info size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Sobre</span>
          </button>
        </div>

        {/* External WhatsApp contact shortcut outside role="tablist" */}
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-300 hover:text-emerald-400 hover:bg-emerald-500/10 transition-colors shrink-0"
          >
            <MessageCircle size={15} />
            <span>Fale conosco</span>
          </a>
        )}
      </div>
    </header>
  );
};

export default BookingHeader;
