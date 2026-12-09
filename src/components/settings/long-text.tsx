'use client';

import { customStyleIssues } from '@levuche/ui';
import { useId, useState } from 'react';
import { cssScope, pastedText, styleTooLong } from '@/lib/custom-style';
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

/** The most lines of custom style's problems shown under its box. */
const SHOWN_ISSUES = 3;

/**
 * Words on several lines: the label above a box that starts two lines tall
 * and grows with its words (field-sizing), up to about eight lines. The
 * count shows near the box's limit (#261).
 *
 * Custom style (C19, cssScope) is CSS: a code font, no spelling or
 * capitals, and once the box is left, what ui would refuse, line by line.
 * Nothing of it reaches the page until there's nothing left to change. Its
 * count always shows, and a paste that would run past the limit is kept
 * out whole with ui's sentence saying how far over it is (#728), never cut
 * short by the box's maxLength.
 */
export function LongTextControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const [left, setLeft] = useState(false);
  // A paste kept out for being too long: what to say, until the next edit.
  const [refused, setRefused] = useState<string | null>(null);
  const typed = asText(value ?? fallbackOf(field));
  const limit = textLimit(field) ?? 5000;
  const scope = cssScope(field);
  const issues =
    scope && left && typed.trim() && typed.length <= limit
      ? customStyleIssues(typed, scope)
      : [];
  const ids = partIds(id);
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
              className="text-lv-danger text-small m-0 font-semibold"
              data-style-too-long
            >
              {refused} Nothing was pasted.
            </p>
          ) : issues.length ? (
            <div
              id={ids.error}
              className="text-lv-danger text-small m-0 font-semibold"
              data-style-issues
            >
              <p className="m-0">
                {issues.length === 1
                  ? 'One thing to change before this shows:'
                  : `${issues.length} things to change before this shows:`}
              </p>
              <ul className="m-0 ps-5">
                {issues.slice(0, SHOWN_ISSUES).map((issue, i) => (
                  <li key={i}>
                    Line {issue.line}: {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <LengthCount
            id={id}
            length={typed.length}
            limit={limit}
            always={Boolean(scope)}
          />
        </>
      }
    >
      <textarea
        id={id}
        rows={scope ? 4 : 2}
        className={`${control} field-sizing-content max-h-64 min-h-20 py-2 ${scope ? 'text-small font-mono' : ''}`}
        value={typed}
        disabled={disabled}
        spellCheck={scope ? false : undefined}
        autoCapitalize={scope ? 'off' : undefined}
        autoCorrect={scope ? 'off' : undefined}
        aria-describedby={describedByAll(
          issues.length || refused ? ids.error : describedBy(id, field),
          (scope || showsCount(typed.length, limit)) && ids.count
        )}
        aria-invalid={issues.length || refused ? true : undefined}
        maxLength={limit}
        onPaste={(e) => {
          if (!scope) return;
          const box = e.currentTarget;
          const next = pastedText(
            box.value,
            box.selectionStart,
            box.selectionEnd,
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
          setLeft(false);
          setRefused(null);
          onChange(e.target.value);
        }}
        onBlur={() => setLeft(true)}
      />
    </FieldRow>
  );
}
