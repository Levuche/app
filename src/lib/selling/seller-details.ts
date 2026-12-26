/**
 * Tells Buildbase who sells, when a page's seller details change (#1554): the
 * legal or business name, a person or a business, and the address. Buildbase
 * keeps them on the seller, puts them on every order sold from then on, and
 * leaves the orders already made as they were. The email isn't sent: it's
 * the page's own.
 *
 * Asked as the signed-in person, so Buildbase checks
 * `workspace:selling:manage` again. Not needed while there's no seller yet
 * (the start of selling takes the details along) or while Buildbase doesn't
 * ask sellers for them.
 */
import type { WhoSells } from '../seller-contact.ts';

const TIMEOUT_MS = 5000;

/** Buildbase's 404s that mean there's nobody to tell. */
const NOBODY = new Set(['SELLER_NOT_FOUND', 'SELLING_UNAVAILABLE']);

export type SellerDetailsSent = 'sent' | 'not-needed' | 'failed';

export async function sendSellerDetails({
  serverUrl,
  sessionId,
  workspaceId,
  who,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  who: WhoSells;
  fetchFn?: typeof fetch;
}): Promise<SellerDetailsSent> {
  // The status and Buildbase's code only: never who it is about.
  const failed = (why: string | number, code?: unknown) => {
    console.error(
      JSON.stringify({
        message: 'Seller details were not sent',
        why,
        ...(typeof code === 'string' ? { code } : {}),
      })
    );
    return 'failed' as const;
  };
  if (!sessionId) return failed('no session');
  let answer: Response;
  try {
    answer = await fetchFn(
      `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling/contact`,
      {
        method: 'PUT',
        headers: {
          'x-session-id': sessionId,
          accept: 'application/json',
          'content-type': 'application/json',
        },
        // An address left empty is taken away there too.
        body: JSON.stringify({ ...who, address: who.address ?? '' }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
  } catch {
    return failed('network');
  }
  if (answer.ok) return 'sent';
  const body = (await answer.json().catch(() => null)) as {
    code?: unknown;
  } | null;
  if (answer.status === 404 && NOBODY.has(String(body?.code)))
    return 'not-needed';
  return failed(answer.status, body?.code);
}
