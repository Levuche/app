'use client';

import { isSafeHref } from '@levuche/ui';
import { useId, useState } from 'react';
import { cleanLink } from '@/lib/clean-link';
import {
  contactAdvice,
  contactLink,
  fullLink,
  linkLogin,
} from '@/lib/full-link';
import {
  FieldRow,
  asText,
  control,
  describedBy,
  fallbackOf,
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
 * list of what's left to finish.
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
  const brokenLink =
    isLink &&
    left &&
    typed.trim() !== '' &&
    (!isSafeHref(typed) || linkLogin(typed) !== '');
  const error = partIds(id).error;
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        brokenLink ? (
          <p id={error} className="text-lv-danger text-small m-0 font-semibold">
            {contactAdvice(typed) ??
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
        aria-describedby={brokenLink ? error : describedBy(id, field)}
        aria-invalid={brokenLink || undefined}
        maxLength={field.type === 'text' ? 300 : 2000}
        onChange={(e) => {
          setLeft(false);
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          setLeft(true);
          if (!isLink) return;
          // "example.com/cakes" becomes https://example.com/cakes, an
          // email address mailto: and a phone number tel: (#286), without
          // the parts an app adds to say who shared it (#290).
          const full = cleanLink(fullLink(contactLink(e.target.value)));
          if (full !== e.target.value) onChange(full);
        }}
      />
    </FieldRow>
  );
}
