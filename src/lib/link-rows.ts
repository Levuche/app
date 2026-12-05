/*
 * Players, calendars and inline booking pages as link rows for visitors
 * (#255). A live page frames no other site, so these sections show a cover
 * and a link out; with nothing to show they drew a tall empty box (a 9:16
 * TikTok, a 36rem calendar) over a small link. page-blocks.tsx draws the
 * row; this says where it goes.
 */
import { calendarEmbed, filled, youtubeId } from '@levuche/ui';
import { isPlayerBlock } from './blocks.ts';

/**
 * Where a section that plays another site's content sends a visitor when
 * it's drawn as a link row (`linkRow`), or null when it keeps its own
 * look: it has a cover, or isn't one of those sections. A calendar goes to
 * its public calendar page, never the address pasted, which may be the
 * calendar's secret one; one that isn't Google's or Outlook's is left out.
 */
export function linkRowHref(
  type: string,
  props: Record<string, unknown>
): string | null | undefined {
  const text = (name: string) =>
    typeof props[name] === 'string' ? (props[name] as string).trim() : '';
  const https = (link: string) => (/^https:\/\//i.test(link) ? link : null);
  if (type === 'calendar-embed') return calendarEmbed(text('src'))?.src ?? null;
  if (type === 'booking-embed')
    return props.display === 'inline' ? https(text('src')) : undefined;
  if (!isPlayerBlock(type) || filled(text('poster'))) return undefined;
  if (type === 'youtube-video') {
    const id = youtubeId(text('video'));
    return id
      ? (https(text('video')) ?? `https://www.youtube.com/watch?v=${id}`)
      : null;
  }
  return https(text('url'));
}
