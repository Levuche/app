// Titles, descriptions, sharing picture addresses and tagged links (#7).
// Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  barColorHex,
  cleanShareText,
  describedByHome,
  facePage,
  iconHash,
  levucheLink,
  MAX_SHARE_TITLE,
  pageShareCard,
  refCode,
  readSharingLook,
  shareCard,
  shareHash,
  sharePictureHash,
  sharePicturePath,
  searchName,
  searchTitle,
  shareText,
  siteIconHash,
  siteIconPath,
  siteName,
  taggedHref,
  tagFooterLinks,
  tagOutboundLinks,
  withoutMarks,
} from './sharing.ts';

const header = (props: Record<string, unknown>) => ({
  blocks: [{ type: 'creator-header', props }],
});

test('the title and description come from the profile unless the creator sets them', () => {
  const page = header({ name: ' Sam Rivers ', tagline: 'Prompt packs' });
  assert.deepEqual(shareText(page, 'sam'), {
    title: 'Sam Rivers',
    description: 'Prompt packs',
  });
  assert.deepEqual(
    shareText(
      {
        ...page,
        shareTitle: 'Sam’s shop',
        shareDescription: 'Packs and guides',
      },
      'sam'
    ),
    { title: 'Sam’s shop', description: 'Packs and guides' }
  );
  // No profile: the handle, and no description.
  assert.deepEqual(shareText({ blocks: [] }, 'sam'), {
    title: 'sam',
    description: null,
  });
});

test('a page with no tagline is described by its first words', () => {
  const heading = {
    type: 'section-heading',
    props: { title: 'Shop', detail: 'Prints and *cards*' },
  };
  const words = (blocks: { type: string; props: Record<string, unknown> }[]) =>
    shareText({ blocks }, 'sam').description;
  assert.equal(words([heading]), 'Prints and cards');
  assert.equal(
    words([
      heading,
      { type: 'text-block', props: { text: '**Hand printed**\nin Pune.' } },
    ]),
    'Hand printed in Pune.'
  );
  // Cut at a word; the creator's own tagline still comes first.
  const long = { type: 'text-block', props: { text: 'prints '.repeat(40) } };
  assert.match(words([long]) ?? '', /^(prints )+prints…$/);
  assert.ok((words([long]) ?? '').length <= 161);
  assert.equal(
    words([...header({ name: 'Sam', tagline: 'Printer' }).blocks, long]),
    'Printer'
  );
});

test('the name for search results is the short one', () => {
  const home = { path: '', ...header({ name: 'Sam Rivers' }) };
  const title = 'Sam Rivers: hand-printed cards, prints and workshops';
  assert.equal(
    searchName([{ ...home, shareTitle: title }], 'sam'),
    'Sam Rivers'
  );
  assert.equal(
    searchName([{ path: '', blocks: [], shareTitle: 'Hats' }], 'sam'),
    'Hats'
  );
  assert.equal(searchName([], 'sam'), 'sam');
});

test('a site keeps its name when a page with no profile is Home (#22)', () => {
  const plain = { path: '', blocks: [] };
  const about = { path: 'about', ...header({ name: 'Sam Rivers' }) };
  assert.equal(siteName([plain, about], 'sam'), 'Sam Rivers');
  assert.equal(facePage([plain, about]), about);
  // Home's own words and profile come first.
  const own = { path: '', ...header({ name: 'Sam' }) };
  assert.equal(siteName([own, about], 'sam'), 'Sam');
  assert.equal(facePage([own, about]), own);
  assert.equal(
    siteName([{ ...plain, shareTitle: 'Hats' }, about], 'sam'),
    'Hats'
  );
  // Another page's title for shared links is that page's alone.
  assert.equal(
    siteName([plain, { ...about, shareTitle: 'About me' }], 'sam'),
    'Sam Rivers'
  );
  assert.equal(siteName([plain], 'sam'), 'sam');
  assert.equal(siteName([], 'sam'), 'sam');
  assert.equal(facePage([]), undefined);
});

test('the search title says what the creator does, unless they set one (#682)', () => {
  const titled = (props: Record<string, unknown>, more = {}) =>
    searchTitle({ ...header(props), ...more }, 'nova');
  assert.equal(
    titled({ name: 'Nova Lane', tagline: 'Designer, *teacher* and maker.' }),
    'Nova Lane: Designer, teacher and maker'
  );
  assert.equal(titled({ name: 'Nova Lane' }), 'Nova Lane');
  assert.equal(titled({ tagline: 'Designer' }), 'nova');
  assert.equal(
    titled(
      { name: 'Nova Lane', tagline: 'Designer' },
      { shareTitle: 'Nova’s studio' }
    ),
    'Nova’s studio'
  );
  // A long one ends at a word, within the title's limit.
  const long = titled({
    name: 'Nova Lane',
    tagline:
      'Designer, teacher and maker of small, useful things for people who draw',
  });
  assert.equal(
    long,
    'Nova Lane: Designer, teacher and maker of small, useful things for…'
  );
  assert.ok(long.length <= MAX_SHARE_TITLE + 1);
  assert.equal(titled({ name: 'Nova', tagline: 'x'.repeat(100) }), 'Nova');
});

test('a typed title is one trimmed line, cut to its limit, and empty means none', () => {
  assert.equal(
    cleanShareText('  Sam\n  Rivers ', MAX_SHARE_TITLE),
    'Sam Rivers'
  );
  assert.equal(cleanShareText('   ', MAX_SHARE_TITLE), null);
  assert.equal(cleanShareText(undefined, MAX_SHARE_TITLE), null);
  assert.equal(cleanShareText('x'.repeat(100), MAX_SHARE_TITLE)?.length, 70);
});

test('the picture’s address changes when its name, photo or theme does', async () => {
  const site = { handle: 'sam', base: 'https://sam.levuche.page' };
  const card = shareCard(
    header({ name: 'Sam', avatar: 'https://example.com/sam.jpg' }),
    {},
    site
  );
  assert.equal(card.address, 'sam.levuche.page');
  assert.equal(card.photo, 'https://example.com/sam.jpg');
  const hash = await shareHash(card);
  assert.match(hash, /^[0-9a-f]{16}$/);
  assert.equal(await shareHash({ ...card }), hash);
  assert.notEqual(await shareHash({ ...card, name: 'Sam R' }), hash);
  assert.notEqual(await shareHash({ ...card, photo: null }), hash);
  assert.notEqual(
    await shareHash({ ...card, theme: { scheme: 'dark' } }),
    hash
  );
  // A photo not on https isn't drawn.
  assert.equal(
    shareCard(header({ name: 'Sam', avatar: 'http://x.test/a.png' }), {}, site)
      .photo,
    null
  );

  assert.equal(sharePicturePath(hash), `share-${hash}.png`);
  assert.equal(sharePictureHash(`share-${hash}.png`), hash);
  assert.equal(sharePictureHash('share-xyz.png'), null);
  assert.equal(sharePictureHash('shop'), null);
});

test('a creator’s own sharing picture, bar colour and icon (C17)', async () => {
  const site = { handle: 'sam', base: 'https://sam.levuche.page' };
  const page = header({ name: 'Sam' });
  const drawn = shareCard(page, {}, site);
  // Without one, the card is as before C17, so its address stays.
  assert.equal('picture' in drawn, false);
  assert.equal(shareCard(page, {}, site, null).picture, undefined);
  const own = shareCard(page, {}, site, 'https://pictures.test/wide.jpg');
  assert.equal(own.picture, 'https://pictures.test/wide.jpg');
  const hash = await shareHash(own);
  assert.notEqual(hash, await shareHash(drawn));
  assert.equal(sharePicturePath(hash, own), `share-${hash}.jpg`);
  assert.equal(sharePicturePath(hash, drawn), `share-${hash}.png`);
  assert.equal(sharePictureHash(`share-${hash}.jpg`), hash);
  assert.equal(sharePictureHash(`share-${hash}.gif`), null);
  // Only a web address is shown.
  assert.equal(shareCard(page, {}, site, 'javascript:x').picture, undefined);

  assert.equal(barColorHex('#F6F0E6'), '#f6f0e6');
  assert.equal(barColorHex(' #abc '), '#aabbcc');
  for (const bad of ['orange', '#12345', 'f6f0e6', '#f6f0e6;x', 3, null])
    assert.equal(barColorHex(bad), null);

  assert.deepEqual(readSharingLook(undefined), {
    picture: null,
    barColor: null,
    icon: null,
  });
  assert.deepEqual(
    readSharingLook({
      tagLinks: true,
      sharePicture: 'https://pictures.test/wide.jpg',
      barColor: '#F6F0E6',
      siteIcon: 'data:image/png;base64,AAAA',
    }),
    {
      picture: 'https://pictures.test/wide.jpg',
      barColor: '#f6f0e6',
      icon: null,
    }
  );

  const icon = await iconHash('https://pictures.test/square.png');
  assert.match(icon, /^[0-9a-f]{16}$/);
  assert.notEqual(icon, await iconHash('https://pictures.test/other.png'));
  assert.equal(siteIconPath(icon), `icon-${icon}.png`);
  assert.equal(siteIconHash(`icon-${icon}.png`), icon);
  assert.equal(siteIconHash('icon-xyz.png'), null);
  assert.equal(siteIconHash(`share-${icon}.png`), null);
});

test('links to other sites get the tag; the rest stay as they are', () => {
  const own = ['sam.levuche.page'];
  assert.equal(
    taggedHref('https://shop.example.com/packs?size=a#top', own),
    'https://shop.example.com/packs?size=a&utm_source=levuche&utm_medium=referral#top'
  );
  for (const href of [
    'mailto:sam@example.com',
    'tel:+15550100',
    'https://sam.levuche.page/shop',
    'https://other.levuche.page/',
    'https://levuche.com/',
    'https://example.com/?utm_source=newsletter',
    'https://example.com/?ref=sam',
    'not a link',
  ])
    assert.equal(taggedHref(href, own), null, href);

  const blocks = tagOutboundLinks(
    [
      {
        id: 'a',
        type: 'link-list',
        props: {
          links: [
            { label: 'Shop', href: 'https://shop.example.com' },
            {
              label: 'Paid',
              href: 'https://partner.example.com',
              sponsored: true,
            },
          ],
        },
      },
      {
        id: 'b',
        type: 'featured-link',
        props: { href: 'https://partner.example.com', sponsored: true },
      },
      { id: 'c', type: 'text-block', props: { text: 'https://example.com' } },
    ],
    own
  );
  const links = blocks[0].props.links as { href: string }[];
  assert.equal(
    links[0].href,
    'https://shop.example.com/?utm_source=levuche&utm_medium=referral&utm_content=link-list'
  );
  assert.equal(links[1].href, 'https://partner.example.com');
  assert.equal(blocks[1].props.href, 'https://partner.example.com');
  assert.equal(blocks[2].props.text, 'https://example.com');
  assert.equal(blocks[0].id, 'a');
});

test('a tagged link says which page and section it was on (#459)', () => {
  const own = ['maya.levuche.page'];
  assert.equal(
    taggedHref('https://shop.example/hat?discount=MAYA', own, {
      handle: 'maya',
      blockType: 'link-card',
    }),
    'https://shop.example/hat?discount=MAYA&utm_source=levuche&utm_medium=referral&utm_campaign=maya&utm_content=link-card'
  );
  // The rules still hold with a place: own hosts, Levuche, other kinds of
  // link, and links that already carry a utm_ part or a ref.
  for (const href of [
    'https://maya.levuche.page/shop',
    'https://other.levuche.page/',
    'https://levuche.com/',
    'mailto:maya@example.com',
    'tel:+15550100',
    'data:text/plain,hi',
    'blob:https://shop.example/1',
    'https://example.com/?utm_campaign=mine',
    'https://example.com/?ref=maya',
  ])
    assert.equal(
      taggedHref(href, own, { handle: 'maya', blockType: 'link-list' }),
      null,
      href
    );
  // Ad click ids are cleaned first (#290), then the link is tagged.
  assert.equal(
    taggedHref('https://shop.example/hat?fbclid=abc', own, {
      handle: 'maya',
      blockType: 'link-list',
    }),
    'https://shop.example/hat?utm_source=levuche&utm_medium=referral&utm_campaign=maya&utm_content=link-list'
  );

  // Each block's links carry its own type; sponsored ones stay as they are.
  const [list, card, paid, others] = tagOutboundLinks(
    [
      {
        type: 'link-list',
        props: { links: [{ label: 'Shop', href: 'https://shop.example/' }] },
      },
      { type: 'link-card', props: { href: 'https://news.example/a' } },
      {
        type: 'featured-link',
        props: { href: 'https://partner.example/', sponsored: true },
      },
      // Paid another way (ui 0.17.0): labelled Affiliate, or with no label.
      {
        type: 'link-list',
        props: {
          links: [
            { href: 'https://aff.example/', sponsored: 'affiliate' },
            { href: 'https://quiet.example/', sponsored: 'hidden' },
            { href: 'https://free.example/', sponsored: false },
          ],
        },
      },
    ],
    own,
    'maya'
  );
  assert.equal(
    (list.props.links as { href: string }[])[0].href,
    'https://shop.example/?utm_source=levuche&utm_medium=referral&utm_campaign=maya&utm_content=link-list'
  );
  assert.equal(
    card.props.href,
    'https://news.example/a?utm_source=levuche&utm_medium=referral&utm_campaign=maya&utm_content=link-card'
  );
  assert.equal(paid.props.href, 'https://partner.example/');
  assert.deepEqual(
    (others.props.links as { href: string }[]).map((link) => link.href),
    [
      'https://aff.example/',
      'https://quiet.example/',
      'https://free.example/?utm_source=levuche&utm_medium=referral&utm_campaign=maya&utm_content=link-list',
    ]
  );
});

test('links to Levuche’s own sites say they came from a creator page', () => {
  assert.equal(
    levucheLink('https://levuche.com', 'made_with', 'sam'),
    'https://levuche.com/?utm_source=levuche_page&utm_medium=creator_page&utm_campaign=made_with&utm_content=sam'
  );
  assert.equal(
    levucheLink(
      'https://app.levuche.com/report/sam?page=shop',
      'report',
      'sam'
    ),
    'https://app.levuche.com/report/sam?page=shop&utm_source=levuche_page&utm_medium=creator_page&utm_campaign=report&utm_content=sam'
  );
  // Without a site, no utm_content; a bad address stays as it is.
  assert.equal(
    levucheLink('https://app.levuche.com/new', 'claim'),
    'https://app.levuche.com/new?utm_source=levuche_page&utm_medium=creator_page&utm_campaign=claim'
  );
  assert.equal(levucheLink('not a link', 'logo'), 'not a link');
});

test('the badge and Made with Levuche carry the owner’s affiliate code', () => {
  // The badge's address, as page-badge.tsx builds it.
  assert.equal(
    levucheLink(
      'https://app.levuche.com/new?like=sam',
      'badge',
      'sam',
      'MAYA_K'
    ),
    'https://app.levuche.com/new?like=sam&utm_source=levuche_page&utm_medium=creator_page&utm_campaign=badge&utm_content=sam&ref=MAYA_K'
  );
  assert.equal(
    levucheLink('https://levuche.com', 'made_with', 'sam', ' maya-k '),
    'https://levuche.com/?utm_source=levuche_page&utm_medium=creator_page&utm_campaign=made_with&utm_content=sam&ref=MAYA-K'
  );
  // No code, or something that isn't one: the link as before.
  for (const ref of [undefined, null, '', 'ab', 'a'.repeat(33), 'x&y=1'])
    assert.equal(
      levucheLink('https://app.levuche.com/new?like=sam', 'badge', 'sam', ref),
      'https://app.levuche.com/new?like=sam&utm_source=levuche_page&utm_medium=creator_page&utm_campaign=badge&utm_content=sam'
    );
});

test('an affiliate code is kept upper case, or refused', () => {
  assert.equal(refCode(' maya_k '), 'MAYA_K');
  assert.equal(refCode('A1-'), 'A1-');
  for (const value of ['', 'ab', 'a'.repeat(33), 'maya k', '<x>', 'é12'])
    assert.equal(refCode(value), null);
});

test('a tagline’s *italic* and **bold** marks never reach shared text (B2)', () => {
  const page = header({
    name: 'Gui',
    tagline: 'I teach creators how to *get paid with AI.* **Free** _guides_',
  });
  assert.equal(
    shareText(page, 'gui').description,
    'I teach creators how to get paid with AI. Free guides'
  );
  assert.equal(
    shareCard(page, {}, { handle: 'gui', base: 'https://gui.levuche.page' })
      .tagline,
    'I teach creators how to get paid with AI. Free guides'
  );
});

test('a tagline with no marks is shared exactly as before', () => {
  for (const tagline of [
    'Prompt packs',
    'Price: 5 * 3 = 15',
    'snake_case_name and 2 * 2',
    'Line one\nLine two',
    'See https://example.com/a_b_c',
    'A lone * and a lone _',
  ]) {
    assert.equal(withoutMarks(tagline), tagline);
    assert.equal(shareText(header({ tagline }), 'sam').description, tagline);
  }
  assert.equal(
    withoutMarks('Keep \\*this\\* as typed'),
    'Keep *this* as typed'
  );
});

test('the creator’s footer links to other sites are tagged as footer', () => {
  assert.deepEqual(
    tagFooterLinks(
      [
        { label: 'Book a call', href: 'https://cal.com/riya/30min' },
        { label: 'Studio', href: 'https://x.com/riyabakes' },
        { label: 'Guides', href: 'https://riya.levuche.page/guides' },
        { label: 'Email', href: 'mailto:riya@example.com' },
        { label: 'Levuche', href: 'https://levuche.com/' },
        { label: 'Mine', href: 'https://shop.example/?utm_campaign=mine' },
      ],
      ['riya.levuche.page'],
      'riya'
    ).map((link) => link.href),
    [
      'https://cal.com/riya/30min?utm_source=levuche&utm_medium=referral&utm_campaign=riya&utm_content=footer',
      'https://x.com/riyabakes?utm_source=levuche&utm_medium=referral&utm_campaign=riya&utm_content=footer',
      'https://riya.levuche.page/guides',
      'mailto:riya@example.com',
      'https://levuche.com/',
      'https://shop.example/?utm_campaign=mine',
    ]
  );
});

test('a page with no text is described by what’s on it', () => {
  const words = (blocks: { type: string; props: Record<string, unknown> }[]) =>
    shareText({ blocks }, 'sam').description;
  assert.equal(
    words([
      { type: 'section-heading', props: { title: 'Questions' } },
      {
        type: 'faq-list',
        props: {
          items: [
            { question: 'Do you deliver?', answer: 'Yes' },
            { question: 'Can I order for tomorrow?', answer: 'Yes' },
          ],
        },
      },
    ]),
    'Do you deliver? Can I order for tomorrow?'
  );
  // A section that describes itself comes before names.
  assert.equal(
    words([
      { type: 'link-list', props: { links: [{ label: 'Shop' }] } },
      {
        type: 'event-card',
        props: { title: 'Open day', description: 'Come and *taste*.' },
      },
    ]),
    'Come and taste.'
  );
  // Nothing a visitor has to unlock, or that's for members, is said.
  assert.equal(
    words([
      { type: 'locked-link', props: { label: 'Secret page' } },
      {
        type: 'link-card',
        props: { title: 'Members', description: 'Hush', membersOnly: 'all' },
      },
    ]),
    null
  );
});

test('a page of pictures is described by its name and its owner’s line', () => {
  const home = {
    path: '',
    title: 'Home',
    ...header({ name: 'Sam', tagline: 'Prints in *Pune*' }),
  };
  const gallery = { path: 'gallery', title: 'Gallery', blocks: [] };
  assert.equal(
    describedByHome(gallery, [home, gallery]),
    'Gallery: Prints in Pune'
  );
  assert.equal(describedByHome(home, [home, gallery]), null);
  assert.equal(
    describedByHome(gallery, [{ path: '', blocks: [] }, gallery]),
    null
  );
});

test('a page beside Home has its own sharing picture', () => {
  const site = shareCard(
    header({ name: 'Sam', tagline: 'Printer' }),
    {},
    { handle: 'sam', base: 'https://sam.levuche.page' }
  );
  const shop = { path: 'shop', title: 'Shop', blocks: [] };
  assert.deepEqual(pageShareCard(site, shop), {
    ...site,
    name: 'Shop',
    tagline: 'Sam',
    address: 'sam.levuche.page/shop',
  });
  // Home, a page with a profile of its own, and the creator's own picture
  // stay as they are.
  assert.equal(pageShareCard(site, { ...shop, path: '' }), site);
  assert.equal(
    pageShareCard(site, { ...shop, ...header({ name: 'Lee' }) }),
    site
  );
  const own = { ...site, picture: 'https://example.com/a.jpg' };
  assert.equal(pageShareCard(own, shop), own);
});
