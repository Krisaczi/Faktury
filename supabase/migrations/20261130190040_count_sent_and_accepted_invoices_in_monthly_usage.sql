/*
# Count sent and accepted invoices toward the monthly invoice limit

1. Changes
- `get_monthly_invoice_usage` previously counted only invoices with status
  `issued` or `ready_for_ksef`. In practice an invoice that was successfully
  sent to KSeF moves on to `sent_to_ksef` and then `accepted`, which dropped it
  out of the monthly count — a company that issued 2 invoices saw "0 of 10".
- The count now includes every status that consumed a monthly slot:
  `issued`, `ready_for_ksef`, `sent_to_ksef` and `accepted`.
- Drafts, cancelled and KSeF-rejected invoices still do not count.

2. Security
- Function signature, SECURITY DEFINER setting, search path and grants unchanged.

3. Notes
- Idempotent: safe to re-run.
*/

CREATE OR REPLACE FUNCTION public.get_monthly_invoice_usage(p_company_id uuid)
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
SELECT json_build_object(
'issued_count', (
SELECT count(*)::int
FROM issued_invoices
WHERE company_id = p_company_id
AND status IN ('issued', 'ready_for_ksef', 'sent_to_ksef', 'accepted')
AND created_at >= date_trunc('month', now())
AND created_at < date_trunc('month', now() + interval '1 month')
),
'override_extra', COALESCE((
SELECT sum(extra_invoices)::int
FROM invoice_usage_overrides
WHERE company_id = p_company_id
AND active = true
AND (expires_at IS NULL OR expires_at > now())
AND created_at >= date_trunc('month', now())
), 0),
'override_consumed', COALESCE((
SELECT sum(consumed)::int
FROM invoice_usage_overrides
WHERE company_id = p_company_id
AND active = true
AND (expires_at IS NULL OR expires_at > now())
AND created_at >= date_trunc('month', now())
), 0),
'period_start', date_trunc('month', now()),
'period_end', date_trunc('month', now() + interval '1 month')
);
$function$;
