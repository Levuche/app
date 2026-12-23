// Who a creator page is about, as JSON-LD in its head (#321). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../../src/test/load-ui.ts';
import type { PageSnapshot } from '../../src/lib/db.ts';

const { creatorJsonLd, jsonLdScript, socialAccounts } =
  await import('./structured-data.ts');

const site = { handle: 'asha', base: 'https://asha.levuche.page' };

function page(
  path: string,
  blocks: [string, Record<string, unknown>][],
  more: Partial<PageSnapshot> = {}
): PageSnapshot {
  return {
    id: `page-${path || 'home'}`,
    path,
    title: path || 'Home',
    frame: 'beside',
    hidden: false,
    blocks: blocks.map(([type, props], at) => ({
      id: `block-${at}`,
      type,
      props,
    })),
    layouts: {},
    ...more,
  } as PageSnapshot;
}

const header = {
  name: 'Asha Rao',
  tagline: 'Home cooking, one pot at a time.',
  avatar: 'https://app.levuche.com/files/asha.webp',
};

const home = page('', [
  ['creator-header', header],
  [
    'social-icons',
    {
      links: [
        { label: 'Instagram', href: 'https://www.instagram.com/asha.cooks/' },
        // The same account written another way: listed once.
        { label: 'Instagram', href: 'https://instagram.com/asha.cooks' },
        { label: 'YouTube', href: 'https://www.youtube.com/@ashacooks#top' },
        // Not a full https address of another site: left out.
        { label: 'Old blog', href: 'http://asha.example.com' },
        { label: 'Email', href: 'mailto:asha@example.com' },
        { label: 'Short link', href: 'https://asha.levuche.page/go/shop' },
        // A paid link isn't one of the creator's accounts.
        { label: 'Pans', href: 'https://pans.example/r/asha', sponsored: true },
        // Nor one paid another way (ui 0.17.0: a choice, not a toggle).
        {
          label: 'Knives',
          href: 'https://knives.example/r/asha',
          sponsored: 'affiliate',
        },
        {
          label: 'Boards',
          href: 'https://boards.example/r/asha',
          sponsored: 'hidden',
        },
        // Unfinished, so the page doesn't draw it.
        { label: '', href: 'https://www.pinterest.com/ashacooks/' },
      ],
    },
  ],
  ['social-card', { platform: 'tiktok', handle: '@ashacooks' }],
  [
    'social-card',
    { platform: 'x', handle: 'ashacooks', href: 'https://x.com/ashacooks' },
  ],
  // Anyone's links can be in a list of links: never taken as the creator's.
  [
    'link-list',
    { links: [{ label: 'My friend', href: 'https://www.instagram.com/sam/' }] },
  ],
]);

/** The JSON inside a script element, which must be the whole string. */
function jsonIn(html: string) {
  const found = /^<script type="application\/ld\+json">([^<]*)<\/script>$/.exec(
    html
  );
  assert.ok(found, html);
  return JSON.parse(found[1]);
}

test('a live home page names its creator, their accounts and the site', () => {
  const data = jsonIn(
    creatorJsonLd({ site, page: home, home, noindex: false })
  );
  assert.deepEqual(data, {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        url: 'https://asha.levuche.page/',
        mainEntity: {
          '@type': 'Person',
          '@id': 'https://asha.levuche.page/#creator',
          name: 'Asha Rao',
          description: 'Home cooking, one pot at a time.',
          image: 'https://app.levuche.com/files/asha.webp',
          url: 'https://asha.levuche.page/',
          sameAs: [
            'https://www.instagram.com/asha.cooks/',
            'https://www.youtube.com/@ashacooks',
            'https://www.tiktok.com/@ashacooks',
            'https://x.com/ashacooks',
          ],
        },
      },
      {
        '@type': 'WebSite',
        '@id': 'https://asha.levuche.page/#website',
        name: 'Asha Rao',
        url: 'https://asha.levuche.page/',
      },
    ],
  });
});

test('another page names the creator from the home page, with its own accounts', () => {
  const recipes = page('recipes', [
    [
      'social-icons',
      { links: [{ label: 'Blog', href: 'https://asha.blog/' }] },
    ],
  ]);
  const data = jsonIn(
    creatorJsonLd({ site, page: recipes, home, noindex: false })
  );
  assert.equal(data['@graph'].length, 1);
  assert.deepEqual(data['@graph'][0], {
    '@type': 'ProfilePage',
    url: 'https://asha.levuche.page/recipes',
    mainEntity: {
      '@type': 'Person',
      '@id': 'https://asha.levuche.page/#creator',
      name: 'Asha Rao',
      description: 'Home cooking, one pot at a time.',
      image: 'https://app.levuche.com/files/asha.webp',
      url: 'https://asha.levuche.page/',
      sameAs: ['https://asha.blog/'],
    },
  });
});

test('a page with no profile and no accounts names the handle and its title', () => {
  const bare = page('', [], { shareTitle: 'Asha’s kitchen' });
  const [profilePage, website] = jsonIn(
    creatorJsonLd({ site, page: bare, home: bare, noindex: false })
  )['@graph'];
  assert.deepEqual(profilePage.mainEntity, {
    '@type': 'Person',
    '@id': 'https://asha.levuche.page/#creator',
    name: 'asha',
    url: 'https://asha.levuche.page/',
  });
  assert.equal(website.name, 'Asha’s kitchen');
});

test('a page kept to its link or a site hidden from search gets none', () => {
  // serve.ts passes noindex for both, the same flag that adds the
  // page's <meta name="robots" content="noindex">.
  const hidden: PageSnapshot = { ...home, path: 'secret', hidden: true };
  assert.equal(creatorJsonLd({ site, page: hidden, home, noindex: true }), '');
  assert.equal(creatorJsonLd({ site, page: home, home, noindex: true }), '');
});

test('a name with </script> in it stays inside the element', () => {
  const name = 'Asha</script><script>alert(1)</script><!--';
  const sneaky = page('', [['creator-header', { name, tagline: 'a & b > c' }]]);
  const html = creatorJsonLd({
    site,
    page: sneaky,
    home: sneaky,
    noindex: false,
  });
  assert.equal(html.match(/<\/script/gi)?.length, 1);
  assert.equal(html.match(/<script/gi)?.length, 1);
  assert.doesNotMatch(html, /<!--/);
  const data = jsonIn(html);
  assert.equal(data['@graph'][0].mainEntity.name, name);
  assert.equal(data['@graph'][0].mainEntity.description, 'a & b > c');
  assert.equal(data['@graph'][1].name, name);
  assert.equal(
    jsonLdScript({ a: '<&>' }),
    '<script type="application/ld+json">{"a":"\\u003c\\u0026\\u003e"}</script>'
  );
});

test('only the Social icons and Social card sections give accounts', () => {
  assert.deepEqual(socialAccounts(home.blocks.slice(4), site.base), []);
  // A section the page leaves off (no accounts filled in) gives none.
  assert.deepEqual(
    socialAccounts(
      page('', [['social-icons', { links: [] }]]).blocks,
      site.base
    ),
    []
  );
});

test('a map card’s place is in the data, linked to the page (#1000)', () => {
  const studio = {
    place: 'Asha’s kitchen',
    address: '12 Lake Road, Pune',
    lat: 18.52,
    lng: 73.85,
    hours: [
      { days: 'Mon–Fri', time: '10 am–7 pm' },
      { days: 'Sat', time: 'By appointment' },
    ],
  };
  const dataOf = (blocks: [string, Record<string, unknown>][]) => {
    const at = page('', [['creator-header', header], ...blocks]);
    const html = creatorJsonLd({ site, page: at, home: at, noindex: false });
    return JSON.parse(html.replace(/^<script[^>]*>|<\/script>$/g, ''))[
      '@graph'
    ] as Record<string, unknown>[];
  };
  const graph = dataOf([['map-card', studio]]);
  const place = graph.find((one) => one['@type'] === 'LocalBusiness');
  assert.deepEqual(place, {
    '@type': 'LocalBusiness',
    '@id': 'https://asha.levuche.page/#place-block-1',
    name: 'Asha’s kitchen',
    address: '12 Lake Road, Pune',
    geo: { '@type': 'GeoCoordinates', latitude: 18.52, longitude: 73.85 },
    openingHoursSpecification: [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '10:00',
        closes: '19:00',
      },
    ],
  });
  assert.deepEqual(graph[0].mentions, [{ '@id': place?.['@id'] }]);

  // With no pin and no clean hours, a place and nothing guessed.
  assert.deepEqual(
    dataOf([
      [
        'map-card',
        {
          place: 'The pier',
          lat: 18.5,
          hours: [{ days: 'Daily', time: '9–5' }],
        },
      ],
    ]).at(-1),
    {
      '@type': 'Place',
      '@id': 'https://asha.levuche.page/#place-block-1',
      name: 'The pier',
    }
  );

  // An unfinished card isn't drawn, so it isn't in the data either.
  assert.equal(
    'mentions' in dataOf([['map-card', { address: 'Somewhere' }]])[0],
    false
  );

  // A name can't end the script element, and a hidden page says nothing.
  const sly = page('', [['map-card', { ...studio, place: '</script><b>x' }]]);
  const html = creatorJsonLd({ site, page: sly, home: sly, noindex: false });
  assert.equal(html.match(/<\/script>/g)?.length, 1);
  assert.equal(
    creatorJsonLd({ site, page: sly, home: sly, noindex: true }),
    ''
  );
});
