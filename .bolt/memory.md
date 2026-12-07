# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans, live at bezpiecznefaktury.pl
- Plans include Starter (10 invoices/month, 25 vendors/contractors) and Professional (no such limits)
- Admin section includes invoices management (list, new-invoice form) and vendors (dostawcy) pages; settings page supports plan upgrades
- Vendor records carry CEIDG data (`ceidg_status`, `ceidg_checked_at`, NIP); bank accounts support Polish VAT White List (biała lista) verification via MF API with `verified_on_white_list` flag
- Invoices have risk-flags (type + severity as detail cards/badges); automated risk engine runs on upload/parsing with Polish-labeled flags
- KSeF integration: send flow, status checking, retry queue/worker, incoming webhooks; ksef-panel shows Numer referencyjny, Data wysłania, Data akceptacji
- Two PDF invoice templates exist: parser-uploaded invoice preview and platform-issued VAT invoice; PDF documents are fully Polish (labels + localized month names)

## Brand personality & voice

- UI copy in Polish; white-list verification labels remain English ("White List verified") — localization may be needed
- Professional production-grade SaaS tone
- Enum values translated to Polish in UI only; DB stores English canonical values (display-mapping pattern)

## Visual design & UX direction

- Stack: Next.js App Router (Server/Client Components), Tailwind, shadcn/ui, Lucide icons
- Sidebar (fixed): collapse toggle button (icon) beside the logo in menu header; collapsed state = icons-only column with tooltips on hover; same button expands; state persisted so it survives page reload
- Pattern: per-row icon buttons in list tables (e.g. KSeF status refresh in KSeF column) — buttons must live outside row-link wrappers to avoid nested interactive elements; spinner during check, toast confirmation on result
- KSeF refresh button visibility rule (fixed): show for pending/processing invoices AND accepted invoices missing an acceptance date; same in detail panel's "Sprawdź status"
- New-invoice form validation: inline field errors + red error-summary panel + toast on failure + auto-expand collapsed sections with invalid fields; invalid line items get red borders
- Plan-usage counter: banner + progress bar; default → amber (near limit) → red (limit reached) with inline CTA "Zaktualizuj plan"; plan-gated components render nothing for non-matching plans
- Vendor profile: mapped label/value row cards ("Vendor Details", "Bank Accounts"); new fields follow row pattern
- Status badge colors: green = positive, grey = neutral/unverified, red = negative, amber = warning
- Missing dates render as "—" (`fmtDateTime`)
- Enum label-mapping functions reused across dropdowns and detail cards (flag types, risk levels, statuses)

## Decisions, constraints & rationale

- `"use client"` required for hook components; avoid hydration mismatches; default stack only, no extra packages unless requested
- Vendor limit (25) from `maxVendorsContractors` in `plans` table; all vendors counted, deletion frees slot. Invoice limit counts sent + accepted invoices
- White-list: MF API check with NIP + account number, result persisted; CEIDG: `lookup(nip)` hook persists status + check time; external service errors surfaced, never silent
- Risk engine: DB stores raw enums; flags buyer NIP ≠ company NIP (critical) and seller NIP == own; NIPs normalized, skipped when missing; runs only on new uploads
- KSeF acceptance date persisted by send path, webhook, retry worker, manual check; old invoices lack dates
- KSeF status check scope (fixed): fetches invoice directly and uses the invoice's own company for the KSeF lookup/credentials; access still enforced — company members limited to own invoices, owner can check any. Reuses `checkKsefStatus` server action. Limitation: KSeF endpoint doesn't expose historical acceptance timestamp — recovered date may reflect check time
- PDF localization (fixed): parser-invoice PDF template translated to Polish incl. Polish month-name formatting
- Draft deletion permissions (fixed): RLS DELETE policy on `issued_invoices` now allows any company member to delete invoices (drafts) scoped to their own company (previously restricted to global owner, silently failing). Non-draft deletion still blocked by app layer; RLS helper-function predicate verified for regular members

## Open questions & assumptions

- Whether draft/rejected invoices count toward the invoice limit; vendor limit counts all vendors (assumed)
- Other plan tiers beyond Starter/Professional may exist
- CEIDG status set assumed: Aktywny, Zawieszony, Wykreślony, Nieaktywny; rate-limit behavior of CEIDG/MF uncharacterized
- White-list re-verification cadence undefined
- On-demand re-check of risk engine for existing invoices unresolved
- Polish localization of white-list labels unresolved
- Whether inexact recovered KSeF acceptance timestamps are acceptable; automated backfill for historical invoices unresolved
- Whether any-member invoice deletion (beyond drafts) is acceptable long-term, or should be restricted again by role