-- =====================================================
-- TEAM INVITATIONS — RPC get_team_invitation_token + expiracao na criacao
-- =====================================================
-- 1. Permite que gestores autenticados do tenant (owner/manager/admin)
--    ou superadmin obtenham o token de um convite pendente e vigente
--    para copiar/compartilhar o link /#/accept-invite/<token>.
--    Estritamente somente leitura / fail-closed: nao executa UPDATE antes
--    do RAISE EXCEPTION (evita rollback enganoso de status='expired').
-- 2. Atualiza invite_team_member para expirar convites pendentes vencidos
--    (expires_at <= now()) antes da contagem de cota (max_staff) e do INSERT,
--    garantindo que um convite expirado nunca bloqueie novo convite ao mesmo email.
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_team_invitation_token(
  p_invitation_id uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_invite record;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, tenant_id, token, status, expires_at
  INTO v_invite
  FROM public.team_invitations
  WHERE id = p_invitation_id
  LIMIT 1;

  IF v_invite.id IS NULL THEN
    RAISE EXCEPTION 'Invitation not found';
  END IF;

  IF NOT public.current_is_tenant_manager_from_auth_uid(v_invite.tenant_id) THEN
    RAISE EXCEPTION 'Insufficient permissions to access this invite token';
  END IF;

  IF v_invite.status <> 'pending' THEN
    RAISE EXCEPTION 'Invitation is no longer pending';
  END IF;

  IF v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  RETURN v_invite.token;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_team_invitation_token(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_team_invitation_token(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_team_invitation_token(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.invite_team_member(
  p_tenant_id uuid,
  p_email text,
  p_role text
)
RETURNS TABLE(
  id uuid,
  tenant_id uuid,
  email text,
  role text,
  token text,
  status text,
  expires_at timestamp with time zone,
  invited_by uuid,
  created_at timestamp with time zone
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = 'public'
AS $function$
DECLARE
  v_normalized_email text;
  v_plan text;
  v_max_staff integer;
  v_active_staff int;
  v_pending_invites int;
  v_total int;
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Chamador deve ser gestor do tenant (owner/manager/admin) ou superadmin
  IF NOT public.current_is_tenant_manager_from_auth_uid(p_tenant_id) THEN
    RAISE EXCEPTION 'Insufficient permissions to invite team members';
  END IF;

  -- D2: apenas Barber + Receptionist sao convidaveis
  v_role := lower(trim(p_role));
  IF v_role NOT IN ('barber', 'receptionist') THEN
    RAISE EXCEPTION 'Invalid invite role. Allowed: barber, receptionist';
  END IF;

  v_normalized_email := lower(trim(p_email));
  IF v_normalized_email = '' OR v_normalized_email NOT LIKE '%@%' THEN
    RAISE EXCEPTION 'Invalid email';
  END IF;

  -- Nao pode convidar quem ja e staff do tenant
  IF EXISTS (
    SELECT 1 FROM public.staff s
    WHERE s.tenant_id = p_tenant_id
      AND lower(trim(s.email)) = v_normalized_email
  ) THEN
    RAISE EXCEPTION 'This email is already a team member';
  END IF;

  -- Expira convites pendentes vencidos do tenant antes da contagem e do INSERT
  -- para liberar o indice unico team_invitations_pending_email_uidx e a cota max_staff.
  UPDATE public.team_invitations
  SET status = 'expired',
      updated_at = now()
  WHERE public.team_invitations.tenant_id = p_tenant_id
    AND public.team_invitations.status = 'pending'
    AND public.team_invitations.expires_at <= now();

  -- D3: limite por plano (Free=1, Pro=5, Premium=ilimitado) contando staff ativos + invites pendentes
  -- (6.0.5.3: leitura de plans.limits.max_staff — fim dos literais hardcoded, D-6.0.5.3)
  SELECT t.plan INTO v_plan FROM public.tenants t WHERE t.id = p_tenant_id;
  IF v_plan IS NULL THEN
    RAISE EXCEPTION 'Tenant not found';
  END IF;

  -- max_staff NULL (JSON null em plans.limits) = ilimitado (Premium)
  SELECT (pl.limits ->> 'max_staff')::integer INTO v_max_staff
  FROM public.plans pl
  WHERE pl.slug = v_plan;

  SELECT count(*) INTO v_active_staff
  FROM public.staff s
  WHERE s.tenant_id = p_tenant_id AND s.status = 'active';

  SELECT count(*) INTO v_pending_invites
  FROM public.team_invitations i
  WHERE i.tenant_id = p_tenant_id AND i.status = 'pending';

  v_total := v_active_staff + v_pending_invites;

  IF v_max_staff IS NOT NULL AND v_total >= v_max_staff THEN
    RAISE EXCEPTION 'Team limit reached: the current plan allows % professionals. Please upgrade your plan.', v_max_staff;
  END IF;

  RETURN QUERY
  INSERT INTO public.team_invitations AS inv (tenant_id, email, role, token, status, invited_by)
  VALUES (
    p_tenant_id,
    v_normalized_email,
    v_role,
    encode(extensions.gen_random_bytes(24), 'hex'),
    'pending',
    auth.uid()
  )
  RETURNING
    inv.id, inv.tenant_id, inv.email, inv.role, inv.token, inv.status, inv.expires_at, inv.invited_by, inv.created_at;
END;
$function$;

REVOKE ALL ON FUNCTION public.invite_team_member(uuid, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.invite_team_member(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.invite_team_member(uuid, text, text) TO authenticated;
