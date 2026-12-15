import Link from 'next/link';
import { Fragment } from 'react';
import { buttonClasses } from '@/lib/button';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import {
  dayWords,
  gateLine,
  groupGates,
  type SellingCheck,
  type SellingContext,
  sellingPaths,
} from '@/lib/selling/gates';

const link =
  'text-lv-link cursor-pointer border-0 bg-transparent p-0 font-[inherit] font-semibold underline-offset-4 hover:underline';

const WORDS = CREATOR_SELLING_WORDS.publish;

/**
 * The selling checks' Needs a fix lines (#192, SellingPublishFlow), on the
 * editor's Publish sheet and the publish screen: one line per gate with its
 * one fix button, as `<li>`s for the list both already have. Grouped by
 * section (#1037): the page-wide lines under one heading, then each
 * section's lines under its name, so a page with three products reads as
 * three short groups. A fix that opens a section calls `onOpenSection`
 * where the editor gives one (it opens the section in place), and links to
 * it otherwise.
 */
export function SellingLines({
  check,
  context,
  workspaceId,
  onOpenSection,
}: {
  check: SellingCheck;
  context: Pick<SellingContext, 'prices'> | null;
  workspaceId: string;
  onOpenSection?: (blockId: string) => void;
}) {
  if (check.state !== 'checked') return null;
  const groups = groupGates(check.gates);
  // One group of page-wide lines needs no heading.
  const headed = groups.length > 1 || groups[0]?.section != null;
  return groups.map((group) => (
    <Fragment key={group.blockId ?? 'page'}>
      {headed ? (
        <li
          data-selling-group={group.blockId ?? 'page'}
          className="text-lv-text-2 text-app-small list-none font-semibold"
        >
          {group.section ?? WORDS.groups.page}
        </li>
      ) : null}
      {group.gates.map((gate, at) => {
        const shown = gateLine(gate, { workspaceId, prices: context?.prices });
        return (
          <li
            key={`${gate.code}:${gate.blockId ?? at}`}
            data-needs-fix
            data-selling-gate={gate.code}
          >
            {shown.line}{' '}
            {shown.blockId && onOpenSection ? (
              <button
                type="button"
                className={link}
                onClick={() => onOpenSection(shown.blockId ?? '')}
              >
                {shown.fix}
              </button>
            ) : (
              <Link className={link} href={shown.href}>
                {shown.fix}
              </Link>
            )}
          </li>
        );
      })}
    </Fragment>
  ));
}

/**
 * The editor's one selling banner (#1037): how many things stand between
 * the page and selling, and a button that opens the Publish sheet's list.
 * Nothing while selling is clear, free or still being checked.
 */
export function SellingBanner({
  check,
  onOpen,
}: {
  check: SellingCheck;
  onOpen: () => void;
}) {
  if (check.state !== 'checked' || !check.gates.length) return null;
  return (
    <div
      role="note"
      data-selling-banner
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
    >
      <p className="m-0 font-semibold" data-selling-banner-count>
        {WORDS.banner.line(check.gates.length)}
      </p>
      <button
        type="button"
        data-selling-banner-open
        className="inline-flex min-h-11 cursor-pointer items-center border-0 bg-transparent p-0 font-[inherit] font-semibold underline underline-offset-4"
        onClick={onOpen}
      >
        {WORDS.banner.open}
      </button>
    </div>
  );
}

/**
 * Selling couldn't be checked (fail closed): nothing publishes, and Try
 * again checks once more.
 */
export function SellingCantCheck({
  retry,
}: {
  /** Try again: a link back to the same screen, or the editor's refresh. */
  retry: string | (() => void);
}) {
  return (
    <div
      role="alert"
      data-selling-cant-check
      className="border-lv-line rounded-app-lg p-card flex flex-col gap-2 border"
    >
      <p className="m-0 font-semibold">{WORDS.cantCheck.line}</p>
      <p className="m-0">{WORDS.cantCheck.nothingPublished}</p>
      {typeof retry === 'string' ? (
        <Link href={retry} className={buttonClasses('outline', 'self-start')}>
          {WORDS.cantCheck.button}
        </Link>
      ) : (
        <button
          type="button"
          onClick={retry}
          className={buttonClasses('outline', 'self-start')}
        >
          {WORDS.cantCheck.button}
        </button>
      )}
    </div>
  );
}

/** Payouts paused: a warning only, Publish stays on. */
export function PayoutsPaused({
  check,
  workspaceId,
}: {
  check: SellingCheck;
  workspaceId: string;
}) {
  if (check.state !== 'checked' || !check.payoutsPaused) return null;
  return (
    <p
      role="note"
      data-payouts-paused
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg p-card m-0"
    >
      {WORDS.payoutsPaused.line}{' '}
      <Link
        href={sellingPaths(workspaceId).sellingPayments}
        className="font-semibold underline underline-offset-4"
      >
        {WORDS.payoutsPaused.button}
      </Link>
    </p>
  );
}

/**
 * "Selling on this page": one row per selling section once every check is
 * clear (product, price, See what buyers see), then the Seller terms line.
 * "You get about" joins each row once kit's feeSplit is released (#189):
 * no fee is worked out here.
 */
export function SellingSummary({
  check,
  workspaceId,
  canSell = false,
}: {
  check: SellingCheck;
  workspaceId: string;
  /**
   * May open See what buyers see (`sell`: owner and admins). Anyone else's
   * link opens the section in the editor.
   */
  canSell?: boolean;
}) {
  if (check.state !== 'checked' || check.gates.length || !check.sales.length)
    return null;
  const paths = sellingPaths(workspaceId);
  return (
    <section
      aria-labelledby="selling-summary"
      data-selling-summary
      className="border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <h3 id="selling-summary" className="text-app-heading m-0 font-semibold">
        {WORDS.summary.title}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {check.sales.map((sale) => (
          <li
            key={sale.blockId}
            data-sale-row={sale.blockId}
            className="flex flex-col gap-1"
          >
            <span className="text-lv-text-2 text-app-small">
              {sale.section}
            </span>
            <span className="font-semibold">{sale.product}</span>
            <dl className="m-0 flex flex-wrap gap-x-4">
              <div className="flex gap-1">
                <dt>{WORDS.summary.price}</dt>
                <dd className="m-0 font-semibold" data-sale-price>
                  {sale.price}
                </dd>
              </div>
            </dl>
            <Link
              className={link}
              href={
                canSell
                  ? paths.buyers(sale.blockId)
                  : paths.section(sale.blockId)
              }
            >
              {WORDS.summary.seeWhatBuyersSee}
            </Link>
          </li>
        ))}
      </ul>
      {check.termsAgreed ? (
        <p className="text-lv-text-2 text-app-small m-0">
          {WORDS.summary.termsAgreed(
            check.termsAgreed.version,
            dayWords(check.termsAgreed.at)
          )}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The Publish button's words: "Publish and put N things on sale" when the
 * page puts something on sale, else the screen's own word.
 */
export function publishLabel(check: SellingCheck, fallback: string) {
  return check.state === 'checked' && !check.gates.length && check.sales.length
    ? WORDS.summary.button(check.sales.length)
    : fallback;
}

/** Whether the selling checks hold Publish back. */
export const sellingBlocks = (check: SellingCheck) =>
  check.state === 'cant-check' ||
  (check.state === 'checked' && check.gates.length > 0);
