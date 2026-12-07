'use server';

import { isSafeHref } from '@levuche/ui';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/buildbase';
import { fullLink } from '@/lib/full-link';
import { shortLinkStore } from '@/lib/short-link-store';
import {
  checkShortLink,
  LINK_TAGS,
  MAX_SHORT_LINKS,
  type ShortLinkErrors,
  type ShortLinkFields,
} from '@/lib/short-links';
import { PART } from '@/lib/draft-saves';
import { savePart } from '@/lib/saved-part';
import { aString, seenIn } from '@/lib/seen';
import { fromForm } from '@/lib/site-action';
import { database, siteAction } from '@/lib/sites';

export interface ShortLinkState {
  /** What's in each box: what was typed, kept when it wasn't saved. */
  values: ShortLinkFields;
  /** What to fix, by box. */
  errors?: ShortLinkErrors;
  /** What happened, for the status line. */
  said?: string;
  /** Why nothing was saved. */
  failed?: string;
  /** Once a link is changed, its new saved time, as the form's `seen`. */
  seen?: string;
}

const EMPTY: ShortLinkFields = {
  name: '',
  target: '',
  source: '',
  medium: '',
  campaign: '',
};

const valuesFrom = (form: FormData): ShortLinkFields => ({
  name: String(form.get('name') ?? ''),
  // "shop.com/sale" is read as https://shop.com/sale.
  target: fullLink(String(form.get('target') ?? '').trim()),
  ...(Object.fromEntries(
    LINK_TAGS.map((tag) => [tag, String(form.get(tag) ?? '')])
  ) as Pick<ShortLinkFields, (typeof LINK_TAGS)[number]>),
});

/** Short links take a form and refuse with what was typed, kept. */
const LINKS = {
  workspace: fromForm,
  refused: (failed: string, _: ShortLinkState, form: FormData) => ({
    values: valuesFrom(form),
    failed,
  }),
};

/**
 * Makes a short link (#30) under the page's address. Only those who may
 * change the site (SITE_EDIT: admins and editors) can, checked with
 * Buildbase on every call. The target has to be a full https address that
 * @levuche/ui's isSafeHref passes. It works at once while the page is live.
 */
export const addShortLink = siteAction(
  'edit',
  LINKS,
  async (
    { site },
    _: ShortLinkState,
    form: FormData
  ): Promise<ShortLinkState> => {
    const workspaceId = site.workspaceId;
    const values = valuesFrom(form);
    const store = shortLinkStore(await database(), { workspaceId });
    const checked = checkShortLink(values, {
      isSafeHref,
      taken: await store.names(site.id),
    });
    if (checked.errors)
      return {
        values,
        errors: checked.errors,
        failed: 'Nothing was saved. Fix what’s marked.',
      };
    const user = await requireUser();
    const made = await store.create(site.id, checked.fields, user.id);
    if (made === 'full')
      return {
        values,
        failed: `A page has up to ${MAX_SHORT_LINKS} short links. Remove one you don’t use, then try again.`,
      };
    if (made === 'taken')
      return {
        values,
        errors: { name: 'Another of your short links has this name.' },
        failed: 'Nothing was saved. Fix what’s marked.',
      };
    if (!made)
      return { values, failed: 'That didn’t save. Reload and try again.' };
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      values: EMPTY,
      said: `Made /go/${made.name}. It works at once while your page is live.`,
    };
  }
);

/**
 * Changes where a short link goes and its tags, or removes it, as the
 * button pressed says (intent: save or remove). Its name stays.
 */
export const changeShortLink = siteAction(
  'edit',
  LINKS,
  async (
    access,
    _: ShortLinkState,
    form: FormData
  ): Promise<ShortLinkState> => {
    const { site } = access;
    const workspaceId = site.workspaceId;
    const linkId = String(form.get('linkId') ?? '');
    const values = valuesFrom(form);
    const store = shortLinkStore(await database(), { workspaceId });
    // Changed or removed only as the screen showed it, so a teammate's
    // newer change isn't lost without a word (#437).
    const seen = seenIn(form, aString);
    const part = PART.shortLink(linkId);
    const notSaved = (changed: string | null) => ({
      values,
      failed: changed ?? 'This link is gone. Reload to see the latest.',
    });
    if (!seen) return notSaved(null);

    if (form.get('intent') === 'remove') {
      const removed = await savePart(access, part, () =>
        store.remove(site.id, linkId, seen)
      );
      if (!removed.ok) return notSaved(removed.changed);
      revalidatePath(`/sites/${workspaceId}`, 'layout');
      return { values, said: 'Removed.' };
    }

    const checked = checkShortLink(values, { isSafeHref, withName: false });
    if (checked.errors)
      return {
        values,
        errors: checked.errors,
        failed: 'Nothing was saved. Fix what’s marked.',
      };
    const saved = await savePart(access, part, () =>
      store.update(site.id, linkId, checked.fields, seen)
    );
    if (!saved.ok) return notSaved(saved.changed);
    revalidatePath(`/sites/${workspaceId}`, 'layout');
    return {
      values: checked.fields,
      said: 'Saved. The link goes there now.',
      seen: saved.value,
    };
  }
);
