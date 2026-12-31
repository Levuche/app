import type { Metadata } from 'next';
import Link from 'next/link';
import { GuideLink } from '@/components/guide-link';
import { LocalTime } from '@/components/local-time';
import { Allowed } from '@/components/role-notice';
import { buttonClasses } from '@/lib/button';
import { domainStore } from '@/lib/domain-store';
import { domainState } from '@/lib/domains';
import {
  pageTools,
  type ToolChange,
  type ToolName,
  TOOLS,
  testAddress,
  TOOLS_PAGE,
} from '@/lib/page-tools';
import { sitesAddress, timeLeft } from '@/lib/preview-link';
import { database, getSite } from '@/lib/sites';
import { TestLink, ToolCards, type ToolView, Wish } from './tool-cards';

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Tools for ${site.name}` };
}

const FOR: { title: string; tools: ToolName[] }[] = [
  { title: 'Talk to your visitors', tools: ['crisp'] },
  {
    title: 'See who visits',
    tools: ['google-analytics', 'plausible', 'clarity'],
  },
  {
    title: 'See which ads work',
    tools: ['meta-pixel', 'tiktok-pixel', 'pinterest-tag'],
  },
];

const CHANGES: Record<ToolChange, string> = {
  added: 'added',
  changed: 'got a new ID',
  on: 'turned on',
  off: 'turned off',
  removed: 'removed',
};

/**
 * The tools on a page (src/lib/page-tools.ts), on their own screen under
 * Settings: turn one on by its ID, off again, and see who changed what.
 * Everyone on the team sees what's on, since visitors can too; only the
 * owner and admins change it (`pageTools`).
 */
export default async function ToolsPage({ params }: Props) {
  const { workspaceId } = await params;
  const access = await getSite(workspaceId);
  const { site, allows, memberNames } = access;
  const may = allows('pageTools');
  const db = await database();
  const store = pageTools(db, site.id);
  const [saved, stops, changes, wished, domain, test] = await Promise.all([
    store.list(),
    store.stops(),
    store.changes(),
    store.wished(),
    domainStore(db, site.id).get(),
    may ? store.test() : null,
  ]);
  const ready = domain !== null && domainState(domain) === 'live';
  const views = new Map(
    (Object.keys(TOOLS) as ToolName[]).map((tool): [ToolName, ToolView] => {
      const one = saved.find((row) => row.tool === tool);
      return [
        tool,
        {
          tool,
          saved: one
            ? {
                value: one.value,
                on: one.on,
                addedAt: one.addedAt,
                by: memberNames.get(one.addedBy) ?? null,
              }
            : null,
          stopped: stops.all || stops.tools.includes(tool),
        },
      ];
    })
  );
  const nameOf = (who: string) => memberNames.get(who) ?? 'someone who left';

  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex max-w-180 flex-col gap-2">
        <Link
          href={`/sites/${workspaceId}/settings?open=tools`}
          className="text-app-small self-start font-semibold underline"
        >
          Back to Settings
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Tools for your page
        </h1>
        <p className="m-0">
          Add a chat button, count visits or see which ads work. Paste the ID
          from your account there, and Levuche does the rest.
        </p>
        <GuideLink guide="page-tools" className="-ml-3 self-start" />
      </div>
      {ready ? null : (
        <section
          data-tools-domain
          aria-label="Your own domain"
          className="bg-lv-surface-2 border-lv-line rounded-app-lg flex max-w-180 flex-col items-start gap-3 border p-5"
        >
          <p className="m-0 font-semibold">
            Tools run on your own domain, such as www.yourname.com.
          </p>
          <p className="m-0">
            {domain
              ? 'Your domain isn’t ready yet. You can set your tools up now, and they start when it is.'
              : 'They come with it at no extra cost. You can set them up now, and they start once your domain is ready.'}
          </p>
          <Link
            href={`/sites/${workspaceId}/domain`}
            className={buttonClasses('outline')}
          >
            {domain ? 'See your domain' : 'Get your own domain'}
          </Link>
          {may && !domain ? (
            <Wish workspaceId={workspaceId} wished={wished} />
          ) : null}
        </section>
      )}
      {may ? null : <Allowed access={access} action="pageTools" />}
      <ToolCards
        workspaceId={workspaceId}
        groups={FOR.map(({ title, tools }) => ({
          title,
          tools: tools.map((tool) => views.get(tool)!),
        }))}
        ready={ready}
        may={may}
      />
      {may && !ready ? (
        <TestLink
          workspaceId={workspaceId}
          link={
            test
              ? {
                  href: testAddress(sitesAddress(site.handle), test.code),
                  left: timeLeft(test.endsAt),
                }
              : null
          }
        />
      ) : null}
      <section
        aria-labelledby="visitors-heading"
        className="flex max-w-180 flex-col gap-3"
      >
        <h2
          id="visitors-heading"
          className="text-app-title text-lv-text m-0 font-semibold"
        >
          What your visitors see
        </h2>
        <p className="m-0">
          Levuche asks visitors for a yes before a tool that uses cookies loads,
          and lets them change their mind. It adds a “Cookies and tools” page to
          your footer that says what each tool gets, and puts the same words
          under the Privacy policy you wrote here. You don’t have to write
          anything.
        </p>
        <p className="m-0">
          If your Privacy policy is on another site, name your tools there
          yourself.
        </p>
        {ready && saved.some((one) => one.on) && !stops.all ? (
          <a
            href={`https://${domain.hostname}/${TOOLS_PAGE}`}
            target="_blank"
            rel="noreferrer"
            className={buttonClasses('outline', 'self-start')}
          >
            See that page
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
        ) : null}
        <p className="m-0">
          Tools can’t see your orders, or what people write in your forms.
        </p>
      </section>
      <section
        aria-labelledby="google-heading"
        className="flex max-w-180 flex-col items-start gap-3"
      >
        <h2
          id="google-heading"
          className="text-app-title text-lv-text m-0 font-semibold"
        >
          Google Search Console
        </h2>
        <p className="m-0">
          It shows what people search for when they find you on Google. It needs
          no domain, and it’s in your page’s Settings.
        </p>
        <Link
          href={`/sites/${workspaceId}/settings?open=search-console`}
          className={buttonClasses('outline')}
        >
          Set up Search Console
        </Link>
      </section>
      {changes.length ? (
        <section
          aria-labelledby="changes-heading"
          className="flex max-w-180 flex-col gap-3"
        >
          <h2
            id="changes-heading"
            className="text-app-title text-lv-text m-0 font-semibold"
          >
            Last changes
          </h2>
          <ul
            data-tool-changes
            className="bg-lv-surface border-lv-line rounded-app-lg m-0 flex list-none flex-col border p-0"
          >
            {changes.map(({ id, tool, what, who, at }) => (
              <li
                key={id}
                className="border-lv-line flex flex-col gap-1 border-t p-4 first:border-t-0"
              >
                <span className="font-semibold">
                  {TOOLS[tool].name} {CHANGES[what]}
                </span>
                <span className="text-lv-text-2 text-app-small">
                  <LocalTime iso={at} />, by {nameOf(who)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
