'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { cn } from '@levuche/kit';
import { CheckIcon } from '@/components/app-icons';
import { IconButton } from '@/components/icon-button';
import type { AiEvent } from '@/lib/ai/run';
import { buttonClasses } from '@/lib/button';
import { rateAi, stopAi, undoAi } from './ask-ai-actions';

/** The longest request, as the server takes it (MAX_ASK). */
const MAX_ASK = 2000;

/** What a press puts in the box, for the person to finish. */
const IDEAS = [
  {
    name: 'Make my whole page',
    ask: 'Make my whole page. My work: \nWhere: \nPrices: \nHow to reach me: ',
  },
  { name: 'Use my website', ask: 'Make this page from my website: https://' },
  { name: 'Add my prices', ask: 'Add my prices: ' },
  { name: 'Change the colours', ask: 'Change the colours to ' },
] as const;

type Step = { line: string; change: boolean };
type Ended = Extract<AiEvent, { type: 'end' }>;

const quiet = 'text-lv-text-2 text-app-small m-0';

/** A spark: the built-in AI's own mark, apart from the assistants' robot. */
const SparkIcon = ({ className }: { className?: string }) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    className={cn('size-5 shrink-0 fill-current', className)}
  >
    <path d="M11 3l1.9 5.6a3 3 0 0 0 1.9 1.9L20.4 12.4l-5.6 1.9a3 3 0 0 0-1.9 1.9L11 21.8l-1.9-5.6a3 3 0 0 0-1.9-1.9L1.6 12.4l5.6-1.9a3 3 0 0 0 1.9-1.9L11 3Zm8-1 .8 2.2L22 5l-2.2.8L19 8l-.8-2.2L16 5l2.2-.8L19 2Z" />
  </svg>
);

const ThumbIcon = ({ down }: { down?: boolean }) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    className={cn(
      'size-4 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]',
      down && 'rotate-180'
    )}
  >
    <path d="M7 11v9H4v-9h3Zm0 0 4-8a2.2 2.2 0 0 1 2.2 2.2V9h5a2 2 0 0 1 2 2.3l-1.1 7a2 2 0 0 1-2 1.7H7" />
  </svg>
);

/**
 * The built-in AI's box above the editor (docs/BUILT-IN-AI.md): the person
 * says what they'd like in their own words, sees each thing it does as it
 * does it, and can stop it, undo it or say whether it was any good. Nothing
 * goes live: it changes the draft, as the person's own edits do.
 */
export function AskAi({
  workspaceId,
  pageId,
  onWorking,
  onChanged,
}: {
  workspaceId: string;
  pageId: string;
  /** It started or stopped: the editor waits meanwhile. */
  onWorking: (working: boolean) => void;
  /** The draft changed: the editor reads it again. */
  onChanged: () => void;
}) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const stop = useRef<AbortController | null>(null);
  /** The request on its way, for Stop. */
  const asked = useRef<string | null>(null);
  const [ask, setAsk] = useState('');
  const [working, setWorking] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [steps, setSteps] = useState<Step[]>([]);
  const [ended, setEnded] = useState<Ended | null>(null);
  /** The last request that changed the page, for Undo and the thumbs. */
  const [last, setLast] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [undone, setUndone] = useState(false);
  const [rated, setRated] = useState<boolean | null>(null);
  const [undoing, startUndo] = useTransition();

  // Leaving the editor stops the AI, as Stop does.
  useEffect(() => () => stop.current?.abort(), []);

  // The box grows with its words, up to about six lines.
  useEffect(() => {
    const at = box.current;
    if (!at) return;
    at.style.height = 'auto';
    at.style.height = `${Math.min(at.scrollHeight + 2, 168)}px`;
  }, [ask]);

  function heard(event: AiEvent) {
    if (event.type === 'start') return false;
    if (event.type === 'end') {
      setEnded(event);
      return event.changed;
    }
    setSteps((now) => {
      const next = { line: event.line, change: event.change === true };
      // "Working on it" gives way to what it did, and isn't said twice.
      const kept = now.filter((one, at) => one.change || at < now.length - 1);
      return [
        ...kept.filter((one) => one.line !== next.line || one.change),
        next,
      ];
    });
    return false;
  }

  async function send() {
    const words = ask.trim();
    if (!words) {
      setProblem('Type what you’d like first.');
      box.current?.focus();
      return;
    }
    if (working) return;
    const controller = new AbortController();
    stop.current = controller;
    asked.current = null;
    setWorking(true);
    setStopping(false);
    setSteps([{ line: 'Sending it to the AI', change: false }]);
    setEnded(null);
    setProblem(null);
    setUndone(false);
    setRated(null);
    onWorking(true);
    let changed = false;
    let over = false;
    let requestId: string | null = null;
    setLast(null);
    try {
      const response = await fetch(`/api/sites/${workspaceId}/ask-ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ask: words, page: pageId }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const answer = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(answer?.error ?? '');
      }
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let rest = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const lines = (rest + value).split('\n');
        rest = lines.pop() ?? '';
        for (const line of lines) {
          if (!line) continue;
          const event = JSON.parse(line) as AiEvent;
          if (event.type === 'step' && event.change) changed = true;
          if (event.type === 'start')
            asked.current = requestId = event.requestId;
          if (event.type === 'end') over = true;
          changed = heard(event) || changed;
        }
      }
      if (!over) throw new Error('');
      setAsk('');
    } catch (error) {
      if (controller.signal.aborted)
        setProblem(
          changed
            ? 'Stopped. What the AI changed so far is on your page.'
            : 'Stopped. Nothing on your page changed.'
        );
      else
        setProblem(
          (error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : '') ||
            (changed
              ? 'The connection was lost. What the AI changed so far is on your page.'
              : 'That didn’t reach the AI. Check your connection and try again.')
        );
    } finally {
      stop.current = null;
      setWorking(false);
      onWorking(false);
      if (changed) {
        setLast(requestId);
        // A change that was on its way when they pressed Stop lands first.
        if (controller.signal.aborted)
          await new Promise((next) => setTimeout(next, 600));
        onChanged();
      }
    }
  }

  const undo = () =>
    startUndo(async () => {
      if (!last) return;
      const answer = await undoAi(workspaceId, pageId, last).catch(() => ({
        error: 'That didn’t work. Try again.',
      }));
      if ('error' in answer) {
        setProblem(answer.error);
        return;
      }
      setProblem(null);
      setUndone(true);
      onChanged();
    });

  const rate = (good: boolean) => {
    if (!last) return;
    setRated(good);
    void rateAi(workspaceId, last, good).catch(() => {});
  };

  const didChange = steps.filter((one) => one.change);

  return (
    <section
      aria-labelledby={`${id}-title`}
      data-ask-ai
      aria-busy={working}
      className="font-app bg-lv-surface border-lv-line-strong rounded-app-lg shadow-app-sm flex flex-col gap-3 border p-3 sm:p-4"
    >
      <div className="flex items-center gap-2">
        <SparkIcon
          className={cn(
            'text-lv-primary',
            working && 'motion-safe:animate-pulse'
          )}
        />
        <label
          id={`${id}-title`}
          htmlFor={`${id}-ask`}
          className="text-app-label text-lv-text"
        >
          Tell the AI what to make or change
        </label>
      </div>
      <form
        className="flex flex-col gap-2 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <textarea
          ref={box}
          id={`${id}-ask`}
          rows={1}
          maxLength={MAX_ASK}
          value={ask}
          disabled={working}
          aria-describedby={`${id}-note`}
          placeholder="A page for my home bakery"
          onChange={(event) => setAsk(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, Shift and Enter starts a line; not while a word
            // is still being put together, as on a Hindi keyboard.
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              !matchMedia('(pointer: coarse)').matches
            ) {
              event.preventDefault();
              void send();
            }
          }}
          className="border-lv-line-strong bg-lv-surface text-lv-text placeholder:text-lv-text-3 rounded-app-md focus-visible:outline-lv-focus text-app-body min-h-11 w-full flex-1 resize-none border px-3 py-2.5 font-[inherit] focus-visible:outline-2 disabled:opacity-60 pointer-coarse:text-base"
        />
        {working ? (
          // Its own button, by its key: as one button with Do it, a press of
          // Stop that ends the work at once would turn into sending again.
          <button
            key="stop"
            type="button"
            data-ask-ai-stop
            className={buttonClasses('outline', 'min-h-11 px-4')}
            disabled={stopping}
            onClick={() => {
              setStopping(true);
              if (asked.current)
                void stopAi(workspaceId, asked.current).catch(() => {});
              stop.current?.abort();
            }}
          >
            {stopping ? 'Stopping…' : 'Stop'}
          </button>
        ) : (
          <button
            key="send"
            type="submit"
            data-ask-ai-send
            className={buttonClasses('primary', 'min-h-11 px-4')}
          >
            Do it
          </button>
        )}
      </form>

      {working || ended || problem ? null : (
        <div className="flex flex-wrap gap-2" data-ask-ai-ideas>
          {IDEAS.map((idea) => (
            <button
              key={idea.name}
              type="button"
              className="border-lv-line text-lv-text-2 hover:text-lv-text hover:border-lv-line-strong focus-visible:outline-lv-focus text-app-small inline-flex min-h-8 cursor-pointer items-center rounded-full border bg-transparent px-3 font-[inherit] focus-visible:outline-2 pointer-coarse:min-h-11"
              onClick={() => {
                setAsk(idea.ask);
                setProblem(null);
                // Once the words are in, at the first place to fill in.
                requestAnimationFrame(() => {
                  const at = box.current;
                  const line = idea.ask.indexOf('\n');
                  const end = line < 0 ? idea.ask.length : line;
                  at?.focus();
                  at?.setSelectionRange(end, end);
                });
              }}
            >
              {idea.name}
            </button>
          ))}
        </div>
      )}

      <div role="status" className="flex flex-col gap-3 empty:hidden">
        {working ? (
          <ol
            data-ask-ai-steps
            className="m-0 flex list-none flex-col gap-1.5 p-0"
          >
            {steps.map((one, at) => (
              <li
                key={`${at}-${one.line}`}
                className={cn(
                  'text-app-body flex items-center gap-2',
                  one.change ? 'text-lv-text' : 'text-lv-text-2'
                )}
              >
                {one.change ? (
                  <span className="text-lv-success inline-flex size-4 [&>svg]:size-4">
                    <CheckIcon />
                  </span>
                ) : (
                  <span
                    aria-hidden
                    className="border-lv-primary size-4 animate-spin rounded-full border-2 border-r-transparent"
                  />
                )}
                {one.line}
                {one.change ? null : '…'}
              </li>
            ))}
          </ol>
        ) : null}
        {undone && !ended ? (
          <p className="text-app-body m-0">Your page is back as it was.</p>
        ) : null}
        {ended && !working ? (
          <div data-ask-ai-end={ended.state} className="flex flex-col gap-2">
            <p className="text-app-body m-0 [overflow-wrap:anywhere]">
              {undone ? 'Your page is back as it was.' : ended.words}
            </p>
            {ended.notes?.length && !undone ? (
              <ul
                data-ask-ai-notes
                className="text-app-body m-0 flex list-none flex-col gap-1 p-0 font-medium [overflow-wrap:anywhere]"
              >
                {ended.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
            {didChange.length && !undone ? (
              <p className={quiet} data-ask-ai-did>
                {listed(didChange.map((one) => one.line))}
              </p>
            ) : null}
          </div>
        ) : null}
        {problem ? (
          <p
            data-ask-ai-problem
            className="text-lv-danger text-app-body m-0 font-medium"
          >
            {problem}
          </p>
        ) : null}
      </div>

      {last && !working && !undone ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-ask-ai-undo
            className={buttonClasses('outline', 'px-3')}
            disabled={undoing}
            aria-busy={undoing || undefined}
            onClick={undo}
          >
            {undoing ? 'Undoing…' : 'Undo this'}
          </button>
          <span className={cn(quiet, 'ms-1')}>
            {rated === null
              ? 'Was this good?'
              : rated
                ? 'Thanks, good to know.'
                : 'Thanks. Say what’s wrong and the AI can fix it.'}
          </span>
          <IconButton
            label="Good"
            icon={<ThumbIcon />}
            look="quiet"
            aria-pressed={rated === true}
            onClick={() => rate(true)}
          />
          <IconButton
            label="Not good"
            icon={<ThumbIcon down />}
            look="quiet"
            aria-pressed={rated === false}
            onClick={() => rate(false)}
          />
        </div>
      ) : null}

      <p id={`${id}-note`} className={quiet}>
        The AI can make mistakes. Check prices and numbers before you publish.
      </p>
    </section>
  );
}

/** "Added Text (2), Changed the look", in the order they first happened. */
function listed(lines: string[]) {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts]
    .map(([line, n]) => (n > 1 ? `${line} (${n})` : line))
    .join(', ');
}
