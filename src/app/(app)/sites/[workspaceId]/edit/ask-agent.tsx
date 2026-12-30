'use client';

import Link from 'next/link';
import { useId, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '@levuche/kit';
import { BotIcon, CheckIcon } from '@/components/app-icons';
import { useSay } from '@/components/app-words';
import { CopyAddress } from '@/components/copy-address';
import { IconButton } from '@/components/icon-button';
import { WhoCan } from '@/components/role-notice';
import { Sheet } from '@/components/sheet';
import {
  agentPrompt,
  ASK_AGENT_STEPS,
  type AskAgentProgress,
  type AskAgentStep,
  finishStep,
  MAX_WISH,
  NO_PROGRESS,
  progressKey,
  readProgress,
  stepCount,
} from '@/lib/ask-agent';
import { GuestFirst } from '@/components/guest-first';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS, savePageHref } from '@/lib/guest';

/** What the panel needs from the editor (`agent` on PageEditor). */
export type AskAgentPage = {
  workspaceId: string;
  /** The page's name and its address, for the prompt. */
  name: string;
  address: string;
  /** Levuche's MCP server: the app's address plus /mcp. */
  mcpUrl: string;
  /** The preview link, while one is working. */
  previewUrl: string | null;
  /** A guest saves the page with an email before connecting one (#1264). */
  guest: boolean;
};

/*
 * What this browser remembers of the panel, per page (lib/ask-agent.ts):
 * read with useSyncExternalStore, so the server and the first render show
 * no progress and the button never draws one thing, then another.
 */
const listeners = new Set<() => void>();
const kept = new Map<string, AskAgentProgress>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readKept(workspaceId: string) {
  const known = kept.get(workspaceId);
  if (known) return known;
  let read = NO_PROGRESS;
  try {
    read = readProgress(localStorage.getItem(progressKey(workspaceId)));
  } catch {
    // Storage off: they start at the first step each time.
  }
  kept.set(workspaceId, read);
  return read;
}

function keep(workspaceId: string, progress: AskAgentProgress) {
  kept.set(workspaceId, progress);
  try {
    localStorage.setItem(progressKey(workspaceId), JSON.stringify(progress));
  } catch {
    // Storage off or full: it's remembered until the page is left.
  }
  listeners.forEach((listener) => listener());
}

const step = 'text-app-body m-0 flex flex-col gap-3';
const quietLine = 'text-lv-text-2 text-app-small m-0';
const codeBox =
  'bg-lv-surface-2 border-lv-line rounded-app-md text-app-small m-0 border px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]';

/**
 * The editor's Ask an AI agent (app: user's ask, 17 Dec 2026): a button in
 * the editor's bar that opens a side sheet with four steps, so a creator
 * who has never used an AI agent sees how, and one who has started sees
 * where they were: connect their AI app to Levuche's MCP server, copy a
 * prompt that names this page, see what it changed, and check and publish.
 * Shown only where agents are on (`agentsOn`) and to those who may edit
 * (`app:site:edit`, docs/ROLES.md); its Publish step opens the editor's own
 * Publish sheet for those who may publish, and says who can to the rest.
 * The steps they've finished are kept in this browser only. A guest, whose
 * agent the server refuses, sees that saving the page comes first, and no
 * steps (#1264).
 */
export function AskAgent({
  page,
  canPublish,
  onPublish,
}: {
  page: AskAgentPage;
  canPublish: boolean;
  /** Opens the editor's Publish sheet. */
  onPublish: () => void;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  const { workspaceId } = page;
  const progress = useSyncExternalStore(
    subscribe,
    () => readKept(workspaceId),
    () => NO_PROGRESS
  );
  const say = useSay();
  const count = stepCount(progress);
  const label = count
    ? say('Ask an AI assistant, step {count}', { count })
    : say('Ask an AI assistant');
  const open = () => sheet.current?.showModal();

  const go = (to: AskAgentStep) => keep(workspaceId, { ...progress, at: to });
  const finish = (done: AskAgentStep) =>
    keep(workspaceId, finishStep(progress, done));

  return (
    <>
      <IconButton
        label={label}
        icon={<BotIcon />}
        look="outline"
        aria-haspopup="dialog"
        data-ask-agent-open
        className="md:hidden"
        onClick={open}
      />
      <button
        type="button"
        aria-haspopup="dialog"
        data-ask-agent-open
        className={buttonClasses('outline', 'px-3 max-md:hidden')}
        onClick={open}
      >
        <BotIcon />
        {say('Ask an AI assistant')}
        {count ? (
          <span data-ask-agent-count className="text-lv-text-2 font-normal">
            · {count}
          </span>
        ) : null}
      </button>
      <Sheet
        ref={sheet}
        id="ask-agent"
        title="Ask an AI assistant"
        side
        under={
          <p className={quietLine}>
            Your AI app, like Claude or ChatGPT, works on this page’s draft.
            Nothing goes live until it’s published. You can close this and come
            back: your steps stay here.
          </p>
        }
      >
        {page.guest ? (
          <GuestFirst
            words={GUEST_WORDS.agents}
            href={savePageHref(workspaceId)}
          />
        ) : (
          <>
            <ol
              data-ask-agent-steps
              className="m-0 flex list-none flex-col gap-2 p-0"
            >
              {ASK_AGENT_STEPS.map((one, index) => {
                const done = progress.done.includes(one.key);
                const current = progress.at === one.key;
                return (
                  <li
                    key={one.key}
                    data-ask-agent-step={one.key}
                    data-done={done || undefined}
                    aria-current={current ? 'step' : undefined}
                    className={cn(
                      'rounded-app-lg border px-3 py-2',
                      current ? 'border-lv-line-strong' : 'border-lv-line'
                    )}
                  >
                    <h3 className="m-0">
                      <button
                        type="button"
                        aria-expanded={current}
                        className="text-app-body flex w-full cursor-pointer items-center gap-3 border-0 bg-transparent p-0 py-1 text-start font-[inherit] font-semibold pointer-coarse:min-h-11"
                        onClick={() => go(one.key)}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'text-app-small inline-flex size-6 shrink-0 items-center justify-center rounded-full border',
                            done
                              ? 'bg-lv-success border-lv-success text-lv-on-primary'
                              : 'border-lv-line'
                          )}
                        >
                          {done ? <CheckIcon /> : index + 1}
                        </span>
                        <span className="flex-1">{one.title}</span>
                        {done ? (
                          <span className="text-lv-text-2 text-app-small font-normal">
                            Done
                          </span>
                        ) : null}
                      </button>
                    </h3>
                    {current ? (
                      <div className="flex flex-col gap-3 pt-2 pb-1">
                        <StepBody
                          step={one.key}
                          page={page}
                          canPublish={canPublish}
                          onPublish={() => {
                            sheet.current?.close();
                            onPublish();
                          }}
                        />
                        <div>
                          <button
                            type="button"
                            data-ask-agent-done={one.key}
                            // The last step's own button (Publish) is the
                            // main one there, so its Done stays quiet.
                            className={buttonClasses(
                              done || index === ASK_AGENT_STEPS.length - 1
                                ? 'outline'
                                : 'primary',
                              'px-3'
                            )}
                            onClick={() => finish(one.key)}
                          >
                            {index < ASK_AGENT_STEPS.length - 1
                              ? `Done, next: ${ASK_AGENT_STEPS[index + 1].title.toLowerCase()}`
                              : 'Done'}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {progress.done.length > 0 ? (
              <button
                type="button"
                data-ask-agent-restart
                className={buttonClasses('quiet', 'self-start px-3')}
                onClick={() => keep(workspaceId, NO_PROGRESS)}
              >
                Start the steps again
              </button>
            ) : null}
            <p className={quietLine}>
              <Link
                href="/help/ai-agents"
                className="text-lv-link font-semibold"
              >
                Read the AI assistants guide
              </Link>{' '}
              for everything an assistant can do, or{' '}
              <Link href="/agents" className="text-lv-link font-semibold">
                choose what your assistants may do without asking
              </Link>
              .
            </p>
          </>
        )}
      </Sheet>
    </>
  );
}

function StepBody({
  step: which,
  page,
  canPublish,
  onPublish,
}: {
  step: AskAgentStep;
  page: AskAgentPage;
  canPublish: boolean;
  onPublish: () => void;
}) {
  const wishId = useId();
  const [wish, setWish] = useState('');

  if (which === 'connect')
    return (
      <div className={step}>
        <p className="m-0">
          Copy this address and paste it into your AI app’s settings, where it
          adds connections:
        </p>
        <p data-ask-agent-mcp className={codeBox}>
          {page.mcpUrl}
        </p>
        <CopyAddress
          address={page.mcpUrl}
          url={page.mcpUrl}
          label="Copy address"
        />
        <ul className="m-0 flex list-disc flex-col gap-2 ps-5">
          <li>
            <strong>Claude:</strong> Settings, then Connectors, then Add custom
            connector. Name it Levuche, paste the address and choose Connect.
          </li>
          <li>
            <strong>ChatGPT:</strong> where your plan offers custom connectors,
            add one in its settings with the address.
          </li>
          <li>
            {/* words-ok: MCP. It’s the button’s name in those apps. */}
            <strong>Claude Code, Cursor and others:</strong> look for MCP
            servers in the settings, and add the address there.
          </li>
        </ul>
        <p className="m-0">
          Your AI app then opens a Levuche sign-in. Sign in, look over what it
          asks to do, and allow it.
        </p>
        <p className={quietLine}>
          Connected already?{' '}
          <Link href="/agents" className="text-lv-link font-semibold">
            See your assistants
          </Link>
          .
        </p>
      </div>
    );

  if (which === 'ask') {
    const prompt = agentPrompt({
      name: page.name,
      address: page.address,
      siteId: page.workspaceId,
      wish,
    });
    return (
      <div className={step}>
        <label htmlFor={wishId} className="m-0 flex flex-col gap-1">
          <span className="font-semibold">What would you like? (optional)</span>
          <textarea
            id={wishId}
            data-ask-agent-wish
            rows={3}
            maxLength={MAX_WISH}
            value={wish}
            placeholder="Add my three newest videos and put my newsletter first."
            onChange={(event) => setWish(event.target.value)}
            className="border-lv-line bg-lv-surface rounded-app-md text-app-body focus-visible:outline-lv-focus border px-3 py-2 font-[inherit] focus-visible:outline-2"
          />
        </label>
        <p className="m-0">
          Copy this into a new chat in your AI app. It already names this page,
          so the assistant starts here:
        </p>
        <p data-ask-agent-prompt className={codeBox}>
          {prompt}
        </p>
        <CopyAddress address={prompt} url={prompt} label="Copy prompt" />
      </div>
    );
  }

  if (which === 'see')
    return (
      <div className={step}>
        <p className="m-0">
          What the assistant changes goes into this page’s draft. Reload the
          editor to see it here.
        </p>
        <div>
          <button
            type="button"
            data-ask-agent-reload
            className={buttonClasses('outline', 'px-3')}
            onClick={() => window.location.reload()}
          >
            Reload the editor
          </button>
        </div>
        {page.previewUrl ? (
          <>
            <p className="m-0">
              Or open the page’s preview link, which shows the latest draft
              until the link ends. You can paste it in your AI chat too, so you
              both look at the same page:
            </p>
            <p data-ask-agent-preview className={codeBox}>
              {page.previewUrl}
            </p>
            <CopyAddress address={page.previewUrl} url={page.previewUrl} />
          </>
        ) : (
          <p className={quietLine}>
            To see the draft outside the editor, press Preview, or make a
            preview link in{' '}
            <Link
              href={`/sites/${page.workspaceId}/settings`}
              className="text-lv-link font-semibold"
            >
              Settings
            </Link>
            , under More. Your assistant can ask to make one as well.
          </p>
        )}
      </div>
    );

  return (
    <div className={step}>
      <p className="m-0">
        Look over what changed since your live page, then publish. Your
        assistant can publish too, but by default it asks you first.
      </p>
      {canPublish ? (
        <div>
          <button
            type="button"
            data-ask-agent-publish
            className={buttonClasses('primary', 'px-3')}
            onClick={onPublish}
          >
            Look over and publish
          </button>
        </div>
      ) : (
        <WhoCan action="publish" />
      )}
    </div>
  );
}
