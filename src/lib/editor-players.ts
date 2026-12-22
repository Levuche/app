/**
 * Where a player loads from when the creator presses play in the editor's
 * preview (#1191). ui draws a player as a frame from the player's own site
 * once play is pressed, so the app's Content-Security-Policy (next.config.ts)
 * lets these, and only these, into `frame-src`.
 *
 * It is ui's IN_PAGE_PLAYER_ORIGINS (the players a live page lets play, on
 * the page or in a sheet; Amazon Music has one address for each of its
 * twelve country sites, ui 0.30.0) plus Twitch, whose player needs the
 * page's host and so plays in the editor but never on a live page. editor-players.test.ts
 * fails when ui adds a player whose address isn't here. Kept free of React
 * so next.config.ts can read it.
 */
export const EDITOR_PLAYER_ORIGINS = [
  'https://www.youtube-nocookie.com',
  'https://open.spotify.com',
  'https://www.tiktok.com',
  'https://www.instagram.com',
  'https://player.vimeo.com',
  'https://w.soundcloud.com',
  'https://www.loom.com',
  'https://embed.music.apple.com',
  'https://widget.deezer.com',
  'https://embed.podcasts.apple.com',
  'https://platform.twitter.com',
  'https://www.threads.com',
  // Amazon Music plays from the country site the link is on (ui#498).
  'https://music.amazon.com',
  'https://music.amazon.co.uk',
  'https://music.amazon.de',
  'https://music.amazon.fr',
  'https://music.amazon.it',
  'https://music.amazon.es',
  'https://music.amazon.co.jp',
  'https://music.amazon.in',
  'https://music.amazon.ca',
  'https://music.amazon.com.au',
  'https://music.amazon.com.br',
  'https://music.amazon.com.mx',
  'https://player.twitch.tv',
  'https://clips.twitch.tv',
] as const;
