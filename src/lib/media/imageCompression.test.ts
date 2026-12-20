import { describe, it, expect } from 'vitest';
import {
  calculateScaledDimensions,
  MAX_RAW_IMAGE_BYTES,
  sanitizeMediaUrl,
  validateBarberImageFile,
} from './imageCompression';

describe('imageCompression helpers', () => {
  describe('validateBarberImageFile', () => {
    it('should_accept_supported_image_types_within_size_limit', () => {
      expect(validateBarberImageFile({ type: 'image/webp', size: 1024 * 500 })).toEqual({
        valid: true,
      });
      expect(validateBarberImageFile({ type: 'image/jpeg', size: 1024 * 1024 })).toEqual({
        valid: true,
      });
    });

    it('should_reject_unsupported_mime_types_or_oversized_files', () => {
      expect(validateBarberImageFile({ type: 'application/pdf', size: 5000 }).valid).toBe(false);
      expect(validateBarberImageFile({ type: 'image/png', size: MAX_RAW_IMAGE_BYTES + 1 }).valid).toBe(false);
      expect(validateBarberImageFile({ type: 'image/png', size: 0 }).valid).toBe(false);
    });
  });

  describe('sanitizeMediaUrl', () => {
    it('should_upgrade_http_to_https_and_reject_unsafe_protocols', () => {
      expect(sanitizeMediaUrl('http://cdn.exemplo.com/corte.webp')).toBe(
        'https://cdn.exemplo.com/corte.webp',
      );
      expect(sanitizeMediaUrl('javascript:alert(1)')).toBeNull();
      expect(sanitizeMediaUrl('')).toBeNull();
    });

    it('should_allow_safe_image_data_url_only_when_explicitly_enabled', () => {
      const dataUrl = 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4';
      expect(sanitizeMediaUrl(dataUrl)).toBeNull();
      expect(sanitizeMediaUrl(dataUrl, { allowDataUrl: true })).toBe(dataUrl);
    });
  });

  describe('calculateScaledDimensions', () => {
    it('should_preserve_small_images_and_proportionally_downscale_large_ones', () => {
      expect(calculateScaledDimensions(800, 600, 1200)).toEqual({ width: 800, height: 600 });
      expect(calculateScaledDimensions(2400, 1200, 1200)).toEqual({ width: 1200, height: 600 });
      expect(calculateScaledDimensions(1000, 2000, 1000)).toEqual({ width: 500, height: 1000 });
    });
  });
});
