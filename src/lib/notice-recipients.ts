// Who hears about a page (#443): its owner and admins, the people who may
// act on a payment problem, a takedown or what visitors sent. Read from
// Buildbase each time a notice goes out, never stored, so a removed admin
// stops getting them at once and an editor or viewer never gets one.
//
// Buildbase's organization API, GET /api/workspaces/{id} with the org API
// key (BUILDBASE_API_TOKEN), gives the owner (`createdBy`) and the members
// with their role and email. The key's API role needs `workspaces` and
// `users` read: without `users`, members come back without emails and
// nobody is told (the buildbase skill, app#512).
//
// Plain TS with relative imports, so both Workers and plain Node tests use
// it. Never throws; logs only `label`, the step and Buildbase's status.
import { GUEST_EMAIL_DOMAIN } from './guest.ts';
import { ROLE } from './permissions.ts';

export interface RecipientsConfig {
  /** Buildbase's API, without a trailing slash. */
  serverUrl: string;
  /** `<orgId>:<secret>`. */
  token: string;
}

/** The most people one notice goes to. */
export const MAX_RECIPIENTS = 5;

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

// A guest's address is Buildbase's placeholder (#1109): nothing is sent there.
const addressOf = (value: unknown) =>
  typeof value === 'string' &&
  value.length <= 254 &&
  EMAIL.test(value.trim()) &&
  !value.trim().toLowerCase().endsWith(`@${GUEST_EMAIL_DOMAIN}`)
    ? value.trim()
    : null;

/** The person a workspace row names, as an object or a bare id. */
type Person =
  | { _id?: unknown; email?: unknown; role?: unknown; deleted?: unknown }
  | string;

/**
 * The page's owner and admins' addresses, the owner's first, then each
 * admin's in Buildbase's order, without repeats, at most MAX_RECIPIENTS.
 * Editors, viewers and removed members are never in it. Empty when the
 * workspace can't be read or names no address.
 */
export async function noticeRecipients(
  config: RecipientsConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch,
  label = 'notice-recipients'
): Promise<string[]> {
  let body: { createdBy?: Person | null; users?: Person[] };
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/workspaces/${encodeURIComponent(workspaceId)}`,
      {
        headers: { authorization: `Bearer ${config.token}` },
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) {
      console.error(label, 'lookup', response.status);
      return [];
    }
    body = (await response.json()) as typeof body;
  } catch {
    console.error(label, 'lookup', 'network');
    return [];
  }
  const users = (Array.isArray(body?.users) ? body.users : []).filter(
    (one): one is Exclude<Person, string> =>
      typeof one === 'object' && one !== null && !one.deleted
  );
  const owner = body?.createdBy;
  const ownerId = typeof owner === 'string' ? owner : owner?._id;
  const ownerRow =
    typeof owner === 'object' && owner
      ? owner
      : users.find((one) => one._id === ownerId);
  const found = new Set<string>();
  const fromOwner =
    typeof ownerRow === 'object' && ownerRow ? addressOf(ownerRow.email) : null;
  if (fromOwner) found.add(fromOwner);
  for (const one of users)
    if (one.role === ROLE.admin) {
      const address = addressOf(one.email);
      if (address) found.add(address);
    }
  return [...found].slice(0, MAX_RECIPIENTS);
}
