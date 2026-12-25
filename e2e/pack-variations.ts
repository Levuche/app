import { liveSections } from './live-sections.ts';

// The nine sections of the Growth, Feeds and Developer packs that creators
// can add (#197, #253), each with everything filled in and every variation
// its settings offer: e2e/pack-sections.spec.ts draws them all in a real
// browser. src/lib/pack-variations.test.ts fails when a section gets a new
// choice, switch or number that isn't tried here. Everything is made up.

export type Props = Record<string, unknown>;

/** An address a kept picture has; the spec answers it with a real one. */
export const PICTURE =
  'https://app.levuche-test.org/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';

const pick = (name: string, more: Props = {}): Props => ({
  name,
  href: `https://example.com/${encodeURIComponent(name)}`,
  image: PICTURE,
  imageAlt: '',
  note: 'I use it every day, and it has never let me down.',
  price: '$48',
  ...more,
});

const event = (title: string, day: number, more: Props = {}): Props => ({
  title,
  date: `Sat ${day} Feb`,
  dateTime: `2027-02-${String(day).padStart(2, '0')}T18:30`,
  end: `2027-02-${String(day).padStart(2, '0')}T21:00`,
  timeZone: 'Asia/Kolkata',
  venue: 'Clay Hall',
  city: 'Pune',
  href: 'https://example.com/tickets',
  ...more,
});

/** Each section with everything filled in. */
export const PACK_SECTIONS: Record<string, Props> = {
  'top-picks': {
    title: 'Things I use',
    picks: [
      pick('The kiln in my studio', { affiliate: true }),
      pick('Glaze brushes, set of six'),
      pick('Apron', { image: undefined, note: undefined }),
      pick('A book on clay', { price: undefined, affiliate: true }),
    ],
  },
  'event-list': {
    title: 'Come and see me',
    data: [
      event('Open studio', 6),
      event('Winter market', 13, { soldOut: true }),
      event('Throwing for beginners', 20, { href: undefined }),
    ],
  },
  'locked-link': {
    label: 'Early access to the winter glazes',
    mode: 'code',
    href: 'https://example.com/early',
    code: 'Clay 10',
    message: 'This page shows kilns at 1,200 degrees. Keep children away.',
  },
  ...liveSections(PICTURE),
};

/**
 * One section's variations: the settings each tries on top of the ones
 * above. A choice's options are all here, a switch both ways, and a number
 * at both ends of its range.
 */
const each = (name: string, values: readonly unknown[], more: Props = {}) =>
  values.map((value): Props => ({ ...more, [name]: value }));

const itemLayouts: Props[] = [
  { itemLayout: 'stack' },
  ...['grid', 'carousel', 'masonry'].flatMap((itemLayout) => [
    { itemLayout, perPhone: 1, perTablet: 1, perComputer: 1 },
    { itemLayout, perPhone: 2, perTablet: 2, perComputer: 2 },
    { itemLayout, perPhone: 3, perTablet: 3, perComputer: 3 },
    { itemLayout, perPhone: 3, perTablet: 4, perComputer: 4 },
    { itemLayout, perPhone: 2, perTablet: 3, perComputer: 5 },
    { itemLayout, perPhone: 3, perTablet: 4, perComputer: 6 },
  ]),
  ...['peek', 'arrows', 'dots'].flatMap((name) =>
    each(name, [true, false], { itemLayout: 'carousel' })
  ),
];

export const OWN_VARIATIONS: Record<string, Props[]> = {
  'top-picks': [...itemLayouts, ...each('newTab', [true, false])],
  'event-list': [...itemLayouts, ...each('calendar', [true, false])],
  'locked-link': [
    ...['code', 'age', 'warning'].flatMap((mode) =>
      each('buttonVariant', ['solid', 'outline', 'soft', 'text'], { mode })
    ),
    ...each('minAge', [13, 99], { mode: 'age' }),
    ...each('newTab', ['auto', true, false], { mode: 'warning' }),
    ...each('sponsored', [false, true, 'affiliate', 'hidden'], {
      mode: 'warning',
    }),
    ...each('nofollow', [true, false], { mode: 'warning' }),
  ],
  'latest-videos': [
    ...each('columns', [1, 2, 3], { limit: 12 }),
    ...each('limit', [1, 12]),
    { channelHref: undefined },
    { channelLabel: 'All my videos' },
  ],
  'latest-posts': [
    ...each('showImages', [true, false]),
    ...each('newTab', [true, false]),
    ...each('limit', [1, 12]),
  ],
  'podcast-episodes': [
    ...each('limit', [1, 20]),
    { allHref: undefined },
    { allLabel: 'Every episode' },
  ],
  'repo-card': [],
  'repo-list': each('columns', [1, 2]),
  'package-stats': [],
  'contribution-graph': [{ title: undefined }],
  'live-status': [],
};

/** The colours every section can take. */
export const TONES = [
  'surface',
  'muted',
  'inset',
  'accent',
  'band',
  'notice',
  'outline',
  'plain',
] as const;

/** The rest of the look every section shares. */
export const LOOK_VARIATIONS: Props[] = [
  ...each('size', ['sm', 'md', 'lg']),
  ...each('radius', ['theme', 'none', 'sm', 'md', 'lg', 'full']),
  ...each('align', ['start', 'center', 'end']),
  ...each('shadow', ['none', 'sm', 'md', 'lg']),
  ...['solid', 'gradient', 'soft', 'outline', 'glass'].map((fill) => ({
    surface: { fill, color: '#0f766e', color2: '#7c3aed' },
  })),
  { background: { type: 'gradient', stops: ['accent', 'band'] } },
  { background: { type: 'pattern', pattern: 'dots', color: 'accent' } },
];

/** A page's looks and the versions of each, as the Design tab offers them. */
export const LOOKS = [
  'clean',
  'soft',
  'bold',
  'night',
  'paper',
  'terminal',
] as const;

const LONG =
  'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen and what I learned';
const WORD = 'averyveryverylongnamewithnospacesinitanywhereatall';
const SCOPED = '@a-very-long-organisation-name/averyverylongpackagename-core';

/** The same sections with the longest words people write. */
export const LONG_SECTIONS: Record<string, Props> = {
  'top-picks': {
    title: LONG,
    picks: [
      pick(LONG, {
        note: LONG,
        price: '₹1,24,99,999.00 each',
        affiliate: true,
      }),
      pick(WORD, { image: undefined, note: WORD }),
    ],
  },
  'event-list': {
    title: LONG,
    data: [
      event(LONG, 6, { venue: LONG, city: WORD }),
      event(WORD, 13, { date: 'Saturday 13 February 2027', soldOut: true }),
    ],
  },
  'locked-link': {
    ...PACK_SECTIONS['locked-link'],
    label: LONG,
    mode: 'warning',
    message: `${LONG} ${WORD}`,
  },
  ...Object.fromEntries(
    Object.entries(liveSections(PICTURE)).map(([type, props]) => [
      type,
      longer(type, props),
    ])
  ),
};

/** A live section whose names and words are as long as they come. */
function longer(type: string, props: Props): Props {
  const data = props.data as { of: string; shown: unknown };
  const grow = (item: Props): Props => ({
    ...item,
    ...(item.title ? { title: LONG } : {}),
    ...(item.excerpt ? { excerpt: `${LONG}. ${WORD}` } : {}),
    // A repository and an npm package have a name, never a title.
    ...(type.startsWith('repo-')
      ? { name: WORD, description: LONG, stars: 1_234_567, forks: 98_765 }
      : {}),
    // The longest name a Twitch channel can have, in its widest letters.
    ...(type === 'live-status' ? { channel: 'W'.repeat(25) } : {}),
    ...(type === 'package-stats'
      ? {
          name: SCOPED,
          version: '10.24.113-beta.7',
          weeklyDownloads: 98_765_432,
        }
      : {}),
  });
  return {
    ...props,
    ...(props.title ? { title: LONG } : {}),
    ...(type === 'package-stats'
      ? { package: `https://www.npmjs.com/package/${SCOPED}` }
      : {}),
    data: {
      ...data,
      ...(type === 'package-stats' ? { of: SCOPED } : {}),
      shown: Array.isArray(data.shown)
        ? (data.shown as Props[]).map(grow)
        : grow(data.shown as Props),
    },
  };
}

/** The same sections on a page in Arabic, which reads right to left. */
export const ARABIC_SECTIONS: Record<string, Props> = {
  'top-picks': {
    title: 'أدواتي المفضلة',
    picks: [
      pick('الفرن في الاستوديو', { note: 'أستخدمه كل يوم.', affiliate: true }),
      pick('فرش التزجيج', { note: 'طقم من ست فرش.' }),
    ],
  },
  'event-list': {
    title: 'تعالوا لزيارتي',
    data: [
      event('الاستوديو المفتوح', 6, { venue: 'قاعة الطين', city: 'دبي' }),
      event('سوق الشتاء', 13, { venue: 'الميناء', soldOut: true }),
    ],
  },
  'locked-link': {
    ...PACK_SECTIONS['locked-link'],
    label: 'وصول مبكر',
    mode: 'age',
  },
  ...liveSections(PICTURE),
};
