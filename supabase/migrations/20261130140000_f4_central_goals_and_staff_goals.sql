-- ============================================================================
-- SMG BARBER — Frente 4 (Item 4): Central de Metas (Empresa + Equipe)
-- Migration local criada sem aplicação remota (HARD GATE DE BANCO).
-- ============================================================================

-- 1. Extensão retrocompatível de public.tenant_goals
ALTER TABLE public.tenant_goals
  ADD COLUMN IF NOT EXISTS avg_ticket_goal NUMERIC(12,2) NULL CHECK (avg_ticket_goal IS NULL OR avg_ticket_goal >= 0),
  ADD COLUMN IF NOT EXISTS weekly_appointments_goal INTEGER NULL CHECK (weekly_appointments_goal IS NULL OR weekly_appointments_goal >= 0);

-- 2. Tabela public.staff_goals (Metas individuais por profissional produtivo)
CREATE TABLE IF NOT EXISTS public.staff_goals (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  staff_id            UUID NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  period_type         TEXT NOT NULL DEFAULT 'monthly' CHECK (period_type IN ('weekly', 'monthly')),
  revenue_goal        NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (revenue_goal >= 0),
  appointments_goal   INTEGER NOT NULL DEFAULT 0 CHECK (appointments_goal >= 0),
  product_sales_goal  NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (product_sales_goal >= 0),
  avg_ticket_goal     NUMERIC(12,2) NULL CHECK (avg_ticket_goal IS NULL OR avg_ticket_goal >= 0),
  active              BOOLEAN NOT NULL DEFAULT true,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT staff_goals_tenant_staff_period_unique UNIQUE (tenant_id, staff_id, period_type)
);

CREATE INDEX IF NOT EXISTS staff_goals_tenant_period_idx
  ON public.staff_goals (tenant_id, period_type);

CREATE INDEX IF NOT EXISTS staff_goals_staff_idx
  ON public.staff_goals (staff_id);

DROP TRIGGER IF EXISTS set_updated_at ON public.staff_goals;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.staff_goals
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- 3. RLS v2 em public.staff_goals
ALTER TABLE public.staff_goals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_goals_select ON public.staff_goals;
CREATE POLICY staff_goals_select ON public.staff_goals
  FOR SELECT
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND (
        EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.tenant_id = staff_goals.tenant_id
            AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
        )
        OR EXISTS (
          SELECT 1 FROM public.staff s
          WHERE s.id = staff_goals.staff_id
            AND s.tenant_id = staff_goals.tenant_id
            AND (
              s.id = auth.uid()
              OR (
                NULLIF(btrim(s.email), '') IS NOT NULL
                AND lower(btrim(s.email)) = lower(NULLIF(btrim(COALESCE(auth.jwt() ->> 'email', '')), ''))
              )
            )
        )
      )
    )
  );

DROP POLICY IF EXISTS staff_goals_manage ON public.staff_goals;
CREATE POLICY staff_goals_manage ON public.staff_goals
  FOR ALL
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = staff_goals.tenant_id
          AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
      )
    )
  )
  WITH CHECK (
    (
      public.current_is_super_admin_from_auth_uid()
      OR (
        tenant_id = public.current_tenant_id_from_auth_uid()
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id = auth.uid()
            AND p.tenant_id = staff_goals.tenant_id
            AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
        )
      )
    )
    AND EXISTS (
      SELECT 1 FROM public.staff s
      WHERE s.id = staff_goals.staff_id
        AND s.tenant_id = staff_goals.tenant_id
    )
  );

-- 4. ACL explícita
REVOKE ALL ON TABLE public.staff_goals FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.staff_goals TO authenticated;
