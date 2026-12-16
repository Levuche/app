// The Levuche affiliate program (#571): anyone signed in joins it on
// /affiliates and earns a share of what the people they bring pay Levuche
// (the page and its add-ons), as levuche.com/affiliates explains. The
// program itself lives in Buildbase (Billing > Selling > Affiliates), one
// per environment. Its id comes from the variable AFFILIATE_PROGRAM_ID of
// each GitHub environment, baked in as NEXT_PUBLIC_AFFILIATE_PROGRAM_ID
// (docs/DEPLOY.md), and the program is
// read from Buildbase's public guest route, which needs no key. The org key
// can't list programs: /api/marketplace/* takes only a console session or an
// admin key, and the app's key is an app-server key (ADMIN_SCOPE_REQUIRED).

/** How long the program lookup may take before /affiliates says it's closed. */
const TIMEOUT_MS = 5000;

/** The app's own program, as /affiliates needs it. */
export interface AffiliateProgram {
  id: string;
  name: string;
  /**
   * What it pays, as a whole or decimal percent of what people pay (30 for
   * 30%), when it pays a percent; null for a fixed amount or an answer
   * without one. Said in the app's "Earn …" line, never typed into copy.
   */
  percent: number | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const OBJECT_ID = /^[a-f0-9]{24}$/;

/**
 * The program in Buildbase's answer, when it is the app's own, active one
 * with the id asked for; null otherwise. A seller's program is never the
 * Levuche one, and a paused program offers nothing to join.
 */
export function appProgramFrom(
  body: unknown,
  id: string
): AffiliateProgram | null {
  const doc = isRecord(body) && isRecord(body.data) ? body.data : body;
  if (!isRecord(doc) || doc._id !== id || doc.active !== true) return null;
  if (!isRecord(doc.owner) || doc.owner.type !== 'app') return null;
  const bps = doc.percentBps;
  const percent =
    doc.kind === 'percent' &&
    typeof bps === 'number' &&
    Number.isInteger(bps) &&
    bps > 0 &&
    bps <= 10000
      ? bps / 100
      : null;
  return { id, name: typeof doc.name === 'string' ? doc.name : '', percent };
}

/**
 * Reads the Levuche program from Buildbase's guest route
 * (`GET /api/v1/guest/<org>/affiliate-programs/<id>`, where `<org>` is the
 * org id, followed by `-<environment>` for a development environment). Null
 * when no id is set, the program isn't open, or Buildbase didn't answer:
 * /affiliates then says the program isn't open, and nothing else changes.
 */
export async function readAffiliateProgram({
  serverUrl,
  orgId,
  environment,
  programId,
  fetchFn = fetch,
}: {
  serverUrl: string;
  orgId: string;
  environment?: string;
  programId: string | undefined;
  fetchFn?: typeof fetch;
}): Promise<AffiliateProgram | null> {
  const id = programId?.trim() ?? '';
  if (!OBJECT_ID.test(id) || !OBJECT_ID.test(orgId)) return null;
  const org = environment ? `${orgId}-${environment}` : orgId;
  const url = `${serverUrl.replace(/\/+$/, '')}/api/v1/guest/${encodeURIComponent(
    org
  )}/affiliate-programs/${id}`;
  try {
    const answer = await fetchFn(url, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok) {
      console.error(`The affiliate program wasn't read (${answer.status})`);
      return null;
    }
    return appProgramFrom(await answer.json().catch(() => null), id);
  } catch (error) {
    console.error("The affiliate program wasn't read", String(error));
    return null;
  }
}
