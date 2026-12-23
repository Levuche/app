import type { Metadata } from 'next';
import Link from 'next/link';
import { GuideLink } from '@/components/guide-link';
import { LocalTime } from '@/components/local-time';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { hasDraftChanges, siteStore, type VersionInfo } from '@/lib/db';
import {
  readScreen,
  readShown,
  type Shown,
  viewFramePath,
  viewPath,
} from '@/lib/page-view';
import { database, getSite, SITE_EDIT, SITE_PUBLISH } from '@/lib/sites';
import { rollbackSite } from '../publish/actions';
import { outcome } from '../publish/outcome';
import { ShownSelect, ViewFrame } from './view-frame';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Preview ${site.name}` };
}

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * The Preview screen (src/lib/page-view.ts): the draft, the live version
 * and each earlier one, drawn as visitors would see them, on a phone, a
 * tablet or a computer, for everyone on the page's team (membership, as
 * Earlier versions). The last ten and the live one can be opened; older
 * ones stay in the list, but their pictures are cleared (KEPT_VERSIONS,
 * #1201). Go back to this version is here too, for those who may publish.
 * A preview link (src/lib/preview-link.ts) shows only the draft, never
 * this screen.
 */
export default async function ViewScreen({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const { site, can, who } = await getSite(workspaceId);
  const store = siteStore(await database(), { workspaceId });
  const asked: Shown = readShown(query.show) ?? 'draft';
  const screen = readScreen(query.screen);
  const [versions, found] = await Promise.all([
    store.versions(site.id),
    store.shown(site.id, asked),
  ]);
  const live = site.liveVersion;
  // What's picked: the draft or a version's number (live is its number).
  const picked: 'draft' | number | null = asked === 'live' ? live : asked;
  const version =
    typeof picked === 'number'
      ? versions.find((one) => one.number === picked)
      : undefined;
  const offline = site.status === 'offline';
  const said = outcome(first(query.done), {
    offline,
    paid: true,
    why: undefined,
  });
  const keep = (to: 'draft' | number) => {
    const path = viewPath(workspaceId, to);
    return screen === 'phone'
      ? path
      : `${path}${path.includes('?') ? '&' : '?'}screen=${screen}`;
  };
  const liveWord = offline ? 'Ready' : 'Live';
  const nameOf = (one: VersionInfo) =>
    `Version ${one.number}${one.number === live ? `, ${liveWord.toLowerCase()}` : ''}`;
  const canGoBack =
    can(SITE_PUBLISH) &&
    !site.showcaseFor &&
    live !== null &&
    ['live', 'offline'].includes(site.status) &&
    version !== undefined &&
    version.number !== live &&
    version.canGoBack;

  return (
    <main className="font-app flex w-full flex-1 flex-col gap-4 p-4 md:p-6">
      <ScreenHeader title="Preview" actions={<GuideLink guide="versions" />} />
      <p role="status" className="m-0 font-semibold empty:hidden">
        {said}
      </p>
      <div className="flex min-w-0 flex-col gap-6 lg:flex-row lg:items-start">
        {/* What to look at: a list beside the page from 1024 px, a select
            above it on narrower screens. */}
        <nav
          aria-label="Draft and versions"
          data-view-picker
          className="bg-lv-surface border-lv-line rounded-app-lg hidden w-72 shrink-0 flex-col border p-2 lg:flex"
        >
          <ul className="m-0 flex max-h-[70vh] list-none flex-col gap-0.5 overflow-y-auto p-0">
            <li>
              <Pick
                href={keep('draft')}
                current={picked === 'draft'}
                title="Your draft"
                line={
                  live === null
                    ? 'Not published yet'
                    : hasDraftChanges(site)
                      ? 'With changes not published yet'
                      : 'The same as the live version'
                }
                data-view-pick="draft"
              />
            </li>
            {versions.map((one) => (
              <li key={one.number}>
                {one.canGoBack ? (
                  <Pick
                    href={keep(one.number)}
                    current={picked === one.number}
                    title={`Version ${one.number}`}
                    badge={one.number === live ? liveWord : undefined}
                    line={<LocalTime iso={one.publishedAt} />}
                    data-view-pick={one.number}
                  />
                ) : (
                  <div
                    data-view-pick={one.number}
                    data-view-too-old
                    className="text-lv-text-3 rounded-app-md flex flex-col px-3 py-2"
                  >
                    <span className="text-app-label">Version {one.number}</span>
                    <span className="text-app-small">
                      Too old to show: its pictures are cleared
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <div className="lg:hidden">
          <ShownSelect
            value={String(picked ?? 'draft')}
            options={[
              { value: 'draft', label: 'Your draft' },
              ...versions.map((one) => ({
                value: String(one.number),
                label: one.canGoBack
                  ? nameOf(one)
                  : `Version ${one.number} (too old to show)`,
                disabled: !one.canGoBack,
              })),
            ]}
          />
        </div>

        <section
          aria-labelledby="view-shown"
          data-view-shown={picked ?? 'none'}
          className="flex min-w-0 flex-1 flex-col gap-3"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h2
                id="view-shown"
                className="text-app-heading text-lv-text m-0 flex flex-wrap items-center gap-2"
              >
                {picked === 'draft'
                  ? 'Your draft'
                  : picked === null
                    ? 'Nothing is live yet'
                    : `Version ${picked}`}
                {typeof picked === 'number' && picked === live ? (
                  <span className="bg-lv-success-soft text-lv-success text-app-small rounded-full px-3 py-0.5 font-semibold">
                    {liveWord}
                  </span>
                ) : null}
              </h2>
              {picked === 'draft' ? (
                <p className="text-lv-text-2 text-app-small m-0">
                  {live === null
                    ? 'Visitors see this once you publish.'
                    : hasDraftChanges(site)
                      ? `Your changes since version ${live}. Visitors see them once you publish.`
                      : `No changes since version ${live}, the one visitors see.`}
                </p>
              ) : version ? (
                <>
                  <p className="text-lv-text-2 text-app-small m-0">
                    Published by {who(version.publishedBy)},{' '}
                    <LocalTime iso={version.publishedAt} />
                  </p>
                  {version.note ? (
                    <p className="m-0 break-words">{version.note}</p>
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {picked === 'draft' && can(SITE_EDIT) ? (
                <Link
                  href={`/sites/${workspaceId}/edit`}
                  className={buttonClasses('outline')}
                >
                  Edit
                </Link>
              ) : null}
              {picked === 'draft' && can(SITE_PUBLISH) && !site.showcaseFor ? (
                <Link
                  href={`/sites/${workspaceId}/publish`}
                  className={buttonClasses('primary')}
                >
                  Publish
                </Link>
              ) : null}
              {canGoBack ? (
                <form action={rollbackSite}>
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="number" value={String(picked)} />
                  <input type="hidden" name="from" value="view" />
                  <PressOnce
                    busy="Going back…"
                    data-view-go-back
                    className={buttonClasses('outline', 'whitespace-nowrap')}
                  >
                    Go back to this version
                  </PressOnce>
                </form>
              ) : null}
            </div>
          </div>

          {found?.kind === 'shown' && picked !== null ? (
            <ViewFrame
              src={viewFramePath(workspaceId, picked)}
              title={
                picked === 'draft'
                  ? 'Your draft, as visitors would see it'
                  : `Version ${picked}, as visitors would see it`
              }
              screen={screen}
            />
          ) : (
            <p data-view-none className="m-0">
              {found?.kind === 'too-old'
                ? `Version ${picked}’s pictures were cleared to free your page’s storage, so it can’t be shown or go live again. Only your last 10 versions and the live one keep them.`
                : picked === null
                  ? 'Your page isn’t published yet. Look at your draft instead.'
                  : `There’s no version ${picked}.`}{' '}
              {found?.kind !== 'too-old' ? (
                <Link href={keep('draft')} className={link}>
                  See your draft
                </Link>
              ) : null}
            </p>
          )}
          {picked === 'draft' ? (
            <p className="text-lv-text-2 text-app-small m-0">
              Only your team sees this screen. To show someone else, send a{' '}
              <Link
                href={`/sites/${workspaceId}/settings?open=private#private`}
                className={link}
              >
                preview link
              </Link>
              .
            </p>
          ) : null}
        </section>
      </div>
    </main>
  );
}

/** One entry of the picker: a link, marked as the one shown. */
function Pick({
  href,
  current,
  title,
  line,
  badge,
  ...data
}: {
  href: string;
  current: boolean;
  title: string;
  line: React.ReactNode;
  badge?: string;
} & Record<`data-${string}`, string | number | boolean>) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      {...data}
      className="text-lv-text rounded-app-md hover:bg-lv-surface-2 aria-[current=page]:bg-lv-brand-soft focus-visible:outline-lv-focus flex flex-col px-3 py-2 no-underline focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <span className="text-app-label flex items-center gap-2 font-semibold">
        {title}
        {badge ? (
          <span className="bg-lv-success-soft text-lv-success text-app-small rounded-full px-2 py-0.5 font-semibold">
            {badge}
          </span>
        ) : null}
      </span>
      <span className="text-app-small text-lv-text-2">{line}</span>
    </Link>
  );
}
