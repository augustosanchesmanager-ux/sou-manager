BEGIN;

-- ============================================================================
-- Bloco A (P0 — Estoque 360 & Tenant Guard):
--   1. Ensure Estoque 360 columns on public.products (idempotent).
--   2. Ensure public.inventory_movements table + RLS + expanded CHECKs.
--   3. Harden public.apply_inventory_sale_for_comanda with explicit tenant check (GAP-03).
--   4. Add transactional RPCs for Estoque 360 (GAP-02 / Q-01):
--      - public.stock_record_purchase_entry
--      - public.stock_record_internal_consumption
--      - public.stock_adjust_inventory_with_pin (server-side fail-closed PIN)
--   5. Enforce ADR-012 grants: REVOKE FROM PUBLIC & anon, GRANT TO authenticated.
-- ============================================================================

-- 1. Estoque 360 columns on public.products (idempotent)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS brand TEXT,
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'sale',
  ADD COLUMN IF NOT EXISTS commission_rate NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS supplier_id UUID,
  ADD COLUMN IF NOT EXISTS supplier_name TEXT,
  ADD COLUMN IF NOT EXISTS is_combo BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS combo_items JSONB;

-- 2. Ensure public.inventory_movements exists with RLS and supports Estoque 360 movement types
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL,
  quantity_delta INTEGER NOT NULL CHECK (quantity_delta <> 0),
  quantity_before INTEGER NOT NULL CHECK (quantity_before >= 0),
  quantity_after INTEGER NOT NULL CHECK (quantity_after >= 0),
  source_type TEXT NOT NULL,
  source_id UUID NOT NULL,
  idempotency_key TEXT,
  reason TEXT,
  created_by_user_id UUID NOT NULL REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_movement_type_check;
ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_movement_type_check CHECK (
    movement_type IN (
      'sale',
      'return',
      'reversal',
      'adjustment',
      'purchase',
      'manual_correction',
      'internal_consumption',
      'inventory_adjustment',
      'loss'
    )
  );

ALTER TABLE public.inventory_movements
  DROP CONSTRAINT IF EXISTS inventory_movements_source_type_check;
ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_source_type_check CHECK (
    source_type IN (
      'comanda',
      'financial_reversal',
      'manual',
      'purchase_order',
      'internal_consumption',
      'inventory_adjustment',
      'local_storage_migration'
    )
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_movements_tenant_idempotency
ON public.inventory_movements(tenant_id, idempotency_key)
WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_inventory_movements_product_created
ON public.inventory_movements(tenant_id, product_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_source
ON public.inventory_movements(tenant_id, source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_type_created
ON public.inventory_movements(tenant_id, movement_type, created_at DESC);

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "inventory_movements_select_by_tenant_or_superadmin"
ON public.inventory_movements;

CREATE POLICY "inventory_movements_select_by_tenant_or_superadmin"
ON public.inventory_movements
FOR SELECT
TO authenticated
USING (
  public.current_is_super_admin_from_auth_uid()
  OR tenant_id = public.current_tenant_id_from_auth_uid()
);

REVOKE ALL ON TABLE public.inventory_movements FROM anon;
REVOKE ALL ON TABLE public.inventory_movements FROM authenticated;
GRANT SELECT ON TABLE public.inventory_movements TO authenticated;

-- 3. Harden apply_inventory_sale_for_comanda with explicit tenant ownership check (GAP-03)
CREATE OR REPLACE FUNCTION public.apply_inventory_sale_for_comanda(
  p_tenant_id UUID,
  p_comanda_id UUID,
  p_source_idempotency_key TEXT,
  p_created_by_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_item RECORD;
  v_product RECORD;
  v_existing_movement RECORD;
  v_inventory_key TEXT;
  v_quantity_before INTEGER;
  v_quantity_after INTEGER;
  v_created_count INTEGER := 0;
  v_idempotent_count INTEGER := 0;
  v_product_count INTEGER := 0;
BEGIN
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario autenticado obrigatorio';
  END IF;
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id obrigatorio para baixa de estoque';
  END IF;
  IF p_comanda_id IS NULL THEN
    RAISE EXCEPTION 'comanda_id obrigatorio para baixa de estoque';
  END IF;
  IF p_created_by_user_id IS NULL THEN
    RAISE EXCEPTION 'created_by_user_id obrigatorio para baixa de estoque';
  END IF;
  IF p_created_by_user_id IS DISTINCT FROM v_auth_uid THEN
    RAISE EXCEPTION 'Usuario de baixa de estoque nao corresponde ao usuario autenticado';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_auth_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false)
     AND v_auth_tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Tenant nao autorizado para baixa de estoque';
  END IF;

  PERFORM 1
  FROM public.comandas c
  WHERE c.id = p_comanda_id
    AND c.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Comanda nao encontrada para este tenant na baixa de estoque';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.comanda_items ci
    WHERE ci.comanda_id = p_comanda_id
      AND ci.tenant_id = p_tenant_id
      AND ci.product_id IS NOT NULL
      AND COALESCE(ci.quantity, 0) <= 0
  ) THEN
    RAISE EXCEPTION 'Item de produto com quantidade invalida na comanda';
  END IF;

  FOR v_item IN
    SELECT
      ci.product_id,
      SUM(COALESCE(ci.quantity, 0))::INTEGER AS quantity,
      jsonb_agg(
        jsonb_build_object(
          'comanda_item_id', ci.id,
          'quantity', ci.quantity,
          'unit_price', ci.unit_price,
          'product_name', ci.product_name
        )
        ORDER BY ci.created_at, ci.id
      ) AS source_items
    FROM public.comanda_items ci
    WHERE ci.comanda_id = p_comanda_id
      AND ci.tenant_id = p_tenant_id
      AND ci.product_id IS NOT NULL
    GROUP BY ci.product_id
  LOOP
    v_product_count := v_product_count + 1;
    v_inventory_key := 'inventory-sale-comanda:' || p_tenant_id::TEXT || ':' || p_comanda_id::TEXT || ':' || v_item.product_id::TEXT;

    SELECT im.id, im.source_type, im.source_id, im.product_id, im.movement_type
    INTO v_existing_movement
    FROM public.inventory_movements im
    WHERE im.tenant_id = p_tenant_id
      AND im.idempotency_key = v_inventory_key
    LIMIT 1;

    IF FOUND THEN
      IF v_existing_movement.source_type IS DISTINCT FROM 'comanda'
         OR v_existing_movement.source_id IS DISTINCT FROM p_comanda_id
         OR v_existing_movement.product_id IS DISTINCT FROM v_item.product_id
         OR v_existing_movement.movement_type IS DISTINCT FROM 'sale' THEN
        RAISE EXCEPTION 'Chave de idempotencia de estoque ja utilizada em outro movimento';
      END IF;

      v_idempotent_count := v_idempotent_count + 1;
      CONTINUE;
    END IF;

    SELECT p.id, p.tenant_id, COALESCE(p.stock_quantity, 0)::INTEGER AS stock_quantity, p.name
    INTO v_product
    FROM public.products p
    WHERE p.id = v_item.product_id
      AND p.tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto da comanda nao encontrado para este tenant: %', v_item.product_id;
    END IF;

    IF v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Quantidade agregada invalida para produto %', v_item.product_id;
    END IF;

    v_quantity_before := v_product.stock_quantity;

    IF v_quantity_before < v_item.quantity THEN
      RAISE EXCEPTION 'Estoque insuficiente para o produto %. Disponivel: %, solicitado: %',
        COALESCE(v_product.name, v_item.product_id::TEXT),
        v_quantity_before,
        v_item.quantity;
    END IF;

    v_quantity_after := v_quantity_before - v_item.quantity;

    UPDATE public.products
    SET stock_quantity = v_quantity_after,
        updated_at = now()
    WHERE id = v_item.product_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      quantity_delta,
      quantity_before,
      quantity_after,
      source_type,
      source_id,
      idempotency_key,
      reason,
      created_by_user_id,
      metadata
    ) VALUES (
      p_tenant_id,
      v_item.product_id,
      'sale',
      -v_item.quantity,
      v_quantity_before,
      v_quantity_after,
      'comanda',
      p_comanda_id,
      v_inventory_key,
      'Baixa automatica por fechamento financeiro de comanda',
      p_created_by_user_id,
      jsonb_build_object(
        'comanda_id', p_comanda_id,
        'tenant_id', p_tenant_id,
        'product_name', v_product.name,
        'source_idempotency_key', NULLIF(BTRIM(COALESCE(p_source_idempotency_key, '')), ''),
        'items', COALESCE(v_item.source_items, '[]'::jsonb)
      )
    );

    v_created_count := v_created_count + 1;

    IF to_regprocedure('public.check_minimum_stock(uuid)') IS NOT NULL THEN
      EXECUTE 'SELECT public.check_minimum_stock($1)' USING v_item.product_id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'comanda_id', p_comanda_id,
    'product_count', v_product_count,
    'created_count', v_created_count,
    'idempotent_count', v_idempotent_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_inventory_sale_for_comanda(UUID, UUID, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.apply_inventory_sale_for_comanda(UUID, UUID, TEXT, UUID) FROM anon;

-- 4a. Transactional Purchase Entry with Weighted Average Cost (Q-01 / GAP-02)
CREATE OR REPLACE FUNCTION public.stock_record_purchase_entry(
  p_tenant_id UUID,
  p_product_id UUID,
  p_quantity INTEGER,
  p_unit_cost NUMERIC,
  p_supplier_id UUID DEFAULT NULL,
  p_supplier_name TEXT DEFAULT NULL,
  p_invoice_number TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_product RECORD;
  v_balance_before INTEGER;
  v_new_quantity INTEGER;
  v_new_avg_cost NUMERIC;
  v_movement_id UUID;
  v_reason TEXT;
BEGIN
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario autenticado obrigatorio';
  END IF;
  IF p_tenant_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id e product_id sao obrigatorios';
  END IF;
  IF COALESCE(p_quantity, 0) <= 0 THEN
    RAISE EXCEPTION 'Quantidade de entrada deve ser maior que zero';
  END IF;
  IF COALESCE(p_unit_cost, -1) < 0 THEN
    RAISE EXCEPTION 'Custo unitario nao pode ser negativo';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_auth_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false)
     AND v_auth_tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Tenant nao autorizado para entrada de estoque';
  END IF;

  SELECT p.id, p.name, COALESCE(p.stock_quantity, 0)::INTEGER AS stock_quantity, COALESCE(p.cost_price, 0)::NUMERIC AS cost_price
  INTO v_product
  FROM public.products p
  WHERE p.id = p_product_id
    AND p.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto nao localizado para entrada de estoque.';
  END IF;

  v_balance_before := v_product.stock_quantity;
  v_new_quantity := v_balance_before + p_quantity;
  IF v_balance_before <= 0 THEN
    v_new_avg_cost := ROUND(p_unit_cost::NUMERIC, 2);
  ELSE
    v_new_avg_cost := ROUND(((v_balance_before * v_product.cost_price) + (p_quantity * p_unit_cost)) / v_new_quantity, 2);
  END IF;

  UPDATE public.products
  SET stock_quantity = v_new_quantity,
      cost_price = v_new_avg_cost,
      supplier_id = COALESCE(p_supplier_id, supplier_id),
      supplier_name = COALESCE(NULLIF(BTRIM(p_supplier_name), ''), supplier_name),
      updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  v_reason := CASE
    WHEN NULLIF(BTRIM(COALESCE(p_invoice_number, '')), '') IS NOT NULL
      THEN 'NF/Pedido: ' || BTRIM(p_invoice_number) || ' | ' || COALESCE(p_notes, '')
    ELSE COALESCE(NULLIF(BTRIM(COALESCE(p_notes, '')), ''), 'Entrada de mercadoria')
  END;

  INSERT INTO public.inventory_movements (
    tenant_id,
    product_id,
    movement_type,
    quantity_delta,
    quantity_before,
    quantity_after,
    source_type,
    source_id,
    idempotency_key,
    reason,
    created_by_user_id,
    metadata
  ) VALUES (
    p_tenant_id,
    p_product_id,
    'purchase',
    p_quantity,
    v_balance_before,
    v_new_quantity,
    'purchase_order',
    p_product_id,
    NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), ''),
    v_reason,
    v_auth_uid,
    jsonb_build_object(
      'product_name', v_product.name,
      'unit_cost', p_unit_cost,
      'total_cost', ROUND((p_unit_cost * p_quantity)::NUMERIC, 2),
      'new_average_cost', v_new_avg_cost,
      'supplier_id', p_supplier_id,
      'supplier_name', p_supplier_name,
      'invoice_number', p_invoice_number
    )
  ) RETURNING id INTO v_movement_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_quantity', v_new_quantity,
    'new_average_cost', v_new_avg_cost,
    'movement_id', v_movement_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stock_record_purchase_entry(UUID, UUID, INTEGER, NUMERIC, UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stock_record_purchase_entry(UUID, UUID, INTEGER, NUMERIC, UUID, TEXT, TEXT, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.stock_record_purchase_entry(UUID, UUID, INTEGER, NUMERIC, UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 4b. Transactional Internal Consumption (Q-01 / GAP-02)
CREATE OR REPLACE FUNCTION public.stock_record_internal_consumption(
  p_tenant_id UUID,
  p_product_id UUID,
  p_quantity INTEGER,
  p_staff_id UUID DEFAULT NULL,
  p_staff_name TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_product RECORD;
  v_balance_before INTEGER;
  v_new_quantity INTEGER;
  v_movement_id UUID;
  v_reason TEXT;
BEGIN
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario autenticado obrigatorio';
  END IF;
  IF p_tenant_id IS NULL OR p_product_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id e product_id sao obrigatorios';
  END IF;
  IF COALESCE(p_quantity, 0) <= 0 THEN
    RAISE EXCEPTION 'Quantidade de consumo interno deve ser maior que zero';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_auth_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false)
     AND v_auth_tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Tenant nao autorizado para consumo interno';
  END IF;

  SELECT p.id, p.name, COALESCE(p.stock_quantity, 0)::INTEGER AS stock_quantity, COALESCE(p.cost_price, 0)::NUMERIC AS cost_price
  INTO v_product
  FROM public.products p
  WHERE p.id = p_product_id
    AND p.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insumo nao encontrado para retirada.';
  END IF;

  v_balance_before := v_product.stock_quantity;
  IF v_balance_before < p_quantity THEN
    RAISE EXCEPTION 'Estoque insuficiente. Saldo atual: %', v_balance_before;
  END IF;

  v_new_quantity := v_balance_before - p_quantity;

  UPDATE public.products
  SET stock_quantity = v_new_quantity,
      updated_at = now()
  WHERE id = p_product_id
    AND tenant_id = p_tenant_id;

  v_reason := CASE
    WHEN NULLIF(BTRIM(COALESCE(p_notes, '')), '') IS NOT NULL
      THEN '[Consumo Bancada] ' || BTRIM(p_notes)
    ELSE 'Retirada de bancada por ' || COALESCE(NULLIF(BTRIM(COALESCE(p_staff_name, '')), ''), 'colaborador')
  END;

  INSERT INTO public.inventory_movements (
    tenant_id,
    product_id,
    movement_type,
    quantity_delta,
    quantity_before,
    quantity_after,
    source_type,
    source_id,
    idempotency_key,
    reason,
    created_by_user_id,
    metadata
  ) VALUES (
    p_tenant_id,
    p_product_id,
    'internal_consumption',
    -p_quantity,
    v_balance_before,
    v_new_quantity,
    'internal_consumption',
    p_product_id,
    NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), ''),
    v_reason,
    v_auth_uid,
    jsonb_build_object(
      'product_name', v_product.name,
      'unit_cost', v_product.cost_price,
      'total_cost', ROUND((v_product.cost_price * p_quantity)::NUMERIC, 2),
      'staff_id', p_staff_id,
      'staff_name', p_staff_name
    )
  ) RETURNING id INTO v_movement_id;

  IF to_regprocedure('public.check_minimum_stock(uuid)') IS NOT NULL THEN
    EXECUTE 'SELECT public.check_minimum_stock($1)' USING p_product_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'new_quantity', v_new_quantity,
    'movement_id', v_movement_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stock_record_internal_consumption(UUID, UUID, INTEGER, UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stock_record_internal_consumption(UUID, UUID, INTEGER, UUID, TEXT, TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.stock_record_internal_consumption(UUID, UUID, INTEGER, UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 4c. Transactional Inventory Adjustment with Fail-Closed Manager PIN (Q-01, Q-02 / GAP-01, GAP-02)
CREATE OR REPLACE FUNCTION public.stock_adjust_inventory_with_pin(
  p_tenant_id UUID,
  p_manager_pin TEXT,
  p_items JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_uid UUID := auth.uid();
  v_auth_tenant_id UUID;
  v_is_super_admin BOOLEAN := false;
  v_pin_valid BOOLEAN := false;
  v_elem JSONB;
  v_product RECORD;
  v_product_id UUID;
  v_counted INTEGER;
  v_delta INTEGER;
  v_div_value NUMERIC;
  v_reason TEXT;
  v_adjusted_count INTEGER := 0;
  v_total_divergence NUMERIC := 0;
BEGIN
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Usuario autenticado obrigatorio';
  END IF;
  IF p_tenant_id IS NULL THEN
    RAISE EXCEPTION 'tenant_id obrigatorio';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Lista de itens para ajuste invalida';
  END IF;

  SELECT public.current_tenant_id_from_auth_uid(), public.current_is_super_admin_from_auth_uid()
  INTO v_auth_tenant_id, v_is_super_admin;

  IF NOT COALESCE(v_is_super_admin, false)
     AND v_auth_tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'Tenant nao autorizado para ajuste de inventario';
  END IF;

  -- Server-side fail-closed PIN verification
  SELECT public.validate_audit_pin(p_manager_pin, p_tenant_id) INTO v_pin_valid;
  IF v_pin_valid IS NOT TRUE THEN
    RAISE EXCEPTION 'PIN do Gestor invalido ou nao autorizado.';
  END IF;

  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_elem->>'product_id')::UUID;
    v_counted := (v_elem->>'counted_quantity')::INTEGER;
    v_reason := NULLIF(BTRIM(COALESCE(v_elem->>'reason', '')), '');

    IF v_counted < 0 THEN
      RAISE EXCEPTION 'Quantidade contada nao pode ser negativa para o produto %', v_product_id;
    END IF;

    SELECT p.id, p.name, COALESCE(p.stock_quantity, 0)::INTEGER AS stock_quantity, COALESCE(p.cost_price, 0)::NUMERIC AS cost_price
    INTO v_product
    FROM public.products p
    WHERE p.id = v_product_id
      AND p.tenant_id = p_tenant_id
    FOR UPDATE;

    IF NOT FOUND THEN
      CONTINUE;
    END IF;

    v_delta := v_counted - v_product.stock_quantity;
    IF v_delta = 0 THEN
      CONTINUE;
    END IF;

    v_div_value := ROUND((v_delta * v_product.cost_price)::NUMERIC, 2);

    UPDATE public.products
    SET stock_quantity = v_counted,
        updated_at = now()
    WHERE id = v_product_id
      AND tenant_id = p_tenant_id;

    INSERT INTO public.inventory_movements (
      tenant_id,
      product_id,
      movement_type,
      quantity_delta,
      quantity_before,
      quantity_after,
      source_type,
      source_id,
      reason,
      created_by_user_id,
      metadata
    ) VALUES (
      p_tenant_id,
      v_product_id,
      'inventory_adjustment',
      v_delta,
      v_product.stock_quantity,
      v_counted,
      'inventory_adjustment',
      v_product_id,
      COALESCE(
        v_reason,
        CASE WHEN v_delta < 0 THEN 'Falta constatada em inventario fisico' ELSE 'Sobra constatada em inventario fisico' END
      ),
      v_auth_uid,
      jsonb_build_object(
        'product_name', v_product.name,
        'unit_cost', v_product.cost_price,
        'total_cost', v_div_value,
        'authorized_by_pin', true
      )
    );

    v_adjusted_count := v_adjusted_count + 1;
    v_total_divergence := v_total_divergence + v_div_value;
  END LOOP;

  RETURN jsonb_build_object(
    'success', true,
    'adjusted_count', v_adjusted_count,
    'total_divergence_value', ROUND(v_total_divergence::NUMERIC, 2),
    'message', v_adjusted_count::TEXT || ' item(ns) ajustado(s) com sucesso via PIN do Gestor.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.stock_adjust_inventory_with_pin(UUID, TEXT, JSONB) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stock_adjust_inventory_with_pin(UUID, TEXT, JSONB) FROM anon;
GRANT EXECUTE ON FUNCTION public.stock_adjust_inventory_with_pin(UUID, TEXT, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
