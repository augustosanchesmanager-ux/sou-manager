import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

describe('Frente G — Auth, Portal Público, Kiosk, Support & RBAC SQL', () => {
  it('should_differentiate_suspended_and_redirect_on_active_in_PendingApproval', () => {
    const src = fs.readFileSync(path.join(ROOT, 'pages/PendingApproval.tsx'), 'utf8');
    expect(src).toContain("const isSuspended = profileStatus === 'suspended';");
    expect(src).toContain("else if (profileStatus === 'active')");
    expect(src).toContain("navigate('/dashboard', { replace: true })");
    expect(src).toContain("navigate('/login', { replace: true })");
    expect(src).toContain('Acesso Suspenso');
  });

  it('should_handle_expired_recovery_links_and_require_8_char_password_in_ResetPassword', () => {
    const src = fs.readFileSync(path.join(ROOT, 'pages/ResetPassword.tsx'), 'utf8');
    expect(src).toContain('const [linkExpired, setLinkExpired] = useState(false);');
    expect(src).toContain('Link de recuperação inválido ou expirado.');
    expect(src).toContain('if (password.length < 8)');
    expect(src).toContain('minLength={8}');
  });

  it('should_resolve_booking_date_in_tenant_timezone_and_avoid_staff_reload_loop', () => {
    const bookingSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/public/booking/PublicBookingPage.tsx'),
      'utf8',
    );
    expect(bookingSrc).not.toContain("result.start_time.split('T')[0]");
    expect(bookingSrc).not.toContain("bookingResult.start_time.split('T')[0]");
    expect(bookingSrc).toContain("new Intl.DateTimeFormat('en-CA',");

    const feedbackSrc = fs.readFileSync(
      path.join(ROOT, 'src/pages/public/feedback/PublicFeedbackPage.tsx'),
      'utf8',
    );
    expect(feedbackSrc).toContain('}, [tenantIdentifier, sessionToken, initialStaffId]);');
    expect(feedbackSrc).not.toContain('}, [tenantIdentifier, sessionToken, initialStaffId, selectedStaffId]);');
  });

  it('should_harden_KioskAdmin_nps_try_finally_and_atelier_color_and_scope_Support_realtime', () => {
    const kioskSrc = fs.readFileSync(path.join(ROOT, 'pages/KioskAdmin.tsx'), 'utf8');
    expect(kioskSrc).toContain('promotersCount');
    expect(kioskSrc).toContain('detractorsCount');
    expect(kioskSrc).not.toContain('#06b6d4');

    const supportSrc = fs.readFileSync(path.join(ROOT, 'pages/Support.tsx'), 'utf8');
    expect(supportSrc).toContain('if (!user || !tenantId) return;');
    expect(supportSrc).toContain('channelOptions.filter = `tenant_id=eq.${tenantId}`;');
    expect(supportSrc).toContain('}, [user, accessRole, tenantId]);');
  });

  it('should_harden_tenant_goals_write_rls_policies_to_management_roles', () => {
    const migSrc = fs.readFileSync(
      path.join(ROOT, 'supabase/migrations/20261209224500_harden_tenant_goals_rls_and_public_review.sql'),
      'utf8',
    );
    expect(migSrc).toContain('CREATE POLICY tenant_goals_insert ON public.tenant_goals');
    expect(migSrc).toContain('CREATE POLICY tenant_goals_update ON public.tenant_goals');
    expect(migSrc).toContain('CREATE POLICY tenant_goals_delete ON public.tenant_goals');
    expect(migSrc).toContain("lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')");
    expect(migSrc).toContain('REVOKE ALL ON TABLE public.tenant_goals FROM anon;');
  });
});
