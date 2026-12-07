// Where a visit came from and whether it counts (#456): the helpers in
// stats.ts against real-looking requests. Started from the prototype in
// docs/ANALYTICS.md Appendix B. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  appOf,
  channelOf,
  cleanTag,
  clickIdOf,
  deviceClass,
  isCounted,
  isPerson,
  isPrefetch,
  optedOut,
  pingOff,
  pointBlobs,
  referrerHost,
  sourceOf,
  targetParts,
  utmOf,
  viaOf,
} from './stats.ts';
import { inAppBrowser } from './visitor.ts';
import { isCountedVisit } from '../../src/lib/short-links.ts';
import { taggedHref } from '../../src/lib/sharing.ts';

const UA = {
  instagramIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462011)',
  instagramAndroid:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.102 Mobile Safari/537.36 Instagram 357.0.0.38.109 Android (34/14; 480dpi; 1080x2340; samsung; SM-S918B; dm3q; qcom; en_US; 653486235)',
  threadsIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 357.0.0.25.101 (iPhone15,3; iOS 18_1; en_US; en; scale=3.00; 1290x2796; 653462011) NW/3',
  facebookIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/489.0.0.52.105;FBBV/654321;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5]',
  tiktokAndroid:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A.240905.003; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.102 Mobile Safari/537.36 trill_370104 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/37.1.4 ByteLocale/en BytedanceWebview/d8a21c6',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  chromeDesktop:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  googlebot:
    'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  facebookPreview:
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  iMessagePreview:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  whatsappPreview: 'WhatsApp/2.23.20.0',
  uptimeRobot:
    'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)',
  headless:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36',
  curl: 'curl/8.7.1',
  python: 'python-requests/2.32.3',
  gptbot:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  claudebot:
    'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
  pinterestApp:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [Pinterest/Android]',
};

// ---- Filters ----

test('people in social app browsers count; previews and bots do not', () => {
  for (const ua of [
    UA.instagramIos,
    UA.instagramAndroid,
    UA.facebookIos,
    UA.tiktokAndroid,
    UA.safariIphone,
    UA.chromeDesktop,
  ])
    assert.equal(isCountedVisit(ua), true, ua);
  for (const ua of [
    UA.googlebot,
    UA.facebookPreview,
    UA.iMessagePreview,
    UA.whatsappPreview,
    UA.uptimeRobot,
    UA.headless,
    UA.gptbot,
    UA.claudebot,
  ])
    assert.equal(isCountedVisit(ua), false, ua);
});

test('script clients are not people (#456)', () => {
  for (const ua of [
    UA.curl,
    UA.python,
    'Wget/1.21.4',
    'python-urllib3/2.2.1',
    'Python-urllib/3.12',
    'node-fetch/1.0 (+https://github.com/bitinn/node-fetch)',
    'axios/1.7.7',
    'Go-http-client/2.0',
    'okhttp/4.12.0',
    'Java/17.0.2',
    'libwww-perl/6.72',
    'HTTPie/3.2.2',
  ])
    assert.equal(isCountedVisit(ua), false, ua);
  // A web view that mentions okhttp after a real browser name still counts.
  assert.equal(isCountedVisit(`${UA.instagramAndroid} okhttp/4.12.0`), true);
});

test('device class', () => {
  assert.equal(deviceClass(UA.instagramIos), 'phone');
  assert.equal(deviceClass(UA.instagramAndroid), 'phone');
  assert.equal(deviceClass(UA.ipad), 'tablet');
  // An iPad asking for desktop sites says Macintosh: counted as desktop.
  assert.equal(deviceClass(UA.ipadDesktopMode), 'desktop');
  assert.equal(deviceClass(UA.chromeDesktop), 'desktop');
});

test('in-app browser detection covers the apps the plan names', () => {
  assert.equal(inAppBrowser(UA.instagramIos), 'ios');
  assert.equal(inAppBrowser(UA.tiktokAndroid), 'android');
  assert.equal(inAppBrowser(UA.safariIphone), null);
  // Threads' browser may say only "Barcelona", its code name (#456).
  assert.equal(inAppBrowser(UA.threadsIos), 'ios');
});

test('referrer keeps the host only', () => {
  assert.equal(
    referrerHost(
      'https://l.instagram.com/?u=https%3A%2F%2Fmaya.levuche.page%2F&e=AT0x'
    ),
    'l.instagram.com'
  );
  assert.equal(referrerHost('android-app://com.google.android.gm/'), '');
  assert.equal(referrerHost(null), '');
});

test('outbound tag skips a link that already has any utm_ part', () => {
  assert.equal(
    taggedHref('https://shop.example/hat?utm_source=ig', ['maya.levuche.page']),
    null
  );
  assert.equal(
    taggedHref('https://shop.example/hat?discount=MAYA', ['maya.levuche.page']),
    'https://shop.example/hat?discount=MAYA&utm_source=levuche&utm_medium=referral'
  );
  // Instagram's share part is cleaned first, then tagged (#290).
  assert.equal(
    taggedHref('https://www.instagram.com/reel/C1a2B3/?igsh=MWx0dHd6', [
      'maya.levuche.page',
    ]),
    'https://www.instagram.com/reel/C1a2B3/?utm_source=levuche&utm_medium=referral'
  );
  assert.equal(taggedHref('mailto:hi@example.com', []), null);
});

// ---- The plan's new rules ----

test('app name from the user agent', () => {
  assert.equal(appOf(UA.instagramIos), 'instagram');
  assert.equal(appOf(UA.instagramAndroid), 'instagram');
  assert.equal(appOf(UA.threadsIos), 'threads');
  assert.equal(appOf(UA.facebookIos), 'facebook');
  assert.equal(appOf(UA.tiktokAndroid), 'tiktok');
  assert.equal(appOf(UA.pinterestApp), 'pinterest');
  assert.equal(appOf(UA.safariIphone), '');
});

test('prefetches and previews are not views', () => {
  assert.equal(isPrefetch(new Headers({ 'Sec-Purpose': 'prefetch' })), true);
  assert.equal(
    isPrefetch(new Headers({ 'Sec-Purpose': 'prefetch;prerender' })),
    true
  );
  assert.equal(isPrefetch(new Headers({ Purpose: 'prefetch' })), true);
  assert.equal(isPrefetch(new Headers({ 'X-Purpose': 'preview' })), true);
  assert.equal(isPrefetch(new Headers({ 'X-Moz': 'prefetch' })), true);
  assert.equal(isPrefetch(new Headers({})), false);
});

test('tags are cleaned and never keep an email or an id', () => {
  assert.equal(cleanTag(' Instagram '), 'instagram');
  assert.equal(cleanTag('Bio Link'), 'bio link');
  assert.equal(cleanTag('maya@example.com'), '(id)');
  assert.equal(cleanTag('3f2504e0-4f89-11d3-9a0c-0305e82c3301'), '(id)');
  assert.equal(cleanTag('a1b2c3d4e5f60718293a'), '(id)');
  assert.equal(cleanTag('15551234567'), '(id)');
  assert.equal(cleanTag('spring_sale_2026'), 'spring_sale_2026');
  assert.equal(cleanTag('<script>alert(1)</script>'), 'scriptalert1/script');
  assert.equal(cleanTag('x'.repeat(200)).length, 64);
  assert.equal(cleanTag('émoji 🎉 été'), 'émoji  été');
  assert.equal(cleanTag(''), '');
  assert.equal(cleanTag(null), '');
});

test('UTM read from the address, any case, nothing else kept', () => {
  const u = new URL(
    'https://maya.levuche.page/?UTM_Source=IG&utm_medium=bio&utm_campaign=Spring&mc_eid=abc123&fbclid=IwAR0xyz'
  );
  assert.deepEqual(utmOf(u), {
    utm_source: 'ig',
    utm_medium: 'bio',
    utm_campaign: 'spring',
    utm_content: '',
    utm_term: '',
  });
  assert.equal(clickIdOf(u), 'meta');
  assert.equal(clickIdOf(new URL('https://a.levuche.page/?gclid=x')), 'google');
  assert.equal(clickIdOf(new URL('https://a.levuche.page/')), '');
});

const base = {
  ownHost: 'maya.levuche.page',
  referrerHost: '',
  utmSource: '',
  utmMedium: '',
  app: '' as const,
  via: '' as const,
};

test('channel, by the first rule that answers', () => {
  // Instagram bio: the in-app browser, often with l.instagram.com.
  assert.equal(
    channelOf({ ...base, app: 'instagram', referrerHost: 'l.instagram.com' }),
    'instagram'
  );
  // Instagram link opened in Safari (the "open in browser" bar): referrer gone.
  assert.equal(channelOf({ ...base }), 'direct');
  // The creator's own tag wins over the app it was opened in.
  assert.equal(
    channelOf({ ...base, app: 'instagram', utmSource: 'newsletter' }),
    'email'
  );
  assert.equal(
    channelOf({ ...base, utmSource: 'mystery', utmMedium: 'email' }),
    'email'
  );
  assert.equal(channelOf({ ...base, utmSource: 'podcast' }), 'other');
  assert.equal(channelOf({ ...base, referrerHost: 't.co' }), 'x');
  assert.equal(
    channelOf({ ...base, referrerHost: 'www.google.co.uk' }),
    'search'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'lm.facebook.com' }),
    'facebook'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'maya.levuche.page' }),
    'internal'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'sam.levuche.page' }),
    'levuche'
  );
  assert.equal(channelOf({ ...base, referrerHost: 'blog.example' }), 'other');
  // The creator's own visit from the app, and a QR scan, are told apart.
  assert.equal(channelOf({ ...base, via: 'self', app: 'instagram' }), 'self');
  assert.equal(channelOf({ ...base, via: 'qr' }), 'qr');
  // A host that merely ends in a known name isn't that site.
  assert.equal(
    channelOf({ ...base, referrerHost: 'notinstagram.com' }),
    'other'
  );
});

test('twenty blobs is enough for schema v2', () => {
  const blobs = [
    'view',
    '/',
    'GB',
    'phone',
    'l.instagram.com',
    'ig',
    'bio',
    'spring',
    '',
    '',
    'instagram',
    'instagram',
    'meta',
    '',
    '',
    '',
    '',
    '',
    'get',
    '2',
  ];
  assert.equal(blobs.length, 20);
  const bytes = new TextEncoder().encode(blobs.join('')).length;
  assert.ok(bytes < 16 * 1024);
});

test('opted-out visitors are not counted (D5)', () => {
  assert.equal(optedOut(new Headers({ 'Sec-GPC': '1' })), true);
  assert.equal(optedOut(new Headers({ DNT: '1' })), true);
  assert.equal(optedOut(new Headers({ DNT: '0' })), false);
  assert.equal(optedOut(new Headers({})), false);
});

test('per-country ping switch (D9)', () => {
  assert.equal(pingOff('DE, at', 'AT'), true);
  assert.equal(pingOff('DE', 'GB'), false);
  assert.equal(pingOff('', 'DE'), false);
  assert.equal(pingOff(undefined, 'DE'), false);
  assert.equal(pingOff('DE', ''), false);
});

test('webmail is email, not search', () => {
  assert.equal(
    channelOf({ ...base, referrerHost: 'mail.google.com' }),
    'email'
  );
  assert.equal(
    channelOf({ ...base, referrerHost: 'www.google.com' }),
    'search'
  );
});

test('Levuche’s own marker, any case, and nothing else', () => {
  assert.equal(viaOf(new URL('https://a.levuche.page/?lv=self')), 'self');
  assert.equal(viaOf(new URL('https://a.levuche.page/go/x?LV=QR')), 'qr');
  assert.equal(viaOf(new URL('https://a.levuche.page/?lv=admin')), '');
  assert.equal(viaOf(new URL('https://a.levuche.page/')), '');
});

test('a person: a browser’s GET, not a prefetch, robot or script', () => {
  const at = (headers: Record<string, string>, method = 'GET') =>
    new Request('https://maya.levuche.page/', { method, headers });
  assert.equal(isPerson(at({ 'User-Agent': UA.safariIphone })), true);
  assert.equal(
    isPerson(at({ 'User-Agent': UA.safariIphone, 'Sec-Purpose': 'prefetch' })),
    false
  );
  assert.equal(isPerson(at({ 'User-Agent': UA.curl })), false);
  assert.equal(isPerson(at({ 'User-Agent': UA.googlebot })), false);
  assert.equal(isPerson(at({ 'User-Agent': UA.safariIphone }, 'HEAD')), false);
  // Opted out: still a person (short link totals), but not counted.
  const gpc = at({ 'User-Agent': UA.safariIphone, 'Sec-GPC': '1' });
  assert.equal(isPerson(gpc), true);
  assert.equal(isCounted(gpc), false);
  assert.equal(isCounted(at({ 'User-Agent': UA.safariIphone })), true);
});

test('a target keeps its host and path, never its query or a mail address', () => {
  assert.deepEqual(targetParts('https://Shop.Example/hat?utm_source=x#top'), {
    targetHost: 'shop.example',
    targetPath: '/hat',
  });
  assert.deepEqual(targetParts('mailto:maya@example.com'), {
    targetHost: 'mailto',
    targetPath: '',
  });
  assert.deepEqual(targetParts('tel:+15551234567'), {
    targetHost: 'tel',
    targetPath: '',
  });
  assert.equal(
    targetParts(`https://a.example/${'x'.repeat(300)}`).targetPath.length,
    200
  );
  assert.deepEqual(targetParts('not an address'), {
    targetHost: '',
    targetPath: '',
  });
});

test('a view’s point, field by field (#456, how to test 3)', () => {
  const request = new Request(
    'https://maya.levuche.page/?UTM_Source=IG&utm_medium=bio&fbclid=x',
    {
      headers: {
        'User-Agent': UA.instagramIos,
        Referer: 'https://l.instagram.com/',
      },
    }
  );
  Object.defineProperty(request, 'cf', { value: { country: 'GB' } });
  assert.deepEqual(
    pointBlobs(
      'view',
      request,
      { path: '' },
      {
        by: 'get',
        source: sourceOf(request),
      }
    ),
    [
      'view',
      '/',
      'GB',
      'phone',
      'l.instagram.com',
      'ig',
      'bio',
      '',
      '',
      '',
      'instagram',
      'instagram',
      'meta',
      '',
      '',
      '',
      '',
      '',
      'get',
      '2',
    ]
  );
});
