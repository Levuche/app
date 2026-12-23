'use server';

import { redirect } from 'next/navigation';
import { stopEmails } from '@/lib/selling/buyer-email-store';
import { isStopCode, stopPath } from '@/lib/selling/buyer-emails';
import { database } from '@/lib/sites';

/**
 * A buyer ends a page's emails to them (#279). The code from their own
 * email is all it takes, and all it can do is stop them.
 */
export async function stopNow(form: FormData) {
  const code = String(form.get('code') ?? '');
  if (!isStopCode(code)) redirect(stopPath('unknown'));
  await stopEmails(await database(), code);
  redirect(stopPath(code));
}
