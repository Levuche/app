// A buyer's account on a creator's own address (#381): `/access` emails a
// link, `/access/<link>` signs in on Continue, and `/account` lists what
// they bought here and, for a fan of the page's affiliate program
// (app#1018), their link and what they earned.
//
// It never says whether an email bought here: the answer is the same, and
// sent before Buildbase is asked. The link and the cookie are sealed with
// the Worker's secret (src/lib/selling/buyer-access.ts). The email they
// prove is asked of Buildbase with the org key on every view, so a refund or
// a removed affiliate shows at once. Nothing here is a Levuche or Buildbase
// session, and a creator's own session is never read.
import type { D1Database } from '@cloudflare/workers-types';
import type { AccessView, AccountView } from '@/components/page-account-view';
import type {
  MembershipView,
  MembersView,
} from '@/components/page-members-view';
import type { PageSnapshot } from '../../src/lib/db.ts';
import {
  ACCESS_PATH,
  accessCookie,
  ACCOUNT_PATH,
  buyerAccountsSecret,
  buyerEmail,
  isUsed,
  mayEmailLink,
  openAccess,
  sealAccess,
  setAccessCookie,
  signOut,
  useLink as spendLink,
} from '../../src/lib/selling/buyer-access.ts';
import { buyerAccessEmail } from '../../src/lib/selling/buyer-access-email.ts';
import {
  BOUGHT_PER_PAGE,
  boughtFrom,
  fanLinkTo,
  pageNumber,
  sharesFrom,
} from '../../src/lib/selling/buyer-account.ts';
import {
  joinProgramPath,
  programsOf,
} from '../../src/lib/selling/owner-affiliates.ts';
import { ownerAffiliatesOn } from '../../src/lib/selling/switches.ts';
import { sendTransactionalEmail } from '../../src/lib/transactional-email.ts';
import {
  type BuyEnv,
  fromThisSite,
  type OrgKey,
  orgOf,
  readForm,
} from './buy.ts';
import type { RateLimit } from './forms.ts';
import {
  MEMBERS_PATH,
  membersArea,
  type MembersAsk,
  MEMBERSHIP_PATH,
  membershipPage,
  soldHere,
} from './members.ts';

export interface AccountEnv extends BuyEnv {
  /** "on" where buyers can sign in on creators' pages (#381). */
  BUYER_ACCOUNTS?: string;
  /** Secret, 32 characters or more: seals buyers' links and cookies. */
  BUYER_ACCESS_SECRET?: string;
  /** Links asked for from one visitor: missing in local dev and tests. */
  ACCESS_LIMITER?: RateLimit;
  /** The account page, as downloads, from one visitor. */
  DOWNLOAD_LIMITER?: RateLimit;
}

/** How long Buildbase may take before the page says to try again. */
const TIMEOUT_MS = 4000;

const secretOf = (env: AccountEnv) =>
  buyerAccountsSecret(env as unknown as Record<string, unknown>);

/** Whether this deploy signs buyers in at all. */
export const buyerAccountsOn = (env: AccountEnv) =>
  secretOf(env) !== null && orgOf(env) !== null;

/** The paths this serves, below a page's address. */
export const isAccountPath = (path: string) =>
  path === ACCESS_PATH ||
  path === ACCOUNT_PATH ||
  path === `${ACCOUNT_PATH}/sign-out` ||
  path === MEMBERS_PATH ||
  path === MEMBERSHIP_PATH ||
  new RegExp(`^${ACCESS_PATH}/[0-9a-f]{1,1000}$`).test(path);

/** The addresses on a page's host that take a POST. */
export const isAccountPost = (pathname: string) =>
  /\/(access(\/[0-9a-f]{1,1000})?|account\/(sign-out|membership))$/.test(
    pathname
  );

export type AccountAnswer =
  | {
      kind: 'page';
      status: number;
      view: AccessView | AccountView | MembersView | MembershipView;
    }
  /** On to another step, with the cookie it sets or clears. */
  | { kind: 'go'; location: string; cookie?: string }
  | { kind: 'refused'; status: number }
  /** Too many from this visitor: try again in a minute. */
  | { kind: 'slow' };

/** One read of Buildbase's server API with the org key; null on failure. */
async function ask(
  key: OrgKey,
  what: string,
  path: string,
  query: Record<string, string>
): Promise<unknown> {
  try {
    const answer = await fetch(
      `${key.server}/api/v1/server/commerce/${path}?${new URLSearchParams(query)}`,
      {
        headers: {
          Authorization: `Bearer ${key.token}`,
          accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      }
    );
    if (answer.ok) return await answer.json();
    console.error(`${what} could not be read (${answer.status})`);
  } catch (error) {
    // Its name only: the message can hold the address, and so the email.
    console.error(
      `${what} could not be read`,
      error instanceof Error ? error.name : 'unknown'
    );
  }
  return null;
}

async function workspaceOf(db: D1Database, siteId: string) {
  const row = await db
    .prepare('SELECT workspace_id AS id FROM sites WHERE id = ?1')
    .bind(siteId)
    .first<{ id: string | null }>();
  return row?.id ?? null;
}

interface Asked {
  env: AccountEnv;
  key: OrgKey;
  siteId: string;
  /** The page's own address, with no slash at the end. */
  base: string;
  email: string;
}

/** What this email bought from the page, one page of the list. */
async function readBought({ env, key, siteId, base, email }: Asked, at = 1) {
  const workspaceId = await workspaceOf(env.DB, siteId);
  if (!workspaceId) return null;
  const answer = await ask(key, 'A buyer’s orders', 'buyers/orders', {
    email,
    sellerType: 'workspace',
    sellerId: workspaceId,
    page: String(at),
    limit: String(BOUGHT_PER_PAGE),
  });
  return boughtFrom(answer, {
    workspaceId,
    orderPath: pathTo(base, 'order'),
    membershipPath: pathTo(base, MEMBERSHIP_PATH),
  });
}

/** The page's programs this email shares it through. */
async function readShares({ env, key, siteId, email }: Asked) {
  if (!ownerAffiliatesOn(env as unknown as Record<string, unknown>)) return [];
  const ids = await programsOf(env.DB, siteId);
  if (!ids.length) return [];
  const read = await Promise.all(
    ids.map(async (programId) =>
      sharesFrom(
        await ask(key, 'A fan’s earnings', 'affiliates', { email, programId }),
        [programId]
      )
    )
  );
  return read.some((one) => one === null) ? null : read.flatMap((one) => one!);
}

/** Signing in from the members area goes back to it. */
const TO_MEMBERS = `?to=${MEMBERS_PATH}`;

/** A path below the page's address, as its forms and links post to it. */
const pathTo = (base: string, path: string) =>
  `${new URL(base).pathname.replace(/\/+$/, '')}/${path}`;

/**
 * Emails the link, only to someone who bought from this page or shares it,
 * and only a few an hour. Runs after the answer was sent, and logs what
 * went wrong without the address.
 */
async function emailLink(
  asked: Asked,
  secret: string,
  seller: string,
  members: boolean
) {
  const { env, key, siteId, base, email } = asked;
  const [bought, shares] = await Promise.all([
    readBought(asked),
    readShares(asked),
  ]);
  if (!bought?.bought.length && !shares?.length) return;
  if (!(await mayEmailLink(env.DB, secret, siteId, email))) return;
  const token = await sealAccess(secret, 'link', siteId, email);
  const name = seller.replace(/\s+/g, ' ').trim().slice(0, 80);
  await sendTransactionalEmail(
    { serverUrl: key.server, token: key.token },
    buyerAccessEmail({
      to: email,
      creator: name,
      link: `${base}/${ACCESS_PATH}/${token}${members ? TO_MEMBERS : ''}`,
    }),
    `buyer-access-${crypto.randomUUID()}`,
    'buyer-access-mail-failed'
  );
}

/**
 * The answer to `/access`, `/access/<link>`, `/account`,
 * `/account/membership`, `/account/sign-out` and `/members` on one page;
 * null where buyers can't sign in, and for `/members` on a page that never
 * sold a membership.
 */
export async function serveAccount({
  request,
  url,
  env,
  siteId,
  base,
  pages,
  path,
  name,
  app,
  sections,
  later,
}: {
  request: Request;
  url: URL;
  env: AccountEnv;
  siteId: string;
  /** Where the page's buyers sign in: its levuche.page address. */
  base: string;
  /** Where its pages are: its own domain when it has one, else `base`. */
  pages: string;
  /** The path below the page's address. */
  path: string;
  /** The page's name, for the email. */
  name: string;
  /** The app's address, where a fan sets up being paid. */
  app: string;
  /** The page's members-only sections that `opens` lets through. */
  sections: (
    opens: (who: string) => boolean
  ) => Promise<PageSnapshot['blocks']>;
  later: (work: Promise<unknown>) => void;
}): Promise<AccountAnswer | null> {
  const secret = secretOf(env);
  const key = orgOf(env);
  if (!secret || !key) return null;
  const post = request.method === 'POST';
  if (post && !fromThisSite(request, url))
    return { kind: 'refused', status: 403 };
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const affiliates = ownerAffiliatesOn(
    env as unknown as Record<string, unknown>
  );
  const accessPath = pathTo(base, ACCESS_PATH);
  const accountPath = pathTo(base, ACCOUNT_PATH);
  const cookie = accessCookie(request.headers.get('Cookie'), base);
  let toMembers = url.searchParams.get('to') === MEMBERS_PATH;
  const access = async (
    state: AccessView['state'],
    more: Partial<AccessView> = {},
    status = 200
  ): Promise<AccountAnswer> => ({
    kind: 'page',
    status,
    view: {
      view: 'access',
      state,
      action: accessPath,
      ...(toMembers ? { fields: { to: MEMBERS_PATH } } : {}),
      sharing: affiliates && (await programsOf(env.DB, siteId)).length > 0,
      ...more,
    },
  });
  /** Who this browser is signed in as here; null for nobody. */
  const signedIn = async () => {
    const said = cookie && (await openAccess(secret, 'cookie', siteId, cookie));
    return said && !(await isUsed(env.DB, secret, 'cookie', cookie!))
      ? said
      : null;
  };

  /** Too many looks from one visitor at what Buildbase has to be asked. */
  const tooMany = async (limiter: RateLimit | undefined, what: string) =>
    !!limiter &&
    !(await limiter.limit({ key: `${what}:${siteId}:${ip}` })).success;

  if (path === MEMBERS_PATH || path === MEMBERSHIP_PATH) {
    const forMembers = path === MEMBERS_PATH;
    if (post && forMembers) return { kind: 'refused', status: 405 };
    const sold = await soldHere(env, siteId);
    // No membership was ever on sale here: an address like any other.
    if (!sold.tiers.length) return null;
    const said = await signedIn();
    const workspaceId = await workspaceOf(env.DB, siteId);
    const paths = {
      home: `${pages}/`,
      signIn: `${accessPath}${TO_MEMBERS}`,
      account: accountPath,
      membership: pathTo(base, MEMBERSHIP_PATH),
      members: pathTo(base, MEMBERS_PATH),
    };
    if (!said && !forMembers) return { kind: 'go', location: accessPath };
    if (
      said &&
      (await tooMany(post ? env.BUY_LIMITER : env.DOWNLOAD_LIMITER, 'members'))
    )
      return { kind: 'slow' };
    const asked: MembersAsk | null =
      said && workspaceId
        ? { env, key, siteId, workspaceId, email: said.email, ip }
        : null;
    if (forMembers || !asked)
      return {
        kind: 'page',
        ...(await membersArea({ asked, sold, sections, paths })),
      };
    const form = post ? await readForm(request, 1024) : null;
    if (post && !form) return { kind: 'refused', status: 400 };
    return membershipPage({
      asked,
      sold,
      url,
      form,
      // A path, as every link and form there: it goes on to the page's own
      // domain where it has one.
      paths: { ...paths, home: pathTo(base, '') },
    });
  }

  if (path === `${ACCOUNT_PATH}/sign-out`) {
    if (!post) return { kind: 'go', location: accountPath };
    const said = await signedIn();
    if (said) await signOut(env.DB, secret, siteId, cookie!, said.until);
    return {
      kind: 'go',
      location: accessPath,
      cookie: setAccessCookie(null, base),
    };
  }

  if (path === ACCOUNT_PATH) {
    if (post) return { kind: 'refused', status: 405 };
    const said = await signedIn();
    if (!said)
      return {
        kind: 'go',
        location: accessPath,
        ...(cookie ? { cookie: setAccessCookie(null, base) } : {}),
      };
    if (await tooMany(env.DOWNLOAD_LIMITER, 'account')) return { kind: 'slow' };
    const at = pageNumber(url);
    const asked = { env, key, siteId, base, email: said.email };
    const [bought, shares] = await Promise.all([
      readBought(asked, at),
      readShares(asked),
    ]);
    return {
      kind: 'page',
      status: bought ? 200 : 503,
      view: {
        view: 'account',
        email: said.email,
        bought,
        at,
        shares:
          shares?.map((one) => ({
            ...one,
            link: fanLinkTo(`${pages}/`, one.code),
            paidHref: `${app}${joinProgramPath(one.programId)}`,
          })) ?? null,
        accountPath,
        signOutAction: `${accountPath}/sign-out`,
      },
    };
  }

  // The emailed link. Opening it only shows Continue, so a mail scanner that
  // reads links doesn't use it up; pressing it does, once.
  if (path !== ACCESS_PATH) {
    const token = path.slice(ACCESS_PATH.length + 1);
    const said = await openAccess(secret, 'link', siteId, token);
    if (!said || (await isUsed(env.DB, secret, 'link', token)))
      return access('expired', {}, 410);
    if (!post)
      return access('landing', {
        email: said.email,
        continueAction: `${accessPath}/${token}`,
      });
    toMembers =
      (await readForm(request, 1024))?.get('to') === MEMBERS_PATH || toMembers;
    if (!(await spendLink(env.DB, secret, siteId, token, said.until)))
      return access('expired', {}, 410);
    return {
      kind: 'go',
      location: toMembers ? pathTo(base, MEMBERS_PATH) : accountPath,
      cookie: setAccessCookie(
        await sealAccess(secret, 'cookie', siteId, said.email),
        base
      ),
    };
  }

  if (!post) {
    // Someone signed in goes straight to their purchases.
    if (await signedIn())
      return {
        kind: 'go',
        location: toMembers ? pathTo(base, MEMBERS_PATH) : accountPath,
      };
    return access('form');
  }
  if (
    env.ACCESS_LIMITER &&
    !(await env.ACCESS_LIMITER.limit({ key: `${siteId}:${ip}` })).success
  )
    return { kind: 'slow' };
  const form = await readForm(request, 2048);
  toMembers = form?.get('to') === MEMBERS_PATH;
  const typed = form?.get('email');
  const email = buyerEmail(typed);
  if (!email)
    return access(
      'form',
      {
        invalid: true,
        email: typeof typed === 'string' ? typed.slice(0, 254) : undefined,
      },
      422
    );
  later(
    emailLink({ env, key, siteId, base, email }, secret, name, toMembers).catch(
      (error: unknown) =>
        console.error(
          'A buyer’s link was not sent',
          error instanceof Error ? error.name : 'unknown'
        )
    )
  );
  return access('sent', { email });
}
