// One request to the built-in AI, from what the person typed to the page
// changed (docs/BUILT-IN-AI.md): whose turn it is, the AI and our tools
// taking turns until it's done, and the numbers written down. Says what
// happens as it happens, so the person always sees something move.
import type { D1Database } from '@cloudflare/workers-types';
import { type AiBinding, AiTrouble, startChat, troubleOf } from './chat.ts';
import { askedFor, instructions, type PageNow } from './instructions.ts';
import { linksIn, readLinks } from './links.ts';
import { AI_TOOLS, pageTools } from './page-tools.ts';
import {
  addUsed,
  costMicros,
  NOTHING_USED,
  type ProviderId,
} from './providers.ts';
import { inTurn } from './split.ts';
import {
  aiStore,
  type AiSettings,
  type NotNow,
  type RequestState,
} from './store.ts';

/** Times the AI may be asked in one request: a whole page takes 4 to 8. */
export const MAX_ROUNDS = 14;
/** The most one request may cost, in millionths of a dollar: 5 cents. */
export const MAX_COST_MICROS = 50_000;
/** How long one request may take in all. */
export const MAX_MS = 150_000;

/** What the browser is told, one JSON line each. */
export type AiEvent =
  | { type: 'start'; requestId: string }
  | { type: 'step'; line: string; change?: true }
  | {
      type: 'end';
      state: RequestState;
      /** The AI's own words, or ours when it couldn't. */
      words: string;
      changed: boolean;
      requestId: string | null;
    };

export const NOT_NOW: Readonly<Record<NotNow, string>> = {
  off: 'The AI is switched off right now.',
  month:
    'The AI has reached its limit for this month. You can still edit your page yourself.',
  day: 'The AI has reached its limit for today. Try again tomorrow, or edit your page yourself.',
  person:
    'You’ve used all your AI requests for today. You get new ones tomorrow.',
  running: 'The AI is still working on this page. Wait for it to finish.',
};

const WORDS = {
  none: 'The AI can’t answer right now. Nothing on your page changed. Try again in a few minutes.',
  partly:
    'The AI stopped partway. What it changed so far is on your page. You can keep it or undo it.',
  long: 'That took too long, so the AI stopped. What it changed so far is on your page. Ask for the rest in smaller steps.',
  refused: 'The AI can’t help with that one. Try asking in another way.',
  stopped: 'Stopped.',
  stoppedPartly:
    'Stopped. What the AI changed so far is on your page. You can keep it or undo it.',
  done: 'Done. Look over your page.',
  nothing:
    'The AI didn’t change anything. Try saying what you’d like in more detail.',
} as const;

export interface AskAi {
  db: D1Database;
  ai: AiBinding;
  settings: AiSettings;
  site: { id: string; workspaceId: string };
  page: { id: string; path: string };
  userId: string;
  ask: string;
  now: PageNow;
  /** The agent tools' context, as the signed-in person (page-tools.ts). */
  ctx: unknown;
  /** The person pressed Stop, or left. */
  signal?: AbortSignal;
  say: (event: AiEvent) => void;
  /** For tests. */
  fetch?: typeof fetch;
}

export async function askAi(request: AskAi): Promise<void> {
  const { db, ai, settings, site, page, userId, signal, say } = request;
  const store = aiStore(db);
  const began = Date.now();
  const order = inTurn(await store.shares(settings));
  const turnOf = order[0];
  const able = order.filter((id) => {
    const row = settings.providers.find((one) => one.id === id);
    return !row?.restingUntil || Date.parse(row.restingUntil) <= began;
  });
  if (!turnOf) {
    say({
      type: 'end',
      state: 'failed',
      words: NOT_NOW.off,
      changed: false,
      requestId: null,
    });
    return;
  }
  const requestId = await store.start({
    siteId: site.id,
    pageId: page.id,
    userId,
    turnOf,
    provider: able[0] ?? turnOf,
  });

  say({ type: 'start', requestId });

  let provider: ProviderId = able[0] ?? turnOf;
  let used = NOTHING_USED;
  // Each AI's calls at its own price, also when a second one took over.
  let cost = 0;
  let rounds = 0;
  let sectionsAdded = 0;
  let changes = 0;
  let turnedDown = 0;
  let state: RequestState = 'failed';
  let problem: string | undefined;
  let words: string = WORDS.none;

  // Pressing Stop is written down, as a closed connection isn't always
  // noticed before the AI's next answer.
  let stopped = false;
  const isStopped = () => stopped || signal?.aborted === true;

  try {
    await store.keepPage({ siteId: site.id, pageId: page.id }, requestId);
    const links = linksIn(request.ask);
    for (const link of links)
      say({
        type: 'step',
        line: `Reading ${URL.parse(link)?.hostname ?? link}`,
      });
    const read = links.length
      ? await readLinks(request.ask, { fetch: request.fetch })
      : [];
    const system = instructions(request.now);
    const user = askedFor(request.ask, read);
    const act = pageTools({
      siteId: site.workspaceId,
      path: page.path,
      sections: new Map(
        request.now.sections.map((one) => [one.section_id, one.type])
      ),
      ctx: request.ctx,
    });

    for (const id of able) {
      provider = id;
      let first = true;
      try {
        const chat = startChat(ai, id, { system, user, tools: AI_TOOLS });
        for (;;) {
          if (isStopped()) {
            state = 'stopped';
            words = changes ? WORDS.stoppedPartly : WORDS.stopped;
            break;
          }
          if (
            rounds >= MAX_ROUNDS ||
            cost >= MAX_COST_MICROS ||
            Date.now() - began > MAX_MS
          ) {
            state = 'partly';
            problem = 'too-long';
            words = changes ? WORDS.long : WORDS.nothing;
            break;
          }
          say({
            type: 'step',
            line: rounds === 0 ? 'Reading what you asked' : 'Working on it',
          });
          rounds += 1;
          const turn = await chat.next();
          used = addUsed(used, turn.used);
          cost += costMicros(id, turn.used);
          if (first) {
            first = false;
            await store.awake(id);
          }
          stopped ||= await store.stopped(requestId);
          if (isStopped()) continue;
          if (!turn.calls.length) {
            state = 'done';
            words = tidy(turn.text) || (changes ? WORDS.done : WORDS.nothing);
            break;
          }
          // One after another: each change reads the page the last one left.
          const results = [];
          for (const call of turn.calls) {
            if (isStopped()) break;
            const did = await act(call);
            if (did.failed) turnedDown += 1;
            if (did.added) sectionsAdded += 1;
            if (did.line) {
              changes += 1;
              say({ type: 'step', line: did.line, change: true });
            }
            results.push({ call, text: did.text, failed: did.failed });
          }
          chat.answer(results);
        }
        break;
      } catch (error) {
        const trouble = troubleOf(error);
        problem = trouble;
        console.error(
          JSON.stringify({
            message: 'The built-in AI couldn’t answer',
            provider: id,
            trouble,
            // Cloudflare's own words, which never hold what was asked.
            error: error instanceof Error ? error.message.slice(0, 200) : '',
          })
        );
        if (trouble === 'refused') {
          words = changes ? WORDS.partly : WORDS.refused;
          state = changes ? 'partly' : 'failed';
          break;
        }
        // An error of our own tools isn't the AI's: it isn't left alone.
        if (error instanceof AiTrouble || first) await store.rest(id, trouble);
        // Once the page changed, another AI would start over on top of it.
        if (changes) {
          state = 'partly';
          words = WORDS.partly;
          break;
        }
      }
    }
  } catch (error) {
    problem ??= 'ours';
    state = changes ? 'partly' : 'failed';
    words = changes ? WORDS.partly : WORDS.none;
    console.error(
      JSON.stringify({
        message: 'A request to the built-in AI failed',
        error: error instanceof Error ? error.message.slice(0, 200) : '',
      })
    );
  }

  if (!able.length) problem = 'all-resting';
  // Before the request reads as over, so an Undo that waits finds it.
  if (changes) await store.doneAt(page.id, requestId);
  await store.finish(requestId, {
    state,
    provider,
    problem: state === 'done' || state === 'stopped' ? undefined : problem,
    sectionsAdded,
    changes,
    turnedDown,
    rounds,
    used,
    costMicros: cost,
    ms: Date.now() - began,
  });
  say({
    type: 'end',
    state,
    words,
    changed: changes > 0,
    requestId,
  });
}

/** The AI's closing words as one short plain paragraph. */
function tidy(text: string): string {
  return text
    .replace(/<(think|thinking)>[\s\S]*?<\/\1>/gi, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^\s*(#{1,6}|[-*•])\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}
