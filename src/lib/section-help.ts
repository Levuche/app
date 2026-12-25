/*
 * Each section's own help page on levuche.com (#470): its page in the
 * component gallery, `/components/<id>`, with its sample, every way it
 * can look and its written help. The section's panel in the editor links
 * there ("Help with this section", page-editor.tsx).
 *
 * GALLERY_PAGES is the website's GALLERY (website src/lib/gallery.ts), the
 * sections that have a page. Add a section here only once its page is on
 * levuche.com (levuche-new-section, part 3); section-help.test.ts fails
 * while an offered section has none, so a new section isn't done until it
 * does. Plain data, so it's tested without a browser.
 */

/** The sections with a page in levuche.com's component gallery. */
export const GALLERY_PAGES: readonly string[] = [
  'creator-header',
  'social-icons',
  'social-card',
  'save-contact',
  'local-time',
  'link-list',
  'link-card',
  'featured-link',
  'action-card',
  'logo-tile',
  'link-chip',
  'app-badges',
  'booking-card',
  'membership-card',
  'collection',
  'booking-embed',
  'calendar-embed',
  'ticket-embed',
  'site-image',
  'image-grid',
  'youtube-video',
  'spotify-embed',
  'soundcloud-embed',
  'apple-music-embed',
  'deezer-embed',
  'amazon-music-embed',
  'tiktok-video',
  'instagram-post',
  'link-embed',
  'section-heading',
  'text-block',
  'quote-block',
  'testimonials',
  'faq-list',
  'spacer',
  'message-card',
  'contact-form',
  'newsletter-band',
  'form-section',
  'map-card',
  'qr-code',
  // Pack sections kept free for now (14 Dec 2026).
  'countdown',
  'logo-strip',
  'text-strip',
  'media-kit',
  'stats-row',
  'timeline',
  'goal-tracker',
  'progress-list',
  'reel-grid',
  'image-carousel',
  'before-after',
  'now-playing',
  'tech-stack',
  'discount-code',
  'tile-gallery',
  'video-tile',
  'audio-player',
  // Read from GitHub's public API (#1014).
  'github-profile',
  'top-picks',
  'event-list',
  'event-card',
  'locked-link',
  // Read from their own sites (#253).
  'latest-videos',
  'latest-posts',
  'podcast-episodes',
  'repo-card',
  'repo-list',
  'package-stats',
  'contribution-graph',
  'live-status',
];

/**
 * A section's help page, under the gallery's address (`galleryUrl` in
 * src/lib/site.ts), or null when it has none, as a selling section.
 */
export function sectionHelpHref(galleryUrl: string, type: string) {
  return GALLERY_PAGES.includes(type)
    ? `${galleryUrl.replace(/\/+$/, '')}/${encodeURIComponent(type)}`
    : null;
}
