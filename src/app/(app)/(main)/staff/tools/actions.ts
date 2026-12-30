'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { isToolName, toolStops } from '@/lib/page-tools';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

// The Levuche team's stops for the tools on pages. Each one checks the
// signed-in user is staff again, whatever the page showed.

function done(result: string): never {
  revalidatePath('/staff/tools');
  redirect(`/staff/tools?done=${result}`);
}

/** Stops every tool, one tool on every page, or one page's tools. */
export async function stop(form: FormData) {
  const user = await requireStaff();
  const stops = toolStops(await database());
  const why = String(form.get('why') ?? '')
    .trim()
    .slice(0, 300);
  if (!why) done('no-why');
  const which = String(form.get('which') ?? '');
  if (which === 'all' || isToolName(which)) {
    await stops.stop(which === 'all' ? 'all' : `tool:${which}`, why, user.id);
    done('stopped');
  }
  // A page by its address, as the team reads it: maya.levuche.page or maya.
  const handle = String(form.get('handle') ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split(/[/.]/)[0];
  const site = handle ? await stops.siteOf(handle) : null;
  if (!site) done('no-page');
  await stops.stop(`site:${site}`, why, user.id);
  done('stopped');
}

/** Ends a stop: those tools run again from the next visit. */
export async function start(form: FormData) {
  await requireStaff();
  const what = String(form.get('what') ?? '').slice(0, 80);
  const gone = await toolStops(await database()).start(what);
  done(gone ? 'started' : 'not-changed');
}
