'use client';

import { WhoCan } from '@/components/role-notice';
import { useRef } from 'react';
import { Sheet } from '@/components/sheet';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import type { TermsChangeCard } from '@/lib/selling/terms-change';
import { agreeToSellerTerms } from './terms-actions';

const card =
  'font-app bg-lv-surface border-lv-line rounded-app-lg flex flex-col gap-3 border p-4';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const words = CREATOR_SELLING_WORDS.termsChange;

/**
 * The Home card for a new Seller terms or fee version (#198): "Seller
 * terms change on [date]", and a sheet, "What's changing on [date]", with
 * the short list, each live section's net before and after, a link to the
 * new terms and Agree, once for the page. A teammate who can't pay for the
 * page sees the sheet without Agree.
 */
export function TermsChange({
  workspaceId,
  change,
  canAgree,
  termsHref,
}: {
  workspaceId: string;
  change: TermsChangeCard;
  canAgree: boolean;
  termsHref: string;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <section
      aria-labelledby="terms-change"
      data-terms-change={change.version}
      className={card}
    >
      <h2 id="terms-change" className="text-app-heading m-0">
        {change.inEffect
          ? words.titleChanged(change.date)
          : words.title(change.date)}
      </h2>
      {change.feeRise ? (
        <p data-fee-rise className="m-0 font-semibold">
          {words.feeRise(change.date)}
        </p>
      ) : null}
      <p className="m-0">
        {change.inEffect ? words.changesWait : words.meanwhile}
      </p>
      <button
        type="button"
        data-open-terms-change
        onClick={() => sheet.current?.showModal()}
        className={buttonClasses('primary', 'self-start')}
      >
        {words.open}
      </button>

      <Sheet ref={sheet} id="terms-sheet" title={words.sheetTitle(change.date)}>
        <ul
          data-terms-changes
          className="m-0 flex list-disc flex-col gap-1 ps-6"
        >
          {change.changes.map((one) => (
            <li key={one} data-terms-change-line={one}>
              {words.changes[one]}
            </li>
          ))}
        </ul>
        {change.sections === null ? (
          <p data-terms-cant-show className="text-lv-text-2 m-0">
            {words.cantShow}
          </p>
        ) : change.sections.length ? (
          <div className="flex flex-col gap-2">
            <h3 className="text-app-body-strong m-0">{words.sections}</h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {change.sections.map((one) => (
                <li
                  key={one.blockId}
                  data-section-net={one.blockId}
                  className="flex flex-col"
                >
                  <span className="font-semibold">{one.section}</span>
                  <span>{one.line}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <a href={termsHref} target="_blank" rel="noopener" className={link}>
          {words.readTerms}
        </a>
        {!canAgree ? (
          <WhoCan action="connectPayouts" className="m-0" />
        ) : change.ready ? (
          <form action={agreeToSellerTerms} className="flex flex-col gap-3">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="version" value={change.version} />
            <input type="hidden" name="textHash" value={change.textHash} />
            <input
              type="hidden"
              name="feeRuleHash"
              value={change.fee?.hash ?? ''}
            />
            <p className="text-lv-text-2 m-0">{words.once}</p>
            <PressOnce
              busy="Saving…"
              className={buttonClasses('primary', 'self-start')}
            >
              {words.agree}
            </PressOnce>
          </form>
        ) : null}
      </Sheet>
    </section>
  );
}
