/**
 * Role hierarchy:
 *   owner      — singleton (Krzysztof); full access to all features + user management
 *   accountant — default role for all new users; invoicing rights depend on package
 *
 * The "admin" role has been removed. Role alone does NOT grant invoicing —
 * the company's package determines that (except for owner, which is always full).
 */

export type AppRole = 'owner' | 'accountant';

// ─── Package types ────────────────────────────────────────────────────────────

export type PackageType = 'starter' | 'professional';

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Returns true if the user can access invoicing features.
 * Owner always can. Accountants on both Starter and Professional can —
 * Starter is limited by monthly count (10/month), not by access.
 */
export function canAccessInvoicing(role: string | null | undefined, packageType: string | null | undefined): boolean {
  if (role === 'owner') return true;
  if (role !== 'accountant') return false;
  return packageType === 'professional' || packageType === 'starter';
}

export function canWriteInvoice(role: string | null | undefined, packageType: string | null | undefined): boolean {
  return canAccessInvoicing(role, packageType);
}

export function canIssueInvoice(role: string | null | undefined, packageType: string | null | undefined): boolean {
  return canAccessInvoicing(role, packageType);
}

export function canSendToKsef(role: string | null | undefined, packageType: string | null | undefined): boolean {
  return canAccessInvoicing(role, packageType);
}

/**
 * Customer management: owners and accountants on Starter or Professional.
 * Starter is limited by the monthly invoice count, not by customer access.
 */
export function canManageCustomers(role: string | null | undefined, packageType: string | null | undefined): boolean {
  if (role === 'owner') return true;
  if (role !== 'accountant') return false;
  return packageType === 'professional' || packageType === 'starter';
}

/**
 * Owner and accountants can manage bank accounts for their own company.
 */
export function canManageBankAccounts(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'accountant';
}

/**
 * Any authenticated company member can delete invoices.
 */
export function canDeleteInvoice(role: string | null | undefined): boolean {
  return role === 'owner' || role === 'accountant';
}

// ─── Role labels ──────────────────────────────────────────────────────────────

export const ROLE_LABELS: Record<AppRole, string> = {
  owner:      'Właściciel',
  accountant: 'Księgowy',
};

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  owner:      'Pełny dostęp do wszystkich funkcji i zarządzania użytkownikami',
  accountant: 'Dostęp zależny od pakietu: Starter (10 faktur/mies.), Professional (bez limitów)',
};
