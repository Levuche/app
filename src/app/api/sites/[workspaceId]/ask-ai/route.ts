// The built-in AI (docs/BUILT-IN-AI.md), for the editor's box: POST { ask,
// page } changes that page's draft as the signed-in person and answers with
// one JSON line for each thing that happens (AiEvent), so the box can show it
// as it does. A route, not a server action: those run one at a time and
// answer only at the end.
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { refuseCrossSiteAuthPost } from '@buildbase/sdk';
import { type NextRequest, NextResponse } from 'next/server';
import { aiBinding } from '@/lib/ai/binding';
import { MAX_ASK, type PageNow } from '@/lib/ai/instructions';
import { linksIn } from '@/lib/ai/links';
import { aiOpenFor } from '@/lib/ai/open';
import { BUILT_IN_AI } from '@/lib/ai/page-tools';
import { askAi, type AiEvent, NOT_NOW } from '@/lib/ai/run';
import { aiStore } from '@/lib/ai/store';
import { listSections } from '@/lib/agent/draft-tools';
import { type AgentContext, SCOPES } from '@/lib/agent/tools';
import { readyProps } from '@/lib/blocks';
import { bb, currentSessionId, requireUser } from '@/lib/buildbase';
import { readDesign } from '@/lib/design';
import { siteStore } from '@/lib/db';
import { linkReadsUsedUp } from '@/lib/rate-limit';
import { fromFirst } from '@/lib/site-action';
import { database, fileBucket, fontQueue, siteAction } from '@/lib/sites';

export const dynamic = 'force-dynamic';

const no = (words: string, status: number) =>
  NextResponse.json(
    { error: words },
    { status, headers: { 'Cache-Control': 'no-store' } }
  );

/** The page's look in the few settings set_design gives the AI. */
function lookOf(theme: unknown) {
  const design = readDesign(theme) as unknown as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(design).filter(
      ([, value]) =>
        value !== undefined &&
        value !== null &&
        value !== '' &&
        JSON.stringify(value).length < 200
    )
  );
}

const ask = siteAction(
  'edit',
  {
    workspace: fromFirst,
    refused: (words) => no(words, 403),
  },
  async (
    { site, userId },
    workspaceId: string,
    body: { ask?: unknown; page?: unknown } | null,
    signal: AbortSignal
  ): Promise<Response> => {
    const user = await requireUser();
    const db = await database();
    const store = aiStore(db);
    const settings = await store.settings();
    if (!aiOpenFor(settings, user)) return no(NOT_NOW.off, 403);
    const words = typeof body?.ask === 'string' ? body.ask.trim() : '';
    if (!words) return no('Type what you’d like first.', 400);
    if (words.length > MAX_ASK)
      return no(`That’s too long. Keep it under ${MAX_ASK} characters.`, 400);
    const pages = siteStore(db, { workspaceId });
    const page = (await pages.pages(site.id)).find(
      (one) => one.id === body?.page && !one.removed
    );
    if (!page) return no('That page is gone. Reload the editor.', 404);
    const ai = await aiBinding();
    const sessionId = await currentSessionId();
    if (!ai || !sessionId) return no(NOT_NOW.off, 503);
    const wait = await store.notNow(settings, { siteId: site.id, userId });
    if (wait) return no(NOT_NOW[wait], 429);
    if (linksIn(words).length && (await linkReadsUsedUp(userId)))
      return no(
        'Too many links read at once. Wait a minute and try again.',
        429
      );

    // The agent tools, as this person's own session: each call asks
    // Buildbase what they may do, as an agent's does.
    const ctx = {
      bb: bb.withSession(sessionId),
      auth: {
        userId,
        sessionId,
        scopes: [SCOPES.read, SCOPES.edit],
        claims: { client_id: BUILT_IN_AI },
      },
      custom: {
        db,
        files: await fileBucket().catch(() => undefined),
        fontQueue: await fontQueue().catch(() => null),
      } satisfies AgentContext,
    };
    const [blocks, theme, offered] = await Promise.all([
      pages.blocks(page.id),
      pages.theme(site.id),
      listSections.execute({} as never, ctx as never) as Promise<unknown>,
    ]);
    const now: PageNow = {
      name: site.name,
      title: page.isHome ? null : page.title,
      sections: blocks.map((block) => {
        const { missing } = readyProps(block.type, block.props);
        return {
          section_id: block.id,
          type: block.type,
          settings: block.props,
          ...(missing.length ? { still_needs: missing } : {}),
        };
      }),
      types: (offered as { sections: PageNow['types'] }).sections,
      design: lookOf(theme),
    };

    const encoder = new TextEncoder();
    const left = new AbortController();
    signal.addEventListener('abort', () => left.abort());
    let open = true;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const say = (event: AiEvent) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            open = false;
          }
        };
        const work = askAi({
          db,
          ai,
          settings,
          site: { id: site.id, workspaceId },
          page: { id: page.id, path: page.path },
          userId,
          ask: words,
          now,
          ctx,
          signal: left.signal,
          say,
        }).finally(() => {
          if (!open) return;
          open = false;
          controller.close();
        });
        // Someone who leaves still has their request's numbers written down.
        try {
          getCloudflareContext().ctx.waitUntil(work.catch(() => {}));
        } catch {
          // Off the Worker: nothing ends the work early.
        }
        work.catch(() => {});
      },
      cancel() {
        open = false;
        left.abort();
      },
    });
    return new Response(stream, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }
);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceId: string }> }
) {
  // Only the editor's own fetch: a JSON body from this site.
  const refused = refuseCrossSiteAuthPost(request);
  if (refused) return refused;
  const { workspaceId } = await params;
  const body = (await request.json().catch(() => null)) as Parameters<
    typeof ask
  >[1];
  return ask(workspaceId, body, request.signal);
}
