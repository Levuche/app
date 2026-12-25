'use client';

import { useActionState, useEffect, useId } from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { CopyAddress } from '@/components/copy-address';
import { WhenLiveNote } from '@/components/when-live';
import { useTrackEvent } from '@/hooks/use-track-event';
import { buttonClasses } from '@/lib/button';
import {
  clicksText,
  LINK_TAG_LABELS,
  LINK_TAGS,
  MAX_LINK_NAME,
  MAX_LINK_TAG,
  type ShortLinkFields,
} from '@/lib/short-links';
import {
  addShortLink,
  changeShortLink,
  type ShortLinkState,
} from './short-link-actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text aria-invalid:border-lv-danger w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';

/** A short link as Settings shows it, with its QR code drawn. */
export interface ShownShortLink extends ShortLinkFields {
  id: string;
  clicks: number;
  /** Its full address, https and all. */
  address: string;
  /** Its QR code, as an SVG data address to show and save. */
  qr: string;
  /** When it was last changed, as its save's `seen` (#437). */
  updatedAt: string;
}

/** One box of a short link's form, with its hint and what to fix. */
function Field({
  id,
  name,
  label,
  hint,
  value,
  error,
  type = 'text',
  max,
}: {
  id: string;
  name: keyof ShortLinkFields;
  label: string;
  hint?: string;
  value: string;
  error?: string;
  type?: 'text' | 'url';
  max: number;
}) {
  const box = `${id}-${name}`;
  const described = [hint ? `${box}-hint` : '', error ? `${box}-error` : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={box} className="font-semibold">
        {label}
      </label>
      {hint ? (
        <p id={`${box}-hint`} className="text-lv-text-2 text-app-small m-0">
          {hint}
        </p>
      ) : null}
      <input
        id={box}
        name={name}
        type={type}
        inputMode={type === 'url' ? 'url' : undefined}
        placeholder={type === 'url' ? 'https://' : undefined}
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        maxLength={max}
        defaultValue={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={field}
      />
      {error ? (
        <p
          id={`${box}-error`}
          data-short-link-error={name}
          className="text-lv-danger text-app-small m-0 font-semibold"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Where the link goes, and the tags it adds there. */
function TargetFields({ id, state }: { id: string; state: ShortLinkState }) {
  return (
    <>
      <Field
        id={id}
        name="target"
        label="Goes to"
        hint="A full address, such as your shop or a video."
        type="url"
        max={2000}
        value={state.values.target}
        error={state.errors?.target}
      />
      <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
        <legend className="mb-2 p-0 font-semibold">
          Tracking tags, if you want them
        </legend>
        <p className="text-lv-text-2 text-app-small m-0">
          Added to the address as utm_source, utm_medium and utm_campaign, so
          the site it goes to can tell where visitors came from.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {LINK_TAGS.map((tag) => (
            <Field
              key={tag}
              id={id}
              name={tag}
              label={LINK_TAG_LABELS[tag].label}
              hint={`Such as ${LINK_TAG_LABELS[tag].example}`}
              max={MAX_LINK_TAG}
              value={state.values[tag]}
              error={state.errors?.[tag]}
            />
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** What a save did: said, or why it didn't, in red. */
function Outcome({
  state,
  pending,
}: {
  state: ShortLinkState;
  pending: boolean;
}) {
  return (
    <>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {pending ? '' : state.said}
      </p>
      {state.failed && !pending ? (
        <p role="alert" className="text-lv-danger m-0 font-semibold">
          {state.failed}
        </p>
      ) : null}
    </>
  );
}

/** One short link: its address, clicks, QR code, and a way to change it. */
function LinkRow({
  workspaceId,
  link,
  editable,
}: {
  workspaceId: string;
  link: ShownShortLink;
  editable: boolean;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(changeShortLink, {
    values: link,
  });
  const seen = useSeen(link.updatedAt, state.seen);
  const bare = link.address.replace(/^https:\/\//, '');
  // Its tracking tags, seen without opening the form (#1502).
  const tags = LINK_TAGS.filter((tag) => link[tag]).map(
    (tag) => `${LINK_TAG_LABELS[tag].label.toLowerCase()} ${link[tag]}`
  );
  return (
    <li
      data-short-link={link.name}
      className="border-lv-line rounded-app-md flex flex-col gap-3 border p-3"
    >
      <div className="flex flex-wrap items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={link.qr}
          alt=""
          width={72}
          height={72}
          className="border-lv-line rounded-app-md size-18 shrink-0 border bg-white"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="font-semibold break-all">{bare}</span>
          <span className="text-lv-text-2 text-app-small break-all">
            Goes to {link.target}
          </span>
          {tags.length ? (
            <span
              data-link-tags
              className="text-lv-text-2 text-app-small [overflow-wrap:anywhere]"
            >
              Adds {tags.join(', ')}
            </span>
          ) : null}
          <span className="text-app-small" data-clicks>
            {clicksText(link.clicks)}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <CopyAddress address={bare} url={link.address} compact />
        <a
          href={link.qr}
          download={`${link.name}-qr-code.svg`}
          className={buttonClasses('outline')}
        >
          Download QR code
        </a>
      </div>
      {editable ? (
        <details className="group">
          <summary className="text-lv-link min-h-11 cursor-pointer content-center font-semibold">
            Change where it goes
          </summary>
          <form
            action={action}
            noValidate
            aria-label={`Change /go/${link.name}`}
            className="flex flex-col gap-4 pt-3"
          >
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="linkId" value={link.id} />
            <SeenField value={seen} />
            <TargetFields id={id} state={state} />
            <Outcome state={state} pending={pending} />
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                name="intent"
                value="save"
                disabled={pending}
                aria-busy={pending || undefined}
                className={buttonClasses('primary')}
              >
                Save
              </button>
              <button
                type="submit"
                name="intent"
                value="remove"
                disabled={pending}
                className={buttonClasses('danger')}
              >
                Remove this link
              </button>
            </div>
          </form>
        </details>
      ) : null}
    </li>
  );
}

/**
 * Short links under the page's own address (#30), in Settings: each with
 * its clicks, a QR code to save, and a way to change where it goes; then a
 * form to make one. Viewers see the links with nothing to change.
 */
export function ShortLinks({
  workspaceId,
  editable,
  address,
  live,
  links,
}: {
  workspaceId: string;
  editable: boolean;
  /** The page's address, such as maya.levuche.page. */
  address: string;
  live: boolean;
  links: ShownShortLink[];
}) {
  const id = useId();
  const [state, action, pending] = useActionState(addShortLink, {
    values: { name: '', target: '', source: '', medium: '', campaign: '' },
  });
  const send = useTrackEvent();
  useEffect(() => {
    // Only a link that was made comes back with a line to say (#166).
    if (state.said) send('short_link_created');
  }, [state, send]);

  return (
    <div className="flex flex-col gap-4">
      <p className="m-0">
        Short, easy addresses under your own link, for your bio, videos and
        print. Visitors go straight on to where each one points, and every visit
        is counted.
      </p>
      <WhenLiveNote when="now" />
      {!live ? (
        <p className="m-0 font-semibold" data-short-links-not-live>
          Your short links work once your page is live.
        </p>
      ) : null}
      {links.length ? (
        <ul data-short-links className="m-0 flex list-none flex-col gap-3 p-0">
          {links.map((link) => (
            <LinkRow
              key={link.id}
              workspaceId={workspaceId}
              link={link}
              editable={editable}
            />
          ))}
        </ul>
      ) : null}
      {editable ? (
        <form
          action={action}
          noValidate
          aria-label="New short link"
          className="flex flex-col gap-4"
        >
          <h3 className="text-app-body m-0 font-semibold">New short link</h3>
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <Field
            id={id}
            name="name"
            label="Name"
            hint={`Your link will be ${address}/go/ and this name. Small letters, numbers and dashes.`}
            max={MAX_LINK_NAME}
            value={state.values.name}
            error={state.errors?.name}
          />
          <TargetFields id={id} state={state} />
          <Outcome state={state} pending={pending} />
          <button
            type="submit"
            disabled={pending}
            aria-busy={pending || undefined}
            className={buttonClasses('primary', 'self-start')}
          >
            {pending ? 'Making…' : 'Make short link'}
          </button>
        </form>
      ) : links.length ? null : (
        <p className="m-0">This page has no short links yet.</p>
      )}
    </div>
  );
}
