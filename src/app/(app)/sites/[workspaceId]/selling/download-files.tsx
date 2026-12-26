'use client';

import {
  itemDraftOf,
  SellerFiles,
  useSaveItem,
  useSellerFiles,
  useSellerItem,
  useSellerItems,
} from '@buildbase/sdk/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  downloadProducts,
  type DownloadProduct,
  filesSeriesOf,
  hasUnlistedFiles,
  nextFilesLook,
  seriesFor,
  withFiles,
} from '@/lib/selling/download-files';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.downloadFiles;
const hint = 'text-lv-text-2 text-app-small m-0';

/*
 * Files buyers download (#779): beside Buildbase's product form, whose
 * "What a buyer gets" has no files, a row for each of the page's
 * downloads and free downloads. Opening one reads the product as its seller sees it; one
 * without files is given a `file` benefit named after it (withFiles),
 * then Buildbase's own files screen (SellerFiles) uploads files into a
 * release of that series and publishes it. The order page already hands
 * a buyer the published files (readOrderView).
 *
 * Everything here goes to Buildbase as the signed-in person, who checks
 * `workspace:selling:manage` on every write; `canManage` (`sell`: the
 * owner and admins) only hides what they couldn't do anyway.
 */
export function DownloadFiles({
  workspaceId,
  canManage,
}: {
  workspaceId: string;
  canManage: boolean;
}) {
  // Downloads and free downloads (downloadProducts keeps only those).
  const { items, loading, error, refetch } = useSellerItems(workspaceId, {
    limit: 50,
  });
  const products = downloadProducts(items);
  return (
    <div data-download-files className="flex min-w-0 flex-col gap-3">
      <p className="m-0">{WORDS.lead}</p>
      {!canManage ? (
        <p className={hint} data-download-files-read-only>
          {WORDS.readOnly}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="m-0" data-download-files-error>
          {WORDS.cantLoad}
        </p>
      ) : loading && products.length === 0 ? (
        <p className={hint}>{WORDS.loading}</p>
      ) : products.length === 0 ? (
        <p className="m-0" data-download-files-none>
          {WORDS.none}
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {products.map((product) => (
            <li key={product.id}>
              <DownloadRow
                workspaceId={workspaceId}
                product={product}
                canManage={canManage}
              />
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => void refetch()}
        className={buttonClasses('outline', 'self-start')}
        data-download-files-refresh
      >
        {WORDS.refresh}
      </button>
    </div>
  );
}

/** One download: closed until opened, so nothing is read before. */
function DownloadRow({
  workspaceId,
  product,
  canManage,
}: {
  workspaceId: string;
  product: DownloadProduct;
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details
      data-download={product.id}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="border-lv-line rounded-app-md border px-4 py-3"
    >
      <summary className="cursor-pointer">
        <span className="font-semibold">{product.title || WORDS.untitled}</span>{' '}
        <span className="text-lv-text-2 text-app-small">
          · {WORDS.status(product.status)}
        </span>
      </summary>
      {open ? (
        <div className="flex min-w-0 flex-col gap-3 pt-3">
          <DownloadFilesOf
            workspaceId={workspaceId}
            product={product}
            canManage={canManage}
          />
        </div>
      ) : null}
    </details>
  );
}

/**
 * The product's files, or the way to give it some. `onAdded` hears the
 * series the moment Buildbase has it, for a form open beside this one that
 * read the product before and saves it whole (#1597).
 */
export function DownloadFilesOf({
  workspaceId,
  product,
  canManage,
  onAdded,
}: {
  workspaceId: string;
  product: DownloadProduct;
  canManage: boolean;
  onAdded?: (series: string) => void;
}) {
  const { item, loading, error, refetch } = useSellerItem(
    workspaceId,
    product.id
  );
  const { save, saving, error: saveError } = useSaveItem(workspaceId);
  const [failed, setFailed] = useState(false);

  if (error)
    return (
      <p role="alert" className="m-0">
        {WORDS.cantLoad}
      </p>
    );
  if (loading || !item) return <p className={hint}>{WORDS.loading}</p>;

  const series = filesSeriesOf(item);
  if (series)
    return (
      <FilesWithRefresh
        workspaceId={workspaceId}
        series={series}
        canManage={canManage}
      />
    );

  const named = seriesFor(item._id);
  const add = async () => {
    if (!named) return;
    setFailed(false);
    // The whole item as it is now, read just above, with the files added:
    // Buildbase saves an item's content whole.
    const saved = await save(
      withFiles(itemDraftOf(item), named, item.title ?? product.title),
      item._id
    );
    if (saved) {
      onAdded?.(filesSeriesOf(saved) ?? named);
      await refetch();
    } else setFailed(true);
  };
  return (
    <div data-download-no-files className="flex flex-col gap-2">
      <p className="m-0">{WORDS.noFilesYet}</p>
      {canManage && named ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => void add()}
          className={buttonClasses('primary', 'self-start')}
          data-download-add-files
        >
          {saving ? WORDS.adding : WORDS.addFiles}
        </button>
      ) : null}
      {failed ? (
        <p role="alert" className="m-0" data-download-add-failed>
          {WORDS.cantAdd}
          {saveError ? ` ${saveError}` : ''}
        </p>
      ) : null}
    </div>
  );
}

/** How many files Buildbase's files screen lists right now. */
const listedFiles = (box: HTMLElement): number =>
  box.querySelectorAll('[data-testid="bb-seller-file-list"] > li').length;

/** Whether Buildbase's files screen shows an error. */
const showsError = (box: HTMLElement): boolean =>
  box.querySelector('[data-testid="bb-seller-files"] [role="alert"]') !== null;

/*
 * Buildbase's files screen, with a way to see a file that was still being
 * checked when its upload ended. The screen then shows "The file is being
 * checked" as an error and doesn't look again. While an error shows, this
 * looks at the seller's files (nextFilesLook) and opens the screen again,
 * by giving it a new key, once Buildbase holds more files than the screen
 * lists; that also clears the error. "Refresh files" does the same by hand.
 * Other errors stay up: the screen opens again only for a file that came.
 */
function FilesWithRefresh({
  workspaceId,
  series,
  canManage,
}: {
  workspaceId: string;
  series: string;
  canManage: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [round, setRound] = useState(0);
  const [watching, setWatching] = useState(false);
  const { files, refetch } = useSellerFiles(workspaceId);

  const reopen = useCallback(() => {
    setWatching(false);
    setRound((r) => r + 1);
  }, []);

  // Notice when the files screen shows an error, and when it goes.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const note = () => setWatching(showsError(el));
    note();
    const seen = new MutationObserver(note);
    seen.observe(el, { childList: true, subtree: true });
    return () => seen.disconnect();
  }, [round]);

  // While it does, look at the seller's files again now and then.
  useEffect(() => {
    if (!watching) return;
    let looks = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      const wait = nextFilesLook(looks);
      if (wait === null) return;
      timer = setTimeout(() => {
        looks += 1;
        void refetch().finally(next);
      }, wait);
    };
    next();
    return () => clearTimeout(timer);
  }, [watching, refetch]);

  // Open the screen again once Buildbase holds a file it doesn't list.
  useEffect(() => {
    const el = box.current;
    if (watching && el && hasUnlistedFiles(files.length, listedFiles(el)))
      reopen();
  }, [watching, files, reopen]);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div ref={box} data-download-series className="min-w-0">
        <SellerFiles
          key={round}
          subject={workspaceId}
          seriesId={series}
          canManage={canManage}
          title={null}
          description={null}
        />
      </div>
      {watching ? (
        <p className={hint} data-download-checking>
          {WORDS.checking}
        </p>
      ) : null}
      <button
        type="button"
        onClick={reopen}
        className={buttonClasses('outline', 'self-start')}
        data-download-refresh-files
      >
        {WORDS.refreshFiles}
      </button>
    </div>
  );
}
