'use client';

import Link from 'next/link';
import { useActionState, useId, type ReactNode } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  type CustomLink,
  type LegalKind,
  MAX_CUSTOM_TITLE,
  MAX_LEGAL_HREF,
} from '@/lib/legal';
import { POLICY_SUGGESTIONS } from '@/lib/policies';
import { policyChoice, type PolicyChoiceState } from './policy-actions';

const field =
  'min-h-app-control border-lv-line-strong bg-lv-surface text-lv-text aria-invalid:border-lv-danger w-full rounded-app-md border px-3 text-base focus-visible:border-lv-primary sm:text-app-body';
const card =
  'border-lv-line bg-lv-surface rounded-app-md flex min-w-0 flex-col gap-3 border p-4';
const link =
  'text-lv-link font-semibold break-words underline-offset-4 hover:underline';

/** A policy written in Levuche, as its card shows it. */
export interface WrittenCard {
  id: string;
  title: string;
  /** Its address on the page, such as maya.levuche.page/privacy. */
  address: string;
  /** Where it stands, in one line (policyState). */
  state: string;
}

/** One of the four kinds: written here, linked elsewhere, or neither yet. */
export interface KindCard {
  kind: LegalKind;
  label: string;
  hint: string;
  /** The creator's link to their own, if they saved one. */
  href?: string;
  written?: WrittenCard;
}

/** Another page of the creator's own: written here, or linked elsewhere. */
export type PageCard =
  | { written: WrittenCard; link?: undefined }
  | { link: CustomLink; written?: undefined };

/** A box with its label, hint and what to fix. */
function Field({
  id,
  name,
  label,
  hint,
  value,
  error,
}: {
  id: string;
  name: 'href' | 'title';
  label: string;
  hint?: string;
  value?: string;
  error?: string;
}) {
  const box = `${id}-${name}`;
  const described = [hint ? `${box}-hint` : '', error ? `${box}-error` : '']
    .filter(Boolean)
    .join(' ');
  const url = name === 'href';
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
        type={url ? 'url' : 'text'}
        inputMode={url ? 'url' : undefined}
        placeholder={url ? 'https://' : 'Shipping and returns'}
        autoCapitalize={url ? 'none' : undefined}
        autoComplete="off"
        spellCheck={url ? false : undefined}
        maxLength={url ? MAX_LEGAL_HREF : MAX_CUSTOM_TITLE}
        defaultValue={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={described || undefined}
        className={field}
      />
      {error ? (
        <p
          id={`${box}-error`}
          data-policy-error={name}
          className="text-lv-danger text-app-small m-0 font-semibold"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** What the card's last action did: said, or why it didn't, in red. */
function Outcome({
  state,
  pending,
}: {
  state: PolicyChoiceState;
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

/** A submit button of a card's form, saying which choice it makes. */
function Choice({
  intent,
  look,
  pending,
  children,
}: {
  intent: 'link' | 'remove' | 'write';
  look: 'primary' | 'outline' | 'danger';
  pending: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      aria-busy={pending || undefined}
      className={buttonClasses(look)}
    >
      {children}
    </button>
  );
}

/** A written policy's title, address and where it stands, with Open. */
function Written({
  workspaceId,
  written,
}: {
  workspaceId: string;
  written: WrittenCard;
}) {
  const href = `/sites/${workspaceId}/policies/${written.id}`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-lv-text-2 text-app-small">Written here</span>
        <Link href={href} className={link}>
          {written.title}
        </Link>
        <span className="text-lv-text-2 text-app-small break-all">
          {written.address}
        </span>
        <span data-policy-state className="text-app-small">
          {written.state}
        </span>
      </div>
      <Link
        href={href}
        aria-label={`Open ${written.title}`}
        className={buttonClasses('outline', 'self-start')}
      >
        Open
      </Link>
    </div>
  );
}

/** "Your link: https://…", opening in a new tab. */
function SavedLink({ href, label }: { href: string; label: string }) {
  return (
    <p className="m-0 min-w-0">
      <span className="font-semibold">{label}</span>{' '}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-lv-link font-semibold break-all underline underline-offset-4"
      >
        {href}
      </a>
    </p>
  );
}

/**
 * One of the four kinds of policy. With neither yet, the creator picks
 * right here: paste the link to one they have, or write one in Levuche.
 * A linked one keeps its link in the box to change or remove, and can be
 * written here instead; a written one opens in its editor.
 */
function KindCardView({
  workspaceId,
  editable,
  full,
  one,
}: {
  workspaceId: string;
  editable: boolean;
  full: boolean;
  one: KindCard;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(policyChoice, {
    href: one.href ?? '',
  });
  const { written, href } = one;
  return (
    <li data-policy={one.kind} className={card}>
      <div className="flex flex-col gap-1">
        <h3 className="text-app-body m-0 font-semibold">{one.label}</h3>
        <p className="text-lv-text-2 text-app-small m-0">{one.hint}</p>
      </div>
      {written ? (
        <Written workspaceId={workspaceId} written={written} />
      ) : !href ? (
        <p data-policy-state className="text-app-small m-0">
          Not added yet.
        </p>
      ) : null}
      {!editable ? (
        href ? (
          <SavedLink
            href={href}
            label={written ? 'Your earlier link:' : 'Links to:'}
          />
        ) : null
      ) : (
        <form
          action={action}
          noValidate
          aria-label={one.label}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="slot" value={one.kind} />
          {written ? (
            href ? (
              <div className="flex flex-col gap-2">
                <SavedLink href={href} label="Your earlier link:" />
                <Choice intent="remove" look="outline" pending={pending}>
                  Remove the earlier link
                </Choice>
              </div>
            ) : null
          ) : (
            <>
              <Field
                id={id}
                name="href"
                label={
                  href ? 'Links to yours at' : 'Have one already? Link to it'
                }
                hint={
                  href
                    ? undefined
                    : 'Paste its full address, starting with https://.'
                }
                value={state.href}
                error={state.errors?.href}
              />
              <div className="flex flex-wrap items-center gap-3">
                <Choice intent="link" look="primary" pending={pending}>
                  {href ? 'Save link' : 'Use my link'}
                </Choice>
                {href ? (
                  <Choice intent="remove" look="danger" pending={pending}>
                    Remove link
                  </Choice>
                ) : null}
                {full ? null : (
                  <>
                    <span className="text-lv-text-2">or</span>
                    <Choice intent="write" look="outline" pending={pending}>
                      {href ? 'Write one here instead' : 'Write one here'}
                    </Choice>
                  </>
                )}
              </div>
            </>
          )}
          <Outcome state={state} pending={pending} />
        </form>
      )}
    </li>
  );
}

/** A link to another page of the creator's own: its title and address. */
function LinkedPageView({
  workspaceId,
  editable,
  one,
}: {
  workspaceId: string;
  editable: boolean;
  one: CustomLink;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(policyChoice, {
    href: one.href,
    title: one.title,
  });
  return (
    <li data-policy-page={one.id} className={card}>
      <h4 className="text-app-body m-0 font-semibold break-words">
        {one.title}
      </h4>
      {!editable ? (
        <SavedLink href={one.href} label="Links to:" />
      ) : (
        <form
          action={action}
          noValidate
          aria-label={one.title}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="slot" value={`page:${one.id}`} />
          <Field
            id={id}
            name="title"
            label="Title"
            value={state.title}
            error={state.errors?.title}
          />
          <Field
            id={id}
            name="href"
            label="Links to yours at"
            value={state.href}
            error={state.errors?.href}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Choice intent="link" look="primary" pending={pending}>
              Save link
            </Choice>
            <Choice intent="remove" look="danger" pending={pending}>
              Remove link
            </Choice>
          </div>
          <Outcome state={state} pending={pending} />
        </form>
      )}
    </li>
  );
}

/**
 * The Shipping and returns policy (#349), offered on a page that can sell
 * until it has one: a page that ships what it sells needs it to publish.
 */
function AddShipping({ workspaceId }: { workspaceId: string }) {
  const [state, action, pending] = useActionState(policyChoice, {});
  const { title, hint } = POLICY_SUGGESTIONS.shipping;
  return (
    <form
      action={action}
      noValidate
      // Not the title alone: a page of the creator's own may have that name.
      aria-label={`Add ${title}`}
      className={card}
      data-policy-shipping
    >
      <div className="flex flex-col gap-1">
        <h4 className="text-app-body m-0 font-semibold">{title}</h4>
        <p className="text-lv-text-2 text-app-small m-0">{hint}</p>
      </div>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="slot" value="shipping" />
      <div>
        <Choice intent="write" look="outline" pending={pending}>
          Write one here
        </Choice>
      </div>
      <Outcome state={state} pending={pending} />
    </form>
  );
}

/**
 * Another page: a title, then the same choice as the four kinds, link to
 * one the creator has or write one here.
 */
function AddPage({ workspaceId }: { workspaceId: string }) {
  const id = useId();
  const [state, action, pending] = useActionState(policyChoice, {});
  return (
    <form
      action={action}
      noValidate
      aria-label="Add another page"
      className={card}
    >
      <div className="flex flex-col gap-1">
        <h4 className="text-app-body m-0 font-semibold">Add another page</h4>
        <p className="text-lv-text-2 text-app-small m-0">
          Shipping, cookies, house rules: any page of your own.
        </p>
      </div>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="slot" value="new" />
      <Field
        id={id}
        name="title"
        label="Title"
        value={state.title}
        error={state.errors?.title}
      />
      <Field
        id={id}
        name="href"
        label="Have one already? Link to it"
        hint="Paste its full address, starting with https://."
        value={state.href}
        error={state.errors?.href}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Choice intent="link" look="primary" pending={pending}>
          Use my link
        </Choice>
        <span className="text-lv-text-2">or</span>
        <Choice intent="write" look="outline" pending={pending}>
          Write one here
        </Choice>
      </div>
      <Outcome state={state} pending={pending} />
    </form>
  );
}

/**
 * Your policies (#10), in Settings: a card for each of the four kinds, in
 * the order the page's footer lists them, then the creator's other pages,
 * then Add another page. On each, the creator uses one they already have
 * (a link) or writes one in Levuche, in place. Viewers see where each
 * stands with nothing to change.
 */
export function PolicyCards({
  workspaceId,
  editable,
  full,
  kinds,
  pages,
  shipping = false,
}: {
  workspaceId: string;
  editable: boolean;
  /** No room for another written policy or page (MAX_POLICIES). */
  full: boolean;
  kinds: KindCard[];
  pages: PageCard[];
  /** Offer the Shipping and returns policy: the page can sell and has none. */
  shipping?: boolean;
}) {
  return (
    <div className="flex flex-col gap-4">
      <ul data-policies className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2">
        {kinds.map((one) => (
          <KindCardView
            key={one.kind}
            workspaceId={workspaceId}
            editable={editable}
            full={full}
            one={one}
          />
        ))}
      </ul>
      <h3 className="text-app-body m-0 mt-2 font-semibold">Other pages</h3>
      {pages.length ? (
        <ul
          data-policy-pages
          className="m-0 grid list-none gap-3 p-0 lg:grid-cols-2"
        >
          {pages.map((one) =>
            one.written ? (
              <li
                key={one.written.id}
                data-policy-page={one.written.id}
                className={card}
              >
                <h4 className="text-app-body m-0 font-semibold break-words">
                  {one.written.title}
                </h4>
                <Written workspaceId={workspaceId} written={one.written} />
              </li>
            ) : (
              <LinkedPageView
                key={one.link.id}
                workspaceId={workspaceId}
                editable={editable}
                one={one.link}
              />
            )
          )}
        </ul>
      ) : !editable ? (
        <p className="m-0">None yet.</p>
      ) : null}
      {editable ? (
        full ? (
          <p className="m-0">
            This page has as many policies and pages as it can. Remove one to
            add another.
          </p>
        ) : (
          <>
            {shipping ? <AddShipping workspaceId={workspaceId} /> : null}
            <AddPage workspaceId={workspaceId} />
          </>
        )
      ) : null}
    </div>
  );
}
