import Link from 'next/link';
import { TrackedSubmit } from '@/components/tracked-submit';
import { TrackOutcome } from '@/components/track-outcome';
import { colorHex, isSafeHref, SCHEME_COLORS } from '@levuche/ui';
import type { Metadata } from 'next';
import { PowerIcon } from '@/components/app-icons';
import { GuideLink } from '@/components/guide-link';
import { SettingRow } from '@/components/setting-row';
import { SiteSettingButton } from '@/components/site-switcher';
import { SiteTabs } from '@/components/site-tabs';
import { buttonClasses } from '@/lib/button';
import { HOLD_DAYS, siteStore } from '@/lib/db';
import { footerSummary, readFooter } from '@/lib/footer';
import { siteAddress } from '@/lib/handle';
import { domainStore } from '@/lib/domain-store';
import { domainState } from '@/lib/domains';
import { aRole, ROLES_IN_A_LINE } from '@/lib/permissions';
import { LEGAL_HINTS, LEGAL_KINDS, LEGAL_LABELS, readLegal } from '@/lib/legal';
import { badgeOutcome, badgeShown } from '@/lib/badge';
import { packOutcome, PACKS, packsShown } from '@/lib/packs';
import { MAX_POLICIES, policyState } from '@/lib/policies';
import { policyStore } from '@/lib/policy-store';
import { designColors, designScheme, readDesign } from '@/lib/design';
import {
  barColorHex,
  NO_SHARING_LOOK,
  readSharingLook,
  shareCard,
  shareText,
} from '@/lib/sharing';
import { shortLinkStore } from '@/lib/short-link-store';
import { clicksText, shortLinkAddress } from '@/lib/short-links';
import { appUrl } from '@/lib/site';
import {
  database,
  getSite,
  listAddOns,
  SITE_EDIT,
  SITE_MANAGE,
  SITE_PUBLISH,
} from '@/lib/sites';
import { BIO_PLACES, bioAddress } from '@/lib/bio-links';
import { qrDataAddress } from '@/lib/qr-codes';
import { setSiteOffline } from '../actions';
import { ChangeHandle } from '../change-handle';
import { DeleteSite } from '../delete-site';
import { BadgeSetting } from '../badge-setting';
import { FooterSettings } from '../footer-settings';
import { LeavePage } from '../leave-page';
import {
  type KindCard,
  type PageCard,
  PolicyCards,
  type WrittenCard,
} from '../policies/policy-cards';
import { outcome } from '../publish/outcome';
import { SellingSettingsRow } from '../selling/settings-row';
import {
  SearchSetting,
  ShareLookSettings,
  TagLinksSetting,
} from '../sharing-settings';
import { packsValue, SectionPacks } from '../section-packs';
import { ShortLinks } from '../short-links';
import { BioLinks } from '../bio-links';
import { EarlierVersions, PrivateLink } from '../versions';
import { Allowed, ReadOnlyNotice } from '@/components/role-notice';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    open?: string | string[];
    done?: string | string[];
    pack?: string | string[];
    why?: string | string[];
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return { title: `Settings for ${site.name}` };
}

/** The rows a link can open, and the parts of More that open More. */
type Row =
  | 'name'
  | 'domain'
  | 'sharing'
  | 'links'
  | 'bio-links'
  | 'policies'
  | 'footer'
  | 'payment'
  | 'selling'
  | 'packs'
  | 'team'
  | 'more';
const IN_MORE = [
  'versions',
  'private',
  'tags',
  'search',
  'visibility',
  'delete',
];

/** The line with its first letter a capital. */
const capitalised = (line: string) => line[0].toUpperCase() + line.slice(1);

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
  const access = await getSite(workspaceId);
  const {
    site,
    role,
    isOwner,
    can,
    allows,
    paid,
    packs,
    noBadge,
    memberNames,
    ownerName,
    who,
  } = access;
  const store = siteStore(await database(), { workspaceId });
  const home = (await store.pages(site.id)).find((page) => page.isHome);
  // Prices only for packs the page can still buy; none when what it owns
  // can't be read (fail closed).
  const pricesWanted =
    (packs.known && PACKS.some((pack) => !packs.owned.has(pack))) ||
    noBadge !== null;
  const [
    blocks,
    legal,
    draft,
    versions,
    token,
    written,
    shortLinks,
    held,
    offers,
    storedLook,
    domain,
    inspired,
  ] = await Promise.all([
    home ? store.blocks(home.id) : [],
    store.legal(site.id),
    store.draft(site.id),
    store.versions(site.id),
    store.previewToken(site.id),
    policyStore(await database(), { workspaceId }).list(site.id),
    shortLinkStore(await database(), { workspaceId }).list(site.id),
    store.heldHandles(site.id),
    pricesWanted ? listAddOns(workspaceId) : null,
    store.sharingLook(site.id),
    domainStore(await database(), site.id).get(),
    store.inspiredCount(site.id),
  ]);
  const packList = packsShown(packs, offers);
  const badge = badgeShown(noBadge, offers);
  const editable = can(SITE_EDIT);
  const address = siteAddress(site.handle);
  const saved = readLegal(legal, isSafeHref);
  const footer = readFooter(legal);
  // Your policies: each of the four kinds, written here or linked, then
  // other pages, the same order as the page's footer.
  const writtenCard = (
    one: (typeof written)[number],
    linked = false
  ): WrittenCard => ({
    id: one.id,
    title: one.title,
    address: `${address}/${one.slug}`,
    state: policyState(one, linked),
  });
  const kinds: KindCard[] = LEGAL_KINDS.map((kind) => {
    const mine = written.find((one) => one.kind === kind);
    return {
      kind,
      label: LEGAL_LABELS[kind],
      hint: LEGAL_HINTS[kind],
      href: saved[kind],
      written: mine ? writtenCard(mine, Boolean(saved[kind])) : undefined,
    };
  });
  const pages: PageCard[] = [
    ...written
      .filter((one) => one.kind === 'other')
      .map((one) => ({ written: writtenCard(one) })),
    ...(saved.custom ?? []).map((link) => ({ link })),
  ];
  const policyNames = [
    ...kinds.flatMap((one) =>
      one.written ? [one.written.title] : one.href ? [one.label] : []
    ),
    ...pages.map((one) => one.written?.title ?? one.link?.title ?? ''),
  ];
  const defaults = shareText({ blocks }, site.handle);
  // The site's own sharing picture, bar colour and icon (C17), and the page
  // colour, offered as the bar colour.
  const look = readSharingLook(draft?.settings);
  const design = readDesign(draft?.theme ?? {});
  const pageBg =
    designColors(design).bg ??
    SCHEME_COLORS[designScheme(design) === 'dark' ? 'dark' : 'light'].bg;
  const pageColor = barColorHex((pageBg && colorHex(pageBg)) || null);
  const live = site.status === 'live';
  // Each short link with its QR code, drawn here so the page sends no
  // encoder to the browser.
  const links = shortLinks.map((link) => {
    const at = shortLinkAddress(address, link.name);
    // The code carries ?lv=qr, so a scan is told from a typed visit (#458);
    // Copy keeps the plain address.
    return { ...link, address: at, qr: qrDataAddress(at) };
  });
  // Links for your bios (#462): the address tagged for each place.
  const bioLinks = BIO_PLACES.map((place) => {
    const href = bioAddress(address, place);
    return { id: place.id, name: place.name, href, qr: qrDataAddress(href) };
  });
  const clicks = links.reduce((sum, link) => sum + link.clicks, 0);

  const asked = first(query.open) ?? '';
  const open = (row: Row) =>
    asked === row || (row === 'more' && IN_MORE.includes(asked));
  const said =
    badgeOutcome(first(query.done), noBadge, first(query.why)) ??
    packOutcome(
      first(query.done),
      first(query.pack),
      packs,
      first(query.why)
    ) ??
    outcome(first(query.done), {
      offline: site.status === 'offline',
      paid,
      why: undefined,
    });
  const people = memberNames.size;
  const team = people > 1;

  return (
    <>
      <TrackOutcome workspaceId={workspaceId} done={first(query.done)} />
      <SiteTabs workspaceId={workspaceId} current="settings" />
      <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-6">
        <div className="flex max-w-2xl flex-wrap items-end justify-between gap-2">
          <h1 className="text-title m-0">Settings</h1>
          <GuideLink guide="sites" />
        </div>
        <p role="status" className="m-0 font-semibold empty:hidden">
          {said}
        </p>
        {!editable ? <ReadOnlyNotice ownerName={ownerName} /> : null}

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
            <Allowed access={access} action="rename">
              <SiteSettingButton tab="general">
                Change name or picture
              </SiteSettingButton>
            </Allowed>
            <ChangeHandle
              workspaceId={workspaceId}
              handle={site.handle}
              held={held}
              holdDays={HOLD_DAYS}
              admin={can(SITE_MANAGE) && site.status !== 'paused'}
            />
            <Allowed access={access} action="manage" />
          </SettingRow>

          <SettingRow
            id="domain"
            title="Your own domain"
            value={
              domain
                ? `${domain.hostname}, ${
                    {
                      checking: 'setting up',
                      pointing: 'setting up',
                      live: 'live',
                      lapsed: 'year ended',
                    }[domainState(domain)]
                  }`
                : 'Not set up'
            }
            open={open('domain')}
          >
            <p className="m-0">
              Show your page at a domain you own, such as www.yourname.com, as a
              yearly extra. Your levuche.page link keeps working and sends
              visitors there.
            </p>
            <Link
              href={`/sites/${workspaceId}/domain`}
              className={buttonClasses('outline', 'self-start')}
            >
              {domain ? 'Manage your domain' : 'Set up your domain'}
            </Link>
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
              look={look}
              seen={{
                title: home?.shareTitle ?? null,
                description: home?.shareDescription ?? null,
                ...(storedLook ?? NO_SHARING_LOOK),
              }}
              pageColor={pageColor}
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
            id="bio-links"
            title="Links for your bios"
            value={`${bioLinks.length} ready to copy`}
            open={open('bio-links')}
          >
            <BioLinks address={address} links={bioLinks} />
          </SettingRow>

          <SettingRow
            id="policies"
            title="Your policies"
            value={policyNames.length ? listed(policyNames) : 'None yet'}
            open={open('policies')}
          >
            <p className="m-0">
              For each policy, link to one you already have or write one here.
              Your page lists them at the bottom, and Levuche’s own terms,
              privacy and cookie policy follow in small print. Changes show on
              your page once you publish.
            </p>
            <GuideLink guide="policies" className="-ml-3 self-start" />
            <PolicyCards
              workspaceId={workspaceId}
              editable={editable}
              full={
                written.length + (saved.custom?.length ?? 0) >= MAX_POLICIES
              }
              kinds={kinds}
              pages={pages}
            />
          </SettingRow>

          <SettingRow
            id="footer"
            title="Footer"
            value={
              site.showBadge
                ? footerSummary(footer)
                : `${footerSummary(footer)}, no badge`
            }
            open={open('footer')}
          >
            <p className="m-0">
              Small links, a copyright line and credits of your own, at the
              bottom of every page, above your policies. Changes show on your
              page once you publish.
            </p>
            <FooterSettings
              workspaceId={workspaceId}
              editable={editable}
              footer={footer}
            />
            <BadgeSetting
              workspaceId={workspaceId}
              editable={editable}
              showBadge={site.showBadge}
              shown={badge}
              canBuy={allows('buy')}
              inspired={inspired}
            />
          </SettingRow>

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
            <Allowed access={access} action="receipts">
              <SiteSettingButton tab="subscription">
                Payment and receipts
              </SiteSettingButton>
            </Allowed>
          </SettingRow>

          <SellingSettingsRow access={access} open={open('selling')} />

          <SettingRow
            id="packs"
            title="Section packs"
            value={packsValue(packList)}
            open={open('packs')}
          >
            <SectionPacks
              workspaceId={workspaceId}
              shown={packList}
              canBuy={allows('buy')}
            />
          </SettingRow>

          <SettingRow
            id="team"
            title="Team"
            value={`${people} ${people === 1 ? 'person' : 'people'}`}
            open={open('team')}
          >
            <p className="m-0">
              {team
                ? `You’re ${aRole(role, isOwner)} of this page. ${capitalised(ROLES_IN_A_LINE)}.`
                : `Only you work on this page. Invite someone to help: ${ROLES_IN_A_LINE}.`}
            </p>
            <SiteSettingButton tab="users">
              {team ? 'Teammates and invitations' : 'Invite a teammate'}
            </SiteSettingButton>
            <GuideLink guide="team" className="-ml-3 self-start" />
            {isOwner ? (
              team ? (
                <p className="text-lv-text-2 m-0">
                  The owner stays with the page. To stop working on it, delete
                  it instead, under More.
                </p>
              ) : null
            ) : (
              <LeavePage workspaceId={workspaceId} name={site.name} />
            )}
          </SettingRow>

          <SettingRow
            id="more"
            title="More"
            value="Earlier versions, private link, search, taking your page down and deleting it"
            open={open('more')}
          >
            <Part id="versions" title="Earlier versions">
              <EarlierVersions
                workspaceId={workspaceId}
                site={site}
                versions={versions}
                editable={can(SITE_PUBLISH)}
                who={who}
              />
            </Part>

            <Part id="private" title="Private link to show someone">
              <PrivateLink
                workspaceId={workspaceId}
                previewUrl={token ? `${appUrl}/draft/${token}` : null}
                editable={can(SITE_PUBLISH)}
              />
            </Part>

            <Part id="tags" title="See which apps people came from">
              <TagLinksSetting
                workspaceId={workspaceId}
                handle={site.handle}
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

            {live || site.status === 'offline' ? (
              <Part
                id="visibility"
                title={live ? 'Take your page down' : 'Put your page back'}
              >
                <Allowed access={access} action="manage">
                  <form
                    action={setSiteOffline}
                    className="flex flex-col items-start gap-3"
                  >
                    <input
                      type="hidden"
                      name="workspaceId"
                      value={workspaceId}
                    />
                    <input type="hidden" name="offline" value={String(live)} />
                    <p className="m-0">
                      {live
                        ? 'Visitors see that your page isn’t available until you put it back. Nothing is deleted.'
                        : 'Your last published version goes live again at the same link.'}
                    </p>
                    <TrackedSubmit
                      event={live ? 'went_offline' : undefined}
                      className={buttonClasses(live ? 'danger' : 'outline')}
                    >
                      <PowerIcon />
                      {live ? 'Take your page down' : 'Put back online'}
                    </TrackedSubmit>
                  </form>
                </Allowed>
              </Part>
            ) : null}

            <Part id="delete" title="Delete this page">
              <Allowed access={access} action="delete">
                <DeleteSite
                  workspaceId={workspaceId}
                  handle={site.handle}
                  paid={paid}
                />
              </Allowed>
            </Part>
          </SettingRow>
        </div>
      </main>
    </>
  );
}
