import { CopyAddress } from '@/components/copy-address';
import { buttonClasses } from '@/lib/button';
import type { Site, VersionInfo } from '@/lib/db';
import { rollbackSite, setPreviewLink } from './publish/actions';

const when = (iso: string) =>
  `${new Date(iso).toLocaleString('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  })} UTC`;

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * Earlier versions of the page (#21), newest first, each with who published
 * it and when, and a way to go back to it. In Settings, under More: most
 * creators never need it, and it's there when they do.
 */
export function EarlierVersions({
  workspaceId,
  site,
  versions,
  editable,
  who,
}: {
  workspaceId: string;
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
  return (
    <ol className="m-0 flex list-none flex-col gap-3 p-0">
      {versions.map((version) => {
        const isLive = version.number === site.liveVersion;
        return (
          <li
            key={version.number}
            data-version={version.number}
            className="border-lv-border rounded-tile flex flex-wrap items-center justify-between gap-3 border-2 p-3"
          >
            <div className="flex flex-col gap-1">
              <p className="m-0 font-semibold">
                Version {version.number}
                {isLive ? (
                  <span className="bg-lv-success-bg text-lv-success text-small ml-2 rounded-full px-3 py-0.5 font-bold">
                    {site.status === 'offline' ? 'Ready' : 'Live'}
                  </span>
                ) : null}
              </p>
              {version.note ? <p className="m-0">{version.note}</p> : null}
              {version.policies.length ? (
                <p data-version-policies className="text-small m-0">
                  Policies:{' '}
                  {version.policies
                    .map((one) => `${one.title}, version ${one.number}`)
                    .join('; ')}
                </p>
              ) : null}
              <p className="text-lv-text-2 text-small m-0">
                Published by {who(version.publishedBy)},{' '}
                <time dateTime={version.publishedAt}>
                  {when(version.publishedAt)}
                </time>
              </p>
            </div>
            {editable && !isLive && site.liveVersion !== null && canPublish ? (
              <form action={rollbackSite}>
                <input type="hidden" name="workspaceId" value={workspaceId} />
                <input type="hidden" name="number" value={version.number} />
                <button
                  type="submit"
                  className={buttonClasses('outline')}
                  aria-label={`Go back to version ${version.number}`}
                >
                  Go back to this one
                </button>
              </form>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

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
