'use client';

import { useCallback, useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useForm, useFieldArray, useWatch, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Plus, Trash2, Save, ShieldCheck, Loader, Building2, User, Calendar, CreditCard, Hash, ChevronDown, CircleAlert as AlertCircle, Info, MapPin, AlertTriangle, RefreshCw, Settings as SettingsIcon, Lock, FileText } from 'lucide-react';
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
  computeItemAmounts,
  computeInvoiceTotals,
  VAT_RATES,
  DOCUMENT_TYPES,
  DOCUMENT_TYPE_LABELS,
  type VatRate,
  type DocumentType,
  type IssuedInvoiceRow,
  type IssuedInvoiceItemRow,
} from '@/types/issued-invoice';
import type { InvoiceFormValues } from '@/app/(admin)/admin/invoices/actions';
import { createInvoice, updateInvoice } from '@/app/(admin)/admin/invoices/actions';
import { BankAccountSelector } from '@/components/invoice/bank-account-selector';
import { CustomerPicker, type Customer } from '@/components/invoice/customer-picker';
import { useInvoiceUsage } from '@/hooks/use-invoice-usage';
import { CircleAlert as LimitIcon, TrendingUp } from 'lucide-react';
import { BillingAddressSchema, validateBillingAddress, type BillingAddress } from '@/lib/invoice-address';
import type { InvoiceValidationIssue } from '@/lib/invoices/validate-invoice';
import { InvoiceValidationSummary } from '@/components/admin/invoice-validation-summary';

// ─── Local form schema (mirrors InvoiceFormValues) ────────────────────────────

const ItemSchema = z.object({
  name:           z.string().min(1, 'Wymagane'),
  unit:           z.string().min(1).default('szt.'),
  quantity:       z.coerce.number().refine((v) => v !== 0, 'Ilość nie może wynosić 0'),
  unit_price_net: z.coerce.number(),
  vat_rate:       z.enum(VAT_RATES),
  discount_pct:   z.coerce.number().min(0).max(99.99).nullable().optional(),
});

const FormSchema = z.object({
  document_type:       z.enum(DOCUMENT_TYPES).default('STANDARD'),
  invoice_number:      z.string().optional(),
  autoGenerateNumber:  z.boolean().default(true),
  currency:            z.string().default('PLN'),
  issue_date:          z.string().min(1, 'Wymagane'),
  sale_date:           z.string().optional(),
  due_date:            z.string().optional(),
  payment_method:      z.enum(['transfer', 'cash', 'card', 'other']).default('transfer'),
  seller_name:         z.string().min(1, 'Wymagane'),
  seller_nip:          z.string().regex(/^\d{10}$/, 'Musi zawierać 10 cyfr'),
  seller_address:      z.string().min(1, 'Wymagane'),
  seller_bank_account: z.string().optional(),
  company_bank_account_id: z.string().uuid().nullable().optional(),
  buyer_company_id:    z.string().uuid().nullable().optional(),
  buyer_name:          z.string().min(1, 'Wymagane'),
  buyer_nip:           z.string().regex(/^\d{10}$/, 'Musi zawierać 10 cyfr').optional().or(z.literal('')),
  buyer_address:       z.string().optional(),
  buyer_email:         z.string().email('Nieprawidłowy e-mail').optional().or(z.literal('')),
  notes:               z.string().optional(),
  split_payment_mechanism: z.boolean().default(false),
  // CORRECTION fields
  corrected_invoice_number: z.string().optional(),
  corrected_invoice_date:   z.string().optional(),
  correction_reason:        z.string().optional(),
  // ADVANCE / SETTLEMENT fields
  advance_amount:       z.coerce.number().min(0).optional(),
  order_total_gross:    z.coerce.number().min(0).optional(),
  remaining_amount:     z.coerce.number().min(0).optional(),
  total_advances_amount: z.coerce.number().min(0).optional(),
  amount_due:           z.coerce.number().min(0).optional(),
  items:               z.array(ItemSchema).min(1, 'Dodaj co najmniej jedną pozycję'),
});

type LocalFormValues = z.infer<typeof FormSchema>;

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  mode: 'create' | 'edit';
  invoiceId?: string;
  defaultValues?: Partial<LocalFormValues>;
  defaultNumberingMode?: 'auto' | 'manual';
  sellerDefaults?: {
    name: string;
    nip: string;
    address: string;
    bank_account?: string;
  };
  buyerDefaults?: {
    buyer_name?:         string;
    buyer_nip?:          string;
    buyer_address?:      string;
    buyer_email?:        string;
    buyer_company_id?:   string;
  };
  initialCustomer?: Customer | null;
  sellerAddressDetails?: BillingAddress;
  sellerAddressMeta?: {
    updatedAt: string | null;
    updatedByName: string | null;
  };
  sellerRole?: string;
}

const VAT_LABELS: Record<VatRate, string> = {
  '23': '23%', '8': '8%', '5': '5%', '0': '0%',
  '0_kr': '0% KR', '0_wdt': '0% WDT', '0_ex': '0% EX',
  'zw': 'Zwolniony', 'np': 'n.p. I', 'np_ii': 'n.p. II', 'oo': 'Odwrotne obciążenie',
};

const PAYMENT_LABELS = {
  transfer: 'Przelew bankowy',
  cash:     'Gotówka',
  card:     'Karta płatnicza',
  other:    'Inne',
};

const FIELD_LABELS: Record<string, string> = {
  seller_name:    'Nazwa sprzedawcy',
  seller_nip:     'NIP sprzedawcy',
  seller_address: 'Adres sprzedawcy',
  buyer_name:     'Nazwa nabywcy',
  buyer_nip:      'NIP nabywcy',
  buyer_email:    'E-mail nabywcy',
  issue_date:     'Data wystawienia',
  invoice_number: 'Numer faktury',
};

const ITEM_FIELD_LABELS: Record<string, string> = {
  name:           'Nazwa / opis',
  unit:           'Jednostka',
  quantity:       'Ilość',
  unit_price_net: 'Cena netto',
  vat_rate:       'Stawka VAT',
  discount_pct:   'Rabat %',
};

// ─── Component ────────────────────────────────────────────────────────────────

export function InvoiceForm({ mode, invoiceId, defaultValues, defaultNumberingMode, sellerDefaults, buyerDefaults, initialCustomer, sellerAddressDetails, sellerAddressMeta, sellerRole }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [intent, setIntent] = useTransitionState<'draft' | 'validate'>('draft');
  const [validationIssues, setValidationIssues] = useState<InvoiceValidationIssue[]>([]);
  const [formMissing, setFormMissing] = useState<string[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(initialCustomer ?? null);
  const [buyerTouched, setBuyerTouched] = useState(false);
  const usage = useInvoiceUsage();
  const isOwner = sellerRole === 'owner';
  const [useOverride, setUseOverride] = useState(false);
  const [autoGenerateNumber, setAutoGenerateNumber] = useState(
    defaultValues?.autoGenerateNumber ?? (defaultNumberingMode !== 'manual')
  );
  const [overrideAddress, setOverrideAddress] = useState<BillingAddress>({
    addressLine1: '', addressLine2: '', city: '', postalCode: '', stateRegion: '', country: 'PL', vatId: '',
  });

  const sellerAddress: BillingAddress = sellerAddressDetails ?? {
    addressLine1: '', addressLine2: '', city: '', postalCode: '', stateRegion: '', country: 'PL', vatId: '',
  };
  const addressCheck = validateBillingAddress(useOverride ? overrideAddress : sellerAddress);
  const addressMissing = !addressCheck.valid;

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LocalFormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      currency:       'PLN',
      payment_method: 'transfer',
      split_payment_mechanism: false,
      issue_date:     todayISO(),
      autoGenerateNumber: autoGenerateNumber,
      ...defaultValues,
      document_type:  defaultValues?.document_type ?? 'STANDARD',
      seller_name:    defaultValues?.seller_name    ?? sellerDefaults?.name    ?? '',
      seller_nip:     defaultValues?.seller_nip     ?? sellerDefaults?.nip     ?? '',
      seller_address: defaultValues?.seller_address ?? sellerDefaults?.address ?? '',
      seller_bank_account: defaultValues?.seller_bank_account ?? sellerDefaults?.bank_account ?? '',
      buyer_company_id: defaultValues?.buyer_company_id ?? buyerDefaults?.buyer_company_id ?? null,
      buyer_name:     defaultValues?.buyer_name     ?? buyerDefaults?.buyer_name    ?? '',
      buyer_nip:      defaultValues?.buyer_nip      ?? buyerDefaults?.buyer_nip     ?? '',
      buyer_address:  defaultValues?.buyer_address  ?? buyerDefaults?.buyer_address ?? '',
      buyer_email:    defaultValues?.buyer_email     ?? buyerDefaults?.buyer_email   ?? '',
      items: defaultValues?.items?.length
        ? defaultValues.items
        : [emptyItem()],
    },
  });

  const { fields, append, remove } = useFieldArray({ control, name: 'items' });

  // Live watch for totals computation
  const watchedItems = useWatch({ control, name: 'items' });
  const watchedBankAccountId = useWatch({ control, name: 'company_bank_account_id' });
  const watchedInvoiceNumber = useWatch({ control, name: 'invoice_number' });
  const watchedDocType = useWatch({ control, name: 'document_type' }) ?? 'STANDARD';

  const computedItems = (watchedItems ?? []).map((item) => {
    const q   = Number(item?.quantity ?? 0);
    const p   = Number(item?.unit_price_net ?? 0);
    const vat = (item?.vat_rate ?? '23') as VatRate;
    const disc = item?.discount_pct != null ? Number(item.discount_pct) : null;
    return computeItemAmounts(q, p, vat, disc);
  });

  const totals = computeInvoiceTotals(computedItems);
  const isCorrection = watchedDocType === 'CORRECTION';
  const qtyMin = isCorrection ? undefined : '0.0001';
  const priceMin = isCorrection ? undefined : '0';

  const onInvalid = useCallback(
    (errs: FieldErrors<LocalFormValues>) => {
      const missing: string[] = [];
      for (const [key, value] of Object.entries(errs)) {
        if (key === 'items' && value && typeof value === 'object') {
          const itemErrors = value as Record<string, unknown>;
          for (const [idx, itemErr] of Object.entries(itemErrors)) {
            if (idx === 'root' && itemErr && typeof itemErr === 'object' && 'message' in itemErr) {
              missing.push(String((itemErr as { message?: string }).message));
              continue;
            }
            if (!itemErr || typeof itemErr !== 'object') continue;
            for (const [field, fieldErr] of Object.entries(itemErr)) {
              if (fieldErr && typeof fieldErr === 'object' && 'message' in fieldErr && (fieldErr as { message?: string }).message) {
                const label = ITEM_FIELD_LABELS[field] ?? field;
                const msg = (fieldErr as { message?: string }).message;
                missing.push(`Pozycja ${Number(idx) + 1}: ${label}${msg && msg !== 'Wymagane' ? ` — ${msg}` : ''}`);
              }
            }
          }
        } else if (value && typeof value === 'object' && 'message' in value) {
          missing.push(FIELD_LABELS[key] ?? key);
        }
      }
      setFormMissing(missing);
      if (missing.length > 0) {
        toast.error('Formularz zawiera błędy', {
          description: `Uzupełnij wymagane pola: ${missing.join(', ')}`,
        });
      }
    },
    []
  );

  const onSubmit = useCallback(
    (intentValue: 'draft' | 'validate') =>
      handleSubmit(async (data: LocalFormValues) => {
        setFormMissing([]);
        const normalize = (v: string | null | undefined) =>
          v && v.trim() !== '' ? v.trim() : undefined;

        const payload = {
          ...data,
          autoGenerateNumber,
          invoice_number: autoGenerateNumber ? undefined : normalize(data.invoice_number),
          sale_date: normalize(data.sale_date),
          due_date: normalize(data.due_date),
          buyer_nip: normalize(data.buyer_nip),
          buyer_email: normalize(data.buyer_email),
          buyer_address: normalize(data.buyer_address) ?? '',
          seller_bank_account: normalize(data.seller_bank_account),
          notes: normalize(data.notes),
          corrected_invoice_number: normalize(data.corrected_invoice_number),
          corrected_invoice_date: normalize(data.corrected_invoice_date),
          correction_reason: normalize(data.correction_reason),
          overrideAddress: useOverride && isOwner ? overrideAddress : null,
        } as unknown as InvoiceFormValues;

        startTransition(async () => {
          const result =
            mode === 'create'
              ? await createInvoice(payload, intentValue)
              : await updateInvoice(invoiceId!, payload, intentValue);

          if (!result.ok) {
            setValidationIssues(result.issues ?? []);
            if (result.id && mode === 'create') {
              toast.error('Szkic zapisany, ale faktura nie jest gotowa', {
                description: result.issues
                  ? `Brakuje: ${result.issues.map((i) => i.label).join(', ')}`
                  : result.error,
              });
              router.push(`/admin/invoices/${result.id}/edit`);
              return;
            }
            toast.error(result.issues ? 'Faktura nie jest gotowa do KSeF' : 'Błąd zapisu', { description: result.error });
            return;
          }

          setValidationIssues([]);
          toast.success(
            intentValue === 'validate' ? 'Faktura gotowa do wysłania' : 'Zapisano szkic',
            { description: intentValue === 'validate' ? 'Możesz teraz wysłać fakturę do KSeF.' : 'Faktura zapisana jako szkic.' },
          );
          router.push(`/admin/invoices/${result.id}`);
        });
      }, onInvalid)(),
    [handleSubmit, onInvalid, mode, invoiceId, router, autoGenerateNumber, useOverride, isOwner, overrideAddress]
  );

  return (
    <form className="space-y-6" onSubmit={(e) => e.preventDefault()} noValidate>

      {/* ── Document type ─────────────────────────────────────────────── */}
      <Section title="Typ dokumentu" icon={FileText}>
        <Field label="Rodzaj faktury" required>
          <Select
            value={watchedDocType}
            onValueChange={(v) => setValue('document_type', v as DocumentType, { shouldValidate: true })}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {DOCUMENT_TYPES.map((dt) => (
                <SelectItem key={dt} value={dt}>{DOCUMENT_TYPE_LABELS[dt]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        {watchedDocType === 'CORRECTION' && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
            <Field label="Numer faktury korygowanej" required error={errors.corrected_invoice_number?.message}>
              <Input {...register('corrected_invoice_number')} placeholder="FV/001/09/2026" className="font-mono" />
            </Field>
            <Field label="Data faktury korygowanej" required error={errors.corrected_invoice_date?.message}>
              <Input {...register('corrected_invoice_date')} type="date" />
            </Field>
            <Field label="Powód korekty" required className="sm:col-span-2" error={errors.correction_reason?.message}>
              <textarea
                {...register('correction_reason')}
                rows={2}
                placeholder="Np. zmiana stawki VAT, korekta ilości…"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none transition-colors"
              />
            </Field>
          </div>
        )}

        {(watchedDocType === 'ADVANCE' || watchedDocType === 'SETTLEMENT') && (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
            {watchedDocType === 'ADVANCE' && (
              <Field label="Kwota zaliczki (brutto)" required error={errors.advance_amount?.message}>
                <Input {...register('advance_amount')} type="number" min="0" placeholder="0.00" className="text-right" />
              </Field>
            )}
            {(watchedDocType === 'ADVANCE' || watchedDocType === 'SETTLEMENT') && (
              <Field label="Wartość zamówienia (brutto)" error={errors.order_total_gross?.message}>
                <Input {...register('order_total_gross')} type="number" min="0" placeholder="0.00" className="text-right" />
              </Field>
            )}
            {watchedDocType === 'ADVANCE' && (
              <Field label="Pozostała kwota do zapłaty" error={errors.remaining_amount?.message}>
                <Input {...register('remaining_amount')} type="number" min="0" placeholder="0.00" className="text-right" />
              </Field>
            )}
            {watchedDocType === 'SETTLEMENT' && (
              <Field label="Suma zaliczek (brutto)" required error={errors.total_advances_amount?.message}>
                <Input {...register('total_advances_amount')} type="number" min="0"  placeholder="0.00" className="text-right" />
              </Field>
            )}
            {watchedDocType === 'SETTLEMENT' && (
              <Field label="Kwota do zapłaty" required error={errors.amount_due?.message}>
                <Input {...register('amount_due')} type="number" min="0" placeholder="0.00" className="text-right" />
              </Field>
            )}
          </div>
        )}
      </Section>

      {/* ── Seller ────────────────────────────────────────────────────── */}
      <Section title="Sprzedawca" icon={Building2}>
        <Grid2>
          <Field label="Nazwa firmy" required error={errors.seller_name?.message}>
            <Input {...register('seller_name')} placeholder="BezpieczneFaktury" readOnly className="bg-slate-50 dark:bg-slate-800/60" />
          </Field>
          <Field label="NIP" required error={errors.seller_nip?.message}>
            <Input {...register('seller_nip')} placeholder="1234567890" readOnly className="bg-slate-50 dark:bg-slate-800/60 font-mono" />
          </Field>
          <Field label="Adres" required error={errors.seller_address?.message} className="sm:col-span-2">
            <Input {...register('seller_address')} placeholder="ul. Prosta 12, 00-850 Warszawa" readOnly className="bg-slate-50 dark:bg-slate-800/60" />
          </Field>
          <Field label="Numer konta bankowego" error={errors.seller_bank_account?.message}>
            <Input {...register('seller_bank_account')} placeholder="PL00 0000 0000 0000 0000 0000 0000" className="font-mono" />
          </Field>
        </Grid2>

        {/* Bank account selector */}
        <div className="mt-4">
          <BankAccountSelector
            value={watchedBankAccountId ?? null}
            onChange={(id) => setValue('company_bank_account_id', id)}
            onAccountSelected={(iban) => setValue('seller_bank_account', iban)}
          />
        </div>

        <p className="text-xs text-slate-400 mt-3 flex items-center gap-1.5">
          <AlertCircle className="w-3 h-3" />
          Dane sprzedawcy są pobierane z ustawień firmy. Zmień je w Ustawieniach.
        </p>

        {/* ── Adres firmy block ─────────────────────────────────────────── */}
        <div className="mt-5 p-4 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-300">Adres firmy (Adres firmy)</h3>
            </div>
            {!useOverride && (
              <Link
                href="/settings"
                target="_blank"
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
              >
                <SettingsIcon className="w-3 h-3" />
                Edytuj Adres firmy
              </Link>
            )}
          </div>

          {!useOverride ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">Adres</p>
                  <p className="text-slate-700 dark:text-slate-300">{sellerAddress.addressLine1 || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">Miasto</p>
                  <p className="text-slate-700 dark:text-slate-300">{sellerAddress.city || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">Kod pocztowy</p>
                  <p className="text-slate-700 dark:text-slate-300 font-mono">{sellerAddress.postalCode || '—'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-400 uppercase tracking-wide mb-0.5">Kraj</p>
                  <p className="text-slate-700 dark:text-slate-300">{sellerAddress.country || '—'}</p>
                </div>
              </div>
              {sellerAddressMeta?.updatedAt && (
                <p className="text-xs text-slate-400 mt-2">
                  Ostatnia aktualizacja: {sellerAddressMeta.updatedByName ?? 'nieznany'} ({new Date(sellerAddressMeta.updatedAt).toLocaleString('pl-PL')})
                </p>
              )}

              {addressMissing && (
                <div className="mt-3 flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-amber-700 dark:text-amber-400">
                    <p className="font-medium">Adres firmy jest niekompletny</p>
                    <p className="text-xs mt-0.5">Brakujące pola: {addressCheck.missingFields.join(', ')}. Uzupełnij „Adres firmy" w Ustawieniach, aby wystawić fakturę.</p>
                    <Link href="/settings" target="_blank" className="text-xs font-medium text-amber-700 dark:text-amber-400 underline flex items-center gap-1 mt-1">
                      <SettingsIcon className="w-3 h-3" />
                      Przejdź do Ustawień
                    </Link>
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Adres" required className="sm:col-span-2">
                <Input
                  value={overrideAddress.addressLine1}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, addressLine1: e.target.value })}
                  placeholder="ul. Prosta 12"
                />
              </Field>
              <Field label="Adres cd." className="sm:col-span-2">
                <Input
                  value={overrideAddress.addressLine2}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, addressLine2: e.target.value })}
                  placeholder="Lok. 5"
                />
              </Field>
              <Field label="Miasto" required>
                <Input
                  value={overrideAddress.city}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, city: e.target.value })}
                  placeholder="Warszawa"
                />
              </Field>
              <Field label="Kod pocztowy" required>
                <Input
                  value={overrideAddress.postalCode}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, postalCode: e.target.value })}
                  placeholder="00-850"
                  className="font-mono"
                />
              </Field>
              <Field label="Województwo / region">
                <Input
                  value={overrideAddress.stateRegion}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, stateRegion: e.target.value })}
                  placeholder="mazowieckie"
                />
              </Field>
              <Field label="Kraj" required>
                <Input
                  value={overrideAddress.country}
                  onChange={(e) => setOverrideAddress({ ...overrideAddress, country: e.target.value })}
                  placeholder="PL"
                />
              </Field>
              <p className="text-xs text-slate-400 sm:col-span-2 flex items-center gap-1.5">
                <Lock className="w-3 h-3" />
                Niestandardowy adres zostanie zapisany na tej fakturze i nie zmieni ustawień firmy.
              </p>
            </div>
          )}

          {/* Owner-only override checkbox */}
          {isOwner && (
            <label className="flex items-center gap-2 mt-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={useOverride}
                onChange={(e) => setUseOverride(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-slate-600 dark:text-slate-400">
                Użyj niestandardowego adresu rozliczeniowego dla tej faktury
              </span>
            </label>
          )}
        </div>
      </Section>

      {/* ── Buyer ─────────────────────────────────────────────────────── */}
      <Section title="Nabywca" icon={User}>
        <CustomerPicker
          value={selectedCustomer}
          onChange={(c) => {
            setSelectedCustomer(c);
            setBuyerTouched(true);
            if (c) {
              const addressParts = [c.street, [c.postal_code, c.city].filter(Boolean).join(' '), c.country]
                .filter(Boolean).join(', ');
              setValue('buyer_company_id', c.id, { shouldValidate: true });
              setValue('buyer_name', c.name, { shouldValidate: true });
              setValue('buyer_nip', c.nip ?? '', { shouldValidate: true });
              setValue('buyer_address', addressParts, { shouldValidate: true });
              setValue('buyer_email', c.billing_email ?? c.email ?? '', { shouldValidate: true });
            } else {
              setValue('buyer_company_id', null);
              setValue('buyer_name', '', { shouldValidate: true });
              setValue('buyer_nip', '', { shouldValidate: true });
              setValue('buyer_address', '', { shouldValidate: true });
              setValue('buyer_email', '', { shouldValidate: true });
            }
          }}
        />

        {selectedCustomer && (
          <div className="mt-4 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-0.5">NIP</p>
                <p className="text-slate-700 dark:text-slate-300 font-mono">{selectedCustomer.nip ?? '—'}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-0.5">Adres</p>
                <p className="text-slate-700 dark:text-slate-300">
                  {[selectedCustomer.street, [selectedCustomer.postal_code, selectedCustomer.city].filter(Boolean).join(' '), selectedCustomer.country].filter(Boolean).join(', ') || '—'}
                </p>
              </div>
              {(selectedCustomer.billing_email ?? selectedCustomer.email) && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-0.5">E-mail</p>
                  <p className="text-slate-700 dark:text-slate-300">{selectedCustomer.billing_email ?? selectedCustomer.email}</p>
                </div>
              )}
              {selectedCustomer.phone && (
                <div>
                  <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-0.5">Telefon</p>
                  <p className="text-slate-700 dark:text-slate-300">{selectedCustomer.phone}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {!selectedCustomer && (
          <div className="mt-3">
            {errors.buyer_name?.message && (
              <p className="mb-2 text-xs text-red-500 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                Nazwa nabywcy jest wymagana — uzupełnij dane poniżej lub wybierz klienta z listy.
              </p>
            )}
            <details className="group" open={errors.buyer_name ? true : undefined}>
              <summary className="text-xs text-slate-400 cursor-pointer flex items-center gap-1.5 select-none">
                <Info className="w-3 h-3" />
                Wprowadź dane nabywcy ręcznie
              </summary>
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Nazwa / Imię i nazwisko" required error={errors.buyer_name?.message}>
                  <Input {...register('buyer_name')} placeholder="Firma ABC Sp. z o.o." />
                </Field>
                <Field label="NIP nabywcy" error={errors.buyer_nip?.message}>
                  <Input {...register('buyer_nip')} placeholder="1234567890" className="font-mono" />
                </Field>
                <Field label="Adres nabywcy" error={errors.buyer_address?.message} className="sm:col-span-2">
                  <Input {...register('buyer_address')} placeholder="ul. Przykładowa 1, 00-001 Warszawa" />
                </Field>
                <Field label="E-mail nabywcy" error={errors.buyer_email?.message}>
                  <Input {...register('buyer_email')} type="email" placeholder="kontakt@firma.pl" />
                </Field>
              </div>
            </details>
          </div>
        )}
      </Section>

      {/* ── Invoice number ────────────────────────────────────────────── */}
      <Section title="Numer faktury" icon={Hash}>
        <div className="flex flex-col gap-4">
          <label className="flex items-center gap-2.5 cursor-pointer select-none">
            <button
              type="button"
              role="switch"
              aria-checked={autoGenerateNumber}
              onClick={() => setAutoGenerateNumber((v) => !v)}
              className={cn(
                'relative inline-flex h-5 w-9 items-center rounded-full transition-colors',
                autoGenerateNumber ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-600'
              )}
            >
              <span
                className={cn(
                  'inline-block h-4 w-4 transform rounded-full bg-white transition-transform',
                  autoGenerateNumber ? 'translate-x-4' : 'translate-x-0.5'
                )}
              />
            </button>
            <span className="text-sm text-slate-600 dark:text-slate-400">
              Generuj numer automatycznie
            </span>
          </label>

          <Field
            label="Numer faktury"
            required={!autoGenerateNumber}
            error={!autoGenerateNumber && !watchedInvoiceNumber ? 'Numer faktury jest wymagany' : undefined}
          >
            <Input
              {...register('invoice_number')}
              disabled={autoGenerateNumber}
              placeholder={autoGenerateNumber ? 'NP. 2026/09/001 (generowany automatycznie)' : 'Wprowadź numer faktury, np. FV/001/09/2026'}
              className={cn('font-mono', autoGenerateNumber && 'bg-slate-50 dark:bg-slate-800/60 text-slate-400')}
            />
          </Field>

          {mode === 'edit' && !autoGenerateNumber && (
            <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <AlertCircle className="w-3 h-3" />
              Zmiana numeru faktury w szkicu nie wpływa na numerację automatyczną.
            </p>
          )}
        </div>
      </Section>

      {/* ── Dates & payment ───────────────────────────────────────────── */}
      <Section title="Daty i płatność" icon={Calendar}>
        <Grid2>
          <Field label="Data wystawienia" required error={errors.issue_date?.message}>
            <Input {...register('issue_date')} type="date" />
          </Field>
          <Field label="Data sprzedaży" error={errors.sale_date?.message}>
            <Input {...register('sale_date')} type="date" />
          </Field>
          <Field label="Termin płatności" error={errors.due_date?.message}>
            <Input {...register('due_date')} type="date" />
          </Field>
          <Field label="Forma płatności" required error={errors.payment_method?.message}>
            <Select
              defaultValue="transfer"
              onValueChange={(v) => setValue('payment_method', v as LocalFormValues['payment_method'])}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(PAYMENT_LABELS).map(([v, l]) => (
                  <SelectItem key={v} value={v}>{l}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <label className="md:col-span-2 flex items-start gap-2.5 rounded-md border border-slate-200 dark:border-slate-700 px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              {...register('split_payment_mechanism')}
              className="mt-0.5 h-4 w-4 rounded border-slate-300"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-slate-700 dark:text-slate-200">Mechanizm podzielonej płatności (MPP)</span>
              <span className="text-xs text-slate-500">Oznacz fakturę jako objętą mechanizmem podzielonej płatności (P_18A=1).</span>
            </span>
          </label>
        </Grid2>
      </Section>

      {/* ── Line items ────────────────────────────────────────────────── */}
      <Section title="Pozycje faktury" icon={Hash}>
        <div className="overflow-x-auto -mx-5">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800">
                {['Lp.', 'Nazwa / opis', 'Jedn.', 'Ilość', 'Cena netto', 'Stawka VAT', 'Rabat %', 'Netto', 'VAT', 'Brutto', ''].map((h) => (
                  <th key={h} className="px-3 py-2.5 text-left text-xs font-semibold text-slate-400 uppercase tracking-wide bg-slate-50/50 dark:bg-slate-800/30 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fields.map((field, i) => {
                const c = computedItems[i] ?? { net_amount: 0, vat_amount: 0, gross_amount: 0 };
                return (
                  <tr
                    key={field.id}
                    className="border-b border-slate-50 dark:border-slate-800/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 group"
                  >
                    <td className="px-3 py-2 text-slate-400 text-xs w-8">{i + 1}</td>
                    <td className="px-2 py-2 min-w-[200px]">
                      <Input
                        {...register(`items.${i}.name`)}
                        placeholder="Nazwa usługi / towaru"
                        className={cn('h-8 text-sm', errors.items?.[i]?.name && 'border-red-400')}
                      />
                    </td>
                    <td className="px-2 py-2 w-20">
                      <Input
                        {...register(`items.${i}.unit`)}
                        placeholder="szt."
                        className="h-8 text-sm"
                      />
                    </td>
                    <td className="px-2 py-2 w-24">
                      <Input
                        {...register(`items.${i}.quantity`)}
                        type="number"
                        min={qtyMin}
                        
                        placeholder="1"
                        className={cn('h-8 text-sm text-right', errors.items?.[i]?.quantity && 'border-red-400')}
                      />
                    </td>
                    <td className="px-2 py-2 w-28">
                      <Input
                        {...register(`items.${i}.unit_price_net`)}
                        type="number"
                        min={priceMin}
                        
                        placeholder="0.00"
                        className={cn('h-8 text-sm text-right', errors.items?.[i]?.unit_price_net && 'border-red-400')}
                      />
                    </td>
                    <td className="px-2 py-2 w-24">
                      <Select
                        defaultValue={field.vat_rate ?? '23'}
                        onValueChange={(v) => setValue(`items.${i}.vat_rate`, v as VatRate)}
                      >
                        <SelectTrigger className="h-8 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {VAT_RATES.map((r) => (
                            <SelectItem key={r} value={r}>{VAT_LABELS[r]}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-2 py-2 w-20">
                      <Input
                        {...register(`items.${i}.discount_pct`)}
                        type="number"
                        min="0"
                        placeholder="0"
                        className="h-8 text-sm text-right"
                      />
                    </td>
                    {/* Computed read-only cells */}
                    <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300 tabular-nums text-xs whitespace-nowrap w-28">
                      {fmt2(c.net_amount)}
                    </td>
                    <td className="px-3 py-2 text-right text-slate-500 tabular-nums text-xs whitespace-nowrap w-24">
                      {fmt2(c.vat_amount)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold text-slate-800 dark:text-slate-200 tabular-nums text-xs whitespace-nowrap w-28">
                      {fmt2(c.gross_amount)}
                    </td>
                    <td className="px-2 py-2 w-8">
                      <button
                        type="button"
                        onClick={() => fields.length > 1 && remove(i)}
                        disabled={fields.length <= 1}
                        className="opacity-0 group-hover:opacity-100 transition-opacity w-6 h-6 flex items-center justify-center rounded hover:bg-red-50 dark:hover:bg-red-900/20 text-slate-400 hover:text-red-500 disabled:pointer-events-none disabled:opacity-20"
                        aria-label="Usuń pozycję"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {/* Totals footer */}
            <tfoot className="border-t-2 border-slate-200 dark:border-slate-700">
              <tr>
                <td colSpan={7} className="px-3 py-3 text-xs font-semibold text-slate-400 uppercase tracking-wide text-right">
                  Razem
                </td>
                <td className="px-3 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200 tabular-nums text-right whitespace-nowrap">
                  {fmt2(totals.net_total)} PLN
                </td>
                <td className="px-3 py-3 text-sm font-semibold text-slate-500 tabular-nums text-right whitespace-nowrap">
                  {fmt2(totals.vat_total)} PLN
                </td>
                <td colSpan={2} className="px-3 py-3 text-base font-bold text-slate-900 dark:text-white tabular-nums text-right whitespace-nowrap">
                  {fmt2(totals.gross_total)} PLN
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append(emptyItem())}
          className="mt-4 gap-1.5 border-dashed"
        >
          <Plus className="w-4 h-4" />
          Dodaj pozycję
        </Button>

        {errors.items?.root?.message && (
          <p className="text-xs text-red-500 mt-1">{errors.items.root.message}</p>
        )}
      </Section>

      {/* ── Notes ─────────────────────────────────────────────────────── */}
      <Section title="Uwagi" icon={CreditCard}>
        <Field label="Uwagi / stopka faktury" error={errors.notes?.message}>
          <textarea
            {...register('notes')}
            rows={3}
            placeholder="Opcjonalne uwagi widoczne na fakturze…"
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none transition-colors"
          />
        </Field>
      </Section>

      {/* ── Usage indicator (Starter plan only) ──────────────────────── */}
      {usage.isLimited && !usage.isLoading && (
        <div className={cn(
          'flex items-center gap-3 px-4 py-3 rounded-lg border text-sm transition-colors',
          usage.atLimit
            ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-400'
            : usage.nearLimit
              ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400'
              : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
        )}>
          <LimitIcon className="w-4 h-4 flex-shrink-0" />
          <div className="flex-1">
            {usage.atLimit ? (
              <span>
                Osiągnięto miesięczny limit <strong>{usage.limit}</strong> wystawionych faktur.
                {usage.override > 0 && <> (w tym {usage.override} dodatkowe od właściciela)</>}
                {' '}Zaktualizuj do Professional, aby wystawiać bez limitów.
              </span>
            ) : (
              <span>
                Wystawiono <strong>{usage.issued}</strong> z <strong>{usage.limit}</strong> faktur w tym miesiącu.
                {usage.override > 0 && <> (w tym {usage.override} dodatkowe od właściciela)</>}
                {' '}— pozostało <strong>{usage.remaining}</strong>.
              </span>
            )}
          </div>
          {!usage.atLimit && (
            <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium tabular-nums">
              <TrendingUp className="w-3 h-3" />
              {usage.issued}/{usage.limit}
            </div>
          )}
        </div>
      )}

      {/* ── Action bar ────────────────────────────────────────────────── */}
      {formMissing.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-4 py-3"
        >
          <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-red-700 dark:text-red-300">
            <p className="font-medium">Formularz zawiera błędy — uzupełnij wymagane pola:</p>
            <ul className="list-disc list-inside mt-1 space-y-0.5 text-xs">
              {formMissing.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        </div>
      )}
      {validationIssues.length > 0 && <InvoiceValidationSummary issues={validationIssues} />}
      <div className="sticky bottom-0 z-10 flex items-center justify-between gap-4 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 px-0 py-4">
        <div className="flex items-center gap-3">
          {/* Summary */}
          <div className="hidden sm:flex items-center gap-1 text-sm text-slate-500">
            <span>Brutto:</span>
            <span className="font-bold text-slate-900 dark:text-white tabular-nums">
              {fmt2(totals.gross_total)} PLN
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => { setIntent('draft'); onSubmit('draft'); }}
            className="gap-2"
          >
            {isPending && intent === 'draft' ? (
              <Loader className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            Zapisz szkic
          </Button>
          <Button
            type="button"
            disabled={isPending || (usage.isLimited && usage.atLimit)}
            onClick={() => { setIntent('validate'); onSubmit('validate'); }}
            className="gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-sm shadow-blue-600/20"
            title={usage.isLimited && usage.atLimit ? 'Osiągnięto miesięczny limit faktur' : undefined}
          >
            {isPending && intent === 'validate' ? (
              <Loader className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            Zwaliduj fakturę
          </Button>
        </div>
      </div>
    </form>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center gap-2.5 px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
        <div className="w-7 h-7 rounded-lg bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center">
          <Icon className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        </div>
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">{title}</h2>
      </div>
      <div className="px-5 py-5">{children}</div>
    </section>
  );
}

function Grid2({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {children}
    </div>
  );
}

function Field({
  label,
  required,
  error,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <Label className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wide">
        {label}
        {required && <span className="text-red-500 ml-0.5">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function emptyItem() {
  return {
    name:           '',
    unit:           'szt.',
    quantity:       1,
    unit_price_net: 0,
    vat_rate:       '23' as VatRate,
    discount_pct:   undefined,
  };
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

function fmt2(n: number) {
  return new Intl.NumberFormat('pl-PL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

// Tiny helper to track which intent button was last pressed (for spinner state)
function useTransitionState<T>(initial: T): [T, (v: T) => void] {
  const ref = { current: initial };
  const set = (v: T) => { ref.current = v; };
  return [ref.current, set];
}
