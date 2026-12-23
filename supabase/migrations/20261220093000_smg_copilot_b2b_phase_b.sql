-- ==============================================================================
-- MIGRATION: SMG Copilot B2B via n8n — Fase B (Config, Hardening RLS, Outbox PULL & RPCs)
-- Data: 2026-12-20
-- Decisões PO (STOP GATE 2):
--   1. Reaproveita public.daily_summary_settings e public.summary_dispatch_logs (colunas aditivas)
--      e endurece RLS (escrita restrita a owner/manager ativos; logs SELECT-only para clientes).
--   2. Cria public.b2b_alert_dispatch_logs com UNIQUE(tenant_id, idempotency_key) para padrão
--      PULL/OUTBOX (zero webhook push entrando no smgserveracer) com claim/ack atômico (TTL 2 min).
--   3. 4 eventos V1 em realtime: comanda_cancelled, cash_closing_completed,
--      subscription_overdue (dedupe ciclo/dia + janela silenciosa 22:00-08:00 America/Sao_Paulo),
--      high_discount_applied (limiar configurável por tenant).
--   4. Turnos default: 07:30 (morning) e 22:00 (evening) em America/Sao_Paulo, com trava
--      anti-resumo noturno zerado (0 atendimentos e R$ 0).
--   5. Paridade financeira estrita D-EST-01 com public.get_dashboard_kpis.
--   6. ACL fail-closed: todas as RPCs B2B restritas exclusivamente a service_role.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Evolução aditiva de public.daily_summary_settings + Hardening RLS
-- ------------------------------------------------------------------------------
ALTER TABLE public.daily_summary_settings
  ADD COLUMN IF NOT EXISTS b2b_whatsapp_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS manager_whatsapp_phone TEXT,
  ADD COLUMN IF NOT EXISTS realtime_alerts_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS realtime_alert_events TEXT[] NOT NULL DEFAULT ARRAY[
    'comanda_cancelled',
    'cash_closing_completed',
    'subscription_overdue',
    'high_discount_applied'
  ],
  ADD COLUMN IF NOT EXISTS high_discount_threshold_pct NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
  ADD COLUMN IF NOT EXISTS high_discount_threshold_amount NUMERIC(12, 2) NOT NULL DEFAULT 30.00,
  ADD COLUMN IF NOT EXISTS skip_empty_evening_summary BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE public.daily_summary_settings
  ALTER COLUMN evening_time SET DEFAULT '22:00:00';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.daily_summary_settings'::regclass
      AND conname = 'chk_daily_summary_high_discount_pct'
  ) THEN
    ALTER TABLE public.daily_summary_settings
      ADD CONSTRAINT chk_daily_summary_high_discount_pct
      CHECK (high_discount_threshold_pct > 0 AND high_discount_threshold_pct <= 100);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.daily_summary_settings'::regclass
      AND conname = 'chk_daily_summary_high_discount_amount'
  ) THEN
    ALTER TABLE public.daily_summary_settings
      ADD CONSTRAINT chk_daily_summary_high_discount_amount
      CHECK (high_discount_threshold_amount >= 0);
  END IF;
END $$;

ALTER TABLE public.daily_summary_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS daily_summary_settings_tenant_all ON public.daily_summary_settings;
DROP POLICY IF EXISTS daily_summary_settings_manager_select ON public.daily_summary_settings;
DROP POLICY IF EXISTS daily_summary_settings_manager_insert ON public.daily_summary_settings;
DROP POLICY IF EXISTS daily_summary_settings_manager_update ON public.daily_summary_settings;
DROP POLICY IF EXISTS daily_summary_settings_manager_delete ON public.daily_summary_settings;

CREATE POLICY daily_summary_settings_manager_select
  ON public.daily_summary_settings
  FOR SELECT
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = daily_summary_settings.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

CREATE POLICY daily_summary_settings_manager_insert
  ON public.daily_summary_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = daily_summary_settings.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

CREATE POLICY daily_summary_settings_manager_update
  ON public.daily_summary_settings
  FOR UPDATE
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = daily_summary_settings.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  )
  WITH CHECK (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = daily_summary_settings.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

CREATE POLICY daily_summary_settings_manager_delete
  ON public.daily_summary_settings
  FOR DELETE
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = daily_summary_settings.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 2. Evolução aditiva de public.summary_dispatch_logs + Hardening RLS (SELECT-only)
-- ------------------------------------------------------------------------------
ALTER TABLE public.summary_dispatch_logs
  ADD COLUMN IF NOT EXISTS recipient_phone TEXT,
  ADD COLUMN IF NOT EXISTS provider_message_id TEXT,
  ADD COLUMN IF NOT EXISTS error_message TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'n8n_b2b';

ALTER TABLE public.summary_dispatch_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS summary_dispatch_logs_tenant_all ON public.summary_dispatch_logs;
DROP POLICY IF EXISTS summary_dispatch_logs_manager_select ON public.summary_dispatch_logs;

CREATE POLICY summary_dispatch_logs_manager_select
  ON public.summary_dispatch_logs
  FOR SELECT
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = summary_dispatch_logs.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 3. Tabela public.b2b_alert_dispatch_logs (PULL/OUTBOX + Idempotência Estrita)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.b2b_alert_dispatch_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  event_type          TEXT NOT NULL CHECK (
    event_type IN (
      'comanda_cancelled',
      'cash_closing_completed',
      'subscription_overdue',
      'high_discount_applied'
    )
  ),
  source_entity_id    UUID NOT NULL,
  idempotency_key     TEXT NOT NULL,
  recipient_phone     TEXT NOT NULL,
  status              TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'PROCESSING', 'SENT', 'SKIPPED_DUPLICATE', 'FAILED')
  ),
  payload             JSONB NOT NULL DEFAULT '{}'::jsonb,
  provider_message_id TEXT,
  error_message       TEXT,
  attempts            INTEGER NOT NULL DEFAULT 0,
  available_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_at           TIMESTAMPTZ,
  dispatched_at       TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_b2b_alert_dispatch_logs_idempotency UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_b2b_alert_dispatch_logs_pull
  ON public.b2b_alert_dispatch_logs (status, available_at)
  WHERE status IN ('PENDING', 'PROCESSING');

CREATE INDEX IF NOT EXISTS idx_b2b_alert_dispatch_logs_tenant_created
  ON public.b2b_alert_dispatch_logs (tenant_id, created_at DESC);

ALTER TABLE public.b2b_alert_dispatch_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS b2b_alert_dispatch_logs_manager_select ON public.b2b_alert_dispatch_logs;

CREATE POLICY b2b_alert_dispatch_logs_manager_select
  ON public.b2b_alert_dispatch_logs
  FOR SELECT
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_tenant_id_from_auth_uid()
      AND EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.tenant_id = b2b_alert_dispatch_logs.tenant_id
          AND p.status = 'active'
          AND lower(btrim(coalesce(p.role, ''))) IN ('owner', 'manager', 'admin', 'gerente')
      )
    )
  );

-- ------------------------------------------------------------------------------
-- 4. Helper de Janela Silenciosa Noturna (22:00-08:00 no fuso do tenant)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_b2b_quiet_hours_release_at(
  p_now TIMESTAMPTZ DEFAULT now(),
  p_timezone TEXT DEFAULT 'America/Sao_Paulo'
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_tz         TEXT := COALESCE(NULLIF(btrim(p_timezone), ''), 'America/Sao_Paulo');
  v_local_ts   TIMESTAMP;
  v_local_time TIME;
  v_local_date DATE;
BEGIN
  v_local_ts := p_now AT TIME ZONE v_tz;
  v_local_time := v_local_ts::TIME;
  v_local_date := v_local_ts::DATE;

  IF v_local_time >= TIME '22:00:00' THEN
    RETURN ((v_local_date + 1) + TIME '08:00:00') AT TIME ZONE v_tz;
  ELSIF v_local_time < TIME '08:00:00' THEN
    RETURN (v_local_date + TIME '08:00:00') AT TIME ZONE v_tz;
  END IF;

  RETURN p_now;
END;
$$;

REVOKE ALL ON FUNCTION public.compute_b2b_quiet_hours_release_at(TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compute_b2b_quiet_hours_release_at(TIMESTAMPTZ, TEXT) TO service_role;

-- ------------------------------------------------------------------------------
-- 5. Triggers determinísticos de enfileiramento PULL/OUTBOX (zero push HTTP)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_fn_enqueue_b2b_comanda_alerts()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg            RECORD;
  v_phone          TEXT;
  v_total_discount NUMERIC;
  v_subtotal       NUMERIC;
  v_discount_pct   NUMERIC;
  v_client_name    TEXT;
  v_staff_name     TEXT;
BEGIN
  IF NEW.tenant_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT
    dss.b2b_whatsapp_enabled,
    dss.realtime_alerts_enabled,
    dss.realtime_alert_events,
    dss.manager_whatsapp_phone,
    dss.high_discount_threshold_pct,
    dss.high_discount_threshold_amount,
    t.status AS tenant_status
  INTO v_cfg
  FROM public.daily_summary_settings dss
  JOIN public.tenants t ON t.id = dss.tenant_id
  WHERE dss.tenant_id = NEW.tenant_id
  LIMIT 1;

  IF NOT FOUND
     OR v_cfg.tenant_status::TEXT <> 'active'
     OR NOT COALESCE(v_cfg.b2b_whatsapp_enabled, false)
     OR NOT COALESCE(v_cfg.realtime_alerts_enabled, false)
  THEN
    RETURN NEW;
  END IF;

  v_phone := regexp_replace(COALESCE(v_cfg.manager_whatsapp_phone, ''), '\D', '', 'g');
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN
    RETURN NEW;
  END IF;

  -- Evento 1: comanda_cancelled
  IF NEW.status = 'cancelled'
     AND COALESCE(OLD.status, '') <> 'cancelled'
     AND 'comanda_cancelled' = ANY(COALESCE(v_cfg.realtime_alert_events, ARRAY[]::TEXT[]))
  THEN
    SELECT c.name INTO v_client_name FROM public.clients c WHERE c.id = NEW.client_id LIMIT 1;
    SELECT s.name INTO v_staff_name FROM public.staff s WHERE s.id = NEW.staff_id LIMIT 1;

    INSERT INTO public.b2b_alert_dispatch_logs (
      tenant_id,
      event_type,
      source_entity_id,
      idempotency_key,
      recipient_phone,
      status,
      payload,
      available_at
    )
    VALUES (
      NEW.tenant_id,
      'comanda_cancelled',
      NEW.id,
      'b2b_alert:' || NEW.tenant_id::TEXT || ':comanda_cancelled:' || NEW.id::TEXT,
      v_phone,
      'PENDING',
      jsonb_build_object(
        'comanda_id', NEW.id,
        'total', COALESCE(NEW.total, 0),
        'client_name', COALESCE(v_client_name, 'Cliente não informado'),
        'staff_name', COALESCE(v_staff_name, 'Equipe'),
        'cancellation_type', NEW.cancellation_type,
        'closure_note', NEW.closure_note,
        'cancelled_at', COALESCE(NEW.cancelled_at, now())
      ),
      now()
    )
    ON CONFLICT (tenant_id, idempotency_key) DO NOTHING;
  END IF;

  -- Evento 2: high_discount_applied (limiar configurável por tenant)
  IF NEW.status IN ('paid', 'closed')
     AND COALESCE(OLD.status, '') NOT IN ('paid', 'closed')
     AND 'high_discount_applied' = ANY(COALESCE(v_cfg.realtime_alert_events, ARRAY[]::TEXT[]))
  THEN
    v_total_discount := COALESCE(NEW.discount, 0) + COALESCE(NEW.voucher_discount, 0);
    v_subtotal := GREATEST(COALESCE(NEW.subtotal, COALESCE(NEW.total, 0) + v_total_discount), 0);
    v_discount_pct := CASE
      WHEN v_subtotal > 0 THEN ROUND((v_total_discount / v_subtotal) * 100.0, 2)
      ELSE 0
    END;

    IF v_total_discount > 0
       AND (
         v_total_discount >= COALESCE(v_cfg.high_discount_threshold_amount, 30.00)
         OR v_discount_pct >= COALESCE(v_cfg.high_discount_threshold_pct, 20.00)
       )
    THEN
      SELECT c.name INTO v_client_name FROM public.clients c WHERE c.id = NEW.client_id LIMIT 1;
      SELECT s.name INTO v_staff_name FROM public.staff s WHERE s.id = NEW.staff_id LIMIT 1;

      INSERT INTO public.b2b_alert_dispatch_logs (
        tenant_id,
        event_type,
        source_entity_id,
        idempotency_key,
        recipient_phone,
        status,
        payload,
        available_at
      )
      VALUES (
        NEW.tenant_id,
        'high_discount_applied',
        NEW.id,
        'b2b_alert:' || NEW.tenant_id::TEXT || ':high_discount_applied:' || NEW.id::TEXT,
        v_phone,
        'PENDING',
        jsonb_build_object(
          'comanda_id', NEW.id,
          'subtotal', v_subtotal,
          'total', COALESCE(NEW.total, 0),
          'discount_amount', v_total_discount,
          'discount_pct', v_discount_pct,
          'voucher_code', NEW.voucher_code,
          'discount_bearer', NEW.discount_bearer,
          'client_name', COALESCE(v_client_name, 'Cliente não informado'),
          'staff_name', COALESCE(v_staff_name, 'Equipe'),
          'closed_at', COALESCE(NEW.closed_at, NEW.settled_at, now())
        ),
        now()
      )
      ON CONFLICT (tenant_id, idempotency_key) DO NOTHING;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_b2b_enqueue_comanda_alerts ON public.comandas;
CREATE TRIGGER trg_b2b_enqueue_comanda_alerts
  AFTER UPDATE ON public.comandas
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_enqueue_b2b_comanda_alerts();

CREATE OR REPLACE FUNCTION public.trg_fn_enqueue_b2b_cash_closing_alert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cfg   RECORD;
  v_phone TEXT;
BEGIN
  IF NEW.status NOT IN ('confirmed', 'completed', 'closed') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND COALESCE(OLD.status, '') IN ('confirmed', 'completed', 'closed') THEN
    RETURN NEW;
  END IF;

  SELECT
    dss.b2b_whatsapp_enabled,
    dss.realtime_alerts_enabled,
    dss.realtime_alert_events,
    dss.manager_whatsapp_phone,
    t.status AS tenant_status
  INTO v_cfg
  FROM public.daily_summary_settings dss
  JOIN public.tenants t ON t.id = dss.tenant_id
  WHERE dss.tenant_id = NEW.tenant_id
  LIMIT 1;

  IF NOT FOUND
     OR v_cfg.tenant_status::TEXT <> 'active'
     OR NOT COALESCE(v_cfg.b2b_whatsapp_enabled, false)
     OR NOT COALESCE(v_cfg.realtime_alerts_enabled, false)
     OR NOT ('cash_closing_completed' = ANY(COALESCE(v_cfg.realtime_alert_events, ARRAY[]::TEXT[])))
  THEN
    RETURN NEW;
  END IF;

  v_phone := regexp_replace(COALESCE(v_cfg.manager_whatsapp_phone, ''), '\D', '', 'g');
  IF length(v_phone) < 10 OR length(v_phone) > 15 THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.b2b_alert_dispatch_logs (
    tenant_id,
    event_type,
    source_entity_id,
    idempotency_key,
    recipient_phone,
    status,
    payload,
    available_at
  )
  VALUES (
    NEW.tenant_id,
    'cash_closing_completed',
    NEW.id,
    'b2b_alert:' || NEW.tenant_id::TEXT || ':cash_closing_completed:' || NEW.id::TEXT,
    v_phone,
    'PENDING',
    jsonb_build_object(
      'cash_closing_id', NEW.id,
      'business_date', NEW.business_date,
      'expected_income', NEW.expected_income,
      'expected_expense', NEW.expected_expense,
      'expected_balance', NEW.expected_balance,
      'total_counted', NEW.total_counted,
      'total_difference', NEW.total_difference,
      'appointments_completed_count', NEW.appointments_completed_count,
      'confirmed_at', COALESCE(NEW.confirmed_at, now())
    ),
    now()
  )
  ON CONFLICT (tenant_id, idempotency_key) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_b2b_enqueue_cash_closing_alert ON public.cash_closings;
CREATE TRIGGER trg_b2b_enqueue_cash_closing_alert
  AFTER INSERT OR UPDATE ON public.cash_closings
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_fn_enqueue_b2b_cash_closing_alert();

-- ------------------------------------------------------------------------------
-- 6. Sincronização de subscription_overdue (dedupe ciclo/dia + janela silenciosa 22h-08h)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_overdue_subscription_b2b_alerts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inserted INTEGER := 0;
BEGIN
  WITH eligible_overdue AS (
    SELECT
      r.id AS receivable_id,
      r.tenant_id,
      r.subscription_id,
      r.due_date,
      r.amount,
      COALESCE(c.name, 'Assinante') AS client_name,
      COALESCE(cp.name, 'Clube dos Chefes') AS plan_name,
      regexp_replace(COALESCE(dss.manager_whatsapp_phone, ''), '\D', '', 'g') AS clean_phone,
      COALESCE(NULLIF(btrim(dss.timezone), ''), NULLIF(btrim(ts.timezone), ''), 'America/Sao_Paulo') AS tz,
      (now() AT TIME ZONE COALESCE(NULLIF(btrim(dss.timezone), ''), NULLIF(btrim(ts.timezone), ''), 'America/Sao_Paulo'))::DATE AS local_today
    FROM public.customer_subscription_receivables r
    JOIN public.daily_summary_settings dss ON dss.tenant_id = r.tenant_id
    JOIN public.tenants t ON t.id = r.tenant_id
    LEFT JOIN public.tenant_settings ts ON ts.tenant_id = r.tenant_id
    LEFT JOIN public.clients c ON c.id = r.customer_id
    LEFT JOIN public.customer_plans cp ON cp.id = r.plan_id
    WHERE t.status::TEXT = 'active'
      AND dss.b2b_whatsapp_enabled = true
      AND dss.realtime_alerts_enabled = true
      AND 'subscription_overdue' = ANY(COALESCE(dss.realtime_alert_events, ARRAY[]::TEXT[]))
      AND r.status IN ('pending', 'overdue')
      AND r.due_date < (now() AT TIME ZONE COALESCE(NULLIF(btrim(dss.timezone), ''), NULLIF(btrim(ts.timezone), ''), 'America/Sao_Paulo'))::DATE
  ),
  inserted_rows AS (
    INSERT INTO public.b2b_alert_dispatch_logs (
      tenant_id,
      event_type,
      source_entity_id,
      idempotency_key,
      recipient_phone,
      status,
      payload,
      available_at
    )
    SELECT
      eo.tenant_id,
      'subscription_overdue',
      eo.receivable_id,
      'b2b_alert:' || eo.tenant_id::TEXT || ':subscription_overdue:' || eo.receivable_id::TEXT || ':' || to_char(eo.local_today, 'YYYY-MM-DD'),
      eo.clean_phone,
      'PENDING',
      jsonb_build_object(
        'receivable_id', eo.receivable_id,
        'subscription_id', eo.subscription_id,
        'client_name', eo.client_name,
        'plan_name', eo.plan_name,
        'due_date', eo.due_date,
        'amount', eo.amount,
        'days_overdue', GREATEST(1, (eo.local_today - eo.due_date))
      ),
      public.compute_b2b_quiet_hours_release_at(now(), eo.tz)
    FROM eligible_overdue eo
    WHERE length(eo.clean_phone) BETWEEN 10 AND 15
    ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
    RETURNING id
  )
  SELECT count(*) INTO v_inserted FROM inserted_rows;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_overdue_subscription_b2b_alerts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_overdue_subscription_b2b_alerts() TO service_role;

-- ------------------------------------------------------------------------------
-- 7. RPC Multi-Tenant: public.get_daily_whatsapp_summaries (Paridade D-EST-01)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_daily_whatsapp_summaries(
  p_target_date DATE DEFAULT NULL,
  p_shift TEXT DEFAULT 'evening',
  p_ignore_schedule BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shift               TEXT := lower(btrim(COALESCE(p_shift, 'evening')));
  v_tenant              RECORD;
  v_tz                  TEXT;
  v_local_now           TIMESTAMP;
  v_target_date         DATE;
  v_start               TIMESTAMPTZ;
  v_end                 TIMESTAMPTZ;
  v_clean_phone         TEXT;
  v_idempotency_key     TEXT;

  -- Financeiro (Paridade exata D-EST-01 com public.get_dashboard_kpis)
  v_gross_income        NUMERIC := 0;
  v_reversals           NUMERIC := 0;
  v_net_revenue         NUMERIC := 0;
  v_expenses_paid       NUMERIC := 0;
  v_net_result          NUMERIC := 0;
  v_ticket_denom        BIGINT := 0;
  v_avg_ticket          NUMERIC := 0;
  v_open_comandas_cnt   BIGINT := 0;
  v_open_comandas_total NUMERIC := 0;
  v_card_fees_total     NUMERIC := 0;

  -- Breakdown de pagamentos
  v_pix_total           NUMERIC := 0;
  v_card_credit_total   NUMERIC := 0;
  v_card_debit_total    NUMERIC := 0;
  v_cash_total          NUMERIC := 0;
  v_other_total         NUMERIC := 0;

  -- Operações / Agenda (start_time, hidden_from_schedule = false)
  v_appt_total          BIGINT := 0;
  v_appt_completed      BIGINT := 0;
  v_appt_pending        BIGINT := 0;
  v_appt_cancelled      BIGINT := 0;
  v_appt_no_show        BIGINT := 0;
  v_first_appt_time     TEXT;
  v_last_appt_time      TEXT;

  -- Comissões (ADR-001 — comissão teórica)
  v_commissions_total   NUMERIC := 0;

  -- Clube dos Chefes
  v_club_active_subs    BIGINT := 0;
  v_club_appts_today    BIGINT := 0;
  v_club_paid_today     NUMERIC := 0;
  v_club_overdue_cnt    BIGINT := 0;
  v_club_overdue_total  NUMERIC := 0;

  v_items               JSONB := '[]'::jsonb;
  v_skipped_empty       INTEGER := 0;
BEGIN
  IF v_shift NOT IN ('morning', 'evening') THEN
    RAISE EXCEPTION 'Turno invalido para resumo B2B: % (use morning ou evening)', p_shift;
  END IF;

  FOR v_tenant IN
    SELECT
      t.id AS tenant_id,
      t.name AS tenant_name,
      dss.morning_enabled,
      dss.morning_time,
      dss.evening_enabled,
      dss.evening_time,
      dss.manager_whatsapp_phone,
      dss.skip_empty_evening_summary,
      COALESCE(NULLIF(btrim(dss.timezone), ''), NULLIF(btrim(ts.timezone), ''), 'America/Sao_Paulo') AS tz
    FROM public.daily_summary_settings dss
    JOIN public.tenants t ON t.id = dss.tenant_id
    LEFT JOIN public.tenant_settings ts ON ts.tenant_id = t.id
    WHERE t.status::TEXT = 'active'
      AND dss.b2b_whatsapp_enabled = true
      AND (
        (v_shift = 'morning' AND dss.morning_enabled = true)
        OR (v_shift = 'evening' AND dss.evening_enabled = true)
      )
    ORDER BY t.created_at ASC
  LOOP
    v_clean_phone := regexp_replace(COALESCE(v_tenant.manager_whatsapp_phone, ''), '\D', '', 'g');
    IF length(v_clean_phone) < 10 OR length(v_clean_phone) > 15 THEN
      CONTINUE;
    END IF;

    v_tz := v_tenant.tz;
    v_local_now := now() AT TIME ZONE v_tz;
    v_target_date := COALESCE(p_target_date, v_local_now::DATE);

    -- Respeitar horário configurado por tenant quando disparado pelo cron do n8n
    IF NOT COALESCE(p_ignore_schedule, false) AND p_target_date IS NULL THEN
      IF v_shift = 'morning' AND v_local_now::TIME < v_tenant.morning_time THEN
        CONTINUE;
      END IF;
      IF v_shift = 'evening' AND v_local_now::TIME < v_tenant.evening_time THEN
        CONTINUE;
      END IF;
    END IF;

    -- Idempotência na origem: pular tenants que já tiveram envio SENT hoje neste turno/canal
    IF EXISTS (
      SELECT 1
      FROM public.summary_dispatch_logs sdl
      WHERE sdl.tenant_id = v_tenant.tenant_id
        AND sdl.dispatch_date = v_target_date
        AND sdl.shift = v_shift
        AND sdl.channel = 'WHATSAPP'
        AND sdl.status = 'SENT'
    ) THEN
      CONTINUE;
    END IF;

    v_start := (v_target_date::TIMESTAMP) AT TIME ZONE v_tz;
    v_end := v_start + INTERVAL '1 day';
    v_idempotency_key :=
      'b2b_summary:' || v_tenant.tenant_id::TEXT || ':' || to_char(v_target_date, 'YYYY-MM-DD') || ':' || v_shift || ':WHATSAPP';

    -- K1: Receita bruta e reversões (D-EST-01 — data-base = transactions.date do ORIGINAL)
    SELECT COALESCE(SUM(t.amount), 0)
      INTO v_gross_income
      FROM public.transactions t
     WHERE t.tenant_id = v_tenant.tenant_id
       AND t.type = 'income'
       AND COALESCE(t.status, 'paid') = 'paid'
       AND t.date >= v_start AND t.date < v_end;

    SELECT COALESCE(SUM(fr.amount), 0)
      INTO v_reversals
      FROM public.financial_reversals fr
      JOIN public.transactions ot
        ON ot.id = fr.original_transaction_id AND ot.tenant_id = fr.tenant_id
     WHERE fr.tenant_id = v_tenant.tenant_id
       AND ot.date >= v_start AND ot.date < v_end;

    v_net_revenue := v_gross_income - v_reversals;

    -- K2: Despesas pagas (excluindo transações de reversão para evitar dupla contagem)
    SELECT COALESCE(SUM(t.amount), 0)
      INTO v_expenses_paid
      FROM public.transactions t
     WHERE t.tenant_id = v_tenant.tenant_id
       AND t.type = 'expense'
       AND COALESCE(t.status, 'paid') = 'paid'
       AND t.date >= v_start AND t.date < v_end
       AND (t.metadata->>'original_transaction_id') IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.financial_reversals fr
          WHERE fr.reversal_transaction_id = t.id
       );

    -- K3: Resultado líquido
    v_net_result := v_net_revenue - v_expenses_paid;

    -- K4: Ticket médio (mesmo denominador de get_dashboard_kpis)
    SELECT COUNT(*)
      INTO v_ticket_denom
      FROM (
        SELECT t.id
          FROM public.transactions t
          LEFT JOIN (
            SELECT fr.original_transaction_id, COALESCE(SUM(fr.amount), 0) AS reversed
              FROM public.financial_reversals fr
             WHERE fr.tenant_id = v_tenant.tenant_id
             GROUP BY fr.original_transaction_id
          ) rev ON rev.original_transaction_id = t.id
         WHERE t.tenant_id = v_tenant.tenant_id
           AND t.type = 'income'
           AND COALESCE(t.status, 'paid') = 'paid'
           AND t.date >= v_start AND t.date < v_end
           AND COALESCE(t.amount, 0) - COALESCE(rev.reversed, 0) > 0
      ) denom;

    v_avg_ticket := CASE
      WHEN v_ticket_denom > 0 THEN ROUND(v_net_revenue / v_ticket_denom::NUMERIC, 2)
      ELSE 0
    END;

    -- Comandas abertas no dia
    SELECT COUNT(*), COALESCE(SUM(COALESCE(c.total, 0)), 0)
      INTO v_open_comandas_cnt, v_open_comandas_total
      FROM public.comandas c
     WHERE c.tenant_id = v_tenant.tenant_id
       AND c.status = 'open'
       AND COALESCE(c.hidden_from_financial, false) = false
       AND c.created_at >= v_start AND c.created_at < v_end;

    -- Breakdown de pagamentos + taxas de maquininha (comanda_payments não estornados de comandas fechadas no dia)
    SELECT
      COALESCE(SUM(CASE WHEN lower(COALESCE(cp.payment_method, '')) = 'pix' THEN cp.amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN lower(COALESCE(cp.payment_method, '')) IN ('credit', 'credit_card') THEN cp.amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN lower(COALESCE(cp.payment_method, '')) IN ('debit', 'debit_card') THEN cp.amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN lower(COALESCE(cp.payment_method, '')) IN ('cash', 'money', 'dinheiro') THEN cp.amount ELSE 0 END), 0),
      COALESCE(SUM(CASE WHEN lower(COALESCE(cp.payment_method, '')) NOT IN ('pix', 'credit', 'credit_card', 'debit', 'debit_card', 'cash', 'money', 'dinheiro') THEN cp.amount ELSE 0 END), 0),
      COALESCE(SUM(COALESCE(cp.fee_amount, 0)), 0)
      INTO v_pix_total, v_card_credit_total, v_card_debit_total, v_cash_total, v_other_total, v_card_fees_total
      FROM public.comanda_payments cp
      JOIN public.comandas c
        ON c.id = cp.comanda_id AND c.tenant_id = cp.tenant_id
     WHERE cp.tenant_id = v_tenant.tenant_id
       AND cp.reversed_at IS NULL
       AND c.status IN ('paid', 'closed')
       AND COALESCE(c.financial_effect, true) = true
       AND COALESCE(c.hidden_from_financial, false) = false
       AND COALESCE(c.closed_at, c.settled_at, c.created_at) >= v_start
       AND COALESCE(c.closed_at, c.settled_at, c.created_at) < v_end;

    -- Agenda do dia (appointments.start_time, excluindo ocultos)
    SELECT
      COUNT(*),
      COUNT(*) FILTER (WHERE a.status = 'completed'),
      COUNT(*) FILTER (WHERE a.status IN ('pending', 'confirmed', 'scheduled', 'in_progress')),
      COUNT(*) FILTER (WHERE a.status IN ('cancelled', 'canceled')),
      COUNT(*) FILTER (WHERE a.status IN ('no_show', 'no-show')),
      to_char(MIN(a.start_time AT TIME ZONE v_tz) FILTER (WHERE a.status NOT IN ('cancelled', 'canceled')), 'HH24:MI'),
      to_char(MAX(a.start_time AT TIME ZONE v_tz) FILTER (WHERE a.status NOT IN ('cancelled', 'canceled')), 'HH24:MI'),
      COUNT(*) FILTER (WHERE a.subscription_id IS NOT NULL AND a.status NOT IN ('cancelled', 'canceled'))
      INTO
        v_appt_total,
        v_appt_completed,
        v_appt_pending,
        v_appt_cancelled,
        v_appt_no_show,
        v_first_appt_time,
        v_last_appt_time,
        v_club_appts_today
      FROM public.appointments a
     WHERE a.tenant_id = v_tenant.tenant_id
       AND COALESCE(a.hidden_from_schedule, false) = false
       AND a.start_time >= v_start AND a.start_time < v_end;

    -- Trava PO (Decisão 4): não enviar resumo noturno zerado em dias sem expediente/movimento
    IF v_shift = 'evening'
       AND COALESCE(v_tenant.skip_empty_evening_summary, true) = true
       AND v_appt_total = 0
       AND v_gross_income = 0
       AND v_net_revenue = 0
       AND v_expenses_paid = 0
       AND v_open_comandas_cnt = 0
    THEN
      v_skipped_empty := v_skipped_empty + 1;
      CONTINUE;
    END IF;

    -- Comissões teóricas do dia (ADR-001)
    SELECT COALESCE(SUM(cr.commission_value), 0)
      INTO v_commissions_total
      FROM public.commission_records cr
     WHERE cr.tenant_id = v_tenant.tenant_id
       AND cr.affects_commission = true
       AND COALESCE(cr.status, 'active') <> 'cancelled'
       AND cr.created_at >= v_start AND cr.created_at < v_end;

    -- Clube dos Chefes
    SELECT COUNT(*)
      INTO v_club_active_subs
      FROM public.customer_subscriptions cs
     WHERE cs.tenant_id = v_tenant.tenant_id
       AND cs.status = 'active';

    SELECT COALESCE(SUM(r.amount), 0)
      INTO v_club_paid_today
      FROM public.customer_subscription_receivables r
     WHERE r.tenant_id = v_tenant.tenant_id
       AND r.status = 'paid'
       AND r.paid_at >= v_start AND r.paid_at < v_end;

    SELECT COUNT(*), COALESCE(SUM(r.amount), 0)
      INTO v_club_overdue_cnt, v_club_overdue_total
      FROM public.customer_subscription_receivables r
     WHERE r.tenant_id = v_tenant.tenant_id
       AND r.status IN ('pending', 'overdue')
       AND r.due_date < v_target_date;

    v_items := v_items || jsonb_build_array(
      jsonb_build_object(
        'tenant_id', v_tenant.tenant_id,
        'tenant_name', v_tenant.tenant_name,
        'dispatch_date', to_char(v_target_date, 'YYYY-MM-DD'),
        'shift', v_shift,
        'timezone', v_tz,
        'idempotency_key', v_idempotency_key,
        'recipient_phone', v_clean_phone,
        'financial', jsonb_build_object(
          'gross_income', ROUND(v_gross_income, 2),
          'reversals', ROUND(v_reversals, 2),
          'net_revenue', ROUND(v_net_revenue, 2),
          'expenses_paid', ROUND(v_expenses_paid, 2),
          'net_result', ROUND(v_net_result, 2),
          'average_ticket', v_avg_ticket,
          'open_comandas_count', v_open_comandas_cnt,
          'open_comandas_total', ROUND(v_open_comandas_total, 2),
          'card_fees_total', ROUND(v_card_fees_total, 2)
        ),
        'payments_breakdown', jsonb_build_object(
          'pix', ROUND(v_pix_total, 2),
          'card_credit', ROUND(v_card_credit_total, 2),
          'card_debit', ROUND(v_card_debit_total, 2),
          'cash', ROUND(v_cash_total, 2),
          'other', ROUND(v_other_total, 2)
        ),
        'operations', jsonb_build_object(
          'appointments_total', v_appt_total,
          'completed', v_appt_completed,
          'pending_or_confirmed', v_appt_pending,
          'cancelled', v_appt_cancelled,
          'no_show', v_appt_no_show,
          'first_appointment_time', v_first_appt_time,
          'last_appointment_time', v_last_appt_time
        ),
        'commissions', jsonb_build_object(
          'theoretical_total', ROUND(v_commissions_total, 2)
        ),
        'chef_club', jsonb_build_object(
          'active_subscriptions', v_club_active_subs,
          'club_appointments_today', v_club_appts_today,
          'receivables_paid_today', ROUND(v_club_paid_today, 2),
          'overdue_receivables_count', v_club_overdue_cnt,
          'overdue_receivables_total', ROUND(v_club_overdue_total, 2)
        )
      )
    );
  END LOOP;

  RETURN jsonb_build_object(
    'meta', jsonb_build_object(
      'shift', v_shift,
      'generated_at', now(),
      'eligible_count', jsonb_array_length(v_items),
      'skipped_empty_count', v_skipped_empty
    ),
    'tenants', v_items
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_daily_whatsapp_summaries(DATE, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_daily_whatsapp_summaries(DATE, TEXT, BOOLEAN) TO service_role;

-- ------------------------------------------------------------------------------
-- 8. RPC de registro idempotente do resumo diário: record_b2b_summary_dispatch
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_b2b_summary_dispatch(
  p_tenant_id UUID,
  p_dispatch_date DATE,
  p_shift TEXT,
  p_idempotency_key TEXT,
  p_status TEXT,
  p_recipient_phone TEXT DEFAULT NULL,
  p_provider_message_id TEXT DEFAULT NULL,
  p_error_message TEXT DEFAULT NULL,
  p_payload_summary JSONB DEFAULT '{}'::jsonb
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_shift  TEXT := lower(btrim(COALESCE(p_shift, '')));
  v_status TEXT := upper(btrim(COALESCE(p_status, '')));
  v_id     UUID;
BEGIN
  IF v_shift NOT IN ('morning', 'evening') THEN
    RAISE EXCEPTION 'Turno invalido: %', p_shift;
  END IF;
  IF v_status NOT IN ('SENT', 'SKIPPED_DUPLICATE', 'FAILED') THEN
    RAISE EXCEPTION 'Status invalido: %', p_status;
  END IF;

  INSERT INTO public.summary_dispatch_logs (
    tenant_id,
    dispatch_date,
    shift,
    channel,
    idempotency_key,
    status,
    recipient_phone,
    provider_message_id,
    error_message,
    payload_summary,
    source,
    dispatched_at
  )
  VALUES (
    p_tenant_id,
    p_dispatch_date,
    v_shift,
    'WHATSAPP',
    p_idempotency_key,
    v_status,
    p_recipient_phone,
    p_provider_message_id,
    p_error_message,
    COALESCE(p_payload_summary, '{}'::jsonb),
    'n8n_b2b',
    now()
  )
  ON CONFLICT (tenant_id, dispatch_date, shift, channel)
  DO UPDATE SET
    status = CASE
      WHEN public.summary_dispatch_logs.status = 'SENT' THEN 'SENT'
      ELSE EXCLUDED.status
    END,
    provider_message_id = COALESCE(public.summary_dispatch_logs.provider_message_id, EXCLUDED.provider_message_id),
    error_message = CASE
      WHEN EXCLUDED.status = 'SENT' THEN NULL
      ELSE EXCLUDED.error_message
    END,
    dispatched_at = now()
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.record_b2b_summary_dispatch(UUID, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_b2b_summary_dispatch(UUID, DATE, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO service_role;

-- ------------------------------------------------------------------------------
-- 9. RPCs PULL/OUTBOX Atômicas de Alertas Realtime (TTL 2 min + Ack)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_pending_b2b_alerts(
  p_limit INTEGER DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit  INTEGER := LEAST(50, GREATEST(1, COALESCE(p_limit, 20)));
  v_alerts JSONB := '[]'::jsonb;
BEGIN
  -- 1. Enfileirar recebíveis vencidos do Clube dos Chefes (respeitando dedupe e janela 22h-08h)
  PERFORM public.enqueue_overdue_subscription_b2b_alerts();

  -- 2. Claim atômico com FOR UPDATE SKIP LOCKED e TTL de recuperação de 2 minutos
  WITH candidates AS (
    SELECT l.id
    FROM public.b2b_alert_dispatch_logs l
    WHERE l.available_at <= now()
      AND l.attempts < 3
      AND (
        l.status = 'PENDING'
        OR (l.status = 'PROCESSING' AND l.locked_at < now() - INTERVAL '2 minutes')
      )
    ORDER BY l.available_at ASC, l.created_at ASC
    LIMIT v_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.b2b_alert_dispatch_logs l
    SET
      status = 'PROCESSING',
      locked_at = now(),
      attempts = l.attempts + 1,
      updated_at = now()
    FROM candidates c
    WHERE l.id = c.id
    RETURNING l.*
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'alert_id', cl.id,
        'tenant_id', cl.tenant_id,
        'tenant_name', t.name,
        'timezone', COALESCE(NULLIF(btrim(dss.timezone), ''), NULLIF(btrim(ts.timezone), ''), 'America/Sao_Paulo'),
        'event_type', cl.event_type,
        'source_entity_id', cl.source_entity_id,
        'idempotency_key', cl.idempotency_key,
        'recipient_phone', cl.recipient_phone,
        'attempts', cl.attempts,
        'payload', cl.payload,
        'created_at', cl.created_at
      )
      ORDER BY cl.created_at ASC
    ),
    '[]'::jsonb
  )
  INTO v_alerts
  FROM claimed cl
  JOIN public.tenants t ON t.id = cl.tenant_id
  LEFT JOIN public.daily_summary_settings dss ON dss.tenant_id = cl.tenant_id
  LEFT JOIN public.tenant_settings ts ON ts.tenant_id = cl.tenant_id;

  RETURN jsonb_build_object(
    'claimed_count', jsonb_array_length(v_alerts),
    'alerts', v_alerts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_b2b_alerts(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_b2b_alerts(INTEGER) TO service_role;

CREATE OR REPLACE FUNCTION public.ack_b2b_alert_dispatch(
  p_alert_id UUID,
  p_tenant_id UUID,
  p_status TEXT,
  p_provider_message_id TEXT DEFAULT NULL,
  p_error_message TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_status TEXT := upper(btrim(COALESCE(p_status, '')));
  v_found  BOOLEAN := false;
BEGIN
  IF v_status NOT IN ('SENT', 'FAILED', 'SKIPPED_DUPLICATE') THEN
    RAISE EXCEPTION 'Status invalido para ack de alerta B2B: %', p_status;
  END IF;

  UPDATE public.b2b_alert_dispatch_logs
  SET
    status = CASE
      WHEN status = 'SENT' THEN 'SENT'
      WHEN v_status = 'FAILED' AND attempts < 3 THEN 'PENDING'
      ELSE v_status
    END,
    provider_message_id = COALESCE(provider_message_id, p_provider_message_id),
    error_message = CASE
      WHEN v_status = 'SENT' THEN NULL
      ELSE p_error_message
    END,
    locked_at = NULL,
    dispatched_at = CASE WHEN v_status = 'SENT' THEN now() ELSE dispatched_at END,
    available_at = CASE
      WHEN v_status = 'FAILED' AND attempts < 3 THEN now() + INTERVAL '2 minutes'
      ELSE available_at
    END,
    updated_at = now()
  WHERE id = p_alert_id
    AND tenant_id = p_tenant_id
  RETURNING true INTO v_found;

  RETURN jsonb_build_object('ok', COALESCE(v_found, false), 'alert_id', p_alert_id, 'status', v_status);
END;
$$;

REVOKE ALL ON FUNCTION public.ack_b2b_alert_dispatch(UUID, UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ack_b2b_alert_dispatch(UUID, UUID, TEXT, TEXT, TEXT) TO service_role;
