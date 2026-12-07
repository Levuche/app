'use server';

import { revalidatePath } from 'next/cache';
import { siteStore } from '@/lib/db';
import { PART } from '@/lib/draft-saves';
import {
  checkFooter,
  type FooterContent,
  readFooter,
  withFooter,
} from '@/lib/footer';
import { sameJson } from '@/lib/same-json';
import { savePart } from '@/lib/saved-part';
import { anyJson, seenIn } from '@/lib/seen';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

export type FooterResult = {
  ok: boolean;
  message: string;
  /** What to fix, by field path, as "menu.0.href". */
  errors?: Record<string, string>;
  /** Once saved, the footer as saved, as the form's next `seen` (#437). */
  seen?: FooterContent;
} | null;

const SAVE_AGAIN = 'That didn’t save. Reload and try again.';

/**
 * Saves the site's own footer (C13): small links, copyright, credits and
 * layout, from Settings. Kept with the policy links (sites.legal) in the
 * draft, so visitors see it on every page once the creator publishes.
 * Admins and editors can, checked with Buildbase on every call, and only
 * over the footer the screen showed (#437).
 */
export const saveFooter = siteAction(
  'edit',
  {
    workspace: fromForm,
    refused: (message: string): FooterResult => ({ ok: false, message }),
  },
  async (
    access,
    _previous: FooterResult,
    form: FormData
  ): Promise<FooterResult> => {
    const workspaceId = access.site.workspaceId;
    const seen = seenIn(form, anyJson);
    let typed: unknown;
    try {
      typed = JSON.parse(String(form.get('footer') ?? '{}'));
    } catch {
      return { ok: false, message: SAVE_AGAIN };
    }
    if (seen === undefined) return { ok: false, message: SAVE_AGAIN };
    const checked = checkFooter(typed);
    if (checked.errors)
      return {
        ok: false,
        message: 'Nothing changed. Fix what’s marked.',
        errors: checked.errors,
      };
    const store = siteStore(await database(), { workspaceId });
    const saved = await savePart(access, PART.footer(), async () => {
      let changed = false;
      const links = await store.changeLegal(access.site.id, (links) => {
        changed = !sameJson(readFooter(links), seen);
        return changed ? null : withFooter(links, checked.footer);
      });
      return changed ? 'changed' : links;
    });
    if (!saved.ok) return { ok: false, message: saved.changed ?? SAVE_AGAIN };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      ok: true,
      message: 'Saved. Every page shows it once you publish.',
      seen: readFooter(saved.value),
    };
  }
);
