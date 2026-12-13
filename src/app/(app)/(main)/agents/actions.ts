'use server';

import { revalidatePath } from 'next/cache';
import { agentRequests, SETTABLE_GROUPS } from '@/lib/agent/requests';
import { requireUser } from '@/lib/buildbase';
import { database } from '@/lib/sites';

export type SettingsResult = { ok: boolean; message: string } | null;

/**
 * Saves the creator's choice for each group of actions: an agent asks
 * first ("ask", the default) or acts at once ("allow"). The choice is the
 * signed-in creator's own and covers every page they can change. Buying
 * isn't among them: it always asks.
 */
export async function saveAgentSettings(
  _previous: SettingsResult,
  form: FormData
): Promise<SettingsResult> {
  const user = await requireUser();
  const chosen = SETTABLE_GROUPS.map((group) => ({
    group,
    mode: form.get(group),
  }));
  if (chosen.some(({ mode }) => mode !== 'ask' && mode !== 'allow'))
    return { ok: false, message: 'That didn’t save. Reload and try again.' };
  const store = agentRequests(await database());
  for (const { group, mode } of chosen)
    await store.setMode(user.id, group, mode as 'ask' | 'allow');
  revalidatePath('/agents');
  return { ok: true, message: 'Saved. Your agents follow it from now on.' };
}
