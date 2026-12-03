# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans, live at bezpiecznefaktury.pl
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management and vendors (dostawcy) pages; settings page supports plan upgrades
- Vendor records carry CEIDG data: `ceidg_status`, `ceidg_checked_at`, and NIP
- Vendor bank accounts support Polish VAT White List (biała lista) verification via Ministry of Finance API; accounts have a `verified_on_white_list` flag plus last-check date

## Brand personality & voice

- UI copy is in Polish; the white-list verification UI uses English labels ("White List verified", "Not verified")
- Professional, production-grade invoicing SaaS tone

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- Plan-usage counter pattern: banner with text + progress bar; color states: default → amber (near limit) → red (limit reached); limit-reached banner includes inline CTA ("Zaktualizuj plan") linking to settings
- Plan-gated UI: Starter-only components render nothing for other plans
- Vendor profile page uses mapped label/value row cards ("Vendor Details", "Bank Accounts") — new fields fit the row pattern
- Status badge coloring convention: green = positive ("Aktywny", "White List verified"), grey = unverified/neutral ("Not verified"), red = negative, amber = warning
- Verification actions (CEIDG, white list): spinner while running; errors surface under the relevant row or as toast; missing NIP disables the button with a hint; warning toast when account isn't assigned to the vendor; status refreshes immediately after verification without extra refetch

## Decisions, constraints & rationale

- `"use client"` directive required on components using hooks; avoid hydration attribute mismatches
- Default stack only (shadcn/ui, lucide-react, Tailwind); no extra packages unless requested
- Vendor limit (25) comes from `maxVendorsContractors` in plan data (`plans` table) via a dedicated server endpoint; limit counts all vendors, deleting frees a slot
- Reuse existing usage API and counter patterns; new endpoints/hooks follow the invoice ones
- Invoice limit counts sent and accepted invoices
- White-list verification: MF White List API checked with vendor NIP + account number; result persisted on the account; audit table with company-scoped RLS records each check; an API endpoint verifies vendor accounts directly
- CEIDG verification: `lookup(nip)` hook returns found/error with `checkedAt`; vendor update path persists status and check time
- CEIDG/MF services can fail (not found, rate limiting, unassigned account) — errors are shown, not silently ignored

## Open questions & assumptions

- Which invoice statuses count toward the limit (assumed "sent" and "accepted"; unclear for "draft"/"rejected")
- Vendor limit assumed to count all vendors regardless of status
- Other plan tiers beyond Starter/Professional may exist
- App-code changes require deploy to appear live; DB changes are already live
- CEIDG status set assumed: Aktywny, Zawieszony, Wykreślony, Nieaktywny; rate-limit behavior of CEIDG/MF services not fully characterized
- White-list re-verification cadence (when to re-check previously verified accounts) not yet defined