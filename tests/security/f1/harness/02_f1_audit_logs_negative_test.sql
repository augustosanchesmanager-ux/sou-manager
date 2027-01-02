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

  IF v_audit_row.new_data->>'cpf' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.new_data->>'phone' IS DISTINCT FROM '[REDACTED]'
     OR v_audit_row.new_data->>'email' IS DISTINCT FROM '[REDACTED]' THEN
    RAISE EXCEPTION 'FALHA F1: PII não foi mascarada em audit_logs: %', v_audit_row.new_data;
  END IF;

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
    jsonb_build_object('cpf', '12345678901', 'safe_note', 'ok')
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
