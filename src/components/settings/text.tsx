'use client';

import { isSafeHref } from '@levuche/ui';
import { useContext, useId, useState } from 'react';
import { unsetShows } from '@/lib/blocks';
import { cleanLink } from '@/lib/clean-link';
import {
  CONTACT_ERRORS,
  contactKind,
  fitsContact,
  showsCount,
  textLimit,
} from '@/lib/field-limits';
import {
  contactAdvice,
  contactLink,
  fullLink,
  linkLogin,
} from '@/lib/full-link';
import { PagePicker, useOwnPages } from './own-pages';
import {
  FieldRow,
  LengthCount,
  asText,
  control,
  describedBy,
  describedByAll,
  fallbackOf,
  FieldRule,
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
 * the box's limit (#261). So does a link or number the section can't use
 * (a channel in a video section, a number a message can't go to:
 * FieldRule, #249).
 *
 * A link visitors follow can be picked from the site's own pages, and one
 * to a page the site hasn't got says so (#22, own-pages.tsx).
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
  // A setting the section fills itself, such as a membership card's
  // "month", shows those words until it's typed in or cleared (B1).
  const typed = asText(value ?? fallbackOf(field) ?? unsetShows(field));
  const isLink = field.type === 'link';
  const kind = contactKind(field);
  const limit = textLimit(field) ?? 300;
  const done = left && typed.trim() !== '';
  const brokenLink =
    isLink && done && (!isSafeHref(typed) || linkLogin(typed) !== '');
  const brokenContact =
    kind !== undefined && done && !fitsContact(kind, typed.trim());
  const wrong =
    left && !brokenLink && !brokenContact ? rule(path, typed) : null;
  const broken = brokenLink || brokenContact || Boolean(wrong);
  const own = useOwnPages(isLink ? field.name : '', typed);
  // Said at once for a link that's there, and once the box is left for one
  // being typed.
  const [typing, setTyping] = useState(false);
  const gone = !typing && !broken ? own.gone : null;
  const ids = partIds(id);
  const counted = showsCount(typed.length, limit);
  return (
    <FieldRow
      id={id}
      field={field}
      labelFor={id}
      after={
        <>
          <PagePicker
            pages={own.pages}
            path={own.path}
            disabled={disabled}
            onPick={(href) => {
              setLeft(false);
              setTyping(false);
              onChange(href);
            }}
          />
          {gone ? (
            <p
              id={ids.error}
              data-page-gone
              className="text-lv-danger text-app-small m-0 font-semibold"
            >
              {gone}
            </p>
          ) : null}
          {broken ? (
            <p
              id={ids.error}
              className="text-lv-danger text-app-small m-0 font-semibold"
            >
              {brokenLink
                ? (contactAdvice(typed) ??
                  'That isn’t a full link. Start it with https://, or use mailto:, tel: or a path such as /about.')
                : kind && brokenContact
                  ? CONTACT_ERRORS[kind]
                  : wrong}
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
        // Words in Arabic or Hebrew type right to left (ui#471); links,
        // addresses and numbers stay left to right.
        dir={field.type === 'text' && !kind ? 'auto' : undefined}
        placeholder={PLACEHOLDERS[field.type]}
        className={control}
        value={typed}
        disabled={disabled}
        aria-describedby={describedByAll(
          broken || gone ? ids.error : describedBy(id, field),
          counted && ids.count
        )}
        aria-invalid={broken || undefined}
        maxLength={limit}
        onChange={(e) => {
          setLeft(false);
          setTyping(true);
          onChange(e.target.value);
        }}
        onBlur={(e) => {
          setLeft(true);
          setTyping(false);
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
