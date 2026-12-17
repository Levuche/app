'use client';

import { getReferral, useTracking } from '@buildbase/sdk/tracking';
import { buildbaseEnvironmentId } from '@levuche/kit';
import {
  useActionState,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useHandleCheck } from '@/components/handle-check';
import { buildbase } from '@/lib/buildbase-config';
import { buttonClasses } from '@/lib/button';
import {
  addressAround,
  HANDLE,
  siteAddress,
  TYPED_HANDLE_PATTERN,
} from '@/lib/handle';
import type { InspiredStartKind } from '@/lib/inspired';
import { DEFAULT_LAYOUT, STARTING_LAYOUTS } from '@/lib/starter';
import { createSite } from './actions';

/**
 * The affiliate code this browser kept from a ?ref= link (Levuche affiliate
 * program), sent with the form so the new page records who brought it.
 * Read in the browser only: storage isn't there on the server. Nothing
 * when there is none, storage is blocked or the click's window is over.
 */
export function ReferralFields() {
  const kept = useSyncExternalStore(noChanges, keptReferral, () => '');
  if (!kept) return null;
  const [code, at] = kept.split(' ');
  return (
    <>
      <input type="hidden" name="ref" value={code} />
      <input type="hidden" name="refAt" value={at} />
    </>
  );
}

const noChanges = () => () => {};

/** `CODE clickedAt`, or '' (a string, so the snapshot stays the same). */
function keptReferral() {
  const orgId = buildbaseEnvironmentId(buildbase);
  const referral = orgId ? getReferral(orgId) : null;
  return referral ? `${referral.code} ${referral.clickedAt}` : '';
}

/** The address field: the handle typed in, the rest of the address inside the same box (#915). */
const addressFrame =
  'bg-lv-surface border-lv-line-strong focus-within:border-lv-primary focus-within:ring-lv-primary rounded-app-md min-h-app-control flex focus-within:ring-1 items-center overflow-hidden border';
const addressInput =
  'text-lv-text min-h-app-control w-full min-w-0 flex-1 border-0 bg-transparent px-3 text-base outline-none sm:text-app-body';

/** The address around the handle field: .levuche.page, or the dev host. */
const around = addressAround();

const tile =
  'border-lv-line bg-lv-surface rounded-app-md peer-checked:border-lv-primary peer-focus-visible:outline-lv-primary flex h-full cursor-pointer flex-col gap-2 border p-3 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2';

/** How a page can start from an example (#582). */
const EXAMPLE_START_CHOICES = [
  {
    id: 'copy',
    label: 'A copy of the example',
    hint: 'Its sections with their sample words and pictures, in its look, to change to your own.',
  },
  {
    id: 'look',
    label: 'Its look only',
    hint: 'Its colours, fonts and background, with the usual first sections, empty for you to fill in.',
  },
] as const;

/** How a page from another page's badge can start (#8). */
const INSPIRED_START_CHOICES = [
  {
    id: 'look',
    label: 'With its look',
    hint: 'The same colours, fonts and style. Nothing of theirs comes across.',
  },
  {
    id: 'fresh',
    label: 'Fresh',
    hint: 'Levuche’s usual look, to make your own.',
  },
] as const;

/** A small drawing of each kind of block a starting layout opens with. */
function Sketch({ blocks }: { blocks: readonly string[] }) {
  const bar = 'bg-lv-line block rounded-full';
  return (
    <span
      aria-hidden
      className="border-lv-line flex h-16 flex-col items-center gap-1.5 overflow-hidden rounded-[10px] border p-2"
    >
      <span className="bg-lv-primary block size-5 shrink-0 rounded-full" />
      <span className={`${bar} h-1.5 w-10 shrink-0`} />
      {blocks.map((block) =>
        block === 'social-icons' ? (
          <span key={block} className="flex shrink-0 gap-1">
            {[0, 1, 2].map((dot) => (
              <span key={dot} className={`${bar} size-2`} />
            ))}
          </span>
        ) : block === 'youtube-video' ? (
          <span
            key={block}
            className="bg-lv-line block aspect-video w-full shrink-0 rounded-md"
          />
        ) : block === 'image-grid' ? (
          <span key={block} className="grid w-full shrink-0 grid-cols-3 gap-1">
            {[0, 1, 2].map((cell) => (
              <span
                key={cell}
                className="bg-lv-line block aspect-square rounded"
              />
            ))}
          </span>
        ) : (
          <span key={block} className="flex w-full shrink-0 flex-col gap-1">
            {[0, 1, 2].map((row) => (
              <span key={row} className={`${bar} h-2.5 w-full`} />
            ))}
          </span>
        )
      )}
    </span>
  );
}

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/**
 * The site's name and address, starting from `handle` when the visitor came
 * from a free address, and from `example` (category/slug) when they came
 * from an example page. Works before the page's script loads, and keeps what
 * was typed when the server sends it back with a problem.
 */
export function NewSiteForm({
  handle: asked = '',
  name: typed = '',
  example,
  exampleCategory,
  like,
  likeStart = 'look',
  showcase,
}: {
  handle?: string;
  /** The name they typed on the public "Inspired by" screen (#8). */
  name?: string;
  example?: string;
  exampleCategory?: string;
  /** The live page the visitor came from (#8). */
  like?: string;
  /** Whether to start with that page's look or fresh. */
  likeStart?: InspiredStartKind;
  /** A permanent showcase's share link token: the page starts as its copy. */
  showcase?: string;
}) {
  const { track } = useTracking();
  const [state, action, pending] = useActionState(createSite, {
    name: typed,
    handle: asked,
    layout: DEFAULT_LAYOUT,
  });
  const id = useId();
  const handleInput = useRef<HTMLInputElement>(null);
  const [handle, setHandle] = useState(state.handle);
  const check = useHandleCheck(handle);

  return (
    <form
      action={action}
      className="flex flex-col gap-5"
      onSubmit={() => {
        // Only the example's category: nothing about the creator.
        if (exampleCategory)
          track('start_from_example', { category: exampleCategory });
        // Nothing about either creator: only that it came from a page's look.
        if (like) track('create_from_page');
        if (showcase) track('create_from_showcase');
      }}
    >
      {example && <input type="hidden" name="example" value={example} />}
      {like && <input type="hidden" name="like" value={like} />}
      {showcase && <input type="hidden" name="showcase" value={showcase} />}
      <ReferralFields />
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-name`} className="font-semibold">
          Page name
        </label>
        <input
          id={`${id}-name`}
          name="name"
          required
          maxLength={60}
          autoComplete="off"
          defaultValue={state.name}
          className={field}
        />
      </div>
      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-handle`} className="font-semibold">
          Address
        </label>
        <div className={addressFrame}>
          {around.before ? (
            <span className="bg-lv-surface-2 text-lv-text-2 flex items-center self-stretch ps-3 whitespace-nowrap">
              {around.before}
            </span>
          ) : null}
          <input
            id={`${id}-handle`}
            name="handle"
            required
            minLength={HANDLE.min}
            maxLength={HANDLE.max}
            pattern={TYPED_HANDLE_PATTERN}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            aria-describedby={`${id}-handle-hint ${id}-handle-check`}
            defaultValue={state.handle}
            onChange={(event) => setHandle(event.target.value)}
            ref={handleInput}
            className={addressInput}
          />
          {around.after ? (
            <span className="bg-lv-surface-2 text-lv-text-2 border-lv-line flex items-center self-stretch border-s px-3 whitespace-nowrap">
              {around.after}
            </span>
          ) : null}
        </div>
        <p
          id={`${id}-handle-hint`}
          className="text-lv-text-2 text-app-small m-0"
        >
          3 to 30 lowercase letters and numbers, with single hyphens between
          them.
        </p>
        <div id={`${id}-handle-check`} role="status" className="text-app-small">
          {check?.available && (
            <p className="text-lv-success m-0 font-semibold">
              {siteAddress(check.handle)} is free.
            </p>
          )}
          {check && !check.available && (
            <p className="text-lv-danger m-0 font-semibold">{check.message}</p>
          )}
        </div>
        {check && check.suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-lv-text-2 text-app-small">Free instead:</span>
            {check.suggestions.map((name) => (
              <button
                key={name}
                type="button"
                className={buttonClasses('outline')}
                aria-label={`Use ${siteAddress(name)}`}
                onClick={() => {
                  if (handleInput.current) {
                    handleInput.current.value = name;
                    handleInput.current.focus();
                  }
                  setHandle(name);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        )}
      </div>
      {/* From an example, they pick a copy of it or its look only (#582);
          the example decides the sections, so there's no layout to pick. */}
      {example && (
        <fieldset
          className="m-0 flex flex-col gap-2 border-0 p-0"
          data-example-start
        >
          <legend className="mb-2 p-0 font-semibold">Start with</legend>
          {EXAMPLE_START_CHOICES.map((choice) => (
            <label key={choice.id} className="relative">
              <input
                type="radio"
                name="start"
                value={choice.id}
                defaultChecked={(state.start ?? 'copy') === choice.id}
                aria-describedby={`${id}-start-${choice.id}`}
                className="peer sr-only"
              />
              <span className={tile}>
                <span className="font-semibold">{choice.label}</span>
                <span
                  id={`${id}-start-${choice.id}`}
                  className="text-lv-text-2 text-app-small"
                >
                  {choice.hint}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      {like && (
        <fieldset
          className="m-0 flex flex-col gap-2 border-0 p-0"
          data-inspired-start
        >
          <legend className="mb-2 p-0 font-semibold">Look</legend>
          <div className="grid grid-cols-2 gap-2">
            {INSPIRED_START_CHOICES.map((choice) => (
              <label key={choice.id} className="relative">
                <input
                  type="radio"
                  name="inspiredStart"
                  value={choice.id}
                  defaultChecked={likeStart === choice.id}
                  aria-describedby={`${id}-inspired-${choice.id}`}
                  className="peer sr-only"
                />
                <span className={tile}>
                  <span className="font-semibold">{choice.label}</span>
                  <span
                    id={`${id}-inspired-${choice.id}`}
                    className="text-lv-text-2 text-app-small"
                  >
                    {choice.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!example && !showcase && (
        <fieldset
          className="m-0 flex flex-col gap-2 border-0 p-0"
          data-starting-layouts
        >
          <legend className="mb-2 p-0 font-semibold">Start with</legend>
          <p className="text-lv-text-2 text-app-small m-0 mb-1">
            Each section starts empty for you to fill in. You can add, move and
            remove sections later.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {STARTING_LAYOUTS.map((layout) => (
              <label
                key={layout.id}
                className="relative"
                data-layout={layout.id}
              >
                <input
                  type="radio"
                  name="layout"
                  value={layout.id}
                  aria-label={layout.label}
                  defaultChecked={state.layout === layout.id}
                  aria-describedby={`${id}-layout-${layout.id}`}
                  className="peer sr-only"
                />
                <span className={tile}>
                  <Sketch blocks={layout.blocks} />
                  <span className="font-semibold">{layout.label}</span>
                  <span
                    id={`${id}-layout-${layout.id}`}
                    className="text-lv-text-2 text-app-small"
                  >
                    {layout.hint}
                  </span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {state.error && (
        <p role="alert" className="text-lv-danger m-0 font-semibold">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        aria-busy={pending}
        disabled={pending}
        className={buttonClasses('primary', 'self-start')}
      >
        {pending ? 'Making your page…' : 'Make the page'}
      </button>
    </form>
  );
}
