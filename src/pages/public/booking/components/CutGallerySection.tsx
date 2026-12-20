import type React from 'react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Scissors, User, X, CalendarCheck } from 'lucide-react';
import type { PublicCutGalleryItem, PublicService } from '../hooks/types';

interface CutGallerySectionProps {
  galleryItems: PublicCutGalleryItem[];
  services: PublicService[];
  onBookFromPhoto: (serviceId?: string | null, staffId?: string | null) => void;
  primaryColor?: string;
}

export const CutGallerySection: React.FC<CutGallerySectionProps> = ({
  galleryItems,
  services,
  onBookFromPhoto,
  primaryColor = '#B88A44',
}) => {
  const [selectedServiceFilter, setSelectedServiceFilter] = useState<string>('all');
  const [selectedStaffFilter, setSelectedStaffFilter] = useState<string>('all');
  const [lightboxItem, setLightboxItem] = useState<PublicCutGalleryItem | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Fallback automático para fotos cadastradas diretamente nos serviços caso o álbum extra esteja vazio
  const effectiveItems = useMemo<PublicCutGalleryItem[]>(() => {
    if (galleryItems.length > 0) return galleryItems;
    return services
      .filter((s) => Boolean(s.image_url))
      .map((s) => ({
        id: `svc-photo-${s.id}`,
        title: s.name,
        caption: s.description || `${s.duration} min · ${s.category || 'Serviço'}`,
        image_url: s.image_url as string,
        service_id: s.id,
        service_name: s.name,
        staff_id: null,
        staff_name: null,
      }));
  }, [galleryItems, services]);

  const serviceFilters = useMemo(() => {
    const map = new Map<string, string>();
    effectiveItems.forEach((item) => {
      if (item.service_id && item.service_name) {
        map.set(item.service_id, item.service_name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [effectiveItems]);

  const staffFilters = useMemo(() => {
    const map = new Map<string, string>();
    effectiveItems.forEach((item) => {
      if (item.staff_id && item.staff_name) {
        map.set(item.staff_id, item.staff_name);
      }
    });
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [effectiveItems]);

  const filteredItems = useMemo(() => {
    return effectiveItems.filter((item) => {
      const matchService =
        selectedServiceFilter === 'all' || item.service_id === selectedServiceFilter;
      const matchStaff = selectedStaffFilter === 'all' || item.staff_id === selectedStaffFilter;
      return matchService && matchStaff;
    });
  }, [effectiveItems, selectedServiceFilter, selectedStaffFilter]);

  if (effectiveItems.length === 0) {
    return (
      <div className="rounded-2xl border border-neutral-800 bg-neutral-950/60 p-8 text-center space-y-2.5">
        <Camera className="w-10 h-10 text-neutral-600 mx-auto" />
        <h3 className="text-sm font-bold text-white">Portfólio de cortes em construção</h3>
        <p className="text-xs text-neutral-400 max-w-sm mx-auto">
          Em breve a barbearia publicará fotos reais dos cortes realizados pela equipe aqui.
        </p>
      </div>
    );
  }

  return (
    <section className="space-y-4" aria-label="Portfólio de cortes">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-white tracking-tight flex items-center gap-2">
            <Camera className="w-4 h-4" style={{ color: primaryColor }} />
            Portfólio de Cortes
          </h2>
          <p className="text-xs text-neutral-400">
            Inspire-se nos trabalhos da equipe e agende o mesmo estilo com 1 clique.
          </p>
        </div>
        <span className="text-xs font-bold text-amber-400">
          {filteredItems.length} {filteredItems.length === 1 ? 'foto' : 'fotos'}
        </span>
      </div>

      {/* Filtros */}
      {(serviceFilters.length > 0 || staffFilters.length > 0) && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedServiceFilter('all');
              setSelectedStaffFilter('all');
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
              selectedServiceFilter === 'all' && selectedStaffFilter === 'all'
                ? 'bg-amber-500 text-neutral-950'
                : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
            }`}
          >
            Todos
          </button>

          {serviceFilters.map((svc) => (
            <button
              key={svc.id}
              type="button"
              onClick={() =>
                setSelectedServiceFilter((prev) => (prev === svc.id ? 'all' : svc.id))
              }
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                selectedServiceFilter === svc.id
                  ? 'bg-amber-500 text-neutral-950'
                  : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
              }`}
            >
              {svc.name}
            </button>
          ))}

          {staffFilters.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setSelectedStaffFilter((prev) => (prev === st.id ? 'all' : st.id))}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                selectedStaffFilter === st.id
                  ? 'bg-amber-500 text-neutral-950'
                  : 'bg-neutral-950 border border-neutral-800 text-neutral-300 hover:text-white'
              }`}
            >
              <User size={12} />
              {st.name}
            </button>
          ))}
        </div>
      )}

      {/* Grade Responsiva de Fotos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filteredItems.map((item) => (
          <article
            key={item.id}
            className="group rounded-2xl border border-neutral-800 bg-neutral-950 overflow-hidden flex flex-col justify-between hover:border-amber-500/50 transition-all"
          >
            <button
              type="button"
              onClick={() => setLightboxItem(item)}
              className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-900 cursor-pointer text-left"
              aria-label={`Ampliar foto ${item.title}`}
            >
              {brokenImages[item.id] ? (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-neutral-500">
                  <Camera size={24} />
                  <span className="text-xs font-semibold">{item.title}</span>
                </div>
              ) : (
                <img
                  src={item.image_url}
                  alt={item.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  loading="lazy"
                  onError={() => setBrokenImages((prev) => ({ ...prev, [item.id]: true }))}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3">
                <h3 className="text-sm font-bold text-white truncate">{item.title}</h3>
                {item.staff_name && (
                  <p className="text-[11px] text-amber-300 font-semibold truncate">
                    Por {item.staff_name}
                  </p>
                )}
              </div>
            </button>

            <div className="p-3 space-y-2.5">
              {item.caption && (
                <p className="text-xs text-neutral-400 line-clamp-2 leading-relaxed">
                  {item.caption}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                {item.service_name ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-300 truncate">
                    <Scissors size={12} className="text-amber-400 shrink-0" />
                    <span className="truncate">{item.service_name}</span>
                  </span>
                ) : (
                  <span className="text-[11px] text-neutral-500">Estilo da casa</span>
                )}

                <button
                  type="button"
                  onClick={() => onBookFromPhoto(item.service_id, item.staff_id)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-extrabold transition-colors cursor-pointer shrink-0"
                >
                  Agendar
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Lightbox Modal */}
      {lightboxItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxItem.title}
          >
            <div
              className="fixed inset-0 -z-10"
              onClick={() => setLightboxItem(null)}
              aria-hidden="true"
            />
            <div className="w-full max-w-xl rounded-3xl border border-neutral-800 bg-neutral-950 overflow-hidden shadow-2xl">
              <div className="relative aspect-[4/3] w-full bg-black">
                <img
                  src={lightboxItem.image_url}
                  alt={lightboxItem.title}
                  className="w-full h-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => setLightboxItem(null)}
                  aria-label="Fechar foto"
                  className="absolute top-3 right-3 p-2 rounded-full bg-black/70 text-white hover:bg-black transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-extrabold text-white">{lightboxItem.title}</h3>
                    {lightboxItem.staff_name && (
                      <p className="text-xs font-semibold text-amber-400 mt-0.5">
                        Profissional: {lightboxItem.staff_name}
                      </p>
                    )}
                  </div>
                  {lightboxItem.service_name && (
                    <span className="px-2.5 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-xs font-bold text-neutral-200 shrink-0">
                      {lightboxItem.service_name}
                    </span>
                  )}
                </div>
                {lightboxItem.caption && (
                  <p className="text-xs text-neutral-300 leading-relaxed">{lightboxItem.caption}</p>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const target = lightboxItem;
                    setLightboxItem(null);
                    onBookFromPhoto(target.service_id, target.staff_id);
                  }}
                  className="w-full py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <CalendarCheck size={16} />
                  <span>Agendar este corte</span>
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </section>
  );
};
