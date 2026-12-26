'use server';

import { redirect } from 'next/navigation';
import { isStopCode } from '@/lib/selling/buyer-emails';
import { confirmPath, confirmSignup } from '@/lib/selling/news-signups';
import { databases } from '@/lib/sites';

/**
 * Someone who signed up on a page says yes to its creator's emails (#279).
 * The code from their own email is all it takes.
 */
export async function confirmNow(form: FormData) {
  const code = String(form.get('code') ?? '');
  if (!isStopCode(code)) redirect(confirmPath('unknown'));
  await confirmSignup({ ...(await databases()) }, code);
  redirect(confirmPath(code));
}
