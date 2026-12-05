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
  type EditorBlockType,
} from '@/lib/blocks';
import type { Block } from '@/lib/db';
import {
  editorFeaturedProduct,
  liveFeaturedProduct,
} from '@/lib/selling/featured-product';
import type { Product } from '@/lib/selling/products';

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
  inEditor: boolean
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
    default: {
      const Drawn = PLAIN_BLOCKS[type] as ComponentType<
        Record<string, unknown>
      >;
      return <Drawn {...props} />;
    }
  }
}

/**
 * A page's saved blocks as the grid draws them, in reading order. A block
 * that isn't filled in yet is left out, or, in the editor (`unfinished`),
 * drawn by that function instead, so the creator sees where it will go.
 *
 * A selling section (#188) shows on the live page only with a product and
 * the price its version carries (withLivePrices, from the Put on sale
 * press the version pins), its button a plain link to its buy page. In
 * the editor it shows the price of its product now (`products`), or "Not
 * on sale yet" before one is picked. Draft previews and preview links
 * draw drafts, which never carry a price: they leave it out.
 */
export function pageBlocks(
  blocks: Pick<Block, 'id' | 'type' | 'props'>[],
  unfinished?: (block: { id: string; missing: string[] }) => ReactNode,
  products?: readonly Product[] | null
): SiteGridBlock[] {
  return blocks.flatMap((block) => {
    const panel = blockPanel(block.type);
    if (!panel) return [];
    const { props, missing } = readyProps(block.type, block.props);
    if (missing.length && !unfinished) return [];
    const selling = isSellingBlock(block.type);
    const children = missing.length
      ? unfinished?.({ id: block.id, missing })
      : selling
        ? unfinished
          ? editorFeaturedProduct(block.props, props, products)
          : liveFeaturedProduct(block.id, block.props, props)
        : drawBlock(block.type as EditorBlockType, props, Boolean(unfinished));
    if (selling && !children) return [];
    return [{ id: block.id, kind: panel.kind, children }];
  });
}
