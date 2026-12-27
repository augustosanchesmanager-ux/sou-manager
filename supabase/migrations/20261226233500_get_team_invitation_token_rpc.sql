-- =====================================================
-- TEAM INVITATIONS — RPC get_team_invitation_token
-- =====================================================
-- Permite que gestores autenticados do tenant (owner/manager/admin)
-- ou superadmin obtenham o token de um convite pendente e vigente
-- para copiar/compartilhar o link /#/accept-invite/<token>.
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
    UPDATE public.team_invitations
    SET status = 'expired', updated_at = now()
    WHERE id = v_invite.id;
    RAISE EXCEPTION 'Invitation has expired';
  END IF;

  RETURN v_invite.token;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_team_invitation_token(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.get_team_invitation_token(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_team_invitation_token(uuid) TO authenticated;
