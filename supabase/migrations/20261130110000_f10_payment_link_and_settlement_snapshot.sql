-- ============================================================================
-- SMG BARBER — Frente 3 (Item 1): Suporte a Link de Pagamento e Snapshot D+N
-- Migration local criada sem aplicação remota (HARD GATE DE BANCO).
-- ============================================================================

-- 1. Ampliar CHECK constraint de payment_terminal_rates.method para incluir 'payment_link'
DO $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  SELECT conname
  INTO v_constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.payment_terminal_rates'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%method%';

  IF v_constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.payment_terminal_rates DROP CONSTRAINT %I', v_constraint_name);
  END IF;

  ALTER TABLE public.payment_terminal_rates
    ADD CONSTRAINT payment_terminal_rates_method_check
    CHECK (method IN ('debit', 'credit_sight', 'credit_installment', 'pix', 'payment_link'));
END $$;

-- 2. Colunas complementares de snapshot imutável em comanda_payments (retrocompatíveis)
ALTER TABLE public.comanda_payments
  ADD COLUMN IF NOT EXISTS settlement_days INTEGER NULL CHECK (settlement_days IS NULL OR (settlement_days >= 0 AND settlement_days <= 365)),
  ADD COLUMN IF NOT EXISTS payment_channel TEXT NULL;
