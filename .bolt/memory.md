# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management and vendors (dostawcy) pages
- Settings page supports plan upgrades

## Brand personality & voice

- UI copy is in Polish (e.g., "Wystawiono X z 10 faktur...", "Osiągnięto limit 25 dodanych dostawców dla Twojego planu", "Zaktualizuj plan")
- Professional, production-grade invoicing SaaS tone

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- Plan-usage counter pattern: banner at top of page with text + progress bar; color states: default → amber (near limit) → red (limit reached)
- Limit-reached banner includes inline CTA ("Zaktualizuj plan") linking to settings for plan upgrade
- Plan-gated UI: Starter-only components render nothing for other plans (Professional sees no banner)
- Vendors counter mirrors the invoice form/admin invoices counter for consistency

## Decisions, constraints & rationale

- `"use client"` directive required on any component using `useState`/`useEffect` to avoid Server Component errors
- Avoid hydration attribute mismatch warnings (e.g., `class`, `style` from server)
- Do not install additional UI/icon/theme packages beyond the default stack unless explicitly requested
- Use lucide-react for all icon/logo needs
- Vendor limit (25) comes from `maxVendorsContractors` in plan data stored in the `plans` table; a dedicated server endpoint reads plan + vendor count
- Vendor limit counts all added vendors (deleting a vendor frees a slot), consistent with DB-level enforcement when adding vendors
- Reuse existing usage API and counter patterns rather than duplicating data-fetching logic; new usage endpoints/hooks follow the invoice ones
- Invoice limit counts sent and accepted invoices toward the monthly limit

## Open questions & assumptions

- Exact invoice statuses counted toward the limit assumed to include at least "sent" and "accepted"; unclear if "draft" or "rejected" count
- Whether vendor limit counts all vendors regardless of any status (assumed yes)
- Other plan tiers beyond Starter and Professional may exist but not yet encountered
- App-code changes require deploy to appear on the live site