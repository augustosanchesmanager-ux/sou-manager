-- ==============================================================================
-- Migration: 20261210045500_fix_superadmin_update_tenant_status_enum_cast.sql
-- Description: Fix PostgreSQL 42804 enum type mismatch in
--   public.superadmin_update_tenant_status (tenants.status is public.tenant_status).
-- ==============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.superadmin_update_tenant_status(
  p_tenant_id uuid,
  p_status text,
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_now timestamptz := now();
  v_prev_status text;
  v_sub_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.current_is_super_admin_from_auth_uid() THEN
    RAISE EXCEPTION 'SuperAdmin privileges required';
  END IF;

  IF p_status NOT IN ('trial', 'active', 'past_due', 'suspended', 'cancelled') THEN
    RAISE EXCEPTION 'Invalid tenant status: %', p_status;
  END IF;

  SELECT t.status::text INTO v_prev_status
    FROM public.tenants t
   WHERE t.id = p_tenant_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant % not found', p_tenant_id;
  END IF;

  UPDATE public.tenants
     SET status = p_status::public.tenant_status,
         updated_at = v_now
   WHERE id = p_tenant_id;

  v_sub_status := CASE p_status
    WHEN 'trial' THEN 'trialing'
    WHEN 'active' THEN 'active'
    WHEN 'past_due' THEN 'past_due'
    WHEN 'suspended' THEN 'past_due'
    WHEN 'cancelled' THEN 'cancelled'
  END;

  UPDATE public.subscriptions
     SET status = v_sub_status,
         canceled_at = CASE WHEN v_sub_status = 'cancelled' THEN COALESCE(canceled_at, v_now) ELSE NULL END,
         updated_at = v_now
   WHERE tenant_id = p_tenant_id
     AND status IN ('trialing', 'active', 'past_due');

  INSERT INTO public.audit_logs (table_name, record_id, action, old_data, new_data, changed_by, tenant_id)
  VALUES (
    'tenants',
    p_tenant_id::text,
    'SUPERADMIN_STATUS_UPDATE',
    jsonb_build_object('status', v_prev_status),
    jsonb_build_object('status', p_status, 'reason', p_reason),
    auth.uid(),
    p_tenant_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'tenant_id', p_tenant_id,
    'previous_status', v_prev_status,
    'status', p_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.superadmin_update_tenant_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.superadmin_update_tenant_status(uuid, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
