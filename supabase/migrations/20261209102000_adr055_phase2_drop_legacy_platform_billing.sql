BEGIN;

-- ============================================================================
-- ADR-055 Fase 2 — Descomissionamento Definitivo do Stack B Legado (platform_*)
--   Aprovado pelo PO (Augusto, 2026-12-09) após auditoria read-only em PROD:
--     - platform_subscriptions = 0 rows
--     - platform_invoices = 0 rows
--     - platform_plans = 3 rows estáticas (substituídas por public.plans)
--     - Zero consumidores em páginas, hooks ou componentes.
--   Stack A (public.plans, subscriptions, invoices, billing_events, payment_attempts)
--   permanece intacto como Fonte Única de Verdade.
-- ============================================================================

DROP FUNCTION IF EXISTS public.settle_platform_invoice(UUID, TEXT);
DROP FUNCTION IF EXISTS public.get_saas_executive_metrics();

DROP TABLE IF EXISTS public.platform_invoices CASCADE;
DROP TABLE IF EXISTS public.platform_subscriptions CASCADE;
DROP TABLE IF EXISTS public.platform_plans CASCADE;

NOTIFY pgrst, 'reload schema';

COMMIT;
