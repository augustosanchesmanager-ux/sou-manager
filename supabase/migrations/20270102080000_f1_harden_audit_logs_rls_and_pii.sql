BEGIN;

-- ============================================================================
-- Frente 1 — Rodada 1 / Item 6: Hardening de Logs de Auditoria e Redação de PII
--
-- ATENÇÃO: NÃO aplicar em produção sem autorização explícita do PO.
-- Destinado inicialmente a revisão em PR e validação em Staging / Local.
--
-- Correções:
--   1. Restringe SELECT em `public.audit_logs` e `public.enterprise_audit_logs`
--      exclusivamente a owner / admin / manager / gerente (via
--      `current_is_manager_from_auth_uid`) e superadmin.
--   2. Bloqueia INSERT / UPDATE / DELETE diretos em `public.audit_logs` e
--      `public.enterprise_audit_logs` para `PUBLIC`, `anon` e `authenticated`
--      (escrita controlada apenas via trigger `process_audit_log` ou RPC
--      `record_enterprise_audit_event`).
--   3. Endurece `public.record_enterprise_audit_event(...)` exigindo papel
--      gerencial/superadmin, derivando papel real do chamador e redigindo PII
--      em `p_details`.
--   4. Adiciona `public.redact_audit_payload(jsonb, text)` (com helpers
--      `is_valid_br_cpf` e `is_valid_br_cnpj`) e aplica em
--      `public.process_audit_log()` passando `TG_TABLE_NAME::text` para
--      mascarar CPF, CNPJ, telefone, e-mail, endereço, data de nascimento,
--      nomes de pessoas (`name` fora de catálogo e `customer_name`) e
--      segredos/hashes antes de persistir.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helpers determinísticos de validação matemática (CPF / CNPJ mod 11)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_valid_br_cpf(p_digits TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sum INT;
  v_rem INT;
  v_d1 INT;
  v_d2 INT;
  v_i INT;
BEGIN
  IF p_digits IS NULL OR p_digits !~ '^\d{11}$' OR p_digits ~ '^(\d)\1{10}$' THEN
    RETURN FALSE;
  END IF;

  v_sum := 0;
  FOR v_i IN 1..9 LOOP
    v_sum := v_sum + substr(p_digits, v_i, 1)::int * (11 - v_i);
  END LOOP;
  v_rem := v_sum % 11;
  v_d1 := CASE WHEN v_rem < 2 THEN 0 ELSE 11 - v_rem END;
  IF v_d1 <> substr(p_digits, 10, 1)::int THEN
    RETURN FALSE;
  END IF;

  v_sum := 0;
  FOR v_i IN 1..10 LOOP
    v_sum := v_sum + substr(p_digits, v_i, 1)::int * (12 - v_i);
  END LOOP;
  v_rem := v_sum % 11;
  v_d2 := CASE WHEN v_rem < 2 THEN 0 ELSE 11 - v_rem END;
  RETURN v_d2 = substr(p_digits, 11, 1)::int;
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_br_cpf(TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_valid_br_cnpj(p_digits TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_w1 INT[] := ARRAY[5,4,3,2,9,8,7,6,5,4,3,2];
  v_w2 INT[] := ARRAY[6,5,4,3,2,9,8,7,6,5,4,3,2];
  v_sum INT;
  v_rem INT;
  v_d1 INT;
  v_d2 INT;
  v_i INT;
BEGIN
  IF p_digits IS NULL OR p_digits !~ '^\d{14}$' OR p_digits ~ '^(\d)\1{13}$' THEN
    RETURN FALSE;
  END IF;

  v_sum := 0;
  FOR v_i IN 1..12 LOOP
    v_sum := v_sum + substr(p_digits, v_i, 1)::int * v_w1[v_i];
  END LOOP;
  v_rem := v_sum % 11;
  v_d1 := CASE WHEN v_rem < 2 THEN 0 ELSE 11 - v_rem END;
  IF v_d1 <> substr(p_digits, 13, 1)::int THEN
    RETURN FALSE;
  END IF;

  v_sum := 0;
  FOR v_i IN 1..13 LOOP
    v_sum := v_sum + substr(p_digits, v_i, 1)::int * v_w2[v_i];
  END LOOP;
  v_rem := v_sum % 11;
  v_d2 := CASE WHEN v_rem < 2 THEN 0 ELSE 11 - v_rem END;
  RETURN v_d2 = substr(p_digits, 14, 1)::int;
END;
$$;

REVOKE ALL ON FUNCTION public.is_valid_br_cnpj(TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1b. Helper de redação determinística de PII e segredos em payloads JSONB
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.redact_audit_payload(JSONB);

CREATE OR REPLACE FUNCTION public.redact_audit_payload(
  p_data JSONB,
  p_table_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
  v_key TEXT;
  v_val JSONB;
  v_text TEXT;
  -- Faixa oficial de DDDs ANATEL (Brasil)
  v_br_ddd TEXT := '(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])';
  -- Opção B (PO, 2027-01-02): preserva apenas a chave raiz `name` em tabelas
  -- de catálogo; `clients`, subobjetos aninhados e chamadas sem contexto de
  -- tabela permanecem fail-closed.
  v_preserve_root_name BOOLEAN := LOWER(COALESCE(p_table_name, '')) IN ('services', 'products', 'tenants');
  -- Decisão consciente do PO (2027-01-02): `staff_name` e `supplier_name`
  -- permanecem visíveis nos logs de auditoria.
  v_sensitive_keys TEXT[] := ARRAY[
    'name',
    'client_name',
    'customer_name',
    'full_name',
    'contact_name',
    'cpf',
    'cnpj',
    'document',
    'document_number',
    'phone',
    'client_phone',
    'parent_phone',
    'whatsapp',
    'whatsapp_phone',
    'recipient_phone',
    'contact_phone',
    'email',
    'client_email',
    'actor_email',
    'birth_date',
    'birthday',
    'address',
    'street',
    'cep',
    'zip_code',
    'password',
    'password_hash',
    'pin',
    'pin_hash',
    'audit_pin',
    'token',
    'token_hash',
    'code_hash',
    'access_token',
    'refresh_token',
    'secret',
    'webhook_secret',
    'api_key',
    'key_hash'
  ];
BEGIN
  IF p_data IS NULL THEN
    RETURN NULL;
  END IF;

  IF jsonb_typeof(p_data) = 'array' THEN
    SELECT COALESCE(
      jsonb_agg(public.redact_audit_payload(t.elem, NULL) ORDER BY t.ord),
      '[]'::jsonb
    )
    INTO v_result
    FROM jsonb_array_elements(p_data) WITH ORDINALITY AS t(elem, ord);
    RETURN v_result;
  END IF;

  IF jsonb_typeof(p_data) = 'string' THEN
    v_text := btrim(p_data #>> '{}');
    IF v_text ~* '[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}'
       OR v_text ~ '(^|[^0-9])\d{3}\.\d{3}\.\d{3}-\d{2}([^0-9]|$)'
       OR v_text ~ '(^|[^0-9])\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}([^0-9]|$)'
       OR public.is_valid_br_cpf(v_text)
       OR public.is_valid_br_cnpj(v_text)
       -- Só dígitos: apenas celular BR com DDD ANATEL válido + dígito 9 (string inteira)
       OR v_text ~ ('^(55)?' || v_br_ddd || '9\d{8}$')
       -- Formatados (string inteira ou embutidos em frase): nunca disparam em dígitos puros
       OR v_text ~ ('(^|[^0-9+])\+55[\s.-]?\(?' || v_br_ddd || '\)?[\s.-]?9?\d{4}[\s.-]?\d{4}([^0-9]|$)')
       OR v_text ~ ('(^|[^0-9])(55[\s.-]?)?\(' || v_br_ddd || '\)[\s.-]?9?\d{4}[\s.-]?\d{4}([^0-9]|$)')
       OR v_text ~ ('(^|[^0-9])(55[\s.-])?' || v_br_ddd || '[\s.-](9\d{4}[\s.-]?\d{4}|[2-5]\d{3}[\s.-]\d{4})([^0-9]|$)') THEN
      RETURN to_jsonb('[REDACTED]'::text);
    END IF;
    RETURN p_data;
  END IF;

  IF jsonb_typeof(p_data) <> 'object' THEN
    RETURN p_data;
  END IF;

  v_result := '{}'::jsonb;

  FOR v_key, v_val IN SELECT key, value FROM jsonb_each(p_data)
  LOOP
    IF LOWER(v_key) = 'name'
       AND v_preserve_root_name
       AND jsonb_typeof(v_val) NOT IN ('object', 'array') THEN
      v_result := v_result || jsonb_build_object(v_key, v_val);
    ELSIF LOWER(v_key) = ANY(v_sensitive_keys)
       OR LOWER(v_key) LIKE '%password%'
       OR LOWER(v_key) LIKE '%secret%'
       OR LOWER(v_key) LIKE '%token%'
       OR LOWER(v_key) LIKE '%pin_hash%'
       OR LOWER(v_key) LIKE '%key_hash%' THEN
      IF v_val IS NULL OR v_val = 'null'::jsonb THEN
        v_result := v_result || jsonb_build_object(v_key, 'null'::jsonb);
      ELSE
        v_result := v_result || jsonb_build_object(v_key, to_jsonb('[REDACTED]'::text));
      END IF;
    ELSIF jsonb_typeof(v_val) IN ('object', 'array') THEN
      v_result := v_result || jsonb_build_object(v_key, public.redact_audit_payload(v_val, NULL));
    ELSE
      v_result := v_result || jsonb_build_object(v_key, v_val);
    END IF;
  END LOOP;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.redact_audit_payload(JSONB, TEXT) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Atualizar trigger function public.process_audit_log() com redação de PII
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.process_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_old_raw JSONB;
  v_new_raw JSONB;
  v_old_data JSONB;
  v_new_data JSONB;
  v_record_id TEXT;
  v_tenant_id UUID;
BEGIN
  IF (TG_OP = 'UPDATE') THEN
    v_old_raw := to_jsonb(OLD);
    v_new_raw := to_jsonb(NEW);

    IF v_old_raw = v_new_raw THEN
      RETURN NEW;
    END IF;

    v_old_data := public.redact_audit_payload(v_old_raw, TG_TABLE_NAME::text);
    v_new_data := public.redact_audit_payload(v_new_raw, TG_TABLE_NAME::text);

    BEGIN v_record_id := NEW.id::text; EXCEPTION WHEN OTHERS THEN v_record_id := NULL; END;
    BEGIN v_tenant_id := NEW.tenant_id; EXCEPTION WHEN OTHERS THEN v_tenant_id := NULL; END;

    INSERT INTO public.audit_logs (table_name, record_id, action, old_data, new_data, changed_by, tenant_id)
    VALUES (TG_TABLE_NAME::text, COALESCE(v_record_id, 'UNKNOWN'), TG_OP, v_old_data, v_new_data, auth.uid(), v_tenant_id);

    RETURN NEW;

  ELSIF (TG_OP = 'DELETE') THEN
    v_old_data := public.redact_audit_payload(to_jsonb(OLD), TG_TABLE_NAME::text);
    BEGIN v_record_id := OLD.id::text; EXCEPTION WHEN OTHERS THEN v_record_id := NULL; END;
    BEGIN v_tenant_id := OLD.tenant_id; EXCEPTION WHEN OTHERS THEN v_tenant_id := NULL; END;

    INSERT INTO public.audit_logs (table_name, record_id, action, old_data, changed_by, tenant_id)
    VALUES (TG_TABLE_NAME::text, COALESCE(v_record_id, 'UNKNOWN'), TG_OP, v_old_data, auth.uid(), v_tenant_id);

    RETURN OLD;

  ELSIF (TG_OP = 'INSERT') THEN
    v_new_data := public.redact_audit_payload(to_jsonb(NEW), TG_TABLE_NAME::text);
    BEGIN v_record_id := NEW.id::text; EXCEPTION WHEN OTHERS THEN v_record_id := NULL; END;
    BEGIN v_tenant_id := NEW.tenant_id; EXCEPTION WHEN OTHERS THEN v_tenant_id := NULL; END;

    INSERT INTO public.audit_logs (table_name, record_id, action, new_data, changed_by, tenant_id)
    VALUES (TG_TABLE_NAME::text, COALESCE(v_record_id, 'UNKNOWN'), TG_OP, v_new_data, auth.uid(), v_tenant_id);

    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.process_audit_log() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. RLS e privilégios mínimos em public.audit_logs
-- ----------------------------------------------------------------------------
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

DROP POLICY IF EXISTS "Superadmins can view all audit logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Managers can view tenant audit logs" ON public.audit_logs;

CREATE POLICY "Managers can view tenant audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_effective_tenant_id()
      AND public.current_is_manager_from_auth_uid(tenant_id)
    )
  );

-- ----------------------------------------------------------------------------
-- 4. RLS e bloqueio de INSERT livre em public.enterprise_audit_logs
-- ----------------------------------------------------------------------------
ALTER TABLE public.enterprise_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.enterprise_audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.enterprise_audit_logs TO authenticated;

DROP POLICY IF EXISTS enterprise_audit_logs_select_policy ON public.enterprise_audit_logs;
DROP POLICY IF EXISTS enterprise_audit_logs_insert_policy ON public.enterprise_audit_logs;

CREATE POLICY enterprise_audit_logs_select_policy
  ON public.enterprise_audit_logs
  FOR SELECT
  TO authenticated
  USING (
    public.current_is_super_admin_from_auth_uid()
    OR (
      tenant_id = public.current_effective_tenant_id()
      AND public.current_is_manager_from_auth_uid(tenant_id)
    )
  );

-- ZERO política de INSERT/UPDATE/DELETE para authenticated:
-- escrita apenas via RPC SECURITY DEFINER `public.record_enterprise_audit_event`.

-- ----------------------------------------------------------------------------
-- 5. Hardening de public.record_enterprise_audit_event (autorização + redação)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_enterprise_audit_event(
  p_tenant_id uuid,
  p_action text,
  p_category text,
  p_severity text DEFAULT 'info'::text,
  p_resource_type text DEFAULT 'system'::text,
  p_resource_id text DEFAULT NULL::text,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_actor_email text DEFAULT NULL::text,
  p_actor_role text DEFAULT NULL::text,
  p_ip_address text DEFAULT NULL::text,
  p_user_agent text DEFAULT NULL::text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_effective_tenant uuid;
  v_is_super_admin boolean;
  v_actor_id uuid;
  v_resolved_role text;
  v_resolved_email text;
  v_new_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.' USING ERRCODE = '42501';
  END IF;

  v_effective_tenant := public.current_effective_tenant_id();
  v_is_super_admin := COALESCE(public.current_is_super_admin_from_auth_uid(), false);
  v_actor_id := auth.uid();

  IF p_tenant_id IS NULL THEN
    p_tenant_id := v_effective_tenant;
  END IF;

  IF p_tenant_id IS NULL OR (
    NOT v_is_super_admin AND (
      p_tenant_id IS DISTINCT FROM v_effective_tenant
      OR NOT COALESCE(public.current_is_manager_from_auth_uid(p_tenant_id), false)
    )
  ) THEN
    RAISE EXCEPTION 'Acesso negado: apenas gestores autorizados ou superadmin podem registrar eventos corporativos.'
      USING ERRCODE = '42501';
  END IF;

  -- Derivar papel real do chamador no servidor (evita spoofing via p_actor_role)
  IF v_is_super_admin THEN
    v_resolved_role := 'superadmin';
  ELSE
    SELECT COALESCE(
      (
        SELECT ut.role
        FROM public.user_tenants ut
        WHERE ut.user_id = v_actor_id
          AND ut.tenant_id = p_tenant_id
        LIMIT 1
      ),
      (
        SELECT p.role
        FROM public.profiles p
        WHERE p.id = v_actor_id
        LIMIT 1
      ),
      'manager'
    ) INTO v_resolved_role;
  END IF;

  SELECT COALESCE(NULLIF(BTRIM(p.email), ''), NULLIF(BTRIM(p_actor_email), ''))
  INTO v_resolved_email
  FROM public.profiles p
  WHERE p.id = v_actor_id
  LIMIT 1;

  INSERT INTO public.enterprise_audit_logs (
    tenant_id,
    actor_id,
    actor_email,
    actor_role,
    action,
    category,
    severity,
    resource_type,
    resource_id,
    details,
    ip_address,
    user_agent,
    created_at
  )
  VALUES (
    p_tenant_id,
    v_actor_id,
    v_resolved_email,
    v_resolved_role,
    p_action,
    p_category,
    COALESCE(p_severity, 'info'),
    p_resource_type,
    p_resource_id,
    COALESCE(public.redact_audit_payload(p_details), '{}'::jsonb),
    p_ip_address,
    p_user_agent,
    now()
  )
  RETURNING id INTO v_new_id;

  RETURN v_new_id;
END;
$$;

REVOKE ALL ON FUNCTION public.record_enterprise_audit_event(
  uuid, text, text, text, text, text, jsonb, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_enterprise_audit_event(
  uuid, text, text, text, text, text, jsonb, text, text, text, text
) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
