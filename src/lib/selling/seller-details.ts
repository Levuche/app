/**
 * Tells Buildbase who sells, when a page's seller details change (#1554): the
 * legal or business name, a person or a business, and the address. Buildbase
 * keeps them on the seller, puts them on every order sold from then on, and
 * leaves the orders already made as they were. The email isn't sent: it's
 * the page's own.
 *
 * Buildbase keeps the name and the address with the seller's invoice
 * details, which have a form of their own. So a save here sends only what
 * the person changed: a form that shows less than Buildbase has, or an older
 * name, never writes over what's there.
 *
 * Asked as the signed-in person, so Buildbase checks
 * `workspace:selling:manage` again. Not needed while there's no seller yet
 * (the start of selling takes the details along) or while Buildbase doesn't
 * ask sellers for them.
 */
import {
  readSellerDetails,
  type SellerDetails,
  type WhoSells,
} from '../seller-contact.ts';

const TIMEOUT_MS = 5000;

/** Buildbase's 404s that mean there's nobody to tell. */
const NOBODY = new Set(['SELLER_NOT_FOUND', 'SELLING_UNAVAILABLE']);

/** Who sells, as Buildbase has it; a part that wasn't read is left out. */
export type KnownDetails = Partial<Omit<SellerDetails, 'email'>>;

interface Asking {
  serverUrl: string;
  sessionId: string | null | undefined;
  workspaceId: string;
  fetchFn?: typeof fetch;
}

const addressOf = (
  { serverUrl, workspaceId }: Asking,
  path: 'contact' | 'invoicing'
) =>
  `${serverUrl.replace(/\/+$/, '')}/api/v1/public/workspaces/${encodeURIComponent(workspaceId)}/selling/${path}`;

/**
 * What Buildbase has on a seller, from their invoice details, for the form
 * that changes it. Nothing known when it doesn't answer. A name or an
 * address the form can't hold isn't known either, so no save cuts it short.
 */
export async function readKnownDetails(asking: Asking): Promise<KnownDetails> {
  const { sessionId, fetchFn = fetch } = asking;
  if (!sessionId) return {};
  try {
    const answer = await fetchFn(addressOf(asking, 'invoicing'), {
      headers: { 'x-session-id': sessionId, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!answer.ok) return {};
    const body = (await answer.json()) as {
      invoiceIssuer?: Record<string, unknown> | null;
    };
    if (body.invoiceIssuer === undefined) return {};
    const { legalName, business, address } = readSellerDetails({
      contact: body.invoiceIssuer,
    });
    const has = body.invoiceIssuer ?? {};
    return {
      business,
      ...(legalName || !has.legalName ? { legalName } : {}),
      ...(address || !has.address ? { address } : {}),
    };
  } catch {
    return {};
  }
}

/**
 * The details a form shows, Buildbase's own first since receipts and
 * invoices print those, and what they're known to be there: for a part that
 * wasn't read, what was saved here.
 */
export function withKnownDetails(
  saved: SellerDetails,
  known: KnownDetails
): { shown: SellerDetails; known: Required<KnownDetails> } {
  const { email: _ours, ...here } = saved;
  return {
    shown: {
      ...saved,
      legalName: known.legalName || saved.legalName,
      business: known.business ?? saved.business,
      address: known.address || saved.address,
    },
    known: { ...here, ...known },
  };
}

/**
 * What of the saved form to tell Buildbase: each part that isn't as it's
 * known there. An address is only sent empty when one was taken away.
 */
export function whatChanged(
  who: WhoSells,
  known: Required<KnownDetails>
): Partial<WhoSells> {
  const at = who.address ?? '';
  return {
    ...(who.legalName !== known.legalName ? { legalName: who.legalName } : {}),
    ...(who.business !== known.business ? { business: who.business } : {}),
    ...(at !== known.address ? { address: at } : {}),
  };
}

export type SellerDetailsSent = 'sent' | 'not-needed' | 'failed';

/** Sends what changed; nothing changed is nothing to send. */
export async function sendSellerDetails(
  asking: Asking & { changed: Partial<WhoSells> }
): Promise<SellerDetailsSent> {
  const { sessionId, changed, fetchFn = fetch } = asking;
  if (!Object.keys(changed).length) return 'not-needed';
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
    answer = await fetchFn(addressOf(asking, 'contact'), {
      method: 'PUT',
      headers: {
        'x-session-id': sessionId,
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(changed),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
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
