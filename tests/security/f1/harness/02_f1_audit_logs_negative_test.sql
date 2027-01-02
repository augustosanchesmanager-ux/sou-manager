-- ============================================================================
-- Frente 1 — Harness de Teste Negativo (SOMENTE Staging / Local)
-- Executa dentro de BEGIN ... ROLLBACK sem persistir nenhum dado.
--
-- Valida:
--   1. barber e receptionist recebem 0 linhas em SELECT de audit_logs e
--      enterprise_audit_logs.
--   2. barber e receptionist recebem erro 42501 em INSERT direto em
--      enterprise_audit_logs e em record_enterprise_audit_event().
--   3. owner/manager consegue ler audit_logs/enterprise_audit_logs do seu
--      tenant e registrar evento controlado via RPC.
--   4. UPDATE em public.clients grava audit_logs com cpf, phone e email
--      mascarados como '[REDACTED]'.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_tenant_id UUID := gen_random_uuid();
  v_owner_id UUID := gen_random_uuid();
  v_barber_id UUID := gen_random_uuid();
  v_recep_id UUID := gen_random_uuid();
  v_client_id UUID;
  v_count INTEGER;
  v_denied BOOLEAN;
  v_audit_row RECORD;
BEGIN
  -- 0. Preparar auth.users, tenant e perfis sintéticos efêmeros (desfeitos no ROLLBACK)
  INSERT INTO auth.users (id, email, raw_user_meta_data)
  VALUES
    (v_owner_id, 'owner@f1-drill.local', '{"full_name":"Owner Drill"}'),
    (v_barber_id, 'barber@f1-drill.local', '{"full_name":"Barber Drill"}'),
    (v_recep_id, 'recep@f1-drill.local', '{"full_name":"Recep Drill"}');

  INSERT INTO public.tenants (id, name, slug)
  VALUES (v_tenant_id, 'Tenant F1 Audit Drill', 'f1-audit-drill-' || substr(v_tenant_id::text, 1, 8));

  INSERT INTO public.profiles (id, tenant_id, role, status, email)
  VALUES
    (v_owner_id, v_tenant_id, 'owner', 'active', 'owner@f1-drill.local'),
    (v_barber_id, v_tenant_id, 'barber', 'active', 'barber@f1-drill.local'),
    (v_recep_id, v_tenant_id, 'receptionist', 'active', 'recep@f1-drill.local');

  INSERT INTO public.user_tenants (user_id, tenant_id, role)
  VALUES
    (v_owner_id, v_tenant_id, 'owner'),
    (v_barber_id, v_tenant_id, 'barber'),
    (v_recep_id, v_tenant_id, 'receptionist');

  -- 1. Inserir cliente sintético e atualizar para disparar process_audit_log()
  INSERT INTO public.clients (tenant_id, name, phone, email, cpf)
  VALUES (v_tenant_id, 'Cliente Drill', '11999990001', 'cliente@f1-drill.local', '12345678901')
  RETURNING id INTO v_client_id;

  UPDATE public.clients
  SET name = 'Cliente Drill Atualizado'
  WHERE id = v_client_id;

  -- Validar redação de PII em audit_logs
  SELECT old_data, new_data
  INTO v_audit_row
  FROM public.audit_logs
  WHERE tenant_id = v_tenant_id
    AND table_name = 'clients'
    AND record_id = v_client_id::text
    AND action = 'UPDATE'
  ORDER BY changed_at DESC
  LIMIT 1;

  IF v_audit_row.new_data->>'name' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.old_data->>'name' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.new_data->>'cpf' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.new_data->>'phone' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.new_data->>'email' IS DISTINCT FROM '[REDACTED]' THEN
    RAISE EXCEPTION 'FALHA F1: PII (name/cpf/phone/email) não foi mascarada em audit_logs: %', v_audit_row.new_data;
  END IF;

  -- 1b. Validar redact_audit_payload em todos os cenários de redação (sintéticos)
  DECLARE
    v_redacted JSONB;
    v_clean_payload JSONB := jsonb_build_object(
      'export_type', 'financial_ledger',
      'count', 42,
      'active', true,
      'tags', jsonb_build_array('ok', 'v1', 'barber'),
      'meta', jsonb_build_object('status', 'completed', 'version', 2)
    );
  BEGIN
    -- (a) name e client_name na raiz e aninhados (+ full_name e contact_name)
    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'name', 'Pessoa Sintetica Raiz',
      'client_name', 'Cliente Sintetico Raiz',
      'status', 'confirmed',
      'nested', jsonb_build_object(
        'name', 'Pessoa Aninhada',
        'client_name', 'Cliente Aninhado',
        'full_name', 'Nome Completo Sintetico',
        'contact_name', 'Contato Sintetico',
        'service_code', 'CORTE-01'
      )
    ));
    IF v_redacted->>'name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>'client_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>'status' IS DISTINCT FROM 'confirmed'
       OR v_redacted->'nested'->>'name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'nested'->>'client_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'nested'->>'full_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'nested'->>'contact_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'nested'->>'service_code' IS DISTINCT FROM 'CORTE-01' THEN
      RAISE EXCEPTION 'FALHA F1: redação de name/client_name raiz/aninhado falhou: %', v_redacted;
    END IF;

    -- (b) Objeto dentro de array com e-mail, telefone e nome (mantendo estrutura)
    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'participants', jsonb_build_array(
        jsonb_build_object(
          'email', 'synth.one@example.test',
          'phone', '(11) 99999-0001',
          'client_name', 'Cliente Array',
          'role', 'client'
        ),
        jsonb_build_object(
          'nested_list', jsonb_build_array(
            jsonb_build_object('email', 'synth.two@example.test', 'status', 'ok')
          )
        )
      )
    ));
    IF jsonb_typeof(v_redacted->'participants') <> 'array'
       OR jsonb_array_length(v_redacted->'participants') <> 2
       OR v_redacted->'participants'->0->>'email' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'participants'->0->>'phone' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'participants'->0->>'client_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'participants'->0->>'role' IS DISTINCT FROM 'client'
       OR v_redacted->'participants'->1->'nested_list'->0->>'email' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'participants'->1->'nested_list'->0->>'status' IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'FALHA F1: redação de objeto dentro de array falhou: %', v_redacted;
    END IF;

    -- (c) Array de strings com valores sensíveis (e-mail, telefone, CPF) e valor seguro
    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'recipients', jsonb_build_array(
        'synth.user@example.test',
        '+55 (11) 99999-0002',
        '123.456.789-01',
        'safe-tag'
      )
    ));
    IF jsonb_typeof(v_redacted->'recipients') <> 'array'
       OR jsonb_array_length(v_redacted->'recipients') <> 4
       OR v_redacted->'recipients'->>0 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'recipients'->>1 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'recipients'->>2 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'recipients'->>3 IS DISTINCT FROM 'safe-tag' THEN
      RAISE EXCEPTION 'FALHA F1: redação de array de strings sensíveis falhou: %', v_redacted;
    END IF;

    -- (d) Array JSON no nível raiz (p_details como array)
    v_redacted := public.redact_audit_payload(jsonb_build_array(
      jsonb_build_object('email', 'root.array@example.test', 'step', 1),
      '11999990003',
      'keep-me'
    ));
    IF jsonb_typeof(v_redacted) <> 'array'
       OR v_redacted->0->>'email' IS DISTINCT FROM '[REDACTED]'
       OR (v_redacted->0->>'step')::int <> 1
       OR v_redacted->>1 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>2 IS DISTINCT FROM 'keep-me' THEN
      RAISE EXCEPTION 'FALHA F1: redação de array JSON raiz falhou: %', v_redacted;
    END IF;

    -- (e) Payload sem PII deve permanecer 100% intacto
    v_redacted := public.redact_audit_payload(v_clean_payload);
    IF v_redacted IS DISTINCT FROM v_clean_payload THEN
      RAISE EXCEPTION 'FALHA F1: payload sem PII foi alterado indevidamente: %', v_redacted;
    END IF;
  END;

  -- Seed de 1 evento em enterprise_audit_logs como owner via RPC controlada
  PERFORM set_config('request.jwt.claim.sub', v_owner_id::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM public.record_enterprise_audit_event(
    v_tenant_id,
    'security.f1_drill',
    'security',
    'info',
    'clients',
    v_client_id::text,
    jsonb_build_object(
      'cpf', '12345678901',
      'client_name', 'Cliente Drill',
      'contacts', jsonb_build_array(
        jsonb_build_object('email', 'array.contact@example.test', 'phone', '11999990009')
      ),
      'safe_note', 'ok'
    )
  );

  -- Owner deve enxergar logs do próprio tenant
  SELECT count(*) INTO v_count FROM public.audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count < 1 THEN
    RAISE EXCEPTION 'FALHA F1: owner não conseguiu ler audit_logs do próprio tenant';
  END IF;

  SELECT count(*) INTO v_count FROM public.enterprise_audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count < 1 THEN
    RAISE EXCEPTION 'FALHA F1: owner não conseguiu ler enterprise_audit_logs do próprio tenant';
  END IF;

  -- Confirmar que o registro gravado pela RPC tem PII redigida inclusive dentro de arrays
  DECLARE
    v_ent_details JSONB;
  BEGIN
    SELECT details INTO v_ent_details
    FROM public.enterprise_audit_logs
    WHERE tenant_id = v_tenant_id AND action = 'security.f1_drill'
    ORDER BY created_at DESC
    LIMIT 1;

    IF v_ent_details->>'cpf' IS DISTINCT FROM '[REDACTED]'
       OR v_ent_details->>'client_name' IS DISTINCT FROM '[REDACTED]'
       OR v_ent_details->'contacts'->0->>'email' IS DISTINCT FROM '[REDACTED]'
       OR v_ent_details->'contacts'->0->>'phone' IS DISTINCT FROM '[REDACTED]'
       OR v_ent_details->>'safe_note' IS DISTINCT FROM 'ok' THEN
      RAISE EXCEPTION 'FALHA F1: enterprise_audit_logs.details não redigiu PII corretamente: %', v_ent_details;
    END IF;
  END;

  -- 2. Teste negativo como BARBER
  PERFORM set_config('request.jwt.claim.sub', v_barber_id::text, true);

  SELECT count(*) INTO v_count FROM public.audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FALHA F1: barber conseguiu ler % linha(s) de audit_logs', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.enterprise_audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FALHA F1: barber conseguiu ler % linha(s) de enterprise_audit_logs', v_count;
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.enterprise_audit_logs (tenant_id, action, category, resource_type)
    VALUES (v_tenant_id, 'forged.event', 'security', 'system');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FALHA F1: barber conseguiu INSERT direto em enterprise_audit_logs';
  END IF;

  v_denied := false;
  BEGIN
    PERFORM public.record_enterprise_audit_event(v_tenant_id, 'forged.rpc', 'security');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FALHA F1: barber conseguiu executar record_enterprise_audit_event';
  END IF;

  -- 3. Teste negativo como RECEPTIONIST
  PERFORM set_config('request.jwt.claim.sub', v_recep_id::text, true);

  SELECT count(*) INTO v_count FROM public.audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FALHA F1: receptionist conseguiu ler % linha(s) de audit_logs', v_count;
  END IF;

  SELECT count(*) INTO v_count FROM public.enterprise_audit_logs WHERE tenant_id = v_tenant_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FALHA F1: receptionist conseguiu ler % linha(s) de enterprise_audit_logs', v_count;
  END IF;

  RESET ROLE;
  RAISE NOTICE 'PASS F1: Todos os testes negativos de audit_logs, enterprise_audit_logs e redação de PII passaram.';
END;
$$;

ROLLBACK;
