'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { BulletListIcon, NumberedListIcon } from '@/components/app-icons';
import { buttonClasses } from '@/lib/button';
import { dialogClasses, dialogTitle } from '@/components/sheet';
import {
  MAX_POLICY_DESCRIPTION,
  MAX_POLICY_NOTE,
  MAX_POLICY_SLUG,
  MAX_POLICY_TEXT,
  MAX_POLICY_TITLE,
  type PolicyFields,
} from '@/lib/policies';
import {
  applyFormat,
  FORMAT_LABELS,
  FORMATS,
  type Format,
} from '@/lib/policy-format';
import { savePolicy } from '../policy-actions';
import { Tip } from '@/components/app-ui/tooltip';

const control =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text aria-invalid:border-lv-danger w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/** How long typing has to stop for before the draft saves. */
const SAVE_AFTER_MS = 1200;

/**
 * What each formatting button shows. The lists are drawn, not typed: a
 * typed "1." would be words missing from the button's name (axe's
 * label-content-name-mismatch).
 */
const FORMAT_FACES: Record<Format, ReactNode> = {
  heading: 'H',
  bold: 'B',
  italic: 'I',
  bullets: <BulletListIcon />,
  numbers: <NumberedListIcon />,
  link: 'Link',
};

/**
 * A policy's draft: its title, description, address and text, saved as
 * it's typed, like the page editor. The text is the rich text format the
 * policy page reads; the buttons above it type its marks. "Publish this
 * version" asks for an optional note, then saves and freezes the draft as
 * the next version. Without script, Save draft and the dialog's own form
 * still work.
 */
export function PolicyEditor({
  workspaceId,
  policyId,
  draft,
  savedAt,
  next,
  address,
  live = false,
}: {
  workspaceId: string;
  policyId: string;
  draft: PolicyFields;
  /**
   * The draft's saved time when the page was drawn. Each save sends the
   * newest it knows, so a draft someone else saved meanwhile is never
   * quietly overwritten (#437).
   */
  savedAt: string;
  /** The number publishing gives it. */
  next: number;
  /** The page's address, before the policy's own. */
  address: string;
  /**
   * Whether the page is live, so publishing can offer "Put it on my live
   * page now" beside waiting for the next page publish.
   */
  live?: boolean;
}) {
  const [state, action, pending] = useActionState(savePolicy, {});
  const [changed, setChanged] = useState(false);
  // The newest saved time this editor knows: a save's answer moves it on,
  // and an answer without one (a field to fix, a refusal) leaves it.
  const [seen, setSeen] = useState(savedAt);
  if (state.savedAt && state.savedAt !== seen) setSeen(state.savedAt);
  const form = useRef<HTMLFormElement>(null);
  const save = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const publish = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = useId();

  useEffect(() => () => clearTimeout(timer.current), []);

  const edited = () => {
    setChanged(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      form.current?.requestSubmit(save.current);
    }, SAVE_AFTER_MS);
  };

  const submitted = (event: FormEvent<HTMLFormElement>) => {
    clearTimeout(timer.current);
    const { submitter } = event.nativeEvent as SubmitEvent;
    // The dialog's button publishes; any other submit only saves.
    if (submitter !== save.current) publish.current?.close();
    setChanged(false);
    // React empties a form's fields back to where they started after its
    // action, which would undo every autosave and anything typed while it
    // ran. Sending it from here keeps the text; without script the form's
    // own action still saves.
    event.preventDefault();
    const fields = new FormData(event.currentTarget, submitter);
    startTransition(() => action(fields));
  };

  const format = (kind: Format) => {
    const box = body.current;
    if (!box) return;
    const next = applyFormat(
      kind,
      box.value,
      box.selectionStart,
      box.selectionEnd
    );
    box.focus();
    box.value = next.value;
    box.setSelectionRange(next.start, next.end);
    edited();
  };

  const error = (name: keyof PolicyFields) => state.errors?.[name];
  const described = (name: keyof PolicyFields, help?: string) =>
    [help, error(name) ? `${id}-${name}-error` : null]
      .filter(Boolean)
      .join(' ') || undefined;
  const problem = (name: keyof PolicyFields) =>
    error(name) ? (
      <p
        id={`${id}-${name}-error`}
        data-policy-error={name}
        className="text-lv-danger text-app-small m-0 font-semibold"
      >
        {error(name)}
      </p>
    ) : null;

  return (
    <form
      ref={form}
      action={action}
      onInput={edited}
      onSubmit={submitted}
      noValidate
      aria-label="Your policy"
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="policyId" value={policyId} />
      <input type="hidden" name="savedAt" value={seen} />

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-title`} className="font-semibold">
          Title
        </label>
        <input
          id={`${id}-title`}
          name="title"
          required
          maxLength={MAX_POLICY_TITLE}
          autoComplete="off"
          defaultValue={draft.title}
          aria-invalid={error('title') ? true : undefined}
          aria-describedby={described('title')}
          className={control}
        />
        {problem('title')}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-description`} className="font-semibold">
          Description
        </label>
        <input
          id={`${id}-description`}
          name="description"
          maxLength={MAX_POLICY_DESCRIPTION}
          autoComplete="off"
          defaultValue={draft.description}
          aria-invalid={error('description') ? true : undefined}
          aria-describedby={described('description', `${id}-description-help`)}
          className={control}
        />
        <p
          id={`${id}-description-help`}
          className="text-lv-text-2 text-app-small m-0"
        >
          A line under the title, saying what the policy is about.
        </p>
        {problem('description')}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-slug`} className="font-semibold">
          Address
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-2">
          <span className="text-lv-text-2 break-all" aria-hidden="true">
            {address}/
          </span>
          <input
            id={`${id}-slug`}
            name="slug"
            required
            maxLength={MAX_POLICY_SLUG}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            defaultValue={draft.slug}
            aria-invalid={error('slug') ? true : undefined}
            aria-describedby={described('slug', `${id}-slug-help`)}
            className={`${control} min-w-40 flex-1`}
          />
        </div>
        <p id={`${id}-slug-help`} className="text-lv-text-2 text-app-small m-0">
          After {address}/. Small letters, numbers and dashes.
        </p>
        {problem('slug')}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor={`${id}-body`} className="font-semibold">
          Text
        </label>
        <div
          role="toolbar"
          aria-label="Format the text"
          aria-controls={`${id}-body`}
          className="flex flex-wrap gap-1"
        >
          {FORMATS.map((kind) => (
            <Tip key={kind}>
              <button
                type="button"
                aria-label={FORMAT_LABELS[kind]}
                data-format={kind}
                onClick={() => format(kind)}
                className={buttonClasses('outline', 'min-w-11 px-3')}
              >
                <span
                  aria-hidden="true"
                  className={
                    kind === 'bold'
                      ? 'font-black'
                      : kind === 'italic'
                        ? 'italic'
                        : undefined
                  }
                >
                  {FORMAT_FACES[kind]}
                </span>
              </button>
            </Tip>
          ))}
        </div>
        <textarea
          ref={body}
          id={`${id}-body`}
          name="body"
          rows={18}
          maxLength={MAX_POLICY_TEXT}
          defaultValue={draft.body}
          aria-invalid={error('body') ? true : undefined}
          aria-describedby={described('body', `${id}-body-help`)}
          className={`${control} py-2 font-mono leading-relaxed`}
        />
        <p id={`${id}-body-help`} className="text-lv-text-2 text-app-small m-0">
          Start a line with ## for a heading and - for a list. Put words between
          ** for bold and * for italic.
        </p>
        {problem('body')}
      </div>

      <p
        role="status"
        className="text-lv-text-2 m-0 font-semibold empty:hidden"
      >
        {pending ? 'Saving…' : changed ? '' : state.said}
      </p>
      {state.failed && !pending ? (
        <p role="alert" className="text-lv-danger m-0 font-semibold">
          {state.failed}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => publish.current?.showModal()}
          className={buttonClasses('primary')}
        >
          Publish this version
        </button>
        <button
          ref={save}
          type="submit"
          name="intent"
          value="save"
          aria-busy={pending}
          disabled={pending}
          className={buttonClasses('outline')}
        >
          Save draft
        </button>
      </div>

      <dialog
        ref={publish}
        aria-labelledby={`${id}-publish-title`}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        className={dialogClasses()}
      >
        <div className="flex flex-col gap-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <h2 id={`${id}-publish-title`} className={dialogTitle}>
            Publish version {next}?
          </h2>
          <p className="m-0">
            It can’t be changed after this. To change it later, you start a new
            version.{' '}
            {live
              ? 'Put it on your live page now, with nothing else changed, or let it go out with your next page publish.'
              : 'Visitors see it once your page is published with it.'}
          </p>
          <div className="flex flex-col gap-2">
            <label htmlFor={`${id}-note`} className="font-semibold">
              What changed (optional)
            </label>
            <input
              id={`${id}-note`}
              name="note"
              maxLength={MAX_POLICY_NOTE}
              autoComplete="off"
              placeholder="Added EU visitors"
              className={control}
            />
          </div>
          {/* The main button stays first, so Enter in the note still
              does it; the row reverses so it shows last, on the right,
              like every dialog's (app#841). */}
          <div className="mt-2 flex flex-col gap-2 sm:flex-row-reverse [&>*]:max-sm:w-full">
            {live ? (
              <>
                <button
                  type="submit"
                  name="intent"
                  value="publish-now"
                  aria-busy={pending}
                  disabled={pending}
                  className={buttonClasses('primary')}
                >
                  Put it on my live page now
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="publish"
                  aria-busy={pending}
                  disabled={pending}
                  className={buttonClasses('outline')}
                >
                  Wait for my next page publish
                </button>
              </>
            ) : (
              <button
                type="submit"
                name="intent"
                value="publish"
                aria-busy={pending}
                disabled={pending}
                className={buttonClasses('primary')}
              >
                {pending ? 'Publishing…' : `Publish version ${next}`}
              </button>
            )}
            <button
              type="button"
              onClick={() => publish.current?.close()}
              className={buttonClasses('secondary')}
            >
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </form>
  );
}
