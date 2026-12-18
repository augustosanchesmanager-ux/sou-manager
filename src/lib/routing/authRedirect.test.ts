import { describe, expect, it } from 'vitest';
import {
  extractAuthLinkType,
  hasAuthCallbackTokensInHash,
  isPasswordSetupAuthType,
  shouldRedirectToResetPassword,
} from './authRedirect';

describe('authRedirect helpers', () => {
  it('should_detect_invite_and_recovery_types_from_supabase_callback_urls', () => {
    expect(
      extractAuthLinkType('#access_token=abc&expires_in=3600&refresh_token=def&token_type=bearer&type=invite'),
    ).toBe('invite');
    expect(
      extractAuthLinkType('#/reset-password#access_token=abc&type=recovery'),
    ).toBe('recovery');
    expect(extractAuthLinkType('', '?code=123&type=invite')).toBe('invite');
    expect(extractAuthLinkType('#/dashboard')).toBeNull();
  });

  it('should_mark_only_recovery_and_invite_for_password_setup', () => {
    expect(isPasswordSetupAuthType('invite')).toBe(true);
    expect(isPasswordSetupAuthType('recovery')).toBe(true);
    expect(isPasswordSetupAuthType('signup')).toBe(false);
    expect(isPasswordSetupAuthType(null)).toBe(false);
  });

  it('should_detect_auth_callback_tokens_in_hash_before_router_cleanup', () => {
    expect(hasAuthCallbackTokensInHash('#access_token=xyz&type=invite')).toBe(true);
    expect(hasAuthCallbackTokensInHash('#/reset-password#access_token=xyz&type=recovery')).toBe(true);
    expect(hasAuthCallbackTokensInHash('#error=access_denied&error_code=otp_expired')).toBe(true);
    expect(hasAuthCallbackTokensInHash('#/dashboard')).toBe(false);
  });

  it('should_redirect_to_reset_password_for_invite_recovery_and_path_without_affecting_signup', () => {
    expect(
      shouldRedirectToResetPassword({
        hash: '#access_token=xyz&refresh_token=123&type=invite',
        search: '',
        pathname: '/',
      }),
    ).toBe(true);
    expect(
      shouldRedirectToResetPassword({
        hash: '#access_token=xyz&refresh_token=123&type=recovery',
        search: '',
        pathname: '/',
      }),
    ).toBe(true);
    expect(
      shouldRedirectToResetPassword({
        hash: '',
        search: '',
        pathname: '/reset-password',
      }),
    ).toBe(true);
    expect(
      shouldRedirectToResetPassword({
        hash: '#access_token=xyz&type=signup',
        search: '',
        pathname: '/',
      }),
    ).toBe(false);
  });
});
