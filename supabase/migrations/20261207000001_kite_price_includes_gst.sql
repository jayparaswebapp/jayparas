-- =========================================================================
-- Kite prices INCLUDE GST (agreed 2026-12-07).
--
-- Line amount = qty × rate − party discount  →  that is what the customer
-- pays. GST is taken out of it, not added on top:
--   taxable = amount × 100 / (100 + GST%),  GST = amount − taxable
-- split CGST + SGST (same state) or IGST (other state) as before.
--
--   * invoices.price_includes_gst: true for kite bills from now on (and the
--     kite drafts not yet issued). Issued / cancelled bills keep false, so
--     their totals never change.
--   * Credit notes copy the flag from their bill.
--   * Order estimated total = Σ (qty × rate − discount), no GST added.
-- =========================================================================

ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS price_includes_gst boolean NOT NULL DEFAULT false;
ALTER TABLE public.sales_returns
  ADD COLUMN IF NOT EXISTS price_includes_gst boolean NOT NULL DEFAULT false;

-- New kite bill (or a draft switched to kite) → GST-inclusive.
CREATE OR REPLACE FUNCTION public.trg_invoice_price_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT'
     OR (NEW.business_line IS DISTINCT FROM OLD.business_line AND NEW.status = 'draft') THEN
    NEW.price_includes_gst := (NEW.business_line = 'kite');
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_invoice_price_mode ON public.invoices;
CREATE TRIGGER trg_invoice_price_mode
  BEFORE INSERT OR UPDATE OF business_line ON public.invoices
  FOR EACH ROW EXECUTE FUNCTION public.trg_invoice_price_mode();

CREATE OR REPLACE FUNCTION public.trg_sales_return_price_mode()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.price_includes_gst := coalesce(
    (SELECT i.price_includes_gst FROM public.invoices i WHERE i.id = NEW.invoice_id), false);
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS trg_sales_return_price_mode ON public.sales_returns;
CREATE TRIGGER trg_sales_return_price_mode
  BEFORE INSERT ON public.sales_returns
  FOR EACH ROW EXECUTE FUNCTION public.trg_sales_return_price_mode();

-- -------------------------------------------------------------------------
-- Bill totals. Inclusive lines: line_total = amount paid, line_subtotal =
-- taxable value (worked out from qty / rate / discount every time, so
-- recalculating twice gives the same result).
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._recompute_invoice_totals(p_invoice_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_inv public.invoices;
  v_seller_state text;
  v_intra boolean;
  v_subtotal numeric := 0;
  v_discount_total numeric := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_igst numeric := 0;
  v_extras numeric := 0;
  v_grand numeric := 0;
  v_round numeric := 0;
  v_line record;
  v_gross numeric;
  v_taxable numeric;
  v_tax numeric;
  v_half numeric;
BEGIN
  SELECT * INTO v_inv FROM public.invoices WHERE id = p_invoice_id;
  IF v_inv.id IS NULL THEN RETURN; END IF;

  IF v_inv.seller_snapshot IS NOT NULL THEN
    v_seller_state := v_inv.seller_snapshot->>'state';
  ELSE
    SELECT state INTO v_seller_state FROM public.company_info LIMIT 1;
  END IF;
  v_intra := v_inv.place_of_supply IS NOT NULL
         AND v_seller_state IS NOT NULL
         AND public._norm_state(v_inv.place_of_supply) = public._norm_state(v_seller_state);

  FOR v_line IN
    SELECT id, qty, rate, discount_pct, gst_pct, line_subtotal
    FROM public.invoice_lines
    WHERE invoice_id = p_invoice_id
    ORDER BY line_no
  LOOP
    v_discount_total := v_discount_total + round(v_line.qty * v_line.rate * v_line.discount_pct / 100, 2);

    IF v_inv.business_line = 'kite' AND v_line.gst_pct > 0 THEN
      IF v_inv.price_includes_gst THEN
        v_gross := round(v_line.qty * v_line.rate * (1 - v_line.discount_pct / 100), 2);
        v_taxable := round(v_gross * 100 / (100 + v_line.gst_pct), 2);
        v_tax := v_gross - v_taxable;
      ELSE
        v_taxable := v_line.line_subtotal;
        v_tax := round(v_taxable * v_line.gst_pct / 100, 2);
      END IF;
      v_subtotal := v_subtotal + v_taxable;
      IF v_intra THEN
        v_half := round(v_tax / 2, 2);
        UPDATE public.invoice_lines
          SET line_subtotal = v_taxable,
              line_cgst = v_half,
              line_sgst = v_tax - v_half,
              line_igst = 0,
              line_total = v_taxable + v_tax
          WHERE id = v_line.id;
        v_cgst := v_cgst + v_half;
        v_sgst := v_sgst + (v_tax - v_half);
      ELSE
        UPDATE public.invoice_lines
          SET line_subtotal = v_taxable,
              line_cgst = 0,
              line_sgst = 0,
              line_igst = v_tax,
              line_total = v_taxable + v_tax
          WHERE id = v_line.id;
        v_igst := v_igst + v_tax;
      END IF;
    ELSE
      -- No GST on this line: amount as is.
      v_gross := round(v_line.qty * v_line.rate * (1 - v_line.discount_pct / 100), 2);
      IF NOT v_inv.price_includes_gst THEN v_gross := v_line.line_subtotal; END IF;
      v_subtotal := v_subtotal + v_gross;
      UPDATE public.invoice_lines
        SET line_subtotal = v_gross, line_cgst = 0, line_sgst = 0, line_igst = 0,
            line_total = v_gross
        WHERE id = v_line.id;
    END IF;
  END LOOP;

  v_extras := coalesce(v_inv.packing_charges, 0) + coalesce(v_inv.delivery_charges, 0);
  v_grand := v_subtotal + v_cgst + v_sgst + v_igst + v_extras;
  v_round := round(v_grand) - v_grand;
  v_grand := v_grand + v_round;

  UPDATE public.invoices
  SET subtotal = v_subtotal,
      discount_total = v_discount_total,
      taxable_total = v_subtotal,
      cgst_total = v_cgst,
      sgst_total = v_sgst,
      igst_total = v_igst,
      round_off = v_round,
      grand_total = v_grand,
      intra_state = v_intra
  WHERE id = p_invoice_id;
END; $$;

-- Credit notes: same rule, flag copied from the bill.
CREATE OR REPLACE FUNCTION public._recompute_sales_return_totals(p_return_id uuid)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_ret public.sales_returns;
  v_seller_state text; v_intra boolean;
  v_subtotal numeric := 0; v_discount_total numeric := 0;
  v_cgst numeric := 0; v_sgst numeric := 0; v_igst numeric := 0;
  v_grand numeric := 0; v_round numeric := 0;
  v_line record; v_gross numeric; v_taxable numeric; v_tax numeric; v_half numeric;
BEGIN
  SELECT * INTO v_ret FROM public.sales_returns WHERE id = p_return_id;
  IF v_ret.id IS NULL THEN RETURN; END IF;
  IF v_ret.seller_snapshot IS NOT NULL THEN
    v_seller_state := v_ret.seller_snapshot->>'state';
  ELSE
    SELECT state INTO v_seller_state FROM public.company_info LIMIT 1;
  END IF;
  v_intra := v_ret.place_of_supply IS NOT NULL AND v_seller_state IS NOT NULL
         AND public._norm_state(v_ret.place_of_supply) = public._norm_state(v_seller_state);
  FOR v_line IN SELECT id, qty, rate, discount_pct, gst_pct, line_subtotal FROM public.sales_return_lines WHERE sales_return_id = p_return_id ORDER BY line_no LOOP
    v_discount_total := v_discount_total + round(v_line.qty * v_line.rate * v_line.discount_pct / 100, 2);
    IF v_ret.business_line = 'kite' AND v_line.gst_pct > 0 THEN
      IF v_ret.price_includes_gst THEN
        v_gross := round(v_line.qty * v_line.rate * (1 - v_line.discount_pct / 100), 2);
        v_taxable := round(v_gross * 100 / (100 + v_line.gst_pct), 2);
        v_tax := v_gross - v_taxable;
      ELSE
        v_taxable := v_line.line_subtotal;
        v_tax := round(v_taxable * v_line.gst_pct / 100, 2);
      END IF;
      v_subtotal := v_subtotal + v_taxable;
      IF v_intra THEN
        v_half := round(v_tax / 2, 2);
        UPDATE public.sales_return_lines SET line_subtotal = v_taxable, line_cgst = v_half, line_sgst = v_tax - v_half, line_igst = 0, line_total = v_taxable + v_tax WHERE id = v_line.id;
        v_cgst := v_cgst + v_half;
        v_sgst := v_sgst + (v_tax - v_half);
      ELSE
        UPDATE public.sales_return_lines SET line_subtotal = v_taxable, line_cgst = 0, line_sgst = 0, line_igst = v_tax, line_total = v_taxable + v_tax WHERE id = v_line.id;
        v_igst := v_igst + v_tax;
      END IF;
    ELSE
      v_gross := round(v_line.qty * v_line.rate * (1 - v_line.discount_pct / 100), 2);
      IF NOT v_ret.price_includes_gst THEN v_gross := v_line.line_subtotal; END IF;
      v_subtotal := v_subtotal + v_gross;
      UPDATE public.sales_return_lines SET line_subtotal = v_gross, line_cgst = 0, line_sgst = 0, line_igst = 0, line_total = v_gross WHERE id = v_line.id;
    END IF;
  END LOOP;
  v_grand := v_subtotal + v_cgst + v_sgst + v_igst;
  v_round := round(v_grand) - v_grand;
  v_grand := v_grand + v_round;
  UPDATE public.sales_returns SET subtotal = v_subtotal, discount_total = v_discount_total, taxable_total = v_subtotal, cgst_total = v_cgst, sgst_total = v_sgst, igst_total = v_igst, round_off = v_round, grand_total = v_grand, intra_state = v_intra WHERE id = p_return_id;
END; $$;

-- Order estimate: what the customer pays — qty × rate − discount (GST inside).
CREATE OR REPLACE FUNCTION public._recompute_order_total(p_order_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.orders o SET estimated_total = coalesce((
    SELECT round(sum(round(l.qty_ordered * l.rate * (1 - l.discount_pct / 100), 2)), 2)
    FROM public.order_lines l WHERE l.order_id = o.id), 0)
  WHERE o.id = p_order_id;
$$;

-- Kite drafts not yet issued follow the new rule; open orders re-estimated.
UPDATE public.invoices SET price_includes_gst = true
  WHERE business_line = 'kite' AND status = 'draft' AND deleted_at IS NULL;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id FROM public.invoices
            WHERE business_line = 'kite' AND status = 'draft' AND deleted_at IS NULL LOOP
    PERFORM public._recompute_invoice_totals(r.id);
  END LOOP;
  FOR r IN SELECT id FROM public.orders
            WHERE status IN ('new', 'packing', 'ready') AND deleted_at IS NULL LOOP
    PERFORM public._recompute_order_total(r.id);
  END LOOP;
END $$;
