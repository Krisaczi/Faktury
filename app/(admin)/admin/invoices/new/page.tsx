import { redirect } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { InvoiceForm } from '@/components/admin/invoice-form';
import { PageHeader, Stack } from '@/components/ui/layout-primitives';
import { canWriteInvoice, type AppRole } from '@/lib/permissions';
import { getBuyerCompanyById } from '@/app/(admin)/admin/companies/actions';
import type { Customer } from '@/components/invoice/customer-picker';

export const metadata = { title: 'Admin — Nowa faktura' };

async function getSellerDefaults(buyerCompanyId?: string) {
  const supabase = await getSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return undefined;

  const { data: userRecord } = await supabase
    .from('users')
    .select('company_id, role')
    .eq('id', user.id)
    .maybeSingle();

  if (!userRecord?.company_id) return undefined;

  const { data: company } = await supabase
    .from('companies')
    .select('name, nip, product_type, street, address_line2, city, zip, state_region, country, invoice_numbering_mode')
    .eq('id', userRecord.company_id)
    .maybeSingle();

  if (!company) return undefined;

  const addressParts = [
    company.street,
    [company.zip, company.city].filter(Boolean).join(' '),
    company.country,
  ].filter(Boolean);
  const sellerAddress = addressParts.join(', ');

  // Fetch last-updated metadata from company_address_audit
  const { data: lastAudit } = await supabase
    .from('company_address_audit')
    .select('changed_by, created_at')
    .eq('company_id', userRecord.company_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let updatedByName: string | null = null;
  if (lastAudit?.changed_by) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', lastAudit.changed_by)
      .maybeSingle();
    updatedByName = profile?.full_name ?? null;
  }

  // Prefill buyer if a buyer_company_id was provided
  let buyerDefaults: {
    buyer_name?:         string;
    buyer_nip?:          string;
    buyer_address?:      string;
    buyer_email?:        string;
    buyer_company_id?:   string;
  } | undefined;

  let initialCustomer: Customer | null = null;

  if (buyerCompanyId) {
    const detail = await getBuyerCompanyById(buyerCompanyId);
    if (detail) {
      const bc = detail.company;
      const addressParts = [bc.street, bc.postal_code, bc.city, bc.country].filter(Boolean).join(', ');
      buyerDefaults = {
        buyer_name:         bc.name,
        buyer_nip:          bc.nip ?? undefined,
        buyer_address:      addressParts || undefined,
        buyer_email:        bc.billing_email ?? bc.email ?? undefined,
        buyer_company_id:   bc.id,
      };
      initialCustomer = {
        id:            bc.id,
        name:          bc.name,
        nip:           bc.nip ?? null,
        street:        bc.street ?? null,
        postal_code:   bc.postal_code ?? null,
        city:          bc.city ?? null,
        country:       bc.country ?? 'Polska',
        email:         bc.email ?? null,
        phone:         bc.phone ?? null,
        billing_email: bc.billing_email ?? null,
        last_used_at:  bc.last_used_at ?? null,
      };
    }
  }

  return {
    name:          company.name,
    nip:           company.nip ?? '',
    address:       sellerAddress,
    addressDetails: {
      addressLine1:  company.street ?? '',
      addressLine2:  company.address_line2 ?? '',
      city:          company.city ?? '',
      postalCode:    company.zip ?? '',
      stateRegion:   company.state_region ?? '',
      country:       company.country ?? 'PL',
      vatId:         company.nip ?? '',
    },
    addressMeta: {
      updatedAt:      lastAudit?.created_at ?? null,
      updatedByName,
    },
    role:          (userRecord.role ?? 'accountant') as AppRole,
    productType:   company.product_type ?? null,
    invoiceNumberingMode: (company.invoice_numbering_mode ?? 'manual') as 'auto' | 'manual',
    buyerDefaults,
    initialCustomer,
  };
}

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: { buyer_company_id?: string };
}) {
  const defaults = await getSellerDefaults(searchParams.buyer_company_id);

  if (!canWriteInvoice(defaults?.role, defaults?.productType)) redirect('/admin/invoices');

  const sellerDefaults = defaults
    ? { name: defaults.name, nip: defaults.nip, address: defaults.address }
    : undefined;

  return (
    <Stack gap="6" className="max-w-5xl">
      <div>
        <Link
          href="/admin/invoices"
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 dark:hover:text-white transition-colors w-fit mb-4"
        >
          <ArrowLeft className="w-4 h-4" />
          Wróć do listy
        </Link>
        <PageHeader
          title="Nowa faktura"
          description="Wypełnij formularz, aby wystawić fakturę lub zapisać szkic."
        />
      </div>

      <InvoiceForm
        mode="create"
        sellerDefaults={sellerDefaults}
        buyerDefaults={defaults?.buyerDefaults}
        initialCustomer={defaults?.initialCustomer ?? null}
        sellerAddressDetails={defaults?.addressDetails}
        sellerAddressMeta={defaults?.addressMeta}
        sellerRole={defaults?.role}
        defaultNumberingMode={defaults?.invoiceNumberingMode}
      />
    </Stack>
  );
}
