'use client';

import {
  itemDraftOf,
  SellerFiles,
  useSaveItem,
  useSellerItem,
  useSellerItems,
} from '@buildbase/sdk/react';
import { useState } from 'react';
import { buttonClasses } from '@/lib/button';
import {
  DOWNLOAD_TYPE,
  downloadProducts,
  type DownloadProduct,
  filesSeriesOf,
  seriesFor,
  withFiles,
} from '@/lib/selling/download-files';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

const WORDS = CREATOR_SELLING_WORDS.downloadFiles;
const hint = 'text-lv-text-2 text-small m-0';

/*
 * Files buyers download (#779): beside Buildbase's product form, whose
 * "What a buyer gets" has no files, a row for each of the page's
 * downloads. Opening one reads the product as its seller sees it; one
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
  const { items, loading, error, refetch } = useSellerItems(workspaceId, {
    typeKey: DOWNLOAD_TYPE,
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
      className="border-lv-border rounded-tile border-2 px-4 py-3"
    >
      <summary className="cursor-pointer">
        <span className="font-semibold">{product.title || WORDS.untitled}</span>{' '}
        <span className="text-lv-text-2 text-small">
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

/** The product's files, or the way to give it some. */
function DownloadFilesOf({
  workspaceId,
  product,
  canManage,
}: {
  workspaceId: string;
  product: DownloadProduct;
  canManage: boolean;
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
      <div data-download-series className="min-w-0">
        <SellerFiles
          subject={workspaceId}
          seriesId={series}
          canManage={canManage}
          title={null}
          description={null}
        />
      </div>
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
    if (saved) await refetch();
    else setFailed(true);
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
