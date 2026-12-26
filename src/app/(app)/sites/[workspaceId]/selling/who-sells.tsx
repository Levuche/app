'use client';

import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { SeenField, useSeen } from '@/components/seen-field';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import { TextArea, TextField } from '@/components/app-ui/field';
import {
  MAX_CONTACT_ADDRESS,
  MAX_LEGAL_NAME,
  type SellerDetails,
} from '@/lib/seller-contact';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { saveSellerContact, type SellerContactResult } from './actions';

const WORDS = CREATOR_SELLING_WORDS.sellerContact;
const STEP = CREATOR_SELLING_WORDS.startSelling.steps.payments;

type FieldProps = {
  details: SellerDetails;
  /** What the last save answered: what to fix, and what was typed. */
  result: SellerContactResult;
  disabled?: boolean;
};

/**
 * Who sells, by law (#1554): the legal or business name, and which of the
 * two it is. Each hint says who reads it. `seller` is the name buyers see.
 */
export function WhoSellsFields({
  details,
  result,
  disabled,
  seller,
  autoFocus,
}: FieldProps & { seller: string; autoFocus?: boolean }) {
  const id = useId();
  const { errors = {}, typed } = result ?? {};
  const kind =
    typed?.kind ??
    (details.business === null ? '' : details.business ? 'business' : 'person');
  return (
    <>
      <TextField
        label={WORDS.legalName}
        name="legalName"
        autoComplete="name"
        required
        autoFocus={autoFocus}
        defaultValue={typed?.legalName ?? details.legalName}
        maxLength={MAX_LEGAL_NAME}
        disabled={disabled}
        hint={
          <span className="[overflow-wrap:anywhere]">
            {WORDS.legalNameHint(seller, details.legalName || null)}
          </span>
        }
        error={errors.legalName}
      />
      <fieldset
        className="m-0 flex flex-col gap-2 border-0 p-0"
        disabled={disabled}
        aria-describedby={errors.kind ? `${id}-kind-error` : undefined}
      >
        <legend className="sr-only">{WORDS.kind}</legend>
        {(['person', 'business'] as const).map((one) => (
          <Radio
            key={one}
            name="kind"
            value={one}
            required
            defaultChecked={kind === one}
            aria-invalid={errors.kind ? true : undefined}
            label={WORDS.kinds[one]}
          />
        ))}
        {errors.kind ? (
          <p
            id={`${id}-kind-error`}
            className="text-lv-danger text-app-small m-0"
          >
            {errors.kind}
          </p>
        ) : null}
      </fieldset>
    </>
  );
}

/** The address with who reads it, in both forms that ask who sells. */
export function WhoSellsAddress({ details, result, disabled }: FieldProps) {
  return (
    <TextArea
      label={WORDS.addressLabel}
      optional
      name="address"
      rows={3}
      autoComplete="street-address"
      defaultValue={result?.typed?.address ?? details.address}
      maxLength={MAX_CONTACT_ADDRESS}
      disabled={disabled}
      hint={WORDS.whoAddressHint}
      error={result?.errors?.address}
    />
  );
}

/**
 * The payments step while Buildbase asks who sells: our form first, since
 * the start of selling is refused without a legal name and an order from
 * before can never be given one. Saved, it folds to the name with Change,
 * and `children` (the payments screen) are drawn. Shown only until there's
 * a seller; nobody who already has one is held up here.
 */
export function WhoSells({
  workspaceId,
  details,
  seller,
  children,
}: {
  workspaceId: string;
  details: SellerDetails;
  /** The name buyers see. */
  seller: string;
  children: ReactNode;
}) {
  const nameId = useId();
  const [result, save, saving] = useActionState(saveSellerContact, null);
  const seen = useSeen(details, result?.seen);
  const [changing, setChanging] = useState(false);
  // A save that went through closes the form it was made in.
  const [handled, setHandled] = useState(result);
  if (result !== handled) {
    setHandled(result);
    if (result?.ok) setChanging(false);
  }
  const line = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // The form is gone: go on from the name, not from the top of the page.
    // Something to fix: go to it.
    if (result?.ok) line.current?.focus();
    else if (result?.errors)
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus();
  }, [result]);

  if (details.legalName && details.business !== null && !changing)
    return (
      <>
        <div
          ref={line}
          tabIndex={-1}
          data-who-sells="saved"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 outline-none"
        >
          <p id={nameId} className="m-0 min-w-0 [overflow-wrap:anywhere]">
            <span className="sr-only">{STEP.who} </span>
            <span className="font-semibold">{details.legalName}</span>
          </p>
          <Button
            look="ghost"
            size="sm"
            aria-describedby={nameId}
            onClick={() => setChanging(true)}
            data-who-sells-change
          >
            {STEP.whoChange}
          </Button>
        </div>
        {children}
      </>
    );
  return (
    <form
      ref={form}
      action={save}
      data-who-sells="form"
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <SeenField value={seen} />
      <h3 className="text-app-body m-0 font-semibold">{STEP.who}</h3>
      <WhoSellsFields
        details={details}
        result={result}
        seller={seller}
        autoFocus={changing}
      />
      <WhoSellsAddress details={details} result={result} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" look="primary" loading={saving}>
          {STEP.whoButton}
        </Button>
        <p
          role="status"
          className="text-lv-danger text-app-small m-0 empty:hidden"
        >
          {result?.ok === false ? result.message : ''}
        </p>
      </div>
    </form>
  );
}
