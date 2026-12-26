// The sections the app reads from other sites (#253), as they're kept once
// read: this run reaches no other site, so what each shows is made up here.

/** An address a kept picture has (src/lib/files.ts `fileUrl`). */
const KEPT = 'http://localhost:3100/files/0f8d6c1e-5b0a-4c55-9a3e-2b7f1d9c4e10';

const at = (day: string) => `${day}T10:00:00.000Z`;

/** What the app keeps on a section it has read, from `of`. */
const read = (of: string, shown: unknown) => ({
  data: { of, shown },
  updatedAt: at('2026-12-20'),
});

const repo = (
  name: string,
  description: string,
  stars: number,
  language: string,
  languageColor: string
) => ({
  name,
  owner: 'maya-example',
  description,
  stars,
  forks: Math.round(stars / 9),
  language,
  languageColor,
});

/** A year of days that starts on a Wednesday and ends on a Friday. */
const year = Array.from({ length: 53 }, (_, week) =>
  Array.from({ length: week === 0 ? 4 : week === 52 ? 6 : 7 }, (_, day) =>
    week > 49 ? 1 + ((week + day) % 6) : (week * 5 + day * 3) % 11 < 4 ? 0 : day
  )
);

/** Each live section with its link and what was read, `picture` for all. */
export const liveSections = (
  picture: string = KEPT
): Record<string, Record<string, unknown>> => ({
  'latest-videos': {
    title: 'New on YouTube',
    channel: 'https://www.youtube.com/@maya-example',
    channelHref: 'https://www.youtube.com/@maya-example',
    ...read(
      'youtube:@maya-example',
      [
        ['Centring clay, slowly', '2026-12-18'],
        ['Three glazes I keep going back to', '2026-12-11'],
        ['What a cracked bowl taught me about drying', '2026-12-04'],
        ['Studio tour', '2026-11-27'],
        ['Older than the limit shows', '2026-11-20'],
      ].map(([title, day], n) => ({
        title,
        href: `https://www.youtube.com/watch?v=example000${n}`,
        thumbnail: picture,
        at: at(day),
      }))
    ),
  },
  'latest-posts': {
    title: 'From the blog',
    feed: 'https://blog.example.com/feed',
    ...read('https://blog.example.com/feed', [
      {
        title: 'Why I fire twice',
        href: 'https://blog.example.com/twice',
        excerpt:
          'The first firing makes the clay hard enough to glaze. The second makes it a bowl.',
        image: picture,
        at: at('2026-12-15'),
      },
      {
        title: 'A shelf of failures',
        href: 'https://blog.example.com/failures',
        excerpt: 'I keep every pot that went wrong.',
        at: at('2026-12-01'),
      },
    ]),
  },
  'podcast-episodes': {
    title: 'The kiln talks',
    feed: 'https://show.example.com/rss',
    allHref: 'https://show.example.com/',
    ...read('https://show.example.com/rss', [
      {
        title: '12. Selling at a market for the first time',
        audioUrl: 'https://audio.example.com/12.mp3',
        href: 'https://show.example.com/12',
        transcriptUrl: 'https://show.example.com/12.html',
        image: picture,
        at: at('2026-12-16'),
        seconds: 2520,
      },
      {
        title: '11. Clay bodies',
        audioUrl: 'https://audio.example.com/11.mp3',
        at: at('2026-12-02'),
        seconds: 3723,
      },
    ]),
  },
  'repo-card': {
    repo: 'https://github.com/maya-example/kiln-log',
    ...read(
      'maya-example/kiln-log',
      repo(
        'kiln-log',
        'Keeps every firing, with its temperatures and what came out.',
        1240,
        'TypeScript',
        '#3178c6'
      )
    ),
  },
  'repo-list': {
    title: 'Open source',
    profile: 'https://github.com/maya-example',
    ...read('maya-example', [
      repo('kiln-log', 'Keeps every firing.', 1240, 'TypeScript', '#3178c6'),
      repo('glaze', 'Mixes glazes by weight.', 310, 'Python', '#3572A5'),
      repo('potters-wheel', 'A wheel to spin.', 42, 'Rust', '#dea584'),
    ]),
  },
  'package-stats': {
    package: 'https://www.npmjs.com/package/kiln-log',
    ...read('kiln-log', {
      name: 'kiln-log',
      version: '2.4.1',
      weeklyDownloads: 18300,
      history: [
        9000, 9800, 11000, 10400, 12800, 13100, 12900, 14700, 15200, 16800,
        17100, 18300,
      ],
    }),
  },
  'contribution-graph': {
    title: 'My year on GitHub',
    profile: 'https://github.com/maya-example',
    ...read('maya-example', { weeks: year }),
  },
  'live-status': {
    channel: 'https://www.twitch.tv/maya_example',
    ...read('twitch:maya_example', {
      live: true,
      channel: 'Maya_Example',
      url: 'https://www.twitch.tv/maya_example',
      title: 'Throwing twenty bowls before lunch',
    }),
    // "Live" is believed only for a while, so this check is always a new one.
    updatedAt: '2099-01-01T00:00:00.000Z',
  },
});
