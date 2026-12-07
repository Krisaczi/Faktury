'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { postVendorBankAccount, useVendors } from '@/hooks/use-vendors';
import { validateIban } from '@/lib/validations/iban';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Building2,
  Plus,
  Search,
  MoveHorizontal as MoreHorizontal,
  Trash2,
  Pencil,
  ExternalLink,
  TriangleAlert as AlertTriangle,
  RefreshCw,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { StateCard } from '@/components/ui/state-card';
import { SkeletonList } from '@/components/ui/skeleton-loaders';
import { InlineLoader } from '@/components/ui/skeleton-loaders';
import { PageHeader, Stack, Grid, HStack } from '@/components/ui/layout-primitives';
import { useCeidgLookup } from '@/hooks/use-ceidg-lookup';
import { useUserPackage } from '@/hooks/use-user-package';
import { VendorUsageBanner } from '@/components/vendors/vendor-usage-banner';
import { CeidgBlockingWarning, CeidgLookupStatus } from '@/components/ceidg/ceidg-lookup-status';
import {
  formatCeidgStreetLine,
  isCeidgStatusBlocking,
  mapCeidgToFormValues,
  type CeidgStatus,
} from '@/lib/ceidg/ceidg-company';

const statusColors: Record<string, string> = {
  active:       'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400',
  inactive:     'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  under_review: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',
};

const riskColor = (score: number | null) => {
  if (score === null) return 'text-slate-400';
  if (score >= 70)    return 'text-red-600 dark:text-red-400';
  if (score >= 40)    return 'text-amber-600 dark:text-amber-400';
  return 'text-emerald-600 dark:text-emerald-400';
};

interface VendorForm {
  nip:           string;
  name:          string;
  address_street: string;
  address_zip:   string;
  address_city:  string;
  category:      string;
  contact_email: string;
  bank_account_number: string;
  status:        'active' | 'inactive' | 'under_review';
  risk_score:    string;
}

const defaultForm: VendorForm = {
  nip: '', name: '', address_street: '', address_zip: '', address_city: '',
  category: '', contact_email: '', bank_account_number: '', status: 'active', risk_score: '',
};

export default function VendorsPage() {
  const { vendors, isLoading, error, addVendor, deleteVendor, refresh } = useVendors();
  const { packageType } = useUserPackage();
  const [search,     setSearch]     = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form,       setForm]       = useState<VendorForm>(defaultForm);
  const [saving,     setSaving]     = useState(false);
  const [formError,  setFormError]  = useState('');
  const [limitReached, setLimitReached] = useState(false);
  const [ceidgStatus, setCeidgStatus] = useState<CeidgStatus | null>(null);
  const [ceidgAcknowledged, setCeidgAcknowledged] = useState(true);
  const { state: lookupState, lookup, scheduleLookup, reset: resetCeidg } = useCeidgLookup();

  useEffect(() => {
    if (!dialogOpen) return;
    setForm(defaultForm);
    setFormError('');
    setLimitReached(false);
    setCeidgStatus(null);
    setCeidgAcknowledged(true);
    resetCeidg();
  }, [dialogOpen, resetCeidg]);

  // Open the add dialog when arriving from a dashboard shortcut (/vendors?add=1)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add') === '1') {
      setDialogOpen(true);
    }
  }, []);

  useEffect(() => {
    if (lookupState.phase !== 'found') return;
    const { company } = lookupState;
    const values = mapCeidgToFormValues(company);
    setForm((prev) => ({
      ...prev,
      nip:           company.nip,
      name:          values.name,
      address_street: formatCeidgStreetLine(values),
      address_zip:   values.postalCode,
      address_city:  values.city,
      contact_email: values.email,
    }));
    setCeidgStatus(company.status);
    setCeidgAcknowledged(!isCeidgStatusBlocking(company.status));
  }, [lookupState]);

  const filtered = vendors.filter(
    (v) =>
      v.name.toLowerCase().includes(search.toLowerCase()) ||
      (v.category ?? '').toLowerCase().includes(search.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setLimitReached(false);
    if (!form.name.trim()) { setFormError('Nazwa firmy jest wymagana'); return; }
    if (form.nip && !/^\d{10}$/.test(form.nip)) { setFormError('NIP musi zawierać 10 cyfr'); return; }
    if (form.bank_account_number.trim()) {
      const ibanError = validateIban(form.bank_account_number);
      if (ibanError) { setFormError(ibanError); return; }
    }
    if (ceidgStatus && isCeidgStatusBlocking(ceidgStatus) && !ceidgAcknowledged) {
      setFormError('Potwierdź zapis dostawcy ze statusem CEIDG, aby kontynuować.');
      return;
    }
    setSaving(true);
    try {
      const created = await addVendor({
        name:           form.name.trim(),
        nip:            form.nip || null,
        address_street: form.address_street.trim() || null,
        address_zip:    form.address_zip.trim()    || null,
        address_city:   form.address_city.trim()   || null,
        category:       form.category      || null,
        contact_email:  form.contact_email || null,
        status:         form.status,
        risk_score:     form.risk_score ? parseFloat(form.risk_score) : null,
      });
      if (form.bank_account_number.trim()) {
        try {
          await postVendorBankAccount(created.id, { bank_account_number: form.bank_account_number, bank_name: '' });
        } catch {
          setFormError('Dostawca został dodany, ale nie udało się zapisać konta bankowego. Dodaj je w szczegółach dostawcy.');
          return;
        }
      }
      setDialogOpen(false);
      setForm(defaultForm);
    } catch (err) {
      const message = typeof err === 'object' && err !== null && 'message' in err ? String(err.message) : '';
      const isLimit = message.includes('PLAN_VENDOR_LIMIT_REACHED');
      setLimitReached(isLimit);
      setFormError(
        isLimit
          ? 'Osiągnięto limit dostawców dla Twojego planu. Przejdź na Professional, aby dodawać bez limitów.'
          : 'Nie udało się dodać dostawcy, spróbuj ponownie.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="6" className="max-w-5xl">
      <PageHeader
        title="Dostawcy"
        description="Zarządzaj Twoimi dostawcami oraz oceniaj ich poziom ryzyka."
      >
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              <Plus className="w-4 h-4 mr-2" />
              Dodaj dostawcę
            </Button>
          </DialogTrigger>
          <DialogContent className="w-[calc(100vw-2rem)] sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Dodaj dostawcę</DialogTitle>
              <DialogDescription>
                Wpisz dane dostawcy.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4 py-2">
              {formError && (
                <div role="alert" className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/10 px-3 py-2.5 rounded-lg border border-red-200 dark:border-red-800">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <div className="flex-1">
                    <p>{formError}</p>
                    {limitReached && (
                      <Button asChild size="sm" className="mt-2 bg-blue-600 hover:bg-blue-700 text-white">
                        <Link href="/settings">
                          Zobacz plan Professional
                          <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="nip">NIP</Label>
                <Input
                  id="nip"
                  inputMode="numeric"
                  value={form.nip}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setForm({ ...form, nip: digits });
                    scheduleLookup(digits);
                  }}
                  placeholder="1234567890"
                  className="font-mono"
                  autoFocus
                />
                <CeidgLookupStatus nip={form.nip} lookupState={lookupState} status={ceidgStatus} onLookup={lookup} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="name">Nazwa firmy *</Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Acme Corporation"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="category">Kategoria</Label>
                  <Input
                    id="category"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Software"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="risk_score">Poziom ryzyka (0–100)</Label>
                  <Input
                    id="risk_score"
                    type="number"
                    min="0"
                    max="100"
                    value={form.risk_score}
                    onChange={(e) => setForm({ ...form, risk_score: e.target.value })}
                    placeholder="0"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="contact_email">Email</Label>
                <Input
                  id="contact_email"
                  type="email"
                  value={form.contact_email}
                  onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  placeholder="contact@vendor.com"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="bank_account_number">Numer konta bankowego</Label>
                <Input
                  id="bank_account_number"
                  value={form.bank_account_number}
                  onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })}
                  placeholder="PL61 1090 1014 0000 0712 1981 2874"
                  className="font-mono"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address_street">Ulica i numer</Label>
                <Input
                  id="address_street"
                  value={form.address_street}
                  onChange={(e) => setForm({ ...form, address_street: e.target.value })}
                  placeholder="ul. Przykładowa 1"
                />
              </div>
              <div className="grid grid-cols-[1fr_2fr] gap-3">
                <div className="space-y-2">
                  <Label htmlFor="address_zip">Kod pocztowy</Label>
                  <Input
                    id="address_zip"
                    value={form.address_zip}
                    onChange={(e) => setForm({ ...form, address_zip: e.target.value })}
                    placeholder="00-000"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="address_city">Miasto</Label>
                  <Input
                    id="address_city"
                    value={form.address_city}
                    onChange={(e) => setForm({ ...form, address_city: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select
                  value={form.status}
                  onValueChange={(v) => setForm({ ...form, status: v as VendorForm['status'] })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">Aktywny</SelectItem>
                    <SelectItem value="inactive">Nieaktywny</SelectItem>
                    <SelectItem value="under_review">W trakcie weryfikacji</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <CeidgBlockingWarning
                status={ceidgStatus}
                acknowledged={ceidgAcknowledged}
                onAcknowledge={setCeidgAcknowledged}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={saving}>
                  {saving ? (
                    <><InlineLoader size="sm" className="mr-2 text-white" />Dodawanie…</>
                  ) : 'Dodaj dostawcę'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </PageHeader>

      {/* Vendor plan-limit counter (Starter only) */}
      {packageType === 'starter' && <VendorUsageBanner />}

      {/* Error banner */}
      {error && !isLoading && (
        <div role="alert" className="flex items-center gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />
          <p className="text-sm text-red-700 dark:text-red-300 flex-1">
            Nie udało się wczytać dostawcy.
          </p>
          <Button
            size="sm" variant="ghost"
            onClick={() => refresh()}
            className="text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/30 h-7 px-2"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />Spróbuj ponownie
          </Button>
        </div>
      )}

      {/* Stats */}
      {!isLoading && vendors.length > 0 && (
        <Grid cols={{ base: 3 }} gap="3">
          {[
            { label: 'Liczba dostawców',        value: vendors.length,                                        color: 'text-slate-900 dark:text-white' },
            { label: 'Aktywni',       value: vendors.filter((v) => v.status === 'active').length,       color: 'text-emerald-600 dark:text-emerald-400' },
            { label: 'W trakcie weryfikacji', value: vendors.filter((v) => v.status === 'under_review').length, color: 'text-amber-600 dark:text-amber-400' },
          ].map(({ label, value, color }) => (
            <div key={label} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <p className={cn('text-2xl font-bold tabular', color)}>{value}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{label}</p>
            </div>
          ))}
        </Grid>
      )}

      {/* Search */}
      {!isLoading && vendors.length > 0 && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
          <Input
            placeholder="Wyszukaj dostawcę po nazwie lub kategorii…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label="Search vendors"
          />
        </div>
      )}

      {/* Content */}
      {isLoading ? (
        <SkeletonList rows={4} hasIcon />
      ) : error ? (
        <StateCard
          variant="error"
          title="Nie udało się wczytać dostawców"
          description="Wystąpił problem z pobraniem listy dostawców."
          primaryAction={{ label: 'Retry', onClick: () => refresh(), icon: RefreshCw, variant: 'default' }}
        />
      ) : filtered.length === 0 ? (
        <Card className="border-slate-200 dark:border-slate-800">
          <CardContent className="p-0">
            <StateCard
              variant="empty"
              icon={Building2}
              title={vendors.length === 0 ? 'Brak dostawców' : 'Brak pasująych dostawców'}
              description={
                vendors.length === 0
                  ? 'Dodaj swojego pierwszego dostawcę, aby zacząć monitorować ryzyko i aktywność.'
                  : 'Spróbuj użyć innego kryterium wyszukiwania.'
              }
              primaryAction={vendors.length === 0
                ? { label: 'Dodaj pierwszego dostawcę', onClick: () => setDialogOpen(true), icon: Plus, variant: 'default' }
                : undefined}
              secondaryAction={search
                ? { label: 'Wyczyść wyszukiwanie', onClick: () => setSearch('') }
                : undefined}
            />
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2 animate-fade-in" role="list" aria-label="Vendor list">
          {filtered.map((vendor) => (
            <div
              key={vendor.id}
              role="listitem"
              className="flex items-center gap-4 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-all duration-150 group"
            >
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center flex-shrink-0">
                <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              </div>

              <div className="flex-1 min-w-0">
                <Link
                  href={`/vendors/${vendor.id}`}
                  className="font-medium text-slate-800 dark:text-slate-200 hover:text-blue-600 dark:hover:text-blue-400 transition-colors truncate block"
                >
                  {vendor.name}
                </Link>
                <HStack gap="2" className="mt-0.5 flex-wrap">
                  {vendor.category && (
                    <span className="text-xs text-slate-400">{vendor.category}</span>
                  )}
                  {vendor.contact_email && (
                    <span className="text-xs text-slate-400 hidden sm:inline truncate max-w-[12rem]">
                      {vendor.contact_email}
                    </span>
                  )}
                </HStack>
              </div>

              <HStack gap="3" className="flex-shrink-0">
                {vendor.risk_score !== null && (
                  <div className="text-right hidden sm:block">
                    <p className={cn('text-sm font-bold tabular', riskColor(vendor.risk_score))}>
                      {vendor.risk_score}
                    </p>
                    <p className="text-xs text-slate-400">risk</p>
                  </div>
                )}
                <Badge className={cn('text-xs capitalize', statusColors[vendor.status])}>
                  {vendor.status.replace('_', ' ')}
                </Badge>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      aria-label={`Actions for ${vendor.name}`}
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link href={`/vendors/${vendor.id}`} className="flex items-center gap-2 cursor-pointer">
                        <ExternalLink className="w-4 h-4" />
                        View Profile
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem className="gap-2">
                      <Pencil className="w-4 h-4" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="gap-2 text-red-600 focus:text-red-600 dark:text-red-400"
                      onClick={() => deleteVendor(vendor.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </HStack>
            </div>
          ))}
        </div>
      )}
    </Stack>
  );
}
