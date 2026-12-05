import {
  AppBadges,
  AppleMusicEmbed,
  BookingCard,
  BookingEmbed,
  CalendarEmbed,
  CameraIcon,
  CreatorHeader,
  DeezerEmbed,
  EmailIcon,
  FaqList,
  FeaturedLink,
  FeaturedPack,
  GlobeIcon,
  ImageGrid,
  InstagramPost,
  LinkCard,
  LinkChip,
  LinkEmbed,
  LinkList,
  LogoTile,
  MapCard,
  MembershipCard,
  MessageCard,
  QrCode,
  QuoteBlock,
  SaveContact,
  SectionHeading,
  SiteImage,
  SocialCard,
  SocialIcons,
  SoundCloudEmbed,
  Spacer,
  SpotifyEmbed,
  Testimonials,
  TextBlock,
  TicketEmbed,
  TikTokVideo,
  VideoIcon,
  YouTubeVideo,
  type SiteGridBlock,
} from '@levuche/ui';
import type { ComponentProps, ComponentType, ReactNode } from 'react';
import {
  blockPanel,
  isSellingBlock,
  readyProps,
  sectionHeading,
  type EditorBlockType,
} from '@/lib/blocks';
import type { Block } from '@/lib/db';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';

/** An icon that fits a link's address, for social icons and link rows. */
export function linkIcon(href: string, size = 20): ReactNode {
  const address = href.toLowerCase();
  if (address.startsWith('mailto:')) return <EmailIcon size={size} />;
  if (/instagram\.com|threads\.(net|com)|pinterest\./.test(address))
    return <CameraIcon size={size} />;
  if (/youtube\.com|youtu\.be|tiktok\.com|twitch\.tv|vimeo\.com/.test(address))
    return <VideoIcon size={size} />;
  return <GlobeIcon size={size} />;
}

const withIcons = <T extends { href: string }>(links: T[]) =>
  links.map((link) => ({ ...link, icon: linkIcon(link.href) }));

/** The blocks drawn with their own props, apart from drawBlock's cases. */
type PlainBlock = Exclude<
  EditorBlockType,
  'creator-header' | 'social-icons' | 'link-list' | 'text-block' | 'site-image'
>;

/** The blocks that take what readyProps checked as it is. */
const PLAIN_BLOCKS: Record<PlainBlock, ComponentType<never>> = {
  'social-card': SocialCard,
  'save-contact': SaveContact,
  'link-card': LinkCard,
  'featured-link': FeaturedLink,
  'logo-tile': LogoTile,
  'link-chip': LinkChip,
  'app-badges': AppBadges,
  'booking-card': BookingCard,
  'membership-card': MembershipCard,
  'image-grid': ImageGrid,
  'section-heading': SectionHeading,
  'quote-block': QuoteBlock,
  spacer: Spacer,
  testimonials: Testimonials,
  'faq-list': FaqList,
  'message-card': MessageCard,
  'map-card': MapCard,
  'qr-code': QrCode,
  'youtube-video': YouTubeVideo,
  'spotify-embed': SpotifyEmbed,
  'soundcloud-embed': SoundCloudEmbed,
  'apple-music-embed': AppleMusicEmbed,
  'deezer-embed': DeezerEmbed,
  'tiktok-video': TikTokVideo,
  'instagram-post': InstagramPost,
  'link-embed': LinkEmbed,
  'calendar-embed': CalendarEmbed,
  'ticket-embed': TicketEmbed,
  'booking-embed': BookingEmbed,
};

/** One block, drawn from what was checked by readyProps. */
function drawBlock(
  type: EditorBlockType,
  props: Record<string, unknown>,
  inEditor: boolean,
  forVisitors: boolean
) {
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
      return <SocialIcons {...p} links={withIcons(p.links)} />;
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
      return <Drawn {...props} {...sectionHeading(type, inEditor)} />;
    }
  }
}

/**
 * A selling section in the editor, before the sale card (#189): its words
 * and picture, with "Not on sale yet" where the product's price goes and a
 * button that does nothing.
 */
const notOnSale = (props: Record<string, unknown>) => (
  <FeaturedPack
    {...(props as ComponentProps<typeof FeaturedPack>)}
    price={CREATOR_SELLING_WORDS.saleCard.notOnSaleYet}
    headingAs="p"
  />
);

/**
 * A page's saved blocks as the grid draws them, in reading order. A block
 * that isn't filled in yet is left out, or, in the editor (`unfinished`),
 * drawn by that function instead, so the creator sees where it will go.
 * A selling section shows only in the editor for now: nothing is on sale
 * until the sale card (#189) and the buy route (#190) draw it for buyers.
 */
export function pageBlocks(
  blocks: Pick<Block, 'id' | 'type' | 'props'>[],
  unfinished?: (block: { id: string; missing: string[] }) => ReactNode,
  {
    forVisitors = false,
  }: {
    /**
     * Drawn for visitors (a live page, the private preview link), not the
     * creator: nothing loads from another site before it's pressed (#262).
     */
    forVisitors?: boolean;
  } = {}
): SiteGridBlock[] {
  return blocks.flatMap((block) => {
    const panel = blockPanel(block.type);
    if (!panel) return [];
    if (isSellingBlock(block.type) && !unfinished) return [];
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length && !unfinished) return [];
    return [
      {
        id: block.id,
        kind: panel.kind,
        children: missing.length
          ? unfinished?.({ id: block.id, missing })
          : isSellingBlock(block.type)
            ? notOnSale(props)
            : drawBlock(
                block.type as EditorBlockType,
                props,
                Boolean(unfinished),
                forVisitors
              ),
      },
    ];
  });
}
