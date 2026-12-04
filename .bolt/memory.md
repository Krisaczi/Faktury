# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans, live at bezpiecznefaktury.pl
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management and vendors (dostawcy) pages; settings page supports plan upgrades
- Vendor records carry CEIDG data: `ceidg_status`, `ceidg_checked_at`, and NIP
- Vendor bank accounts support Polish VAT White List (biała lista) verification via Ministry of Finance API; accounts have a `verified_on_white_list` flag plus last-check date
- Invoices have risk-flags: Add Flag Dialog with type + severity, flags rendered as detail cards/badges; automated risk-check engine runs on upload/parsing and creates Polish-labeled flags

## Brand personality & voice

- UI copy in Polish; white-list verification UI uses English labels ("White List verified", "Not verified")
- Professional, production-grade invoicing SaaS tone
- Enum values shown in dropdowns/detail views use user-facing Polish while stored DB values stay in English (display-only translation pattern)

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- Plan-usage counter pattern: banner with text + progress bar; color states: default → amber (near limit) → red (limit reached); limit-reached banner has inline CTA ("Zaktualizuj plan") linking to settings
- Plan-gated UI: Starter-only components render nothing for other plans
- Vendor profile page uses mapped label/value row cards ("Vendor Details", "Bank Accounts") — new fields fit the row pattern
- Status badge coloring: green = positive ("Aktywny", "White List verified"), grey = unverified/neutral, red = negative, amber = warning
- Verification actions (CEIDG, white list): spinner while running; errors surface under the relevant row or as toast; missing NIP disables button with hint; warning toast when account isn't assigned to vendor; status refreshes immediately after verification
- Enum display pattern: label-mapping functions translate stored English values to Polish; reused across dropdowns and detail cards (flag types: Zduplikowana faktura, Podejrzany NIP, Anomalia kwoty, Ręczna; risk levels: Informacja, Niski, Średni, Wysoki, Krytyczny)
- Full Polish coverage for invoice flags now includes: overall risk badge (Niski/Średni/Wysoki/Krytyczny), risk-results card ("Wyniki ryzyka", "Nie wykryto ryzyka dla tej faktury"), flag statuses (Otwarta/Uznana/Eskalowana/Odrzucona), Add Flag Dialog labels/validation/button ("Dodaj flagę")

## Decisions, constraints & rationale

- `"use client"` directive required on components using hooks; avoid hydration attribute mismatches
- Default stack only (shadcn/ui, lucide-react, Tailwind); no extra packages unless requested
- Vendor limit (25) from `maxVendorsContractors` in plan data (`plans` table) via dedicated server endpoint; counts all vendors, deleting frees a slot
- Reuse existing usage API and counter patterns; new endpoints/hooks follow invoice ones
- Invoice limit counts sent and accepted invoices
- White-list verification: MF API checked with vendor NIP + account number; result persisted on account; audit table with company-scoped RLS; API endpoint verifies vendor accounts directly
- CEIDG verification: `lookup(nip)` hook returns found/error with `checkedAt`; vendor update path persists status and check time
- CEIDG/MF services can fail (not found, rate limiting, unassigned account) — errors shown, not silently ignored
- Risk flags: DB stores enum values unchanged; only presentation layer maps to Polish (extends to risk levels and flag statuses)
- Fixed severity dropdown bug: it was submitting Polish strings to DB; now shows Polish labels but stores canonical English values (info, low, medium…)
- Risk engine rule order matters: first check is "invoice not addressed to logged-in company" — compares invoice buyer NIP against company NIP (critical red flag); also flags seller NIP == own NIP (sales invoice uploaded instead of cost invoice). NIP comparison normalizes spaces/dashes; check safely skipped when company or invoice lacks NIP. Engine runs only on new uploads — existing invoices aren't retroactively re-checked
- Fixed build-blocking bug in settings bank accounts: delete-account was sending wrong request method/type

## Open questions & assumptions

- Which invoice statuses count toward the limit (assumed "sent" and "accepted"; unclear for "draft"/"rejected")
- Vendor limit assumed to count all vendors regardless of status
- Other plan tiers beyond Starter/Professional may exist
- App-code changes require deploy to appear live; DB changes are already live
- CEIDG status set assumed: Aktywny, Zawieszony, Wykreślony, Nieaktywny; rate-limit behavior of CEIDG/MF services not fully characterized
- White-list re-verification cadence not yet defined
- Whether risk-engine rules should also run as an on-demand re-check for existing invoices is unresolved
- White-list verification UI labels remain English — may need Polish localization for consistency