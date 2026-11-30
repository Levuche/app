'use server';

import { isSafeHref } from '@levuche/ui';
import { revalidatePath } from 'next/cache';
import { siteStore } from '@/lib/db';
import {
  checkLegalForm,
  emptyLegalForm,
  LEGAL_KINDS,
  type LegalForm,
  type LegalKind,
} from '@/lib/legal';
import { database, getSite, SITE_EDIT } from '@/lib/sites';

export interface PoliciesState {
  /** What's in each box: what was saved, or what was typed when it wasn't. */
  values: LegalForm;
  /** What to fix, by box. */
  errors?: Partial<Record<LegalKind, string>>;
  /** What happened, for the status line. */
  said?: string;
  /** Why nothing was saved. */
  failed?: string;
}

/**
 * Saves the site's policy links (#10) into its draft, for the next publish.
 * Only those who may change the site (SITE_EDIT: admins and editors) can,
 * checked with Buildbase on every call, whatever the page showed. Every link
 * has to be a full https link that @levuche/ui's isSafeHref passes; an empty
 * box takes that link off.
 */
export async function savePolicies(
  _: PoliciesState,
  form: FormData
): Promise<PoliciesState> {
  const workspaceId = String(form.get('workspaceId') ?? '');
  const { site, can } = await getSite(workspaceId);
  const values = Object.fromEntries(
    LEGAL_KINDS.map((kind) => [kind, String(form.get(kind) ?? '').trim()])
  ) as LegalForm;
  if (!can(SITE_EDIT))
    return { values, failed: 'You can look at this page, but not change it.' };
  const checked = checkLegalForm(values, isSafeHref);
  if (checked.errors)
    return {
      values,
      errors: checked.errors,
      failed: 'Nothing was saved. Fix the links marked below.',
    };
  const saved = await siteStore(await database(), { workspaceId }).setLegal(
    site.id,
    checked.links
  );
  if (!saved)
    return {
      values,
      failed: 'That didn’t save. Reload the page and try again.',
    };
  revalidatePath(`/sites/${workspaceId}`, 'layout');
  return {
    values: emptyLegalForm(checked.links),
    said: 'Saved. Your page shows these links once you publish.',
  };
}
