import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildInviteAcceptUrl,
  buildInviteWhatsAppShareUrl,
  parseInviteEdgeResponse,
} from './teamInviteShare';

describe('teamInviteShare', () => {
  it('should_build_hash_router_accept_url_without_double_slashes_when_origin_has_trailing_slash', () => {
    const url = buildInviteAcceptUrl('https://barber.soumanager.com///', 'abc123token');

    expect(url).toBe('https://barber.soumanager.com/#/accept-invite/abc123token');
  });

  it('should_return_email_sent_true_and_invite_url_when_edge_succeeds', () => {
    const parsed = parseInviteEdgeResponse(
      {
        invite: {
          id: 'inv-1',
          email: 'barbeiro@barber.com',
          token: 'tok-123',
          invite_url: 'https://barber.soumanager.com/#/accept-invite/tok-123',
        },
        email: { sent: true },
      },
      'https://barber.soumanager.com',
    );

    expect(parsed).toEqual({
      inviteId: 'inv-1',
      email: 'barbeiro@barber.com',
      inviteUrl: 'https://barber.soumanager.com/#/accept-invite/tok-123',
      emailSent: true,
      emailError: null,
    });
  });

  it('should_detect_email_failure_and_preserve_invite_url_when_smtp_fails', () => {
    const parsed = parseInviteEdgeResponse(
      {
        invite: {
          id: 'inv-2',
          email: 'existing@barber.com',
          token: 'tok-456',
          invite_url: 'https://barber.soumanager.com/#/accept-invite/tok-456',
        },
        email: { sent: false, error: 'A user with this email address has already been registered' },
      },
      'https://barber.soumanager.com',
    );

    expect(parsed.emailSent).toBe(false);
    expect(parsed.emailError).toBe('A user with this email address has already been registered');
    expect(parsed.inviteUrl).toBe('https://barber.soumanager.com/#/accept-invite/tok-456');
  });

  it('should_build_invite_url_from_token_fallback_when_invite_url_is_omitted', () => {
    const parsed = parseInviteEdgeResponse(
      {
        invite: {
          id: 'inv-3',
          email: 'novo@barber.com',
          token: 'tok-789',
          invite_url: null,
        },
        email: { error: 'APP_URL not configured' },
      },
      'https://barber.soumanager.com/',
    );

    expect(parsed.emailSent).toBe(false);
    expect(parsed.inviteUrl).toBe('https://barber.soumanager.com/#/accept-invite/tok-789');
  });

  it('should_build_whatsapp_share_url_with_encoded_message_and_link', () => {
    const shareUrl = buildInviteWhatsAppShareUrl(
      'https://barber.soumanager.com/#/accept-invite/tok-123',
      'Barbeiro',
    );

    expect(shareUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(shareUrl)).toContain('Barbeiro');
    expect(decodeURIComponent(shareUrl)).toContain(
      'https://barber.soumanager.com/#/accept-invite/tok-123',
    );
  });
});

describe('team_invitations SQL expiration contract (PR #538)', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261226233500_get_team_invitation_token_rpc.sql',
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  it('should_keep_get_team_invitation_token_read_only_without_update_before_raise', () => {
    const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.get_team_invitation_token');
    const end = sql.indexOf('GRANT EXECUTE ON FUNCTION public.get_team_invitation_token');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    const fnBody = sql.slice(start, end);
    expect(fnBody).not.toMatch(/\bUPDATE\s+public\.team_invitations\b/i);
    expect(fnBody).toContain("RAISE EXCEPTION 'Invitation has expired'");
  });

  it('should_expire_pending_invitations_in_invite_team_member_before_quota_count_and_insert', () => {
    const start = sql.indexOf('CREATE OR REPLACE FUNCTION public.invite_team_member');
    const end = sql.indexOf('GRANT EXECUTE ON FUNCTION public.invite_team_member');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);

    const fnBody = sql.slice(start, end);
    const expireIdx = fnBody.search(/UPDATE\s+public\.team_invitations/i);
    const authGuardIdx = fnBody.indexOf('current_is_tenant_manager_from_auth_uid');
    const pendingCountIdx = fnBody.indexOf('INTO v_pending_invites');
    const insertIdx = fnBody.search(/INSERT\s+INTO\s+public\.team_invitations/i);

    expect(expireIdx).toBeGreaterThan(authGuardIdx);
    expect(expireIdx).toBeLessThan(pendingCountIdx);
    expect(expireIdx).toBeLessThan(insertIdx);
    expect(fnBody).toContain("expires_at <= now()");
    expect(fnBody).toContain("SET status = 'expired'");
  });
});
