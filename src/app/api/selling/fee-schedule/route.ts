// Levuche's fee schedule (#250): Buildbase's fee rule, Stripe's estimate
// and the example prices, which levuche.com/fees draws its worked examples
// from (src/lib/selling/fee-schedule.ts). It holds nothing about any
// creator, so anyone may read it, from any site, without signing in. With
// any part missing it answers 503 and the page says the examples can't be
// shown.
import {
  feeRuleConfig,
  feeSchedule,
  loadFeeRule,
  readScheduleExamples,
} from '@/lib/selling/fee-schedule';
import { readStripeEstimate } from '@/lib/selling/fees';

export const dynamic = 'force-dynamic';

const CORS = { 'Access-Control-Allow-Origin': '*' };

export async function GET() {
  const examples = readScheduleExamples(process.env.FEE_SCHEDULE_EXAMPLES);
  const estimate = readStripeEstimate(process.env.STRIPE_FEE_ESTIMATE);
  const rule =
    examples && estimate ? await loadFeeRule(feeRuleConfig()) : undefined;
  const schedule = feeSchedule(rule, estimate, examples);
  if (!schedule)
    return Response.json(
      { error: 'The fee schedule is not available right now.' },
      { status: 503, headers: { ...CORS, 'Cache-Control': 'no-store' } }
    );
  return Response.json(schedule, {
    headers: {
      ...CORS,
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    },
  });
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET' },
  });
}
