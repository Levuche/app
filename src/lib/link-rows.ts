/*
 * Players, calendars and inline booking pages as link rows for visitors
 * (#255). A live page runs no script, so a calendar and an inline booking
 * page can't show there, and a player that can't play there (Twitch, whose
 * player needs the page's host) shows a cover and a link out; with no
 * cover it drew a tall empty box over a small link. page-blocks.tsx draws
 * the row; this says where it goes.
 *
 * A player that plays on the page itself (ui 0.30.0, #1223) keeps its own
 * look with or without a cover: its box is the player the visitor opens
 * with a press, not an empty one.
 */
import { calendarEmbed, filled, youtubeId } from '@levuche/ui';
import { isPlayerBlock } from './blocks.ts';
import { playsInOverlay } from './page-overlays.ts';

/**
 * Where a section that plays another site's content sends a visitor when
 * it's drawn as a link row (`linkRow`), or undefined when it keeps its own
 * look: it has a cover, it plays on the page itself, or it isn't one of
 * those sections. Null when there is nothing to link. A calendar goes to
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
  // It plays right there: the player, never a row that leaves the page.
  if (playsInOverlay(type, props)) return undefined;
  if (type === 'youtube-video') {
    const id = youtubeId(text('video'));
    return id
      ? (https(text('video')) ?? `https://www.youtube.com/watch?v=${id}`)
      : null;
  }
  return https(text('url'));
}
