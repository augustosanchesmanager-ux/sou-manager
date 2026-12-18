BEGIN;

-- ============================================================================
-- Issue #510 (P0 · Segurança): RLS & Anon Table Grants Hardening
-- ============================================================================
-- 1. Adiciona RPC mínima SECURITY DEFINER `public.resolve_public_tenant`
--    para fluxos públicos (totem cliente / redirecionamento) resolverem apenas
--    (id, name, slug) sem SELECT direto na tabela base `public.tenants`.
-- 2. Fecha `public.otp_requests` contra leitura/escrita direta de clientes
--    (`otp_requests` é manipulado exclusivamente pela Edge Function `portal-auth`
--    via `service_role`).
-- 3. Remove SELECT anônimo direto e revoga grants de `PUBLIC`/`anon` em
--    `public.tenants`, `public.tenant_settings` e `public.schedule_blocks`.
-- 4. Remove policies legadas de `public.appointments` baseadas apenas em
--    `auth.uid() = user_id` e policy legada `customer_plans_tenant_access`.
-- 5. Restringe `public.extension_reviews` (`extension_reviews_select_policy`)
--    apenas a usuários autenticados e revoga grants de `PUBLIC`/`anon`.
-- ============================================================================

-- 1. RPC mínima para resolução pública de tenant ativo/trial
CREATE OR REPLACE FUNCTION public.resolve_public_tenant(p_identifier TEXT)
RETURNS TABLE (
  id UUID,
  name TEXT,
  slug TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = 'public', 'extensions'
AS $$
DECLARE
  v_clean TEXT := btrim(COALESCE(p_identifier, ''));
BEGIN
  IF v_clean = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT t.id, t.name, t.slug
    FROM public.tenants t
   WHERE t.status IN ('active'::public.tenant_status, 'trial'::public.tenant_status)
     AND (
       lower(t.slug) = lower(v_clean)
       OR t.id::text = v_clean
     )
   LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_public_tenant(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_public_tenant(TEXT) TO anon, authenticated;

-- 2. public.otp_requests — bloquear acesso direto de anon/authenticated/PUBLIC
ALTER TABLE public.otp_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can insert OTP requests" ON public.otp_requests;
DROP POLICY IF EXISTS "Public can update open OTP requests" ON public.otp_requests;
DROP POLICY IF EXISTS "Tenants can view their otp_requests" ON public.otp_requests;

REVOKE ALL ON TABLE public.otp_requests FROM PUBLIC, anon, authenticated;

-- 3. public.tenants — remover SELECT anônimo direto
DROP POLICY IF EXISTS "anon_select_active_tenants" ON public.tenants;
REVOKE ALL ON TABLE public.tenants FROM PUBLIC, anon;

-- Atualiza policy anônima de `public.services` para não depender de SELECT direto
-- em `public.tenants` sob a role `anon`.
DROP POLICY IF EXISTS "anon_select_services_active_tenant" ON public.services;
CREATE POLICY "anon_select_services_active_tenant" ON public.services
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1
        FROM public.resolve_public_tenant(services.tenant_id::text)
    )
  );

-- 4. public.tenant_settings — remover SELECT anônimo direto e restringir policies
DROP POLICY IF EXISTS "tenant_settings_select_anon_public_booking" ON public.tenant_settings;
REVOKE ALL ON TABLE public.tenant_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_settings TO authenticated;

DROP POLICY IF EXISTS "tenant_settings_isolation" ON public.tenant_settings;
CREATE POLICY "tenant_settings_isolation" ON public.tenant_settings
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id_from_auth_uid())
  WITH CHECK (tenant_id = public.current_tenant_id_from_auth_uid());

DROP POLICY IF EXISTS "tenant_settings_superadmin_bypass" ON public.tenant_settings;
CREATE POLICY "tenant_settings_superadmin_bypass" ON public.tenant_settings
  FOR ALL TO authenticated
  USING (public.current_is_super_admin_from_auth_uid())
  WITH CHECK (public.current_is_super_admin_from_auth_uid());

-- 5. public.schedule_blocks — remover SELECT anônimo direto
DROP POLICY IF EXISTS public_select_schedule_blocks ON public.schedule_blocks;
REVOKE ALL ON TABLE public.schedule_blocks FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.schedule_blocks TO authenticated;

-- 6. public.appointments — remover policies legadas por user_id e grants de anon/PUBLIC
DROP POLICY IF EXISTS "Users can view own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can insert own appointments" ON public.appointments;
DROP POLICY IF EXISTS "Users can update own appointments" ON public.appointments;
REVOKE ALL ON TABLE public.appointments FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.appointments TO authenticated;

-- 7. public.customer_plans — remover policy legada current_setting e grants de anon/PUBLIC
DROP POLICY IF EXISTS customer_plans_tenant_access ON public.customer_plans;
REVOKE ALL ON TABLE public.customer_plans FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_plans TO authenticated;

-- 8. public.extension_reviews — restringir SELECT a usuários autenticados
REVOKE ALL ON TABLE public.extension_reviews FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.extension_reviews TO authenticated;

DROP POLICY IF EXISTS extension_reviews_select_policy ON public.extension_reviews;
CREATE POLICY extension_reviews_select_policy ON public.extension_reviews
  FOR SELECT TO authenticated
  USING (true);

NOTIFY pgrst, 'reload schema';

COMMIT;
