/*
 * What a signed-in buyer sees on a creator's page (#381): what they bought
 * there and, for a fan who shares the page (app#1018), their link and what
 * they earned. Buildbase's answers made into the few things the page shows;
 * plain data, no ui and no fetch.
 */
import { type FanRow, fanRowFrom } from './affiliate-page.ts';
import { SHIPPED_TYPE } from './shipped.ts';
import { CALL_TYPE } from './calls.ts';
import { DOWNLOAD_TYPE, FREE_DOWNLOAD_TYPE } from './download-files.ts';
import { type OrderStanding, readOrderView } from './order.ts';
import { MEMBERSHIP_TYPE } from './memberships.ts';
import { SERVICE_TYPE } from './services.ts';
import { TIP_TYPE } from './tips.ts';

export type BoughtKind =
  'download' | 'call' | 'service' | 'membership' | 'shipped' | 'tip' | 'other';

/** One order, as the account page lists it. */
export interface Bought {
  title: string;
  kind: BoughtKind;
  standing: OrderStanding;
  /** When it was paid; ISO, null when Buildbase doesn't say. */
  paidAt: string | null;
  total: { amount: number; currency: string };
  /** Its order page on this address: the same one its receipt links to. */
  href: string;
}

export interface BoughtPage {
  bought: Bought[];
  /** Whether there are older ones on the next page. */
  more: boolean;
}

/** Orders on one page of the list. */
export const BOUGHT_PER_PAGE = 20;

const KIND: Record<string, BoughtKind> = {
  [DOWNLOAD_TYPE]: 'download',
  [FREE_DOWNLOAD_TYPE]: 'download',
  [CALL_TYPE]: 'call',
  [SERVICE_TYPE]: 'service',
  [MEMBERSHIP_TYPE]: 'membership',
  [SHIPPED_TYPE]: 'shipped',
  [TIP_TYPE]: 'tip',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Buildbase's answer without its `{ success, data }`, where it has one. */
const inside = (answer: unknown) =>
  isRecord(answer) && 'success' in answer && 'data' in answer
    ? answer.data
    : answer;

const TOKEN = /^[A-Za-z0-9_-]{8,200}$/;

/**
 * One page of an email's orders from this page's workspace; null when the
 * answer isn't one, so the page says to try again rather than "nothing
 * here". An order of another seller, or that can't be read, is left out.
 */
export function boughtFrom(
  answer: unknown,
  {
    workspaceId,
    orderPath,
    membershipPath,
  }: {
    workspaceId: string;
    orderPath: string;
    /** Where a member's own membership is (#384). */
    membershipPath: string;
  }
): BoughtPage | null {
  const page = inside(answer);
  if (!isRecord(page) || !Array.isArray(page.docs)) return null;
  const bought = page.docs.flatMap((doc): Bought[] => {
    const order = readOrderView(doc);
    const token = isRecord(doc) ? doc.token : null;
    if (
      !order ||
      order.workspaceId !== workspaceId ||
      typeof token !== 'string' ||
      !TOKEN.test(token)
    )
      return [];
    const kind = Object.hasOwn(KIND, order.typeKey)
      ? KIND[order.typeKey]
      : 'other';
    return [
      {
        title: order.title,
        kind,
        standing: order.standing,
        paidAt: order.paidAt,
        total: order.total,
        // A membership's page needs the sign-in, so it takes no token.
        href:
          kind === 'membership'
            ? `${membershipPath}?order=${order.id}`
            : `${orderPath}?order=${order.id}&token=${token}`,
      },
    ];
  });
  const [total, at, limit] = [page.total, page.page, page.limit].map(Number);
  return { bought, more: total > at * limit };
}

/** A fan's place in one of the page's programs. */
export interface Shares extends FanRow {
  programId: string;
}

/** An email's places in this page's own programs; null for no answer. */
export function sharesFrom(
  answer: unknown,
  programIds: readonly string[]
): Shares[] | null {
  const page = inside(answer);
  if (!isRecord(page) || !Array.isArray(page.docs)) return null;
  return programIds.flatMap((programId) => {
    const row = fanRowFrom(page, programId);
    return row ? [{ ...row, programId }] : [];
  });
}

/** The page's address with a fan's code, as their Join page shows it. */
export function fanLinkTo(home: string, code: string): string {
  const url = new URL(home);
  url.searchParams.set('ref', code);
  return url.href;
}

/** Which page of the list an address asks for; 1 unless it's a real one. */
export function pageNumber(url: URL): number {
  const at = url.searchParams.get('page') ?? '';
  return /^[1-9]\d{0,3}$/.test(at) ? Number(at) : 1;
}
