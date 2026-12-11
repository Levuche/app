// The Levuche affiliate program (#571): anyone signed in joins it on
// /affiliates and earns a share of what the people they bring pay Levuche
// (the page and its add-ons), as levuche.com/affiliates explains. The
// program itself lives in Buildbase (Billing > Selling > Affiliates), one
// per environment, so its id is read from there rather than kept in code
// or a variable: the app's own active program, found with the org key
// (its role reads marketplace_affiliate_programs).

/** How long the program lookup may take before /affiliates says it's closed. */
const TIMEOUT_MS = 5000;

/** The app's own program, as /affiliates needs it. */
export interface AffiliateProgram {
  id: string;
  name: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The first active program the app owns in Buildbase's answer to
 * `GET /api/marketplace/affiliate-programs?owner=app`, or null when there is
 * none (affiliates off, no program yet, or every program paused). A seller's
 * program is never the Levuche one, even if the filter were ignored.
 */
export function appProgramFrom(body: unknown): AffiliateProgram | null {
  const page = isRecord(body) && isRecord(body.data) ? body.data : body;
  const docs = isRecord(page) && Array.isArray(page.docs) ? page.docs : [];
  for (const doc of docs) {
    if (!isRecord(doc) || doc.active !== true) continue;
    if (!isRecord(doc.owner) || doc.owner.type !== 'app') continue;
    if (typeof doc._id !== 'string' || !/^[a-f0-9]{24}$/.test(doc._id))
      continue;
    return {
      id: doc._id,
      name: typeof doc.name === 'string' ? doc.name : '',
    };
  }
  return null;
}

/**
 * Reads the Levuche program from Buildbase with the org key
 * (`BUILDBASE_API_TOKEN`, `<orgId>:<secret>`). Null when there is no key,
 * no open program, or Buildbase didn't answer: /affiliates then says the
 * program isn't open, and nothing else changes.
 */
export async function readAffiliateProgram({
  serverUrl,
  token,
  fetchFn = fetch,
}: {
  serverUrl: string;
  token: string | undefined;
  fetchFn?: typeof fetch;
}): Promise<AffiliateProgram | null> {
  if (!token?.includes(':')) return null;
  const url = new URL(
    `${serverUrl.replace(/\/+$/, '')}/api/marketplace/affiliate-programs`
  );
  url.searchParams.set('owner', 'app');
  url.searchParams.set('limit', '20');
  try {
    const answer = await fetchFn(url, {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok) {
      console.error(`The affiliate program wasn't read (${answer.status})`);
      return null;
    }
    return appProgramFrom(await answer.json().catch(() => null));
  } catch (error) {
    console.error("The affiliate program wasn't read", String(error));
    return null;
  }
}
