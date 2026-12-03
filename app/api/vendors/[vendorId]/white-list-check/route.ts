import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { verifyOnWhiteList } from '@/lib/white-list/verify';

/**
 * POST /api/vendors/[vendorId]/white-list-check
 * Body: { accountId: string }
 *
 * Verifies one of the vendor's bank accounts against the Polish VAT
 * White List (MF API), persists the result on the vendor_bank_accounts
 * row, and records a white_list_audit entry.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { vendorId: string } }
) {
  try {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { data: userRecord } = await supabase
      .from('users')
      .select('company_id')
      .eq('id', user.id)
      .maybeSingle();

    if (!userRecord?.company_id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const companyId = userRecord.company_id;

    const body = await req.json().catch(() => null);
    const accountId = typeof body?.accountId === 'string' ? body.accountId : '';
    if (!accountId) {
      return NextResponse.json({ error: 'Missing accountId' }, { status: 400 });
    }

    const { data: vendor } = await supabase
      .from('vendors')
      .select('id, nip')
      .eq('id', params.vendorId)
      .eq('company_id', companyId)
      .maybeSingle();

    if (!vendor) {
      return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
    }
    if (!vendor.nip) {
      return NextResponse.json(
        { error: 'Vendor has no NIP — add one before verifying the account' },
        { status: 422 },
      );
    }

    const { data: account } = await supabase
      .from('vendor_bank_accounts')
      .select('id, bank_account_number')
      .eq('id', accountId)
      .eq('vendor_id', vendor.id)
      .maybeSingle();

    if (!account) {
      return NextResponse.json({ error: 'Bank account not found' }, { status: 404 });
    }

    // Current VAT register: passing null date uses today's check.
    const result = await verifyOnWhiteList(vendor.nip, account.bank_account_number, null);

    const verified = result.status === 'VALID';
    const { error: updateError } = await supabase
      .from('vendor_bank_accounts')
      .update({
        verified_on_white_list: verified,
        verification_date: new Date().toISOString(),
      })
      .eq('id', account.id);
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }

    const { error: auditError } = await supabase.from('white_list_audit').insert({
      vendor_id: vendor.id,
      company_id: companyId,
      nip: vendor.nip,
      iban: account.bank_account_number,
      result: result.status,
      message: result.message,
      actor_id: user.id,
      event_type: verified ? 'WHITE_LIST_CHECK_SUCCESS' : 'WHITE_LIST_CHECK_FAILED',
    });
    if (auditError) {
      console.error('[white-list-check] audit insert failed', auditError);
    }

    return NextResponse.json({
      status: result.status,
      companyName: result.companyName,
      taxId: result.taxId,
      bankAccount: result.bankAccount,
      message: result.message,
      verifiedOnWhiteList: verified,
      verificationDate: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[api/vendors/[vendorId]/white-list-check]', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 },
    );
  }
}
