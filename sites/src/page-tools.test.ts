import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  TOOL_NAMES,
  type ToolName,
  type ToolOn,
  TOOLS,
} from '../../src/lib/page-tools.ts';
import { toolsPolicyHeader, withTools } from './page-tools.ts';
import { TOOLS_JS } from './tools-script.ts';

const PAGE =
  '<!DOCTYPE html><html lang="en"><head><title>M</title></head><body class="x"><main>Hi</main><footer><a class="small" href="https://app.levuche.com/report/maya">Report this page</a></footer></body></html>';
const BASE = 'https://www.maya.com';
const POLICY =
  "default-src 'none'; img-src 'self' https: data:; connect-src 'self'; style-src 'unsafe-inline'";
const on = (...tools: ToolName[]): ToolOn[] =>
  tools.map((tool) => ({ tool, value: TOOLS[tool].example }));

test('a page with no tool stays byte for byte as it was', () => {
  assert.equal(withTools(PAGE, [], BASE), PAGE);
  assert.equal(toolsPolicyHeader(POLICY, [], BASE), POLICY);
});

test('a chat button is a plain link, with no script and no wider policy', () => {
  const html = withTools(PAGE, on('crisp'), BASE);
  assert.match(html, /<a id="lv-chat"[^>]* href="https:\/\/go\.crisp\.chat\//);
  assert.doesNotMatch(html, /<script|id="lv-ask"/);
  assert.equal(toolsPolicyHeader(POLICY, on('crisp'), BASE), POLICY);
});

test('a tool that asks brings the question, unseen, and one script', () => {
  const html = withTools(PAGE, on('google-analytics', 'meta-pixel'), BASE);
  assert.match(html, /<body class="x"><style>/);
  assert.match(html, /<div id="lv-ask"[^>]* hidden>/);
  assert.match(html, /Google Analytics and Meta Pixel/);
  assert.equal(html.match(/<script /g)?.length, 2);
  assert.match(
    html,
    /<script src="https:\/\/www\.maya\.com\/levuche\/tools\.js\?v=\w+" defer>/
  );
  // The link to what they are stands beside the report link, in its look.
  assert.match(
    html,
    /<a data-tools-link="" href="https:\/\/www\.maya\.com\/levuche\/cookies" class="small">Cookies and tools<\/a><a class="small"/
  );
  // Refusing is as near and as plain as agreeing.
  assert.match(
    html,
    /data-answer="none">[^<]+<\/button><button[^>]*data-answer="all"/
  );
});

test('the question is in the page’s language', () => {
  const html = withTools(
    PAGE.replace('lang="en"', 'lang="de"'),
    on('clarity'),
    BASE
  );
  assert.match(html, /Darf diese Seite Cookies verwenden\?/);
});

test('the policy opens for the tools that are on, and never for inline code', () => {
  const policy = toolsPolicyHeader(POLICY, on('google-analytics'), BASE);
  assert.match(
    policy,
    /script-src https:\/\/www\.maya\.com\/levuche\/tools\.js https:\/\/www\.googletagmanager\.com\/gtag\//
  );
  assert.match(
    policy,
    /connect-src 'self' https:\/\/\*\.google-analytics\.com/
  );
  assert.doesNotMatch(policy, /facebook|clarity|tiktok|unsafe-eval/);
  assert.doesNotMatch(policy, /script-src[^;]*unsafe/);
});

// ---------------------------------------------------------------------------
// The script, in a small stand-in for a browser

interface Browser {
  loaded: string[];
  store: Map<string, string>;
  cookies: Map<string, string>;
  reloads: number;
  window: Record<string, unknown>;
  ask: { hidden: boolean };
  press: (answer: string, ticked?: string[]) => void;
  stops: (inForm: boolean) => boolean;
  address: () => string;
  referrer: () => string;
  /** Something the browser says to the window. */
  tell: (type: string, event: object) => void;
}

function open(
  tools: ToolOn[],
  {
    kept,
    navigator = {},
    href = `${BASE}/`,
    cookies = {},
    referrer = '',
  }: {
    kept?: unknown;
    navigator?: object;
    href?: string;
    cookies?: Record<string, string>;
    referrer?: string;
  } = {}
): Browser {
  const html = withTools(PAGE, tools, BASE);
  const data = /id="lv-tools">([^<]*)</.exec(html)?.[1] ?? '{}';
  const loaded: string[] = [];
  const store = new Map<string, string>();
  if (kept) store.set('levuche-tools', JSON.stringify(kept));
  const jar = new Map(Object.entries(cookies));
  const groups = [...html.matchAll(/data-group="(\w+)"/g)].map(
    ([, name]) => name
  );
  const boxes = groups.map((name) => ({
    checked: false,
    getAttribute: () => name,
  }));
  let click: ((event: object) => void) | undefined;
  const ask = {
    hidden: true,
    addEventListener: (_: string, listener: (event: object) => void) => {
      click = listener;
    },
    querySelectorAll: () => boxes,
  };
  const listeners: Record<string, ((event: object) => void)[]> = {};
  const location = new URL(href) as URL & { reload?: () => void };
  const browser = { reloads: 0 };
  const storage = new Proxy(
    {},
    {
      get: (_, name) =>
        name === 'getItem'
          ? (key: string) => store.get(key) ?? null
          : name === 'setItem'
            ? (key: string, value: string) => store.set(key, value)
            : name === 'removeItem'
              ? (key: string) => store.delete(key)
              : undefined,
      ownKeys: () => [...store.keys()],
      getOwnPropertyDescriptor: () => ({
        enumerable: true,
        configurable: true,
      }),
    }
  );
  const document = {
    readyState: 'complete',
    referrer,
    getElementById: (id: string) =>
      id === 'lv-tools'
        ? { textContent: data }
        : id === 'lv-ask' && html.includes('id="lv-ask"')
          ? ask
          : null,
    createElement: () => ({}) as { src?: string },
    head: {
      appendChild: (one: { src: string }) => loaded.push(one.src),
    },
    documentElement: { setAttribute: () => {} },
    get cookie() {
      return [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
    },
    set cookie(line: string) {
      const name = line.split('=')[0];
      if (/max-age=0/.test(line)) jar.delete(name);
    },
  };
  const window: Record<string, unknown> = {
    document,
    navigator,
    localStorage: storage,
    sessionStorage: {},
    location: {
      get href() {
        return location.href;
      },
      hostname: location.hostname,
      host: location.host,
      reload: () => {
        browser.reloads++;
      },
    },
    history: {
      state: null,
      replaceState: (_: unknown, __: string, to: string) => {
        location.href = to;
      },
    },
    addEventListener: (type: string, listener: (event: object) => void) => {
      (listeners[type] ??= []).push(listener);
    },
  };
  window.window = window;
  vm.runInNewContext(TOOLS_JS, { ...window, window, URL });
  return {
    loaded,
    store,
    cookies: jar,
    get reloads() {
      return browser.reloads;
    },
    window,
    ask,
    press: (answer, ticked = []) => {
      for (const [at, box] of boxes.entries())
        box.checked = ticked.includes(groups[at]);
      click?.({
        target: { closest: () => ({ getAttribute: () => answer }) },
      });
    },
    stops: (inForm) => {
      let stopped = false;
      for (const listener of listeners.input ?? [])
        listener({
          target: { closest: () => (inForm ? {} : null) },
          stopImmediatePropagation: () => {
            stopped = true;
          },
        });
      return stopped;
    },
    address: () => location.href,
    referrer: () => document.referrer,
    tell: (type, event) => {
      for (const listener of listeners[type] ?? []) listener(event);
    },
  };
}

const answered = (asked: ToolName[], yes: string[], days = 1) => ({
  at: Date.now() - days * 864e5,
  asked,
  yes,
});

test('nothing loads before a yes, and a no loads nothing', () => {
  const page = open(on('google-analytics', 'clarity'));
  assert.equal(page.ask.hidden, false);
  assert.deepEqual(page.loaded, []);
  page.press('none');
  assert.deepEqual(page.loaded, []);
  assert.equal(page.ask.hidden, true);
  assert.equal(page.reloads, 0);
  // The no is kept: the next page doesn't ask again.
  const next = open(on('google-analytics', 'clarity'), {
    kept: JSON.parse(page.store.get('levuche-tools')!),
  });
  assert.equal(next.ask.hidden, true);
  assert.deepEqual(next.loaded, []);
});

test('a yes loads each tool from its own address, inside its policy', () => {
  const asking = TOOL_NAMES.filter((tool) => TOOLS[tool].asks);
  const page = open(on(...asking));
  page.press('all');
  assert.equal(page.loaded.length, asking.length);
  for (const tool of asking) {
    const src = page.loaded.find((one) => one.includes(TOOLS[tool].example));
    const fixed = page.loaded.find((one) =>
      TOOLS[tool].script.some((from) =>
        one.startsWith(from.replace('*', 'www'))
      )
    );
    assert.ok(src ?? fixed, tool);
    assert.ok(fixed, `${tool} loads from an address its policy lets through`);
  }
});

test('choosing one group loads only that one', () => {
  const page = open(on('google-analytics', 'meta-pixel'));
  page.press('picked', ['visits']);
  assert.equal(page.loaded.length, 1);
  assert.match(page.loaded[0], /googletagmanager/);
});

test('Plausible needs no yes; a browser that says no is listened to', () => {
  assert.equal(open(on('plausible')).loaded.length, 1);
  for (const navigator of [
    { globalPrivacyControl: true },
    { doNotTrack: '1' },
  ]) {
    const page = open(on('plausible', 'google-analytics'), {
      navigator,
      kept: answered(['google-analytics'], ['visits']),
      cookies: { _ga: '1' },
    });
    assert.deepEqual(page.loaded, []);
    assert.equal(page.cookies.size, 0);
    assert.equal(page.ask.hidden, true);
  }
});

test('a new kind of tool, or an old answer, asks again', () => {
  const both = on('google-analytics', 'meta-pixel');
  const page = open(both, {
    kept: answered(['google-analytics'], ['visits']),
  });
  assert.equal(page.ask.hidden, false);
  // What was agreed to still counts meanwhile.
  assert.equal(page.loaded.length, 1);
  assert.equal(
    open(both, {
      kept: answered(
        ['google-analytics', 'meta-pixel'],
        ['visits', 'ads'],
        200
      ),
    }).ask.hidden,
    false
  );
  // A yes to one ad tool is no yes to another company's.
  const other = open(on('pinterest-tag', 'meta-pixel'), {
    kept: answered(['pinterest-tag'], ['ads']),
  });
  assert.equal(other.ask.hidden, false);
  assert.equal(other.loaded.length, 1);
  assert.match(other.loaded[0], /pinimg/);
});

test('changing yes to no clears what they left and opens the page afresh', () => {
  const page = open(on('google-analytics', 'meta-pixel'), {
    kept: answered(['google-analytics', 'meta-pixel'], ['visits', 'ads']),
    cookies: { _ga: '1', _ga_AB12: '1', _fbp: '1', 'lv-cart': 'mine' },
  });
  assert.equal(page.loaded.length, 2);
  page.press('none');
  assert.deepEqual([...page.cookies.keys()], ['lv-cart']);
  assert.equal(page.reloads, 1);
});

test('what happens in a form never reaches a tool', () => {
  const page = open(on('clarity'));
  assert.equal(page.stops(true), true);
  assert.equal(page.stops(false), false);
});

test('codes in the address are taken out before a tool sees it', () => {
  const page = open(on('google-analytics'), {
    kept: answered(['google-analytics'], ['visits']),
    referrer: `${BASE}/buy/1?code=x`,
    href: `${BASE}/shop?utm_source=ig&token=secret&email=a%40b.c`,
  });
  assert.equal(page.address(), `${BASE}/shop?utm_source=ig`);
  assert.equal(page.referrer(), '');
  const outside = open(on('google-analytics'), {
    kept: answered(['google-analytics'], ['visits']),
    referrer: 'https://www.instagram.com/',
  });
  assert.equal(outside.referrer(), 'https://www.instagram.com/');
});

test('a page kept open or gone back to follows an answer given since', () => {
  const kept = answered(['google-analytics'], ['visits']);
  const page = open(on('google-analytics'), { kept });
  page.tell('pageshow', { persisted: true });
  assert.equal(page.reloads, 0);
  page.store.set('levuche-tools', JSON.stringify({ ...kept, yes: [] }));
  page.tell('storage', { key: 'levuche-tools' });
  page.tell('pageshow', { persisted: true });
  assert.equal(page.reloads, 2);
});

test('cookies are left alone until someone answered', () => {
  const cookies = { _ga: 'from their shop' };
  assert.equal(open(on('google-analytics'), { cookies }).cookies.size, 1);
  assert.equal(
    open(on('google-analytics'), {
      cookies,
      kept: answered(['google-analytics'], []),
    }).cookies.size,
    0
  );
});

test('on the page about the tools the question stands under its title', () => {
  const html = withTools(
    PAGE.replace('<main>', '<main><h1>Cookies and tools</h1>'),
    on('clarity'),
    BASE,
    { manage: true }
  );
  assert.match(html, /<\/h1><div id="lv-ask"[^>]* class="lv-here"/);
});

test('a language with no words of its own gets English, read as English', () => {
  const html = withTools(
    PAGE.replace('lang="en"', 'lang="ar" dir="rtl"'),
    on('google-analytics', 'clarity'),
    BASE
  );
  assert.match(html, /id="lv-ask" lang="en" dir="ltr"/);
  assert.match(html, /Google Analytics and Microsoft Clarity/);
});

test('a test page says how each tool is doing', () => {
  const html = withTools(PAGE, on('crisp', 'google-analytics'), BASE, {
    test: '23 hours',
  });
  assert.match(html, /<section id="lv-test"[^>]*>.*It works for 23 hours\./);
  assert.match(
    html,
    /data-test-tool="crisp"><b>Crisp chat<\/b>[^<]*<span[^>]*>Press the chat button/
  );
  assert.match(
    html,
    /data-test-tool="google-analytics"><b>Google Analytics<\/b>[^<]*<span[^>]*>Waiting for your yes/
  );
  assert.match(html, /"test":\{"wait":/);
  // With none on, only that.
  const none = withTools(PAGE, [], BASE, { test: '1 hour' });
  assert.match(none, /No tool is on/);
  assert.doesNotMatch(none, /<script|data-tools-link/);
});
