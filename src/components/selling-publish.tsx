import Link from 'next/link';
import { buttonClasses } from '@/lib/button';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import {
  dayWords,
  gateLine,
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
 * fix button, as `<li>`s for the list both already have. A fix that opens a
 * section calls `onOpenSection` where the editor gives one (it opens the
 * section in place), and links to it otherwise. A pack section's line
 * (#197) also offers "Remove the section": `onRemoveSection` in the editor,
 * or `removeAction` (a form) on the publish screen; with neither, only its
 * buy fix shows.
 */
export function SellingLines({
  check,
  context,
  workspaceId,
  onOpenSection,
  onRemoveSection,
  removeAction,
}: {
  check: SellingCheck;
  context: Pick<SellingContext, 'prices'> | null;
  workspaceId: string;
  onOpenSection?: (blockId: string) => void;
  onRemoveSection?: (blockId: string) => void;
  removeAction?: (form: FormData) => void | Promise<void>;
}) {
  if (check.state !== 'checked') return null;
  return check.gates.map((gate, at) => {
    const shown = gateLine(gate, { workspaceId, prices: context?.prices });
    const remove = shown.remove;
    const canRemove = Boolean(remove && (onRemoveSection || removeAction));
    // A pack not on sale has Remove as its only fix.
    const onlyRemove = remove !== undefined && shown.fix === remove.label;
    return (
      <li
        key={`${gate.code}:${gate.blockId ?? at}`}
        data-needs-fix
        data-selling-gate={gate.code}
      >
        {shown.line}{' '}
        {onlyRemove && canRemove ? null : shown.blockId && onOpenSection ? (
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
        {remove && canRemove ? (
          <>
            {onlyRemove ? null : <span aria-hidden> · </span>}
            {onRemoveSection ? (
              <button
                type="button"
                className={link}
                data-remove-section={remove.blockId}
                onClick={() => onRemoveSection(remove.blockId)}
              >
                {remove.label}
              </button>
            ) : (
              <form action={removeAction} className="inline">
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="blockId" value={remove.blockId} />
                <button
                  type="submit"
                  className={link}
                  data-remove-section={remove.blockId}
                >
                  {remove.label}
                </button>
              </form>
            )}
          </>
        ) : null}
      </li>
    );
  });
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
      className="border-lv-border rounded-card p-card flex flex-col gap-2 border-2"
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
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-card p-card m-0"
    >
      {WORDS.payoutsPaused.line}{' '}
      <Link
        href={sellingPaths(workspaceId).sellingSettings}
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
}: {
  check: SellingCheck;
  workspaceId: string;
}) {
  if (check.state !== 'checked' || check.gates.length || !check.sales.length)
    return null;
  const paths = sellingPaths(workspaceId);
  return (
    <section
      aria-labelledby="selling-summary"
      data-selling-summary
      className="border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
    >
      <h3 id="selling-summary" className="text-lead m-0 font-semibold">
        {WORDS.summary.title}
      </h3>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {check.sales.map((sale) => (
          <li
            key={sale.blockId}
            data-sale-row={sale.blockId}
            className="flex flex-col gap-1"
          >
            <span className="text-lv-text-2 text-small">{sale.section}</span>
            <span className="font-semibold">{sale.product}</span>
            <dl className="m-0 flex flex-wrap gap-x-4">
              <div className="flex gap-1">
                <dt>{WORDS.summary.price}</dt>
                <dd className="m-0 font-semibold" data-sale-price>
                  {sale.price}
                </dd>
              </div>
            </dl>
            <Link className={link} href={paths.section(sale.blockId)}>
              {WORDS.summary.seeWhatBuyersSee}
            </Link>
          </li>
        ))}
      </ul>
      {check.termsAgreed ? (
        <p className="text-lv-text-2 text-small m-0">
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
