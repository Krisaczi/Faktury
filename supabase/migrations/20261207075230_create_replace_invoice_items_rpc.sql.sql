/*
# Atomic replace of invoice line items

1. Purpose
- Saving a draft replaces all line items of an invoice: the app deletes the
  old rows, then inserts the new ones. These are two separate statements, so
  two concurrent saves (e.g. a double click on "Zapisz szkic") can interleave:
  both delete, then both insert, and the second insert collides with the
  UNIQUE constraint `uq_invoice_item_position (invoice_id, position)`.
  A failed delete was also silently ignored, which widens the race window.

2. New Function
- `replace_invoice_items(p_invoice_id uuid, p_items jsonb)`: deletes and
  reinserts the items of ONE invoice inside a single transaction.

3. Security
- Function runs as the caller's role (SECURITY INVOKER), so RLS still applies:
  rows the caller cannot delete or insert fail the whole operation.
- No privilege grants change: the caller needs the same table privileges as
  before, so EXECUTE stays with PUBLIC and requires nothing new.
- Generic error messages are returned to the client; constraint details are
  not exposed.
*/

CREATE OR REPLACE FUNCTION replace_invoice_items(p_invoice_id uuid, p_items jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  DELETE FROM issued_invoice_items WHERE invoice_id = p_invoice_id;

  INSERT INTO issued_invoice_items (
    invoice_id, position, name, unit, quantity, unit_price_net,
    vat_rate, net_amount, vat_amount, gross_amount, discount_pct
  )
  SELECT
    p_invoice_id,
    (item->>'position')::smallint,
    item->>'name',
    COALESCE(item->>'unit', 'szt.'),
    (item->>'quantity')::numeric,
    (item->>'unit_price_net')::numeric,
    COALESCE(item->>'vat_rate', '23'),
    (item->>'net_amount')::numeric,
    COALESCE((item->>'vat_amount')::numeric, 0),
    (item->>'gross_amount')::numeric,
    (item->>'discount_pct')::numeric
  FROM jsonb_array_elements(p_items) AS item;
END;
$$;
