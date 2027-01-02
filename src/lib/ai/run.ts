// One request to the built-in AI, from what the person typed to the page
// changed (docs/BUILT-IN-AI.md): whose turn it is, the AI and our tools
// taking turns until it's done, and the numbers written down. Says what
// happens as it happens, so the person always sees something move.
import type { D1Database } from '@cloudflare/workers-types';
import { missingInWords } from '../blocks.ts';
import { type AiBinding, AiTrouble, startChat, troubleOf } from './chat.ts';
import { askedFor, instructions, type PageNow } from './instructions.ts';
import { linksIn, readLinks } from './links.ts';
import { AI_TOOLS, type Did, pageTools } from './page-tools.ts';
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
      /** What we know of the page whatever the AI said: our own words. */
      notes?: string[];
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
  done: 'Your page changed. Look it over before you publish.',
  nothing:
    'The AI didn’t change anything. Try saying what you’d like in more detail.',
} as const;

/** Said under the AI's answer when no tool changed anything. */
const NOTHING_CHANGED = 'Nothing on your page changed.';

type Waiting = NonNullable<Did['section']>;

/**
 * What the AI is told when it stops, once, if its answer may not be true: a
 * section it left misses something, so visitors don't see it, or nothing
 * changed at all, or it said nothing. Null when there's nothing to look at
 * again, which is most requests and costs no more.
 */
export function lookBack({
  waiting,
  changes,
  text,
}: {
  waiting: readonly Waiting[];
  changes: number;
  text: string;
}): string | null {
  const found = [
    ...waiting.map(
      ({ id, name, needs }) =>
        `Visitors can’t see ${name} (section_id ${id}) yet. It still needs: ${needs.join(', ')}. Fill it in if they told you; if they didn’t, remove it if you added it, and ask them for what’s missing.`
    ),
    ...(changes
      ? []
      : [
          'Nothing on the page has changed in this request. If they asked for a change you can make, make it now. If they left something out, ask for it.',
        ]),
    ...(text.trim() ? [] : ['You haven’t answered them yet.']),
  ];
  return found.length
    ? [
        'A note from Levuche, not from the person. Don’t mention it.',
        ...found,
        'Then answer the person in one to three short sentences, in their language. Say only what is true of the page now.',
      ].join('\n')
    : null;
}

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
  /** The sections it touched that visitors can't see yet, by id. */
  const waiting = new Map<string, Waiting>();
  /** It was told once what wasn't true yet (lookBack). */
  let looked = false;

  // Pressing Stop is written down, as a closed connection isn't always
  // noticed before the AI's next answer.
  let stopped = false;
  const isStopped = () => stopped || signal?.aborted === true;
  const usedUp = () =>
    rounds >= MAX_ROUNDS ||
    cost >= MAX_COST_MICROS ||
    Date.now() - began > MAX_MS;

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
          if (usedUp()) {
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
            const note =
              looked || usedUp()
                ? null
                : lookBack({
                    waiting: [...waiting.values()],
                    changes,
                    text: turn.text,
                  });
            if (note) {
              looked = true;
              chat.tell(note);
              continue;
            }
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
            if (did.removed) waiting.delete(did.removed);
            if (did.section?.needs.length)
              waiting.set(did.section.id, did.section);
            else if (did.section) waiting.delete(did.section.id);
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
        // It had finished, and only its second look failed. What it said
        // first may not be true, so these are our words.
        if (looked) {
          state = 'done';
          words = changes ? WORDS.done : WORDS.nothing;
          break;
        }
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
    notes: [
      ...(state === 'done' && !changes && words !== WORDS.nothing
        ? [NOTHING_CHANGED]
        : []),
      ...[...waiting.values()].map(
        ({ name, needs }) =>
          `Visitors won’t see ${name} yet. Add ${missingInWords(needs)} to show it.`
      ),
    ],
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
