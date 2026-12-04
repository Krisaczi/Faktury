'use client';

import { useState, useCallback } from 'react';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { FileText, Search, ChevronLeft, ChevronRight, RefreshCw, TriangleAlert as AlertTriangle, ArrowUpDown, ArrowUp, ArrowDown, Building2, Filter, X, CloudDownload, Calendar, ChevronDown, ChevronUp, Loader as Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  useRiskReport,
  useRiskFilters,
  type RiskReportFilters,
} from '@/hooks/use-risk-reports';
import { StateCard } from '@/components/ui/state-card';
import { SkeletonList } from '@/components/ui/skeleton-loaders';
import { PageHeader, Stack } from '@/components/ui/layout-primitives';
import { useUpload, useJobStatus } from '@/hooks/use-upload';
import { useUserPackage } from '@/hooks/use-user-package';
import { canAccessInvoicing } from '@/lib/permissions';
import { StarterUpgradeBanner } from '@/components/invoice/starter-upgrade-banner';
import { KsefResultModal } from '@/components/invoice/ksef-result-modal';
import { toast } from 'sonner';

const today     = new Date().toISOString().slice(0, 10);
const thirtyAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

function fmt(date: string | null) {
  if (!date) return '—';
  try { return format(parseISO(date), 'MMM d, yyyy'); } catch { return date; }
}

function fmtCurrency(amount: number | null, currency = 'PLN') {
  if (amount === null || amount === undefined) return '—';
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency }).format(amount);
}

const riskStyles: Record<string, string> = {
  critical: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800',
  high:     'bg-red-50  text-red-600 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800',
  medium:   'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800',
  low:      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800',
};

const RISK_LEVEL_LABEL: Record<string, string> = {
  critical: 'Krytyczny',
  high:     'Wysoki',
  medium:   'Średni',
  low:      'Niski',
  info:     'Informacja',
};

function RiskBadge({ level }: { level: string | null }) {
  if (!level) return (
    <Badge variant="outline" className="text-slate-400 border-slate-200 dark:border-slate-700 text-xs">—</Badge>
  );
  return (
    <Badge variant="outline" className={cn('text-xs font-medium', riskStyles[level] ?? '')}>
      {RISK_LEVEL_LABEL[level] ?? level}
    </Badge>
  );
}

type SortField = 'issue_date' | 'amount';
type SortDir   = 'asc' | 'desc';

// ─── KSeF fetch bar ───────────────────────────────────────────────────────────

function KsefFetchBar({ onDone }: { onDone: () => void }) {
  const { fetchFromKSeF, ksefLoading, ksefError, globalJobId } = useUpload();
  const { data: jobStatus } = useJobStatus(globalJobId);

  const [open,      setOpen]      = useState(false);
  const [startDate, setStartDate] = useState(thirtyAgo);
  const [endDate,   setEndDate]   = useState(today);
  const [dateError, setDateError] = useState<string | null>(null);
  const [done,      setDone]      = useState(false);
  const [modalVariant, setModalVariant] = useState<'no_new' | 'error' | null>(null);

  const isCompleted = jobStatus?.status === 'completed';
  const isFailed    = jobStatus?.status === 'failed';

  // ksefLoading = initial API call in flight; jobRunning = background job still processing
  const isJobRunning = ksefLoading || jobStatus?.status === 'pending' || jobStatus?.status === 'processing';

  const handleFetch = useCallback(() => {
    setDateError(null);
    setDone(false);
    if (isJobRunning) return;
    if (!startDate || !endDate) { setDateError('Wybierz datę początkową i końcową.'); return; }
    if (startDate > endDate)    { setDateError('Data początkowa musi być wcześniejsza lub równa końcowej.'); return; }
    const diff = (new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24);
    if (diff > 89) { setDateError('Zakres dat nie może przekraczać 89 dni (limit KSeF).'); return; }
    toast('Sprawdzanie nowych faktur w KSeF…');
    fetchFromKSeF({ startDate, endDate });
  }, [startDate, endDate, fetchFromKSeF, isJobRunning]);

  // Handle job completion — show modal or toast based on result
  if (isCompleted && !done) {
    setDone(true);
    const result = jobStatus?.result;
    if (result?.error) {
      setModalVariant('error');
    } else if (result?.hasNew === false || (result?.invoicesCreated === 0 && !result?.error)) {
      setModalVariant('no_new');
    } else if (result?.invoicesCreated && result.invoicesCreated > 0) {
      toast.success(`Pobrano ${result.invoicesCreated} nowych faktur z KSeF`);
    }
    onDone();
    setOpen(false);
  }

  // Handle job failure
  if (isFailed && !done) {
    setDone(true);
    setModalVariant('error');
  }

  const summary = isCompleted && jobStatus?.result
    ? jobStatus.result.hasNew === false
      ? 'Brak nowych faktur'
      : `Pobrano ${jobStatus.result.invoicesCreated ?? 0} faktur`
    : null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Trigger row */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
      >
        <div className="w-7 h-7 rounded-md bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
          <CloudDownload className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
        </div>
        <span className="font-medium text-slate-700 dark:text-slate-300 flex-1 text-left">
          Pobierz faktury z KSeF
        </span>
        {isJobRunning && <Loader2 className="w-3.5 h-3.5 text-blue-500 animate-spin" />}
        {summary && !open && (
          <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{summary}</span>
        )}
        {isFailed && !open && (
          <span className="text-xs text-red-500">Błąd pobierania</span>
        )}
        {open
          ? <ChevronUp   className="w-4 h-4 text-slate-400 shrink-0" />
          : <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />}
      </button>

      {/* Expanded panel */}
      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-ksef-start" className="text-xs font-medium text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Data od
              </Label>
              <Input
                id="inv-ksef-start"
                type="date"
                value={startDate}
                max={endDate || today}
                onChange={(e) => { setStartDate(e.target.value); setDateError(null); }}
                disabled={isJobRunning}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-ksef-end" className="text-xs font-medium text-slate-500 flex items-center gap-1">
                <Calendar className="w-3 h-3" /> Data do
              </Label>
              <Input
                id="inv-ksef-end"
                type="date"
                value={endDate}
                min={startDate}
                max={today}
                onChange={(e) => { setEndDate(e.target.value); setDateError(null); }}
                disabled={isJobRunning}
                className="h-8 text-xs"
              />
            </div>
          </div>

          {(dateError || ksefError) && (
            <div role="alert" className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{dateError ?? ksefError}</span>
            </div>
          )}

          {isJobRunning && (
            <div className="flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Pobieranie… {jobStatus?.progress ?? 0}%</span>
            </div>
          )}

          {summary && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{summary}</p>
          )}

          <Button
            size="sm"
            variant="outline"
            disabled={isJobRunning}
            onClick={handleFetch}
            className="w-full h-8"
          >
            {isJobRunning
              ? <><Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />Pobieranie…</>
              : <><RefreshCw className="w-3.5 h-3.5 mr-1.5" />Pobierz faktury</>}
          </Button>
        </div>
      )}

      <KsefResultModal
        variant={modalVariant ?? 'no_new'}
        open={modalVariant !== null}
        onOpenChange={(v) => { if (!v) setModalVariant(null); }}
        errorMessage={isFailed ? (jobStatus?.result?.error ?? ksefError ?? undefined) : undefined}
      />
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function InvoicesPage() {
  const [search,      setSearch]      = useState('');
  const [vendorId,    setVendorId]    = useState('');
  const [riskLevel,   setRisk]        = useState('');
  const [page,        setPage]        = useState(1);
  const [sortBy,      setSortBy]      = useState<SortField>('issue_date');
  const [sortDir,     setSortDir]     = useState<SortDir>('desc');
  const [showFilters, setShowFilters] = useState(false);

  const filters: RiskReportFilters = {
    search:    search    || undefined,
    vendorId:  vendorId  || undefined,
    riskLevel: riskLevel || undefined,
    page,
    pageSize: 20,
    sortBy,
    sortDir,
  };

  const { data, isLoading, error, mutate } = useRiskReport(filters);
  const { data: filterOpts } = useRiskFilters();
  const { packageType, loading: pkgLoading } = useUserPackage();
  const isInvoicingAllowed = canAccessInvoicing('accountant', packageType);

  const rows       = data?.rows       ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / 20));
  const hasFilters = !!(search || vendorId || riskLevel);

  function toggleSort(field: SortField) {
    if (sortBy === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortBy(field); setSortDir('desc'); }
    setPage(1);
  }

  function clearFilters() {
    setSearch(''); setVendorId(''); setRisk(''); setPage(1);
  }

  function SortIcon({ field }: { field: SortField }) {
    if (sortBy !== field) return <ArrowUpDown className="w-3.5 h-3.5 text-slate-400" />;
    return sortDir === 'asc'
      ? <ArrowUp   className="w-3.5 h-3.5 text-blue-500" />
      : <ArrowDown className="w-3.5 h-3.5 text-blue-500" />;
  }

  return (
    <Stack gap="6" className="max-w-6xl">
      <PageHeader
        title="Faktury"
        description="Przeglądaj, wyszukuj i sprawdzaj wszystkie wczytane faktury."
      >
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className={cn(
              'gap-2',
              showFilters && 'border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/30 dark:text-blue-400'
            )}
            onClick={() => setShowFilters(!showFilters)}
          >
            <Filter className="w-4 h-4" />
            Filtry
            {hasFilters && (
              <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                {[search, vendorId, riskLevel].filter(Boolean).length}
              </span>
            )}
          </Button>
          {totalCount > 0 && (
            <span className="text-sm text-slate-500 tabular-nums">
              {totalCount.toLocaleString()} faktura{totalCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </PageHeader>

      {/* KSeF fetch bar — always visible above search */}
      <KsefFetchBar onDone={() => mutate()} />

      {/* Starter plan: show read-only upgrade banner */}
      {!pkgLoading && !isInvoicingAllowed && (
        <StarterUpgradeBanner />
      )}

      {/* Search */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Wyszukaj po numerze faktury lub nazwie dostawcy…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>

        {showFilters && (
          <div className="flex flex-wrap gap-3 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
            <div className="flex-1 min-w-[160px]">
              <Select
                value={vendorId || 'all'}
                onValueChange={(v) => { setVendorId(v === 'all' ? '' : v); setPage(1); }}
              >
                <SelectTrigger className="h-9"><SelectValue placeholder="All vendors" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Wszyscy dostawcy</SelectItem>
                  {(filterOpts?.vendors ?? []).map((v) => (
                    <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex-1 min-w-[140px]">
              <Select
                value={riskLevel || 'all'}
                onValueChange={(v) => { setRisk(v === 'all' ? '' : v); setPage(1); }}
              >
                <SelectTrigger className="h-9"><SelectValue placeholder="Poziomy ryzyka" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Wszystkie poziomy ryzyka</SelectItem>
                  <SelectItem value="critical">Krytyczne</SelectItem>
                  <SelectItem value="high">Wysokie</SelectItem>
                  <SelectItem value="medium">Średnie</SelectItem>
                  <SelectItem value="low">Brak</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {hasFilters && (
              <Button
                variant="ghost" size="sm"
                className="h-9 gap-1.5 text-slate-500"
                onClick={clearFilters}
              >
                <X className="w-3.5 h-3.5" />Wyczyść
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Error banner */}
      {error && !isLoading && (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
          <p className="text-sm text-red-700 dark:text-red-300 flex-1">Nie udało się załadować faktur.</p>
          <Button
            size="sm" variant="ghost"
            onClick={() => mutate()}
            className="text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 h-7 px-2"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />Spróbuj ponownie
          </Button>
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <SkeletonList rows={8} hasIcon />
      ) : error ? (
        <StateCard
          variant="error"
          title="Nie udało się wczytać faktur"
          description="Wystąpił problem z pobraniem listy faktur."
          primaryAction={{ label: 'Retry', onClick: () => mutate(), icon: RefreshCw, variant: 'default' }}
        />
      ) : rows.length === 0 ? (
        <StateCard
          variant="empty"
          icon={FileText}
          title={hasFilters ? 'Brak pasujących faktur' : 'Brak faktur'}
          description={
            hasFilters
              ? 'Zmień kryteria wyszukiwania.'
              : 'Prześlij swoją pierwszą fakturę, aby rozpocząć.'
          }
          primaryAction={
            hasFilters
              ? { label: 'Usuń filtry', onClick: clearFilters, variant: 'outline' }
              : { label: 'Wczytaj faktury', onClick: () => { window.location.href = '/upload'; }, icon: FileText, variant: 'default' }
          }
        />
      ) : (
        <>
          {/* Column headers */}
          <div className="hidden md:grid grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_72px] gap-4 px-4 py-2 text-xs font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
            <span>Faktura</span>
            <span>Dostawca</span>
            <button
              className="flex items-center gap-1 hover:text-slate-600 dark:hover:text-slate-200 transition-colors text-left"
              onClick={() => toggleSort('issue_date')}
            >
              Data <SortIcon field="issue_date" />
            </button>
            <button
              className="flex items-center gap-1 hover:text-slate-600 dark:hover:text-slate-200 transition-colors text-left"
              onClick={() => toggleSort('amount')}
            >
              Kwota <SortIcon field="amount" />
            </button>
            <span>Ryzyko</span>
            <span>Poziom</span>
          </div>

          <div className="space-y-1.5" role="list" aria-label="Invoice list">
            {rows.map((invoice) => (
              <Link
                key={invoice.id}
                href={`/invoice/${invoice.id}`}
                role="listitem"
                className="grid grid-cols-1 md:grid-cols-[minmax(0,2fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_72px] gap-4 items-center px-4 py-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-sm transition-all duration-150 group"
              >
                {/* Invoice */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                    <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate transition-colors">
                      {invoice.invoice_number ?? <span className="italic text-slate-400">Brak numeru</span>}
                    </p>
                    {invoice.seller_nip && (
                      <p className="text-xs text-slate-400 font-mono truncate">NIP {invoice.seller_nip}</p>
                    )}
                  </div>
                </div>

                {/* Vendor */}
                <div className="flex items-center gap-1.5 min-w-0 md:block">
                  <Building2 className="w-3.5 h-3.5 text-slate-400 flex-shrink-0 md:hidden" />
                  {(() => {
                    const displayName = invoice.seller_name || invoice.vendor_name;
                    if (displayName) {
                      return <span className="text-sm text-slate-600 dark:text-slate-400 truncate block">{displayName}</span>;
                    }
                    return <span className="text-sm text-slate-400 italic">Nieznany dostawca</span>;
                  })()}
                </div>

                {/* Date */}
                <div className="flex items-center gap-1.5 md:block">
                  <span className="text-xs text-slate-400 md:hidden">Data:</span>
                  <span className="text-sm text-slate-600 dark:text-slate-400 tabular-nums">{fmt(invoice.issue_date)}</span>
                </div>

                {/* Amount */}
                <div className="flex items-center gap-1.5 md:block">
                  <span className="text-xs text-slate-400 md:hidden">Kwota:</span>
                  <span className="text-sm font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                    {fmtCurrency(invoice.amount, invoice.currency)}
                  </span>
                </div>

                {/* Risk */}
                <div className="flex items-center gap-1.5 md:flex-col md:items-start">
                  <span className="text-xs text-slate-400 md:hidden">Ryzyko:</span>
                  <RiskBadge level={invoice.overall_risk} />
                  {invoice.flags?.some((f) => f.type === 'duplicate_invoice_after_first') && (
                    <Badge variant="outline" className="text-xs font-medium bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800">
                      Potencjanly Duplikat
                    </Badge>
                  )}
                </div>

                {/* Flags */}
                <div className="flex items-center gap-1.5 md:block">
                  <span className="text-xs text-slate-400 md:hidden">Poziom:</span>
                  {invoice.flag_count > 0 ? (
                    <span className={cn(
                      'inline-flex items-center justify-center min-w-[1.5rem] h-6 px-1.5 rounded-full text-xs font-bold tabular-nums',
                      invoice.overall_risk === 'critical' || invoice.overall_risk === 'high'
                        ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                    )}>
                      {invoice.flag_count}
                    </span>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </div>
              </Link>
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-sm text-slate-500">
                Strona {page} of {totalPages} &middot; {totalCount.toLocaleString()} łącznie
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline" size="sm"
                  className="h-8 w-8 p-0"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline" size="sm"
                  className="h-8 w-8 p-0"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next page"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </Stack>
  );
}
