import { isSafeHref, qrEncode, qrSvg } from '@levuche/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PowerIcon } from '@/components/app-icons';
import { GuideLink } from '@/components/guide-link';
import { SettingRow } from '@/components/setting-row';
import { SiteSettingButton } from '@/components/site-switcher';
import { SiteTabs } from '@/components/site-tabs';
import { BILLING_VIEW } from '@/lib/billing';
import { requireUser } from '@/lib/buildbase';
import { buttonClasses } from '@/lib/button';
import { HOLD_DAYS, siteStore } from '@/lib/db';
import { siteAddress } from '@/lib/handle';
import { emptyLegalForm, legalLinks, readLegal } from '@/lib/legal';
import { policyStanding } from '@/lib/policies';
import { policyStore } from '@/lib/policy-store';
import { shareCard, shareText } from '@/lib/sharing';
import { shortLinkStore } from '@/lib/short-link-store';
import { clicksText, shortLinkAddress } from '@/lib/short-links';
import { appUrl } from '@/lib/site';
import { database, getSite, SITE_EDIT } from '@/lib/sites';
import { setSiteOffline } from '../actions';
import { ChangeHandle } from '../change-handle';
import { DeleteSite } from '../delete-site';
import { PoliciesForm } from '../policies/policies-form';
import { outcome } from '../publish/outcome';
import {
  SearchSetting,
  ShareLookSettings,
  TagLinksSetting,
} from '../sharing-settings';
import { ShortLinks } from '../short-links';
import { EarlierVersions, PrivateLink } from '../versions';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    open?: string | string[];
    done?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Settings for ${site.name}` };
}

/** The rows a link can open, and the parts of More that open More. */
type Row = 'name' | 'sharing' | 'links' | 'policies' | 'payment' | 'more';
const IN_MORE = [
  'team',
  'versions',
  'private',
  'tags',
  'search',
  'visibility',
  'delete',
];

const ROLES: Record<string, string> = {
  admin: 'an admin',
  editor: 'an editor',
  viewer: 'a viewer',
};

/** "Privacy policy, Terms and Refund policy". */
const listed = (names: string[]) =>
  names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
    : names[0];

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** A part of More: a small heading and what it holds. */
function Part({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      data-more={id}
      className="border-lv-border flex scroll-mt-4 flex-col gap-3 border-t-2 pt-4 first:border-t-0 first:pt-0"
    >
      <h2 id={`${id}-heading`} className="text-body m-0 font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A site's Settings (#25): everything set once or rarely, in one list,
 * each row saying what it's set to now. The rows most creators need stay
 * in view; the rest wait under More, closed. Other screens link to a row
 * with ?open=<row>, as First steps does for policies.
 */
export default async function SettingsPage({ params, searchParams }: Props) {
  const { workspaceId } = await params;
  const query = await searchParams;
  const [{ site, role, can, paid, memberNames }, user] = await Promise.all([
    getSite(workspaceId),
    requireUser(),
  ]);
  const store = siteStore(await database(), { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  const [blocks, legal, draft, versions, token, written, shortLinks, held] =
    await Promise.all([
      home ? store.blocks(home.id) : [],
      store.legal(site.id),
      store.draft(site.id),
      store.versions(site.id),
      store.previewToken(site.id),
      policyStore(await database(), { workspaceId }).list(site.id),
      shortLinkStore(await database(), { workspaceId }).list(site.id),
      store.heldHandles(site.id),
    ]);
  const editable = can(SITE_EDIT);
  const address = siteAddress(site.handle);
  const saved = readLegal(legal, isSafeHref);
  const policies = legalLinks(saved, isSafeHref);
  const defaults = shareText({ blocks }, site.handle);
  const live = site.status === 'live';
  // Each short link with its QR code, drawn here so the page sends no
  // encoder to the browser.
  const links = shortLinks.map((link) => {
    const at = shortLinkAddress(address, link.name);
    const svg = qrSvg(qrEncode(at), { title: at });
    return {
      ...link,
      address: at,
      qr: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    };
  });
  const clicks = links.reduce((sum, link) => sum + link.clicks, 0);

  const asked = first(query.open) ?? '';
  const open = (row: Row) =>
    asked === row || (row === 'more' && IN_MORE.includes(asked));
  const said = outcome(first(query.done), {
    offline: site.status === 'offline',
    paid,
    why: undefined,
  });
  const who = (id: string) =>
    id === user.id ? 'you' : (memberNames.get(id) ?? 'a teammate');
  const team = memberNames.size > 1;

  return (
    <>
      <SiteTabs workspaceId={workspaceId} current="settings" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex max-w-2xl flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0">Settings</h1>
          <GuideLink guide="sites" />
        </div>
        <p role="status" className="m-0 font-semibold empty:hidden">
          {said}
        </p>
        {!editable ? (
          <p className="m-0">You can look at this page, but not change it.</p>
        ) : null}

        <div
          data-settings
          className="bg-lv-card border-lv-border rounded-card flex max-w-2xl flex-col border-2 px-5 py-1"
        >
          <SettingRow
            id="name"
            title="Name, picture and address"
            value={`${site.name}, ${address}`}
            open={open('name')}
          >
            <p className="m-0">
              How this page is listed for you and your teammates in Levuche.
              Visitors see the name and photo in your page&apos;s header, which
              you change on the Page tab.
            </p>
            <p className="text-lv-text-2 m-0">
              Your link: <span className="break-all">{address}</span>
            </p>
            <SiteSettingButton tab="general">
              Change name or picture
            </SiteSettingButton>
            <ChangeHandle
              workspaceId={workspaceId}
              handle={site.handle}
              held={held}
              holdDays={HOLD_DAYS}
              admin={role === 'admin' && site.status !== 'paused'}
            />
          </SettingRow>

          <SettingRow
            id="sharing"
            title="How your link looks when shared"
            value={home?.shareTitle || defaults.title}
            open={open('sharing')}
          >
            <ShareLookSettings
              workspaceId={workspaceId}
              editable={editable}
              card={shareCard({ blocks }, draft?.theme ?? {}, {
                handle: site.handle,
                base: `https://${address}`,
              })}
              defaults={defaults}
              title={home?.shareTitle ?? null}
              description={home?.shareDescription ?? null}
            />
          </SettingRow>

          <SettingRow
            id="links"
            title="Short links and QR codes"
            value={
              links.length
                ? `${links.length} ${links.length === 1 ? 'link' : 'links'}, ${clicksText(clicks)}`
                : 'None yet'
            }
            open={open('links')}
          >
            <ShortLinks
              workspaceId={workspaceId}
              editable={editable}
              address={address}
              live={live}
              links={links}
            />
          </SettingRow>

          <SettingRow
            id="policies"
            title="Your policies"
            value={
              [
                written.length ? listed(written.map((one) => one.title)) : null,
                policies.length
                  ? `${listed(policies.map((one) => one.label))} linked`
                  : null,
              ]
                .filter(Boolean)
                .join('. ') || 'None yet'
            }
            open={open('policies')}
          >
            <p className="m-0">
              Write your policies here, such as a Privacy policy and Terms, or
              link to ones you already have. Your page lists them at the bottom,
              and Levuche’s own terms, privacy and cookie policy follow in small
              print. Changes show on your page once you publish.
            </p>
            {written.length ? (
              <ul
                data-policies
                className="m-0 flex list-none flex-col gap-2 p-0"
              >
                {written.map((one) => {
                  const standing = policyStanding(one);
                  return (
                    <li
                      key={one.id}
                      className="border-lv-border rounded-tile flex flex-col gap-1 border-2 p-3"
                    >
                      <Link
                        href={`/sites/${workspaceId}/policies/${one.id}`}
                        className="text-lv-link font-semibold break-words underline-offset-4 hover:underline"
                      >
                        {one.title}
                      </Link>
                      <span className="text-lv-text-2 text-small break-all">
                        {address}/{one.slug}
                      </span>
                      <span className="text-small">{standing.live}</span>
                      {standing.newer ? (
                        <span className="text-lv-text-2 text-small">
                          Newer: {standing.newer}
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {editable ? (
              <Link
                href={`/sites/${workspaceId}/policies/new`}
                className={buttonClasses('outline', 'self-start')}
              >
                New policy
              </Link>
            ) : null}
            <h3 className="text-body m-0 mt-2 font-semibold">
              Links to policies on another site
            </h3>
            {editable ? (
              <PoliciesForm
                workspaceId={workspaceId}
                initial={emptyLegalForm(saved)}
              />
            ) : policies.length ? (
              <ul className="m-0 flex flex-col gap-2 pl-5">
                {policies.map((one) => (
                  <li key={one.kind}>
                    <span className="font-semibold">{one.label}:</span>{' '}
                    <a
                      href={one.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-lv-link font-semibold break-all underline underline-offset-4"
                    >
                      {one.href}
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0">This page doesn’t link to any policies yet.</p>
            )}
          </SettingRow>

          {can(BILLING_VIEW) ? (
            <SettingRow
              id="payment"
              title="Payment"
              value={paid ? 'Bought' : 'Not bought yet'}
              open={open('payment')}
            >
              <p className="m-0">
                {paid
                  ? 'Your page is bought. Your receipts are kept with your payment details.'
                  : 'Building your page and the private link are free. You buy your page when you first publish it.'}
              </p>
              <SiteSettingButton tab="subscription">
                Payment and receipts
              </SiteSettingButton>
            </SettingRow>
          ) : null}

          <SettingRow
            id="more"
            title="More"
            value="Team, earlier versions, private link, search, taking your page down and deleting it"
            open={open('more')}
          >
            <Part id="team" title="Team">
              <p className="m-0">
                {team
                  ? `You’re ${ROLES[role] ?? `a ${role}`} on this page.`
                  : 'Only you work on this page. Invite someone to help edit it.'}
              </p>
              <SiteSettingButton tab="users">
                {team ? 'Teammates' : 'Invite a teammate'}
              </SiteSettingButton>
            </Part>

            <Part id="versions" title="Earlier versions">
              <EarlierVersions
                workspaceId={workspaceId}
                site={site}
                versions={versions}
                editable={editable}
                who={who}
              />
            </Part>

            <Part id="private" title="Private link to show someone">
              <PrivateLink
                workspaceId={workspaceId}
                previewUrl={token ? `${appUrl}/draft/${token}` : null}
                editable={editable}
              />
            </Part>

            <Part id="tags" title="See which apps people came from">
              <TagLinksSetting
                workspaceId={workspaceId}
                editable={editable}
                tagLinks={site.tagLinks}
              />
            </Part>

            <Part id="search" title="Search engines">
              <SearchSetting
                workspaceId={workspaceId}
                editable={editable}
                hideFromSearch={site.hideFromSearch}
              />
            </Part>

            {role === 'admin' && (live || site.status === 'offline') ? (
              <Part
                id="visibility"
                title={live ? 'Take your page down' : 'Put your page back'}
              >
                <form
                  action={setSiteOffline}
                  className="flex flex-col items-start gap-3"
                >
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="offline" value={String(live)} />
                  <p className="m-0">
                    {live
                      ? 'Visitors see that your page isn’t available until you put it back. Nothing is deleted.'
                      : 'Your last published version goes live again at the same link.'}
                  </p>
                  <button
                    type="submit"
                    className={buttonClasses(live ? 'danger' : 'outline')}
                  >
                    <PowerIcon />
                    {live ? 'Take your page down' : 'Put back online'}
                  </button>
                </form>
              </Part>
            ) : null}

            {role === 'admin' ? (
              <Part id="delete" title="Delete this page">
                <DeleteSite
                  workspaceId={workspaceId}
                  handle={site.handle}
                  paid={paid}
                />
              </Part>
            ) : null}
          </SettingRow>
        </div>
      </main>
    </>
  );
}
