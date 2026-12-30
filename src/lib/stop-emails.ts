/*
 * What pressing Stop on a page's email does (#279): it ends that page's
 * emails to them, and takes them out of what still waits to go to the
 * creator's email tools (#1936), which would write to them too.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { dropStoppedSends } from './email-tools.ts';
import { stopPerson } from './selling/buyer-email-store.ts';
import { sellingDb } from './selling/db.ts';

/** True once they're stopped, now or before; false for an unknown code. */
export async function stopPageEmails(
  env: { DB: D1Database },
  code: string,
  now = new Date()
): Promise<boolean> {
  const person = await stopPerson(sellingDb(env), code, now);
  if (!person) return false;
  try {
    await dropStoppedSends(env.DB, person, now);
  } catch (error) {
    // Their stop is kept, and each send looks for it before it goes.
    console.error(
      'email-tool-drop-failed',
      error instanceof Error ? error.name : 'unknown'
    );
  }
  return true;
}
