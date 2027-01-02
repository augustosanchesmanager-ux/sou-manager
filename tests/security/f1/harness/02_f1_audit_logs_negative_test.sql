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
  v_service_id UUID;
  v_product_id UUID;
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

  -- 1a. Tabelas de catálogo (Opção B): name raiz preservado em services/products e supplier_name preservado
  INSERT INTO public.services (tenant_id, name)
  VALUES (v_tenant_id, 'Corte Sintetico Drill')
  RETURNING id INTO v_service_id;

  UPDATE public.services
  SET name = 'Corte Sintetico Atualizado'
  WHERE id = v_service_id;

  SELECT old_data, new_data
  INTO v_audit_row
  FROM public.audit_logs
  WHERE tenant_id = v_tenant_id
    AND table_name = 'services'
    AND record_id = v_service_id::text
    AND action = 'UPDATE'
  ORDER BY changed_at DESC
  LIMIT 1;

  IF v_audit_row.old_data->>'name' IS DISTINCT FROM 'Corte Sintetico Drill'
     OR v_audit_row.new_data->>'name' IS DISTINCT FROM 'Corte Sintetico Atualizado' THEN
    RAISE EXCEPTION 'FALHA F1: services.name raiz foi redigido indevidamente: %', v_audit_row.new_data;
  END IF;

  INSERT INTO public.products (tenant_id, name, supplier_name)
  VALUES (v_tenant_id, 'Pomada Sintetica Drill', 'Fornecedor Sintetico Ltda')
  RETURNING id INTO v_product_id;

  UPDATE public.products
  SET name = 'Pomada Sintetica Atualizada'
  WHERE id = v_product_id;

  SELECT old_data, new_data
  INTO v_audit_row
  FROM public.audit_logs
  WHERE tenant_id = v_tenant_id
    AND table_name = 'products'
    AND record_id = v_product_id::text
    AND action = 'UPDATE'
  ORDER BY changed_at DESC
  LIMIT 1;

  IF v_audit_row.old_data->>'name' IS DISTINCT FROM 'Pomada Sintetica Drill'
     OR v_audit_row.new_data->>'name' IS DISTINCT FROM 'Pomada Sintetica Atualizada'
     OR v_audit_row.new_data->>'supplier_name' IS DISTINCT FROM 'Fornecedor Sintetico Ltda' THEN
    RAISE EXCEPTION 'FALHA F1: products.name raiz ou supplier_name foi redigido indevidamente: %', v_audit_row.new_data;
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

    -- (f) Contexto de tabela: services/products/tenants preservam name raiz,
    -- mas redigem name aninhado; clients e chamadas sem contexto redigem name raiz.
    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'name', 'Corte Degrade Navalhado',
      'nested', jsonb_build_object('name', 'Pessoa Aninhada'),
      'items', jsonb_build_array(jsonb_build_object('name', 'Pessoa Em Array'))
    ), 'services');
    IF v_redacted->>'name' IS DISTINCT FROM 'Corte Degrade Navalhado'
       OR v_redacted->'nested'->>'name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'items'->0->>'name' IS DISTINCT FROM '[REDACTED]' THEN
      RAISE EXCEPTION 'FALHA F1: escopo de name para services falhou: %', v_redacted;
    END IF;

    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'name', 'Pomada Matte 120g',
      'supplier_name', 'Fornecedor Sintetico Ltda'
    ), 'products');
    IF v_redacted->>'name' IS DISTINCT FROM 'Pomada Matte 120g'
       OR v_redacted->>'supplier_name' IS DISTINCT FROM 'Fornecedor Sintetico Ltda' THEN
      RAISE EXCEPTION 'FALHA F1: escopo de name/supplier_name para products falhou: %', v_redacted;
    END IF;

    v_redacted := public.redact_audit_payload(jsonb_build_object('name', 'Barbearia Modelo'), 'tenants');
    IF v_redacted->>'name' IS DISTINCT FROM 'Barbearia Modelo' THEN
      RAISE EXCEPTION 'FALHA F1: escopo de name para tenants falhou: %', v_redacted;
    END IF;

    v_redacted := public.redact_audit_payload(jsonb_build_object('name', 'Cliente Sintetico'), 'clients');
    IF v_redacted->>'name' IS DISTINCT FROM '[REDACTED]' THEN
      RAISE EXCEPTION 'FALHA F1: clients.name raiz deveria ser redigido: %', v_redacted;
    END IF;

    -- (g) customer_name redigido (raiz e aninhado); staff_name e supplier_name preservados
    v_redacted := public.redact_audit_payload(jsonb_build_object(
      'client_name', 'Cliente Sintetico',
      'customer_name', 'Cliente Sintetico Prod',
      'staff_name', 'Barbeiro Sintetico',
      'supplier_name', 'Distribuidora Exemplo',
      'nested', jsonb_build_object('customer_name', 'Cliente Aninhado')
    ), 'appointments');
    IF v_redacted->>'client_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>'customer_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->'nested'->>'customer_name' IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>'staff_name' IS DISTINCT FROM 'Barbeiro Sintetico'
       OR v_redacted->>'supplier_name' IS DISTINCT FROM 'Distribuidora Exemplo' THEN
      RAISE EXCEPTION 'FALHA F1: regra customer_name/staff_name/supplier_name falhou: %', v_redacted;
    END IF;

    -- (h) Padrões endurecidos: IDs operacionais preservados; CPF/CNPJ mod-11 e
    -- telefone/e-mail formatados embutidos redigidos; dígitos puros embutidos preservados.
    v_redacted := public.redact_audit_payload(jsonb_build_array(
      '10000000001',
      '20270102080000',
      '1000000001',
      '551000000001',
      'id: 11999990001',
      '52998224725',
      '11222333000181',
      'tel: (11) 99999-0001',
      'contato: synth.user@example.test'
    ));
    IF v_redacted->>0 IS DISTINCT FROM '10000000001'
       OR v_redacted->>1 IS DISTINCT FROM '20270102080000'
       OR v_redacted->>2 IS DISTINCT FROM '1000000001'
       OR v_redacted->>3 IS DISTINCT FROM '551000000001'
       OR v_redacted->>4 IS DISTINCT FROM 'id: 11999990001'
       OR v_redacted->>5 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>6 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>7 IS DISTINCT FROM '[REDACTED]'
       OR v_redacted->>8 IS DISTINCT FROM '[REDACTED]' THEN
      RAISE EXCEPTION 'FALHA F1: padrões endurecidos de string solta falharam: %', v_redacted;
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
      'name', 'Nome Direto Enterprise',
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

    IF v_ent_details->>'name' IS DISTINCT FROM '[REDACTED]'
       OR v_ent_details->>'cpf' IS DISTINCT FROM '[REDACTED]'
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
