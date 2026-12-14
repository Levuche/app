/*
 * Share-tracking parts that phone apps add to a link when it's copied
 * (#290): Instagram's ?igsh=, YouTube's and Spotify's ?si=, TikTok's
 * ?_t=&_r=…, X's ?s=&t=, and the utm_ parts those apps add. They say who
 * shared the link and from which device, so they're dropped before a link
 * goes on a page. Anything else (a coupon, ?aff=, a video's ?t=) stays,
 * and so do utm_ parts the creator or Levuche's link tagging put on an
 * app's link (utm_source=levuche on an x.com link): only a set an app's
 * Share button wrote goes (appUtm).
 * No imports: the sites Worker and the editor both use it.
 */

/** Ad and share click ids: never a part a creator adds on purpose. */
const CLICK_IDS = [
  'fbclid',
  'gclid',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'twclid',
  'ttclid',
  'yclid',
  'igshid',
];

/** Each app's own share parts, by the hosts its links use. */
const SHARE_PARTS: { hosts: string[]; parts: string[] }[] = [
  {
    hosts: ['instagram.com', 'threads.net', 'threads.com'],
    parts: ['igsh', 'xmt', 'slof'],
  },
  { hosts: ['youtube.com', 'youtu.be'], parts: ['si', 'feature', 'pp'] },
  { hosts: ['spotify.com', 'spotify.link'], parts: ['si', 'pi', 'nd'] },
  {
    hosts: ['tiktok.com'],
    parts: [
      '_t',
      '_r',
      '_d',
      'is_from_webapp',
      'is_copy_url',
      'sender_device',
      'sender_web_id',
      'web_id',
      'share_app_id',
      'share_item_id',
      'share_link_id',
      'social_share_type',
      'tt_from',
      'u_code',
      'checksum',
      'sec_uid',
      'sec_user_id',
      'timestamp',
      'source',
    ],
  },
  { hosts: ['x.com', 'twitter.com'], parts: ['s', 't', 'ref_src', 'ref_url'] },
  {
    hosts: ['facebook.com', 'fb.com', 'fb.watch'],
    parts: ['mibextid', 'rdid', 'share_url', 'sfnsn', 'extid'],
  },
  { hosts: ['linkedin.com'], parts: ['rcm', 'trk', 'trackingId', 'lipi'] },
  { hosts: ['reddit.com'], parts: ['share_id', 'rdt'] },
  {
    hosts: ['pinterest.com', 'pin.it'],
    parts: ['invite_code', 'sender', 'sfo'],
  },
  { hosts: ['snapchat.com'], parts: ['share_id', 'sid'] },
];

/**
 * The utm_source values apps write when a link is shared from them
 * (Instagram's ig_web_copy_link and qr, LinkedIn's share), and LinkedIn's
 * utm_campaign=share_via. A creator's or Levuche's own tags never use them.
 */
const APP_UTM_SOURCES = new Set([
  'share',
  'qr',
  'copy_link',
  'copylink',
  'share_sheet',
  'ig_web_copy_link',
  'ig_web_button_share_sheet',
  'ig_share_sheet',
  'ig_profile_share',
  'ig_mid',
]);

const onHost = (host: string, hosts: readonly string[]) =>
  hosts.some((one) => host === one || host.endsWith(`.${one}`));

/**
 * `href` without the share-tracking parts its app added, or as it was when
 * it has none, isn't a web link, or can't be read. On a known app's link,
 * its utm_ parts go too when the app put them there (appUtm); tags the
 * creator or Levuche's link tagging added stay, so a tagged X or LinkedIn
 * link keeps its tags on the live page.
 */
export function cleanLink(href: string): string {
  const typed = href.trim();
  if (!/^https?:\/\//i.test(typed) || !typed.includes('?')) return href;
  let url: URL;
  try {
    url = new URL(typed);
  } catch {
    return href;
  }
  const host = url.hostname.toLowerCase();
  const own = SHARE_PARTS.find((app) => onHost(host, app.hosts));
  const parts = url.search.slice(1).split('&');
  const keyOf = (part: string) => {
    try {
      return decodeURIComponent(part.split('=')[0].replace(/\+/g, ' '));
    } catch {
      return null;
    }
  };
  const fromApp = own !== undefined && appUtm(url, own.parts);
  const drop = (key: string) =>
    CLICK_IDS.includes(key.toLowerCase()) ||
    (own !== undefined &&
      (own.parts.includes(key) || (fromApp && /^utm_/i.test(key))));
  // The query is cut by hand so every part that stays is kept as typed.
  const kept = parts.filter((part) => {
    const key = keyOf(part);
    return key === null || !drop(key);
  });
  if (kept.length === parts.length) return href;
  url.search = kept.length ? `?${kept.join('&')}` : '';
  return url.href;
}

/**
 * Whether an app's link carries utm_ parts its Share button wrote: the link
 * has one of that app's own share parts or a click id beside them, or its
 * utm_source (or LinkedIn's utm_campaign=share_via) is one apps write
 * (APP_UTM_SOURCES). Tags a creator typed, or Levuche's own
 * (utm_source=levuche), are neither, so they stay.
 */
function appUtm(url: URL, shareParts: readonly string[]): boolean {
  const keys = [...url.searchParams.keys()];
  if (!keys.some((key) => /^utm_/i.test(key))) return false;
  if (
    keys.some(
      (key) => shareParts.includes(key) || CLICK_IDS.includes(key.toLowerCase())
    )
  )
    return true;
  const value = (name: string) => {
    for (const [key, one] of url.searchParams)
      if (key.toLowerCase() === name) return one.trim().toLowerCase();
    return '';
  };
  return (
    APP_UTM_SOURCES.has(value('utm_source')) ||
    value('utm_campaign') === 'share_via'
  );
}
