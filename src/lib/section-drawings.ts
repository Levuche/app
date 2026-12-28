/**
 * A small drawing of each section for "Add a section" (#705): its shape in
 * a few marks, so the list can be scanned by eye instead of read row by
 * row. One icon per group said nothing about the section itself.
 *
 * Each drawing sits on a 32 by 24 board and is made of plain marks, kept as
 * data so a test can check every section has one, that no two are alike
 * and that each stays on its board. `edit/section-drawing.tsx` draws them
 * in the row's own colour: `ink` marks are what the section is about, `soft`
 * ones the rest of its shape.
 */
export type DrawingTone = 'ink' | 'soft';

export type DrawingMark =
  /** A filled block: a button, a picture, a line of words. */
  | {
      is: 'bar';
      x: number;
      y: number;
      w: number;
      h: number;
      r: number;
      tone: DrawingTone;
    }
  /** An outlined box: a card, a field. */
  | {
      is: 'box';
      x: number;
      y: number;
      w: number;
      h: number;
      r: number;
      dashed?: true;
    }
  | { is: 'dot'; x: number; y: number; r: number; tone: DrawingTone }
  | { is: 'ring'; x: number; y: number; r: number }
  /** A stroked path. */
  | { is: 'line'; d: string }
  /** A filled path. */
  | { is: 'shape'; d: string; tone: DrawingTone };

export const DRAWING_WIDTH = 32;
export const DRAWING_HEIGHT = 24;

const bar = (
  x: number,
  y: number,
  w: number,
  h: number,
  tone: DrawingTone = 'ink',
  r = Math.min(1, h / 2)
): DrawingMark => ({ is: 'bar', x, y, w, h, r, tone });
const box = (
  x: number,
  y: number,
  w: number,
  h: number,
  r = 1.5,
  dashed = false
): DrawingMark =>
  dashed ? { is: 'box', x, y, w, h, r, dashed } : { is: 'box', x, y, w, h, r };
const dot = (
  x: number,
  y: number,
  r: number,
  tone: DrawingTone = 'ink'
): DrawingMark => ({ is: 'dot', x, y, r, tone });
const ring = (x: number, y: number, r: number): DrawingMark => ({
  is: 'ring',
  x,
  y,
  r,
});
const line = (d: string): DrawingMark => ({ is: 'line', d });
const shape = (d: string, tone: DrawingTone = 'ink'): DrawingMark => ({
  is: 'shape',
  d,
  tone,
});

const round = (n: number) => Math.round(n * 100) / 100;

/** A play triangle pointing right, around a middle point. */
const play = (x: number, y: number, size: number): DrawingMark =>
  shape(
    `M${round(x - size * 0.4)} ${round(y - size / 2)}v${round(size)}l${round(size * 0.9)} ${round(-size / 2)}z`
  );

/** A five-pointed star around a middle point. */
const star = (
  x: number,
  y: number,
  r: number,
  tone: DrawingTone = 'ink'
): DrawingMark => {
  const points = Array.from({ length: 10 }, (_, i) => {
    const reach = i % 2 === 0 ? r : r * 0.45;
    const turn = (Math.PI / 5) * i - Math.PI / 2;
    return `${round(x + reach * Math.cos(turn))} ${round(y + reach * Math.sin(turn))}`;
  });
  return shape(`M${points.join('L')}z`, tone);
};

/** A year of contributions: small squares, some days busier than others. */
const BUSY = ['0120121', '1021102', '0112010', '2010121'];
const contributions = BUSY.flatMap((week, row) =>
  [...week].map((busy, column) =>
    bar(
      3.5 + column * 3.7,
      3.5 + row * 4.5,
      2.8,
      3.2,
      busy === '0' ? 'soft' : 'ink',
      busy === '2' ? 0.4 : 0.8
    )
  )
);

export const SECTION_DRAWINGS: Readonly<
  Record<string, readonly DrawingMark[]>
> = {
  // Profile
  'creator-header': [
    dot(16, 7.5, 4.5),
    bar(9, 15, 14, 2),
    bar(11, 19, 10, 1.5, 'soft'),
  ],
  'social-icons': [
    dot(6.5, 12, 2.6),
    dot(12.8, 12, 2.6),
    dot(19.2, 12, 2.6),
    dot(25.5, 12, 2.6),
  ],
  'social-card': [
    box(3, 5, 26, 14),
    dot(9, 12, 3),
    bar(14, 9.5, 6, 2),
    bar(14, 13, 4.5, 1.5, 'soft'),
    bar(22, 10, 5, 4, 'ink', 2),
  ],
  'save-contact': [
    box(4, 4, 24, 16),
    dot(10.5, 10, 2.4),
    bar(7, 14.5, 7, 2, 'soft'),
    line('M21.5 7.5v6'),
    line('M19 11l2.5 2.5L24 11'),
    line('M18.5 16.5h6'),
  ],
  'local-time': [ring(16, 12, 8.5), line('M16 6.8V12l3.6 2.2')],

  // Links
  'link-list': [
    bar(4, 3.5, 24, 4.5, 'ink', 2.25),
    bar(4, 9.75, 24, 4.5, 'soft', 2.25),
    bar(4, 16, 24, 4.5, 'soft', 2.25),
  ],
  'link-card': [
    box(3, 5, 26, 14),
    bar(5.5, 7.5, 9, 9, 'soft'),
    bar(17, 9, 9, 2),
    bar(17, 13, 6, 1.5, 'soft'),
  ],
  'featured-link': [
    bar(4, 3, 24, 11, 'soft', 1.5),
    bar(9, 16.5, 14, 4.5, 'ink', 2.25),
  ],
  'action-card': [
    box(4, 3, 24, 18, 3),
    bar(7, 6.5, 12, 2),
    bar(7, 10, 8, 1.5, 'soft'),
    bar(6.5, 14, 19, 4.5, 'ink', 2.25),
  ],
  'logo-tile': [box(8, 4, 16, 16, 3), dot(16, 12, 4)],
  'link-chip': [bar(4, 8, 24, 8, 'soft', 4), dot(9, 12, 2), bar(13, 11, 11, 2)],
  'app-badges': [
    bar(2.5, 8.5, 12.5, 7, 'ink', 1.8),
    bar(17, 8.5, 12.5, 7, 'ink', 1.8),
  ],
  'locked-link': [
    box(4, 3.5, 24, 17, 3),
    bar(12.5, 11.5, 7, 5.5, 'ink', 1.2),
    line('M13.8 11.5V9.7a2.2 2.2 0 0 1 4.4 0v1.8'),
  ],

  // Offers
  'booking-card': [
    box(5, 5, 22, 16, 2),
    line('M5 9.8h22'),
    line('M11 3.2v3.4'),
    line('M21 3.2v3.4'),
    dot(10.5, 13.5, 1.1, 'soft'),
    dot(16, 13.5, 1.1, 'soft'),
    dot(10.5, 17.5, 1.1, 'soft'),
    bar(18.8, 12.6, 5, 5.5, 'ink', 1.2),
  ],
  'membership-card': [
    box(5, 2.5, 22, 19, 2),
    bar(8, 5.5, 9, 2),
    bar(8, 9.5, 6, 3.5, 'soft'),
    line('M8.2 16l1.2 1.2 2-2.2'),
    bar(13.5, 15.5, 10, 1.5, 'soft'),
  ],
  collection: [
    bar(3, 4.5, 7.5, 8.5, 'soft'),
    bar(12.25, 4.5, 7.5, 8.5, 'soft'),
    bar(21.5, 4.5, 7.5, 8.5, 'soft'),
    bar(3, 15, 5.5, 1.6),
    bar(12.25, 15, 5.5, 1.6),
    bar(21.5, 15, 5.5, 1.6),
    bar(3, 18.2, 3, 1.3, 'soft'),
    bar(12.25, 18.2, 3, 1.3, 'soft'),
    bar(21.5, 18.2, 3, 1.3, 'soft'),
  ],
  countdown: [
    bar(3, 6.5, 7, 11, 'ink', 1.5),
    bar(12.5, 6.5, 7, 11, 'ink', 1.5),
    bar(22, 6.5, 7, 11, 'ink', 1.5),
    dot(11.25, 10.3, 0.7, 'soft'),
    dot(11.25, 13.7, 0.7, 'soft'),
    dot(20.75, 10.3, 0.7, 'soft'),
    dot(20.75, 13.7, 0.7, 'soft'),
  ],
  'discount-code': [
    box(3.5, 6.5, 25, 11, 2, true),
    bar(7.5, 11, 10, 2),
    bar(21, 9.5, 4.5, 5, 'soft'),
  ],

  // Selling
  'featured-pack': [
    bar(4, 3, 24, 10, 'soft', 1.5),
    bar(4, 15, 10, 2),
    bar(4, 18.7, 6, 1.5, 'soft'),
    bar(19, 15, 9, 5.2, 'ink', 2),
  ],
  'pack-row': [
    box(2.5, 5, 27, 14),
    bar(5, 7.5, 9, 9, 'soft'),
    bar(16.5, 8, 7, 2),
    bar(16.5, 11.6, 4, 1.4, 'soft'),
    bar(21.5, 13.2, 5.5, 3.6, 'ink', 1.5),
  ],
  // A Free download (#365): a file coming down into a tray, then the field
  // for an email and the button that sends it.
  'lead-magnet': [
    line('M16 2.8v6.4'),
    line('M13 6.4l3 3 3-3'),
    line('M10.5 11.8h11'),
    box(3.5, 15, 15, 5.6, 1.2),
    bar(20.5, 15, 8, 5.6, 'ink', 1.5),
  ],
  // A Tip jar (#361): what it's for, then the amounts a fan can pick, one
  // of them picked, and "Other amount" under them.
  'tip-jar': [
    bar(9, 3.5, 14, 2),
    box(3.5, 8.5, 7, 6, 1.5),
    bar(12.5, 8.5, 7, 6, 'ink', 1.5),
    box(21.5, 8.5, 7, 6, 1.5),
    bar(10, 18, 12, 1.6, 'soft'),
  ],
  // A Service (#348): its name, what's included ticked off, then the time
  // it takes beside the button.
  'service-card': [
    bar(3.5, 3, 15, 2.2),
    dot(4.8, 8.6, 1.1),
    bar(8, 7.8, 16, 1.6, 'soft'),
    dot(4.8, 12.4, 1.1),
    bar(8, 11.6, 13, 1.6, 'soft'),
    bar(3.5, 17.4, 9, 1.8, 'soft'),
    bar(18.5, 16, 10, 4.6, 'ink', 1.5),
  ],
  // A Membership (#346): tiers side by side, the middle one picked.
  'pricing-table': [
    box(2.5, 5.5, 8, 13.5, 1.5),
    bar(12, 3.5, 8, 17, 'ink', 1.5),
    box(21.5, 5.5, 8, 13.5, 1.5),
    bar(4.3, 8.5, 4.4, 1.6),
    bar(4.3, 12, 4.4, 1.4, 'soft'),
    bar(23.3, 8.5, 4.4, 1.6),
    bar(23.3, 12, 4.4, 1.4, 'soft'),
  ],
  'top-picks': [
    star(6, 6, 3),
    bar(11, 5, 16, 2),
    bar(3.5, 10.6, 5, 4.4, 'soft'),
    bar(11, 11.8, 12, 2, 'soft'),
    bar(3.5, 16.4, 5, 4.4, 'soft'),
    bar(11, 17.6, 14, 2, 'soft'),
  ],

  // Pictures and video
  'site-image': [
    box(4, 3, 24, 14),
    line('M6.5 14.5l5.5-5.5 4 4 2.5-2.5 4.5 4'),
    dot(22, 7.2, 1.4),
    bar(9, 19.5, 14, 1.6, 'soft'),
  ],
  'image-grid': [
    bar(4, 3, 11.5, 8.5, 'soft'),
    bar(16.5, 3, 11.5, 8.5, 'ink'),
    bar(4, 12.5, 11.5, 8.5, 'ink'),
    bar(16.5, 12.5, 11.5, 8.5, 'soft'),
  ],
  'reel-grid': [
    bar(3, 3, 7.5, 18, 'soft', 1.5),
    bar(12.25, 3, 7.5, 18, 'soft', 1.5),
    bar(21.5, 3, 7.5, 18, 'soft', 1.5),
    play(6.6, 12, 3.2),
    play(15.85, 12, 3.2),
    play(25.1, 12, 3.2),
  ],
  'image-carousel': [
    bar(8, 3, 16, 13, 'ink', 1.5),
    bar(2, 5, 4.5, 9, 'soft'),
    bar(25.5, 5, 4.5, 9, 'soft'),
    dot(13, 20, 1),
    dot(16, 20, 1, 'soft'),
    dot(19, 20, 1, 'soft'),
  ],
  'before-after': [
    box(4, 4, 24, 16),
    bar(4, 4, 12, 16, 'soft', 1.5),
    line('M16 2.5v19'),
    dot(16, 12, 2.3),
  ],
  'tile-gallery': [
    bar(3, 3, 12, 18, 'soft'),
    bar(17, 3, 12, 8, 'ink'),
    bar(17, 13, 5.25, 8, 'soft'),
    bar(23.75, 13, 5.25, 8, 'soft'),
  ],
  'video-tile': [bar(4, 4, 24, 16, 'soft', 2), play(16, 12, 7)],
  'audio-player': [
    ring(8, 12, 4.8),
    play(8, 12, 4),
    bar(15, 9, 1.6, 6),
    bar(18, 6, 1.6, 12),
    bar(21, 8, 1.6, 8),
    bar(24, 10, 1.6, 4),
    bar(27, 7.5, 1.6, 9),
  ],
  'podcast-episodes': [
    dot(6, 6, 2.6),
    bar(11, 5, 16, 2, 'soft'),
    dot(6, 12, 2.6),
    bar(11, 11, 12, 2, 'soft'),
    dot(6, 18, 2.6),
    bar(11, 17, 14, 2, 'soft'),
  ],

  // Text
  'text-block': [
    bar(4, 4.5, 24, 1.8),
    bar(4, 8.7, 24, 1.8),
    bar(4, 12.9, 24, 1.8),
    bar(4, 17.1, 15, 1.8),
  ],
  'section-heading': [bar(4, 7.5, 19, 4.5), bar(4, 14.8, 11, 1.8, 'soft')],
  'quote-block': [
    shape(
      'M4 9.2V6.4A2.9 2.9 0 0 1 6.9 3.5h.9v1.9h-.6a1 1 0 0 0-1 1v.3h1.6v2.5z'
    ),
    shape(
      'M9.6 9.2V6.4a2.9 2.9 0 0 1 2.9-2.9h.9v1.9h-.6a1 1 0 0 0-1 1v.3h1.6v2.5z'
    ),
    bar(4, 12, 24, 1.8, 'soft'),
    bar(4, 15.8, 18, 1.8, 'soft'),
    bar(4, 19.8, 8, 1.5),
  ],
  spacer: [
    bar(4, 2.5, 24, 3.5, 'soft'),
    bar(4, 18, 24, 3.5, 'soft'),
    line('M16 8.8v6.4'),
    line('M13.8 10.8L16 8.6l2.2 2.2'),
    line('M13.8 13.2L16 15.4l2.2-2.2'),
  ],

  // Trust
  testimonials: [
    line(
      'M5 3.5h22a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H13.5l-4 4v-4H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z'
    ),
    bar(7, 7.5, 18, 1.7, 'soft'),
    bar(7, 11.2, 12, 1.7, 'soft'),
  ],
  'faq-list': [
    box(3, 3, 26, 7.5),
    box(3, 13.5, 26, 7.5),
    bar(6, 6, 12, 1.7),
    bar(6, 16.5, 9, 1.7),
    line('M22.6 6l1.7 1.6L26 6'),
    line('M22.6 16.5l1.7 1.6 1.7-1.6'),
  ],
  'logo-strip': [
    bar(2.5, 9.5, 6, 5),
    dot(13.5, 12, 2.9, 'soft'),
    shape('M18.5 14.7l3-5.4 3 5.4z'),
    bar(26, 10, 3.5, 4, 'soft', 2),
  ],
  'media-kit': [
    dot(7, 7, 3),
    bar(12, 5, 10, 2),
    bar(12, 8.6, 6, 1.5, 'soft'),
    line('M4 13h24'),
    bar(4, 15.5, 10, 1.6, 'soft'),
    bar(22, 15.5, 6, 1.6),
    bar(4, 19, 8, 1.6, 'soft'),
    bar(23, 19, 5, 1.6),
  ],
  'stats-row': [
    bar(3, 6.5, 7, 5.5),
    bar(12.5, 6.5, 7, 5.5),
    bar(22, 6.5, 7, 5.5),
    bar(3, 14.8, 5, 1.5, 'soft'),
    bar(12.5, 14.8, 5, 1.5, 'soft'),
    bar(22, 14.8, 5, 1.5, 'soft'),
  ],
  timeline: [
    line('M7 3v18'),
    dot(7, 6, 1.9),
    dot(7, 12, 1.9),
    dot(7, 18, 1.9),
    bar(11.5, 5, 14, 2, 'soft'),
    bar(11.5, 11, 10, 2, 'soft'),
    bar(11.5, 17, 12, 2, 'soft'),
  ],
  'goal-tracker': [
    bar(4, 5.5, 11, 2),
    bar(4, 11, 24, 4.5, 'soft', 2.25),
    bar(4, 11, 15, 4.5, 'ink', 2.25),
    bar(22, 18, 6, 1.5, 'soft'),
  ],
  'progress-list': [
    bar(4, 4.5, 24, 2.6, 'soft', 1.3),
    bar(4, 4.5, 18, 2.6, 'ink', 1.3),
    bar(4, 10.7, 24, 2.6, 'soft', 1.3),
    bar(4, 10.7, 11, 2.6, 'ink', 1.3),
    bar(4, 16.9, 24, 2.6, 'soft', 1.3),
    bar(4, 16.9, 21, 2.6, 'ink', 1.3),
  ],

  // Contact
  'message-card': [
    box(3.5, 6.5, 25, 11, 5.5),
    shape(
      'M8 9.3h5.2a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-2.6l-1.7 1.5v-1.5H8a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1z'
    ),
    bar(16.5, 11, 8.5, 2),
  ],
  'form-section': [
    ring(5.8, 5.8, 1.8),
    bar(10, 5, 13, 1.7, 'soft'),
    box(4, 9.7, 3.6, 3.6, 0.8),
    bar(10, 10.7, 9, 1.7, 'soft'),
    bar(4, 16.5, 10, 4.2, 'ink', 1.5),
  ],
  'contact-form': [
    box(4, 2.8, 24, 4.2, 1.2),
    box(4, 8.8, 24, 6.4, 1.2),
    bar(4, 17.2, 9, 4.2, 'ink', 1.5),
  ],
  'newsletter-band': [
    bar(8, 3.8, 16, 1.8, 'soft'),
    box(3, 9, 17, 7),
    bar(21.5, 9, 7.5, 7, 'ink', 1.5),
  ],

  // Feeds
  'now-playing': [
    bar(4, 6, 12, 12, 'soft', 1.5),
    bar(19, 12, 1.9, 6),
    bar(22.3, 7.5, 1.9, 10.5),
    bar(25.6, 10.3, 1.9, 7.7),
  ],
  'latest-videos': [
    bar(3, 4, 12, 8.5, 'soft', 1.5),
    bar(17, 4, 12, 8.5, 'soft', 1.5),
    play(9, 8.25, 3.6),
    play(23, 8.25, 3.6),
    bar(3, 15, 10, 1.7),
    bar(17, 15, 8, 1.7),
  ],
  'latest-posts': [
    bar(3, 4, 7, 6.5, 'soft'),
    bar(12.5, 4.5, 15, 1.8),
    bar(12.5, 8, 10, 1.4, 'soft'),
    bar(3, 13.5, 7, 6.5, 'soft'),
    bar(12.5, 14, 13, 1.8),
    bar(12.5, 17.5, 9, 1.4, 'soft'),
  ],
  'live-status': [
    dot(16, 12, 2.6),
    line('M11.6 7.6a6.2 6.2 0 0 0 0 8.8'),
    line('M20.4 7.6a6.2 6.2 0 0 1 0 8.8'),
    line('M8.2 4.6a10.5 10.5 0 0 0 0 14.8'),
    line('M23.8 4.6a10.5 10.5 0 0 1 0 14.8'),
  ],
  'event-card': [
    box(3, 3.5, 26, 17, 3),
    bar(6, 6.5, 6, 6.5, 'ink', 1.2),
    bar(14.5, 7, 10, 1.8, 'soft'),
    bar(14.5, 10.5, 7, 1.4, 'soft'),
    bar(6, 15.5, 9, 2.8, 'ink', 1.4),
    bar(17, 15.5, 9, 2.8, 'soft', 1.4),
  ],
  'event-list': [
    bar(3, 3.5, 6.5, 7.5, 'ink', 1.2),
    bar(12.5, 4.5, 12, 1.8, 'soft'),
    bar(12.5, 8, 7, 1.4, 'soft'),
    bar(3, 13, 6.5, 7.5, 'ink', 1.2),
    bar(12.5, 14, 14, 1.8, 'soft'),
    bar(12.5, 17.5, 8, 1.4, 'soft'),
  ],

  // Developer
  'tech-stack': [
    bar(3, 5, 9, 5.5, 'soft', 2.75),
    bar(13.5, 5, 11, 5.5, 'ink', 2.75),
    bar(3, 13.5, 12, 5.5, 'ink', 2.75),
    bar(16.5, 13.5, 8, 5.5, 'soft', 2.75),
  ],
  'github-profile': [
    dot(8, 8, 4),
    bar(15, 5.5, 11, 2),
    bar(15, 9.5, 7, 1.5, 'soft'),
    bar(4, 16, 6.5, 3.8, 'soft'),
    bar(12.75, 16, 6.5, 3.8, 'soft'),
    bar(21.5, 16, 6.5, 3.8, 'soft'),
  ],
  'contribution-graph': contributions,
  'repo-card': [
    box(3, 4, 26, 16),
    bar(6, 7, 10, 2),
    bar(6, 10.8, 17, 1.5, 'soft'),
    dot(7, 16, 1.3),
    bar(9.5, 15.25, 4, 1.5, 'soft'),
    star(18, 16, 1.9),
    bar(21, 15.25, 3.5, 1.5, 'soft'),
  ],
  'repo-list': [
    box(3, 3, 26, 8),
    bar(6, 5.2, 9, 1.8),
    bar(6, 8, 5, 1.2, 'soft'),
    box(3, 13, 26, 8),
    bar(6, 15.2, 12, 1.8),
    bar(6, 18, 6, 1.2, 'soft'),
  ],
  'package-stats': [
    bar(4, 3.5, 8, 2.4),
    line('M4 18.5l5-4 4 2 5-6.5 4 3 6-7.5'),
    bar(4, 20.6, 24, 0.9, 'soft', 0.45),
  ],

  // Places and codes
  'map-card': [
    line(
      'M16 21.5s6.5-5.8 6.5-10.6a6.5 6.5 0 1 0-13 0c0 4.8 6.5 10.6 6.5 10.6z'
    ),
    dot(16, 10.8, 2.2),
  ],
  'qr-code': [
    box(7, 3, 6.5, 6.5, 1),
    bar(9.2, 5.2, 2.1, 2.1, 'ink', 0.3),
    box(18.5, 3, 6.5, 6.5, 1),
    bar(20.7, 5.2, 2.1, 2.1, 'ink', 0.3),
    box(7, 14.5, 6.5, 6.5, 1),
    bar(9.2, 16.7, 2.1, 2.1, 'ink', 0.3),
    bar(15, 4.5, 2, 2, 'ink', 0.3),
    bar(15, 9.5, 2, 2, 'ink', 0.3),
    bar(9, 11, 2, 2, 'ink', 0.3),
    bar(18.5, 12, 2.2, 2.2, 'ink', 0.3),
    bar(22.8, 15.5, 2.2, 2.2, 'ink', 0.3),
    bar(15.5, 15.5, 2.4, 2.4, 'ink', 0.3),
    bar(19, 19, 2, 2, 'ink', 0.3),
  ],
  'text-strip': [
    bar(2, 7.5, 28, 9, 'soft', 1.5),
    bar(4.5, 11, 7, 2),
    dot(14, 12, 0.9),
    bar(16.5, 11, 8, 2),
    dot(27, 12, 0.9),
  ],
};

/** A section's drawing, when it has one. */
export function sectionDrawing(type: string): readonly DrawingMark[] | null {
  return Object.hasOwn(SECTION_DRAWINGS, type) ? SECTION_DRAWINGS[type] : null;
}
