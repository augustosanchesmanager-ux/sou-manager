-- 20261130153000_f5_expense_reconciliation_logs.sql
-- Frente 5: Registro idempotente de conciliação bancária simples em /expenses (OFX/CSV)
-- Rollback: DROP TABLE IF EXISTS public.expense_reconciliation_logs;

BEGIN;

CREATE TABLE IF NOT EXISTS public.expense_reconciliation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    external_key TEXT NOT NULL,
    source_format TEXT NOT NULL CHECK (source_format IN ('ofx', 'csv')),
    posted_at DATE NOT NULL,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
    description TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL CHECK (action IN ('matched_payable', 'created_expense', 'ignored')),
    account_payable_id UUID NULL REFERENCES public.accounts_payable(id) ON DELETE SET NULL,
    transaction_id UUID NULL REFERENCES public.transactions(id) ON DELETE SET NULL,
    reconciled_by UUID NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    reconciled_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_expense_reconciliation_logs_tenant_key UNIQUE (tenant_id, external_key)
);

CREATE INDEX IF NOT EXISTS idx_expense_reconciliation_logs_tenant_date
    ON public.expense_reconciliation_logs (tenant_id, reconciled_at DESC);

ALTER TABLE public.expense_reconciliation_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "expense_reconciliation_logs_manage" ON public.expense_reconciliation_logs;
CREATE POLICY "expense_reconciliation_logs_manage"
    ON public.expense_reconciliation_logs
    FOR ALL
    USING (
        (
            tenant_id = public.current_tenant_id_from_auth_uid()
            AND EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = expense_reconciliation_logs.tenant_id
                  AND lower(COALESCE(p.role, '')) IN ('owner', 'admin', 'manager', 'gerente', 'superadmin', 'super admin')
            )
        )
        OR public.current_is_super_admin_from_auth_uid()
    )
    WITH CHECK (
        (
            tenant_id = public.current_tenant_id_from_auth_uid()
            AND EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.tenant_id = expense_reconciliation_logs.tenant_id
                  AND lower(COALESCE(p.role, '')) IN ('owner', 'admin', 'manager', 'gerente', 'superadmin', 'super admin')
            )
        )
        OR public.current_is_super_admin_from_auth_uid()
    );

REVOKE ALL ON TABLE public.expense_reconciliation_logs FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expense_reconciliation_logs TO authenticated;

COMMIT;
