// A page owner's affiliate program on their own page (app#1018): what
// `/affiliates` and `/affiliates/terms` on a creator's address show. Which
// programs are the page's comes from D1 (`owner_programs`, written only from
// Buildbase's list for the page's workspace); what each pays is asked of
// Buildbase's public answer, so a program paused or changed a moment ago
// never reads as before for more than a minute. Joining stays in the app.
//
// Shown only where programPageOpen says so (OWNER_AFFILIATES on and the
// fans' terms published), as nobody could join otherwise.
import {
  type PublicProgram,
  programPageOpen,
  publicProgramFrom,
} from '../../src/lib/selling/affiliate-page.ts';
import {
  FAN_TERMS_DOC_PATH,
  fanTermsVersions,
} from '../../src/lib/selling/affiliate-terms.ts';
import { versionInEffect } from '../../src/lib/selling/current.ts';
import { openProgramsOf } from '../../src/lib/selling/owner-affiliates.ts';
import {
  sellerTermsDoc,
  shownTerms,
} from '../../src/lib/selling/seller-terms-text.ts';
import { orgOf } from './buy.ts';
import type { SitesEnv } from './serve.ts';

/** How long Buildbase may take before the page says to try again. */
const TIMEOUT_MS = 2500;

const settings = (env: SitesEnv) => env as unknown as Record<string, unknown>;

/** Whether this deploy shows programs on creators' pages at all. */
export const programsShown = (env: SitesEnv) =>
  programPageOpen(settings(env)) !== null;

export type ProgramAnswer =
  /** Nothing open here: the page isn't found. */
  | { kind: 'missing' }
  /** Null when Buildbase didn't answer: it says to try again. */
  | { kind: 'programs'; programs: PublicProgram[] | null; terms: boolean };

/** One program from Buildbase: null when it isn't open; throws when unread. */
async function readProgram(
  key: { server: string; orgId: string },
  id: string
): Promise<PublicProgram | null> {
  const answer = await fetch(
    `${key.server}/api/v1/guest/${encodeURIComponent(key.orgId)}/affiliate-programs/${id}`,
    {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // The same answer for everyone: Cloudflare keeps it a minute.
      cf: {
        cacheEverything: true,
        cacheTtlByStatus: { '200-299': 60, '404': 60, '500-599': 0 },
      },
    } as RequestInit
  );
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`status ${answer.status}`);
  return publicProgramFrom(await answer.json(), id);
}

/** The open programs of a page, for `/affiliates`. */
export async function servePrograms(
  env: SitesEnv,
  siteId: string
): Promise<ProgramAnswer> {
  const open = programPageOpen(settings(env));
  const key = orgOf(env);
  if (!open || !key) return { kind: 'missing' };
  const ids = await openProgramsOf(env.DB, siteId);
  if (!ids.length) return { kind: 'missing' };
  const read = await Promise.allSettled(ids.map((id) => readProgram(key, id)));
  const programs = read.flatMap((one) =>
    one.status === 'fulfilled' && one.value ? [one.value] : []
  );
  const failed = read.find((one) => one.status === 'rejected');
  if (failed)
    console.error(
      JSON.stringify({
        message: 'A page’s affiliate program could not be read',
        error:
          failed.reason instanceof Error ? failed.reason.message : 'unknown',
      })
    );
  if (!programs.length && !failed) return { kind: 'missing' };
  return {
    kind: 'programs',
    programs: programs.length ? programs : null,
    terms: open === 'terms',
  };
}

/** The fans' terms as published, for `/affiliates/terms`. */
export interface FanTerms {
  version: string;
  effectiveAt: string;
  body: string;
}

/**
 * The fans' terms in effect, word for word as the join page has people
 * agree to them; null when none are, and 'busy' when they can't be read or
 * aren't the text that was published.
 */
export async function serveFanTerms(
  env: SitesEnv
): Promise<FanTerms | 'busy' | null> {
  if (programPageOpen(settings(env)) !== 'terms') return null;
  try {
    const list = settings(env).FAN_TERMS_VERSIONS;
    const versions = fanTermsVersions({
      FAN_TERMS_VERSIONS: typeof list === 'string' ? list : undefined,
    });
    const now = versionInEffect(versions);
    const key = orgOf(env);
    if (!now || !key) return null;
    const terms = await shownTerms(
      await sellerTermsDoc({
        serverUrl: key.server,
        token: key.token,
        path: FAN_TERMS_DOC_PATH,
      })(),
      versions
    );
    if (terms.state !== 'ready') throw new Error(terms.state);
    return {
      version: terms.version,
      effectiveAt: now.effectiveAt,
      body: terms.body,
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'The fans’ terms could not be shown',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return 'busy';
  }
}
