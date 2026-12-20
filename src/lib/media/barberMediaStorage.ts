/**
 * [SMG][MEDIA] Upload e CRUD do Portfólio de Fotos de Cortes (`public.cut_gallery_photos`)
 * e bucket `public-barber-media`, com fallback completo para Local Demo Mode.
 */

import { getSharedClient, isLocalDemoEnabled } from '../supabase/client';
import { compressImageFile } from './imageCompression';

export const BARBER_MEDIA_BUCKET = 'public-barber-media';
const DEMO_GALLERY_STORAGE_KEY = 'smg.local.demo.cut_gallery';

export interface CutGalleryPhotoRecord {
  id: string;
  tenant_id: string;
  service_id: string | null;
  staff_id: string | null;
  title: string;
  caption: string | null;
  image_url: string;
  storage_path: string | null;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface CreateCutGalleryPhotoInput {
  tenant_id: string;
  service_id?: string | null;
  staff_id?: string | null;
  title: string;
  caption?: string | null;
  image_url: string;
  storage_path?: string | null;
  sort_order?: number;
}

function readDemoGallery(tenantId: string): CutGalleryPhotoRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEMO_GALLERY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CutGalleryPhotoRecord[];
    return Array.isArray(parsed)
      ? parsed.filter((item) => item.tenant_id === tenantId)
      : [];
  } catch {
    return [];
  }
}

function writeDemoGallery(tenantId: string, items: CutGalleryPhotoRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(DEMO_GALLERY_STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as CutGalleryPhotoRecord[]) : [];
    const others = Array.isArray(all)
      ? all.filter((item) => item.tenant_id !== tenantId)
      : [];
    window.localStorage.setItem(DEMO_GALLERY_STORAGE_KEY, JSON.stringify([...others, ...items]));
  } catch {
    // Ignore storage quota errors in demo mode
  }
}

export async function uploadBarberMediaImage(
  tenantId: string,
  folder: 'services' | 'gallery',
  file: File,
): Promise<{ publicUrl: string; storagePath: string | null }> {
  if (!tenantId) {
    throw new Error('Identificador da barbearia é obrigatório para enviar imagens.');
  }

  const compressed = await compressImageFile(file, {
    maxDimension: folder === 'services' ? 900 : 1200,
    quality: 0.82,
  });

  if (isLocalDemoEnabled()) {
    return {
      publicUrl: compressed.dataUrl,
      storagePath: null,
    };
  }

  const client = getSharedClient();
  const storageClient = (client as unknown as { storage?: { from: (b: string) => any } }).storage;
  if (!storageClient) {
    return {
      publicUrl: compressed.dataUrl,
      storagePath: null,
    };
  }

  const fileId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `${tenantId}/${folder}/${fileId}.${compressed.extension}`;

  const bucket = storageClient.from(BARBER_MEDIA_BUCKET);
  const { error: uploadError } = await bucket.upload(storagePath, compressed.blob, {
    contentType: compressed.contentType,
    cacheControl: '3600',
    upsert: false,
  });

  if (uploadError) {
    throw new Error(uploadError.message || 'Erro ao enviar imagem para o armazenamento.');
  }

  const { data } = bucket.getPublicUrl(storagePath);
  return {
    publicUrl: String(data?.publicUrl || ''),
    storagePath,
  };
}

export async function removeBarberMediaImage(storagePath?: string | null): Promise<void> {
  if (!storagePath || isLocalDemoEnabled()) return;
  const client = getSharedClient();
  const storageClient = (client as unknown as { storage?: { from: (b: string) => any } }).storage;
  if (!storageClient) return;
  await storageClient.from(BARBER_MEDIA_BUCKET).remove([storagePath]).catch(() => undefined);
}

export const cutGalleryRepository = {
  async listByTenant(tenantId: string): Promise<CutGalleryPhotoRecord[]> {
    if (!tenantId) return [];
    if (isLocalDemoEnabled()) {
      return readDemoGallery(tenantId);
    }

    const client = getSharedClient();
    const { data, error } = await (client.from('cut_gallery_photos') as any)
      .select('*')
      .eq('tenant_id', tenantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      const code = String((error as { code?: string }).code || '');
      if (code === '42P01' || code === 'PGRST205') {
        return [];
      }
      throw new Error(error.message || 'Erro ao carregar galeria de cortes.');
    }

    return Array.isArray(data) ? (data as CutGalleryPhotoRecord[]) : [];
  },

  async create(input: CreateCutGalleryPhotoInput): Promise<CutGalleryPhotoRecord> {
    if (isLocalDemoEnabled()) {
      const existing = readDemoGallery(input.tenant_id);
      const record: CutGalleryPhotoRecord = {
        id:
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `demo-photo-${Date.now()}`,
        tenant_id: input.tenant_id,
        service_id: input.service_id ?? null,
        staff_id: input.staff_id ?? null,
        title: input.title.trim(),
        caption: input.caption?.trim() || null,
        image_url: input.image_url,
        storage_path: input.storage_path ?? null,
        is_active: true,
        sort_order: input.sort_order ?? existing.length,
        created_at: new Date().toISOString(),
      };
      writeDemoGallery(input.tenant_id, [record, ...existing]);
      return record;
    }

    const client = getSharedClient();
    const { data, error } = await (client.from('cut_gallery_photos') as any)
      .insert({
        tenant_id: input.tenant_id,
        service_id: input.service_id ?? null,
        staff_id: input.staff_id ?? null,
        title: input.title.trim(),
        caption: input.caption?.trim() || null,
        image_url: input.image_url,
        storage_path: input.storage_path ?? null,
        is_active: true,
        sort_order: input.sort_order ?? 0,
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message || 'Erro ao salvar foto na galeria.');
    }

    return data as CutGalleryPhotoRecord;
  },

  async toggleActive(id: string, tenantId: string, isActive: boolean): Promise<void> {
    if (isLocalDemoEnabled()) {
      const items = readDemoGallery(tenantId).map((item) =>
        item.id === id ? { ...item, is_active: isActive } : item,
      );
      writeDemoGallery(tenantId, items);
      return;
    }

    const client = getSharedClient();
    const { error } = await (client.from('cut_gallery_photos') as any)
      .update({ is_active: isActive })
      .eq('id', id)
      .eq('tenant_id', tenantId);

    if (error) {
      throw new Error(error.message || 'Erro ao atualizar visibilidade da foto.');
    }
  },

  async remove(photo: CutGalleryPhotoRecord): Promise<void> {
    if (isLocalDemoEnabled()) {
      const items = readDemoGallery(photo.tenant_id).filter((item) => item.id !== photo.id);
      writeDemoGallery(photo.tenant_id, items);
      return;
    }

    const client = getSharedClient();
    const { error } = await (client.from('cut_gallery_photos') as any)
      .delete()
      .eq('id', photo.id)
      .eq('tenant_id', photo.tenant_id);

    if (error) {
      throw new Error(error.message || 'Erro ao excluir foto da galeria.');
    }

    await removeBarberMediaImage(photo.storage_path);
  },
};
