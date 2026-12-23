// A locked link's code on a live page (#513): what the visitor typed,
// posted as plain HTML to the page itself (`?unlock=<block id>`). The code
// and the link behind it are read here from the published version and never
// drawn (readyProps). The right code sends the visitor on with a refresh,
// as a form's next link does, because a browser holds a form's redirect to
// `form-action`. Nothing is kept: no code, no visitor, no count.
import type { SiteSnapshot } from '../../src/lib/db.ts';
import { readyProps } from '../../src/lib/blocks.ts';
import {
  asksForCode,
  codeTarget,
  LOCKED_LINK,
  rightCode,
} from '../../src/lib/locked-link.ts';
import { tagOutboundLinks } from '../../src/lib/sharing.ts';
import {
  type FormEnv,
  type FormOutcome,
  fromThisSite,
  readSend,
} from './forms.ts';
import type { Located } from './locate.ts';

/** Checks one typed code, and says what to answer with. */
export async function receiveUnlock(input: {
  request: Request;
  url: URL;
  env: Pick<FormEnv, 'FORM_LIMITER'>;
  site: Located;
  siteId: string;
  snapshot: SiteSnapshot;
  blockId: string;
}): Promise<FormOutcome> {
  const { request, url, env, site, blockId } = input;
  if (!fromThisSite(request, url)) return { kind: 'refused', status: 403 };
  const page = input.snapshot.pages.find((one) => one.path === site.path);
  const block = page?.blocks.find(
    (one) => one.id === blockId && one.type === LOCKED_LINK
  );
  // A section that isn't on the page (unfinished) opens nothing either.
  if (
    !block ||
    !asksForCode(block.props) ||
    readyProps(block.type, block.props).missing.length
  )
    return { kind: 'refused', status: 404 };
  const data = await readSend(request);
  if (!data) return { kind: 'refused', status: 400 };

  // Counted before the code is looked at, so guessing is slow.
  const ip = request.headers.get('CF-Connecting-IP') ?? '';
  const again = (status: number): FormOutcome => ({
    kind: 'again',
    status,
    state: { blockId, status: 'error' },
  });
  if (
    env.FORM_LIMITER &&
    !(await env.FORM_LIMITER.limit({ key: `unlock:${input.siteId}:${ip}` }))
      .success
  )
    return again(429);
  if (!rightCode(data.get('code'), block.props.code)) return again(422);

  // Tagged as the page's other links to other sites are, when they are.
  const [opened] = input.snapshot.settings?.tagLinks
    ? tagOutboundLinks([block], [new URL(site.base).hostname], site.handle)
    : [block];
  const next = codeTarget(opened.props)!;
  return {
    kind: 'next',
    next,
    state: { blockId, status: 'sent', open: next },
  };
}
