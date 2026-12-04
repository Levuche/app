'use client';

import { isSafeHref } from '@levuche/ui';
import { useId, useState } from 'react';
import {
  CONTACT_ERRORS,
  contactKind,
  fitsContact,
  showsCount,
  textLimit,
} from '@/lib/field-limits';
import { fullLink } from '@/lib/full-link';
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

const PLACEHOLDERS: Partial<Record<string, string>> = {
  link: 'https://…',
};

/** What a phone keyboard shows for each kind of contact (#261). */
const INPUT_MODES = { email: 'email', phone: 'tel' } as const;

/**
 * Words on one line or a link: a box beside its label. A
 * link is completed to https:// when the box is left ("example.com/cakes"),
 * and one that still isn't a link says so under its row, not only in the
 * list of what's left to finish. An email or phone setting (contactKind)
 * is checked the same way with ui's checkers, and the count shows near
 * the box's limit (#261).
 */
export function TextControl({
  field,
  value,
  onChange,
  disabled,
}: ControlProps) {
  const id = useId();
  const [left, setLeft] = useState(false);
  const typed = asText(value ?? fallbackOf(field));
  const isLink = field.type === 'link';
  const kind = contactKind(field);
  const limit = textLimit(field) ?? 300;
  const done = left && typed.trim() !== '';
  const brokenLink = isLink && done && !isSafeHref(typed);
  const brokenContact =
    kind !== undefined && done && !fitsContact(kind, typed.trim());
  const broken = brokenLink || brokenContact;
  const ids = partIds(id);
  const counted = showsCount(typed.length, limit);
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        <>
          {broken ? (
            <p
              id={ids.error}
              className="text-lv-danger text-small m-0 font-semibold"
            >
              {brokenLink
                ? 'That isn’t a full link. Start it with https://, or use mailto:, tel: or a path such as /about.'
                : kind
                  ? CONTACT_ERRORS[kind]
                  : null}
            </p>
          ) : null}
          <LengthCount id={id} length={typed.length} limit={limit} />
        </>
      }
    >
      <input
        id={id}
        type="text"
        inputMode={kind ? INPUT_MODES[kind] : isLink ? 'url' : undefined}
        autoComplete="off"
        spellCheck={field.type === 'text' && !kind}
        placeholder={PLACEHOLDERS[field.type]}
        className={control}
        value={typed}
        disabled={disabled}
        aria-describedby={describedByAll(
          broken ? ids.error : describedBy(id, field),
          counted && ids.count
        )}
        aria-invalid={broken || undefined}
        maxLength={limit}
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
