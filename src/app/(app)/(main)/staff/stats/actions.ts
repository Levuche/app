'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { utcDay } from '@/lib/page-stats';
import { statsReader } from '@/lib/page-stats-env';
import { runRollup } from '@/lib/page-stats-rollup';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

/** Analytics Engine keeps about 90 days, so older days can't be summed again. */
const RERUN_DAYS = 90;

/**
 * Sums one day's points into page_stats_daily again (#460, #464), for a
 * night the job missed or failed. Staff only, checked again here. Safe to
 * repeat: the rows are written over, not added to.
 */
export async function rerunRollup(form: FormData) {
  await requireStaff();
  const day = String(form.get('day') ?? '');
  const now = new Date();
  const ok =
    /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    day < utcDay(now) &&
    day >= utcDay(now, RERUN_DAYS);
  if (!ok) redirect('/staff/stats?done=bad-day');
  const result = await runRollup(await statsReader(), await database(), {
    day,
    now,
  });
  revalidatePath('/staff/stats');
  redirect(
    `/staff/stats?done=${result.ok ? 'rerun' : 'rerun-failed'}&day=${day}`
  );
}
