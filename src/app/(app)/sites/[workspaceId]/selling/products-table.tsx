'use client';

import {
  bestSellersOf,
  ItemEditor,
  ItemStatusBadge,
  type ItemStatus,
  type ItemView,
  useItemTypes,
  useSellerItem,
  useSellerItems,
  useSellerStats,
} from '@buildbase/sdk/react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '@/components/app-ui/toast';
import {
  Table,
  TableBody,
  TableCell,
  TableEmpty,
  TableFrame,
  TableHead,
  TableHeader,
  TableLoading,
  TableRow,
} from '@/components/data-table/table';
import { Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { DOWNLOAD_TYPE } from '@/lib/selling/download-files';
import {
  type PageSection,
  PRODUCTS_PER_PAGE,
  productRows,
  soldByItem,
  soldSince,
} from '@/lib/selling/product-rows';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { DownloadFilesOf } from './download-files';

const WORDS = CREATOR_SELLING_WORDS.productsTable;
const PRICE = CREATOR_SELLING_WORDS.price;
const hint = 'text-lv-text-2 text-app-small m-0';

/** What the sheet shows: a product by id, a new one, or nothing. */
type Open = string | 'new' | null;

const NEW = 'new';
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
 * Settings > Selling's Products tab (#1035): one table of the seller's
 * products from Buildbase (its list of the workspace's own items), with
 * each one's price, status, the sections of the page that show it and how
 * many it sold in the last 12 months. Opening a row, or New product, opens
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
export function ProductsTable({
  workspaceId,
  canManage,
  onPage,
}: {
  workspaceId: string;
  canManage: boolean;
  onPage: Record<string, PageSection[]>;
}) {
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  // The sheet's product is in the address (`?product=`): Next keeps its
  // search params in step with pushState, so Back closes the sheet.
  const params = useSearchParams();
  const open: Open = params.get(PARAM) || null;
  const pushed = useRef(false);

  // Search as they type, once they stop for a moment.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(typed.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [typed]);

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

  const { items, hasNextPage, loading, error, refetch } = useSellerItems(
    workspaceId,
    { q: q || undefined, page, limit: PRODUCTS_PER_PAGE }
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
  const typeName = (key: string) =>
    itemTypes.find((one) => one.key === key)?.name ?? key;

  const toolbar = (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <label className="min-w-0 flex-1">
        <span className="sr-only">{WORDS.search}</span>
        <input
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={WORDS.search}
          className="border-lv-line bg-lv-surface rounded-app-md min-h-10 w-full min-w-0 border px-3"
          data-products-search
        />
      </label>
      {canManage ? (
        <button
          type="button"
          onClick={() => show(NEW)}
          className={buttonClasses('primary')}
          data-products-new
        >
          {WORDS.newProduct}
        </button>
      ) : null}
    </div>
  );

  const footer =
    page > 1 || hasNextPage ? (
      <div className="flex items-center justify-between gap-2">
        <span className={hint}>{WORDS.page(page)}</span>
        <span className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((n) => Math.max(1, n - 1))}
            className={buttonClasses('outline')}
          >
            {WORDS.previous}
          </button>
          <button
            type="button"
            disabled={!hasNextPage || loading}
            onClick={() => setPage((n) => n + 1)}
            className={buttonClasses('outline')}
          >
            {WORDS.next}
          </button>
        </span>
      </div>
    ) : null;

  return (
    <div data-products-table className="flex min-w-0 flex-col gap-3">
      <p className="m-0">{WORDS.lead}</p>
      {!canManage ? <p className={hint}>{WORDS.readOnly}</p> : null}
      <TableFrame toolbar={toolbar} footer={footer}>
        <Table label={WORDS.label} stack>
          <TableHeader>
            <TableRow>
              <TableHead>{WORDS.columns.product}</TableHead>
              <TableHead>{WORDS.columns.type}</TableHead>
              <TableHead numeric>{WORDS.columns.price}</TableHead>
              <TableHead>{WORDS.columns.status}</TableHead>
              <TableHead>{WORDS.columns.onPage}</TableHead>
              <TableHead numeric>{WORDS.columns.sold}</TableHead>
            </TableRow>
          </TableHeader>
          {loading && rows.length === 0 ? (
            <TableLoading columns={6} rows={3} />
          ) : (
            <TableBody>
              {error ? (
                <TableEmpty
                  colSpan={6}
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
              ) : rows.length === 0 ? (
                <TableEmpty
                  colSpan={6}
                  kind={q ? 'no-results' : 'first-use'}
                  title={q ? WORDS.noMatch : WORDS.none}
                >
                  {q ? WORDS.noMatchLead : WORDS.noneLead}
                </TableEmpty>
              ) : (
                rows.map((row) => {
                  const title = row.title || WORDS.untitled;
                  return (
                    <TableRow key={row.id} data-product-row={row.id}>
                      <TableCell>
                        <button
                          type="button"
                          onClick={() => show(row.id)}
                          aria-label={WORDS.open(title)}
                          className="text-lv-text hover:text-lv-accent cursor-pointer text-left font-semibold underline-offset-2 hover:underline"
                          data-product-open
                        >
                          {title}
                        </button>
                      </TableCell>
                      <TableCell label={WORDS.columns.type}>
                        {typeName(row.typeKey)}
                      </TableCell>
                      <TableCell label={WORDS.columns.price} numeric>
                        {row.price || (
                          <span className="text-lv-text-2">
                            {WORDS.noPrice}
                          </span>
                        )}
                      </TableCell>
                      <TableCell label={WORDS.columns.status}>
                        <ItemStatusBadge status={row.status as ItemStatus} />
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
                        {row.sold === null ? WORDS.soldUnknown : row.sold}
                      </TableCell>
                    </TableRow>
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
  const dialog = useRef<HTMLDialogElement>(null);
  const toast = useToast();
  const isNew = open === NEW;
  const id = open && !isNew ? open : '';
  const { item, loading, error, refetch } = useSellerItem(workspaceId, id);
  const { itemTypes, loading: typesLoading } = useItemTypes();

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const typeKey = isNew ? DOWNLOAD_TYPE : item?.typeKey;
  const type =
    itemTypes.find((one) => one.key === typeKey) ??
    (isNew ? itemTypes[0] : undefined);

  const changed = (next: ItemView | null) => {
    onChanged();
    if (!next) {
      toast.show(WORDS.sheet.deleted);
      onClose();
      return;
    }
    toast.show(WORDS.sheet.saved);
    if (isNew) onCreated(next._id);
    else void refetch();
  };

  const title = isNew
    ? WORDS.sheet.newTitle
    : item?.title?.trim() || (loading ? WORDS.sheet.loading : WORDS.untitled);
  const sections = id ? (onPage[id] ?? []) : [];

  return (
    <Sheet
      ref={dialog}
      id="product-sheet"
      title={title}
      detail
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
          className="flex min-w-0 flex-col gap-6"
        >
          {type ? (
            <ItemEditor
              key={isNew ? NEW : id}
              subject={workspaceId}
              type={type}
              item={isNew ? null : item}
              canManage={canManage}
              onChanged={changed}
              onBack={onClose}
            />
          ) : (
            // Without the item types there's no form to draw; where the
            // page shows it and its files still do.
            <p role="alert" className="m-0" data-product-sheet-no-type>
              {WORDS.sheet.noType}
            </p>
          )}
          {isNew ? (
            <p className={hint}>{WORDS.sheet.filesAfterSave}</p>
          ) : (
            <>
              <section
                className="border-lv-line flex flex-col gap-2 border-t pt-4"
                data-product-on-page
              >
                <h3 className="text-app-body m-0 font-semibold">
                  {WORDS.sheet.onPage}
                </h3>
                {sections.length ? (
                  <ul className="m-0 flex list-none flex-col gap-1 p-0">
                    {sections.map((one) => (
                      <li key={one.blockId}>
                        <Link
                          href={sectionPath(workspaceId, one.blockId)}
                          className="text-lv-accent underline underline-offset-2"
                        >
                          {one.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <>
                    <p className={hint}>{WORDS.sheet.notOnPage}</p>
                    <Link
                      href={`/sites/${workspaceId}/edit`}
                      className={buttonClasses('outline', 'self-start')}
                    >
                      {WORDS.sheet.openEditor}
                    </Link>
                  </>
                )}
              </section>
              {item && item.typeKey === DOWNLOAD_TYPE ? (
                <section
                  className="border-lv-line flex flex-col gap-3 border-t pt-4"
                  data-product-files
                >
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
                  />
                </section>
              ) : null}
            </>
          )}
        </div>
      )}
    </Sheet>
  );
}
