/**
 * [SMG][MEDIA] Client-side image validation, URL sanitization, and compression
 * for service thumbnails and cut portfolio photos.
 */

export const ALLOWED_BARBER_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB before compression
export const MAX_UPLOAD_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB bucket limit

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
}

export function validateBarberImageFile(file: {
  type: string;
  size: number;
}): ImageValidationResult {
  const mime = String(file?.type || '').toLowerCase();
  if (!ALLOWED_BARBER_IMAGE_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: 'Formato inválido. Envie uma imagem JPG, PNG, WebP ou AVIF.',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'O arquivo de imagem está vazio.',
    };
  }

  if (file.size > MAX_RAW_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Imagem muito grande (máximo de 10 MB antes da otimização).',
    };
  }

  return { valid: true };
}

export function sanitizeMediaUrl(
  raw: string | null | undefined,
  options: { allowDataUrl?: boolean } = {},
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (options.allowDataUrl && /^data:image\/(jpeg|png|webp|avif);base64,/i.test(trimmed)) {
    return trimmed;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed.replace(/^http:\/\//i, 'https://')
    : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function calculateScaledDimensions(
  width: number,
  height: number,
  maxDimension: number,
): { width: number; height: number } {
  if (width <= 0 || height <= 0 || maxDimension <= 0) {
    return { width: maxDimension || 1, height: maxDimension || 1 };
  }
  if (width <= maxDimension && height <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / Math.max(width, height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export interface CompressedImageResult {
  blob: Blob;
  dataUrl: string;
  extension: 'webp' | 'jpg';
  contentType: 'image/webp' | 'image/jpeg';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Falha ao converter imagem para pré-visualização.'));
      }
    };
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.readAsDataURL(blob);
  });
}

export async function compressImageFile(
  file: File,
  options: { maxDimension?: number; quality?: number } = {},
): Promise<CompressedImageResult> {
  const validation = validateBarberImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Arquivo de imagem inválido.');
  }

  const maxDimension = options.maxDimension ?? 1200;
  const quality = options.quality ?? 0.82;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Não foi possível decodificar a imagem enviada.'));
      image.src = objectUrl;
    });

    const targetSize = calculateScaledDimensions(img.naturalWidth, img.naturalHeight, maxDimension);
    const canvas = document.createElement('canvas');
    canvas.width = targetSize.width;
    canvas.height = targetSize.height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto gráfico indisponível para otimização da imagem.');
    }
    ctx.drawImage(img, 0, 0, targetSize.width, targetSize.height);

    const webpBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/webp', quality),
    );

    const chosenBlob =
      webpBlob && webpBlob.type === 'image/webp'
        ? webpBlob
        : await new Promise<Blob | null>((resolve) =>
            canvas.toBlob((result) => resolve(result), 'image/jpeg', quality),
          );

    if (!chosenBlob) {
      throw new Error('Falha ao comprimir a imagem.');
    }

    if (chosenBlob.size > MAX_UPLOAD_IMAGE_BYTES) {
      throw new Error('A imagem comprimida ainda excede o limite de 5 MB.');
    }

    const isWebp = chosenBlob.type === 'image/webp';
    const dataUrl = await blobToDataUrl(chosenBlob);

    return {
      blob: chosenBlob,
      dataUrl,
      extension: isWebp ? 'webp' : 'jpg',
      contentType: isWebp ? 'image/webp' : 'image/jpeg',
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
