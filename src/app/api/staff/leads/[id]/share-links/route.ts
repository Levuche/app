// A lead's share link (leads, phase 2): POST {} gives the working one that
// ends last, or makes one when none works; POST { fresh: true } always
// makes a new one. Links are limited per team member, so a runaway agent
// stops (plan C8). The token is answered here, to the team member only.
import { answer, bodyOf, pageRefusal, staffRequest } from '@/lib/lead-api';
import { leadShareLink } from '@/lib/lead-pages';
import { showcaseLinkPath } from '@/lib/showcase';
import { appUrl } from '@/lib/site';

export const dynamic = 'force-dynamic';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const asked = await staffRequest(request, true);
  if ('refused' in asked) return asked.refused;
  const body = (await bodyOf(request)) ?? {};
  const result = await leadShareLink(asked.db, (await params).id, asked.actor, {
    fresh: body.fresh === true,
  });
  if (!result.ok) return pageRefusal(result);
  return answer({
    link: `${appUrl}${showcaseLinkPath(result.link.token, result.link.handle)}`,
    endsAt: result.link.endsAt,
    permanent: result.link.permanent,
    madeNow: result.madeNow,
  });
}
