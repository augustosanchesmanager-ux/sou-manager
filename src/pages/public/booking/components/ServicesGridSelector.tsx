/**
 * ServicesGridSelector - 2-Column Grid of Barber Services with Multiple Selection
 * and Top "⭐ Mais Pedidos" Highlight Section.
 *
 * Features:
 * - Top Highlight Section: "Mais Pedidos / Favoritos" (identifies top 2 essential services)
 * - 2-column layout (grid grid-cols-2 gap-2.5) for both popular and all services
 * - Category badge, custom checkbox indicator, 2-line clamp title, duration and price
 * - High contrast dark luxury styling (white titles, amber pricing & active border)
 * - Strict 2-way sync with selectedServiceIds
 */

import React, { useMemo, useState } from 'react';
import { Clock, Check, Scissors, Flame, Star, Search, X } from 'lucide-react';
import type { PublicService } from '../hooks/types';
import { getPopularServices } from '../utils/upsellRecommendation';

export interface ServicesGridSelectorProps {
  services: PublicService[];
  selectedServiceIds: string[];
  onToggleService: (service: PublicService) => void;
  formatPriceBRL: (price: number) => string;
}

export const ServicesGridSelector: React.FC<ServicesGridSelectorProps> = ({
  services,
  selectedServiceIds,
  onToggleService,
  formatPriceBRL,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const categories = useMemo(() => {
    const set = new Set<string>();
    services.forEach((s) => {
      if (s.category && s.category.trim()) {
        set.add(s.category.trim());
      }
    });
    return Array.from(set);
  }, [services]);

  const showFilterBar = services.length >= 6 || categories.length >= 2;
  const isFiltering = searchQuery.trim().length > 0 || selectedCategory !== 'ALL';

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((s) => {
      if (selectedCategory !== 'ALL' && (s.category || '').trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q) ||
        (s.description || '').toLowerCase().includes(q)
      );
    });
  }, [services, searchQuery, selectedCategory]);

  // Identifica os 2 mais pedidos apenas sem filtro ativo — e remove da lista abaixo (zero duplicação)
  const popularServices = useMemo(() => {
    if (isFiltering || services.length < 4) return [];
    return getPopularServices(services, 2);
  }, [services, isFiltering]);

  const remainingServices = useMemo(() => {
    if (popularServices.length === 0) return filteredServices;
    const popularIds = new Set(popularServices.map((s) => s.id));
    return filteredServices.filter((s) => !popularIds.has(s.id));
  }, [filteredServices, popularServices]);

  if (services.length === 0) {
    return (
      <div className="p-4 text-center bg-neutral-950 border border-neutral-800 rounded-xl flex items-center justify-center gap-2">
        <Scissors className="w-4 h-4 text-neutral-500" />
        <p className="text-xs text-neutral-400">Nenhum serviço disponível no momento.</p>
      </div>
    );
  }

  const renderServiceCard = (service: PublicService, isPopularHighlight = false) => {
    const isSelected = selectedServiceIds.includes(service.id);

    return (
      <button
        key={service.id}
        type="button"
        onClick={() => onToggleService(service)}
        aria-pressed={isSelected}
        className={`w-full text-left p-3 sm:p-3.5 rounded-xl border transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[120px] active:scale-[0.98] relative ${
          isSelected
            ? 'bg-amber-500/15 border-amber-500 ring-1 ring-amber-500 shadow-md'
            : isPopularHighlight
            ? 'bg-neutral-950 border-amber-500/35 hover:border-amber-500/65'
            : 'bg-neutral-950/80 border-neutral-800 hover:border-neutral-700'
        }`}
      >
        {/* Top row: Category / Mais Pedido Badge & Selection Checkbox Indicator */}
        <div className="flex items-start justify-between gap-1.5 w-full">
          {isPopularHighlight ? (
            <span className="inline-flex items-center gap-1 text-[11px] uppercase font-extrabold tracking-wider px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
              <Star size={10} className="fill-amber-400 text-amber-400" />
              Mais Pedido
            </span>
          ) : service.category ? (
            <span className="text-[11px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-neutral-800/90 text-amber-400 truncate max-w-[115px]">
              {service.category}
            </span>
          ) : (
            <span className="text-[11px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-neutral-800/50 text-neutral-400">
              Serviço
            </span>
          )}

          {/* Circular Checkbox Indicator */}
          <div
            className={`size-5 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
              isSelected
                ? 'bg-amber-500 border border-amber-400 text-neutral-950 shadow-sm'
                : 'border border-neutral-700 bg-neutral-800/60 text-transparent'
            }`}
            aria-hidden="true"
          >
            <Check size={12} strokeWidth={3} className={isSelected ? 'opacity-100' : 'opacity-0'} />
          </div>
        </div>

        {/* Service illustrative photo */}
        {service.image_url && (
          <div className="my-2 relative overflow-hidden rounded-lg bg-neutral-800/50 aspect-[16/10] w-full">
            <img
              src={service.image_url}
              alt={service.name}
              className="w-full h-full object-cover"
              loading="lazy"
              width={400}
              height={250}
              decoding="async"
            />
          </div>
        )}

        {/* Middle: Service Name in pure white with line-clamp-2 */}
        <div className="my-2 flex-1 flex items-center">
          <h3 className="font-bold text-xs sm:text-sm text-white line-clamp-2 leading-snug">
            {service.name}
          </h3>
        </div>

        {/* Bottom Row: Duration and Price */}
        <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-neutral-800/60 w-full text-xs">
          <span className="flex items-center gap-1 text-[11px] text-neutral-300 font-medium">
            <Clock size={11} className="text-amber-400 flex-shrink-0" />
            <span>{service.duration} min</span>
          </span>

          <span className="text-amber-400 font-extrabold text-xs sm:text-sm tabular-nums">
            {formatPriceBRL(service.price)}
          </span>
        </div>
      </button>
    );
  };

  return (
    <fieldset className="space-y-4 border-0 p-0 m-0 min-w-0 w-full" aria-label="Seleção de serviços">
      {/* Busca e filtro por categoria (essencial para catálogos com 6+ serviços) */}
      {showFilterBar && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar serviço (ex: corte, barba, progressiva)..."
              aria-label="Buscar serviço"
              className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-neutral-950 border border-neutral-800 focus:border-amber-500 text-xs sm:text-sm text-white placeholder:text-neutral-500 outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {categories.length >= 2 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategory === 'ALL'
                    ? 'bg-amber-500 text-neutral-950'
                    : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                }`}
              >
                Todos ({services.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? 'bg-amber-500 text-neutral-950 font-bold'
                      : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:border-neutral-700'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 1. Destaque dos Mais Pedidos (sem repetir abaixo) */}
      {popularServices.length > 0 && (
        <div className="space-y-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-400">
            <Flame size={14} className="text-amber-400 fill-amber-400/20" />
            Mais Pedidos
          </span>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full min-w-0">
            {popularServices.map((service) => renderServiceCard(service, true))}
          </div>
        </div>
      )}

      {/* 2. Divisor */}
      {popularServices.length > 0 && remainingServices.length > 0 && (
        <div className="flex items-center gap-2 pt-1 pb-0.5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
            Outros Serviços
          </span>
          <div className="h-px flex-1 bg-neutral-800/80" />
        </div>
      )}

      {/* 3. Grade com os demais serviços (ou resultado filtrado) */}
      {remainingServices.length === 0 && popularServices.length === 0 ? (
        <div className="p-4 rounded-xl bg-neutral-950 border border-neutral-800 flex items-center justify-between gap-3">
          <p className="text-xs text-neutral-300">
            Nenhum serviço encontrado para este filtro.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('ALL');
            }}
            className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-white shrink-0 cursor-pointer"
          >
            Ver todos
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3 w-full">
          {remainingServices.map((service) => renderServiceCard(service, false))}
        </div>
      )}
    </fieldset>
  );
};

export default ServicesGridSelector;
