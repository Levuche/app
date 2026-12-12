// Who may approve an agent's request, and who sees it waiting (#786,
// docs/AGENTS.md "Who a request waits on"). A request waits on the creator
// whose agent asked ('you'), on the page's owner ('owner': Seller terms and
// payments, #438) or on an owner or admin ('owner_or_admin': Put on sale,
// refunds, a publish that sells, checked as `sell`). The person whose agent
// asked always sees their request; when it waits on someone else they see
// who, and no Confirm. Plain TypeScript, so node's tests and the Worker both
// load it.
/** Who a request waits on. */
export const WAITING_ON = ['you', 'owner', 'owner_or_admin'] as const;
export type WaitingOn = (typeof WAITING_ON)[number];

export const isWaitingOn = (value: unknown): value is WaitingOn =>
  (WAITING_ON as readonly unknown[]).includes(value);

/**
 * Who may approve an action, whoever asks: the owner alone, an owner or
 * admin, or anyone who may take the action themselves (the default).
 */
export type Approver = 'owner' | 'owner_or_admin';

/**
 * A person's place on a page, for routing: whether they made it
 * (Buildbase's isOwner) and whether they may sell from it (permissions.ts
 * `sell`: an owner or admin). Plain values, so it can travel to the page.
 */
export interface Seat {
  isOwner: boolean;
  canSell: boolean;
}

/** Someone looking at a request. */
export interface Viewer {
  userId: string;
  /** Their place on the request's page; null when they aren't on its team. */
  seat: Seat | null;
}

/**
 * Who a new request waits on: the creator who asked when they may approve
 * it themselves, otherwise the owner or an owner or admin.
 */
export function waitingOnFor(
  approver: Approver | undefined,
  requester: Seat
): WaitingOn {
  if (approver === 'owner') return requester.isOwner ? 'you' : 'owner';
  if (approver === 'owner_or_admin')
    return requester.canSell ? 'you' : 'owner_or_admin';
  return 'you';
}

interface Routed {
  userId: string;
  waitingOn: WaitingOn;
}

/** Whether this person may approve the request on its page. */
export function mayApprove(request: Routed, viewer: Viewer): boolean {
  const seat = viewer.seat;
  if (request.waitingOn === 'you') return viewer.userId === request.userId;
  if (!seat) return false;
  if (request.waitingOn === 'owner') return seat.isOwner;
  return seat.canSell;
}

/**
 * Whether this person sees the request at all: the creator whose agent
 * asked, and anyone who may approve it. Nobody else learns it exists.
 */
export function maySee(request: Routed, viewer: Viewer): boolean {
  return viewer.userId === request.userId || mayApprove(request, viewer);
}

/**
 * Whether this person may decline it: whoever may approve it, and the
 * creator whose agent asked, who may always take back their own request.
 */
export const mayDecline = maySee;

/** Who it waits on, said to someone who can't confirm it themselves. */
export const WAITING_TEXT: Record<Exclude<WaitingOn, 'you'>, string> = {
  owner: 'Waiting for the page owner',
  owner_or_admin: 'Waiting for an owner or admin',
};

/** The words for a request's waiting state, to the person looking at it. */
export function waitingWords(request: Routed, viewer: Viewer) {
  if (mayApprove(request, viewer)) return 'Waiting for you';
  return request.waitingOn === 'you'
    ? 'Waiting for the person whose agent asked'
    : WAITING_TEXT[request.waitingOn];
}

/** Hours a request waits: selling and launch requests 7 days, others 24. */
export const REQUEST_HOURS = 24;
export const SELLING_REQUEST_HOURS = 7 * 24;

export function requestHours({
  group,
  launch,
}: {
  group: string;
  launch?: boolean;
}) {
  return group === 'selling' || launch ? SELLING_REQUEST_HOURS : REQUEST_HOURS;
}

/** Steps outside Levuche a confirmed request can still wait on. */
export const OUTSIDE = ['stripe', 'buildbase'] as const;
export type Outside = (typeof OUTSIDE)[number];
export const isOutside = (value: unknown): value is Outside =>
  (OUTSIDE as readonly unknown[]).includes(value);

/**
 * The agent's own name from its sign-in (Buildbase's client title), kept
 * short and on one line, or null. Shown to people as the agent's words.
 */
export function cleanAgentName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // Control characters and line breaks become spaces.
  const name = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return name ? name.slice(0, 80).trim() : null;
}
