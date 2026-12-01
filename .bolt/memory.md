# Project memory

## Product intent & audience

- Invoice management application (faktury) with multi-tier subscription plans
- Plans include Starter (limited: 10 invoices/month) and Professional (no such limit)
- Admin section includes invoices management page
- Settings page supports plan upgrades

## Brand personality & voice

- UI copy is in Polish (e.g., "Wystawiono X z 10 faktur w tym miesiącu — pozostało Y", "Zaktualizuj plan")
- Professional, production-grade invoicing SaaS tone

## Visual design & UX direction

- Stack: Next.js (App Router, Server/Client Components), Tailwind CSS, shadcn/ui, Lucide React icons
- Usage counter pattern: banner at top of page with text + progress bar; color states: default → amber (near limit) → red (limit reached)
- Limit-reached banner includes inline CTA linking to settings for plan upgrade
- Counter uses live usage data from existing usage API; counts sent and accepted invoices toward monthly limit
- Plan-gated UI: Starter-only components render nothing for other plans

## Decisions, constraints & rationale

- `"use client"` directive required on any component using `useState`/`useEffect` to avoid Server Component errors
- Avoid hydration attribute mismatch warnings (e.g., `class`, `style` from server)
- Do not install additional UI/icon/theme packages beyond the default stack unless explicitly requested
- Use lucide-react for all icon/logo needs
- Reuse existing usage API and patterns rather than duplicating data-fetching logic
- Admin invoices counter mirrors the existing invoice form counter for consistency

## Open questions & assumptions

- Exact invoice statuses counted toward the limit assumed to include at least "sent" and "accepted"; unclear if "draft" or "rejected" count
- Monthly limit value (10) inferred from existing Starter counter; may need confirmation
- Other plan tiers beyond Starter and Professional may exist but not yet encountered