/*
# Allow Starter plan companies to pass the invoicing access check

1. Modified functions
- `company_has_invoicing(p_company_id uuid)`: previously returned true only when
  the company's `product_type` was 'professional'. It now returns true for both
  'professional' and 'starter'. This function is used by the row-level security
  policies on `issued_invoices` and `issued_invoice_items` to decide who may
  create, edit or delete invoices.

2. Why
- Starter users could add customers but every invoice write (e.g. validating an
  invoice, which updates its status) failed with "new row violates row-level
  security policy for table issued_invoices" because the function rejected the
  Starter plan. Starter remains limited by the monthly invoice count, which is
  enforced separately by the application and the usage-limit logic.

3. Security
- No policies or grants change. The same rules still verify that the caller
  belongs to the company and has the owner/accountant role; only the list of
  allowed plans widens.

4. Notes
- The statement is a single CREATE OR REPLACE and is safe to re-run.
*/

CREATE OR REPLACE FUNCTION public.company_has_invoicing(p_company_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
SELECT COALESCE(
(SELECT product_type IN ('professional', 'starter')
FROM companies
WHERE id = p_company_id),
false
);
$function$;
