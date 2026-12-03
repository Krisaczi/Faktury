import { NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@/lib/supabase/server';
import { getEffectivePlanByCompanyId } from '@/lib/plans/canonical-plan';
import { getPlanLimits } from '@/lib/plans/plan-limits';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await getSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 });

    const { data: u } = await supabase
      .from('users')
      .select('company_id')
      .eq('id', user.id)
      .maybeSingle();

    if (!u?.company_id) {
      return NextResponse.json({ error: 'No company' }, { status: 403 });
    }

    const { count, error } = await supabase
      .from('vendors')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', u.company_id);

    if (error) throw error;

    const effectivePlan = await getEffectivePlanByCompanyId(u.company_id);
    const limits = await getPlanLimits(effectivePlan.planId);
    const limit = limits.maxVendorsContractors;
    const added = count ?? 0;
    const remaining = limit === null ? null : Math.max(0, limit - added);

    return NextResponse.json({
      added,
      limit,
      remaining,
      isLimited: limit !== null,
      atLimit: limit !== null && remaining === 0,
      nearLimit: limit !== null && remaining !== null && remaining <= Math.max(1, Math.ceil(limit * 0.2)),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
