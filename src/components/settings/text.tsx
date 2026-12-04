'use client';

import { isSafeHref } from '@levuche/ui';
import { useContext, useId, useState } from 'react';
import { fullLink } from '@/lib/full-link';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
  FieldRule,
  partIds,
  type ControlProps,
} from './parts';

const PLACEHOLDERS: Partial<Record<string, string>> = {
  link: 'https://…',
};

/**
 * Words on one line or a link: a box beside its label. A
 * link is completed to https:// when the box is left ("example.com/cakes"),
 * and one that still isn't a link says so under its row, not only in the
 * list of what's left to finish. So does a link or number the section
 * can't use (a channel in a video section, a number a message can't go
 * to: FieldRule, #249).
 */
export function TextControl({
  field,
  value,
  onChange,
  disabled,
  path,
}: ControlProps) {
  const id = useId();
  const rule = useContext(FieldRule);
  const [left, setLeft] = useState(false);
  const typed = asText(value ?? fallbackOf(field));
  const isLink = field.type === 'link';
  const brokenLink =
    isLink && left && typed.trim() !== '' && !isSafeHref(typed);
  const wrong = left && !brokenLink ? rule(path, typed) : null;
  const error = partIds(id).error;
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        brokenLink || wrong ? (
          <p id={error} className="text-lv-danger text-small m-0 font-semibold">
            {wrong ??
              'That isn’t a full link. Start it with https://, or use mailto:, tel: or a path such as /about.'}
          </p>
        ) : null
      }
    >
      <input
        id={id}
        type="text"
        inputMode={field.type === 'text' ? undefined : 'url'}
        autoComplete="off"
        spellCheck={field.type === 'text'}
        placeholder={PLACEHOLDERS[field.type]}
        className={control}
        value={typed}
        disabled={disabled}
        aria-describedby={brokenLink || wrong ? error : describedBy(id, field)}
        aria-invalid={Boolean(brokenLink || wrong) || undefined}
        maxLength={field.type === 'text' ? 300 : 2000}
        onChange={(e) => {
          setLeft(false);
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          setLeft(true);
          if (!isLink) return;
          // "example.com/cakes" becomes https://example.com/cakes.
          const full = fullLink(e.target.value);
          if (full !== e.target.value) onChange(full);
        }}
      />
    </FieldRow>
  );
}
