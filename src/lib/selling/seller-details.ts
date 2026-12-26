/**
 * Who sells by law (#1554), passed to Buildbase when Seller details
 * changes it: `PUT /api/v1/public/workspaces/:id/selling/contact`, the
 * call `SellingApi.saveSellerDetails` makes in @buildbase/sdk 1.25.0, as
 * the signed-in creator's session. Buildbase checks
 * `workspace:selling:manage` again; an order already paid keeps the
 * details of its day (`sellerAtSale`).
 *
 * Buildbase answers 404 while the app doesn't ask sellers for them, and
 * before the workspace has a seller: then there's nothing to correct, and
 * the details go with Start selling instead (the payments step's
 * `sellerDetails`). It is a PUT that sets values, so saving twice is the
 * same as once.
 *
 * The details are personal data shown to buyers: nothing here logs them,
 * only the status Buildbase answered.
 */
import type { SellerDetailsInput } from '@buildbase/sdk';

/** How long Buildbase may take. */
const TIMEOUT_MS = 5000;

/** What passing the details on came to. */
export type SellerDetailsSaved =
  /** Buildbase keeps them now. */
  | { kind: 'saved' }
  /** Nothing to correct yet: no seller, or the app doesn't ask (404). */
  | { kind: 'not-yet' }
  /** The person may not change them (401, 403). */
  | { kind: 'refused' }
  /** Buildbase wants these fields fixed (422 SELLER_DETAILS_NEEDED). */
  | { kind: 'fix'; fields: string[] }
  /** Buildbase didn't answer, or failed: try again. */
  | { kind: 'down' };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The fields a refusal names, from `fields` or `details.fields`. */
function fieldsOf(body: unknown): string[] {
  const from = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((one): one is string => typeof one === 'string')
      : [];
  if (!isRecord(body)) return [];
  const own = from(body.fields);
  return own.length
    ? own
    : isRecord(body.details)
      ? from(body.details.fields)
      : [];
}

function logAnswer(status: number | 'none') {
  console.error(
    JSON.stringify({
      message: 'Seller details not passed to Buildbase',
      status,
    })
  );
}

/** Passes the details to Buildbase for `workspaceId`; never throws. */
export async function saveSellerDetails({
  serverUrl,
  sessionId,
  workspaceId,
  details,
  fetchFn = fetch,
}: {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  details: SellerDetailsInput;
  fetchFn?: typeof fetch;
}): Promise<SellerDetailsSaved> {
  if (!sessionId) return { kind: 'refused' };
  const url = `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling/contact`;
  let answer: Response;
  try {
    answer = await fetchFn(url, {
      method: 'PUT',
      headers: {
        'x-session-id': sessionId,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(details),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    logAnswer('none');
    return { kind: 'down' };
  }
  if (answer.ok) return { kind: 'saved' };
  if (answer.status === 404) return { kind: 'not-yet' };
  if (answer.status === 401 || answer.status === 403) {
    logAnswer(answer.status);
    return { kind: 'refused' };
  }
  if (answer.status === 422) {
    const body = (await answer.json().catch(() => null)) as unknown;
    logAnswer(422);
    return { kind: 'fix', fields: fieldsOf(body) };
  }
  logAnswer(answer.status);
  return { kind: 'down' };
}
