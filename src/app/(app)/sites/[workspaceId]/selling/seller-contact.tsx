'use client';

import { useActionState, useId } from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { ButtonLink } from '@/components/app-ui/button';
import { control } from '@/components/settings/parts';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS } from '@/lib/guest';
import {
  MAX_CONTACT_ADDRESS,
  MAX_CONTACT_EMAIL,
  type SellerContact,
} from '@/lib/seller-contact';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { saveSellerContact } from './actions';

const WORDS = CREATOR_SELLING_WORDS.sellerContact;
const hint = 'text-lv-text-2 text-app-small m-0';

/**
 * How buyers reach the seller, in Settings > Selling: the email buyers
 * write to and, when given, the address they see, at checkout and on the
 * order page. Saved in the draft and shown once the page is published.
 * `canManage` (`sell`: the owner and admins) only hides what the server
 * action would refuse anyway. A guest sees the fields turned off and Save
 * my page (`saveFirst`), as the action refuses them until they give an email
 * (#1275).
 */
export function SellerContactForm({
  workspaceId,
  canManage,
  saveFirst = null,
  contact,
}: {
  workspaceId: string;
  canManage: boolean;
  /** Where a guest gives their email first (savePageHref), or null. */
  saveFirst?: string | null;
  /** The contact as saved (readSellerContact), or null. */
  contact: SellerContact | null;
}) {
  const id = useId();
  const [result, save, saving] = useActionState(saveSellerContact, null);
  const seen = useSeen(contact, result?.seen);
  const errors = result?.errors ?? {};
  const editable = canManage && !saveFirst;
  const disabled = !editable || saving;
  return (
    <form
      action={save}
      data-seller-contact
      className="flex min-w-0 flex-col gap-3"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <SeenField value={seen} />
      {!canManage ? (
        <p className={hint} data-seller-contact-read-only>
          {WORDS.readOnly}
        </p>
      ) : saveFirst ? (
        <div
          className="flex flex-wrap items-center gap-3"
          data-seller-contact-email-first
        >
          <p className="m-0">{GUEST_WORDS.selling}</p>
          <ButtonLink look="secondary" size="sm" href={saveFirst}>
            {GUEST_WORDS.save}
          </ButtonLink>
        </div>
      ) : null}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-email`} className="font-semibold">
          {WORDS.email}
        </label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={contact?.email ?? ''}
          maxLength={MAX_CONTACT_EMAIL}
          disabled={disabled}
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? `${id}-email-error` : undefined}
          className={control}
        />
        {errors.email ? (
          <p
            id={`${id}-email-error`}
            className="text-lv-danger text-app-small m-0"
          >
            {errors.email}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-address`} className="font-semibold">
          {WORDS.address}
        </label>
        <textarea
          id={`${id}-address`}
          name="address"
          rows={3}
          autoComplete="street-address"
          defaultValue={contact?.address ?? ''}
          maxLength={MAX_CONTACT_ADDRESS}
          disabled={disabled}
          aria-invalid={errors.address ? true : undefined}
          aria-describedby={`${id}-address-hint${errors.address ? ` ${id}-address-error` : ''}`}
          className={`${control} py-2`}
        />
        <p id={`${id}-address-hint`} className={hint}>
          {WORDS.addressHint}
        </p>
        {errors.address ? (
          <p
            id={`${id}-address-error`}
            className="text-lv-danger text-app-small m-0"
          >
            {errors.address}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 empty:hidden">
        {editable ? (
          <button
            type="submit"
            disabled={saving}
            className={buttonClasses('primary')}
          >
            {saving ? WORDS.saving : WORDS.save}
          </button>
        ) : null}
        <p
          role="status"
          data-seller-contact-status=""
          className={`text-app-small m-0 empty:hidden ${result?.ok === false ? 'text-lv-danger' : ''}`}
        >
          {result?.message ?? ''}
        </p>
      </div>
    </form>
  );
}
