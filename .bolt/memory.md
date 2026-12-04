# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans, live at bezpiecznefaktury.pl
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management (list, new-invoice form) and vendors (dostawcy) pages; settings page supports plan upgrades
- Vendor records carry CEIDG data: `ceidg_status`, `ceidg_checked_at`, and NIP
- Vendor bank accounts support Polish VAT White List (biała lista) verification via Ministry of Finance API; accounts have a `verified_on_white_list` flag plus last-check date
- Invoices have risk-flags: Add Flag Dialog with type + severity, flags rendered as detail cards/badges; automated risk-check engine runs on upload/parsing and creates Polish-labeled flags
- KSeF integration: send-to-KSeF flow, status checking, retry queue/worker, incoming webhooks; ksef-panel shows Numer referencyjny KSeF, Data wysłania, Data akceptacji

## Brand personality & voice

- UI copy in Polish; white-list verification UI uses English labels ("White List verified", "Not verified")
- Professional, production-grade invoicing SaaS tone
- Enum values shown in dropdowns/detail views use user-facing Polish while stored DB values stay in English (display-only translation pattern)

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- KSeF panel uses `fmtDateTime` for dates; missing values render as "—"
- Form validation pattern (new-invoice form): inline field errors plus a red error-summary panel listing all missing fields above the action buttons, a toast on failed validation, and auto-expanding collapsed sections containing invalid fields (e.g. buyer data under "Wprowadź dane nabywcy ręcznie"); invalid invoice line items get red borders. Draft saving doesn't require all fields
- Plan-usage counter pattern: banner with text + progress bar; color states: default → amber (near limit) → red (limit reached); limit-reached banner has inline CTA ("Zaktualizuj plan") linking to settings
- Plan-gated UI: Starter-only components render nothing for other plans
- Vendor profile page uses mapped label/value row cards ("Vendor Details", "Bank Accounts") — new fields fit the row pattern
- Status badge coloring: green = positive ("Aktywny", "White List verified"), grey = unverified/neutral, red = negative, amber = warning
- Verification actions (CEIDG, white list, KSeF status): spinner while running; errors surface under the relevant row or as toast; status refreshes immediately after action
- Enum display pattern: label-mapping functions translate stored English values to Polish; reused across dropdowns and detail cards (flag types: Zduplikowana faktura, Podejrzany NIP, Anomalia kwoty, Ręczna; risk levels: Informacja, Niski, Średni, Wysoki, Krytyczny; flag statuses: Otwarta/Uznana/Eskalowana/Odrzucona)
- Invoice risk UI: overall risk badge, risk-results card ("Wyniki ryzyka", "Nie wykryto ryzyka dla tej faktury"), Add Flag Dialog fully in Polish ("Dodaj flagę")

## Decisions, constraints & rationale

- `"use client"` directive required on components using hooks; avoid hydration attribute mismatches
- Default stack only (shadcn/ui, lucide-react, Tailwind); no extra packages unless requested
- Vendor limit (25) from `maxVendorsContractors` in plan data (`plans` table) via dedicated server endpoint; counts all vendors, deleting frees a slot
- Reuse existing usage API and counter patterns; new endpoints/hooks follow invoice ones
- Invoice limit counts sent and accepted invoices
- White-list verification: MF API checked with vendor NIP + account number; result persisted on account; audit table with company-scoped RLS; API endpoint verifies vendor accounts directly
- CEIDG verification: `lookup(nip)` hook returns found/error with `checkedAt`; vendor update path persists status and check time
- CEIDG/MF services can fail (not found, rate limiting, unassigned account) — errors shown, not silently ignored
- Risk flags: DB stores enum values unchanged; only presentation layer maps to Polish
- Fixed severity dropdown bug: it was submitting Polish strings to DB; now shows Polish labels but stores canonical English values (info, low, medium…)
- Risk engine rule order matters: first check is "invoice not addressed to logged-in company" — compares invoice buyer NIP against company NIP (critical red flag); also flags seller NIP == own NIP. NIP comparison normalizes spaces/dashes; safely skipped when NIP missing. Engine runs only on new uploads — no retroactive re-checks
- Fixed build-blocking bug in settings bank accounts: delete-account was sending wrong request method/type
- New-invoice form validation: silent inline errors were invisible because buyer fields were in a collapsed section and there was no summary — fixed with error summary + toast + auto-expand
- KSeF acceptance-date bug fixed: `acceptedAt` was only written by the admin status-check; send path, webhook, and retry worker now persist it. Previously accepted invoices have no stored date — recoverable via "Sprawdź status" while invoice is still "oczekująca" in KSeF
- KSeF paths: direct send (acceptance may be immediate), incoming webhook (acceptance later), retry queue worker (for queued invoices)

## Open questions & assumptions

- Which invoice statuses count toward the limit (assumed "sent" and "accepted"; unclear for "draft"/"rejected")
- Vendor limit assumed to count all vendors regardless of status
- Other plan tiers beyond Starter/Professional may exist
- App-code changes require deploy to appear live; DB changes are already live
- CEIDG status set assumed: Aktywny, Zawieszony, Wykreślony, Nieaktywny; rate-limit behavior of CEIDG/MF services not fully characterized
- White-list re-verification cadence not yet defined
- Whether risk-engine rules should also run as an on-demand re-check for existing invoices is unresolved
- White-list verification UI labels remain English — may need Polish localization for consistency
- Whether historical KSeF-invoices missing acceptance dates should be backfilled (beyond manual "Sprawdź status") is unresolved