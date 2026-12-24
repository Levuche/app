// The affiliate half of the stand-in Buildbase server
// (e2e/mock-buildbase.mjs): a page owner's own programs (app#1022) and the
// fans who join them (app#1018). Kept apart and free of HTTP, as
// stand-in-selling.mjs is. Answers undefined for anything it doesn't know.
//
// - GET, POST /api/v1/public/workspaces/:id/affiliate-programs, and GET,
//   PATCH, DELETE .../:programId: the seller's programs, held to the limits
//   Levuche sets in Buildbase (MADE_UP_LIMITS), refused as Buildbase
//   refuses them (422 AFFILIATE_REFUSED with `problems`).
// - GET .../:programId/affiliates, and POST .../affiliates/:id/:action.
// - GET /api/v1/guest/:orgId/affiliate-programs/:id: an open one, by anyone.
// - GET, POST /api/v1/public/me/affiliates, GET .../me/affiliate-invitations
//   and .../me/affiliates/commissions and /payouts: the signed-in fan.
// - PUT .../me/affiliates/:id/payout-method: how they're paid.
// - POST /e2e/fan { workspaceId, programId, name, status?, totals? } puts a
//   fan in a program. Test only.
import { createHash } from 'node:crypto';

const hex24 = (text) =>
  createHash('sha256').update(text).digest('hex').slice(0, 24);

/** The limits Levuche's own Buildbase setting has (LIMITS in the app). */
export const MADE_UP_LIMITS = {
  maxPercentBps: 5000,
  minHoldDays: 30,
  maxWindowDays: 90,
  payoutMethods: ['transfer', 'paypal'],
};

/**
 * MADE UP terms for fans, for the tests only, in the shape Buildbase's Docs
 * keeps `legal/page-affiliate-terms`. e2e/e2e.env's FAN_TERMS_VERSIONS
 * names e2e-fan-1 by this body's hash.
 */
export const MADE_UP_FAN_TERMS = [
  '---',
  'version: e2e-fan-1',
  'effectiveAt: 2026-01-01',
  '---',
  '# Made-up terms for fans in the tests',
  '',
  'These words stand in for the fans’ terms in the end-to-end tests.',
  '',
].join('\n');

const refusal = (status, code, message, problems) => ({
  status,
  body: {
    success: false,
    error: code,
    message,
    code,
    ...(problems ? { problems } : {}),
  },
});
const pageOf = (all, query) => {
  const limit = Number(query?.get('limit') ?? 20);
  const page = Number(query?.get('page') ?? 1);
  const status = query?.get('status');
  const docs = status ? all.filter((one) => one.status === status) : all;
  return {
    status: 200,
    body: {
      docs: docs.slice((page - 1) * limit, page * limit),
      totalDocs: docs.length,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(docs.length / limit)),
      hasNextPage: page * limit < docs.length,
      hasPrevPage: page > 1,
    },
  };
};

export function createAffiliates({ now = () => new Date() } = {}) {
  /** Program id -> { workspaceId, view }. */
  const programs = new Map();
  /** Affiliate id -> { programId, view }. */
  const fans = new Map();
  let made = 0;
  const iso = () => now().toISOString();

  const fansOf = (programId) =>
    [...fans.values()].filter((one) => one.programId === programId);
  const programView = (kept) => ({
    ...kept.view,
    affiliates: fansOf(kept.view._id).length,
  });

  /** What Buildbase's app limits refuse, as sellerLimitProblems says it. */
  const problemsOf = (view) => {
    const over = (path, message) => ({
      path,
      code: 'over_app_limit',
      message,
    });
    return [
      ...(view.kind === 'fixed'
        ? [over('kind', 'This app allows a commission of 50% at most.')]
        : (view.percentBps ?? 0) > MADE_UP_LIMITS.maxPercentBps
          ? [over('percentBps', 'This app allows a commission of 50% at most.')]
          : []),
      ...(view.holdDays < MADE_UP_LIMITS.minHoldDays
        ? [
            over(
              'holdDays',
              'This app holds a commission for 30 days at least.'
            ),
          ]
        : []),
      ...(view.windowDays > MADE_UP_LIMITS.maxWindowDays
        ? [over('windowDays', 'This app counts a click for 90 days at most.')]
        : []),
      ...(view.payoutMethods.some(
        (one) => !MADE_UP_LIMITS.payoutMethods.includes(one)
      )
        ? [
            over(
              'payoutMethods',
              'This app does not let sellers offer that payout method.'
            ),
          ]
        : []),
    ];
  };
  const withInput = (view, input) => {
    const next = { ...view, updatedAt: iso() };
    for (const key of [
      'name',
      'description',
      'kind',
      'percentBps',
      'fixedAmount',
      'currency',
      'holdDays',
      'windowDays',
      'join',
      'active',
    ])
      if (input[key] !== undefined) next[key] = input[key];
    if (input.payoutMethods ?? input.payoutMethod)
      next.payoutMethods = input.payoutMethods ?? [input.payoutMethod];
    next.payoutMethod = next.payoutMethods[0];
    return next;
  };

  const join = (program, { id, name, email }, given = {}) => {
    const fanId = hex24(`fan:${program.view._id}:${id}`);
    const status =
      given.status ?? (program.view.join === 'approval' ? 'pending' : 'active');
    const view = {
      _id: fanId,
      programId: program.view._id,
      // Buildbase hides a fan's email from sellers unless they agreed.
      user: { id, name, email: null },
      status,
      code: (
        given.code || `${name.replace(/\W/g, '').slice(0, 10)}${++made}00`
      ).toUpperCase(),
      payoutAccount: { status: 'none' },
      totals: given.totals ?? [],
      note: null,
      joinedAt: iso(),
      approvedAt: status === 'active' ? iso() : null,
      payoutMethod: null,
    };
    fans.set(fanId, { programId: program.view._id, view, email });
    return view;
  };

  async function route(method, path, { body, member, user, query } = {}) {
    const read = async () => (body ? ((await body()) ?? {}) : {});

    if (method === 'POST' && path === '/e2e/fan') {
      const { programId, name, ...given } = await read();
      const program = programs.get(programId);
      if (!program || !name)
        return { status: 400, body: { message: 'programId and name' } };
      return {
        status: 200,
        body: { fan: join(program, { id: hex24(name), name }, given) },
      };
    }

    const [, openId] =
      path.match(/^\/api\/v1\/guest\/[^/]+\/affiliate-programs\/([^/]+)$/) ??
      [];
    if (openId && method === 'GET') {
      const program = programs.get(openId);
      if (!program?.view.active || program.view.join === 'invite')
        return refusal(404, 'PROGRAM_NOT_FOUND', 'No such program');
      const view = programView(program);
      delete view.affiliates;
      return { status: 200, body: view };
    }

    if (path.startsWith('/api/v1/public/me/affiliate')) {
      if (!user) return { status: 401, body: { message: 'Session expired' } };
      if (method === 'GET' && path === '/api/v1/public/me/affiliates')
        return pageOf(
          [...fans.values()]
            .map((one) => one.view)
            .filter((view) => view.user.id === user.id),
          query
        );
      if (method === 'GET') return pageOf([]);
      if (method === 'POST' && path === '/api/v1/public/me/affiliates') {
        const given = await read();
        const program = programs.get(given.programId);
        if (!program?.view.active)
          return refusal(404, 'PROGRAM_NOT_FOUND', 'No such program');
        if (!member?.(program.workspaceId))
          return refusal(409, 'AFFILIATE_REFUSED', 'You run this program.', [
            { path: 'programId', code: 'affiliate_is_seller', message: 'Own' },
          ]);
        const already = fans.get(hex24(`fan:${given.programId}:${user.id}`));
        return {
          status: 200,
          body: already?.view ?? join(program, user, { code: given.code }),
        };
      }
      const [, ownId] =
        path.match(/\/me\/affiliates\/([^/]+)\/payout-method$/) ?? [];
      if (method === 'PUT' && ownId) {
        const fan = fans.get(ownId);
        if (!fan || fan.view.user.id !== user.id)
          return refusal(404, 'AFFILIATE_NOT_FOUND', 'No such affiliate');
        const given = await read();
        const { view } = programs.get(fan.programId);
        if (!view.payoutMethods.includes(given.method))
          return refusal(422, 'PAYOUT_METHOD_NOT_OPEN', 'Not offered');
        fan.view = {
          ...fan.view,
          payoutMethod: given.method,
          payoutDestination: {
            paypalEmail: given.paypalEmail ?? null,
            bank: null,
            problem: null,
          },
        };
        return { status: 200, body: fan.view };
      }
      return undefined;
    }

    const [, workspaceId, rest = ''] =
      path.match(
        /^\/api\/v1\/public\/workspaces\/([^/]+)\/affiliate-programs(?:\/(.+))?$/
      ) ?? [];
    if (!workspaceId) return undefined;
    const refused = member?.(workspaceId);
    if (refused) return refused;
    if (!rest) {
      const own = [...programs.values()].filter(
        (one) => one.workspaceId === workspaceId
      );
      if (method === 'GET')
        return pageOf(own.map(programView).reverse(), query);
      if (method !== 'POST') return undefined;
      if (own.length >= 3)
        return refusal(409, 'AFFILIATE_REFUSED', 'Up to 3 programs at once.');
      const id = hex24(`program:${workspaceId}:${++made}`);
      const view = withInput(
        {
          _id: id,
          owner: { type: 'seller', sellerId: hex24(`seller:${workspaceId}`) },
          name: '',
          description: null,
          kind: 'percent',
          percentBps: null,
          fixedAmount: null,
          currency: null,
          recurrence: 'first',
          recurringPayments: null,
          windowDays: 30,
          holdDays: 30,
          join: 'open',
          payoutMethods: ['transfer'],
          minPayout: null,
          itemIds: [],
          active: true,
          tiers: [],
          createdAt: iso(),
        },
        await read()
      );
      const problems = problemsOf(view);
      if (problems.length)
        return refusal(422, 'AFFILIATE_REFUSED', problems[0].message, problems);
      programs.set(id, { workspaceId, view });
      return { status: 201, body: programView(programs.get(id)) };
    }

    const [, fanId, action] =
      rest.match(/^affiliates\/([^/]+)\/(approve|pause|resume|ban)$/) ?? [];
    if (fanId && method === 'POST') {
      const fan = fans.get(fanId);
      if (!fan) return refusal(404, 'AFFILIATE_NOT_FOUND', 'No such fan');
      fan.view = {
        ...fan.view,
        status:
          action === 'ban'
            ? 'banned'
            : action === 'pause'
              ? 'paused'
              : 'active',
      };
      return { status: 200, body: fan.view };
    }

    const [programId, list] = rest.split('/');
    const program = programs.get(programId);
    if (!program || program.workspaceId !== workspaceId)
      return refusal(404, 'PROGRAM_NOT_FOUND', 'No such program');
    if (list === 'affiliates' && method === 'GET')
      return pageOf(
        fansOf(programId).map((one) => one.view),
        query
      );
    if (list) return undefined;
    if (method === 'GET') return { status: 200, body: programView(program) };
    if (method === 'DELETE') {
      programs.delete(programId);
      return { status: 200, body: { success: true } };
    }
    if (method !== 'PATCH') return undefined;
    const next = withInput(program.view, await read());
    const problems = problemsOf(next);
    if (problems.length)
      return refusal(422, 'AFFILIATE_REFUSED', problems[0].message, problems);
    program.view = next;
    return { status: 200, body: programView(program) };
  }

  return { route };
}
