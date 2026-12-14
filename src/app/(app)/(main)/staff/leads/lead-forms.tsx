'use client';

import Link from 'next/link';
import { useActionState, useState } from 'react';
import { cn } from '@levuche/kit';
import { DateField } from '@/components/app-ui';
import { isDay } from '@/lib/app-dates';
import { buttonClasses } from '@/lib/button';
import {
  LEAD_PLATFORMS,
  NEEDS_REASON,
  parseAccount,
  PLATFORM_NAMES,
  STATUS_NAMES,
  type LeadPlatform,
  type LeadStatus,
} from '@/lib/leads';
import {
  addLead,
  addLeadAccount,
  changeStatus,
  editLead,
  editLeadAccount,
  newBatch,
  type LeadFormState,
} from './actions';

const field =
  'border-lv-line-strong bg-lv-surface text-lv-text rounded-app-md min-h-app-control w-full min-w-0 border px-3 font-[inherit]';
const label = 'text-app-small font-semibold';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/** A refused save: what went wrong, and the lead that has the account. */
function Problem({ state }: { state: LeadFormState }) {
  if (!state.error) return null;
  return (
    <div
      role="alert"
      data-lead-problem={
        state.duplicate ? 'duplicate' : (state.field ?? 'error')
      }
      className="border-lv-danger-soft bg-lv-danger-soft text-lv-on-danger-soft flex flex-col gap-1 rounded-md border p-3 font-semibold"
    >
      {state.duplicate ? (
        <>
          <p className="m-0">
            {state.duplicate.platform === 'email' ||
            state.duplicate.platform === 'website'
              ? state.duplicate.handle
              : `@${state.duplicate.handle}`}{' '}
            on {PLATFORM_NAMES[state.duplicate.platform]} is already in the
            dashboard, as {state.duplicate.displayName} (
            {STATUS_NAMES[state.duplicate.status]}). Nothing was saved.
          </p>
          <p className="m-0">
            <Link
              href={`/staff/leads/${state.duplicate.leadId}`}
              className={cn(link, 'text-lv-danger')}
            >
              Open that lead
            </Link>
          </p>
        </>
      ) : (
        <p className="m-0">{state.error}</p>
      )}
    </div>
  );
}

function Submit({ pending, children }: { pending: boolean; children: string }) {
  return (
    <button
      type="submit"
      className={buttonClasses('primary')}
      disabled={pending}
      aria-busy={pending || undefined}
    >
      {children}
    </button>
  );
}

function PlatformSelect({
  name,
  value,
  onChange,
}: {
  name: string;
  value: string;
  onChange?: (value: string) => void;
}) {
  return (
    <select
      name={name}
      value={value}
      onChange={(event) => onChange?.(event.target.value)}
      className={field}
    >
      <option value="">From the link</option>
      {LEAD_PLATFORMS.map((one) => (
        <option key={one} value={one}>
          {PLATFORM_NAMES[one]}
        </option>
      ))}
    </select>
  );
}

const MESSAGE_CHOICES = [
  ['unknown', 'Not checked'],
  ['yes', 'Yes'],
  ['no', 'No'],
] as const;

/** One account row in Add lead: the platform fills in from a pasted link. */
function AccountRow({
  index,
  values,
  removable,
  onRemove,
}: {
  index: number;
  values: Record<string, string>;
  removable: boolean;
  onRemove: () => void;
}) {
  const [platform, setPlatform] = useState(values[`platform-${index}`] ?? '');
  const [hint, setHint] = useState('');
  const check = (text: string) => {
    if (!text.trim()) return setHint('');
    const parsed = parseAccount(
      text,
      (platform || null) as LeadPlatform | null
    );
    if (parsed.ok) {
      if (!platform) setPlatform(parsed.account.platform);
      setHint(
        `${PLATFORM_NAMES[parsed.account.platform]}: ${parsed.account.handle}`
      );
    } else setHint(parsed.problem);
  };
  const id = (name: string) => `${name}-${index}`;
  return (
    <fieldset
      className="border-lv-line rounded-app-md m-0 grid gap-3 border p-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_minmax(0,8rem)]"
      data-account-row={index}
    >
      <legend className="text-app-small px-1 font-semibold">
        Account {index + 1}
      </legend>
      <label className="flex flex-col gap-1">
        <span className={label}>Platform</span>
        <PlatformSelect
          name={id('platform')}
          value={platform}
          onChange={setPlatform}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Link or handle</span>
        <input
          name={id('link')}
          defaultValue={values[id('link')] ?? ''}
          required={index === 0}
          autoComplete="off"
          inputMode="url"
          placeholder="https://www.instagram.com/name/"
          className={field}
          onBlur={(event) => check(event.target.value)}
          aria-describedby={`${id('hint')}`}
        />
        <span
          id={id('hint')}
          className="text-lv-text-2 text-app-small min-h-5"
          aria-live="polite"
        >
          {hint}
        </span>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Followers</span>
        <input
          name={id('followers')}
          defaultValue={values[id('followers')] ?? ''}
          inputMode="decimal"
          placeholder="12.4k"
          autoComplete="off"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className={label}>Where the follower figure came from</span>
        <input
          name={id('source')}
          defaultValue={values[id('source')] ?? ''}
          placeholder="The profile page"
          autoComplete="off"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Can message</span>
        <select
          name={id('message')}
          defaultValue={values[id('message')] ?? 'unknown'}
          className={field}
        >
          {MESSAGE_CHOICES.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-3">
        <label className="inline-flex min-h-6 items-center gap-2">
          <input
            type="radio"
            name="primary"
            value={String(index)}
            defaultChecked={(values.primary ?? '0') === String(index)}
          />
          Message this account first
        </label>
        <label className="inline-flex min-h-6 items-center gap-2">
          <input
            type="checkbox"
            name={id('linkpage')}
            defaultChecked={values[id('linkpage')] === 'on'}
          />
          Already has a link page
        </label>
        {removable ? (
          <button
            type="button"
            className={buttonClasses('quiet', 'ml-auto')}
            onClick={onRemove}
          >
            Remove account
          </button>
        ) : null}
      </div>
    </fieldset>
  );
}

/** Add lead (plan section 6): the lead, one or more accounts, and a batch. */
export function NewLeadForm({
  batches,
  batch,
}: {
  batches: { id: string; brief: string }[];
  batch?: string;
}) {
  const [state, action, pending] = useActionState(addLead, {});
  const values = state.values ?? {};
  // The rows stay as they were after a refused save; React puts back
  // what was typed in each from `values`.
  const [rows, setRows] = useState<number[]>([0]);
  const next = Math.max(...rows) + 1;
  return (
    <form action={action} className="flex flex-col gap-5" data-new-lead>
      <Problem state={state} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={label}>Name, as the creator shows it</span>
          <input
            name="displayName"
            defaultValue={values.displayName ?? ''}
            required
            maxLength={120}
            autoComplete="off"
            className={field}
            aria-invalid={state.field === 'displayName' || undefined}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Niche</span>
          <input
            name="niche"
            defaultValue={values.niche ?? ''}
            maxLength={120}
            autoComplete="off"
            placeholder="Personal finance"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Language</span>
          <input
            name="language"
            defaultValue={values.language ?? ''}
            maxLength={60}
            autoComplete="off"
            placeholder="Hindi"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Country</span>
          <input
            name="country"
            defaultValue={values.country ?? ''}
            maxLength={60}
            autoComplete="off"
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className={label}>Priority</span>
          <select
            name="priority"
            defaultValue={values.priority ?? 'medium'}
            className={field}
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>
        </label>
      </div>
      <div className="flex flex-col gap-3">
        <h2 className="text-app-heading m-0 font-semibold">Social accounts</h2>
        <p className="text-lv-text-2 m-0">
          Paste each profile link: the platform and handle fill in by
          themselves. One creator on Instagram and YouTube is one lead.
        </p>
        {rows.map((index) => (
          <AccountRow
            key={index}
            index={index}
            values={values}
            removable={rows.length > 1}
            onRemove={() => setRows(rows.filter((one) => one !== index))}
          />
        ))}
        {rows.length < 12 ? (
          <button
            type="button"
            className={buttonClasses('outline', 'self-start')}
            onClick={() => setRows([...rows, next])}
          >
            Add another account
          </button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className={label}>Research batch</span>
          <select
            name="batch"
            defaultValue={values.batch ?? batch ?? ''}
            className={field}
          >
            <option value="">None</option>
            {batches.map((one) => (
              <option key={one.id} value={one.id}>
                {one.brief.length > 60
                  ? `${one.brief.slice(0, 59)}…`
                  : one.brief}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={label}>Notes for the team</span>
          <textarea
            name="notes"
            defaultValue={values.notes ?? ''}
            maxLength={2000}
            rows={3}
            className={cn(field, 'py-2')}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Submit pending={pending}>Save lead</Submit>
        <Link href="/staff/leads" className={link}>
          Cancel
        </Link>
      </div>
    </form>
  );
}

/** Edit lead: the same fields, each change kept in its history. */
export function EditLeadForm({
  lead,
}: {
  lead: {
    id: string;
    displayName: string;
    niche: string | null;
    language: string | null;
    country: string | null;
    priority: string;
    notes: string | null;
  };
}) {
  const [state, action, pending] = useActionState(editLead, {});
  const v = state.values ?? {};
  const value = (key: keyof typeof lead) =>
    v[key] ?? (lead[key] as string | null) ?? '';
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2" data-edit-lead>
      <input type="hidden" name="id" value={lead.id} />
      <div className="sm:col-span-2">
        <Problem state={state} />
      </div>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className={label}>Name</span>
        <input
          name="displayName"
          defaultValue={value('displayName')}
          required
          maxLength={120}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Niche</span>
        <input
          name="niche"
          defaultValue={value('niche')}
          maxLength={120}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Language</span>
        <input
          name="language"
          defaultValue={value('language')}
          maxLength={60}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Country</span>
        <input
          name="country"
          defaultValue={value('country')}
          maxLength={60}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Priority</span>
        <select
          name="priority"
          defaultValue={value('priority')}
          className={field}
        >
          <option value="low">Low</option>
          <option value="medium">Medium</option>
          <option value="high">High</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className={label}>Notes for the team</span>
        <textarea
          name="notes"
          defaultValue={value('notes')}
          maxLength={2000}
          rows={4}
          className={cn(field, 'py-2')}
        />
      </label>
      <div className="sm:col-span-2">
        <Submit pending={pending}>Save changes</Submit>
      </div>
    </form>
  );
}

/** Change status: only the moves allowed from where the lead is. */
export function StatusForm({
  id,
  current,
  allowed,
}: {
  id: string;
  current: LeadStatus;
  allowed: LeadStatus[];
}) {
  const [state, action, pending] = useActionState(changeStatus, {});
  const [to, setTo] = useState(state.values?.status ?? allowed[0] ?? '');
  if (!allowed.length)
    return (
      <p className="text-lv-text-2 m-0" data-status-form="none">
        {current === 'do_not_contact'
          ? 'Only an admin can take a lead off Do not contact.'
          : `Nothing comes after ${STATUS_NAMES[current]} by hand.`}
      </p>
    );
  const reasonNeeded =
    NEEDS_REASON.includes(to as LeadStatus) || current === 'do_not_contact';
  return (
    <form action={action} className="flex flex-col gap-3" data-status-form>
      <input type="hidden" name="id" value={id} />
      <Problem state={state} />
      <label className="flex flex-col gap-1">
        <span className={label}>Move to</span>
        <select
          name="status"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          className={field}
        >
          {allowed.map((one) => (
            <option key={one} value={one}>
              {STATUS_NAMES[one]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>
          Reason{reasonNeeded ? '' : ' (if you like)'}
        </span>
        <textarea
          name="reason"
          defaultValue={state.values?.reason ?? ''}
          required={reasonNeeded}
          minLength={reasonNeeded ? 3 : undefined}
          maxLength={500}
          rows={2}
          className={cn(field, 'py-2')}
        />
      </label>
      {to === 'on_hold' ? (
        <DateField
          label="Look again on"
          optional
          name="lookAgainOn"
          defaultValue={
            isDay(state.values?.lookAgainOn) ? state.values.lookAgainOn : ''
          }
          hint="We’ll put the lead back on your list that day."
        />
      ) : null}
      {to === 'do_not_contact' ? (
        <p className="text-lv-text-2 text-app-small m-0">
          The lead becomes read-only: no page, showcase or message is made for
          them, and only an admin can lift it.
        </p>
      ) : null}
      <div>
        <Submit pending={pending}>Change status</Submit>
      </div>
    </form>
  );
}

/** Add an account to a lead that exists. */
export function AddAccountForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(addLeadAccount, {});
  const v = state.values ?? {};
  const [platform, setPlatform] = useState(v.platform ?? '');
  return (
    <form
      action={action}
      className="grid gap-3 sm:grid-cols-2"
      data-add-account
    >
      <input type="hidden" name="id" value={id} />
      <div className="sm:col-span-2">
        <Problem state={state} />
      </div>
      <label className="flex flex-col gap-1">
        <span className={label}>Platform</span>
        <PlatformSelect
          name="platform"
          value={platform}
          onChange={setPlatform}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Link or handle</span>
        <input
          name="link"
          defaultValue={v.link ?? ''}
          required
          autoComplete="off"
          inputMode="url"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Followers</span>
        <input
          name="followers"
          defaultValue={v.followers ?? ''}
          inputMode="decimal"
          autoComplete="off"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Where the figure came from</span>
        <input
          name="source"
          defaultValue={v.source ?? ''}
          autoComplete="off"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Can message</span>
        <select
          name="message"
          defaultValue={v.message ?? 'unknown'}
          className={field}
        >
          {MESSAGE_CHOICES.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2">
        <label className="inline-flex min-h-6 items-center gap-2">
          <input type="checkbox" name="primary" />
          Message this account first
        </label>
        <label className="inline-flex min-h-6 items-center gap-2">
          <input type="checkbox" name="linkpage" />
          Already has a link page
        </label>
      </div>
      <div className="sm:col-span-2">
        <Submit pending={pending}>Add account</Submit>
      </div>
    </form>
  );
}

/** Edit one account in place, folded under its row. */
export function EditAccountForm({
  id,
  account,
}: {
  id: string;
  account: {
    id: string;
    url: string;
    followers: number | null;
    source: string | null;
    isPrimary: boolean;
    hasLinkPage: boolean;
    canMessage: string;
  };
}) {
  const [state, action, pending] = useActionState(editLeadAccount, {});
  const v = state.values ?? {};
  return (
    <form
      action={action}
      className="grid gap-3 pt-3 sm:grid-cols-2"
      data-edit-account={account.id}
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="accountId" value={account.id} />
      <div className="sm:col-span-2">
        <Problem state={state} />
      </div>
      <label className="flex flex-col gap-1 sm:col-span-2">
        <span className={label}>Link</span>
        <input
          name="link"
          defaultValue={v.link ?? account.url}
          required
          autoComplete="off"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Followers</span>
        <input
          name="followers"
          defaultValue={v.followers ?? account.followers?.toString() ?? ''}
          inputMode="decimal"
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Where the figure came from</span>
        <input
          name="source"
          defaultValue={v.source ?? account.source ?? ''}
          className={field}
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className={label}>Can message</span>
        <select
          name="message"
          defaultValue={v.message ?? account.canMessage}
          className={field}
        >
          {MESSAGE_CHOICES.map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:col-span-2">
        <label className="inline-flex min-h-6 items-center gap-2">
          <input
            type="checkbox"
            name="primary"
            defaultChecked={account.isPrimary}
          />
          Message this account first
        </label>
        <label className="inline-flex min-h-6 items-center gap-2">
          <input
            type="checkbox"
            name="linkpage"
            defaultChecked={account.hasLinkPage}
          />
          Already has a link page
        </label>
      </div>
      <div className="sm:col-span-2">
        <Submit pending={pending}>Save account</Submit>
      </div>
    </form>
  );
}

/** Start a research batch by hand, with its brief. */
export function NewBatchForm() {
  const [state, action, pending] = useActionState(newBatch, {});
  return (
    <form action={action} className="flex flex-col gap-3" data-new-batch>
      <Problem state={state} />
      <label className="flex flex-col gap-1">
        <span className={label}>New batch: the brief</span>
        <textarea
          name="brief"
          defaultValue={state.values?.brief ?? ''}
          required
          minLength={3}
          maxLength={2000}
          rows={2}
          placeholder="Personal finance creators posting in Hindi, 10k to 200k followers"
          className={cn(field, 'py-2')}
        />
      </label>
      <div>
        <Submit pending={pending}>Start batch</Submit>
      </div>
    </form>
  );
}
