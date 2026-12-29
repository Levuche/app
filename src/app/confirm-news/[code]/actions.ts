'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { isStopCode } from '@/lib/selling/buyer-emails';
import { confirmPath, confirmSignup } from '@/lib/selling/news-signups';
import { eventSendsOn, sendEvent } from '@/lib/event-sends';
import { appUrl } from '@/lib/site';
import { databases } from '@/lib/sites';

/**
 * Someone who signed up on a page says yes to its creator's emails (#279).
 * The code from their own email is all it takes.
 */
export async function confirmNow(form: FormData) {
  const code = String(form.get('code') ?? '');
  if (!isStopCode(code)) redirect(confirmPath('unknown'));
  const env = await databases();
  await confirmSignup({ ...env }, code);
  // Now they're on the list: the creator's other apps hear of it, once.
  if (eventSendsOn()) {
    const signup = await env.DB.prepare(
      `SELECT site_id AS siteId, answer_id AS answerId FROM news_signups
       WHERE id = ?1 AND confirmed_at IS NOT NULL`
    )
      .bind(code)
      .first<{ siteId: string; answerId: string }>();
    if (signup)
      after(() =>
        sendEvent(
          env.DB,
          { appUrl },
          signup.siteId,
          'subscriber.added',
          signup.answerId
        )
      );
  }
  redirect(confirmPath(code));
}
