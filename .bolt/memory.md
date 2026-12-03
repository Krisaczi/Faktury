# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management and vendors (dostawcy) pages
- Settings page supports plan upgrades
- Vendor records carry CEIDG data: `ceidg_status`, `ceidg_checked_at`, and NIP

## Brand personality & voice

- UI copy is in Polish (e.g., "Wystawiono X z 10 faktur...", "Osiągnięto limit 25 dodanych dostawców dla Twojego planu", "Zaktualizuj plan")
- Professional, production-grade invoicing SaaS tone

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- Plan-usage counter pattern: banner at top of page with text + progress bar; color states: default → amber (near limit) → red (limit reached)
- Limit-reached banner includes inline CTA ("Zaktualizuj plan") linking to settings for plan upgrade
- Plan-gated UI: Starter-only components render nothing for other plans (Professional sees no banner)
- Vendors counter mirrors the invoice form/admin invoices counter for consistency
- Vendor profile page has a "Vendor Details" card built as mapped rows of label/value pairs — new fields fit this row pattern
- Status badge coloring convention: green = positive ("Aktywny"), red = negative ("Zawieszony"/"Wykreślony"), amber = neutral/warning ("Nieaktywny")
- Inline action buttons show a spinner while running; errors surface as messages under the relevant row; missing prerequisites (e.g., no NIP) show a hint and disable the button

## Decisions, constraints & rationale

- `"use client"` directive required on any component using `useState`/`useEffect` to avoid Server Component errors
- Avoid hydration attribute mismatch warnings (e.g., `class`, `style` from server)
- Do not install additional UI/icon/theme packages beyond the default stack unless explicitly requested
- Use lucide-react for all icon/logo needs
- Vendor limit (25) comes from `maxVendorsContractors` in plan data stored in the `plans` table; a dedicated server endpoint reads plan + vendor count
- Vendor limit counts all added vendors (deleting a vendor frees a slot), consistent with DB-level enforcement when adding vendors
- Reuse existing usage API and counter patterns rather than duplicating data-fetching logic; new usage endpoints/hooks follow the invoice ones
- Invoice limit counts sent and accepted invoices toward the monthly limit
- CEIDG verification: existing `lookup(nip)` hook returns found/error with `checkedAt`; vendor update path persists status and check time; vendor data refreshes automatically after update, so no extra refetch needed
- CEIDG service can fail (company not in CEIDG, rate limiting) — errors are shown to the user rather than silently ignored
- Vendors without a NIP cannot be CEIDG-verified (button disabled with hint)

## Open questions & assumptions

- Exact invoice statuses counted toward the limit assumed to include at least "sent" and "accepted"; unclear if "draft" or "rejected" count
- Whether vendor limit counts all vendors regardless of any status (assumed yes)
- Other plan tiers beyond Starter and Professional may exist but not yet encountered
- App-code changes require deploy to appear on the live site
- CEIDG status values set is assumed to be: Aktywny, Zawieszony, Wykreślony, Nieaktywny; rate-limit behavior of the CEIDG service not fully characterized