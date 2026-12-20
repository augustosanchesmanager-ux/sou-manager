import React, { useState, useEffect, useCallback } from 'react';
import {
  cutGalleryRepository,
  uploadBarberMediaImage,
  type CutGalleryPhotoRecord,
} from '../../src/lib/media/barberMediaStorage';
import { sanitizeMediaUrl } from '../../src/lib/media/imageCompression';

export interface GalleryServiceOption {
  id: string;
  name: string;
}

export interface GalleryStaffOption {
  id: string;
  name: string;
}

interface CutGalleryManagerProps {
  tenantId: string;
  services: GalleryServiceOption[];
  staffOptions: GalleryStaffOption[];
  onNotify?: (toast: { message: string; type: 'success' | 'error' | 'info' }) => void;
}

export const CutGalleryManager: React.FC<CutGalleryManagerProps> = ({
  tenantId,
  services,
  staffOptions,
  onNotify,
}) => {
  const [photos, setPhotos] = useState<CutGalleryPhotoRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [staffId, setStaffId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [storagePath, setStoragePath] = useState<string | null>(null);

  const loadGallery = useCallback(async () => {
    if (!tenantId) {
      setPhotos([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await cutGalleryRepository.listByTenant(tenantId);
      setPhotos(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar portfólio.';
      onNotify?.({ message: msg, type: 'error' });
    } finally {
      setLoading(false);
    }
  }, [tenantId, onNotify]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !tenantId) return;

    setUploading(true);
    try {
      const uploaded = await uploadBarberMediaImage(tenantId, 'gallery', file);
      setImageUrl(uploaded.publicUrl);
      setStoragePath(uploaded.storagePath);
      if (!title.trim()) {
        const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
        if (cleanName) setTitle(cleanName.slice(0, 60));
      }
      onNotify?.({ message: 'Imagem otimizada e pronta para publicar!', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha ao enviar foto.';
      onNotify?.({ message: msg, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const handleAddPhoto = async () => {
    const sanitized = sanitizeMediaUrl(imageUrl, { allowDataUrl: true });
    if (!sanitized) {
      onNotify?.({ message: 'Envie uma imagem ou informe uma URL HTTPS válida.', type: 'error' });
      return;
    }
    if (!title.trim()) {
      onNotify?.({ message: 'Informe um título para identificar o corte (ex: Low Fade Navalhado).', type: 'error' });
      return;
    }

    setSavingPhoto(true);
    try {
      const created = await cutGalleryRepository.create({
        tenant_id: tenantId,
        service_id: serviceId || null,
        staff_id: staffId || null,
        title: title.trim(),
        caption: caption.trim() || null,
        image_url: sanitized,
        storage_path: storagePath,
      });
      setPhotos((prev) => [created, ...prev]);
      setTitle('');
      setCaption('');
      setServiceId('');
      setStaffId('');
      setImageUrl('');
      setStoragePath(null);
      onNotify?.({ message: 'Foto adicionada ao portfólio da barbearia!', type: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao publicar foto no portfólio.';
      onNotify?.({ message: msg, type: 'error' });
    } finally {
      setSavingPhoto(false);
    }
  };

  const handleToggleActive = async (photo: CutGalleryPhotoRecord) => {
    try {
      const next = !photo.is_active;
      await cutGalleryRepository.toggleActive(photo.id, tenantId, next);
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, is_active: next } : p)));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao atualizar visibilidade.';
      onNotify?.({ message: msg, type: 'error' });
    }
  };

  const handleDeletePhoto = async (photo: CutGalleryPhotoRecord) => {
    try {
      await cutGalleryRepository.remove(photo);
      setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      onNotify?.({ message: 'Foto removida do portfólio.', type: 'info' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao remover foto.';
      onNotify?.({ message: msg, type: 'error' });
    }
  };

  return (
    <section className="bg-white dark:bg-card-dark rounded-2xl border border-slate-200 dark:border-border-dark p-6 sm:p-7 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#B88A44]/15 text-[#B88A44] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-2xl">photo_library</span>
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              6. Portfólio de Fotos dos Cortes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Publique fotos reais dos trabalhos da equipe para exibir na aba Portfólio da vitrine online.
            </p>
          </div>
        </div>
        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#B88A44]/10 text-[#B88A44] self-start sm:self-auto">
          {photos.filter((p) => p.is_active).length} ativa(s)
        </span>
      </div>

      {/* Formulário para adicionar nova foto */}
      <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
          {/* Preview & Upload */}
          <div className="md:col-span-4 space-y-2.5">
            <div className="aspect-[4/3] w-full rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-surface-dark overflow-hidden flex items-center justify-center">
              {imageUrl ? (
                <img src={imageUrl} alt={title || 'Prévia do corte'} className="w-full h-full object-cover" />
              ) : (
                <div className="text-center p-4 text-slate-400">
                  <span className="material-symbols-outlined text-3xl block mb-1">add_a_photo</span>
                  <span className="text-xs">Prévia do corte</span>
                </div>
              )}
            </div>
            <label className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#B88A44]/15 hover:bg-[#B88A44]/25 text-[#B88A44] text-xs font-bold cursor-pointer transition-colors">
              <span className="material-symbols-outlined text-base">
                {uploading ? 'sync' : 'upload'}
              </span>
              <span>{uploading ? 'Otimizando...' : 'Subir Foto'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={handleFileUpload}
                disabled={uploading || savingPhoto}
                className="hidden"
              />
            </label>
          </div>

          {/* Metadados da foto */}
          <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Nome / Estilo do Corte *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Mid Fade Navalhado + Barba Alinhada"
                className="w-full px-3.5 py-2.5 bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#B88A44]/30"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Vincular ao Serviço
              </label>
              <select
                value={serviceId}
                onChange={(e) => setServiceId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-900 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
              >
                <option value="">Sem serviço específico</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Profissional Autor
              </label>
              <select
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-white dark:bg-[#1A1A1A] border border-slate-200 dark:border-white/10 rounded-xl text-sm text-slate-900 dark:text-white outline-none [color-scheme:light] dark:[color-scheme:dark]"
              >
                <option value="">Equipe da Barbearia</option>
                {staffOptions.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                URL Direta (Opcional se não enviou arquivo)
              </label>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => {
                  setImageUrl(e.target.value);
                  setStoragePath(null);
                }}
                placeholder="https://..."
                className="w-full px-3.5 py-2.5 bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#B88A44]/30"
              />
            </div>

            <div className="sm:col-span-2 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
              <div className="flex-1 space-y-1.5">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Descrição curta (Opcional)
                </label>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Ex: Finalização com pomada matte e pigmentação leve"
                  className="w-full px-3.5 py-2.5 bg-white dark:bg-surface-dark border border-slate-200 dark:border-border-dark rounded-xl text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#B88A44]/30"
                />
              </div>

              <button
                type="button"
                onClick={handleAddPhoto}
                disabled={savingPhoto || uploading}
                className="px-5 py-2.5 rounded-xl bg-[#B88A44] hover:bg-[#a37838] text-neutral-950 font-black text-xs transition-all disabled:opacity-50 cursor-pointer shrink-0"
              >
                {savingPhoto ? 'Publicando...' : 'Adicionar ao Portfólio'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Lista de fotos cadastradas */}
      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500">Carregando portfólio de cortes...</div>
      ) : photos.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
          Nenhuma foto publicada ainda. Adicione cortes acima para destacar o trabalho da equipe na vitrine.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {photos.map((photo) => {
            const linkedService = services.find((s) => s.id === photo.service_id);
            const linkedStaff = staffOptions.find((st) => st.id === photo.staff_id);
            return (
              <div
                key={photo.id}
                className={`rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/[0.02] overflow-hidden flex flex-col justify-between ${
                  !photo.is_active ? 'opacity-60' : ''
                }`}
              >
                <div className="aspect-[4/3] w-full bg-slate-200 dark:bg-surface-dark overflow-hidden">
                  <img
                    src={photo.image_url}
                    alt={photo.title}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-3.5 space-y-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {photo.title}
                    </h4>
                    {photo.caption && (
                      <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">{photo.caption}</p>
                    )}
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {linkedService && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300">
                          {linkedService.name}
                        </span>
                      )}
                      {linkedStaff && (
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300">
                          {linkedStaff.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(photo)}
                      className="text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-primary cursor-pointer"
                    >
                      {photo.is_active ? 'Visível na vitrine' : 'Oculta'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeletePhoto(photo)}
                      className="text-xs font-bold text-red-500 hover:text-red-400 cursor-pointer"
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
