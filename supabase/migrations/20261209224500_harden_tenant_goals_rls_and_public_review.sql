-- =============================================================================
-- [SMG][AUD-ONDA2-FRENTE-G] Hardening RLS em public.tenant_goals
--
-- Problema:
--   A migration original `20260428010000_create_tenant_goals_table.sql`
--   restringia INSERT/UPDATE/DELETE em `public.tenant_goals` apenas por
--   `tenant_id = current_tenant_id_from_auth_uid()`, permitindo que perfis
--   operacionais (`barber`, `receptionist`) sobrescrevessem ou apagassem metas
--   da unidade diretamente via API Supabase.
--
-- Correção:
--   - Mantém `tenant_goals_select` para leitura da equipe autenticada do tenant.
--   - Restringe `INSERT`, `UPDATE` e `DELETE` a `super_admin` ou perfis de
--     gestão (`owner`, `admin`, `manager`, `gerente`) no mesmo padrão de
--     `public.staff_goals` (`20261130140000_f4_central_goals_and_staff_goals.sql`).
-- =============================================================================

DROP POLICY IF EXISTS tenant_goals_insert ON public.tenant_goals;
CREATE POLICY tenant_goals_insert ON public.tenant_goals
  FOR INSERT
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = tenant_goals.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  );

DROP POLICY IF EXISTS tenant_goals_update ON public.tenant_goals;
CREATE POLICY tenant_goals_update ON public.tenant_goals
  FOR UPDATE
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = tenant_goals.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  )
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = tenant_goals.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  );

DROP POLICY IF EXISTS tenant_goals_delete ON public.tenant_goals;
CREATE POLICY tenant_goals_delete ON public.tenant_goals
  FOR DELETE
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = tenant_goals.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  );

REVOKE ALL ON TABLE public.tenant_goals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tenant_goals TO authenticated;
