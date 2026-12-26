'use client';

import { useActionState } from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { ButtonLink } from '@/components/app-ui/button';
import { TextArea, TextField } from '@/components/app-ui/field';
import { buttonClasses } from '@/lib/button';
import { GUEST_WORDS } from '@/lib/guest';
import {
  MAX_CONTACT_ADDRESS,
  MAX_CONTACT_EMAIL,
  type SellerDetails,
} from '@/lib/seller-contact';
import type { KnownDetails } from '@/lib/selling/seller-details';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { saveSellerContact } from './actions';
import { WhoSellsAddress, WhoSellsFields } from './who-sells';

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
 *
 * While Buildbase asks who sells (`askedAs`, #1554), the form has the legal
 * name and a person or a business too, and says who reads each field.
 */
export function SellerContactForm({
  workspaceId,
  canManage,
  saveFirst = null,
  askedAs = null,
  saved,
  details,
  known,
}: {
  workspaceId: string;
  canManage: boolean;
  /** Where a guest gives their email first (savePageHref), or null. */
  saveFirst?: string | null;
  /** The name buyers see, while who sells is asked; null when it isn't. */
  askedAs?: string | null;
  /** The seller's details as saved here (readSellerDetails). */
  saved: SellerDetails;
  /** The details to show: Buildbase's own, where it has them. */
  details: SellerDetails;
  /** Who sells as Buildbase has it, so a save sends only what changes. */
  known: KnownDetails | null;
}) {
  const [result, save, saving] = useActionState(saveSellerContact, null);
  const seen = useSeen(saved, result?.seen);
  const knownNow = useSeen(known, result?.known);
  const { errors = {}, typed } = result ?? {};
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
      {knownNow ? <SeenField name="known" value={knownNow} /> : null}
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
      {askedAs !== null ? (
        <WhoSellsFields
          details={details}
          result={result}
          disabled={disabled}
          seller={askedAs}
        />
      ) : null}
      <TextField
        label={WORDS.email}
        name="email"
        type="email"
        autoComplete="email"
        required
        defaultValue={typed?.email ?? details.email}
        maxLength={MAX_CONTACT_EMAIL}
        disabled={disabled}
        hint={askedAs !== null ? WORDS.emailHint : undefined}
        error={errors.email}
      />
      {askedAs !== null ? (
        <WhoSellsAddress
          details={details}
          result={result}
          disabled={disabled}
        />
      ) : (
        <TextArea
          label={WORDS.address}
          name="address"
          rows={3}
          autoComplete="street-address"
          defaultValue={typed?.address ?? details.address}
          maxLength={MAX_CONTACT_ADDRESS}
          disabled={disabled}
          hint={WORDS.addressHint}
          error={errors.address}
        />
      )}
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
