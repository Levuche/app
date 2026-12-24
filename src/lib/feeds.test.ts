// Reading feeds (#253): RSS and Atom as blogs, podcasts and YouTube write
// them, a page's own feed link, and feeds that are cut short or broken. Run
// with `npm test`. Every site and person here is made up.
import '../test/load-ui.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const { channelIdInPage, feedInPage, lengthInSeconds, readFeed } =
  await import('./feeds.ts');

const BLOG = 'https://blog.example.com/feed';

const rss = (items: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
   <rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
   <channel><title>Riya’s blog</title><link>https://blog.example.com</link>
   ${items}</channel></rss>`;

test('a blog’s RSS: title, page, date, a line of text and a picture', () => {
  const items = readFeed(
    rss(`<item>
        <title><![CDATA[Bread & butter]]></title>
        <link>https://blog.example.com/bread</link>
        <pubDate>Tue, 10 Nov 2026 08:30:00 +0530</pubDate>
        <description>&lt;p&gt;Two &amp;amp; a half&amp;nbsp;hours.&lt;/p&gt;</description>
        <content:encoded><![CDATA[<p>Hi</p><img class="x" src="/pics/bread.jpg" alt="">]]></content:encoded>
      </item>
      <item>
        <title>Sourdough &#8211; day 1</title>
        <guid isPermaLink="true">https://blog.example.com/sourdough</guid>
        <pubDate>Thu, 12 Nov 2026 09:00:00 GMT</pubDate>
        <enclosure url="http://cdn.example.com/s.png" type="image/png" length="1"/>
      </item>
      <item><link>https://blog.example.com/no-title</link></item>`),
    BLOG
  );
  assert.deepEqual(items, [
    {
      title: 'Sourdough – day 1',
      href: 'https://blog.example.com/sourdough',
      at: '2026-11-12T09:00:00.000Z',
      // Asked for on https, as a live page is.
      picture: 'https://cdn.example.com/s.png',
    },
    {
      title: 'Bread & butter',
      href: 'https://blog.example.com/bread',
      at: '2026-11-10T03:00:00.000Z',
      excerpt: 'Two & a half hours.',
      picture: 'https://blog.example.com/pics/bread.jpg',
    },
  ]);
});

test('a post’s line leaves out what WordPress adds after it', () => {
  const line = (description: string) =>
    readFeed(
      rss(
        `<item><title>Bread</title><description><![CDATA[${description}]]></description></item>`
      ),
      BLOG
    )?.[0].excerpt;
  const added =
    '<p>The post <a href="https://blog.example.com/bread">Bread</a> appeared first on <a href="https://blog.example.com">Riya bakes</a>.</p>';
  assert.equal(line(`<p>Two hours.</p>${added}`), 'Two hours.');
  assert.equal(line(added), undefined);
  assert.equal(
    line('The post office sells bread.'),
    'The post office sells bread.'
  );
});

test('Atom: the page’s own link, and YouTube’s feed with its covers', () => {
  const items = readFeed(
    `<?xml version="1.0"?>
     <feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
     <link rel="self" href="https://www.youtube.com/feeds/videos.xml?channel_id=UCabcdefghijklmnopqrstuv"/>
     <title>Riya Bakes</title>
     <entry>
       <id>yt:video:dQw4w9WgXcQ</id>
       <title>Chai &amp; toast</title>
       <link rel="alternate" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"/>
       <published>2026-11-12T10:00:00+00:00</published>
       <updated>2026-11-20T10:00:00+00:00</updated>
       <media:group>
         <media:title>Not this title</media:title>
         <media:content url="https://www.youtube.com/v/dQw4w9WgXcQ?version=3" type="application/x-shockwave-flash"/>
         <media:thumbnail url="https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg" width="480" height="360"/>
         <media:description>Every morning.</media:description>
       </media:group>
     </entry></feed>`,
    'https://www.youtube.com/feeds/videos.xml'
  );
  assert.deepEqual(items, [
    {
      title: 'Chai & toast',
      href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      at: '2026-11-12T10:00:00.000Z',
      picture: 'https://i1.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
    },
  ]);
});

test('a podcast: audio on https, its length, its art and its words', () => {
  const [episode] = readFeed(
    rss(`<item>
      <title>1. Hello</title>
      <link>https://show.example.com/1</link>
      <pubDate>Wed, 04 Nov 2026 06:00:00 GMT</pubDate>
      <enclosure url="http://audio.example.com/1.mp3?a=1&amp;b=2" length="99" type="audio/mpeg"/>
      <itunes:duration>1:02:03</itunes:duration>
      <itunes:image href="https://show.example.com/1.jpg"/>
      <podcast:transcript url="https://show.example.com/1.srt" type="application/srt"/>
      <podcast:transcript url="https://show.example.com/1.html" type="text/html"/>
    </item>`),
    'https://show.example.com/rss'
  )!;
  assert.deepEqual(episode, {
    title: '1. Hello',
    href: 'https://show.example.com/1',
    at: '2026-11-04T06:00:00.000Z',
    audioUrl: 'https://audio.example.com/1.mp3?a=1&b=2',
    seconds: 3723,
    picture: 'https://show.example.com/1.jpg',
    transcriptUrl: 'https://show.example.com/1.html',
  });
  assert.equal(lengthInSeconds('62:03'), 3723);
  assert.equal(lengthInSeconds('3723'), 3723);
  assert.equal(lengthInSeconds('an hour'), undefined);
  assert.equal(lengthInSeconds('0'), undefined);
});

test('unsafe addresses never come out of a feed', () => {
  const [item] = readFeed(
    rss(`<item><title>&lt;script&gt;alert(1)&lt;/script&gt;Hi</title>
      <link>javascript:alert(1)</link>
      <enclosure url="data:audio/mpeg;base64,AAAA" type="audio/mpeg"/>
      <media:thumbnail url="file:///etc/passwd"/></item>`),
    BLOG
  )!;
  assert.deepEqual(item, { title: 'Hi' });
});

test('a feed cut short keeps its whole items, and a page is no feed', () => {
  const whole = rss(
    Array.from(
      { length: 3 },
      (_, n) =>
        `<item><title>Post ${n}</title><link>https://blog.example.com/${n}</link></item>`
    ).join('')
  );
  const cut = whole.slice(0, whole.indexOf('Post 2') + 3);
  assert.deepEqual(
    readFeed(cut, BLOG)?.map((item) => item.title),
    ['Post 0', 'Post 1']
  );
  assert.equal(readFeed('<!doctype html><html></html>', BLOG), null);
  assert.deepEqual(readFeed(rss(''), BLOG), []);
});

test('a long broken feed is read in about its length', () => {
  // Never closed: each opening tag would start the search over.
  const broken = `<rss>${'<item><title><![CDATA['.repeat(100_000)}`;
  const started = performance.now();
  assert.deepEqual(readFeed(broken, BLOG), []);
  assert.ok(performance.now() - started < 1000);
});

test('a page names its feed, the posts’ before the comments’', () => {
  const page = `<head>
    <link rel="stylesheet" href="/a.css">
    <link rel="alternate" type="application/rss+xml" title="Comments" href="/comments/feed/">
    <link rel='alternate' type='application/atom+xml' href='/atom.xml'></head>`;
  assert.equal(
    feedInPage(page, 'https://blog.example.com/about'),
    'https://blog.example.com/atom.xml'
  );
  assert.equal(feedInPage('<head></head>', BLOG), null);
});

test('a YouTube channel’s page gives its id', () => {
  const id = 'UCabcdefghijklmnopqrstuv';
  assert.equal(
    channelIdInPage(
      `<link rel="canonical" href="https://www.youtube.com/channel/${id}">`
    ),
    id
  );
  assert.equal(channelIdInPage(`{"externalId":"${id}"}`), id);
  assert.equal(channelIdInPage('<html></html>'), null);
});
