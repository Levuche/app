import { liveSections } from '../live-sections';
import { SETTINGS } from '../section-settings';

// The sample pages e2e/render-check.spec.ts draws (app#1177): made up here,
// never a creator's page, since this repo is public. Together they use
// every section the app offers, both page frames and a page design with
// its own look, colours and corners. Add a page here when a new kind of
// page or design needs watching; its drawing is written on the first run
// with UPDATE_DRAWINGS=1.

/** A picture address on the app's own host, as uploads are kept. */
const PICTURE = 'http://localhost:3100/files/render-check/blue.png';

type Block = { id: string; type: string; props: Record<string, unknown> };

const blocksOf = (
  types: string[],
  settings: Record<string, Record<string, unknown>> = SETTINGS(PICTURE)
): Block[] => {
  return types.map((type, i) => ({
    id: `s${String(i + 1).padStart(2, '0')}`,
    type,
    props: settings[type],
  }));
};

/** A published version as `versions.snapshot` holds it (SiteSnapshot). */
const snapshot = (
  title: string,
  blocks: Block[],
  { frame = 'beside', theme = {} }: { frame?: string; theme?: object } = {}
) => ({
  theme,
  pages: [
    {
      id: 'home',
      path: '',
      title,
      frame,
      hidden: false,
      blocks,
      layouts: {},
    },
  ],
});

/** Sections a short page shows, for the page designs. */
const SHORT = [
  'creator-header',
  'social-icons',
  'link-list',
  'featured-link',
  'text-block',
  'testimonials',
  'faq-list',
  'stats-row',
  'newsletter-band',
];

/** Each sample page by name: its drawing is drawings/<name>.html. */
export const SAMPLE_PAGES: Record<string, ReturnType<typeof snapshot>> = {
  // Every section, beside one another on wide screens (the default frame).
  'every-section': snapshot(
    'Every section',
    blocksOf(Object.keys(SETTINGS(PICTURE)))
  ),
  // The same sections down one column.
  'every-section-column': snapshot(
    'Every section, one column',
    blocksOf(Object.keys(SETTINGS(PICTURE))),
    { frame: 'column' }
  ),
  // The sections the app reads from other sites (#253), as kept once read.
  'live-sections': snapshot(
    'Live sections',
    blocksOf(Object.keys(liveSections()), liveSections())
  ),
  // A short page in a dark design of its own.
  'night-design': snapshot('Night design', blocksOf(SHORT), {
    theme: {
      look: 'night',
      scheme: 'dark',
      corners: 'round',
      buttonShape: 'pill',
      rows: 'even',
    },
  }),
  // A short page in a light design with square corners.
  'paper-design': snapshot('Paper design', blocksOf(SHORT), {
    frame: 'column',
    theme: { look: 'paper', corners: 'square', buttonShape: 'square' },
  }),
};
