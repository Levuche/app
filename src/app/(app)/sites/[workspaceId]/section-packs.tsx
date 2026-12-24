import { LockIcon } from '@/components/app-icons';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { packFeature, type PackShown } from '@/lib/packs';
import { packSections, sectionCount } from '@/lib/section-menu';
import { BuyForm } from './buy-form';

/** "Growth pack and Media pack". */
const listed = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : (names[0] ?? '');

/** What Settings > Section packs says in its closed row. */
export function packsValue(shown: readonly PackShown[]) {
  if (shown.some((one) => one.owned === null)) return 'Can’t check right now';
  const owned = shown.filter((one) => one.owned).map((one) => one.name);
  if (owned.length) return listed(owned);
  // Before any pack is on sale (production today), none can be had yet.
  return shown.some((one) => one.price) ? 'None yet' : 'Coming soon';
}

/**
 * Settings > Section packs (#196): the packs this page owns and the ones it
 * can buy, each with what's in it and its price from Buildbase. Only those
 * who manage the page's billing see Buy; the server checks again (prepareBuy). A plain
 * submit, not BuyButton, so the staff funnel's checkout_opened counts
 * pages only. If what the page owns can't be read, nothing is offered.
 */
export function SectionPacks({
  workspaceId,
  shown,
  canBuy,
}: {
  workspaceId: string;
  shown: readonly PackShown[];
  canBuy: boolean;
}) {
  if (shown.some((one) => one.owned === null))
    return (
      <p className="m-0">
        Section packs can’t be checked right now. Reload this page in a moment.
      </p>
    );
  return (
    <>
      <p className="m-0">
        {shown.some((one) => one.owned || one.price)
          ? 'Sections with a lock in Add a section come in packs. A pack is bought once for this page and works only here. Everything without a lock is free.'
          : 'Sections with a lock in Add a section will come in packs, coming soon. A pack will be bought once for a page and work only there. Everything without a lock is free.'}
      </p>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {shown.map((one) => {
          const names = packSections(one.pack);
          // Every section in it is free for now: nothing to buy.
          if (!names.length) return null;
          return (
            <li
              key={one.pack}
              data-pack={one.pack}
              data-pack-owned={one.owned ? '' : undefined}
              className="border-lv-line rounded-app-md flex flex-col gap-2 border p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-app-body m-0 inline-flex items-center gap-1.5 font-semibold">
                  {one.owned ? null : <LockIcon size={16} />}
                  {one.name}
                </h3>
                <span className="text-app-small font-semibold">
                  {one.owned
                    ? 'Yours on this page'
                    : one.price
                      ? `${one.price} for this page`
                      : 'Coming soon'}
                </span>
              </div>
              <p className="text-lv-text-2 text-app-small m-0">
                {sectionCount(names.length)}: {listed(names)}.
              </p>
              {!one.owned && one.price ? (
                canBuy ? (
                  <BuyForm
                    feature={packFeature(one.pack)}
                    workspaceId={workspaceId}
                    className="flex flex-col gap-2"
                  >
                    <input
                      type="hidden"
                      name="workspaceId"
                      value={workspaceId}
                    />
                    <PressOnce
                      busy="Opening checkout…"
                      className={buttonClasses('outline', 'self-start')}
                    >
                      Buy the {one.name} for {one.price}
                    </PressOnce>
                  </BuyForm>
                ) : (
                  <p className="text-app-small m-0">
                    Ask an admin of this page to buy it.
                  </p>
                )
              ) : null}
            </li>
          );
        })}
      </ul>
      {canBuy && shown.some((one) => !one.owned && one.price) ? (
        <p className="text-lv-text-2 text-app-small m-0">
          You pay on a secure checkout page, then come back here. Your receipts
          are kept under Payment.
        </p>
      ) : null}
    </>
  );
}
