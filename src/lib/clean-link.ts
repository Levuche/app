/*
 * Share-tracking parts that phone apps add to a link when it's copied
 * (#290): Instagram's ?igsh=, YouTube's and Spotify's ?si=, TikTok's
 * ?_t=&_r=…, X's ?s=&t=, and the utm_ parts those apps add. They say who
 * shared the link and from which device, so they're dropped before a link
 * goes on a page. Anything else (a coupon, ?aff=, a video's ?t=) stays.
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

const onHost = (host: string, hosts: readonly string[]) =>
  hosts.some((one) => host === one || host.endsWith(`.${one}`));

/**
 * `href` without the share-tracking parts its app added, or as it was when
 * it has none, isn't a web link, or can't be read. On a known app's link,
 * its utm_ parts go too: the app put them there, not the creator.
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
  const drop = (key: string) =>
    CLICK_IDS.includes(key.toLowerCase()) ||
    (own !== undefined && (own.parts.includes(key) || /^utm_/i.test(key)));
  // The query is cut by hand so every part that stays is kept as typed.
  const parts = url.search.slice(1).split('&');
  const kept = parts.filter((part) => {
    const key = part.split('=')[0];
    try {
      return !drop(decodeURIComponent(key.replace(/\+/g, ' ')));
    } catch {
      return true;
    }
  });
  if (kept.length === parts.length) return href;
  url.search = kept.length ? `?${kept.join('&')}` : '';
  return url.href;
}
