import { randomUUID } from 'node:crypto';

// One of every section a creator can add, filled in, for pages made to be
// as full as a page may be (e2e/stress.spec.ts, e2e/load/). `t` changes
// every word on them: longer, in another script, or typed to break things.

const X = (n) => 'https://example.com/' + n;
const A = 'https://example.com/media/';

/** What a creator might type, to at most the shortest limit a label has. */
export const WORDS = {
  plain: (text) => text,
  long: (text) =>
    (text + ' Donaudampfschifffahrtsgesellschaftskapitän').slice(0, 38),
  hindi: (text) => ('परीक्षण ' + text).slice(0, 38),
  gujarati: (text) => ('ચકાસણી ' + text).slice(0, 38),
  arabic: (text) => ('اختبار ' + text).slice(0, 38),
  odd: (text) => ('😀<b>&" ' + text).slice(0, 38),
};

/** Sections that show what was read from another site: made up elsewhere. */
const READ = [
  ...['github-profile', 'latest-videos', 'latest-posts', 'podcast-episodes'],
  ...[
    'repo-card',
    'repo-list',
    'package-stats',
    'contribution-graph',
    'live-status',
  ],
];

/** Each section type with its settings. */
const every = (t, picture) => {
  const P = () => picture;
  return {
    'creator-header': {
      name: t('Stress Test'),
      tagline: t('Every section, every edge case'),
      avatar: P(64),
      avatarSize: 136,
      badge: t('Test'),
      verified: true,
    },
    'social-icons': {
      links: [
        'instagram.com/a',
        'youtube.com/@a',
        'tiktok.com/@a',
        'x.com/a',
        'github.com/a',
        'linkedin.com/in/a',
      ].map((h) => ({ href: 'https://' + h, label: h.split('.')[0] })),
    },
    'social-card': {
      platform: 'instagram',
      handle: 'stress',
      href: 'https://instagram.com/a',
      name: t('Stress'),
      followers: 1234567,
      buttonAction: 'follow',
      pictures: [
        { src: P(10), alt: t('Lake') },
        { src: P(11), alt: t('Hill') },
      ],
    },
    'save-contact': {
      contact: { name: t('Stress Test') },
      buttonLabel: t('Save me'),
    },
    'link-list': {
      label: t('Links'),
      links: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
        label: t('Link ' + n),
        href: X(n),
        detail: t('Detail ' + n),
        ...(n % 2 ? { image: P(20 + n), imageAlt: '' } : {}),
      })),
    },
    'link-card': {
      href: X('card'),
      title: t('A link card'),
      detail: t('With words under it'),
      image: P(30),
      price: { value: '$1,299.99' },
      actions: [
        { label: t('Read'), href: X('r') },
        { label: t('Share'), href: X('s'), style: 'outline' },
      ],
    },
    'featured-link': {
      href: X('featured'),
      title: t('Featured link'),
      detail: t('Big picture'),
      image: P(31),
      ratio: 'video',
      price: { value: '$20' },
    },
    'action-card': {
      title: t('Do this'),
      detail: t('One clear step'),
      buttonLabel: t('Start now'),
      href: X('go'),
      ribbon: t('New'),
    },
    'logo-tile': { href: X('tile'), title: t('Logo tile'), image: P(32) },
    'link-chip': { href: X('chip'), title: t('Link chip') },
    'app-badges': {
      apps: [
        { store: 'app-store', href: 'https://apps.apple.com/app/id1' },
        {
          store: 'google-play',
          href: 'https://play.google.com/store/apps/details?id=a.b',
        },
      ],
    },
    'booking-card': {
      title: t('Book me'),
      detail: t('One hour'),
      duration: t('60 min'),
      price: '$60',
      href: X('book'),
      buttonLabel: t('Pick a time'),
    },
    'membership-card': {
      title: t('Members'),
      price: '$9',
      period: t('a month'),
      was: '$19',
      saveLabel: t('Save half'),
      perks: ['One', 'Two', 'Three', 'Four'].map(t),
      href: X('join'),
      buttonLabel: t('Join'),
      featured: true,
    },
    collection: {
      title: t('Collection'),
      items: [1, 2, 3, 4, 5, 6].map((n) => ({
        title: t('Item ' + n),
        detail: t('About item ' + n),
        image: P(40 + n),
        imageAlt: '',
      })),
      itemLayout: 'carousel',
      arrows: true,
      dots: true,
    },
    'site-image': { src: P(50), alt: t('A road'), caption: t('A caption') },
    'image-grid': {
      images: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
        src: P(50 + n),
        alt: t('Picture ' + n),
      })),
      perComputer: 3,
    },
    'text-block': {
      title: t('Text'),
      text: t('Some text with a second sentence. And a third.'),
      actions: [{ label: t('More'), href: X('more') }],
    },
    'section-heading': {
      title: t('A heading'),
      detail: t('A line under it'),
      id: 'top',
    },
    'quote-block': {
      quote: t('Good food is mostly patience.'),
      name: t('A friend'),
    },
    spacer: { rows: 1, line: true },
    testimonials: {
      items: [1, 2, 3].map((n) => ({
        quote: t('Loved it ' + n),
        name: t('Person ' + n),
        rating: n + 2,
      })),
    },
    'faq-list': {
      items: [1, 2, 3, 4, 5].map((n) => ({
        question: t('Question ' + n + '?'),
        answer: t('Answer ' + n),
        open: n < 2,
      })),
    },
    'message-card': {
      channel: 'whatsapp',
      to: '+15551234567',
      name: t('Stress'),
      message: t('Hello!'),
      buttonLabel: t('Message me'),
    },
    'form-section': {
      title: t('Ask me'),
      fields: [
        { label: t('Name'), type: 'text', required: true },
        { label: t('Email'), type: 'email', required: true },
        { label: t('Phone'), type: 'phone' },
        { label: t('Message'), type: 'long' },
      ],
      buttonLabel: t('Send'),
    },
    'contact-form': { title: t('Contact') },
    'newsletter-band': {
      title: t('Newsletter'),
      detail: t('Once a month'),
      buttonLabel: t('Join'),
      placeholder: t('Your email'),
    },
    'map-card': {
      place: t('Surat'),
      address: t('Ring Road'),
      lat: 21.17,
      lng: 72.83,
      showMap: true,
      hours: [{ days: t('Mon to Fri'), time: '9:00–17:00' }],
    },
    'qr-code': { value: X('qr'), caption: t('Scan me'), download: true },
    'local-time': { city: 'mumbai', showDate: true, showOffset: true },
    countdown: {
      title: t('Launch'),
      to: '2027-06-01T09:00:00.000Z',
      showSeconds: true,
      doneLabel: t('It is here'),
    },
    'logo-strip': {
      label: t('As seen in'),
      mode: 'scroll',
      logos: [1, 2, 3, 4, 5].map((n) => ({
        src: P(70 + n),
        alt: t('Logo ' + n),
      })),
    },
    'text-strip': {
      items: ['New', 'Free delivery', 'Open now'].map(t),
      label: t('News'),
    },
    'media-kit': {
      title: t('Media kit'),
      intro: t('Work with me'),
      numbers: [
        { value: '1.2M', label: t('Followers') },
        { value: '87%', label: t('Women') },
      ],
      rates: [{ name: t('Reel'), price: '$900', detail: t('One') }],
      href: X('kit'),
      buttonLabel: t('Ask'),
    },
    'stats-row': {
      stats: [
        { value: 1200000, label: t('Views') },
        { value: 0, label: t('Zero') },
        { value: 99.9, label: t('Uptime'), suffix: '%' },
      ],
      animate: true,
    },
    timeline: {
      title: t('Timeline'),
      items: [1, 2, 3].map((n) => ({
        date: '202' + n,
        title: t('Year ' + n),
        detail: t('What happened'),
      })),
    },
    'goal-tracker': {
      title: t('Goal'),
      target: 10000,
      current: 12500,
      currency: 'USD',
      showPercent: true,
    },
    'progress-list': {
      title: t('Skills'),
      items: [
        { label: t('Bread'), value: 100, max: 100 },
        { label: t('Cake'), value: 0, max: 100 },
      ],
    },
    'reel-grid': {
      title: t('Reels'),
      reels: [1, 2, 3, 4].map((n) => ({
        image: P(80 + n),
        label: t('Reel ' + n),
        href: X('reel' + n),
      })),
    },
    'image-carousel': {
      label: t('Slides'),
      slides: [1, 2, 3, 4, 5].map((n) => ({
        src: P(90 + n),
        alt: t('Slide ' + n),
        caption: t('Caption ' + n),
      })),
      autoplay: 4,
      loop: true,
      counter: true,
    },
    'before-after': {
      before: { src: P(100), alt: t('Before') },
      after: { src: P(101), alt: t('After') },
      caption: t('Drag it'),
    },
    'now-playing': {
      kind: 'reading',
      title: t('A book'),
      by: t('Someone'),
      image: P(102),
    },
    'tech-stack': {
      title: t('Tools'),
      items: ['Oven', 'Scale', 'Knife'].map((n) => ({ name: t(n) })),
    },
    'discount-code': {
      title: t('Code'),
      code: 'STRESS-TEST-50',
      detail: t('Half off'),
    },
    'tile-gallery': {
      items: [1, 2, 3, 4, 5].map((n) => ({
        src: P(110 + n),
        alt: t('Tile ' + n),
        span: n == 1 ? '2x2' : '1x1',
      })),
      columns: 3,
    },
    'video-tile': {
      src: A + 'cc0-videos/flower.mp4',
      title: t('A flower'),
      poster: P(120),
      caption: t('It opens'),
    },
    'audio-player': { src: A + 'cc0-audio/t-rex-roar.mp3', title: t('A roar') },
    'github-profile': { profile: 'https://github.com/torvalds' },
    'top-picks': {
      title: t('Picks'),
      picks: [1, 2, 3].map((n) => ({
        name: t('Pick ' + n),
        href: X('p' + n),
        image: P(130 + n),
        imageAlt: '',
        note: t('Why'),
        price: '$' + n,
      })),
    },
    'event-list': {
      title: t('Events'),
      data: [1, 2, 3].map((n) => ({
        title: t('Event ' + n),
        date: '3 Mar 2027',
        venue: t('Hall ' + n),
      })),
      calendar: true,
    },
    'event-card': {
      title: t('Big event'),
      start: '2027-03-03T18:00:00.000Z',
      end: '2027-03-03T20:00:00.000Z',
      timeZone: 'Asia/Kolkata',
      venue: t('Town hall'),
      city: t('Surat'),
      href: X('event'),
      calendar: true,
    },
    'locked-link': {
      label: t('Secret'),
      mode: 'code',
      href: X('secret'),
      code: '1234',
      message: t('Ask me for the code'),
    },
    'latest-videos': {
      channel: 'https://www.youtube.com/@GoogleDevelopers',
      limit: 3,
      title: t('Videos'),
    },
    'latest-posts': {
      feed: 'https://blog.cloudflare.com/rss/',
      limit: 3,
      showImages: true,
      title: t('Posts'),
    },
    'podcast-episodes': {
      feed: 'https://feeds.simplecast.com/54nAGcIl',
      limit: 3,
      title: t('Episodes'),
    },
    'repo-card': { repo: 'https://github.com/cloudflare/workers-sdk' },
    'repo-list': { profile: 'https://github.com/cloudflare' },
    'package-stats': { package: 'https://www.npmjs.com/package/react' },
    'contribution-graph': {
      profile: 'https://github.com/torvalds',
      title: t('Contributions'),
    },
    'live-status': { channel: 'https://www.twitch.tv/twitch' },
    'youtube-video': {
      video: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      title: t('A film'),
    },
    'spotify-embed': {
      url: 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC',
      title: t('A song'),
    },
    'soundcloud-embed': {
      url: 'https://soundcloud.com/forss/flickermood',
      title: t('Sound'),
    },
    'apple-music-embed': {
      url: 'https://music.apple.com/us/album/1989/1440935467',
      title: t('Album'),
    },
    'deezer-embed': {
      url: 'https://www.deezer.com/en/track/3135556',
      title: t('Track'),
    },
    'amazon-music-embed': {
      url: 'https://music.amazon.com/albums/B0ABCDEFGH',
      title: t('Amazon'),
    },
    'tiktok-video': {
      url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
      title: t('TikTok'),
    },
    'instagram-post': {
      url: 'https://www.instagram.com/p/C1a2B3c4D5e/',
      title: t('Insta'),
    },
    'link-embed': {
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      title: t('Embed'),
    },
    'calendar-embed': {
      src: 'https://calendar.google.com/calendar/embed?src=en.indian%23holiday%40group.v.calendar.google.com',
      title: t('Calendar'),
    },
    'ticket-embed': {
      src: 'https://luma.com/embed/event/evt-AbC123xyz/simple',
      title: t('Tickets'),
    },
    'booking-embed': {
      src: 'https://calendly.com/desi-origins/30min',
      title: t('Booking'),
    },
  };
};

/**
 * A page's worth: `count` sections, the header first, the rest turned by
 * `turn`. Every picture is `picture`: this run reaches no other site.
 */
export function fullPage(picture, words = 'plain', turn = 0, count = 60) {
  const [header, ...rest] = Object.entries(every(WORDS[words], picture)).filter(
    ([type]) => !READ.includes(type)
  );
  const at = turn % rest.length;
  return [header, ...rest.slice(at), ...rest.slice(0, at)].slice(0, count);
}

const quoted = (text) => `'${String(text).replaceAll("'", "''")}'`;

/** SQL that puts full pages on a site: its home, then nine more. */
export function fullSiteSql(workspaceId, picture) {
  const site = `(SELECT id FROM sites WHERE workspace_id = ${quoted(workspaceId)})`;
  const names = Object.keys(WORDS);
  const sql = [];
  const fill = (page, words, turn) =>
    fullPage(picture, words, turn).forEach(([type, props], at) =>
      sql.push(
        `INSERT INTO blocks (id, page_id, type, props, position) VALUES ('${randomUUID()}', ${page}, '${type}', ${quoted(JSON.stringify(props))}, ${at});`
      )
    );
  const home = `(SELECT id FROM pages WHERE is_home = 1 AND site_id = ${site})`;
  sql.push(`DELETE FROM blocks WHERE page_id = ${home};`);
  fill(home, 'plain', 0);
  for (let n = 1; n < 10; n++) {
    const words = names[n % names.length];
    const id = randomUUID();
    sql.push(
      `INSERT INTO pages (id, site_id, path, title, position, frame) VALUES ('${id}', ${site}, 'full-${n}', ${quoted(WORDS[words](`Page ${n}`))}, ${n}, '${n % 2 ? 'column' : 'beside'}');`
    );
    fill(`'${id}'`, words, n * 7);
  }
  sql.push(
    `UPDATE sites SET draft_changed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE workspace_id = ${quoted(workspaceId)};`
  );
  return sql.join('\n');
}
