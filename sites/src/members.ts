// The members area of a creator's page (#383) and a member's own membership
// (#384), for a buyer signed in with an emailed link (account.ts).
//
// `/members` draws the sections their tier opens. `/account/membership`
// shows one membership, and its forms cancel it, keep it or move it to
// another tier. Nothing from the browser is trusted but the order's id: it
// is looked for among the orders Buildbase has for the signed-in email and
// this page's workspace, and the subscription is read from that order. A
// buyer's cancel is at the end of the period they paid for, or at once while a
// payment is refused.
//
// When Buildbase can't be read, the page says to try again, never that
// someone isn't a member.
import type {
  MembersView,
  MembershipView,
} from '@/components/page-members-view';
import type { PageSnapshot } from '../../src/lib/db.ts';
import {
  membershipPresses,
  type SoldTiers,
  soldTiers,
  tiersOpen,
} from '../../src/lib/selling/member-tiers.ts';
import {
  heldTiers,
  type Member,
  type MemberOrder,
  memberOrders,
  MEMBERSHIPS_READ,
  movesFor,
  readMember,
  readMovePreview,
} from '../../src/lib/selling/members.ts';
import type { OrderLink } from '../../src/lib/selling/order.ts';
import type { AccountEnv } from './account.ts';
import type { OrgKey } from './buy.ts';
import { askOrder } from './guest-order.ts';

export const MEMBERS_PATH = 'members';
export const MEMBERSHIP_PATH = 'account/membership';

/** How long Buildbase may take before the page says to try again. */
const TIMEOUT_MS = 6000;
/** A move takes a payment: the provider answers before Buildbase does. */
const CHANGE_TIMEOUT_MS = 25_000;
/** Pages of 100 orders looked through for memberships. */
const PAGES_READ = 3;

export interface MembersAsk {
  key: OrgKey;
  workspaceId: string;
  email: string;
  ip: string;
}

/** One call to Buildbase's selling API; `status` 0 when it didn't answer. */
async function call(
  { key, ip }: Pick<MembersAsk, 'key' | 'ip'>,
  what: string,
  /** A path under the org key, or an order opened by its own link. */
  path: string | OrderLink,
  { body }: { body?: Record<string, unknown> } = {}
): Promise<{ status: number; body: unknown }> {
  try {
    const answer =
      typeof path === 'string'
        ? await fetch(`${key.server}${path}`, {
            method: body ? 'POST' : 'GET',
            headers: {
              accept: 'application/json',
              Authorization: `Bearer ${key.token}`,
              ...(body
                ? {
                    'Content-Type': 'application/json',
                    'Idempotency-Key': crypto.randomUUID(),
                  }
                : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
            signal: AbortSignal.timeout(body ? CHANGE_TIMEOUT_MS : TIMEOUT_MS),
          })
        : await askOrder(key, path, ip, { timeoutMs: TIMEOUT_MS });
    if (!answer.ok) console.error(`${what} was refused (${answer.status})`);
    return {
      status: answer.status,
      body: await answer.json().catch(() => null),
    };
  } catch (error) {
    // Its name only: the message can hold the address, and so the email.
    console.error(
      `${what} got no answer`,
      error instanceof Error ? error.name : 'unknown'
    );
    return { status: 0, body: null };
  }
}

/** The membership orders of this email on this page; null for no answer. */
async function ordersOf(asked: MembersAsk): Promise<MemberOrder[] | null> {
  const found: MemberOrder[] = [];
  for (let page = 1; page <= PAGES_READ; page++) {
    const { status, body } = await call(
      asked,
      'A member’s orders',
      `/api/v1/server/commerce/buyers/orders?${new URLSearchParams({
        email: asked.email,
        sellerType: 'workspace',
        sellerId: asked.workspaceId,
        page: String(page),
        limit: '100',
      })}`
    );
    const read = status === 200 ? memberOrders(body, asked.workspaceId) : null;
    if (!read) return null;
    found.push(...read.orders);
    if (!read.more || found.length >= MEMBERSHIPS_READ) break;
  }
  return found.slice(0, MEMBERSHIPS_READ);
}

/** One order's membership; null when it holds none, 'busy' for no answer. */
async function memberOf(
  asked: MembersAsk,
  order: MemberOrder
): Promise<Member | null | 'busy'> {
  const { status, body } = await call(asked, 'A membership', {
    orderId: order.orderId,
    token: order.token,
  });
  if (status === 200) return readMember(body, order, asked.workspaceId);
  return status === 404 ? null : 'busy';
}

/** All of them, and whether one couldn't be read. */
async function membersOf(asked: MembersAsk) {
  const orders = await ordersOf(asked);
  if (!orders) return null;
  const read = await Promise.all(orders.map((one) => memberOf(asked, one)));
  return {
    members: read.filter((one): one is Member => !!one && one !== 'busy'),
    missed: read.includes('busy'),
  };
}

/**
 * What this email has here before it joins: a membership that goes on, and
 * whether it had a free trial. Null when Buildbase can't say.
 */
export async function membershipsOfEmail(
  asked: MembersAsk
): Promise<{ member: boolean; hadTrial: boolean } | null> {
  const read = await membersOf(asked);
  if (!read || read.missed) return null;
  return {
    member: read.members.some((one) => one.status !== 'ended'),
    hadTrial: read.members.some((one) => one.trial),
  };
}

/** What the page has sold as memberships. */
export const soldHere = async (env: AccountEnv, siteId: string) =>
  soldTiers(await membershipPresses(env.DB, siteId));

/** A page's members area for this buyer, or for nobody signed in. */
export async function membersArea({
  asked,
  sold,
  sections,
  paths,
}: {
  /** Null when nobody is signed in. */
  asked: MembersAsk | null;
  sold: SoldTiers;
  /** The page's members-only sections that `opens` lets through. */
  sections: (
    opens: (who: string) => boolean
  ) => Promise<PageSnapshot['blocks']>;
  paths: { home: string; signIn: string; account: string; membership: string };
}): Promise<{ status: number; view: MembersView }> {
  const closed = {
    view: 'members' as const,
    state: 'closed' as const,
    joinHref: paths.home,
    accountHref: asked ? paths.account : null,
    signInHref: asked ? null : paths.signIn,
    email: asked?.email ?? null,
  };
  if (!asked) return { status: 200, view: closed };
  const read = await membersOf(asked);
  const open = read?.members.filter((one) => one.opens) ?? [];
  if (!open.length)
    return read && !read.missed
      ? { status: 200, view: closed }
      : { status: 503, view: { view: 'members', state: 'busy' } };
  const held = heldTiers(open, sold);
  // The one of the highest tier speaks for them where only one can.
  const first =
    open.find((one) =>
      sold.tiers.some(
        (tier) =>
          tier === held[0] &&
          sold.variant(one.itemId, one.variantId)?.tier === tier
      )
    ) ?? open[0];
  return {
    status: 200,
    view: {
      view: 'members',
      state: 'open',
      tier: [...new Set(held.map((one) => one.name))].join(', ') || null,
      welcome: open.flatMap((one) => one.welcome ?? []),
      community: first.community,
      manageHref:
        open.length === 1
          ? `${paths.membership}?order=${first.orderId}`
          : paths.account,
      sections: await sections((who) => tiersOpen(sold, held, who)),
    },
  };
}

/** What a press did, said on the membership's page after it. */
export const DONE = [
  'cancelled',
  'over',
  'kept',
  'moved',
  'moves',
  'stays',
  'failed',
  'unsure',
] as const;
export type Done = (typeof DONE)[number];
/** What they just did here, unless it no longer holds (an old address). */
const doneOf = (value: string | null, status: string): Done | null => {
  const done = DONE.find((one) => one === value);
  if (done === 'cancelled' && status !== 'ending') return null;
  return done === 'kept' && status === 'ending' ? null : (done ?? null);
};

type MembershipAnswer =
  | { kind: 'page'; status: number; view: MembershipView }
  | { kind: 'go'; location: string };

const ORDER = /^[0-9a-f]{24}$/;

/** One membership's page, and its forms' presses. */
export async function membershipPage({
  asked,
  sold,
  url,
  form,
  paths,
}: {
  asked: MembersAsk;
  sold: SoldTiers;
  url: URL;
  /** What was posted; null for a look. */
  form: FormData | null;
  paths: { home: string; account: string; membership: string; members: string };
}): Promise<MembershipAnswer> {
  const busy: MembershipAnswer = {
    kind: 'page',
    status: 503,
    view: { view: 'membership', state: 'busy', accountHref: paths.account },
  };
  const elsewhere: MembershipAnswer = { kind: 'go', location: paths.account };
  const posted = (name: string) => {
    const value = form?.get(name);
    return typeof value === 'string' ? value.slice(0, 64) : '';
  };
  const id = form ? posted('order') : (url.searchParams.get('order') ?? '');
  if (!ORDER.test(id)) return elsewhere;
  const orders = await ordersOf(asked);
  if (!orders) return busy;
  const order = orders.find((one) => one.orderId === id);
  if (!order) return elsewhere;
  const member = await memberOf(asked, order);
  if (member === 'busy') return busy;
  if (!member) return elsewhere;

  const here = `${paths.membership}?order=${id}`;
  const moves = movesFor(member, sold);
  const page = (
    more: Partial<Extract<MembershipView, { state: 'shown' }>> = {}
  ): MembershipAnswer => ({
    kind: 'page',
    status: 200,
    view: {
      view: 'membership',
      state: 'shown',
      member: {
        title: member.title,
        status: member.status,
        opens: member.opens,
        price: member.price,
        trialEnds: member.trialEnds,
        endsOn: member.endsOn,
        nextCharge: member.nextCharge,
        payUrl: member.payUrl,
      },
      orderId: id,
      tier: sold.variant(member.itemId, member.variantId)?.tier.name ?? null,
      period: sold.variant(member.itemId, member.variantId)?.period ?? 'month',
      movesTo: member.moves && {
        name:
          sold.variant(member.itemId, member.moves.variantId)?.tier.name ??
          member.title,
        date: member.moves.date,
      },
      moves,
      yearly: Boolean(
        sold.now(member.itemId)?.terms.tiers.some((one) => one.year)
      ),
      done: doneOf(url.searchParams.get('done'), member.status),
      preview: null,
      action: paths.membership,
      here,
      homeHref: paths.home,
      accountHref: paths.account,
      membersHref: paths.members,
      ...more,
    },
  });
  if (!form) return page();

  const after = (done: Done): MembershipAnswer => ({
    kind: 'go',
    location: `${here}&done=${done}`,
  });
  const change = async (
    path: string,
    body: Record<string, unknown>,
    done: Done
  ) => {
    const { status } = await call(
      asked,
      'A membership’s change',
      `/api/v1/server/commerce/subscriptions/${member.subscriptionId}/${path}`,
      { body }
    );
    return after(
      status >= 200 && status < 300
        ? done
        : // No answer, or one that says nothing of the change: look again.
          status === 0 || status >= 500
          ? 'unsure'
          : 'failed'
    );
  };

  switch (posted('do')) {
    case 'cancel':
      return member.status === 'ending' || member.status === 'ended'
        ? { kind: 'go', location: here }
        : // Nothing is paid for while a payment is refused, and waiting
          // for the end of the period would let the card be tried again.
          member.status === 'payment-failed'
          ? change('cancel', { mode: 'now' }, 'over')
          : change('cancel', { mode: 'at_period_end' }, 'cancelled');
    case 'keep':
      return member.status === 'ending'
        ? change('resume', {}, 'kept')
        : { kind: 'go', location: here };
    // Takes back a move that waits for the end of the period.
    case 'stay':
      return member.moves
        ? change('change', { variantId: member.variantId }, 'stays')
        : { kind: 'go', location: here };
    case 'move':
    case 'confirm': {
      const to = moves.find((one) => one.variantId === posted('plan'));
      if (!to) return { kind: 'go', location: here };
      const { status, body } = await call(
        asked,
        'A move’s price',
        `/api/v1/server/commerce/subscriptions/${member.subscriptionId}/change-preview?${new URLSearchParams({ variantId: to.variantId })}`
      );
      const said = status === 200 ? readMovePreview(body, to.variantId) : null;
      if (!said)
        return after(status === 0 || status >= 500 ? 'unsure' : 'failed');
      // The creator changed this tier's price since: its new one is only
      // sold once they put it on sale again.
      if (said.amount !== to.amount || said.currency !== to.currency)
        return after('failed');
      // They pay what they agreed to, or less: what's left of the period
      // costs a little less every minute. More, and they see it again.
      const agreed = /^\d{1,12}$/.test(posted('agreed'))
        ? Number(posted('agreed'))
        : -1;
      if (posted('do') === 'confirm' && said.dueNow <= agreed)
        return change(
          'change',
          { variantId: to.variantId },
          said.from ? 'moves' : 'moved'
        );
      return page({
        done: null,
        preview: {
          plan: to.variantId,
          name: to.name,
          dueNow: said.dueNow,
          amount: said.amount,
          currency: said.currency,
          from: said.from,
          changed: posted('do') === 'confirm',
        },
      });
    }
    default:
      return { kind: 'go', location: here };
  }
}
