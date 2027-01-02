'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { aiStore, readWeights } from '@/lib/ai/store';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';

// What the Levuche team sets for the built-in AI. Checks the signed-in user
// is staff again, whatever the page showed.

function done(result: string): never {
  revalidatePath('/staff/ai');
  redirect(`/staff/ai?done=${result}`);
}

/** Saves each AI's share, who may ask, and the most a month may cost. */
export async function saveAi(form: FormData) {
  const user = await requireStaff();
  const weights = readWeights((name) => form.get(name));
  if (!weights) done('bad-share');
  const cap = String(form.get('cap') ?? '').trim();
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(cap) || Number(cap) > 1000) done('bad-cap');
  await aiStore(await database()).save(
    {
      weights,
      openTo: form.get('open') === 'everyone' ? 'everyone' : 'team',
      monthCapCents: Math.round(Number(cap) * 100),
    },
    user.id
  );
  done('saved');
}
