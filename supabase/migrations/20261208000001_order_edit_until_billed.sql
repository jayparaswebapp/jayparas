-- =========================================================================
-- Orders can be edited until billed (agreed 2026-12-08).
--
-- save_order on an existing order now works while it is New, Packing or
-- Ready (and never billed / split). Packed qty is kept per product (capped
-- at the new qty) and the order goes back to Packing (or New if nothing is
-- packed) so packing re-checks it. Rates / discounts come from the client:
-- the order pad keeps the booked price for lines already on the order.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.save_order(
  p_id uuid, p_business_line business_line, p_customer_id uuid, p_notes text, p_lines jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_caller public.app_users := public._order_caller(false);
  v_order public.orders;
  v_line jsonb;
  v_no integer := 0;
  v_sku public.skus;
  v_packed jsonb := '{}'::jsonb;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'invalid_input';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.billing_customers WHERE id = p_customer_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'invalid_input';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.orders (order_number, business_line, customer_id, notes, created_by)
    VALUES ('ORD-' || lpad(nextval('public.order_number_seq')::text, 4, '0'),
            p_business_line, p_customer_id, nullif(btrim(p_notes), ''), v_caller.id)
    RETURNING * INTO v_order;
  ELSE
    SELECT * INTO v_order FROM public.orders WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
    IF v_order.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
    IF v_order.status NOT IN ('new', 'packing', 'ready') THEN RAISE EXCEPTION 'order_locked'; END IF;
    IF EXISTS (SELECT 1 FROM public.order_lines
                WHERE order_id = p_id AND (qty_billed > 0 OR qty_moved > 0)) THEN
      RAISE EXCEPTION 'order_locked';
    END IF;

    -- Remember packed qty per product.
    SELECT coalesce(jsonb_object_agg(sku_id::text, packed), '{}'::jsonb) INTO v_packed
      FROM (SELECT sku_id, sum(qty_packed) packed FROM public.order_lines
             WHERE order_id = p_id AND sku_id IS NOT NULL AND qty_packed > 0
             GROUP BY sku_id) x;

    UPDATE public.orders
      SET business_line = p_business_line, customer_id = p_customer_id,
          notes = nullif(btrim(p_notes), '')
      WHERE id = p_id RETURNING * INTO v_order;
    DELETE FROM public.order_lines WHERE order_id = p_id;
  END IF;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_no := v_no + 1;
    IF nullif(v_line->>'sku_id', '') IS NOT NULL THEN
      SELECT * INTO v_sku FROM public.skus WHERE id = (v_line->>'sku_id')::uuid AND deleted_at IS NULL;
      IF v_sku.id IS NULL OR v_sku.business_line <> p_business_line THEN RAISE EXCEPTION 'invalid_input'; END IF;
    END IF;
    BEGIN
      INSERT INTO public.order_lines (
        order_id, line_no, sku_id, sku_snapshot, description, hsn_code, uom,
        rate, discount_pct, gst_pct, qty_ordered, qty_packed
      ) VALUES (
        v_order.id, v_no,
        nullif(v_line->>'sku_id', '')::uuid,
        v_line->'sku_snapshot',
        coalesce(nullif(btrim(v_line->>'description'), ''), '—'),
        coalesce(btrim(v_line->>'hsn_code'), ''),
        coalesce(nullif(btrim(v_line->>'uom'), ''), 'Pcs'),
        (v_line->>'rate')::numeric,
        coalesce((v_line->>'discount_pct')::numeric, 0),
        CASE WHEN p_business_line = 'kite' THEN coalesce((v_line->>'gst_pct')::numeric, 0) ELSE 0 END,
        (v_line->>'qty')::numeric,
        least(coalesce((v_packed->>(v_line->>'sku_id'))::numeric, 0), (v_line->>'qty')::numeric)
      );
    EXCEPTION WHEN check_violation OR invalid_text_representation OR not_null_violation THEN
      RAISE EXCEPTION 'invalid_input';
    END;
    -- Packed qty of a product only counts once.
    IF nullif(v_line->>'sku_id', '') IS NOT NULL THEN
      v_packed := v_packed - (v_line->>'sku_id');
    END IF;
  END LOOP;

  IF p_id IS NOT NULL THEN
    UPDATE public.orders SET status = CASE
        WHEN EXISTS (SELECT 1 FROM public.order_lines WHERE order_id = p_id AND qty_packed > 0)
          THEN 'packing' ELSE 'new' END
      WHERE id = p_id;
  END IF;

  PERFORM public._recompute_order_total(v_order.id);
  SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;
  RETURN to_jsonb(v_order);
END; $$;
