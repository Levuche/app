// Agents' waiting requests as one person sees them where they work (#786):
// on Start selling, in the editor above the section a request touches, on
// the Publish screen, and as a count on the page's overview and on Your
// pages. Each request reaches the people who may approve it (routing.ts);
// the creator whose agent asked sees it too, with who it waits on and no
// Confirm. Plain TypeScript, so node's tests and the Worker both load it.
import { GROUP_TEXT, type AgentGroup, type AgentRequest } from './requests.ts';
import {
  mayApprove,
  maySee,
  type Seat,
  type Viewer,
  waitingWords,
} from './routing.ts';

/** One waiting request, ready to show. */
export interface WaitingItem {
  id: string;
  /** The page it's on. */
  workspaceId: string | null;
  /** What will happen, written by Levuche from the checked arguments. */
  summary: string;
  group: AgentGroup;
  /** The group in the creator's words. */
  groupName: string;
  /** The section it touches, for the editor; null for the page as a whole. */
  sectionId: string | null;
  /** Whether this person may confirm it; else it says who it waits on. */
  canConfirm: boolean;
  /** "Waiting for you", "Waiting for the page owner"… */
  words: string;
  /** Whether it's this person's own agent that asked. */
  yours: boolean;
  expiresAt: string;
}

/** The section a request touches, from its checked arguments, if any. */
export function sectionOf(request: Pick<AgentRequest, 'args'>) {
  for (const key of ['section_id', 'block_id']) {
    const value = request.args[key];
    if (typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value))
      return value;
  }
  return null;
}

/**
 * The requests this person may see on these pages, as items: the ones
 * they may confirm first, then their own agent's that wait on someone
 * else, each newest first. `seats` gives their place on each page.
 */
export function waitingItems(
  requests: readonly AgentRequest[],
  userId: string,
  seats: ReadonlyMap<string, Seat | null> | Seat | null
): WaitingItem[] {
  const seatOf = (request: AgentRequest) =>
    seats instanceof Map
      ? (seats.get(request.workspaceId ?? '') ?? null)
      : (seats as Seat | null);
  const items = requests
    .filter((request) => request.status === 'pending')
    .map((request) => {
      const viewer: Viewer = { userId, seat: seatOf(request) };
      if (!maySee(request, viewer)) return null;
      return {
        id: request.id,
        workspaceId: request.workspaceId,
        summary: request.summary,
        group: request.group,
        groupName: GROUP_TEXT[request.group].name,
        sectionId: sectionOf(request),
        canConfirm: mayApprove(request, viewer),
        words: waitingWords(request, viewer),
        yours: request.userId === userId,
        expiresAt: request.expiresAt,
      } satisfies WaitingItem;
    })
    .filter((item) => item !== null);
  return [
    ...items.filter((item) => item.canConfirm),
    ...items.filter((item) => !item.canConfirm),
  ];
}

/** How many of these items wait on this person, for a count. */
export const toConfirm = (items: readonly WaitingItem[]) =>
  items.filter((item) => item.canConfirm).length;

/** "1 request from an AI agent waits for you", "3 requests…". */
export function waitingCountWords(count: number) {
  return count === 1
    ? '1 request from an AI assistant waits for you'
    : `${count} requests from AI assistants wait for you`;
}

/** Where a person looks a request over and confirms or declines it. */
export const requestHref = (id: string) => `/agents/requests/${id}`;
