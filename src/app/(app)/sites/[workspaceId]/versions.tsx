import { CopyAddress } from '@/components/copy-address';
import { LocalTime } from '@/components/local-time';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
} from '@/components/data-table';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { viewPath } from '@/lib/page-view';
import { pageOf } from '@/lib/table';
import type { Site, VersionInfo } from '@/lib/db';
import type { PreviewDays } from '@/lib/preview-link';
import { rollbackSite, setPreviewLink } from './publish/actions';

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * Earlier versions of the page (#21), newest first, each with who published
 * it and when, and a way to go back to it. Only the last ten and the live
 * one keep their pictures (KEPT_VERSIONS, #1201): older ones say they are
 * too old to go back to. In Settings, under More: most
 * creators never need it, and it's there when they do.
 */
export function EarlierVersions({
  workspaceId,
  site,
  versions,
  editable,
  who,
  page = 1,
}: {
  workspaceId: string;
  /** Which page of versions shows (?vpage=). */
  page?: number;
  site: Pick<Site, 'status' | 'liveVersion'>;
  versions: VersionInfo[];
  editable: boolean;
  who: (userId: string) => string;
}) {
  const canPublish = ['unpublished', 'live', 'offline'].includes(site.status);
  if (versions.length === 0)
    return (
      <p className="m-0">Each time you publish, a version is kept here.</p>
    );
  const shown = pageOf(versions, page, VERSIONS_PER_PAGE);
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0">
        <a href={viewPath(workspaceId)} data-view-open className={link}>
          Look at your draft and each version
        </a>{' '}
        on a phone, tablet or computer before you publish or go back to one.
      </p>
      <Table label="Earlier versions" stack data-versions>
        <TableCaption>Earlier versions</TableCaption>
        <TableHeader>
          <tr>
            <TableHead>Version</TableHead>
            <TableHead>Note</TableHead>
            <TableHead>Published</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </tr>
        </TableHeader>
        <TableBody>
          {shown.rows.map((version) => {
            const isLive = version.number === site.liveVersion;
            return (
              <TableRow key={version.number} data-version={version.number}>
                <TableCell className="font-semibold whitespace-nowrap">
                  Version {version.number}
                  {isLive ? (
                    <span className="bg-lv-success-soft text-lv-success text-app-small ml-2 rounded-full px-3 py-0.5 font-semibold">
                      {site.status === 'offline' ? 'Ready' : 'Live'}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell label="Note" className="break-words">
                  {version.note ? (
                    <p className="m-0">{version.note}</p>
                  ) : (
                    <span className="text-lv-text-3">–</span>
                  )}
                  {version.policies.length ? (
                    <p
                      data-version-policies
                      className="text-app-small text-lv-text-2 m-0 mt-1"
                    >
                      Policies:{' '}
                      {version.policies
                        .map((one) => `${one.title}, version ${one.number}`)
                        .join('; ')}
                    </p>
                  ) : null}
                </TableCell>
                <TableCell
                  label="Published"
                  className="text-lv-text-2 text-app-small"
                >
                  Published by {who(version.publishedBy)},{' '}
                  <LocalTime iso={version.publishedAt} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
                    {/* Look before going back (the Preview screen): every
                      role, for a version that keeps its pictures. */}
                    {version.canGoBack ? (
                      <a
                        href={viewPath(workspaceId, version.number)}
                        data-view-version={version.number}
                        className={link}
                        aria-label={`Look at it, version ${version.number}`}
                      >
                        Look at it
                      </a>
                    ) : null}
                    {editable &&
                    !isLive &&
                    site.liveVersion !== null &&
                    canPublish &&
                    !version.canGoBack ? (
                      <span
                        data-version-too-old
                        className="text-lv-text-2 text-app-small"
                      >
                        Too old to go back to
                      </span>
                    ) : editable &&
                      !isLive &&
                      site.liveVersion !== null &&
                      canPublish ? (
                      <form action={rollbackSite}>
                        <input
                          type="hidden"
                          name="workspaceId"
                          value={workspaceId}
                        />
                        <input
                          type="hidden"
                          name="number"
                          value={version.number}
                        />
                        <PressOnce
                          busy="Going back…"
                          className={buttonClasses(
                            'outline',
                            'whitespace-nowrap'
                          )}
                          aria-label={`Go back to this one, version ${version.number}`}
                        >
                          Go back to this one
                        </PressOnce>
                      </form>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {shown.pages > 1 ? (
        <TablePagination
          query={{ q: '', state: '', page: shown.page }}
          href={({ page: to }) =>
            `/sites/${workspaceId}/settings?open=versions${to && to > 1 ? `&vpage=${to}` : ''}#versions`
          }
          shown={shown}
          noun="versions"
        />
      ) : null}
    </div>
  );
}

/** Versions on one page of Earlier versions (#945), newest first. */
const VERSIONS_PER_PAGE = 10;

/**
 * The preview link (src/lib/preview-link.ts): anyone with it sees the
 * draft as visitors would, until it ends, with a "Preview only" badge. A
 * day, or a week for showing a client; a new link ends the one before.
 * While an old private link at the app's /draft address still works, a
 * note says when it stops.
 */
export function PreviewLinkSetting({
  workspaceId,
  preview,
  oldLink,
  editable,
}: {
  workspaceId: string;
  /** The link working now, with its full address. */
  preview: { address: string; endsAt: string } | null;
  /** An old /draft link still working, until endsAt. */
  oldLink: { address: string; endsAt: string } | null;
  editable: boolean;
}) {
  const make = (days: PreviewDays, label: string) => (
    <form action={setPreviewLink}>
      <input type="hidden" name="workspaceId" value={workspaceId} />
      <input type="hidden" name="do" value="make" />
      <input type="hidden" name="days" value={days} />
      <PressOnce
        busy="Making the link…"
        data-make-preview={days}
        className={buttonClasses(preview ? 'outline' : 'primary')}
      >
        {label}
      </PressOnce>
    </form>
  );
  return (
    <div data-preview-link className="flex flex-col gap-3">
      <p className="m-0">
        Show your page to someone before it&apos;s live. Anyone with the link
        sees your latest changes, marked as a preview, until the link ends.
        Forms don&apos;t send and nothing can be bought there. Search engines
        never show it.
      </p>
      {oldLink ? (
        <p
          data-old-preview-link
          className="bg-lv-surface-2 rounded-app-md m-0 px-3 py-2"
        >
          Your old private link, {oldLink.address}, stops working on{' '}
          <LocalTime iso={oldLink.endsAt} />. Send a new preview link to anyone
          who still uses it.
        </p>
      ) : null}
      {preview ? (
        <>
          <p className="m-0 break-all">
            <a
              href={preview.address}
              target="_blank"
              rel="noopener"
              className={link}
            >
              {preview.address}
            </a>
          </p>
          <p data-preview-ends className="text-lv-text-2 m-0">
            Ends <LocalTime iso={preview.endsAt} />.
          </p>
          <CopyAddress address={preview.address} url={preview.address} />
        </>
      ) : (
        <p className="text-lv-text-2 m-0">No preview link is working now.</p>
      )}
      {editable ? (
        <>
          {preview ? (
            <p className="m-0">
              A new link ends this one, and anyone you sent it to can&apos;t
              open it any more.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {make(1, preview ? 'New link for a day' : 'Make a link for a day')}
            {make(
              7,
              preview ? 'New link for a week' : 'Make a link for a week'
            )}
            {preview || oldLink ? (
              <form action={setPreviewLink}>
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="do" value="end" />
                <PressOnce
                  busy="Ending the link…"
                  className={buttonClasses('quiet')}
                >
                  End the link now
                </PressOnce>
              </form>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
