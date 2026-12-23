// The signed-in person in the Levuche affiliate program, read on the server
// (feature: the badge carries the page owner's code, and the app shows
// people their own link). Server code only.
//
// Their code is asked of Buildbase with their own session
// (`GET /me/affiliates`, the SDK's AffiliatesApi, as the join card and
// dashboard read it in the browser), so it is always the person's own row
// as Buildbase keeps it: nothing a browser sends is trusted. It is kept in
// D1 (src/lib/affiliate-codes.ts) and copied onto every page whose
// workspace they own, never one they only help with, so the sites Worker
// can put it on the badge.
import { AffiliatesApi, ApiVersion, referralLink } from '@buildbase/sdk';
import { cache } from 'react';
import {
  codeFromAffiliates,
  isFresh,
  keepCode,
  keptCode,
} from '@/lib/affiliate-codes';
import { readAffiliateProgram } from '@/lib/affiliate-program';
import { bb, currentSessionId, getUser } from '@/lib/buildbase';
import { buildbase } from '@/lib/buildbase-config';
import { setBadgeRefs } from '@/lib/db';
import { ownerMembership } from '@/lib/permissions';
import { websiteUrl } from '@/lib/site';
import {
  pagesOfPrograms,
  type SharedPage,
  sharedPagesFrom,
} from '@/lib/selling/owner-affiliates';
import { ownerAffiliatesOn } from '@/lib/selling/switches';
import { database } from '@/lib/sites';

/** How long Buildbase may take before a screen goes on without the answer. */
const TIMEOUT_MS = 4000;

/** The app's own program, as each environment names it (docs/DEPLOY.md). */
export function affiliateProgramId(): string | null {
  const id = process.env.NEXT_PUBLIC_AFFILIATE_PROGRAM_ID?.trim() ?? '';
  return /^[a-f0-9]{24}$/.test(id) ? id : null;
}

/**
 * The app's own program, asked of Buildbase once per request: /affiliates
 * shows it, and what someone who hasn't joined is offered comes from it too.
 */
export const levucheProgram = cache(() =>
  readAffiliateProgram({
    serverUrl: buildbase.serverUrl,
    orgId: buildbase.orgId,
    environment: buildbase.environment,
    programId: affiliateProgramId() ?? undefined,
  })
);

/** The person in the program, as the app shows it. */
export type MyAffiliate =
  | {
      joined: true;
      /** Their code, upper case. */
      code: string;
      /** Their link, as their affiliate dashboard shows it: levuche.com/?ref=CODE. */
      link: string;
    }
  | {
      joined: false;
      /** What the program pays, when it pays a percent (30 for 30%). */
      percent: number | null;
    };

/**
 * Their code in the app's program, from Buildbase with their session: the
 * code, null when they haven't joined or aren't active, or undefined when
 * Buildbase didn't answer (then nothing is kept or changed).
 */
async function codeFromBuildbase(
  programId: string
): Promise<string | null | undefined> {
  const sessionId = await currentSessionId();
  if (!sessionId) return undefined;
  const api = new AffiliatesApi({
    serverUrl: buildbase.serverUrl,
    version: ApiVersion.V1,
    sessionId,
  });
  try {
    return codeFromAffiliates(
      await api.mine({ programId, limit: 20 }, AbortSignal.timeout(TIMEOUT_MS)),
      programId
    );
  } catch (error) {
    // The status only: the session id is a credential.
    console.error(
      JSON.stringify({
        message: 'Buildbase did not say who is an affiliate',
        status: (error as { status?: number }).status ?? null,
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
    return undefined;
  }
}

/**
 * Puts the code on every page whose workspace this person owns, as
 * Buildbase says (`isOwner`, the one check for the owner, docs/ROLES.md),
 * or takes it off with null. Pages they're an admin, editor or viewer of
 * keep their own owner's code. Buildbase's list names who made each page,
 * which is its owner (ownerMembership); only the rest are asked one by one.
 */
async function codeOnOwnPages(userId: string, code: string | null) {
  const [db, workspaces] = await Promise.all([database(), bb.workspace.list()]);
  const own = await Promise.all(
    workspaces.map(async (workspace) => {
      const me =
        ownerMembership(userId, workspace.createdBy) ??
        (await bb.workspace.permissions(workspace._id).catch(() => null));
      return me?.isOwner === true ? [workspace._id] : [];
    })
  );
  await setBadgeRefs(db, own.flat(), code);
}

async function shown(code: string | null): Promise<MyAffiliate | null> {
  if (code) {
    const link = referralLink(websiteUrl, code);
    return link ? { joined: true, code, link } : null;
  }
  // Someone who hasn't joined is offered it only while the program is open.
  const program = await levucheProgram();
  return program ? { joined: false, percent: program.percent } : null;
}

/**
 * Asks Buildbase for the signed-in person's code now, keeps it, and copies
 * it onto their own pages: always with `pages: 'always'` (the affiliate
 * screen and its join), else only when it changed. Null when nobody is
 * signed in, the program isn't set up here, or Buildbase didn't answer.
 */
export async function refreshMyAffiliate({
  pages = 'changed',
}: { pages?: 'always' | 'changed' } = {}): Promise<MyAffiliate | null> {
  const programId = affiliateProgramId();
  const user = programId ? await getUser() : null;
  if (!programId || !user) return null;
  const code = await codeFromBuildbase(programId);
  if (code === undefined) return null;
  const changed = await keepCode(await database(), user.id, code);
  if (changed || pages === 'always')
    await codeOnOwnPages(user.id, code).catch((error: unknown) =>
      console.error(
        JSON.stringify({
          message: 'The affiliate code was not put on the pages',
          error: error instanceof Error ? error.message : 'unknown',
        })
      )
    );
  return shown(code);
}

/**
 * The signed-in person in the program, for Home, Publish and Settings:
 * what D1 kept when it is fresh, else asked of Buildbase again (which also
 * keeps their pages' badges up to date). Null when there's nothing to show:
 * nobody signed in, no program here, or no answer from Buildbase yet.
 */
export async function myAffiliate(): Promise<MyAffiliate | null> {
  const programId = affiliateProgramId();
  const user = programId ? await getUser() : null;
  if (!programId || !user) return null;
  try {
    const kept = await keptCode(await database(), user.id);
    if (isFresh(kept)) return shown(kept!.code);
    return (await refreshMyAffiliate()) ?? (kept ? shown(kept.code) : null);
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'Could not read the affiliate code',
        error: error instanceof Error ? error.message : 'unknown',
      })
    );
    return null;
  }
}

/**
 * The creators' pages the signed-in person shares through those creators'
 * own programs (app#1023), from Buildbase with their own session. Empty
 * while page owners' programs are off, for someone in none, and when
 * Buildbase didn't answer.
 */
export async function pagesYouShare(): Promise<SharedPage[]> {
  if (!ownerAffiliatesOn(process.env)) return [];
  const sessionId = await currentSessionId();
  if (!sessionId) return [];
  try {
    const api = new AffiliatesApi({
      serverUrl: buildbase.serverUrl,
      version: ApiVersion.V1,
      sessionId,
    });
    const rows = await api.mine({ limit: 50 }, AbortSignal.timeout(TIMEOUT_MS));
    const ids = rows.docs.map((row) => row.programId);
    return sharedPagesFrom(rows, await pagesOfPrograms(await database(), ids));
  } catch (error) {
    console.error(
      JSON.stringify({
        message: 'The pages someone shares were not read',
        status: (error as { status?: number }).status ?? null,
        error: error instanceof Error ? error.name : 'unknown',
      })
    );
    return [];
  }
}
