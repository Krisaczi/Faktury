/*
# Allow all company members to delete their company's invoices

1. Plain-English explanation
- Users deleting a draft ("Zapisz szkic") got "Nie masz uprawnienia do usunięcia
  tego szkicu." because the only DELETE policy on `issued_invoices` allowed the
  global owner account (`is_caller_owner()`) to delete. Regular company members
  (owner/accountant of their own company) passed the app-level check but the
  database silently deleted 0 rows.
- This migration widens DELETE on `issued_invoices` to any company member
  (via `get_user_company_id()`), matching the app-level rule
  `canDeleteInvoice()` ("any authenticated company member can delete invoices").
- Scope stays tenant-safe: a member can only delete rows of their own company.

2. Modified tables
- `issued_invoices`: DELETE policy replaced.

3. Security changes
- DROP policy "Owner can delete issued invoices".
- CREATE policy "Company members can delete issued invoices" FOR DELETE
  TO authenticated USING (company_id = get_user_company_id()).
- No grants change: authenticated already holds DELETE on the table.

4. Important notes
- Applies to all statuses; the app layer already restricts deletion to drafts
  (`deleteDraft` filters `.eq('status', 'draft')`).
- Idempotent via DROP POLICY IF EXISTS.
*/

DROP POLICY IF EXISTS "Owner can delete issued invoices" ON issued_invoices;

CREATE POLICY "Company members can delete issued invoices"
ON issued_invoices FOR DELETE
TO authenticated
USING (company_id = get_user_company_id());
