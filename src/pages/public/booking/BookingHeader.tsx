/**
 * BookingHeader - Mobile-first header with cover background, tenant profile and navigation tabs.
 * Includes ~170px cover image with dark gradient overlay, overlapping avatar with amber border,
 * high-contrast pure white typography, direct WhatsApp/Instagram buttons,
 * and top navigation tabs (Agendamento, Serviços, Sobre nós, Fale conosco).
 */

import type React from 'react';
import {
  Calendar as CalendarIcon,
  Info,
  MessageCircle,
  MapPin,
  Instagram,
  ExternalLink,
  Camera,
  UserCheck,
  Star,
} from 'lucide-react';
import type { PublicTenantProfile } from './hooks/types';
import { resolveRatingDisplayData } from './ratingHelpers';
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

  return (
    <header className={`bg-neutral-950 border-b border-neutral-800 flex-shrink-0 ${isHolidaySeason ? 'holiday-header-surface' : ''}`}>
      {/* 1. Capa compacta de alto contraste (sem texto ou botões sobre a foto) */}
      <div className="relative h-20 sm:h-24 lg:h-28 w-full overflow-hidden bg-neutral-950">
        <img
          src={coverImage}
          alt={`Capa ${displayName}`}
          className="w-full h-full object-cover opacity-75"
          width={1200}
          height={280}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-neutral-950/75 to-neutral-950" />
      </div>

      {/* 2. Identidade da Barbearia em superfície sólida de alto contraste */}
      <div className="px-4 sm:px-6 lg:px-8 pb-4 -mt-8 sm:-mt-10 relative z-10">
        <div className="flex items-end justify-between gap-4">
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
            {/* Logo / Avatar */}
            <div
              className="size-16 sm:size-20 rounded-full border-2 p-0.5 flex-shrink-0 overflow-hidden bg-neutral-950 flex items-center justify-center shadow-xl ring-4 ring-neutral-950"
              style={{ borderColor: primaryColor }}
            >
              {tenant.logo_url ? (
                <img
                  src={tenant.logo_url}
                  alt={displayName}
                  className="w-full h-full object-cover rounded-full"
                  loading="lazy"
                  width={80}
                  height={80}
                />
              ) : (
                <div
                  className="size-full rounded-full flex items-center justify-center text-neutral-950 font-display font-black text-lg shadow-sm"
                  style={{ backgroundColor: primaryColor }}
                >
                  {monogram}
                </div>
              )}
            </div>

            {/* Nome, endereço e nota única */}
            <div className="min-w-0 flex-1 pt-8 sm:pt-10">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-white font-extrabold text-lg sm:text-2xl tracking-tight leading-tight truncate">
                  {displayName}
                </h1>
                {ratingDisplay.hasReviews && (
                  <button
                    type="button"
                    onClick={onViewReviews}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-neutral-900 border border-amber-500/35 hover:border-amber-400 text-xs transition-colors cursor-pointer shrink-0"
                    title="Ver avaliações dos clientes"
                  >
                    <Star size={12} className="fill-amber-400 text-amber-400 shrink-0" />
                    <span className="font-extrabold text-white tabular-nums">
                      {ratingDisplay.formattedAvg}
                    </span>
                    <span className="text-neutral-400 text-[11px] tabular-nums">
                      ({ratingDisplay.reviewsCount})
                    </span>
                  </button>
                )}
              </div>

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
            </div>
          </div>

          {/* Atalho único de contato (WhatsApp + Instagram) */}
          <div className="hidden sm:flex items-center gap-2 shrink-0 pt-8 sm:pt-10">
            {instagramUrl && (
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                title="Visitar Instagram"
                aria-label="Visitar Instagram"
                className="size-9 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-700 flex items-center justify-center transition-colors"
              >
                <Instagram size={16} />
              </a>
            )}
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 border border-neutral-800 hover:border-emerald-500/50 text-xs font-semibold text-neutral-200 hover:text-emerald-400 transition-colors"
              >
                <MessageCircle size={15} className="text-emerald-400" />
                <span>WhatsApp</span>
              </a>
            )}
          </div>
        </div>
      </div>

      {/* 3. Navegação enxuta (4 abas sem sobreposição) */}
      <div className="bg-neutral-950 border-t border-neutral-800 px-2 sm:px-6 lg:px-8 flex items-center justify-between gap-2">
        <div
          role="tablist"
          className="flex-1 grid grid-cols-4 sm:flex sm:items-center sm:gap-2 py-1.5"
          aria-label="Menu da Barbearia"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'agendamento' || activeTab === 'servicos'}
            onClick={() => onTabChange('agendamento')}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 py-2 px-1.5 sm:px-3.5 rounded-xl transition-all cursor-pointer ${
              activeTab === 'agendamento' || activeTab === 'servicos'
                ? 'font-extrabold bg-amber-500/10'
                : 'text-neutral-400 hover:text-white font-semibold'
            }`}
            style={
              activeTab === 'agendamento' || activeTab === 'servicos'
                ? { color: primaryColor }
                : undefined
            }
          >
            <CalendarIcon size={16} />
            <span className="text-[11px] sm:text-xs tracking-tight">Agendar</span>
          </button>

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

        {/* Mobile WhatsApp único (desktop já está no topo) */}
        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Conversar no WhatsApp"
            className="sm:hidden size-9 rounded-xl bg-neutral-900 border border-neutral-800 text-emerald-400 flex items-center justify-center shrink-0"
          >
            <MessageCircle size={16} />
          </a>
        )}
      </div>
    </header>
  );
};

export default BookingHeader;
