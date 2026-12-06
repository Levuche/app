'use server';

import { revalidatePath } from 'next/cache';
import { siteStore } from '@/lib/db';
import { checkFooter, withFooter } from '@/lib/footer';
import { database, getSite, SITE_EDIT } from '@/lib/sites';

export type FooterResult = {
  ok: boolean;
  message: string;
  /** What to fix, by field path, as "menu.0.href". */
  errors?: Record<string, string>;
} | null;

/**
 * Saves the site's own footer (C13): small links, copyright, credits and
 * layout, from Settings. Kept with the policy links (sites.legal) in the
 * draft, so visitors see it on every page once the creator publishes.
 * Admins and editors can, checked with Buildbase on every call.
 */
export async function saveFooter(
  _previous: FooterResult,
  form: FormData
): Promise<FooterResult> {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const { site, can } = await getSite(workspaceId);
  if (!can(SITE_EDIT))
    return {
      ok: false,
      message: 'Only admins and editors of this page can change this.',
    };
  let typed: unknown;
  try {
    typed = JSON.parse(String(form.get('footer') ?? '{}'));
  } catch {
    return { ok: false, message: 'That didn’t save. Reload and try again.' };
  }
  const checked = checkFooter(typed);
  if (checked.errors)
    return {
      ok: false,
      message: 'Nothing changed. Fix what’s marked.',
      errors: checked.errors,
    };
  const saved = await siteStore(await database(), {
    workspaceId,
  }).changeLegal(site.id, (links) => withFooter(links, checked.footer));
  if (saved === false || saved === null)
    return { ok: false, message: 'That didn’t save. Reload and try again.' };
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  return {
    ok: true,
    message: 'Saved. Every page shows it once you publish.',
  };
}
