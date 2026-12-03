/*
# Set invoice numbering default mode to manual

## Purpose
New companies should start with manual invoice numbering ("Ręczna")
instead of automatic numbering ("Automatyczna").

## Changes
### 1. Modified tables
- `companies`: change the DEFAULT of `invoice_numbering_mode` from 'auto' to 'manual'.
- Existing companies keep their currently selected mode — no rows are updated.

## Security
- No RLS, policy, or grant changes; the column check constraint
  (`IN ('auto', 'manual')`) is unchanged.
*/

ALTER TABLE public.companies
  ALTER COLUMN invoice_numbering_mode SET DEFAULT 'manual';
