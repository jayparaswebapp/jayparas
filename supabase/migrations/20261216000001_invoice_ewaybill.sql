-- =========================================================================
-- E-way bill details on bills (agreed 2026-12-16).
--
-- Transport details (Part B) and the e-way bill number live on the bill.
-- The app builds the e-way bill upload file (NIC bulk JSON) from the bill;
-- the e-way bill number from the portal is typed back and prints on the bill.
-- No portal password is stored anywhere.
-- =========================================================================
ALTER TABLE public.invoices
  ADD COLUMN IF NOT EXISTS trans_mode smallint NOT NULL DEFAULT 1,        -- 1 Road 2 Rail 3 Air 4 Ship
  ADD COLUMN IF NOT EXISTS vehicle_no text,
  ADD COLUMN IF NOT EXISTS transporter_name text,
  ADD COLUMN IF NOT EXISTS transporter_id text,                          -- transporter GSTIN / TRANSIN
  ADD COLUMN IF NOT EXISTS trans_doc_no text,                            -- LR / RR / AWB no.
  ADD COLUMN IF NOT EXISTS trans_doc_date date,
  ADD COLUMN IF NOT EXISTS trans_distance_km integer,
  ADD COLUMN IF NOT EXISTS ewb_no text,
  ADD COLUMN IF NOT EXISTS ewb_date date;

DO $$ BEGIN
  ALTER TABLE public.invoices ADD CONSTRAINT invoices_trans_chk CHECK (
    trans_mode BETWEEN 1 AND 4
    AND (trans_distance_km IS NULL OR trans_distance_km BETWEEN 0 AND 4000)
    AND (ewb_no IS NULL OR ewb_no ~ '^[0-9]{12}$'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Save transport details and / or the e-way bill number. Works on drafts and
-- issued bills (not cancelled). Owner / supervisor only.
CREATE OR REPLACE FUNCTION public.save_invoice_ewaybill(p_id uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_caller public.app_users := public._current_app_user();
  v_row public.invoices;
  v_ewb text := nullif(regexp_replace(coalesce(p_data->>'ewb_no', ''), '\s', '', 'g'), '');
BEGIN
  IF v_caller.role NOT IN ('super_admin', 'supervisor') THEN RAISE EXCEPTION 'permission_denied'; END IF;
  SELECT * INTO v_row FROM public.invoices WHERE id = p_id AND deleted_at IS NULL FOR UPDATE;
  IF v_row.id IS NULL THEN RAISE EXCEPTION 'not_found'; END IF;
  IF v_row.status = 'cancelled' THEN RAISE EXCEPTION 'invoice_cancelled'; END IF;
  IF v_ewb IS NOT NULL AND v_ewb !~ '^[0-9]{12}$' THEN RAISE EXCEPTION 'ewb_no_invalid'; END IF;

  PERFORM public._bind_audit_context(v_caller.id, '');
  BEGIN
    UPDATE public.invoices SET
      trans_mode = coalesce(nullif(p_data->>'trans_mode', '')::smallint, 1),
      vehicle_no = nullif(upper(regexp_replace(coalesce(p_data->>'vehicle_no', ''), '[^A-Za-z0-9]', '', 'g')), ''),
      transporter_name = nullif(btrim(coalesce(p_data->>'transporter_name', '')), ''),
      transporter_id = nullif(upper(btrim(coalesce(p_data->>'transporter_id', ''))), ''),
      trans_doc_no = nullif(btrim(coalesce(p_data->>'trans_doc_no', '')), ''),
      trans_doc_date = nullif(p_data->>'trans_doc_date', '')::date,
      trans_distance_km = nullif(p_data->>'trans_distance_km', '')::integer,
      ewb_no = v_ewb,
      ewb_date = CASE WHEN v_ewb IS NULL THEN NULL
                      ELSE coalesce(nullif(p_data->>'ewb_date', '')::date, ewb_date, current_date) END
    WHERE id = p_id
    RETURNING * INTO v_row;
  EXCEPTION WHEN check_violation OR invalid_text_representation OR datetime_field_overflow
            OR invalid_datetime_format THEN
    RAISE EXCEPTION 'invalid_input';
  END;
  RETURN to_jsonb(v_row);
END; $$;

REVOKE EXECUTE ON FUNCTION public.save_invoice_ewaybill(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_invoice_ewaybill(uuid, jsonb) TO authenticated;
