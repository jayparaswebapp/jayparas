-- Make bill from a Ready order: bill lines in A–Z order of the product name,
-- so the packed goods are easy to match against the bill.
-- Only the ORDER BY of the line aggregates changes; everything else is as in
-- 20261208000001_order_edit_until_billed.sql.

CREATE OR REPLACE FUNCTION public.create_invoice_from_order(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_caller public.app_users := public._order_caller(true);
  v_order public.orders;
  v_new public.orders;
  v_state text;
  v_lines jsonb;
  v_link_lines jsonb;
  v_invoice jsonb;
BEGIN
  SELECT * INTO v_order FROM public.orders WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF v_order.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF v_order.status <> 'ready' THEN RAISE EXCEPTION 'order_not_ready'; END IF;

  SELECT jsonb_agg(jsonb_build_object(
           'sku_id', l.sku_id,
           'sku_snapshot', l.sku_snapshot,
           'description', l.description,
           'hsn_code', l.hsn_code,
           'qty', l.qty_packed,
           'uom', l.uom,
           'rate', l.rate,
           'discount_pct', l.discount_pct,
           'gst_pct', l.gst_pct)
           ORDER BY lower(btrim(l.description)), l.line_no),
         jsonb_agg(jsonb_build_object('line_id', l.id, 'qty', l.qty_packed)
           ORDER BY lower(btrim(l.description)), l.line_no)
    INTO v_lines, v_link_lines
    FROM public.order_lines l WHERE l.order_id = p_id AND l.qty_packed > 0;
  IF v_lines IS NULL THEN RAISE EXCEPTION 'order_nothing_packed'; END IF;

  SELECT state INTO v_state FROM public.billing_customers WHERE id = v_order.customer_id;
  IF public._norm_state(v_state) IS NULL THEN RAISE EXCEPTION 'party_state_required'; END IF;

  v_invoice := public.create_invoice_draft(
    jsonb_build_object(
      'business_line', v_order.business_line,
      'customer_id', v_order.customer_id,
      'invoice_date', current_date,
      'place_of_supply', coalesce(v_state, ''),
      'notes', 'Order ' || v_order.order_number
    ),
    v_lines
  );

  INSERT INTO public.order_invoices (order_id, invoice_id, lines)
    VALUES (p_id, (v_invoice->>'id')::uuid, v_link_lines);

  IF EXISTS (SELECT 1 FROM public.order_lines
              WHERE order_id = p_id AND qty_ordered - qty_billed - qty_moved - qty_packed > 0) THEN
    INSERT INTO public.orders (order_number, business_line, customer_id, notes, created_by, parent_order_id)
    VALUES ('ORD-' || lpad(nextval('public.order_number_seq')::text, 4, '0'),
            v_order.business_line, v_order.customer_id,
            'Pending from ' || v_order.order_number, v_caller.id, p_id)
    RETURNING * INTO v_new;

    INSERT INTO public.order_lines (
      order_id, line_no, sku_id, sku_snapshot, description, hsn_code, uom,
      rate, discount_pct, gst_pct, qty_ordered)
    SELECT v_new.id, row_number() OVER (ORDER BY l.line_no), l.sku_id, l.sku_snapshot,
           l.description, l.hsn_code, l.uom, l.rate, l.discount_pct, l.gst_pct,
           l.qty_ordered - l.qty_billed - l.qty_moved - l.qty_packed
      FROM public.order_lines l
     WHERE l.order_id = p_id AND l.qty_ordered - l.qty_billed - l.qty_moved - l.qty_packed > 0;

    PERFORM public._recompute_order_total(v_new.id);
  END IF;

  UPDATE public.order_lines
     SET qty_moved = qty_ordered - qty_billed - qty_packed,
         qty_billed = qty_billed + qty_packed,
         qty_packed = 0
   WHERE order_id = p_id;
  UPDATE public.orders SET status = 'billed' WHERE id = p_id;

  RETURN v_invoice || jsonb_build_object(
    'pending_order_id', v_new.id, 'pending_order_number', v_new.order_number);
END; $function$;
