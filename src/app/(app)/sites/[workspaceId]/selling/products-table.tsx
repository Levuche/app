'use client';

import {
  bestSellersOf,
  ItemEditor,
  itemDraftOf,
  type ItemView,
  useItemTypes,
  useSaveItem,
  useSellerItem,
  useSellerItems,
  useSellerStats,
} from '@buildbase/sdk/react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import { OpenRow } from '@/components/data-table/open-row';
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableFrame,
  TableHeader,
  TableLoading,
  TableRow,
} from '@/components/data-table/table';
import {
  type TableFilter,
  TableFilters,
  TablePagination,
  TableSearch,
  TableSortHead,
} from '@/components/data-table/table-controls';
import { FormSheet } from '@/components/form-sheet';
import { GuideLink } from '@/components/guide-link';
import { buttonClasses } from '@/lib/button';
import {
  crossedPrice,
  DOWNLOAD_TYPE,
  filesSeriesOf,
  formTypeOf,
  FREE_DOWNLOAD_TYPE,
  givesFiles,
  priceModesOf,
  withFiles,
} from '@/lib/selling/download-files';
import { PRODUCT_HELP } from '@/lib/selling/help-places';
import { MEMBERSHIP_TYPE } from '@/lib/selling/memberships';
import { SERVICE_TYPE } from '@/lib/selling/services';
import { SHIPPED_TYPE } from '@/lib/selling/shipped';
import { sellingTabPath } from '@/lib/selling/tabs';
import { CALL_TYPE, newCallTimes, readCallTimes } from '@/lib/selling/calls';
import { TIP_TYPE } from '@/lib/selling/tips';
import { productTone } from '@/lib/selling/status-tones';
import { productChange } from '@/lib/selling/product-toast';
import {
  notOnPageWords,
  type PageSection,
  PRODUCT_COLUMNS,
  PRODUCT_STATES,
  PRODUCTS_READ_MAX,
  productKind,
  productRows,
  productsShown,
  productsWaiting,
  soldByItem,
  soldSince,
  typeName,
} from '@/lib/selling/product-rows';
import { withFreeLimit } from '@/lib/selling/seller-items';
import { readTableQuery } from '@/lib/table';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { DownloadFilesOf } from './download-files';
import { MembershipForm } from './membership-form';
import { ServiceSetup } from './service-setup';
import { NewCall } from './new-call';

const WORDS = CREATOR_SELLING_WORDS.productsTable;
const PRICE = CREATOR_SELLING_WORDS.price;
/** What a new call lets buyers do, in the sale card's words (#369). */
const NEW_CALL_RULES = CREATOR_SELLING_WORDS.saleCard.call.rules(
  readCallTimes(newCallTimes('UTC'))!
);
const hint = 'text-lv-text-2 text-app-small m-0';

/** What the sheet shows: a product by id, a new one, or nothing. */
type Open =
  | string
  | 'new'
  | 'new-tip'
  | 'new-free'
  | 'new-shipped'
  | 'new-call'
  | 'new-service'
  | 'new-membership'
  | null;

const NEW = 'new';
/** A new tip (#361), offered once the org has the tip item type (#362). */
const NEW_TIP = 'new-tip';
/**
 * A new free download (#365), offered once the org has the free-download
 * item type: a free product is its own type, priced free only, since an
 * item's type can't change and the download type never takes free here.
 */
const NEW_FREE = 'new-free';
/** Something the creator posts (#349), once the org has its type (#402). */
const NEW_SHIPPED = 'new-shipped';
/** A new call (#369), offered once the org has the call item type. */
const NEW_CALL = 'new-call';
/** A new service (#348), offered once the org has the service item type. */
const NEW_SERVICE = 'new-service';
/** A new membership (#346), offered once the org has the membership type. */
const NEW_MEMBERSHIP = 'new-membership';
const PARAM = 'product';

/** The address with `?product=` set to `open`, or without it. */
function addressFor(open: Open): string {
  const url = new URL(window.location.href);
  if (open) url.searchParams.set(PARAM, open);
  else url.searchParams.delete(PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Where a section of the page opens in the editor. */
const sectionPath = (workspaceId: string, blockId: string) =>
  `/sites/${workspaceId}/edit?block=${encodeURIComponent(blockId)}`;

/*
 * Selling > Products (#1035, #1065): one table of the seller's
 * products from Buildbase (its list of the workspace's own items), with
 * each one's price, status, the sections of the page that show it and how
 * many it sold in the last 12 months, searched by any of those, filtered
 * by status, sorted by any column and 25 a page, in the app's own table
 * and its address. Opening a row, or New product, opens
 * a sheet with Buildbase's own product form (ItemEditor: save, publish,
 * unlist, delete) and, for a download, the files buyers get. The sheet's
 * product is in the address (`?product=`), so Back closes it and a link
 * opens it.
 *
 * `onPage` comes from the page's draft on the server. The sales figures
 * and item types are read here; when either fails the table still shows,
 * saying it doesn't know rather than 0.
 *
 * Buildbase checks `workspace:selling:manage` on every write; `canManage`
 * (`sell`: the owner and admins) only hides what they couldn't do anyway.
 */
// Buildbase's item editor draws each group of fields as a bordered box.
// In the wide sheet the groups sit in two columns as plain headed groups,
// and the editor's own Back button goes, since the sheet has Close.
// Tailwind reads these whole, so each class is written out in full.
const flatEditor = [
  // The sheet opens outside the SDK's root, so its colours (Save's fill
  // among them) need the root's class here too.
  'saas-os-ui min-w-0',
  '[&_[data-testid=bb-item-editor]]:grid [&_[data-testid=bb-item-editor]]:items-start [&_[data-testid=bb-item-editor]]:gap-x-8 [&_[data-testid=bb-item-editor]]:gap-y-7 lg:[&_[data-testid=bb-item-editor]]:grid-cols-2',
  '[&_[data-testid=bb-item-editor]>*]:col-span-full [&_[data-testid=bb-item-editor]>*]:my-0 lg:[&_[data-testid=bb-item-editor]>fieldset]:col-span-1',
  // The sizes and their prices are a table: both columns, not half of one.
  'lg:[&_[data-testid=bb-item-editor]>fieldset:has([data-testid=bb-item-options])]:col-span-full',
  '[&_[data-testid=bb-item-editor]>div:first-child_button]:hidden',
  '[&_fieldset]:rounded-none [&_fieldset]:border-0 [&_fieldset]:p-0',
  '[&_legend]:mb-2 [&_legend]:px-0 [&_legend]:text-app-body [&_legend]:font-semibold',
].join(' ');

/**
 * The item types, still loading until they've been asked for: the SDK says
 * "not loading" with none while the session is read, and a sheet opened by
 * its address would say the form can't open in that moment.
 */
function useItemTypesAsked() {
  const { itemTypes, loading } = useItemTypes();
  const [asked, setAsked] = useState(loading);
  if (loading && !asked) setAsked(true);
  return { itemTypes, loading: loading || !asked };
}

export function ProductsTable({
  workspaceId,
  canManage,
  onPage,
}: {
  workspaceId: string;
  canManage: boolean;
  onPage: Record<string, PageSection[]>;
}) {
  // Search, filter, sort and page are in the address (?q=&state=&sort=
  // &page=), the app's table controls change it; the sheet's product is
  // there too (`?product=`): Next keeps its search params in step with
  // pushState, so Back closes the sheet.
  const params = useSearchParams();
  const base = usePathname();
  const open: Open = params.get(PARAM) || null;
  const query = useMemo(() => {
    const read = readTableQuery(Object.fromEntries(params.entries()));
    const rest = { ...read.rest };
    delete rest[PARAM];
    return { ...read, rest };
  }, [params]);
  const pushed = useRef(false);

  const show = useCallback((next: Open) => {
    window.history.pushState(null, '', addressFor(next));
    pushed.current = true;
  }, []);

  /** Swap the product shown, without a new step in the history. */
  const swap = useCallback((next: Open) => {
    window.history.replaceState(null, '', addressFor(next));
  }, []);

  const close = useCallback(() => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else window.history.replaceState(null, '', addressFor(null));
  }, []);

  // Every product at once (up to PRODUCTS_READ_MAX), so search, filters and
  // sorting cover all of them, not one of Buildbase's pages.
  const { items, hasNextPage, loading, error, refetch } = useSellerItems(
    workspaceId,
    { page: 1, limit: PRODUCTS_READ_MAX }
  );
  const range = useMemo(() => {
    const now = new Date();
    return { from: soldSince(now), to: now.toISOString().slice(0, 10) };
  }, []);
  const stats = useSellerStats(workspaceId, range);
  const { itemTypes } = useItemTypes();

  const sold = stats.data
    ? soldByItem(bestSellersOf(stats.data.items ?? []))
    : null;
  const rows = productRows(items, {
    onPage,
    sold,
    words: PRICE,
  });
  const words = {
    type: (key: string) => typeName(key, itemTypes, WORDS.types),
    status: (status: string) => WORDS.statuses[status] ?? status,
  };
  const shown = productsShown(rows, query, words);
  const kept = { ...query, state: shown.state };
  // Before the first answer: loading rows only, no "No products" (#1280)
  // and no count.
  const [started, setStarted] = useState(loading);
  if (loading && !started) setStarted(true);
  const firstLoad = productsWaiting({
    loading,
    started,
    error,
    count: rows.length,
  });

  const filters: TableFilter[] = [
    { key: '', label: WORDS.all, count: firstLoad ? null : shown.counts[''] },
    ...PRODUCT_STATES.filter(
      (state) => shown.counts[state] > 0 || state === shown.state
    ).map((state) => ({
      key: state,
      label: WORDS.statuses[state] ?? state,
      count: shown.counts[state],
    })),
  ];
  const searched = Boolean(query.q || shown.state);

  const toolbar = (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TableSearch
          query={kept}
          label={WORDS.search}
          placeholder={WORDS.searchHint}
        />
        {canManage ? (
          <div className="flex flex-wrap gap-2">
            {itemTypes.some((one) => one.key === FREE_DOWNLOAD_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_FREE)}
                className={buttonClasses('outline')}
                data-products-new-free
              >
                {WORDS.newFree}
              </button>
            ) : null}
            {itemTypes.some((one) => one.key === SHIPPED_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_SHIPPED)}
                className={buttonClasses('outline')}
                data-products-new-shipped
              >
                {WORDS.newShipped}
              </button>
            ) : null}
            {itemTypes.some((one) => one.key === TIP_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_TIP)}
                className={buttonClasses('outline')}
                data-products-new-tip
              >
                {WORDS.newTip}
              </button>
            ) : null}
            {itemTypes.some((one) => one.key === CALL_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_CALL)}
                className={buttonClasses('outline')}
                data-products-new-call
              >
                {WORDS.newCall}
              </button>
            ) : null}
            {itemTypes.some((one) => one.key === SERVICE_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_SERVICE)}
                className={buttonClasses('outline')}
                data-products-new-service
              >
                {WORDS.newService}
              </button>
            ) : null}
            {itemTypes.some((one) => one.key === MEMBERSHIP_TYPE) ? (
              <button
                type="button"
                onClick={() => show(NEW_MEMBERSHIP)}
                className={buttonClasses('outline')}
                data-products-new-membership
              >
                {WORDS.newMembership}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => show(NEW)}
              className={buttonClasses('primary')}
              data-products-new
            >
              {WORDS.newProduct}
            </button>
          </div>
        ) : null}
      </div>
      <TableFilters
        base={base}
        query={kept}
        filters={filters}
        label={WORDS.filtersLabel}
      />
    </div>
  );

  const footer = (
    <div className="flex flex-col gap-1">
      <TablePagination
        base={base}
        query={kept}
        shown={shown.page}
        noun={WORDS.noun}
        loading={firstLoad}
      />
      {hasNextPage ? (
        <p className={hint} data-products-more>
          {WORDS.more(rows.length)}
        </p>
      ) : null}
    </div>
  );

  return (
    <div data-products-table className="flex min-w-0 flex-col gap-3">
      {!canManage ? <p className={hint}>{WORDS.readOnly}</p> : null}
      <TableFrame toolbar={toolbar} footer={footer}>
        <Table label={WORDS.label} stack>
          <TableHeader>
            <TableRow>
              {PRODUCT_COLUMNS.map((column) => (
                <TableSortHead
                  key={column}
                  label={WORDS.columns[column]}
                  column={column}
                  sort={shown.sort}
                  base={base}
                  query={kept}
                  numeric={column === 'price' || column === 'sold'}
                  firstDesc={column === 'price' || column === 'sold'}
                />
              ))}
            </TableRow>
          </TableHeader>
          {firstLoad ? (
            // In a body of its own: the server draws these rows, and a browser
            // puts bare rows in one, which React then finds changed.
            <TableBody>
              <TableLoading columns={PRODUCT_COLUMNS.length} rows={3} />
            </TableBody>
          ) : (
            <TableBody>
              {error ? (
                <TableEmpty
                  colSpan={PRODUCT_COLUMNS.length}
                  kind="error"
                  title={WORDS.cantLoad}
                  actions={
                    <button
                      type="button"
                      onClick={() => void refetch()}
                      className={buttonClasses('outline')}
                    >
                      {WORDS.tryAgain}
                    </button>
                  }
                />
              ) : shown.page.rows.length === 0 ? (
                <TableEmpty
                  colSpan={PRODUCT_COLUMNS.length}
                  kind={rows.length ? 'no-results' : 'first-use'}
                  title={rows.length ? WORDS.noMatch : WORDS.none}
                >
                  {rows.length
                    ? searched
                      ? WORDS.noMatchLead
                      : null
                    : WORDS.noneLead}
                </TableEmpty>
              ) : (
                shown.page.rows.map((row) => {
                  const title = row.title || WORDS.untitled;
                  return (
                    <OpenRow
                      key={row.id}
                      data-product-row={row.id}
                      onOpen={() => show(row.id)}
                    >
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => show(row.id)}
                          aria-label={WORDS.open(title)}
                          className="text-lv-text hover:text-lv-link cursor-pointer text-left font-semibold underline-offset-2 hover:underline"
                          data-product-open
                        >
                          {title}
                        </button>
                      </TableCell>
                      <TableCell label={WORDS.columns.type}>
                        {words.type(row.typeKey)}
                      </TableCell>
                      <TableCell label={WORDS.columns.price} numeric>
                        {row.price || (
                          <span className="text-lv-text-2">
                            {WORDS.noPrice}
                          </span>
                        )}
                      </TableCell>
                      <TableCell label={WORDS.columns.status}>
                        <StatusChip tone={productTone(row.status)}>
                          {WORDS.statuses[row.status] ?? row.status}
                        </StatusChip>
                      </TableCell>
                      <TableCell label={WORDS.columns.onPage}>
                        {row.onPage.length ? (
                          row.onPage.map((one) => one.label).join(', ')
                        ) : (
                          <span className="text-lv-text-2">
                            {WORDS.notOnPage}
                          </span>
                        )}
                      </TableCell>
                      <TableCell label={WORDS.columns.sold} numeric>
                        {row.sold === null
                          ? WORDS.soldUnknown
                          : row.free
                            ? WORDS.claimed(row.sold)
                            : row.sold}
                      </TableCell>
                    </OpenRow>
                  );
                })
              )}
            </TableBody>
          )}
        </Table>
      </TableFrame>
      <ProductSheet
        workspaceId={workspaceId}
        canManage={canManage}
        open={open}
        onPage={onPage}
        onClose={close}
        onCreated={(id) => swap(id)}
        onChanged={() => void refetch()}
      />
    </div>
  );
}

/**
 * The sheet for one product, or a new one: Buildbase's product form, then
 * where the page shows it, then a download's files. The dialog stays in
 * the page; it opens and closes with `open`.
 */
function ProductSheet({
  workspaceId,
  canManage,
  open,
  onPage,
  onClose,
  onCreated,
  onChanged,
}: {
  workspaceId: string;
  canManage: boolean;
  open: Open;
  onPage: Record<string, PageSection[]>;
  onClose: () => void;
  onCreated: (id: string) => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const newCall = open === NEW_CALL;
  const newService = open === NEW_SERVICE;
  const newMembership = open === NEW_MEMBERSHIP;
  const isNew =
    open === NEW ||
    open === NEW_TIP ||
    open === NEW_FREE ||
    open === NEW_SHIPPED ||
    newCall ||
    newService ||
    newMembership;
  const newTip = open === NEW_TIP;
  const newFree = open === NEW_FREE;
  const newShipped = open === NEW_SHIPPED;
  const id = open && !isNew ? open : '';
  const { item, loading, error, refetch } = useSellerItem(workspaceId, id);
  const { itemTypes, loading: typesLoading } = useItemTypesAsked();
  const { save } = useSaveItem(workspaceId);

  /** The files added beside the form since the sheet read the product. */
  const addedFiles = useRef<{ id: string; series: string } | null>(null);

  /**
   * What Buildbase's form leaves out of an item, put back after each create
   * or save, in one more save when something is missing:
   *
   * - A free download's per-buyer limit: with none, one email claims it
   *   again and again (#1279), so each variant gets one claim per buyer. One
   *   made before this gets it on its next save.
   * - The product's files (#1597): the form saves the whole item as it was
   *   when it opened, so files added beside it since would be dropped.
   *
   * A refused save leaves the item as it was. For the limit, the next save
   * tries again; for files, it's tried twice and `lostFiles` says so.
   */
  const putBack = async (
    next: ItemView
  ): Promise<{ item: ItemView; lostFiles: boolean }> => {
    const variants = withFreeLimit(next as unknown as Record<string, unknown>);
    const series =
      filesSeriesOf(item) ??
      (addedFiles.current?.id === next._id ? addedFiles.current.series : null);
    const dropped = series !== null && filesSeriesOf(next) === null;
    if (!canManage || (!variants && !dropped))
      return { item: next, lostFiles: false };
    const limited = {
      ...itemDraftOf(next),
      ...(variants
        ? { variants: variants as unknown as ItemView['variants'] }
        : {}),
    };
    const whole = dropped
      ? withFiles(limited, series, next.title ?? '')
      : limited;
    for (let tries = dropped ? 2 : 1; tries > 0; tries -= 1) {
      const saved = await save(whole, next._id).catch(() => null);
      if (saved) return { item: saved, lostFiles: false };
    }
    return { item: next, lostFiles: dropped };
  };

  const typeKey = newTip
    ? TIP_TYPE
    : newFree
      ? FREE_DOWNLOAD_TYPE
      : newShipped
        ? SHIPPED_TYPE
        : newCall
          ? CALL_TYPE
          : newService
            ? SERVICE_TYPE
            : newMembership
              ? MEMBERSHIP_TYPE
              : isNew
                ? DOWNLOAD_TYPE
                : item?.typeKey;
  // A new tip, free download, service or membership takes only its own
  // type: never another in its place.
  const found =
    itemTypes.find((one) => one.key === typeKey) ??
    (open === NEW ? itemTypes[0] : undefined);
  // The form offers only the price modes the type takes (a download never
  // free, a free download only free), keeping one the item already has.
  // Kept as one string, so the form's type changes only when they do.
  const has = isNew ? '' : priceModesOf(item).join(' ');
  const type = useMemo(
    () => (found ? formTypeOf(found, has.split(' ')) : undefined),
    [found, has]
  );
  const crossed = isNew ? null : crossedPrice(item);
  const kind = productKind(typeKey);
  const kindLead =
    kind !== 'download'
      ? WORDS.sheet.kind[kind]
      : typeKey === DOWNLOAD_TYPE &&
          itemTypes.some((one) => one.key === FREE_DOWNLOAD_TYPE)
        ? WORDS.sheet.kind.download
        : null;
  // The sections that take this kind of product, named where it isn't on
  // the page yet (#1280).
  const notOnPage = WORDS.sheet.notOnPage[kind];
  // A draft's own line: it can't be picked until it's published.
  const notOnPageNow = notOnPageWords(kind, item?.status, WORDS.sheet);

  const changed = async (given: ItemView | null) => {
    const kept = given ? await putBack(given) : null;
    onChanged();
    if (!kept) {
      toast.show(WORDS.sheet.deleted);
      onClose();
      return;
    }
    const next = kept.item;
    if (kept.lostFiles)
      toast.show(WORDS.sheet.filesLost, {
        tone: 'err',
        detail: WORDS.sheet.filesLostFix,
      });
    // What changed, not only "Saved" (#1040). On sale with no section
    // showing it yet: the toast says where to pick it, the one step left.
    const change = productChange(isNew ? undefined : item?.status, next.status);
    const shown = (onPage[next._id] ?? []).length > 0;
    toast.show(
      WORDS.sheet.changed[change],
      change === 'onSale' && !shown ? { detail: notOnPage } : undefined
    );
    if (isNew) onCreated(next._id);
    else void refetch();
  };

  const title = isNew
    ? newTip
      ? WORDS.sheet.newTipTitle
      : newFree
        ? WORDS.sheet.newFreeTitle
        : newShipped
          ? WORDS.sheet.newShippedTitle
          : newCall
            ? WORDS.sheet.newCallTitle
            : newService
              ? WORDS.sheet.newServiceTitle
              : newMembership
                ? WORDS.sheet.newMembershipTitle
                : WORDS.sheet.newTitle
    : item?.title?.trim() || (loading ? WORDS.sheet.loading : WORDS.untitled);
  const sections = id ? (onPage[id] ?? []) : [];

  return (
    <FormSheet
      id="product-sheet"
      title={title}
      help={<GuideLink {...PRODUCT_HELP[kind]} />}
      open={Boolean(open)}
      onClose={() => {
        if (open) onClose();
      }}
    >
      {!open ? null : error && !isNew ? (
        <p role="alert" className="m-0" data-product-sheet-error>
          {WORDS.sheet.cantLoad}
        </p>
      ) : (!isNew && (loading || !item)) || (typesLoading && !type) ? (
        <p className={hint}>{WORDS.sheet.loading}</p>
      ) : (
        <div
          data-product-sheet={isNew ? NEW : id}
          className="grid min-w-0 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_20rem]"
        >
          {/* New call and a membership are Levuche's own forms: the SDK's
              root would strip the fill from their buttons. */}
          <div
            className={
              newCall || kind === 'membership' ? 'min-w-0' : flatEditor
            }
          >
            {crossed ? (
              <p
                role="alert"
                className="m-0 mb-4"
                data-product-crossed={crossed}
              >
                {WORDS.sheet.crossed[crossed]}
              </p>
            ) : kindLead ? (
              <p className={`${hint} mb-4`} data-product-kind>
                {kindLead}
              </p>
            ) : null}
            {type && newCall ? (
              <NewCall
                workspaceId={workspaceId}
                type={type}
                canManage={canManage}
                onMade={(item) => {
                  onChanged();
                  onCreated(item._id);
                }}
              />
            ) : type && kind === 'membership' ? (
              <MembershipForm
                key={isNew ? open : id}
                workspaceId={workspaceId}
                type={type}
                item={isNew ? null : item}
                canManage={canManage}
                onSaved={(next) => void changed(next)}
              />
            ) : type ? (
              <ItemEditor
                // Its own key for each kind of new product, so the form
                // starts again for its type.
                key={isNew ? open : id}
                subject={workspaceId}
                type={type}
                item={isNew ? null : item}
                canManage={canManage}
                onChanged={(next) => void changed(next)}
                onBack={onClose}
              />
            ) : (
              // Without the item types there's no form to draw; where the
              // page shows it and its files still do.
              <p role="alert" className="m-0" data-product-sheet-no-type>
                {WORDS.sheet.noType}
              </p>
            )}
          </div>
          <aside
            className="xl:border-lv-line flex min-w-0 flex-col gap-6 xl:sticky xl:top-0 xl:border-s xl:ps-8"
            aria-label={WORDS.sheet.aside}
          >
            {kind === 'shipped' ? (
              <section className="flex flex-col gap-2" data-product-shipping>
                <h3 className="text-app-body m-0 font-semibold">
                  {WORDS.sheet.shipping}
                </h3>
                <p className={hint}>{WORDS.sheet.shippingLead}</p>
                <Link
                  href={sellingTabPath(workspaceId, 'shipping')}
                  className={buttonClasses('outline', 'self-start')}
                >
                  {WORDS.sheet.openShipping}
                </Link>
              </section>
            ) : null}
            {newCall ? (
              <p className={hint}>{WORDS.sheet.call.starts(NEW_CALL_RULES)}</p>
            ) : isNew ? (
              kind === 'shipped' || kind === 'membership' ? null : (
                <p className={hint}>
                  {newService
                    ? WORDS.sheet.service.saveFirst
                    : WORDS.sheet.filesAfterSave}
                </p>
              )
            ) : (
              <>
                <section className="flex flex-col gap-2" data-product-on-page>
                  <h3 className="text-app-body m-0 font-semibold">
                    {WORDS.sheet.onPage}
                  </h3>
                  {sections.length ? (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {sections.map((one) => (
                        <li key={one.blockId}>
                          <Link
                            href={sectionPath(workspaceId, one.blockId)}
                            className="text-lv-link font-semibold underline-offset-4 hover:underline"
                          >
                            {one.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <>
                      <p className={hint} data-product-not-on-page>
                        {notOnPageNow}
                      </p>
                      <Link
                        href={`/sites/${workspaceId}/edit`}
                        className={buttonClasses('outline', 'self-start')}
                      >
                        {WORDS.sheet.openEditor}
                      </Link>
                    </>
                  )}
                </section>
                {item && kind === 'service' ? (
                  <ServiceSetup
                    key={item._id}
                    workspaceId={workspaceId}
                    item={item}
                    canManage={canManage}
                    // The sheet reads the product again after a save, so
                    // the form opens on it with these in place.
                    onSaved={(next) => void changed(next)}
                  />
                ) : null}
                {item && givesFiles(item.typeKey) ? (
                  <section className="flex flex-col gap-3" data-product-files>
                    <h3 className="text-app-body m-0 font-semibold">
                      {WORDS.sheet.files}
                    </h3>
                    <p className={hint}>{WORDS.sheet.filesLead}</p>
                    <DownloadFilesOf
                      workspaceId={workspaceId}
                      product={{
                        id: item._id,
                        title: item.title ?? '',
                        status: item.status,
                      }}
                      canManage={canManage}
                      onAdded={(series) => {
                        addedFiles.current = { id: item._id, series };
                      }}
                    />
                  </section>
                ) : null}
              </>
            )}
          </aside>
        </div>
      )}
    </FormSheet>
  );
}
