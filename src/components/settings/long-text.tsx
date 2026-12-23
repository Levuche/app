'use client';

import { customStyleIssues, type CustomStyleScope } from '@levuche/ui';
import { useEffect, useId, useRef, useState } from 'react';
import { onDemand } from '@/components/on-demand';
import { buttonClasses } from '@/lib/button';
import {
  cssScope,
  lineRange,
  pastedText,
  styleTooLong,
} from '@/lib/custom-style';
import { showsCount, textLimit } from '@/lib/field-limits';
import {
  FieldRow,
  LengthCount,
  asText,
  control,
  describedBy,
  describedByAll,
  fallbackOf,
  partIds,
  type ControlProps,
} from './parts';
import { useStylePreview } from './style-preview';

/** How long typing pauses before custom style is checked again (#729). */
export const STYLE_CHECK_PAUSE = 400;

/**
 * The rich text editor, with Tiptap in it (141 KB zipped): only for the few
 * sections with a rich field. The editor loads it once it's idle
 * (section-settings.tsx), so it's there before it's needed.
 */
export const RichText = onDemand(
  () => import('./rich-text').then((module) => module.RichTextControl),
  RichTextWaiting
);

/** The rich field's row at about its size, while its editor loads. */
function RichTextWaiting({ field }: ControlProps) {
  const id = useId();
  return (
    <FieldRow id={id} field={field} layout="stacked">
      <p
        role="status"
        className="border-lv-line rounded-app-md text-lv-text-2 text-app-small m-0 grid min-h-36 place-items-center border"
      >
        Loading the text box…
      </p>
    </FieldRow>
  );
}

/**
 * Words on several lines: the label above a box that starts two lines tall
 * and grows with its words (field-sizing), up to about eight lines. The
 * count shows near the box's limit (#261).
 *
 * Custom style (C19, cssScope) has its own box: CustomStyleControl.
 */
export function LongTextControl(props: ControlProps) {
  const scope = cssScope(props.field);
  if (scope) return <CustomStyleControl {...props} scope={scope} />;
  // A field drawn as rich text gets the rich text editor (app#1151).
  if (props.field.type === 'longText' && props.field.rich)
    return <RichText {...props} />;
  return <PlainLongText {...props} />;
}

function PlainLongText({ field, value, onChange, disabled }: ControlProps) {
  const id = useId();
  const typed = asText(value ?? fallbackOf(field));
  const limit = textLimit(field) ?? 5000;
  const ids = partIds(id);
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      layout="stacked"
      after={<LengthCount id={id} length={typed.length} limit={limit} />}
    >
      <textarea
        id={id}
        rows={2}
        className={`${control} field-sizing-content max-h-64 min-h-20 py-2`}
        // Each paragraph of Arabic or Hebrew reads right to left (ui#471).
        dir="auto"
        value={typed}
        disabled={disabled}
        aria-describedby={describedByAll(
          describedBy(id, field),
          showsCount(typed.length, limit) && ids.count
        )}
        maxLength={limit}
        onChange={(e) => onChange(e.target.value)}
      />
    </FieldRow>
  );
}

/**
 * Custom style (C19): CSS, in a code font with no spelling or capitals.
 *
 * What's typed stays in the box until Apply (#729). It's checked a moment
 * after typing pauses, and every problem ui would refuse is listed with
 * its line; pressing a line selects it in the box. While the typed style
 * differs from the applied one, the editor's preview shows it, and Cancel
 * puts back the applied style. Apply keeps a style with problems out of
 * the draft and says what's left to fix, so the draft, the server's checks
 * at Publish and AI agents' tools all refuse the same things, with ui's
 * own messages.
 *
 * Its count always shows, and a paste that would run past the limit is
 * kept out whole with ui's sentence saying how far over it is (#728),
 * never cut short by the box's maxLength.
 */
function CustomStyleControl({
  field,
  value,
  onChange,
  disabled,
  scope,
}: ControlProps & { scope: CustomStyleScope }) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const applied = asText(value ?? fallbackOf(field));
  // What's typed and not applied yet; null while the box shows the
  // applied style.
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft ?? applied;
  const changed = draft !== null && draft !== applied;
  // The words last checked: the typed ones, once typing pauses.
  const [checked, setChecked] = useState(typed);
  useEffect(() => {
    if (checked === typed) return;
    const pause = setTimeout(() => setChecked(typed), STYLE_CHECK_PAUSE);
    return () => clearTimeout(pause);
  }, [checked, typed]);
  // A paste kept out for being too long: what to say, until the next edit.
  const [refused, setRefused] = useState<string | null>(null);
  // Apply was pressed with problems left: say so, until the next edit.
  const [held, setHeld] = useState(false);
  const limit = textLimit(field) ?? 5000;
  const issues =
    checked.trim() && checked.length <= limit
      ? customStyleIssues(checked, scope)
      : [];

  // The editor's preview shows the typed style while it isn't applied, and
  // the applied one again once it is, it's cancelled or the box closes.
  const show = useStylePreview();
  const showing = useRef(show);
  useEffect(() => {
    showing.current = show;
  }, [show]);
  // The words last checked, so the preview changes once typing pauses.
  const tried = changed && checked !== applied ? checked : null;
  useEffect(() => {
    showing.current?.(tried);
  }, [tried]);
  useEffect(() => () => showing.current?.(null), []);

  const ids = partIds(id);
  const listId = `${id}-problems`;
  const stillTyping = checked !== typed;

  const goToLine = (line: number) => {
    const el = box.current;
    if (!el) return;
    const [start, end] = lineRange(el.value, line);
    el.focus();
    el.setSelectionRange(start, end);
    const height = parseFloat(getComputedStyle(el).lineHeight) || 20;
    el.scrollTop = Math.max(0, (line - 2) * height);
  };

  const apply = () => {
    const now = typed.trim() ? customStyleIssues(typed, scope) : [];
    setChecked(typed);
    if (now.length) {
      setHeld(true);
      return;
    }
    setHeld(false);
    onChange(typed);
    setDraft(null);
  };

  const cancel = () => {
    setDraft(null);
    setChecked(applied);
    setRefused(null);
    setHeld(false);
    box.current?.focus();
  };

  // Said to screen readers when the count changes after a pause in typing,
  // never for a style that's only been opened.
  const spoken =
    draft === null || stillTyping
      ? ''
      : issues.length === 0
        ? 'No problems in this style.'
        : issues.length === 1
          ? 'One thing to change in this style.'
          : `${issues.length} things to change in this style.`;

  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      layout="stacked"
      after={
        <>
          {refused ? (
            <p
              id={ids.error}
              role="alert"
              className="text-lv-danger text-app-small m-0 font-semibold"
              data-style-too-long
            >
              {refused} Nothing was pasted.
            </p>
          ) : issues.length ? (
            <div
              id={ids.error}
              className="text-lv-danger text-app-small m-0 font-semibold"
              data-style-issues
            >
              <p className="m-0" id={listId}>
                {issues.length === 1
                  ? 'One thing to change before this shows:'
                  : `${issues.length} things to change before this shows:`}
              </p>
              <ul
                aria-labelledby={listId}
                className="m-0 max-h-48 overflow-y-auto ps-5"
              >
                {issues.map((issue, i) => (
                  <li key={i} data-style-issue={issue.line}>
                    <button
                      type="button"
                      className="text-lv-danger cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold underline underline-offset-2"
                      onClick={() => goToLine(issue.line)}
                      aria-label={`Line ${issue.line}, select it in the box`}
                    >
                      Line {issue.line}
                    </button>
                    : {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p
            className="sr-only"
            role="status"
            aria-live="polite"
            data-style-count
          >
            {spoken}
          </p>
          {changed ? (
            <div className="flex flex-wrap items-center gap-2" data-style-draft>
              <button
                type="button"
                className={buttonClasses('primary')}
                disabled={disabled}
                onClick={apply}
              >
                Apply
              </button>
              <button
                type="button"
                className={buttonClasses('outline')}
                disabled={disabled}
                onClick={cancel}
              >
                Cancel
              </button>
              <p className="text-app-small text-lv-text-2 m-0">
                {show
                  ? 'Shown in the preview, not applied yet.'
                  : 'Not applied yet.'}
              </p>
            </div>
          ) : null}
          {held && issues.length ? (
            <p
              role="alert"
              className="text-lv-danger text-app-small m-0 font-semibold"
              data-style-held
            >
              {issues.length === 1
                ? 'Fix the line above to apply this style.'
                : `Fix the ${issues.length} lines above to apply this style.`}
            </p>
          ) : null}
          <LengthCount id={id} length={typed.length} limit={limit} always />
        </>
      }
    >
      <textarea
        ref={box}
        id={id}
        rows={4}
        className={`${control} text-app-small field-sizing-content max-h-64 min-h-20 py-2 font-mono`}
        value={typed}
        disabled={disabled}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-describedby={describedByAll(
          issues.length || refused ? ids.error : describedBy(id, field),
          ids.count
        )}
        aria-invalid={issues.length || refused ? true : undefined}
        maxLength={limit}
        onPaste={(e) => {
          const el = e.currentTarget;
          const next = pastedText(
            el.value,
            el.selectionStart,
            el.selectionEnd,
            e.clipboardData.getData('text/plain')
          );
          const over = styleTooLong(next, scope, limit);
          if (!over) return;
          // Keep what was there: the browser would cut the paste at
          // maxLength and say nothing.
          e.preventDefault();
          setRefused(over);
        }}
        onChange={(e) => {
          setRefused(null);
          setHeld(false);
          setDraft(e.target.value);
        }}
        onBlur={() => setChecked(typed)}
      />
    </FieldRow>
  );
}
