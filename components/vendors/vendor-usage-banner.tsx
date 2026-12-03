'use client';

import Link from 'next/link';
import { Building2, AlertTriangle, ArrowRight, TrendingUp } from 'lucide-react';
import { useVendorUsage } from '@/hooks/use-vendor-usage';
import { cn } from '@/lib/utils';

/**
 * Vendor count vs. the plan's vendor limit, shown to plan-limited users
 * (Starter) on the vendors list. When the limit is reached it points
 * to Settings, where the plan can be upgraded.
 */
export function VendorUsageBanner({ className }: { className?: string }) {
  const usage = useVendorUsage();

  if (!usage.isLimited || usage.isLoading || usage.isError) return null;

  const pct =
    usage.limit && usage.limit > 0
      ? Math.min(100, Math.round((usage.added / usage.limit) * 100))
      : 0;

  return (
    <div
      className={cn(
        'rounded-xl border px-4 py-3',
        usage.atLimit
          ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
          : usage.nearLimit
            ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800'
            : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700',
        className
      )}
      role="status"
    >
      <div className="flex items-center gap-3">
        <div
          className={cn(
            'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
            usage.atLimit
              ? 'bg-red-100 dark:bg-red-900/40'
              : usage.nearLimit
                ? 'bg-amber-100 dark:bg-amber-900/40'
                : 'bg-blue-100 dark:bg-blue-900/40'
          )}
        >
          {usage.atLimit ? (
            <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400" />
          ) : (
            <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {usage.atLimit ? (
            <p className="text-sm font-medium text-red-900 dark:text-red-200">
              Osiągnięto limit {usage.limit} dodanych dostawców dla Twojego planu.
              {' '}
              Możesz zaktualizować plan w{' '}
              <Link
                href="/settings"
                className="font-semibold underline underline-offset-2 hover:text-red-700 dark:hover:text-red-100 transition-colors"
              >
                ustawieniach
              </Link>
              .
            </p>
          ) : (
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Dodano{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {usage.added}
              </strong>{' '}
              z{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {usage.limit}
              </strong>{' '}
              dostawców w ramach planu.
              {' '}— pozostało{' '}
              <strong className="text-slate-900 dark:text-white tabular-nums">
                {usage.remaining}
              </strong>
              .
            </p>
          )}

          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                usage.atLimit
                  ? 'bg-red-500'
                  : usage.nearLimit
                    ? 'bg-amber-500'
                    : 'bg-blue-500'
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>

        {!usage.atLimit && (
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
            <TrendingUp className="w-3 h-3" />
            {usage.added}/{usage.limit}
          </div>
        )}

        {usage.atLimit && (
          <Link
            href="/settings"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-red-700 dark:text-red-300 hover:text-red-900 dark:hover:text-red-100 whitespace-nowrap shrink-0 transition-colors"
          >
            Zaktualizuj plan
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
