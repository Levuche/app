'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { siteIdByHandle } from '@/lib/selling/switches';
import { readShowcaseFor } from '@/lib/showcase';
import { endShowcase, makeShowcase, shareShowcase } from '@/lib/showcase-store';
import { appUrl } from '@/lib/site';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

// The Levuche team's showcase pages (#565). Each action checks the
// signed-in person is on the team again, whatever the screen showed.

function done(result: string): never {
  revalidatePath('/staff/showcases');
  redirect(`/staff/showcases?done=${result}`);
}

/** Makes a page that has never been published a showcase for an account. */
export async function make(form: FormData) {
  const user = await requireStaff();
  const account = readShowcaseFor(form.get('account'));
  if (!account) done('no-account');
  const db = await database();
  const siteId = await siteIdByHandle(db, String(form.get('handle') ?? ''));
  if (!siteId) done('no-page');
  done(await makeShowcase(db, { siteId, account, by: user.id }));
}

/** Turns a showcase back into an ordinary page; its links stop at once. */
export async function end(form: FormData) {
  await requireStaff();
  const ended = await endShowcase(
    await database(),
    String(form.get('siteId') ?? '')
  );
  done(ended ? 'ended' : 'not-changed');
}

/** What pressing Share answers, shown once on the screen. */
export type Shared =
  | { link: string; endsAt: string; error?: undefined }
  | { error: string; link?: undefined };

/**
 * A new share link for a showcase. The token is shown once, to whoever
 * pressed Share, and never put in an address, so it isn't kept in a log.
 */
export async function share(_previous: Shared | null, form: FormData) {
  const user = await requireStaff();
  const made = await shareShowcase(
    await database(),
    String(form.get('siteId') ?? ''),
    user.id
  );
  if (!made)
    return {
      error:
        'No link made: this page is no longer a showcase, has ended or is paused. Reload to see.',
    } satisfies Shared;
  return {
    link: `${appUrl}/showcase/${made.token}`,
    endsAt: made.endsAt,
  } satisfies Shared;
}
