import { describe, it, expect } from 'vitest';
import {
  buildPortalOtpWhatsAppText,
  isClientPortalAction,
  mapPortalRpcErrorToHttp,
  normalizePortalPhoneDigits,
  validatePortalJwtClaims,
} from '../../supabase/functions/_shared/portalSecurity';

describe('Client Portal Security & Contract', () => {
  describe('normalizePortalPhoneDigits', () => {
    it('should_normalize_masked_br_mobile_to_local_and_e164', () => {
      const result = normalizePortalPhoneDigits('(11) 98765-4321');
      expect(result).toEqual({
        valid: true,
        localDigits: '11987654321',
        e164Digits: '5511987654321',
      });
    });

    it('should_strip_leading_55_from_e164_input_without_duplicating', () => {
      const result = normalizePortalPhoneDigits('+55 (11) 98765-4321');
      expect(result).toEqual({
        valid: true,
        localDigits: '11987654321',
        e164Digits: '5511987654321',
      });
    });

    it('should_reject_short_or_empty_phone_numbers', () => {
      expect(normalizePortalPhoneDigits('').valid).toBe(false);
      expect(normalizePortalPhoneDigits('11999').valid).toBe(false);
    });
  });

  describe('validatePortalJwtClaims', () => {
    const basePayload = {
      sub: 'client-123',
      tenant_id: 'tenant-abc',
      role: 'portal_client',
      exp: 2000000000,
    };

    it('should_accept_valid_claims_for_matching_tenant_and_client', () => {
      const res = validatePortalJwtClaims(basePayload, 'tenant-abc', 'client-123', 1700000000 * 1000);
      expect(res).toEqual({
        valid: true,
        tenantId: 'tenant-abc',
        clientId: 'client-123',
      });
    });

    it('should_reject_cross_tenant_token_claims', () => {
      const res = validatePortalJwtClaims(basePayload, 'tenant-other', 'client-123', 1700000000 * 1000);
      expect(res.valid).toBe(false);
      expect(res.error).toBe('Token tenant mismatch');
    });

    it('should_reject_non_portal_client_roles_or_expired_tokens', () => {
      expect(
        validatePortalJwtClaims({ ...basePayload, role: 'admin' }, 'tenant-abc', undefined, 1700000000 * 1000).valid,
      ).toBe(false);

      expect(
        validatePortalJwtClaims({ ...basePayload, exp: 1600000000 }, 'tenant-abc', undefined, 1700000000 * 1000).valid,
      ).toBe(false);
    });
  });

  describe('isClientPortalAction', () => {
    it('should_allow_only_registered_portal_actions', () => {
      expect(isClientPortalAction('overview')).toBe(true);
      expect(isClientPortalAction('reschedule_booking')).toBe(true);
      expect(isClientPortalAction('cancel_booking')).toBe(true);
      expect(isClientPortalAction('update_preferences')).toBe(true);
      expect(isClientPortalAction('submit_review')).toBe(true);
      expect(isClientPortalAction('drop_database')).toBe(false);
      expect(isClientPortalAction(null)).toBe(false);
    });
  });

  describe('buildPortalOtpWhatsAppText', () => {
    it('should_include_shop_name_and_otp_code', () => {
      const msg = buildPortalOtpWhatsAppText('Sanchez Barber', '482910');
      expect(msg).toContain('Sanchez Barber');
      expect(msg).toContain('482910');
    });
  });

  describe('mapPortalRpcErrorToHttp', () => {
    it('should_map_window_closed_and_slot_conflicts_to_409', () => {
      expect(mapPortalRpcErrorToHttp({ message: 'reschedule_window_closed' }).status).toBe(409);
      expect(mapPortalRpcErrorToHttp({ message: 'cancellation_window_closed' }).status).toBe(409);
      expect(mapPortalRpcErrorToHttp({ message: 'slot_occupied', code: '23P01' }).status).toBe(409);
    });

    it('should_map_not_found_and_validation_errors_accurately', () => {
      expect(mapPortalRpcErrorToHttp({ message: 'appointment_not_found' }).status).toBe(404);
      expect(mapPortalRpcErrorToHttp({ message: 'invalid_rating' }).status).toBe(400);
    });
  });
});
