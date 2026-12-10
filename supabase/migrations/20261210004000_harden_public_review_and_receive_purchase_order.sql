-- =============================================================================
-- [SMG][FRENTE-I] Hardening SQL: submit_public_review + receive_purchase_order
--
-- 1. `public.submit_public_review`:
--    Valida que `p_appointment_id` (quando informado) e `p_client_id` (quando
--    informado) pertencem estritamente a `v_tenant_id`, impedindo injeção de
--    avaliações anônimas cross-tenant ou vinculação a clientes de outro tenant.
--
-- 2. `public.receive_purchase_order(p_order_id uuid)`:
--    RPC consumida por `pages/Orders.tsx` (`domain/supply/repository.ts:158`)
--    que estava ausente em produção. Implementada com:
--    - `SECURITY DEFINER` + `SET search_path = public`
--    - Guard de `tenant_id` (`current_tenant_id_from_auth_uid()` ou superadmin)
--    - Guard de perfil de gestão (`owner`, `admin`, `manager`, `gerente`)
--    - Lock `FOR UPDATE` + idempotência (`status <> 'received'`)
--    - Incremento atômico em `public.products.stock_quantity`
--    - ACL restrita a `authenticated` (`REVOKE ALL` de `PUBLIC` e `anon`)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.submit_public_review(
  p_tenant_identifier text,
  p_rating integer,
  p_review_scope text DEFAULT 'establishment'::text,
  p_staff_id uuid DEFAULT NULL::uuid,
  p_comment text DEFAULT NULL::text,
  p_public_token text DEFAULT NULL::text,
  p_appointment_id uuid DEFAULT NULL::uuid,
  p_client_id uuid DEFAULT NULL::uuid,
  p_source_channel text DEFAULT 'whatsapp'::text,
  p_redirected_to_google boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_tenant_id UUID;
  v_scope TEXT := CASE WHEN p_review_scope = 'staff' THEN 'staff' ELSE 'establishment' END;
  v_staff_role TEXT := NULL;
  v_existing_id UUID := NULL;
  v_review_id UUID;
  v_google_place_id TEXT;
  v_google_url TEXT := NULL;
  v_clean_token TEXT := NULLIF(btrim(COALESCE(p_public_token, '')), '');
  v_clean_comment TEXT := NULLIF(btrim(COALESCE(p_comment, '')), '');
BEGIN
  IF p_rating IS NULL OR p_rating < 1 OR p_rating > 5 THEN
    RAISE EXCEPTION 'invalid_rating' USING HINT = 'A nota deve estar entre 1 e 5.';
  END IF;

  v_tenant_id := public.resolve_public_booking_tenant_id(p_tenant_identifier);
  IF v_tenant_id IS NULL THEN
    RAISE EXCEPTION 'tenant_not_found' USING HINT = 'Estabelecimento não encontrado.';
  END IF;

  IF p_staff_id IS NOT NULL THEN
    SELECT s.role INTO v_staff_role
    FROM public.staff s
    WHERE s.id = p_staff_id
      AND s.tenant_id = v_tenant_id;

    IF v_staff_role IS NULL THEN
      RAISE EXCEPTION 'staff_not_found' USING HINT = 'Colaborador não pertence a este estabelecimento.';
    END IF;
    v_scope := 'staff';
  END IF;

  IF p_appointment_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.appointments a
      WHERE a.id = p_appointment_id
        AND a.tenant_id = v_tenant_id
    ) THEN
      RAISE EXCEPTION 'appointment_not_found' USING HINT = 'Agendamento não pertence a este estabelecimento.';
    END IF;
  END IF;

  IF p_client_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.clients c
      WHERE c.id = p_client_id
        AND c.tenant_id = v_tenant_id
    ) THEN
      RAISE EXCEPTION 'client_not_found' USING HINT = 'Cliente não pertence a este estabelecimento.';
    END IF;
  END IF;

  SELECT google_place_id INTO v_google_place_id
  FROM public.online_booking_settings
  WHERE tenant_id = v_tenant_id;

  IF p_rating >= 4 AND v_google_place_id IS NOT NULL AND btrim(v_google_place_id) <> '' THEN
    v_google_url := 'https://search.google.com/local/writereview?placeid=' || btrim(v_google_place_id);
  END IF;

  -- Idempotência por public_token + escopo + colaborador (permite gravar estrela primeiro e texto depois)
  IF v_clean_token IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.tenant_reviews
    WHERE tenant_id = v_tenant_id
      AND public_token = v_clean_token
      AND review_scope = v_scope
      AND COALESCE(staff_id, '00000000-0000-0000-0000-000000000000'::uuid) =
          COALESCE(p_staff_id, '00000000-0000-0000-0000-000000000000'::uuid)
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.tenant_reviews
    SET rating = p_rating,
        comment = COALESCE(v_clean_comment, comment),
        redirected_to_google = (redirected_to_google OR COALESCE(p_redirected_to_google, false)),
        updated_at = now()
    WHERE id = v_existing_id
    RETURNING id INTO v_review_id;
  ELSE
    INSERT INTO public.tenant_reviews (
      tenant_id,
      appointment_id,
      client_id,
      review_scope,
      staff_id,
      staff_role_snapshot,
      rating,
      comment,
      status,
      source_channel,
      public_token,
      redirected_to_google
    ) VALUES (
      v_tenant_id,
      p_appointment_id,
      p_client_id,
      v_scope,
      p_staff_id,
      v_staff_role,
      p_rating,
      v_clean_comment,
      CASE WHEN p_rating <= 3 THEN 'pending' ELSE 'resolved' END,
      COALESCE(NULLIF(btrim(p_source_channel), ''), 'whatsapp'),
      v_clean_token,
      COALESCE(p_redirected_to_google, false)
    )
    RETURNING id INTO v_review_id;
  END IF;

  RETURN jsonb_build_object(
    'review_id', v_review_id,
    'rating', p_rating,
    'review_scope', v_scope,
    'should_redirect_google', (p_rating >= 4 AND v_google_url IS NOT NULL),
    'google_review_url', v_google_url
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_order RECORD;
  v_caller_tenant_id UUID;
  v_is_super_admin BOOLEAN := public.current_is_super_admin_from_auth_uid();
  v_is_manager BOOLEAN := false;
  v_new_stock INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated';
  END IF;

  SELECT id, tenant_id, product_id, quantity, status
  INTO v_order
  FROM public.purchase_orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF v_order IS NULL THEN
    RAISE EXCEPTION 'purchase_order_not_found';
  END IF;

  IF NOT v_is_super_admin THEN
    v_caller_tenant_id := public.current_tenant_id_from_auth_uid();
    IF v_caller_tenant_id IS NULL OR v_caller_tenant_id <> v_order.tenant_id THEN
      RAISE EXCEPTION 'forbidden_tenant_mismatch';
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.tenant_id = v_order.tenant_id
        AND lower(p.role) IN ('owner', 'admin', 'manager', 'gerente')
    ) INTO v_is_manager;

    IF NOT v_is_manager THEN
      RAISE EXCEPTION 'forbidden_manager_required';
    END IF;
  END IF;

  IF v_order.status = 'received' THEN
    RETURN jsonb_build_object(
      'order_id', v_order.id,
      'status', 'received',
      'already_received', true
    );
  END IF;

  IF v_order.product_id IS NOT NULL AND COALESCE(v_order.quantity, 0) > 0 THEN
    UPDATE public.products
    SET stock_quantity = COALESCE(stock_quantity, 0) + v_order.quantity
    WHERE id = v_order.product_id
      AND tenant_id = v_order.tenant_id
    RETURNING stock_quantity INTO v_new_stock;
  END IF;

  UPDATE public.purchase_orders
  SET status = 'received'
  WHERE id = v_order.id
    AND tenant_id = v_order.tenant_id;

  RETURN jsonb_build_object(
    'order_id', v_order.id,
    'status', 'received',
    'already_received', false,
    'new_stock_quantity', v_new_stock
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.receive_purchase_order(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order(uuid) TO authenticated;
