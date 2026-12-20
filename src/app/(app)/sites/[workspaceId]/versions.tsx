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
import { buttonClasses } from '@/lib/button';
import { pageOf } from '@/lib/table';
import type { Site, VersionInfo } from '@/lib/db';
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
                      <button
                        type="submit"
                        className={buttonClasses(
                          'outline',
                          'whitespace-nowrap'
                        )}
                        aria-label={`Go back to this one, version ${version.number}`}
                      >
                        Go back to this one
                      </button>
                    </form>
                  ) : null}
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
 * The private link to the draft (#21): anyone with it sees the page before
 * it's published, and turning it off stops it working.
 */
export function PrivateLink({
  workspaceId,
  previewUrl,
  editable,
}: {
  workspaceId: string;
  previewUrl: string | null;
  editable: boolean;
}) {
  return (
    <div data-preview-link className="flex flex-col gap-3">
      <p className="m-0">
        Show your page to someone before it&apos;s live. Anyone with this link
        sees your latest changes; search engines never show it. Turning it off
        stops the link working.
      </p>
      {previewUrl ? (
        <>
          <p className="m-0 break-all">
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener"
              className={link}
            >
              {previewUrl}
            </a>
          </p>
          <CopyAddress address={previewUrl} url={previewUrl} />
        </>
      ) : null}
      {editable ? (
        <form action={setPreviewLink}>
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <input type="hidden" name="on" value={String(!previewUrl)} />
          <button type="submit" className={buttonClasses('outline')}>
            {previewUrl
              ? 'Turn off the private link'
              : 'Turn on a private link'}
          </button>
        </form>
      ) : null}
    </div>
  );
}
