/*
 * What the lead dashboard's API routes share (/api/staff/leads): who is
 * asking, and the answers. Signed out is 401, signed in but not on the
 * Levuche team is 403 with nothing else said (G1, G2), and every write
 * must be the dashboard's own JSON fetch (refuseCrossSiteAuthPost, G5).
 * The staff check reads the profile on every request, so taking someone
 * off the team stops them at their next request (G4).
 */
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { getUser } from './buildbase';
import type { ChangeLead, CreateLead, SetStatus } from './lead-store';
import type { LeadActor } from './leads';
import { database } from './sites';
import { refuseCrossSiteFormPost } from './same-origin';
import { isStaff, isStaffAdmin } from './staff';

const headers = { 'Cache-Control': 'no-store' };

export const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers });

/**
 * The team member asking, as a person, with the database; or the answer
 * that refuses them. Writes also refuse anything but this site's JSON.
 */
export async function staffRequest(
  request: Request,
  write = false
): Promise<
  | { actor: LeadActor; db: Awaited<ReturnType<typeof database>> }
  | { refused: Response }
> {
  if (write) {
    // A DELETE has no body, so it can't be JSON: only where it came from
    // is checked. (A browser sends no cross-site DELETE without CORS.)
    const refused =
      request.method === 'DELETE'
        ? refuseCrossSiteFormPost(request)
        : refuseCrossSiteAuthPost(request);
    if (refused) return { refused };
  }
  const user = await getUser();
  if (!user) return { refused: answer({ error: 'Sign in first.' }, 401) };
  if (!isStaff(user))
    return { refused: answer({ error: 'Not allowed.' }, 403) };
  return {
    actor: {
      userId: user.id,
      via: 'person',
      admin: isStaffAdmin(user),
      name: user.name,
    },
    db: await database(),
  };
}

/** The JSON body as an object, or null. */
export async function bodyOf(
  request: Request
): Promise<Record<string, unknown> | null> {
  const body = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>)
    : null;
}

/** The answer for a store result that didn't go through. */
export function refusal(
  result: Exclude<CreateLead | ChangeLead | SetStatus, { ok: true }>
) {
  switch (result.kind) {
    case 'duplicate':
      return answer(
        {
          error: 'Already in the dashboard.',
          leadId: result.matches[0]?.leadId,
          matches: result.matches,
        },
        409
      );
    case 'invalid':
      return answer(
        { error: result.problems[0]?.problem, problems: result.problems },
        422
      );
    case 'refused':
      return answer({ error: result.problem, allowed: result.allowed }, 422);
    case 'no-batch':
      return answer({ error: 'No research batch with that id.' }, 422);
    case 'not-found':
      return answer({ error: 'No lead with that id.' }, 404);
    case 'locked':
      return answer(
        { error: 'This lead is marked Do not contact and can’t be changed.' },
        423
      );
    case 'changed':
      return answer(
        { error: 'Someone else changed this lead. Load it again.' },
        409
      );
    case 'limited':
      return answer(
        { error: 'Too many changes this minute. Try again shortly.' },
        429
      );
  }
}

/** Refusals of a lead's page, showcase and share-link steps (phase 2). */
type PageRefusal =
  | { kind: 'not-found' | 'locked' | 'limited' }
  | { kind: 'no-site' | 'has-site' | 'no-page' | 'no-account' }
  /** The page isn't one the team member may edit (showcase-access.ts). */
  | { kind: 'not-member' }
  | { kind: 'no-showcase' | 'too-many-links' }
  | {
      kind: 'taken' | 'other-lead';
      lead: { leadId: string; displayName: string };
    }
  | { kind: 'not-made'; why: string }
  | { kind: 'invalid'; problem: string };

const NOT_MADE: Record<string, string> = {
  'no-page': 'That page is paused or deleted, so it can’t be a showcase.',
  published:
    'That page has been published, so it is public already and can’t be a showcase.',
  'removed-before':
    'That account asked for a page made for it to come down, so it can’t be a showcase again.',
};

/** The answer for a page, showcase or share-link step that didn't go. */
export function pageRefusal(result: PageRefusal) {
  switch (result.kind) {
    case 'not-found':
    case 'locked':
    case 'limited':
      return refusal({ ok: false, kind: result.kind });
    case 'no-site':
      return answer({ error: 'No Levuche page at that address.' }, 404);
    case 'has-site':
      return answer(
        { error: 'This lead has a page already. Unlink it first.' },
        409
      );
    case 'not-member':
      return answer(
        {
          error:
            'You can’t edit that page, so you can’t link it or make it a showcase.',
        },
        403
      );
    case 'no-page':
      return answer(
        { error: 'Link a page to this lead first (its page is missing).' },
        409
      );
    case 'no-account':
      return answer(
        { error: 'Give the account the showcase is for: the lead has none.' },
        422
      );
    case 'taken':
      return answer(
        {
          error: `That page is linked to another lead, ${result.lead.displayName}.`,
          leadId: result.lead.leadId,
        },
        409
      );
    case 'other-lead':
      return answer(
        {
          error: `That account belongs to another lead, ${result.lead.displayName}.`,
          leadId: result.lead.leadId,
        },
        409
      );
    case 'not-made':
      return answer(
        { error: NOT_MADE[result.why] ?? 'It can’t be a showcase now.' },
        409
      );
    case 'no-showcase':
      return answer(
        {
          error:
            'No link made: the page isn’t a showcase now, or it has ended or is paused.',
        },
        409
      );
    case 'too-many-links':
      return answer(
        { error: 'Too many share links made lately. Wait a few minutes.' },
        429
      );
    case 'invalid':
      return answer({ error: result.problem }, 422);
  }
}
