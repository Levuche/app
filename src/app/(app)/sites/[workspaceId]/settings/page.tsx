import { AffiliateLine } from '@/components/affiliate-line';
import { myAffiliate } from '@/lib/my-affiliate';
import Link from 'next/link';
import { TrackedSubmit } from '@/components/tracked-submit';
import { CheckoutReturn } from '@/components/checkout-return';
import { TrackOutcome } from '@/components/track-outcome';
import { colorHex, isSafeHref, SCHEME_COLORS } from '@levuche/ui';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import {
  BulletListIcon,
  CardIcon,
  ChatIcon,
  GearIcon,
  LinkIcon,
  PictureIcon,
  PinIcon,
  PowerIcon,
  ShareIcon,
  TagIcon,
  ShieldIcon,
  TextIcon,
  UsersIcon,
} from '@/components/app-icons';
import { SubMenu } from '@/components/app-ui/sub-menu';
import { GuestFirst } from '@/components/guest-first';
import { GuideLink } from '@/components/guide-link';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { SettingRow } from '@/components/setting-row';
import { SiteSettingButton } from '@/components/site-switcher';
import { WhenLiveNote } from '@/components/when-live';
import { buttonClasses } from '@/lib/button';
import { EMAIL_TOOLS } from '@/lib/email-tool-words';
import { HOLD_DAYS, RESTORE_DAYS, siteStore } from '@/lib/db';
import { footerSummary, readFooter } from '@/lib/footer';
import { GUEST_WORDS, savePageHref, shownEmail, shownName } from '@/lib/guest';
import { requireUser } from '@/lib/buildbase';
import { siteAddress } from '@/lib/handle';
import { domainStore } from '@/lib/domain-store';
import { domainState } from '@/lib/domains';
import { domainOffer, domainsAreOpen } from '@/lib/site-domain';
import { paidWords, priceWords } from '@/lib/billing';
import { canCancel, purchasesHeld } from '@/lib/cancel';
import { cancellationsOf } from '@/lib/cancel-store';
import { aRole, ROLES_IN_A_LINE } from '@/lib/permissions';
import { hasSold } from '@/lib/selling/sold';
import { sellingVisible } from '@/lib/selling/switches';
import { LEGAL_HINTS, LEGAL_KINDS, LEGAL_LABELS, readLegal } from '@/lib/legal';
import { badgeOutcome, badgeShown } from '@/lib/badge';
import { MAX_POLICIES, policyState } from '@/lib/policies';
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
  sitePolicies,
} from '@/lib/sites';
import { BIO_PLACES, bioAddress } from '@/lib/bio-links';
import {
  SUMMARIES,
  summariesOn,
  SUMMARY_KINDS,
  summaryChoices,
} from '@/lib/team-summaries';
import { qrDataAddress } from '@/lib/qr-codes';
import { setSiteOffline } from '../actions';
import { ChangeHandle } from '../change-handle';
import { DeleteSite, SoldPage } from '../delete-site';
import { BadgeSetting } from '../badge-setting';
import { CancelPurchases, type CancelRow } from '../cancel-purchases';
import { ownSite } from '@/lib/own-site';
import { FooterSettings } from '../footer-settings';
import { LeavePage } from '../leave-page';
import {
  type KindCard,
  type PageCard,
  PolicyCards,
  type WrittenCard,
} from '../policies/policy-cards';
import { outcome } from '../publish/outcome';
import { sellingTabOf, sellingTabPath } from '@/lib/selling/tabs';
import {
  SearchSetting,
  ShareLookSettings,
  TagLinksSetting,
} from '../sharing-settings';
import { SearchConsoleSetting } from '../search-console-setting';
import { ShortLinks } from '../short-links';
import { BioLinks } from '../bio-links';
import { SummaryEmails } from '../summary-emails';
import { EarlierVersions, PreviewLinkSetting } from '../versions';
import { previewAddress } from '@/lib/preview-link';
import { Allowed, ReadOnlyNotice, WhoCan } from '@/components/role-notice';

type Props = {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<{
    open?: string | string[];
    done?: string | string[];
    why?: string | string[];
    vpage?: string | string[];
    /** The old Settings > Selling tab (#1034), now a Selling screen. */
    tab?: string | string[];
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
  | 'team'
  | 'emails'
  | 'tools'
  | 'email-tools'
  | 'apps'
  | 'more';
/** Each row's name, the same in the sub-menu and on the row. */
const TITLES: Record<Row, string> = {
  name: 'Name, picture and address',
  domain: 'Your own domain',
  sharing: 'How your link looks when shared',
  links: 'Short links and QR codes',
  'bio-links': 'Links for your bios',
  policies: 'Your policies',
  footer: 'Footer',
  payment: 'Payment',
  team: 'Team',
  emails: 'Emails you get about this page',
  tools: 'Tools for your page',
  'email-tools': 'Email tools',
  apps: 'Send events to other apps',
  more: 'More',
};

/** Each row's icon in the sub-menu. */
const ICONS: Record<Row, React.ReactNode> = {
  name: <PictureIcon />,
  domain: <PinIcon />,
  sharing: <ShareIcon />,
  links: <LinkIcon />,
  'bio-links': <BulletListIcon />,
  policies: <ShieldIcon />,
  footer: <TextIcon />,
  payment: <CardIcon />,
  team: <UsersIcon />,
  emails: <TextIcon />,
  tools: <ChatIcon />,
  'email-tools': <TagIcon />,
  apps: <ShareIcon />,
  more: <GearIcon />,
};

/** The rows in their groups, in the sub-menu's order (app#851). */
const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: 'Your page',
    rows: ['name', 'domain', 'sharing', 'links', 'bio-links'],
  },
  { title: 'On the page', rows: ['policies', 'footer'] },
  { title: 'Buying and selling', rows: ['payment'] },
  { title: 'People', rows: ['team', 'emails'] },
  { title: 'Other apps', rows: ['tools', 'email-tools', 'apps'] },
  { title: 'Page status', rows: ['more'] },
];

/** A group of rows: a small heading, then the rows in one card. */
function Group({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section data-settings-group className="flex flex-col gap-2">
      <h2
        data-settings-group-title
        className="text-app-small text-lv-text-2 m-0 font-medium"
      >
        {title}
      </h2>
      <div
        data-settings-card
        className="bg-lv-surface border-lv-line rounded-app-lg shadow-app-sm flex flex-col overflow-hidden border"
      >
        {children}
      </div>
    </section>
  );
}

const IN_MORE = [
  'versions',
  'private',
  'tags',
  'search',
  'search-console',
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
      className="border-lv-line flex scroll-mt-4 flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0"
    >
      <h2
        id={`${id}-heading`}
        className="text-app-body-strong text-lv-text m-0 font-semibold"
      >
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
  // Selling is its own area now (#1065): the old row's links open it.
  if (first(query.open) === 'selling')
    redirect(sellingTabPath(workspaceId, sellingTabOf(query.tab)));
  const access = await getSite(workspaceId);
  const {
    site,
    role,
    isOwner,
    can,
    allows,
    paid,
    noBadge,
    memberNames,
    ownerName,
    who,
    guest,
  } = access;
  const store = siteStore(await database(), { workspaceId });
  const sitePages = await store.pages(site.id);
  const home = sitePages.find((page) => page.isHome);
  // What was bought in the last 14 days can be cancelled under Payment, by
  // those who may buy (cancel.ts); it's read from the add-ons list.
  const mayCancel = allows('cancelPurchase') && !guest;
  // Prices too, for hiding the badge, and for the own domain row (#704)
  // wherever own domains are open; none when what the page holds can't be
  // read.
  const pricesWanted =
    (mayCancel && paid) || noBadge !== null || domainsAreOpen();
  const [
    blocks,
    legal,
    draft,
    versions,
    [preview, oldLink],
    written,
    shortLinks,
    held,
    offers,
    storedLook,
    domain,
    inspired,
    affiliate,
    own,
    cancelled,
    user,
  ] = await Promise.all([
    home ? store.blocks(home.id) : [],
    store.legal(site.id),
    store.draft(site.id),
    store.versions(site.id),
    Promise.all([store.previewLink(site.id), store.oldPreviewLink(site.id)]),
    sitePolicies(workspaceId, site.id),
    shortLinkStore(await database(), { workspaceId }).list(site.id),
    store.heldHandles(site.id),
    pricesWanted ? listAddOns(workspaceId) : null,
    store.sharingLook(site.id),
    domainStore(await database(), site.id).get(),
    store.inspiredCount(site.id),
    // The person's own affiliate link, or a line to join, under Links for
    // your bios: about them, not the page, so every role sees their own.
    myAffiliate(),
    // For the footer's small links to the site's own pages (#22).
    ownSite(await database(), { workspaceId, site, pages: sitePages }),
    mayCancel ? cancellationsOf(await database(), workspaceId) : null,
    requireUser(),
  ]);
  const cancelRows: CancelRow[] | null =
    cancelled && offers
      ? purchasesHeld(offers).flatMap((one) => {
          const row = cancelled.get(one.grantId);
          if (!row && !canCancel(one.paidAt)) return [];
          const asked = row
            ? { at: row.askedAt, closed: row.settledAs === 'closed' }
            : null;
          const { grantId, name, after, paidAt } = one;
          return [{ grantId, name, after, paidAt, asked }];
        })
      : null;
  const domainOffered = domainsAreOpen() ? domainOffer(offers) : null;
  const domainPrice = domainOffered ? priceWords(domainOffered) : null;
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
      .filter((one) => one.kind === 'other' || one.kind === 'shipping')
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
    outcome(first(query.done), {
      offline: site.status === 'offline',
      paid,
      why: undefined,
    });
  // The summary emails this person gets (src/lib/team-summaries.ts). A guest
  // has no address to send them to.
  const myEmails =
    summariesOn() && !guest
      ? await summaryChoices(await database(), site.id, access.userId).list()
      : null;
  const people = memberNames.size;
  const team = people > 1;
  // The row the link opened, for the sub-menu; More's parts open More.
  const current: Row | null = IN_MORE.includes(asked)
    ? 'more'
    : ((Object.keys(TITLES) as Row[]).find((row) => row === asked) ?? null);

  return (
    <>
      <TrackOutcome workspaceId={workspaceId} done={first(query.done)} />
      <CheckoutReturn done={first(query.done)} />
      <main className="font-app flex w-full flex-1">
        {/* The settings menu, docked beside the content from 1024 px
              (#912), as the Settings board draws it. */}
        <SubMenu
          label="Settings pages"
          data-settings-menu
          className="w-app-sidebar hidden shrink-0 self-stretch lg:flex"
          current={current}
          groups={GROUPS.map((group) => ({
            ...group,
            rows: group.rows.filter((row) => row !== 'emails' || myEmails),
          }))
            .filter(({ rows }) => rows.length)
            .map((group) => ({
              title: group.title,
              items: group.rows.map((row) => ({
                key: row,
                label: TITLES[row],
                href: `/sites/${workspaceId}/settings?open=${row}`,
                icon: ICONS[row],
              })),
            }))}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
          <ScreenHeader
            title="Settings"
            actions={<GuideLink guide="sites" />}
          />
          <p role="status" className="m-0 font-semibold empty:hidden">
            {said}
          </p>
          {!editable ? <ReadOnlyNotice ownerName={ownerName} /> : null}
          <div data-settings className="flex max-w-180 min-w-0 flex-col gap-6">
            <Group title={GROUPS[0].title}>
              <SettingRow
                id="name"
                title={TITLES['name']}
                value={`${site.name}, ${address}`}
                open={open('name')}
              >
                <p className="m-0">
                  How this page is listed for you and your teammates in Levuche.
                  Visitors see the name and photo in your page&apos;s header,
                  which you change on the Page tab.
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
                title={TITLES['domain']}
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
                <p
                  className="m-0"
                  data-domain-price={domainPrice ? '' : undefined}
                >
                  Show your page at a domain you own, such as www.yourname.com,
                  {domainPrice ? ` for ${domainPrice}` : ' as a yearly extra'}.
                  Your levuche.page link keeps working and sends visitors there.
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
                title={TITLES['sharing']}
                value={home?.shareTitle || defaults.title}
                open={open('sharing')}
              >
                <WhenLiveNote when="publish" />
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
                title={TITLES['links']}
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
                title={TITLES['bio-links']}
                value={`${bioLinks.length} ready to copy`}
                open={open('bio-links')}
              >
                <div className="flex flex-col gap-4">
                  <BioLinks address={address} links={bioLinks} />
                  <AffiliateLine affiliate={affiliate} />
                </div>
              </SettingRow>
            </Group>
            <Group title={GROUPS[1].title}>
              <SettingRow
                id="policies"
                title={TITLES['policies']}
                value={policyNames.length ? listed(policyNames) : 'None yet'}
                open={open('policies')}
              >
                <p className="m-0">
                  For each policy, link to one you already have or write one
                  here. Your page lists them at the bottom, and Levuche’s own
                  terms, privacy and cookie policy follow in small print.
                </p>
                <WhenLiveNote when="publish" />
                <GuideLink guide="policies" className="-ml-3 self-start" />
                <PolicyCards
                  workspaceId={workspaceId}
                  editable={editable}
                  full={
                    written.length + (saved.custom?.length ?? 0) >= MAX_POLICIES
                  }
                  kinds={kinds}
                  pages={pages}
                  shipping={
                    sellingVisible(site, process.env) &&
                    !written.some((one) => one.kind === 'shipping')
                  }
                />
              </SettingRow>

              <SettingRow
                id="footer"
                title={TITLES['footer']}
                value={
                  site.showBadge
                    ? footerSummary(footer)
                    : `${footerSummary(footer, false)}, no badge`
                }
                open={open('footer')}
              >
                <p className="m-0">
                  Small links, a copyright line and credits of your own, at the
                  bottom of every page, above your policies.
                </p>
                <WhenLiveNote when="publish" />
                <FooterSettings
                  workspaceId={workspaceId}
                  editable={editable}
                  footer={footer}
                  own={own}
                />
                <BadgeSetting
                  workspaceId={workspaceId}
                  editable={editable}
                  showBadge={site.showBadge}
                  shown={badge}
                  canBuy={allows('buy')}
                  guest={access.guest}
                  inspired={inspired}
                />
              </SettingRow>
            </Group>
            <Group title={GROUPS[2].title}>
              <SettingRow
                id="payment"
                title={TITLES['payment']}
                value={paidWords(paid)}
                open={open('payment')}
              >
                <p className="m-0">
                  {paid
                    ? 'Your page is bought. Your receipts are kept with your payment details.'
                    : 'Building your page and previewing it are free. You buy your page when you first publish it.'}
                </p>
                {guest ? (
                  <GuestFirst
                    words={GUEST_WORDS.payment}
                    href={savePageHref(workspaceId)}
                  />
                ) : (
                  <Allowed access={access} action="receipts">
                    <SiteSettingButton tab="subscription">
                      Payment and receipts
                    </SiteSettingButton>
                  </Allowed>
                )}
                {/* Shown when there is something to cancel, or when it
                    can't be told on a page that is bought. */}
                {mayCancel && (cancelRows ? cancelRows.length > 0 : paid) ? (
                  <CancelPurchases
                    workspaceId={workspaceId}
                    rows={cancelRows}
                    person={{ name: shownName(user), email: shownEmail(user) }}
                  />
                ) : null}
              </SettingRow>
            </Group>
            <Group title={GROUPS[3].title}>
              <SettingRow
                id="team"
                title={TITLES['team']}
                value={`${people} ${people === 1 ? 'person' : 'people'}`}
                open={open('team')}
              >
                <p className="m-0">
                  {team
                    ? `You’re ${aRole(role, isOwner)} of this page. ${capitalised(ROLES_IN_A_LINE)}.`
                    : `Only you work on this page. Invite someone to help: ${ROLES_IN_A_LINE}.`}
                </p>
                {guest ? (
                  <GuestFirst
                    words={GUEST_WORDS.team}
                    href={savePageHref(workspaceId)}
                  />
                ) : (
                  <SiteSettingButton tab="users">
                    {team ? 'Teammates and invitations' : 'Invite a teammate'}
                  </SiteSettingButton>
                )}
                <GuideLink guide="team" className="-ml-3 self-start" />
                {isOwner ? (
                  team ? (
                    <p className="text-lv-text-2 m-0">
                      The owner stays with the page. To stop working on it,
                      delete it instead, under More.
                    </p>
                  ) : null
                ) : (
                  <LeavePage workspaceId={workspaceId} name={site.name} />
                )}
              </SettingRow>
              {myEmails ? (
                <SettingRow
                  id="emails"
                  title={TITLES['emails']}
                  value={
                    myEmails.length
                      ? `${myEmails.length} of ${SUMMARY_KINDS.length}`
                      : 'None'
                  }
                  open={open('emails')}
                >
                  <SummaryEmails
                    workspaceId={workspaceId}
                    choices={SUMMARY_KINDS.map((kind) => ({
                      kind,
                      words: SUMMARIES[kind],
                      on: myEmails.includes(kind),
                    }))}
                  />
                  <GuideLink
                    guide="notifications"
                    place="summary-emails"
                    className="-ml-3 self-start"
                  />
                </SettingRow>
              ) : null}
            </Group>
            <Group title={GROUPS[4].title}>
              <SettingRow
                id="tools"
                title={TITLES['tools']}
                value="Chat button, Google Analytics, Meta Pixel and more"
                open={open('tools')}
              >
                <p className="m-0">
                  Add a chat button, count visits or see which ads work. You
                  paste an ID from your account there, and Levuche does the
                  rest.
                </p>
                <Link
                  href={`/sites/${workspaceId}/tools`}
                  className={buttonClasses('outline', 'self-start')}
                >
                  Choose tools
                </Link>
                <GuideLink guide="page-tools" className="-ml-3 self-start" />
              </SettingRow>
              <SettingRow
                id="email-tools"
                title={TITLES['email-tools']}
                value={listed(EMAIL_TOOLS.map(({ name }) => name))}
                open={open('email-tools')}
              >
                <p className="m-0">
                  Send new newsletter sign-ups straight to your list in the
                  email tool you already use.
                </p>
                <Allowed
                  access={access}
                  action="seeAudience"
                  fallback={<WhoCan action="connectEmailTools" />}
                >
                  <Link
                    href={`/sites/${workspaceId}/email-tools`}
                    className={buttonClasses('outline', 'self-start')}
                  >
                    Connect an email tool
                  </Link>
                </Allowed>
                <GuideLink guide="email-tools" className="-ml-3 self-start" />
              </SettingRow>
              <SettingRow
                id="apps"
                title={TITLES['apps']}
                value="Zapier, Make or your own"
                open={open('apps')}
              >
                <p className="m-0">
                  When something happens on your page, such as a form answer or
                  a sale, Levuche can tell another app at once.
                </p>
                <Allowed access={access} action="sendEvents">
                  <Link
                    href={`/sites/${workspaceId}/other-apps`}
                    className={buttonClasses('outline', 'self-start')}
                  >
                    Choose apps and events
                  </Link>
                </Allowed>
                <GuideLink guide="other-apps" className="-ml-3 self-start" />
              </SettingRow>
            </Group>
            <Group title={GROUPS[5].title}>
              <SettingRow
                id="more"
                title={TITLES['more']}
                value="Earlier versions, preview link, search, taking your page down and deleting it"
                open={open('more')}
              >
                <Part id="versions" title="Earlier versions">
                  <EarlierVersions
                    workspaceId={workspaceId}
                    site={site}
                    versions={versions}
                    editable={can(SITE_PUBLISH)}
                    who={who}
                    page={
                      Number.parseInt([query.vpage].flat()[0] ?? '', 10) || 1
                    }
                  />
                </Part>

                <Part id="private" title="Preview link to show someone">
                  <PreviewLinkSetting
                    workspaceId={workspaceId}
                    preview={
                      preview
                        ? {
                            address: previewAddress(site.handle, preview.code),
                            endsAt: preview.endsAt,
                          }
                        : null
                    }
                    oldLink={
                      oldLink
                        ? {
                            address: `${appUrl}/draft/${oldLink.token}`,
                            endsAt: oldLink.endsAt,
                          }
                        : null
                    }
                    editable={can(SITE_PUBLISH)}
                  />
                </Part>

                <Part id="tags" title="Tag the links on your page">
                  <WhenLiveNote when="publish" />
                  <TagLinksSetting
                    workspaceId={workspaceId}
                    handle={site.handle}
                    editable={editable}
                    tagLinks={site.tagLinks}
                  />
                </Part>

                <Part id="search" title="Search engines">
                  <WhenLiveNote when="now" />
                  <SearchSetting
                    workspaceId={workspaceId}
                    editable={editable}
                    hideFromSearch={site.hideFromSearch}
                  />
                </Part>

                {site.showcaseFor ? null : (
                  <Part id="search-console" title="Your searches on Google">
                    {guest ? (
                      <GuestFirst
                        words={GUEST_WORDS.verifySearch}
                        href={savePageHref(workspaceId)}
                      />
                    ) : (
                      <Allowed access={access} action="verifySearch">
                        <WhenLiveNote when="now" />
                        <SearchConsoleSetting
                          workspaceId={workspaceId}
                          address={
                            domain && domainState(domain) === 'live'
                              ? domain.hostname
                              : address
                          }
                          live={live}
                          code={site.searchConsoleCode}
                          hidden={site.hideFromSearch}
                        />
                      </Allowed>
                    )}
                    <GuideLink guide="google" className="-ml-3 self-start" />
                  </Part>
                )}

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
                        <input
                          type="hidden"
                          name="offline"
                          value={String(live)}
                        />
                        <p className="m-0">
                          {live
                            ? 'Visitors see that your page isn’t available until you put it back. Nothing is deleted.'
                            : 'Your last published version goes live again at the same link.'}
                        </p>
                        <TrackedSubmit
                          event={live ? 'went_offline' : undefined}
                          className={buttonClasses(live ? 'danger' : 'outline')}
                          busy={live ? 'Taking it down…' : 'Putting it back…'}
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
                    {hasSold(site) ? (
                      <SoldPage />
                    ) : (
                      <DeleteSite
                        workspaceId={workspaceId}
                        handle={site.handle}
                        paid={paid}
                        restoreDays={RESTORE_DAYS}
                      />
                    )}
                  </Allowed>
                </Part>
              </SettingRow>
            </Group>
          </div>
        </div>
      </main>
    </>
  );
}
