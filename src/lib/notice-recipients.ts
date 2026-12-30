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
  | {
      _id?: unknown;
      name?: unknown;
      email?: unknown;
      role?: unknown;
      deleted?: unknown;
    }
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
  return (await readRecipients(config, workspaceId, fetchFn, label)) ?? [];
}

/** The same, but null when the workspace can't be read, to ask again later. */
export async function readRecipients(
  config: RecipientsConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch,
  label = 'notice-recipients'
): Promise<string[] | null> {
  const people = await teamMembers(config, workspaceId, fetchFn, label);
  if (!people) return null;
  return [
    ...new Set(
      people
        .filter((one) => one.isOwner || one.role === ROLE.admin)
        .flatMap((one) => one.email ?? [])
    ),
  ].slice(0, MAX_RECIPIENTS);
}

/**
 * The currency a workspace pays Levuche in ("inr"), kept by Buildbase from
 * its first payment. Null before one, and when it can't be read.
 */
export async function paidCurrency(
  config: RecipientsConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch
): Promise<string | null> {
  try {
    const response = await fetchFn(
      `${config.serverUrl}/api/workspaces/${encodeURIComponent(workspaceId)}`,
      {
        headers: { authorization: `Bearer ${config.token}` },
        signal: AbortSignal.timeout(10_000),
      }
    );
    if (!response.ok) return null;
    const { billingCurrency } = (await response.json()) as {
      billingCurrency?: unknown;
    };
    return typeof billingCurrency === 'string' && billingCurrency.trim()
      ? billingCurrency.trim().toLowerCase()
      : null;
  } catch {
    return null;
  }
}

/** Someone on a page's team, as Buildbase lists them. */
export interface TeamMember {
  id: string;
  name: string | null;
  /** An address that may be written to, or null. */
  email: string | null;
  role: string | null;
  isOwner: boolean;
}

/**
 * Everyone on the page's team, the owner first, then in Buildbase's order,
 * without repeats and without anyone removed. Null when it can't be read.
 */
export async function teamMembers(
  config: RecipientsConfig,
  workspaceId: string,
  fetchFn: typeof fetch = fetch,
  label = 'team-members'
): Promise<TeamMember[] | null> {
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
      return null;
    }
    body = (await response.json()) as typeof body;
  } catch {
    console.error(label, 'lookup', 'network');
    return null;
  }
  const users = (Array.isArray(body?.users) ? body.users : []).filter(
    (one): one is Exclude<Person, string> =>
      typeof one === 'object' && one !== null && !one.deleted
  );
  const owner = body?.createdBy;
  const ownerId = typeof owner === 'string' ? owner : owner?._id;
  // Their own row in the list fills what the owner's lacks.
  const row = ownerId ? users.find((one) => one._id === ownerId) : undefined;
  const ownerRow =
    typeof owner === 'object' && owner
      ? { ...row, ...owner, email: addressOf(owner.email) ?? row?.email }
      : row;
  const member = (one: Exclude<Person, string>, isOwner: boolean) => ({
    id: typeof one._id === 'string' ? one._id : '',
    name: typeof one.name === 'string' && one.name.trim() ? one.name : null,
    email: addressOf(one.email),
    role: typeof one.role === 'string' ? one.role : null,
    isOwner,
  });
  return [
    ...(ownerRow ? [member(ownerRow, true)] : []),
    ...users.filter((one) => one !== row).map((one) => member(one, false)),
  ];
}
