'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, Building2, TriangleAlert as AlertTriangle, CircleCheck as CheckCircle, ChevronDown, ChevronRight, ChevronUp, ChevronsUpDown, Download, CreditCard as Edit, ExternalLink, FileText, GitMerge, Info, Mail, Phone, RefreshCw, Search, Shield, ShieldCheck, TrendingUp, X, Check } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { VendorBankAccountsEditor } from '@/components/vendors/vendor-bank-accounts-editor';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { cn } from '@/lib/utils';
import {
  useVendor,
  useVendorInvoices,
  useVendorTrend,
  useExportVendorCsv,
  type VendorFull,
  type VendorBankAccount,
  type VendorInvoiceRow,
  type VendorInvoiceFilters,
} from '@/hooks/use-vendors';
import { useCeidgLookup } from '@/hooks/use-ceidg-lookup';
import { CeidgBlockingWarning, CeidgLookupStatus } from '@/components/ceidg/ceidg-lookup-status';
import {
  isCeidgStatusBlocking,
  mapCeidgToFormValues,
  CEIDG_STATUS_LABEL,
  type CeidgStatus,
} from '@/lib/ceidg/ceidg-company';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

// ─── Helpers ───────────────────────────────────────────────────────────────────
function fmt(date: string | null | undefined) {
  if (!date) return '—';
  try { return format(parseISO(date), 'MMM d, yyyy'); } catch { return date; }
}

function fmtDateTime(date: string | null | undefined) {
  if (!date) return '—';
  try { return format(parseISO(date), 'dd-MM-yyyy HH:mm'); } catch { return date; }
}

function fmtCurrency(amount: number | null | undefined, currency = 'PLN') {
  if (amount == null) return '—';
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
}

function formatIBAN(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/\s+/g, '');
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

// ─── Risk badge ────────────────────────────────────────────────────────────────
function RiskBadge({ level }: { level: string | null | undefined }) {
  if (!level) return <Badge variant="outline" className="text-slate-400 border-slate-200 dark:border-slate-700 text-xs">—</Badge>;
  const s: Record<string, string> = {
    critical: 'bg-red-200 text-red-800 border-red-300 dark:bg-red-900/50 dark:text-red-300',
    high:     'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400',
    medium:   'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400',
    low:      'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400',
  };
  return <Badge variant="outline" className={cn('capitalize font-semibold text-xs', s[level] ?? '')}>{level}</Badge>;
}

const CEIDG_BADGE: Record<CeidgStatus, string> = {
  active:    'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800',
  suspended: 'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800',
  deleted:   'bg-red-100 text-red-700 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800',
  inactive:  'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800',
};

function VendorStatusBadge({ status }: { status: VendorFull['status'] }) {
  const s: Record<string, string> = {
    active:       'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
    inactive:     'bg-slate-100   text-slate-600   dark:bg-slate-800      dark:text-slate-400',
    under_review: 'bg-amber-100   text-amber-700   dark:bg-amber-900/30   dark:text-amber-400',
  };
  return <Badge className={cn('capitalize text-xs', s[status] ?? '')}>{status.replace(/_/g, ' ')}</Badge>;
}

// ─── Risk score display ────────────────────────────────────────────────────────
function RiskScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="text-slate-400 text-sm">—</span>;
  const color = score >= 70 ? 'text-red-600 dark:text-red-400' : score >= 40 ? 'text-amber-600 dark:text-amber-400' : 'text-emerald-600 dark:text-emerald-400';
  return <span className={cn('font-bold text-lg', color)}>{score}</span>;
}

// ─── Sort header ───────────────────────────────────────────────────────────────
function SortHeader({ label, field, current, dir, onSort }: { label: string; field: string; current: string; dir: string; onSort: (f: string) => void }) {
  const active = current === field;
  return (
    <button className="flex items-center gap-1 hover:text-slate-900 dark:hover:text-white transition-colors group" onClick={() => onSort(field)}>
      {label}
      {active ? dir === 'desc' ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" /> : <ChevronsUpDown className="w-3.5 h-3.5 opacity-30 group-hover:opacity-60" />}
    </button>
  );
}

// ─── Mobile invoice row ─────────────────────────────────────────────────────────
function MobileInvoiceRow({ row }: { row: VendorInvoiceRow }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-slate-100 dark:border-slate-800 last:border-0">
      <button className="w-full flex items-center justify-between py-3 px-4 text-left" onClick={() => setOpen((v) => !v)}>
        <div className="flex-1 min-w-0 mr-3">
          <p className="text-sm font-medium text-slate-900 dark:text-white truncate">{row.invoice_number ?? 'No number'}</p>
          <p className="text-xs text-slate-500 mt-0.5">{fmt(row.issue_date)} · {fmtCurrency(row.amount, row.currency)}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <RiskBadge level={row.overall_risk} />
          {open ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </div>
      </button>
      {open && (
        <div className="px-4 pb-3 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-500">Termin płatności</span>
            <span>{fmt(row.due_date)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">Flagi ryzyka</span>
            <span className={row.open_flag_count > 0 ? 'text-amber-600 font-medium' : 'text-slate-400'}>
              {row.open_flag_count > 0 ? `${row.open_flag_count} open` : '—'}
            </span>
          </div>
          <Link href={`/invoice/${row.id}`} className="flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline text-xs mt-1">
            <ExternalLink className="w-3 h-3" />
            Zobacz szczegóły
          </Link>
        </div>
      )}
    </div>
  );
}

// ─── Edit vendor dialog ─────────────────────────────────────────────────────────
function EditVendorDialog({
  vendor,
  bankAccounts,
  onSave,
  onAddBankAccount,
  onRemoveBankAccount,
}: {
  vendor: VendorFull;
  bankAccounts: VendorBankAccount[];
  onSave: (updates: Partial<VendorFull>) => Promise<void>;
  onAddBankAccount: (input: { bank_account_number: string; bank_name: string }) => Promise<void>;
  onRemoveBankAccount: (accountId: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name:             vendor.name ?? '',
    category:         vendor.category ?? '',
    contact_email:    vendor.contact_email ?? '',
    status:           vendor.status,
    nip:              vendor.nip ?? '',
    notes:            vendor.notes ?? '',
    address_street:   vendor.address_street ?? '',
    building_number:  vendor.building_number ?? '',
    apartment_number: vendor.apartment_number ?? '',
    address_zip:      vendor.address_zip ?? '',
    address_city:     vendor.address_city ?? '',
    country:          vendor.country ?? '',
    phone:            vendor.phone ?? '',
    website:          vendor.website ?? '',
    regon:            vendor.regon ?? '',
  });
  const [ceidgStatus, setCeidgStatus] = useState<CeidgStatus | null>(vendor.ceidg_status ?? null);
  const [ceidgCheckedAt, setCeidgCheckedAt] = useState<string | null>(vendor.ceidg_checked_at ?? null);
  const [ceidgAcknowledged, setCeidgAcknowledged] = useState(true);
  const ceidg = useCeidgLookup();
  const { state: lookupState, scheduleLookup } = ceidg;
  const ceidgBlocked = ceidgStatus !== null && isCeidgStatusBlocking(ceidgStatus) && !ceidgAcknowledged;

  useEffect(() => {
    if (lookupState.phase !== 'found') return;
    const { company, checkedAt } = lookupState;
    const values = mapCeidgToFormValues(company);
    setForm((f) => ({
      ...f,
      name:             values.name,
      contact_email:    values.email,
      phone:            values.phone,
      website:          values.website,
      regon:            values.regon,
      address_street:   values.street,
      building_number:  values.buildingNumber,
      apartment_number: values.apartmentNumber,
      address_zip:      values.postalCode,
      address_city:     values.city,
      country:          values.country,
    }));
    setCeidgStatus(company.status);
    setCeidgCheckedAt(checkedAt);
    setCeidgAcknowledged(!isCeidgStatusBlocking(company.status));
  }, [lookupState]);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave({
        name:             form.name || undefined,
        category:         form.category || null,
        contact_email:    form.contact_email || null,
        status:           form.status,
        nip:              form.nip || null,
        notes:            form.notes || null,
        address_street:   form.address_street || null,
        building_number:  form.building_number || null,
        apartment_number: form.apartment_number || null,
        address_zip:      form.address_zip || null,
        address_city:     form.address_city || null,
        country:          form.country || null,
        phone:            form.phone || null,
        website:          form.website || null,
        regon:            form.regon || null,
        ceidg_status:     ceidgStatus,
        ceidg_checked_at: ceidgCheckedAt,
      });
      setOpen(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 h-9">
          <Edit className="w-4 h-4" />
          Edytuj dostawcę
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 overflow-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Edytuj dostawcę</DialogTitle>
          <DialogDescription>Zaktualizuj dane dostawcy. Zmiany są rejestrowane w dzienniku audytu.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-1 py-2 sm:grid-cols-2">
          <div className="sm:col-span-2 space-y-1.5">
            <Label>Nazwa</Label>
            <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>NIP</Label>
            <Input
              value={form.nip}
              onChange={(e) => {
                setForm((f) => ({ ...f, nip: e.target.value }));
                scheduleLookup(e.target.value.trim());
              }}
              placeholder="Tax ID"
            />
            <CeidgLookupStatus nip={form.nip.trim()} lookupState={lookupState} status={ceidgStatus} onLookup={ceidg.lookup} />
          </div>
          <div className="space-y-1.5">
            <Label>Kategoria</Label>
            <Input value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input type="email" value={form.contact_email} onChange={(e) => setForm((f) => ({ ...f, contact_email: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={form.status} onValueChange={(v) => setForm((f) => ({ ...f, status: v as VendorFull['status'] }))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active">Aktywny</SelectItem>
                <SelectItem value="inactive">Nieaktywny</SelectItem>
                <SelectItem value="under_review">W trakcie weryfikacji</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <Label>Ulica</Label>
            <Input value={form.address_street} onChange={(e) => setForm((f) => ({ ...f, address_street: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Nr budynku</Label>
            <Input value={form.building_number} onChange={(e) => setForm((f) => ({ ...f, building_number: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Nr lokalu</Label>
            <Input value={form.apartment_number} onChange={(e) => setForm((f) => ({ ...f, apartment_number: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Kod pocztowy</Label>
            <Input value={form.address_zip} onChange={(e) => setForm((f) => ({ ...f, address_zip: e.target.value }))} placeholder="00-001" />
          </div>
          <div className="space-y-1.5">
            <Label>Miasto</Label>
            <Input value={form.address_city} onChange={(e) => setForm((f) => ({ ...f, address_city: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Telefon</Label>
            <Input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          </div>
          <div className="space-y-1.5">
            <Label>Adres www</Label>
            <Input value={form.website} onChange={(e) => setForm((f) => ({ ...f, website: e.target.value }))} placeholder="https://" />
          </div>
          <div className="sm:col-span-2 space-y-1.5">
            <Label>Notatki</Label>
            <Textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} rows={3} placeholder="Internal notes..." />
          </div>
          <VendorBankAccountsEditor
            accounts={bankAccounts}
            onAdd={onAddBankAccount}
            onRemove={onRemoveBankAccount}
          />
        </div>
        <CeidgBlockingWarning
          status={ceidgStatus}
          acknowledged={ceidgAcknowledged}
          onAcknowledge={setCeidgAcknowledged}
        />
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !form.name.trim() || ceidgBlocked}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Merge vendor dialog ────────────────────────────────────────────────────────
function MergeVendorDialog({ onMerge }: { onMerge: (sourceId: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState('');
  const [merging, setMerging] = useState(false);

  async function handleMerge() {
    if (!sourceId.trim()) return;
    setMerging(true);
    try {
      await onMerge(sourceId.trim());
      setOpen(false);
      setSourceId('');
    } finally {
      setMerging(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 h-9 text-slate-600 dark:text-slate-400">
          <GitMerge className="w-4 h-4" />
         Scal dostawców
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scal dostawców
</DialogTitle>
          <DialogDescription>
            Przenieś wszystkie faktury od innego dostawcy do tego dostawcy. Dostawca źródłowy pozostanie w systemie, ale nie będzie miał przypisanych żadnych faktur. Wymaga uprawnień administratora.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Identyfikator dostawcy źródłowego</Label>
            <Input
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              placeholder="Paste the vendor UUID to merge from"
              className="font-mono text-sm"
            />
            <p className="text-xs text-slate-500">Wszystkie faktury od tego dostawcy zostaną przypisane do bieżącego dostawcy.</p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/20 p-3 flex gap-2 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            Działanie to zostaje odnotowane w dzienniku audytu i nie można go automatycznie cofnąć.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            onClick={handleMerge}
            disabled={merging || !sourceId.trim()}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            {merging ? 'Merging...' : 'Confirm Merge'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Skeleton loaders ──────────────────────────────────────────────────────────
function StatsSkeleton() {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
      {[...Array(4)].map((_, i) => (
        <Card key={i} className="border-slate-200 dark:border-slate-700">
          <CardContent className="pt-4 pb-4">
            <Skeleton className="h-3 w-20 mb-2" />
            <Skeleton className="h-7 w-16" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

// ─── Main page ─────────────────────────────────────────────────────────────────
export default function VendorProfilePage() {
  const { id: vendorId } = useParams<{ id: string }>();
  const router = useRouter();

  const { data, error, isLoading, mutate, updateVendorProfile, mergeVendor, addBankAccount, removeBankAccount } = useVendor(vendorId ?? null);

  // Invoice filters
  const [invoiceFilters, setInvoiceFilters] = useState<VendorInvoiceFilters>({
    page: 1,
    pageSize: 20,
    sortBy: 'issue_date',
    sortDir: 'desc',
  });
  const [searchInput, setSearchInput] = useState('');
  const [riskInput, setRiskInput] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleSearch = useCallback((val: string) => {
    setSearchInput(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setInvoiceFilters((f) => ({ ...f, search: val || undefined, page: 1 }));
    }, 350);
  }, []);

  // Trend granularity
  const [granularity, setGranularity] = useState<'day' | 'week' | 'month'>('week');
  const [trendChartOpen, setTrendChartOpen] = useState(true);

  const { data: invoicesData, isLoading: invoicesLoading } = useVendorInvoices(vendorId ?? null, invoiceFilters);
  const { data: trendData, isLoading: trendLoading } = useVendorTrend(vendorId ?? null, undefined, undefined, granularity);
  const { exportCsv } = useExportVendorCsv(vendorId ?? null);
  const ceidg = useCeidgLookup();
  const appliedCeidgRef = useRef<string | null>(null);

  // Persist the CEIDG status after a successful verification (guard: run once per check).
  useEffect(() => {
    if (ceidg.state.phase !== 'found') return;
    const { company, checkedAt } = ceidg.state;
    if (appliedCeidgRef.current === checkedAt) return;
    appliedCeidgRef.current = checkedAt;
    updateVendorProfile({ ceidg_status: company.status, ceidg_checked_at: checkedAt })
      .then(() => showToast('CEIDG status verified', 'success'))
      .catch(() => showToast('Could not save the CEIDG status', 'error'));
  }, [ceidg.state, updateVendorProfile]);

  const [verifyingAccountId, setVerifyingAccountId] = useState<string | null>(null);
  const [whiteListErrors, setWhiteListErrors] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  function showToast(message: string, type: 'success' | 'error' = 'success') {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }

  async function handleExport() {
    setExporting(true);
    try {
      await exportCsv({ riskLevel: invoiceFilters.riskLevel, search: invoiceFilters.search });
      showToast('Export started', 'success');
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Export failed', 'error');
    } finally {
      setExporting(false);
    }
  }

  async function handleUpdateVendor(updates: Partial<VendorFull>) {
    await updateVendorProfile(updates);
    showToast('Vendor updated', 'success');
  }

  async function handleMerge(sourceId: string) {
    await mergeVendor(sourceId);
    showToast('Vendors merged successfully', 'success');
  }

  async function handleAddBankAccount(input: { bank_account_number: string; bank_name: string }) {
    await addBankAccount(input);
    showToast('Bank account added', 'success');
  }

  async function handleRemoveBankAccount(accountId: string) {
    await removeBankAccount(accountId);
    showToast('Bank account removed', 'success');
  }

  async function handleVerifyBankAccount(accountId: string) {
    if (!vendorId) return;
    setWhiteListErrors((prev) => ({ ...prev, [accountId]: '' }));
    setVerifyingAccountId(accountId);
    try {
      const supabase = getSupabaseBrowserClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const res = await fetch(`/api/vendors/${vendorId}/white-list-check`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ accountId }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error ?? 'White List verification failed');
      }
      await mutate();
      if (body?.status === 'VALID') {
        showToast('Bank account verified on VAT White List', 'success');
      } else {
        // Surface the MF message (e.g. "Bank account not assigned to this
        // vendor on VAT White List") inline in the tile instead of a toast.
        setWhiteListErrors((prev) => ({
          ...prev,
          [accountId]: body?.message ?? 'Bank account not verified on VAT White List',
        }));
      }
    } catch (e: unknown) {
      setWhiteListErrors((prev) => ({
        ...prev,
        [accountId]: e instanceof Error ? e.message : 'White List verification failed',
      }));
    } finally {
      setVerifyingAccountId(null);
    }
  }

  function handleSort(field: string) {
    setInvoiceFilters((f) => ({
      ...f,
      sortBy: field as 'issue_date' | 'amount',
      sortDir: f.sortBy === field && f.sortDir === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  }

  const totalPages = invoicesData ? Math.ceil(invoicesData.totalCount / (invoiceFilters.pageSize ?? 20)) : 0;
  const vendor = data?.vendor;
  const stats  = data?.stats;
  const lastActivity = data?.last_activity;
  const bankAccounts = data?.bank_accounts ?? [];

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 text-center px-4">
        <Building2 className="w-12 h-12 text-slate-300" />
        <div>
          <p className="text-lg font-semibold text-slate-800 dark:text-slate-100">Vendor not found</p>
          <p className="text-sm text-slate-500 mt-1">{error.message}</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/vendors')} className="gap-2">
          <ArrowLeft className="w-4 h-4" />
          Powrót do dostawców
        </Button>
      </div>
    );
  }

  return (
    <TooltipProvider>
      <div className="min-h-full bg-slate-50 dark:bg-slate-950">
        {/* Toast */}
        {toast && (
          <div className={cn(
            'fixed top-4 right-4 z-50 flex items-center gap-2 px-4 py-3 rounded-lg shadow-lg text-sm font-medium',
            toast.type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
          )}>
            {toast.type === 'success' ? <Check className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            {toast.message}
          </div>
        )}

        {/* Header */}
        <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center gap-3 mb-3">
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100 h-8 px-2"
                onClick={() => router.push('/vendors')}
              >
                <ArrowLeft className="w-4 h-4" />
                Cofnij
              </Button>
              <Separator orientation="vertical" className="h-4" />
              <Link href="/vendors" className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
                Dostawcy
              </Link>
              <ChevronRight className="w-3 h-3 text-slate-300" />
              <span className="text-xs text-slate-600 dark:text-slate-300 font-medium truncate max-w-xs">
                {vendor?.name ?? vendorId}
              </span>
            </div>

            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center flex-shrink-0">
                  <Building2 className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  {isLoading ? (
                    <>
                      <Skeleton className="h-7 w-48 mb-1.5" />
                      <Skeleton className="h-4 w-32" />
                    </>
                  ) : (
                    <>
                      <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
                        {vendor?.name ?? 'Vendor Profile'}
                      </h1>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        {vendor && <VendorStatusBadge status={vendor.status} />}
                        {vendor?.category && (
                          <span className="text-xs text-slate-500">{vendor.category}</span>
                        )}
                        {vendor?.nip && (
                          <span className="text-xs font-mono text-slate-400">NIP: {vendor.nip}</span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {!isLoading && vendor && (
                <div className="flex items-center gap-2 flex-wrap">
                  {vendor.contact_email && (
                    <a href={`mailto:${vendor.contact_email}`}>
                      <Button variant="outline" size="sm" className="gap-2 h-9">
                        <Mail className="w-4 h-4" />
                        Wiadomość
                      </Button>
                    </a>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 h-9"
                    onClick={handleExport}
                    disabled={exporting}
                  >
                    {exporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                    Eksport CSV
                  </Button>
                  <EditVendorDialog
                    vendor={vendor}
                    bankAccounts={bankAccounts}
                    onSave={handleUpdateVendor}
                    onAddBankAccount={handleAddBankAccount}
                    onRemoveBankAccount={handleRemoveBankAccount}
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
          {/* Stats row */}
          {isLoading ? (
            <StatsSkeleton />
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                {
                  label: 'Łączna liczba faktur',
                  value: stats?.total_invoices ?? 0,
                  sub: lastActivity?.last_invoice_date ? `Last: ${fmt(lastActivity.last_invoice_date)}` : undefined,
                  color: 'text-slate-900 dark:text-white',
                  bg: 'bg-slate-50 dark:bg-slate-800/50',
                  icon: <FileText className="w-4 h-4 text-slate-400" />,
                },
                {
                  label: 'Średnia kwota faktury',
                  value: fmtCurrency(stats?.avg_amount ?? null),
                  sub: `Łączna kwota: ${fmtCurrency(stats?.total_amount ?? null)}`,
                  color: 'text-blue-700 dark:text-blue-400',
                  bg: 'bg-blue-50 dark:bg-blue-900/20',
                  icon: <TrendingUp className="w-4 h-4 text-blue-400" />,
                },
                {
                  label: 'Wysokie ryzyko',
                  value: stats?.high_risk_count ?? 0,
                  sub: `${stats?.flagged_count ?? 0} oznaczono`,
                  color: (stats?.high_risk_count ?? 0) > 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400',
                  bg: (stats?.high_risk_count ?? 0) > 0 ? 'bg-red-50 dark:bg-red-900/20' : 'bg-emerald-50 dark:bg-emerald-900/20',
                  icon: <Shield className="w-4 h-4 text-red-400" />,
                },
                {
                  label: 'Oczekujące weryfikacji',
                  value: stats?.open_flags_count ?? 0,
                  
                  color: (stats?.open_flags_count ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500',
                  bg: (stats?.open_flags_count ?? 0) > 0 ? 'bg-amber-50 dark:bg-amber-900/20' : 'bg-slate-50 dark:bg-slate-800/50',
                  icon: <AlertTriangle className="w-4 h-4 text-amber-400" />,
                },
              ].map(({ label, value, sub, color, bg, icon }) => (
                <Card key={label} className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                  <CardContent className="pt-4 pb-4">
                    <div className="flex items-center justify-between mb-1">
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">{label}</p>
                      <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center', bg)}>{icon}</div>
                    </div>
                    <p className={cn('text-xl font-bold', color)}>{value}</p>
                    {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* Two-column main content */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Left column — vendor details */}
            <div className="lg:col-span-2 space-y-5">
              {isLoading ? (
                <Card className="border-slate-200 dark:border-slate-700">
                  <CardHeader><Skeleton className="h-5 w-32" /></CardHeader>
                  <CardContent className="space-y-3">
                    {[...Array(6)].map((_, i) => (
                      <div key={i} className="flex justify-between"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-32" /></div>
                    ))}
                  </CardContent>
                </Card>
              ) : vendor ? (
                <>
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Szczegóły dostawcy
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="divide-y divide-slate-100 dark:divide-slate-800">
                      {[
                        { label: 'Nazwa',         value: vendor.name },
                        { label: 'NIP',          value: vendor.nip,            mono: true },
                        { label: 'Kategoria',     value: vendor.category },
                        { label: 'Kontakt',      value: vendor.contact_email ? (
                          <a href={`mailto:${vendor.contact_email}`} className="text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1">
                            <Mail className="w-3 h-3" />{vendor.contact_email}
                          </a>
                        ) : null },
                        { label: 'Poziom ryzyka',   value: <RiskScoreBadge score={vendor.risk_score} /> },
                        { label: 'Dodano', value: fmt(vendor.created_at) },
                      ].map(({ label, value, mono }) => (
                        <div key={label} className="flex items-start justify-between gap-4 py-2.5">
                          <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0 w-28">{label}</span>
                          <span className={cn('text-sm text-right text-slate-900 dark:text-slate-100 min-w-0 break-all', mono && 'font-mono text-xs')}>
                            {value ?? <span className="text-slate-400">—</span>}
                          </span>
                        </div>
                      ))}

                      {/* CEIDG status + verification */}
                      <div className="py-2.5">
                        <div className="flex items-center justify-between gap-4">
                          <span className="text-sm text-slate-500 dark:text-slate-400 flex-shrink-0 w-28">Status CEIDG </span>
                          <div className="flex items-center gap-2">
                            {vendor.ceidg_status ? (
                              <Badge variant="outline" className={cn('text-xs capitalize', CEIDG_BADGE[vendor.ceidg_status])}>
                                {CEIDG_STATUS_LABEL[vendor.ceidg_status]}
                              </Badge>
                            ) : (
                              <span className="text-slate-400 text-sm">—</span>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1.5 text-xs"
                              disabled={!vendor.nip || ceidg.state.phase === 'loading'}
                              onClick={() => vendor.nip && void ceidg.lookup(vendor.nip)}
                            >
                              {ceidg.state.phase === 'loading'
                                ? <RefreshCw className="w-3 h-3 animate-spin" />
                                : <ShieldCheck className="w-3 h-3" />}
                              Verify
                            </Button>
                          </div>
                        </div>
                        <div className="mt-1 text-right text-xs">
                          {!vendor.nip ? (
                            <p className="text-slate-400">Dodaj numer NIP, aby zweryfikować status w CEIDG.</p>
                          ) : (
                            <>
                              {vendor.ceidg_checked_at && (
                                <p className="text-slate-400">Ostatnio sprawdzono: {fmtDateTime(vendor.ceidg_checked_at)}</p>
                              )}
                              {ceidg.state.phase === 'error' && (
                                <p className="text-red-600 dark:text-red-400" role="alert">{ceidg.state.message}</p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Bank accounts */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Rachunki bankowe
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      {bankAccounts.length === 0 ? (
                        <p className="text-sm text-slate-400 py-1">Nie znaleziono rachunków bankowych</p>
                      ) : (
                        <div className="space-y-3">
                          {bankAccounts.map((acc: VendorBankAccount) => (
                            <div key={acc.id} className="rounded-lg border border-slate-100 dark:border-slate-800 p-3 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                  {acc.bank_name ?? <span className="text-slate-400">—</span>}
                                </span>
                                <Badge variant="outline" className="text-[10px] capitalize">
                                  {acc.source}
                                </Badge>
                              </div>
                              <div className="font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                                {formatIBAN(acc.bank_account_number) ?? <span className="text-slate-400">—</span>}
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-xs text-slate-400">
                                  Dodano {fmt(acc.created_at)}
                                </div>
                                {acc.verified_on_white_list ? (
                                  <Badge variant="outline" className="text-[10px] bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800 gap-1">
                                    <ShieldCheck className="w-3 h-3" />
                                    Zweryfikowano na białej liście
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-[10px] text-slate-500 border-slate-200 dark:border-slate-700 gap-1">
                                    Niezweryfikowane
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                                <span className="text-xs text-slate-400">
                                  {acc.verified_on_white_list && acc.verification_date
                                    ? `Sprawdzono ${fmt(acc.verification_date)}`
                                    : 'Sprawdź na białej liście'}
                                </span>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 gap-1.5 text-xs"
                                  disabled={!vendor.nip || verifyingAccountId === acc.id}
                                  onClick={() => void handleVerifyBankAccount(acc.id)}
                                >
                                  {verifyingAccountId === acc.id
                                    ? <RefreshCw className="w-3 h-3 animate-spin" />
                                    : <ShieldCheck className="w-3 h-3" />}
                                  Zweryfikuj
                                </Button>
                              </div>
                              {!vendor.nip ? (
                                <p className="text-xs text-slate-400">Dodaj numer NIP, aby zweryfikować to konto na białej liście.</p>
                              ) : whiteListErrors[acc.id] ? (
                                <p className="text-xs text-red-600 dark:text-red-400" role="alert">{whiteListErrors[acc.id]}</p>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Notes */}
                  {vendor.notes && (
                    <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                      <CardHeader className="pb-1">
                        <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                          Notatki
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <p className="text-sm text-slate-600 dark:text-slate-400 whitespace-pre-wrap">{vendor.notes}</p>
                      </CardContent>
                    </Card>
                  )}

                  {/* Actions */}
                  <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                    <CardHeader className="pb-1">
                      <CardTitle className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                        Działania
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-2">
                      <EditVendorDialog
                    vendor={vendor}
                    bankAccounts={bankAccounts}
                    onSave={handleUpdateVendor}
                    onAddBankAccount={handleAddBankAccount}
                    onRemoveBankAccount={handleRemoveBankAccount}
                  />
                      <MergeVendorDialog onMerge={handleMerge} />
                      {vendor.contact_email && (
                        <a href={`mailto:${vendor.contact_email}`} className="block">
                          <Button variant="outline" size="sm" className="w-full justify-start gap-2 h-9 text-sm">
                            <Mail className="w-4 h-4" />
                            Email Vendor
                          </Button>
                        </a>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full justify-start gap-2 h-9 text-sm"
                        onClick={handleExport}
                        disabled={exporting}
                      >
                        {exporting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                        Eksport faktur do pliku CSV
                      </Button>
                    </CardContent>
                  </Card>
                </>
              ) : null}
            </div>

            {/* Right column */}
            <div className="lg:col-span-3 space-y-5">
              {/* Risk Trend Chart */}
              <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <CardHeader className="pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-slate-500" />
                        Analiza
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5">Łączna liczba faktury a faktury oznaczone</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select value={granularity} onValueChange={(v) => setGranularity(v as typeof granularity)}>
                        <SelectTrigger className="w-24 h-7 text-xs border-slate-200 dark:border-slate-700">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="day">Dzień</SelectItem>
                          <SelectItem value="week">Tydzień</SelectItem>
                          <SelectItem value="month">Miesiąc</SelectItem>
                        </SelectContent>
                      </Select>
                      <button
                        className="p-1 rounded text-slate-400 hover:text-slate-600 transition-colors md:hidden"
                        onClick={() => setTrendChartOpen((v) => !v)}
                      >
                        {trendChartOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </CardHeader>

                <div className={cn('transition-all', !trendChartOpen && 'hidden md:block')}>
                  <CardContent>
                    {trendLoading ? (
                      <div className="h-48 flex items-center justify-center">
                        <RefreshCw className="w-6 h-6 text-slate-300 animate-spin" />
                      </div>
                    ) : !trendData?.series.length ? (
                      <div className="h-48 flex flex-col items-center justify-center gap-2 text-slate-400">
                        <TrendingUp className="w-8 h-8 text-slate-200" />
                        <p className="text-sm">Brak danych o poziomach ryzyka</p>
                        <p className="text-xs">Prześlij faktury od tego dostawcy, aby zobaczyć poziomy ryzyka.</p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height={220}>
                        <AreaChart data={trendData.series} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                          <defs>
                            <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                              <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="gradFlagged" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2} />
                              <stop offset="95%" stopColor="#f59e0b" stopOpacity={0} />
                            </linearGradient>
                            <linearGradient id="gradHighRisk" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.2} />
                              <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgb(148 163 184 / 0.15)" vertical={false} />
                          <XAxis
                            dataKey="period"
                            tick={{ fontSize: 10, fill: 'rgb(148 163 184)' }}
                            tickLine={false}
                            axisLine={false}
                            tickFormatter={(v: string) => {
                              try { return format(parseISO(v), granularity === 'month' ? 'MMM yy' : 'MMM d'); } catch { return v; }
                            }}
                          />
                          <YAxis tick={{ fontSize: 10, fill: 'rgb(148 163 184)' }} tickLine={false} axisLine={false} allowDecimals={false} />
                          <RechartsTooltip
                            contentStyle={{ background: 'rgb(15 23 42)', border: '1px solid rgb(51 65 85)', borderRadius: 8, fontSize: 12 }}
                            labelStyle={{ color: 'rgb(148 163 184)', marginBottom: 4 }}
                            itemStyle={{ color: 'rgb(226 232 240)' }}
                          />
                          <Legend iconType="circle" iconSize={7} wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                          <Area type="monotone" dataKey="total"     name="Total"     stroke="#3b82f6" strokeWidth={2} fill="url(#gradTotal)"    dot={false} />
                          <Area type="monotone" dataKey="flagged"   name="Flagged"   stroke="#f59e0b" strokeWidth={2} fill="url(#gradFlagged)"  dot={false} />
                          <Area type="monotone" dataKey="high_risk" name="High Risk" stroke="#ef4444" strokeWidth={2} fill="url(#gradHighRisk)" dot={false} />
                        </AreaChart>
                      </ResponsiveContainer>
                    )}
                  </CardContent>
                </div>
              </Card>

              {/* Invoice table */}
              <Card className="border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base flex items-center gap-2">
                      <FileText className="w-4 h-4 text-slate-500" />
                      Faktury
                      {invoicesData && (
                        <span className="text-xs font-normal text-slate-400">({invoicesData.totalCount})</span>
                      )}
                    </CardTitle>
                  </div>

                  {/* Inline filters */}
                  <div className="flex flex-wrap gap-2 mt-3">
                    <div className="relative flex-1 min-w-40">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => handleSearch(e.target.value)}
                        placeholder="Wyszukaj fakturę #..."
                        className="w-full pl-8 pr-3 py-1.5 text-sm border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      {searchInput && (
                        <button className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" onClick={() => handleSearch('')}>
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <Select value={riskInput || 'all'} onValueChange={(v) => { const val = v === 'all' ? '' : v; setRiskInput(val); setInvoiceFilters((f) => ({ ...f, riskLevel: val || undefined, page: 1 })); }}>
                      <SelectTrigger className="w-32 h-8 text-sm border-slate-200 dark:border-slate-700">
                        <SelectValue placeholder="All risk" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">Wszystkie ryzyka</SelectItem>
                        {['krytyczne', 'wysokie', 'średnie', 'niskie'].map((r) => (
                          <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </CardHeader>

                <Separator />

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-slate-100 dark:border-slate-800">
                        {[
                          { label: 'Faktura #', field: null,        w: 'w-36' },
                          { label: 'Ryzyko',       field: null,        w: 'w-24' },
                          { label: 'Data faktury', field: 'issue_date',w: 'w-28' },
                          { label: 'Kowta',     field: 'amount',    w: 'w-28 text-right' },
                          { label: 'Flagi',      field: null,        w: 'w-20 text-center' },
                          { label: 'Działania',    field: null,        w: 'w-16 text-center' },
                        ].map(({ label, field, w }) => (
                          <th key={label} className={cn('px-4 py-2.5 text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider', w)}>
                            {field ? (
                              <SortHeader label={label} field={field} current={invoiceFilters.sortBy ?? 'issue_date'} dir={invoiceFilters.sortDir ?? 'desc'} onSort={handleSort} />
                            ) : label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {invoicesLoading ? (
                        Array.from({ length: 6 }).map((_, i) => (
                          <tr key={i} className="border-b border-slate-50 dark:border-slate-800/50">
                            {Array.from({ length: 6 }).map((__, j) => (
                              <td key={j} className="px-4 py-3"><Skeleton className="h-4 w-full" /></td>
                            ))}
                          </tr>
                        ))
                      ) : !invoicesData?.rows.length ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-12 text-center">
                            <div className="flex flex-col items-center gap-2 text-slate-400">
                              <FileText className="w-8 h-8 text-slate-200" />
                              <p className="text-sm">Nie znaleziono faktur</p>
                            </div>
                          </td>
                        </tr>
                      ) : (
                        invoicesData.rows.map((row) => (
                          <tr key={row.id} className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                            <td className="px-4 py-3 font-mono text-xs text-slate-700 dark:text-slate-300 max-w-0 truncate">
                              {row.invoice_number ?? <span className="text-slate-400">—</span>}
                            </td>
                            <td className="px-4 py-3"><RiskBadge level={row.overall_risk} /></td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400 tabular-nums">{row.issue_date ?? '—'}</td>
                            <td className="px-4 py-3 text-right font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                              {fmtCurrency(row.amount, row.currency)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              {row.flag_count > 0 ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="inline-flex items-center gap-1 cursor-default">
                                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                                      <span className={cn('text-sm font-medium', row.open_flag_count > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-400')}>
                                        {row.flag_count}
                                      </span>
                                    </span>
                                  </TooltipTrigger>
                                  <TooltipContent side="left" className="max-w-xs p-2 space-y-1">
                                    {row.flags.slice(0, 4).map((f, i) => (
                                      <div key={i} className="text-xs flex gap-1.5">
                                        <span className="font-semibold capitalize text-amber-400">{f.severity}</span>
                                        <span className="text-slate-300">{f.message}</span>
                                      </div>
                                    ))}
                                    {row.flags.length > 4 && <p className="text-xs text-slate-400">+{row.flags.length - 4} więcej</p>}
                                  </TooltipContent>
                                </Tooltip>
                              ) : (
                                <span className="text-slate-300 text-sm">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex items-center justify-center gap-1">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Link href={`/invoice/${row.id}`} className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex">
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </Link>
                                  </TooltipTrigger>
                                  <TooltipContent>Zobacz fakturę</TooltipContent>
                                </Tooltip>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile rows */}
                <div className="md:hidden">
                  {invoicesLoading ? (
                    <div className="p-4 space-y-3">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <div key={i} className="space-y-1"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-3 w-1/2" /></div>
                      ))}
                    </div>
                  ) : !invoicesData?.rows.length ? (
                    <div className="py-10 text-center text-slate-400 text-sm">Nie znaleziono faktur</div>
                  ) : (
                    invoicesData.rows.map((row) => <MobileInvoiceRow key={row.id} row={row} />)
                  )}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={(invoiceFilters.page ?? 1) <= 1}
                        onClick={() => setInvoiceFilters((f) => ({ ...f, page: Math.max(1, (f.page ?? 1) - 1) }))}
                      >
                        <ChevronRight className="w-3.5 h-3.5 rotate-180" />
                      </Button>
                      {Array.from({ length: Math.min(totalPages, 7) }).map((_, i) => {
                        const page = i + 1;
                        const active = page === (invoiceFilters.page ?? 1);
                        return (
                          <Button
                            key={page}
                            size="sm"
                            variant={active ? 'default' : 'outline'}
                            className={cn('h-7 w-7 p-0 text-xs', active && 'bg-blue-600 hover:bg-blue-700 text-white border-blue-600')}
                            onClick={() => setInvoiceFilters((f) => ({ ...f, page }))}
                          >
                            {page}
                          </Button>
                        );
                      })}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        disabled={(invoiceFilters.page ?? 1) >= totalPages}
                        onClick={() => setInvoiceFilters((f) => ({ ...f, page: Math.min(totalPages, (f.page ?? 1) + 1) }))}
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <span className="text-xs text-slate-400">
                      Strona {invoiceFilters.page ?? 1} of {totalPages}
                    </span>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
