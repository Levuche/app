import {
  ActionCard,
  BuyLink,
  cn,
  AmazonMusicEmbed,
  AppBadges,
  AppleMusicEmbed,
  blockShows,
  BookingCard,
  BookingEmbed,
  CalendarEmbed,
  Collection,
  ContactForm,
  CreatorHeader,
  DeezerEmbed,
  FaqList,
  FeaturedLink,
  FeaturedPack,
  LeadMagnet,
  PackRow,
  usePageWords,
  FormSection,
  filled,
  ImageGrid,
  InstagramPost,
  LinkCard,
  LinkChip,
  LinkEmbed,
  LinkList,
  LocalTime,
  LogoTile,
  MapCard,
  MembershipCard,
  NewsletterBand,
  QrCode,
  QuoteBlock,
  SaveContact,
  SectionHeading,
  SiteImage,
  SiteOverlay,
  SocialCard,
  SocialIcons,
  SoundCloudEmbed,
  Spacer,
  SpotifyEmbed,
  Testimonials,
  TextBlock,
  TicketEmbed,
  TikTokVideo,
  YouTubeVideo,
  Countdown,
  LogoStrip,
  TextStrip,
  MediaKit,
  StatsRow,
  Timeline,
  TipJar,
  GoalTracker,
  ProgressList,
  ReelGrid,
  ImageCarousel,
  BeforeAfter,
  NowPlaying,
  TechStack,
  DiscountCode,
  TileGallery,
  VideoTile,
  AudioPlayer,
  GitHubProfile,
  TopPicks,
  EventCard,
  EventList,
  LockedLink,
  LatestVideos,
  LatestPosts,
  PodcastEpisodes,
  RepoCard,
  RepoList,
  PackageStats,
  ContributionGraph,
  LiveStatus,
  usePageLocale,
  PricingTable,
  ServiceCard,
  blockGridSize,
  customStyleSheet,
} from '@levuche/ui';
import type { PageBlock } from '@/components/creator-page';
import { MessageCard } from '@/components/message-card';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import {
  isSellingBlock,
  sectionHeading,
  sellsHere,
  type EditorBlockType,
} from '@/lib/blocks';
import type { Block } from '@/lib/db';
import { madeAnchor } from '@/lib/section-anchor';
import { FormPrivacyNote } from '@/components/legal-note';
import { isPostingBlock, visitorSendProps, type FormState } from '@/lib/forms';
import { namedSocialLinks, withIcons } from '@/lib/link-icons';
import { linkRowHref } from '@/lib/link-rows';
import { drawnLive } from '@/lib/live-sections';
import { LOCKED_LINK, unlockProps } from '@/lib/locked-link';
import {
  overlaySheets,
  playsInOverlay,
  readyBlocks,
  type ReadyBlock,
} from '@/lib/page-overlays';
import {
  PRODUCT_CURRENCY_SHOWN,
  PRODUCT_LENGTH_SHOWN,
  PRODUCT_PRICE_SHOWN,
  PRODUCT_MEMBERSHIP_SHOWN,
  PRODUCT_SERVICE_SHOWN,
} from '@/lib/selling/products';
import { lengthWords } from '@/lib/selling/calls';
import { membershipPlans } from '@/lib/selling/membership-words';
import {
  MEMBERSHIP_TABLE,
  type MembershipTerms,
} from '@/lib/selling/memberships';
import { serviceCardProps } from '@/lib/selling/service-words';
import { SERVICE_CARD, type ServiceTerms } from '@/lib/selling/services';
import { livePresets, presetAmounts, TIP_JAR } from '@/lib/selling/tips';
import type { PictureSize } from '@/lib/picture-sizes';
import { sizedProps } from '@/lib/sized-pictures';
import { BUYER_SELLING_WORDS, CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { priceWords } from '@/lib/selling/price-terms';
import type { FormPrivacy } from '@/lib/policy-pins';
import { packRowProps } from '@/lib/selling/pack-row';

/** Social icons with a name beside a globe grow from round icons to pills. */
const NAMED_PILLS = '[&_[data-link-named]]:w-auto [&_[data-link-named]]:px-3';

/** The blocks drawn with their own props, apart from drawBlock's cases. */
type PlainBlock = Exclude<
  EditorBlockType,
  'creator-header' | 'social-icons' | 'link-list' | 'text-block' | 'site-image'
>;

/**
 * A section whose data the app keeps with its times as times (#253), drawn
 * with them in the page's language.
 */
function withDates<T extends { data?: unknown }>(
  type: string,
  Drawn: ComponentType<T>
): ComponentType<never> {
  const Dated = (props: T) => {
    const language = usePageLocale();
    return <Drawn {...props} data={drawnLive(type, props.data, language)} />;
  };
  Dated.displayName = `Dated(${type})`;
  return Dated as ComponentType<never>;
}

/** The blocks that take what readyProps checked as it is. */
const PLAIN_BLOCKS: Record<PlainBlock, ComponentType<never>> = {
  'social-card': SocialCard,
  'save-contact': SaveContact,
  'link-card': LinkCard,
  'featured-link': FeaturedLink,
  'action-card': ActionCard,
  'logo-tile': LogoTile,
  'link-chip': LinkChip,
  'app-badges': AppBadges,
  'booking-card': BookingCard,
  'membership-card': MembershipCard,
  collection: Collection,
  'image-grid': ImageGrid,
  'section-heading': SectionHeading,
  'quote-block': QuoteBlock,
  spacer: Spacer,
  testimonials: Testimonials,
  'faq-list': FaqList,
  'message-card': MessageCard,
  'form-section': FormSection,
  'contact-form': ContactForm,
  'newsletter-band': NewsletterBand,
  'local-time': LocalTime,
  'map-card': MapCard,
  'qr-code': QrCode,
  'youtube-video': YouTubeVideo,
  'spotify-embed': SpotifyEmbed,
  'soundcloud-embed': SoundCloudEmbed,
  'apple-music-embed': AppleMusicEmbed,
  'deezer-embed': DeezerEmbed,
  'amazon-music-embed': AmazonMusicEmbed,
  'tiktok-video': TikTokVideo,
  'instagram-post': InstagramPost,
  'link-embed': LinkEmbed,
  'calendar-embed': CalendarEmbed,
  'ticket-embed': TicketEmbed,
  'booking-embed': BookingEmbed,
  countdown: Countdown,
  'logo-strip': LogoStrip,
  'text-strip': TextStrip,
  'media-kit': MediaKit,
  'stats-row': StatsRow,
  timeline: Timeline,
  'goal-tracker': GoalTracker,
  'progress-list': ProgressList,
  'reel-grid': ReelGrid,
  'image-carousel': ImageCarousel,
  'before-after': BeforeAfter,
  'now-playing': NowPlaying,
  'tech-stack': TechStack,
  'discount-code': DiscountCode,
  'tile-gallery': TileGallery,
  'video-tile': VideoTile,
  'audio-player': AudioPlayer,
  'github-profile': GitHubProfile,
  'top-picks': TopPicks,
  'event-list': EventList,
  'event-card': EventCard,
  'locked-link': LockedLink,
  'latest-videos': withDates('latest-videos', LatestVideos),
  'latest-posts': withDates('latest-posts', LatestPosts),
  'podcast-episodes': withDates('podcast-episodes', PodcastEpisodes),
  'repo-card': RepoCard,
  'repo-list': RepoList,
  'package-stats': PackageStats,
  'contribution-graph': ContributionGraph,
  'live-status': LiveStatus,
};

/**
 * A calendar, an inline booking page, or a player that can't play on a
 * live page and has no cover, as a link row for visitors (#255,
 * link-rows.ts): with nothing to show they drew a tall empty box (a 36rem
 * calendar) over a small link. A player that plays on the page itself
 * keeps its own look (ui 0.30.0, #1223).
 */
const LOOK_KEYS = [
  'tone',
  'size',
  'radius',
  'align',
  'shadow',
  'motion',
  'itemEntrance',
  'effect',
  'colors',
  'font',
  'headingFont',
  'background',
  'surface',
  'tag',
  'presence',
  'hideOn',
  'hover',
  'tap',
  'attention',
  'overlay',
] as const;

const linkRow = (href: string, props: Record<string, unknown>) => {
  // The section keeps the look the creator gave it.
  const look = Object.fromEntries(
    LOOK_KEYS.filter((key) => props[key] !== undefined).map((key) => [
      key,
      props[key],
    ])
  );
  const detail = props.detail as ReactNode;
  return (
    <LinkCard
      {...look}
      data-link-row=""
      href={href}
      title={String(props.title ?? '')}
      detail={filled(detail) ? detail : undefined}
      look="text"
    />
  );
};

/** One block, drawn from what was checked by readyProps. */
function drawBlock(
  type: EditorBlockType,
  props: Record<string, unknown>,
  inEditor: boolean,
  forVisitors: boolean
) {
  if (forVisitors) {
    const href = linkRowHref(type, props);
    // A secret or unknown calendar address is never shown, not even as a link.
    if (href === null) return null;
    if (href) return linkRow(href, props);
  }
  switch (type) {
    case 'creator-header':
      // In the editor the page sits inside the editor's own headings.
      return (
        <CreatorHeader
          {...(props as ComponentProps<typeof CreatorHeader>)}
          headingAs={inEditor ? 'p' : 'h1'}
        />
      );
    case 'social-icons': {
      const p = props as ComponentProps<typeof SocialIcons>;
      return (
        <SocialIcons
          {...p}
          className={cn(p.className, NAMED_PILLS)}
          links={namedSocialLinks(p.links)}
        />
      );
    }
    case 'link-list': {
      const p = props as ComponentProps<typeof LinkList>;
      return <LinkList {...p} links={withIcons(p.links)} />;
    }
    case 'text-block':
      return <TextBlock {...(props as ComponentProps<typeof TextBlock>)} />;
    case 'site-image':
      return <SiteImage {...(props as ComponentProps<typeof SiteImage>)} />;
    case 'youtube-video': {
      // Never YouTube's own cover from Google for visitors (#262): the
      // creator's, the copy kept at publish (video-covers.ts), or none.
      const p = props as ComponentProps<typeof YouTubeVideo>;
      return (
        <YouTubeVideo
          {...p}
          poster={forVisitors ? (p.poster ?? null) : p.poster}
        />
      );
    }
    default: {
      const Drawn = PLAIN_BLOCKS[type] as ComponentType<
        Record<string, unknown>
      >;
      // The props come last: a Heading that names its page is an h1 already.
      return <Drawn {...sectionHeading(type, inEditor)} {...props} />;
    }
  }
}

/** The ids of the selling sections on sale, for visitors only. */
const saleIds = (
  forVisitors: boolean,
  sales: Readonly<Record<string, SectionSale>> | undefined
): ReadonlySet<string> =>
  new Set(forVisitors && sales ? Object.keys(sales) : []);

/**
 * A selling section in the editor, before the sale card (#189): its words
 * and picture, with the picked product's price (PRODUCT_PRICE_SHOWN), or
 * "Not on sale yet" before one is picked, and a button that does nothing.
 */
const notOnSale = ({
  [PRODUCT_PRICE_SHOWN]: shown,
  ...props
}: Record<string, unknown>) => (
  <FeaturedPack
    {...(props as ComponentProps<typeof FeaturedPack>)}
    price={
      typeof shown === 'string'
        ? shown
        : CREATOR_SELLING_WORDS.saleCard.notOnSaleYet
    }
    headingAs="p"
  />
);

/**
 * The press of a section on sale: a plain link to its buy page, in the
 * section's own words or ui's. Never carries the item's ids into the page.
 */
function OnSaleLink({ href, label }: { href: string; label: unknown }) {
  const words = usePageWords('props');
  return (
    <BuyLink href={href} size="sm" fullWidth={false}>
      {typeof label === 'string' && label.trim() ? label : words.takeIt}
    </BuyLink>
  );
}

/**
 * A selling section on sale on a live page (#190): the price its Put on
 * sale press confirmed, and a plain link to its buy page.
 */
const onSale = (
  { [PRODUCT_PRICE_SHOWN]: _shown, ...props }: Record<string, unknown>,
  sale: SectionSale
) => (
  <FeaturedPack
    {...(props as ComponentProps<typeof FeaturedPack>)}
    price={priceWords(sale, BUYER_SELLING_WORDS.price)}
    action={<OnSaleLink href={sale.buyHref} label={props.buttonLabel} />}
    headingAs="p"
  />
);

/**
 * A Tip jar in the editor (#361): its amounts in the picked product's
 * currency, as ui's form draws them, or "Not on sale yet" in place of the
 * amounts before a product is picked (no currency to write them in).
 */
const tipJarInEditor = ({
  [PRODUCT_PRICE_SHOWN]: _shown,
  [PRODUCT_CURRENCY_SHOWN]: currency,
  ...props
}: Record<string, unknown>) =>
  typeof currency === 'string' ? (
    <TipJar
      {...(props as ComponentProps<typeof TipJar>)}
      currencyCode={currency}
    />
  ) : (
    <TipJar
      {...(props as ComponentProps<typeof TipJar>)}
      sellState="unavailable"
      sellLabels={{
        unavailable: CREATOR_SELLING_WORDS.saleCard.notOnSaleYet,
      }}
    />
  );

/**
 * A Tip jar on sale (#361): each preset that fits the confirmed price is a
 * plain link to `/buy/<section>?amount=<minor>`, which only prefills the
 * buy page's box; "Other amount" opens the buy page itself.
 */
const tipJarOnSale = (
  {
    [PRODUCT_PRICE_SHOWN]: _shown,
    [PRODUCT_CURRENCY_SHOWN]: _currency,
    ...props
  }: Record<string, unknown>,
  sale: SectionSale
) => (
  <TipJar
    {...(props as ComponentProps<typeof TipJar>)}
    amounts={livePresets(presetAmounts(props), {
      amount: sale.amount,
      priceMode: sale.priceMode ?? 'fixed',
      minimum: sale.minimum ?? null,
      maximum: sale.maximum ?? null,
    })}
    buyHref={sale.buyHref}
    currencyCode={sale.currency.toUpperCase()}
  />
);

/** A selling section's sale on a live page: its price and buy page. */
export interface SectionSale {
  amount: number;
  currency: string;
  buyHref: string;
  /** Pay what you want (#1038): the card reads "Pay what you want, from …". */
  priceMode?: 'fixed' | 'pwyw' | 'free';
  minimum?: number | null;
  /** Pay what you want's most (#361): a Tip jar links only amounts within it. */
  maximum?: number | null;
  /** A shipped product (#349): every size's price, for "From" the lowest. */
  choices?: string | null;
  /** A call's confirmed length in minutes (#369). */
  minutes?: number | null;
  /** Custom work (#348): its confirmed packages, deposit and delivery. */
  service?: ServiceTerms;
  /** A membership (#346): its confirmed tiers, prices and trial. */
  membership?: MembershipTerms;
}

/**
 * What a Free download's LeadMagnet takes as its `sell` (#365): ui draws
 * its "Get it free" link only for an item, but the page never carries the
 * item's ids, so this stands in for it. The link goes to the claim page
 * (`buyHref`), which reads the real item on the server.
 */
const FREE_DOWNLOAD_SELL = {
  itemId: 'free-download',
  variantId: 'free-download',
  priceId: 'free-download',
};

/** A Free download's words and picture, without what only the app keeps. */
const leadMagnetProps = (props: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(props).filter(
      ([key]) => ![PRODUCT_PRICE_SHOWN, 'sell', 'placeholder'].includes(key)
    )
  ) as Omit<ComponentProps<typeof LeadMagnet>, 'sell'>;

/**
 * A Free download (#365): ui's LeadMagnet, "Free" above its title. On a
 * live page, on sale: a plain link to its claim page. In the editor, or
 * before Put on sale: the same section with "Not on sale yet" in place of
 * the link, never an email form.
 */
function freeDownload(
  props: Record<string, unknown>,
  sale: SectionSale | null
) {
  const own =
    typeof props.sellLabels === 'object' && props.sellLabels !== null
      ? (props.sellLabels as Record<string, string>)
      : {};
  return (
    <LeadMagnet
      {...leadMagnetProps(props)}
      sell={FREE_DOWNLOAD_SELL}
      buyHref={sale?.buyHref}
      sellLabels={
        sale
          ? own
          : { ...own, unavailable: CREATOR_SELLING_WORDS.saleCard.notOnSaleYet }
      }
      headingAs="p"
    />
  );
}

/** What a Booking section takes as its `sell` (#369), as FREE_DOWNLOAD_SELL. */
const CALL_SELL = { itemId: 'call', variantId: 'call', priceId: 'call' };

/**
 * A Booking section with a call to sell (#369): ui's BookingCard with the
 * call's length and price, and "See times" to its buy page, where the buyer
 * picks one. Its own link, price and length don't show: the product brings
 * them. In the editor, or before Put on sale: "Not on sale yet" in place of
 * the link.
 */
function callCard(props: Record<string, unknown>, sale: SectionSale | null) {
  const {
    [PRODUCT_PRICE_SHOWN]: price,
    [PRODUCT_LENGTH_SHOWN]: length,
    sell: _sell,
    href: _href,
    price: _price,
    duration: _duration,
    ...words
  } = props;
  const own =
    typeof props.sellLabels === 'object' && props.sellLabels !== null
      ? (props.sellLabels as Record<string, string>)
      : {};
  return (
    <BookingCard
      {...(words as unknown as ComponentProps<typeof BookingCard>)}
      price={
        sale
          ? priceWords(sale, BUYER_SELLING_WORDS.price)
          : typeof price === 'string'
            ? price
            : undefined
      }
      duration={
        sale
          ? sale.minutes
            ? lengthWords(sale.minutes)
            : undefined
          : typeof length === 'string'
            ? length
            : undefined
      }
      sell={CALL_SELL}
      buyHref={sale?.buyHref}
      sellLabels={
        sale
          ? own
          : { ...own, unavailable: CREATOR_SELLING_WORDS.saleCard.notOnSaleYet }
      }
      headingAs="p"
    />
  );
}

/**
 * What a Service's ServiceCard takes as its `sell` (#348): like a Free
 * download's, a stand-in, since the page never carries the item's ids. ui
 * draws the link only for an item; the buy page reads the real one.
 */
const SERVICE_SELL = {
  itemId: 'service',
  variantId: 'service',
  priceId: 'service',
};

/**
 * A Service (#348): ui's ServiceCard with its packages, deposit and
 * delivery time. On a live page, on sale: what the Put on sale press
 * confirmed, and a plain link to its buy page. In the editor: the picked
 * product's own, with "Not on sale yet" in place of the link.
 */
function serviceSection(
  {
    [PRODUCT_PRICE_SHOWN]: _shown,
    [PRODUCT_CURRENCY_SHOWN]: picked,
    [PRODUCT_SERVICE_SHOWN]: draft,
    sell: _sell,
    ...props
  }: Record<string, unknown>,
  sale: SectionSale | null
) {
  const terms = sale ? sale.service : (draft as ServiceTerms | undefined);
  const currency = sale?.currency ?? (typeof picked === 'string' ? picked : '');
  return (
    <ServiceCard
      {...(props as ComponentProps<typeof ServiceCard>)}
      {...(terms && currency
        ? serviceCardProps(terms, currency, BUYER_SELLING_WORDS.service.deposit)
        : {})}
      sell={SERVICE_SELL}
      buyHref={sale?.buyHref}
      {...(sale
        ? {}
        : {
            sellState: 'unavailable' as const,
            sellLabels: {
              unavailable: CREATOR_SELLING_WORDS.saleCard.notOnSaleYet,
            },
          })}
      headingAs="p"
    />
  );
}

/** What a Membership's plans take as their `sell` (#346), as SERVICE_SELL. */
const MEMBERSHIP_SELL = {
  itemId: 'membership',
  variantId: 'membership',
  priceId: 'membership',
};

/**
 * A Membership (#346): ui's PricingTable with a card for each tier, and a
 * switch between monthly and yearly that needs no script. On a live page, on
 * sale: what the Put on sale press confirmed, each Join a plain link to the
 * buy page for that tier and period. In the editor: the picked membership's
 * own, with "Not on sale yet" in place of the links.
 */
function membershipSection(
  {
    [PRODUCT_PRICE_SHOWN]: _shown,
    [PRODUCT_CURRENCY_SHOWN]: picked,
    [PRODUCT_MEMBERSHIP_SHOWN]: draft,
    sell: _sell,
    plans: _plans,
    ...props
  }: Record<string, unknown>,
  sale: SectionSale | null,
  forVisitors: boolean
) {
  const terms = sale ? sale.membership : (draft as MembershipTerms | undefined);
  // What to do in the editor is no visitor's to read.
  if (!terms && forVisitors) return null;
  const currency = sale?.currency ?? (typeof picked === 'string' ? picked : '');
  const empty = CREATOR_SELLING_WORDS.section.membership;
  const selling = {
    sell: MEMBERSHIP_SELL,
    ...(sale ? {} : { sellState: 'unavailable' as const }),
  };
  return (
    <PricingTable
      {...(props as Omit<ComponentProps<typeof PricingTable>, 'plans'>)}
      plans={
        terms && currency
          ? membershipPlans(
              terms,
              currency,
              BUYER_SELLING_WORDS.membership,
              sale?.buyHref
            ).map((plan) => ({
              ...plan,
              ...selling,
              ...(plan.yearlyPrice ? { yearlySell: MEMBERSHIP_SELL } : {}),
            }))
          : [
              {
                name: empty.empty,
                price: '',
                perks: [empty.emptyHint],
                ...selling,
              },
            ]
      }
      // No price yet, so nothing it's paid by.
      {...(terms ? {} : { labels: { month: '' } })}
      {...(sale
        ? {}
        : {
            sellLabels: {
              unavailable: CREATOR_SELLING_WORDS.saleCard.notOnSaleYet,
            },
          })}
    />
  );
}

/** One ready block's section, as pageBlocks and the pop-ups draw it. */
function drawReady(
  block: ReadyBlock,
  unfinished:
    ((block: { id: string; missing: string[] }) => ReactNode) | undefined,
  forVisitors: boolean,
  forms?: { state?: FormState | null },
  sales?: Readonly<Record<string, SectionSale>>,
  privacy?: PrivacyLink | null
) {
  if (block.missing.length)
    return unfinished?.({ id: block.id, missing: block.missing });
  if (isSellingBlock(block.type) || block.sells) {
    // Only what pageBlocks passes: a live page's sales, or a preview's.
    const sale =
      sales && Object.hasOwn(sales, block.id) ? sales[block.id] : null;
    if (block.sells) return callCard(block.props, sale);
    if (block.type === 'lead-magnet') return freeDownload(block.props, sale);
    if (block.type === SERVICE_CARD) return serviceSection(block.props, sale);
    if (block.type === MEMBERSHIP_TABLE)
      return membershipSection(block.props, sale, forVisitors);
    if (block.type === 'pack-row')
      return (
        <PackRow
          {...(packRowProps(
            block.props,
            sale && {
              price: priceWords(sale, BUYER_SELLING_WORDS.price),
              buyHref: sale.buyHref,
            },
            CREATOR_SELLING_WORDS.saleCard.notOnSaleYet
          ) as ComponentProps<typeof PackRow>)}
        />
      );
    if (block.type === TIP_JAR)
      return sale
        ? tipJarOnSale(block.props, sale)
        : tipJarInEditor(block.props);
    return sale ? onSale(block.props, sale) : notOnSale(block.props);
  }
  const posting = isPostingBlock(block.type);
  const locked = forms && block.type === LOCKED_LINK;
  // The right code was typed (#513): the link itself, for a browser that
  // doesn't follow the page on to it.
  if (locked && forms.state?.blockId === block.id && forms.state.open)
    return linkRow(forms.state.open, {
      ...block.props,
      title: block.props.label,
    });
  const drawn = drawBlock(
    block.type as EditorBlockType,
    forms && (posting || locked)
      ? {
          ...block.props,
          ...(posting
            ? visitorSendProps(
                block.type,
                block.id,
                forms.state,
                block.props.labels
              )
            : unlockProps(block.props, block.id, forms.state)),
        }
      : block.props,
    Boolean(unfinished),
    forVisitors
  );
  // The creator's Privacy policy right under what asks for visitors'
  // details (#10).
  return posting && privacy ? (
    <>
      {drawn}
      <FormPrivacyNote privacy={privacy} />
    </>
  ) : (
    drawn
  );
}

/** The page's Privacy policy, or Levuche's (formPrivacyLink). */
type PrivacyLink = FormPrivacy;

/**
 * A section's own custom style (C19), when it's drawn as written:
 * CreatorPage puts its scoped rules in the page's stylesheet.
 */
function sectionStyle(block: ReadyBlock): { customCss?: string } {
  const css = block.props.customCss;
  return !block.missing.length && typeof css === 'string' && css.trim()
    ? { customCss: css }
    : {};
}

/**
 * In the editor, a section that shows in a sheet or pop-up stays where it
 * is on the page, under a line naming the pop-up, so the creator can find
 * and change it.
 */
const inOverlayNote = (name: string, children: ReactNode, plays = false) => (
  <>
    <p
      data-in-overlay={name}
      className="text-site-text-2 m-0 text-sm font-semibold"
    >
      Shows only in the pop-up a link to #{name} opens
      {/* A player in a pop-up plays right there on a live page (app#996). */}
      {plays ? ', and plays there on your live page' : ''}
    </p>
    {children}
  </>
);

/**
 * The block with its uploaded pictures sized (#1202), on a page the app
 * draws itself; a live page's pictures are sized by the sites Worker.
 */
const sized = (
  block: ReadyBlock,
  pictures: ReadonlyMap<string, PictureSize> | undefined
): ReadyBlock =>
  pictures?.size
    ? { ...block, props: sizedProps(block.type, block.props, pictures) }
    : block;

/** The sections that show a clock, which take `drawnAt`. */
const CLOCKS: ReadonlySet<string> = new Set(['countdown', 'local-time']);

/**
 * A clock on a page that runs no script, told when the page was drawn, so
 * the style sheet can move it from there (sites/src/page-clock.ts).
 */
const timed = (block: ReadyBlock, drawnAt: number | undefined): ReadyBlock =>
  drawnAt !== undefined && CLOCKS.has(block.type)
    ? { ...block, props: { ...block.props, drawnAt } }
    : block;

/** A page's or heading's words, to tell whether they say the same. */
const plainTitle = (value: unknown) =>
  typeof value === 'string' && value.trim()
    ? value.trim().replace(/\s+/g, ' ').toLowerCase()
    : null;

/**
 * A page's saved blocks as the grid draws them, in reading order. A block
 * that isn't filled in yet is left out, or, in the editor (`unfinished`),
 * drawn by that function instead, so the creator sees where it will go.
 * A selling section shows to visitors only while it's on sale (`sales`,
 * #190), with a link to its buy page; the editor draws every one.
 * A section set to show in a sheet or pop-up (C6) is left off the page and
 * drawn by pageOverlaySheets, except in the editor, where it stays in place.
 */
export function pageBlocks(
  blocks: Pick<Block, 'id' | 'type' | 'props'>[],
  unfinished?: (block: { id: string; missing: string[] }) => ReactNode,
  {
    forVisitors = false,
    forms,
    states,
    sales,
    privacy,
    pictures,
    preview = false,
    anchors = false,
    title,
    drawnAt,
  }: {
    /**
     * Drawn for visitors (a live page, the private preview link), not the
     * creator: nothing loads from another site before it's pressed (#262).
     */
    forVisitors?: boolean;
    /**
     * The page's Privacy policy, or Levuche's when it has none
     * (formPrivacyLink, #662), drawn under each form section, contact form
     * and newsletter sign-up (#10). Left out, or null, no line shows.
     */
    privacy?: PrivacyLink | null;
    /**
     * Drawn on a live page, where a form section, contact form or
     * newsletter sign-up posts to the sites Worker (C7, #513): each one
     * gets its address, and the one just sent its state.
     * Left out (the editor, previews, the private link), a form sends
     * nowhere.
     */
    forms?: { state?: FormState | null };
    /**
     * The visitor's page states (C14). Drawn for visitors, a section set to
     * show only after (or only until) a state is on shows only then. The
     * editor shows every section, each marked by ui.
     */
    states?: readonly string[];
    /**
     * Drawn on a live page (#190): the selling sections this version was
     * published on sale with. Any other selling section isn't drawn.
     */
    sales?: Readonly<Record<string, SectionSale>>;
    /**
     * The sizes of the page's uploaded pictures (pagePictureSizes), on a
     * page the app draws itself: a showcase or the private preview link
     * (#1202). Each picture then gets its width, height and srcset, as on a
     * live page. Left out, pictures draw as saved.
     */
    pictures?: ReadonlyMap<string, PictureSize>;
    /**
     * A small preview of the page (PagePreview, #1280): every selling
     * section is drawn, on sale at its price when `sales` has it, else as
     * "Not on sale yet", where a plain drawing would leave them all out.
     */
    preview?: boolean;
    /**
     * Give every section a name to link to (madeAnchor), where its creator
     * gave it none: on a site with several pages (#6), so one-page sites
     * draw as they did.
     */
    anchors?: boolean;
    /**
     * The page's name, where it has no profile to say it (untitled). The
     * first Heading with the same words is drawn as the page's h1, in place
     * of a second one only screen readers hear (CreatorPage's `title`).
     */
    title?: string | null;
    /**
     * When the page is drawn (ms), where it runs no script: its clocks
     * move on from there by the style sheet alone (sites/src/page-clock.ts).
     */
    drawnAt?: number;
  } = {}
): PageBlock[] {
  let toName = plainTitle(title);
  const shownSales = forVisitors || preview ? sales : undefined;
  return readyBlocks(
    blocks,
    Boolean(unfinished),
    preview
      ? new Set(blocks.filter((one) => sellsHere(one)).map((one) => one.id))
      : saleIds(forVisitors, sales)
  ).flatMap((block) => {
    if (block.overlay && !unfinished) return [];
    if (forVisitors && !blockShows(block.props.showWhen, states)) return [];
    const namesPage =
      toName !== null &&
      block.type === 'section-heading' &&
      !block.overlay &&
      !block.missing.length &&
      plainTitle(block.props.title) === toName;
    if (namesPage) toName = null;
    const drawn = drawReady(
      timed(
        sized(
          namesPage
            ? { ...block, props: { ...block.props, headingAs: 'h1' } }
            : block,
          pictures
        ),
        drawnAt
      ),
      unfinished,
      forVisitors,
      forms,
      shownSales,
      privacy
    );
    return [
      {
        id: block.id,
        kind: block.kind,
        // Its own sizes on the grid, in the form its settings pick (a map
        // tile, a small social card): ui's blockGridSize.
        size: blockGridSize(block.type, block.props),
        ...sectionStyle(block),
        ...(namesPage ? { namesPage } : {}),
        children: block.overlay
          ? inOverlayNote(
              block.overlay,
              drawn,
              playsInOverlay(block.type, block.props)
            )
          : (anchors &&
                !(typeof block.props.id === 'string' && block.props.id)) ||
              // The form or code just sent: its own address comes back here
              // (formAction, unlockProps), whatever name its creator gave it.
              ((isPostingBlock(block.type) || block.type === LOCKED_LINK) &&
                forms?.state?.blockId === block.id)
            ? anchored(block.id, drawn)
            : drawn,
      },
    ];
  });
}

/** A section with the place its link jumps to, which takes no room. */
const anchored = (id: string, section: ReactNode) => (
  <>
    <span
      id={madeAnchor(id)}
      aria-hidden="true"
      className="absolute scroll-mt-6 sm:scroll-mt-26"
    />
    {section}
  </>
);

/**
 * The sheets and pop-ups a page's links open (C6), each holding the
 * sections set to show in it, in page order, for CreatorPage's `overlays`.
 * Nothing when no link opens one, so such a page draws as before. They're
 * the browser's own dialogs, opened with no script (SiteOverlay).
 */
export function pageOverlaySheets(
  blocks: Pick<Block, 'id' | 'type' | 'props'>[],
  {
    forVisitors = false,
    forms,
    states,
    sales,
    privacy,
    pictures,
    drawnAt,
  }: {
    forVisitors?: boolean;
    /** As for pageBlocks: the Privacy policy under each form (#10). */
    privacy?: PrivacyLink | null;
    /** As for pageBlocks: a form in a sheet or pop-up posts on a live page. */
    forms?: { state?: FormState | null };
    /** As for pageBlocks: the visitor's page states (C14). */
    states?: readonly string[];
    /** As for pageBlocks: the selling sections on sale (#190). */
    sales?: Readonly<Record<string, SectionSale>>;
    /** As for pageBlocks: the page's picture sizes (#1202). */
    pictures?: ReadonlyMap<string, PictureSize>;
    /** As for pageBlocks: when a page with no script is drawn. */
    drawnAt?: number;
  } = {}
): ReactNode[] {
  const ready = readyBlocks(blocks, false, saleIds(forVisitors, sales)).filter(
    (block) => !forVisitors || blockShows(block.props.showWhen, states)
  );
  return overlaySheets(ready).map(({ overlay, blocks: inside }) => (
    <SiteOverlay key={overlay.id} overlay={overlay}>
      <OverlayStyle blocks={inside} />
      {inside.map((block) => (
        <div
          key={block.id}
          data-page-block={block.id}
          className="flex min-w-0 flex-col"
        >
          {drawReady(
            timed(sized(block, pictures), drawnAt),
            undefined,
            forVisitors,
            forms,
            forVisitors ? sales : undefined,
            privacy
          )}
        </div>
      ))}
    </SiteOverlay>
  ));
}

/**
 * The custom style (C19) of the sections in a sheet or pop-up. They aren't
 * among the page's blocks, so the page's stylesheet doesn't have their
 * rules: the sheet carries its own, checked and scoped by ui as the page's.
 */
function OverlayStyle({ blocks }: { blocks: readonly ReadyBlock[] }) {
  const css = customStyleSheet(
    undefined,
    blocks.map((block) => sectionStyle(block).customCss)
  );
  return css ? (
    // Checked and re-written by ui's custom style: it can't hold a `<`.
    <style data-site-custom="" dangerouslySetInnerHTML={{ __html: css }} />
  ) : null;
}
