/*
 * Tools on a page (docs/SITES.md, "Tools on a page"): a chat button, visit
 * counters and ad pixels a page's owner turns on by pasting an ID. Nobody
 * pastes code. Each tool is one entry in TOOLS, which says what its ID looks
 * like, the only addresses it may load from and talk to, whether it waits
 * for the visitor's yes, what it leaves in their browser, and the words the
 * page's visitors read about it.
 *
 * They run on a page's own domain only, never at a levuche.page address,
 * where pages share more with each other, nor on a page for buyers, a
 * preview, or a page that's offline (sites/src/page-tools.ts).
 *
 * Plain data and functions, with the database passed in, so both Workers
 * and node's tests use them.
 */
import type { D1Database } from '@cloudflare/workers-types';
import { DAY_MS, newPreviewCode } from './preview-link.ts';

export const TOOL_NAMES = [
  'crisp',
  'google-analytics',
  'plausible',
  'clarity',
  'meta-pixel',
  'tiktok-pixel',
  'pinterest-tag',
] as const;
export type ToolName = (typeof TOOL_NAMES)[number];

/** What a tool is for, as the cookie choice asks about it. */
export type ToolGroup = 'visits' | 'recordings' | 'ads';

export interface Tool {
  name: string;
  /** One line on the tools screen. */
  does: string;
  /** What the ID is called there, and where it's found. */
  idName: string;
  where: string;
  example: string;
  /** The whole ID, and nothing else. */
  id: RegExp;
  /** Finds the ID in a pasted piece of the tool's own code. */
  inCode: RegExp;
  /** `null` for one that runs nothing on the page (the chat button). */
  group: ToolGroup | null;
  /** It loads only once the visitor said yes. */
  asks: boolean;
  /** The only addresses it may use, for the page's content policy. */
  script: readonly string[];
  connect: readonly string[];
  image: readonly string[];
  /** Cookies and saved items on the page's own domain; `*` ends a prefix. */
  leaves: readonly string[];
  /** For the page's visitors: who gets what, and why. */
  company: string;
  privacy: string;
  gets: string;
  keeps: string;
  /** How the owner sees that it works. */
  check: string;
  /** What to know before turning it on. */
  know?: string;
  /** A line to tick first, where the tool's own terms need it. */
  sure?: string;
}

export const TOOLS: Record<ToolName, Tool> = {
  crisp: {
    name: 'Crisp chat',
    does: 'A chat button on your page. It opens your Crisp chat in a new tab.',
    idName: 'Website ID',
    // words-ok: Workspace. It’s the name on Crisp’s own screen.
    where: 'In Crisp, open Settings, Workspace, then Setup & Integrations.',
    example: '1a2b3c4d-1234-4abc-9def-1234567890ab',
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    inCode:
      /(?:CRISP_WEBSITE_ID\s*=\s*["']|website_id=)([0-9a-f-]{36})(?![0-9a-f-])/i,
    group: null,
    asks: false,
    script: [],
    connect: [],
    image: [],
    leaves: [],
    company: 'Crisp IM SAS',
    privacy: 'https://crisp.chat/en/privacy/',
    gets: 'Only when you press the chat button, which opens Crisp in a new tab: what you write there, and your browser’s details.',
    keeps: 'Nothing on this page.',
    check:
      'Open your page, press the chat button and write to yourself. The message shows in your Crisp inbox.',
  },
  'google-analytics': {
    name: 'Google Analytics',
    does: 'Counts visits and shows where they come from, in your own Google Analytics.',
    idName: 'Measurement ID',
    where:
      'In Google Analytics, open Admin, Data streams, then your website. The ID starts with G-.',
    example: 'G-AB12CD34EF',
    id: /^G-[A-Z0-9]{6,14}$/,
    inCode: /\b(G-[A-Z0-9]{6,14})\b/,
    group: 'visits',
    asks: true,
    script: ['https://www.googletagmanager.com/gtag/'],
    connect: [
      'https://*.google-analytics.com',
      'https://*.analytics.google.com',
      'https://www.googletagmanager.com',
    ],
    image: [
      'https://*.google-analytics.com',
      'https://www.googletagmanager.com',
    ],
    leaves: ['_ga', '_ga_*'],
    company: 'Google Ireland Limited in Europe, Google LLC elsewhere',
    privacy: 'https://policies.google.com/privacy',
    gets: 'Which pages you open, roughly where you are, the site you came from, and your browser and screen.',
    keeps: 'Two cookies whose names start with _ga, for up to 2 years.',
    check:
      'Open your page, say yes to cookies, then look at Reports, Realtime in Google Analytics. Your visit shows within a minute.',
  },
  plausible: {
    name: 'Plausible',
    does: 'Counts visits with no cookies, in your own Plausible account.',
    idName: 'Script ID',
    where:
      'In Plausible, open your site’s Settings, then Site installation. Copy the code it shows: the ID in it starts with pa-.',
    example: 'pa-Ab12Cd34Ef56Gh78Ij90K',
    id: /^pa-[A-Za-z0-9_-]{8,40}$/,
    inCode: /plausible\.io\/js\/(pa-[A-Za-z0-9_-]{8,40})\.js/,
    group: 'visits',
    asks: false,
    script: ['https://plausible.io/js/'],
    connect: ['https://plausible.io/api/'],
    image: [],
    leaves: [],
    company: 'Plausible Insights OÜ, Estonia',
    privacy: 'https://plausible.io/data-policy',
    gets: 'Which page you open, the site you came from, your country, and your browser and kind of device. It can’t tell who you are.',
    keeps: 'Nothing.',
    check:
      'Open your page, then your site in Plausible. The number of current visitors goes up within a minute.',
  },
  clarity: {
    name: 'Microsoft Clarity',
    does: 'Recordings and heatmaps that show where visitors press and stop.',
    idName: 'Project ID',
    where: 'In Clarity, open your project’s Settings, then Overview.',
    example: 'ab12cd34ef',
    id: /^[a-z0-9]{8,14}$/,
    inCode:
      /(?:clarity\.ms\/tag\/|["']clarity["']\s*,\s*["']script["']\s*,\s*["'])([a-z0-9]{8,14})\b/,
    group: 'recordings',
    asks: true,
    script: ['https://*.clarity.ms'],
    connect: ['https://*.clarity.ms'],
    image: ['https://*.clarity.ms', 'https://c.bing.com'],
    leaves: ['_clck', '_clsk', '_cltk'],
    company:
      'Microsoft Ireland Operations Limited in Europe, Microsoft Corporation elsewhere',
    privacy: 'https://www.microsoft.com/privacy/privacystatement',
    gets: 'A recording of how you move, press and scroll on this page. What you type is hidden in it.',
    keeps:
      'Two cookies whose names start with _cl, for up to a year, and Microsoft’s own cookies.',
    check:
      'Open your page, say yes to cookies and look around for a minute. The recording shows in Clarity within two hours.',
    know: 'Microsoft doesn’t allow Clarity on pages for people under 18.',
    sure: 'My page isn’t for people under 18.',
  },
  'meta-pixel': {
    name: 'Meta Pixel',
    does: 'Shows which Facebook and Instagram ads bring visits.',
    idName: 'Pixel ID',
    where: 'In Meta Events Manager, open Data sources and choose your pixel.',
    example: '123456789012345',
    id: /^\d{14,17}$/,
    inCode: /(?:fbq\(\s*["']init["']\s*,\s*["']|tr\?id=)(\d{14,17})\b/,
    group: 'ads',
    asks: true,
    script: [
      'https://connect.facebook.net/en_US/fbevents.js',
      'https://connect.facebook.net/signals/',
    ],
    connect: ['https://www.facebook.com/tr/', 'https://connect.facebook.net'],
    image: ['https://www.facebook.com'],
    leaves: ['_fbp', '_fbc'],
    company:
      'Meta Platforms Ireland Limited in Europe, Meta Platforms, Inc. elsewhere',
    privacy: 'https://www.facebook.com/privacy/policy/',
    gets: 'That you opened this page, its address, the ad you came from, and your browser’s details.',
    keeps: 'Two cookies whose names start with _fb, for about 90 days.',
    check:
      'In Events Manager, open Test events, type your page’s address and open it from there. Say yes to cookies, and PageView shows.',
    know: 'In the pixel’s Settings, leave Automatic advanced matching off.',
  },
  'tiktok-pixel': {
    name: 'TikTok Pixel',
    does: 'Shows which TikTok ads bring visits.',
    idName: 'Pixel ID',
    where:
      'In TikTok Ads Manager, open Tools, Events, then your web pixel. The ID is under its name.',
    example: 'C1A2B3C4D5E6F7G8H9J0',
    id: /^[A-Z0-9]{18,24}$/,
    inCode: /(?:ttq\.load\(\s*["']|sdkid=)([A-Z0-9]{18,24})\b/,
    group: 'ads',
    asks: true,
    script: ['https://analytics.tiktok.com/i18n/pixel/'],
    connect: [
      'https://analytics.tiktok.com',
      'https://analytics-ipv6.tiktokw.us',
    ],
    image: ['https://analytics.tiktok.com'],
    leaves: ['_ttp', 'ttcsid', 'ttcsid_*', 'ttclid', 'tt_*'],
    company:
      'TikTok Technology Limited in Europe, TikTok Information Technologies UK Limited in the UK, TikTok’s local company elsewhere',
    privacy: 'https://www.tiktok.com/legal/page/row/privacy-policy/en',
    gets: 'That you opened this page, its address, the ad you came from, and your browser’s details.',
    keeps:
      'Cookies whose names start with _ttp or ttcsid, for up to 13 months.',
    check:
      'In TikTok Events Manager, open your pixel’s Test events and open your page from there. Say yes to cookies, and the visit shows.',
    know: 'In the pixel’s Settings, leave Automatic advanced matching off.',
  },
  'pinterest-tag': {
    name: 'Pinterest tag',
    does: 'Shows which Pinterest ads bring visits.',
    idName: 'Tag ID',
    where: 'In Pinterest Ads Manager, open Conversions, then Tag manager.',
    example: '2612345678901',
    id: /^\d{12,14}$/,
    inCode: /(?:pintrk\(\s*["']load["']\s*,\s*["']|[?&]tid=)(\d{12,14})\b/,
    group: 'ads',
    asks: true,
    script: ['https://s.pinimg.com/ct/'],
    connect: ['https://ct.pinterest.com'],
    image: ['https://ct.pinterest.com'],
    leaves: [
      '_pin_unauth',
      '_epik',
      '_derived_epik',
      '_pin_aem',
      '_pinterest_ct_*',
    ],
    company: 'Pinterest Europe Ltd. in Europe, Pinterest, Inc. elsewhere',
    privacy: 'https://policy.pinterest.com/en/privacy-policy',
    gets: 'That you opened this page, its address, the ad you came from, and your browser’s details.',
    keeps: 'Cookies whose names have pin or epik in them, for up to a year.',
    check:
      'In Ads Manager, open Conversions, Test events, type your page’s address and launch it. Say yes to cookies, and the visit shows.',
    know: 'In Conversions, Tag manager, turn Automatic enhanced match off.',
  },
};

export const isToolName = (value: unknown): value is ToolName =>
  typeof value === 'string' && Object.hasOwn(TOOLS, value);

/** What the cookie choice calls each group. */
export const GROUPS: readonly ToolGroup[] = ['visits', 'recordings', 'ads'];

/**
 * The ID in what was pasted: the ID itself, or the one in a piece of the
 * tool's own code, whose rest is thrown away. Null when there's none.
 */
export function readToolId(tool: ToolName, pasted: string): string | null {
  const { id, inCode } = TOOLS[tool];
  const text = pasted.trim().slice(0, 10_000);
  const whole =
    tool === 'google-analytics' || tool === 'tiktok-pixel'
      ? text.toUpperCase()
      : tool === 'crisp' || tool === 'clarity'
        ? text.toLowerCase()
        : text;
  if (id.test(whole)) return whole;
  const found = inCode.exec(text)?.[1];
  if (!found) return null;
  const clean = tool === 'crisp' ? found.toLowerCase() : found;
  return id.test(clean) ? clean : null;
}

/** Why what was pasted isn't the tool's ID, and what to do about it. */
export function toolIdProblem(tool: ToolName, pasted: string): string {
  const { name, idName, where } = TOOLS[tool];
  const text = pasted.trim();
  if (!text) return `Paste your ${name} ${idName}. ${where}`;
  if (tool === 'google-analytics') {
    if (/\bGTM-/i.test(text))
      return 'That’s a Google Tag Manager ID, which Levuche doesn’t use. Paste the Measurement ID that starts with G-.';
    if (/\bUA-\d/i.test(text))
      return 'That’s an ID from the old Google Analytics, which has stopped. Paste the Measurement ID that starts with G-.';
    if (/\bAW-\d/i.test(text))
      return 'That’s a Google Ads ID. Paste the Measurement ID from Google Analytics, which starts with G-.';
  }
  return `That doesn’t look like a ${name} ${idName}. It looks like ${TOOLS[tool].example}. ${where}`;
}

/** A tool that's on, as the page needs it. */
export interface ToolOn {
  tool: ToolName;
  value: string;
}

/**
 * The tools a page runs now, from what `toolsColumns` read: on, known, with
 * a good ID, and stopped by nobody. In TOOLS' order.
 */
export function toolsOn(
  rows: string | null | undefined,
  stops: string | null | undefined,
  siteId: string
): ToolOn[] {
  const list = (json: string | null | undefined): unknown[] => {
    try {
      const read: unknown = JSON.parse(json || '[]');
      return Array.isArray(read) ? read : [];
    } catch {
      return [];
    }
  };
  const on = list(rows) as Partial<ToolOn>[];
  if (!on.length) return [];
  const stopped = new Set(list(stops));
  if (stopped.has('all') || stopped.has(`site:${siteId}`)) return [];
  return TOOL_NAMES.flatMap((tool) => {
    const value = on.find((one) => one?.tool === tool)?.value;
    return typeof value === 'string' &&
      TOOLS[tool].id.test(value) &&
      !stopped.has(`tool:${tool}`)
      ? [{ tool, value }]
      : [];
  });
}

/** Read beside a page's domain, for a site id column: rows and stops. */
export const toolsColumns = (siteId: string) =>
  `(SELECT json_group_array(json_object('tool', t.tool, 'value', t.value))
      FROM page_tools t WHERE t.site_id = ${siteId} AND t.is_on = 1) AS tools,
   (SELECT json_group_array(x.what) FROM page_tool_stops x) AS toolStops`;

/** Short, and different when anything about the tools is. */
export function toolsTag(on: readonly ToolOn[]): string {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify(on.map(({ tool, value }) => [tool, value])))
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  return hash.toString(36);
}

/** The path of the page that says what runs on a site, and of its script. */
export const TOOLS_PAGE = 'levuche/cookies';
export const TOOLS_SCRIPT = 'levuche/tools.js';

/**
 * What a page's visitors read about its tools, in the policies' own text
 * format: on the site's "Cookies and tools" page, and under its Privacy
 * policy. Written by Levuche from what's on, so it's never out of date.
 */
export function toolsPolicy(on: readonly ToolOn[], level = '##'): string {
  const asked = on.filter(({ tool }) => TOOLS[tool].asks);
  return [
    asked.length
      ? 'The person who runs this page uses the tools below. The ones that wait for your yes load nothing before you give it, and you can change your mind at any time.'
      : 'The person who runs this page uses the tools below.',
    ...on.map(({ tool }) => {
      const { name, company, gets, keeps, privacy, asks } = TOOLS[tool];
      return [
        `${level} ${name}`,
        '',
        `- **What it gets:** ${gets}`,
        `- **What it keeps in your browser:** ${keeps}`,
        `- **When it runs:** ${
          asks
            ? 'Only after you say yes.'
            : tool === 'crisp'
              ? 'Only when you press the button.'
              : 'On each visit, unless your browser asks sites not to track you.'
        }`,
        `- **Who runs it:** ${company}. [Their privacy policy](${privacy})`,
      ].join('\n');
    }),
    'These tools never get what you write in a form on this page, or what you buy here. If your browser sends Global Privacy Control or Do Not Track, none of them runs, apart from a chat you open yourself.',
  ].join('\n\n');
}

/** The query a test link carries, and the cookie that keeps it after. */
export const TEST_QUERY = 'try-tools';
export const TEST_COOKIE = 'lv-try-tools';

/** A page's test link, while it works. */
export interface ToolTest {
  code: string;
  endsAt: string;
}

/** A test link's address, from the page's own levuche.page address. */
export const testAddress = (base: string, code: string) =>
  `${base}/?${TEST_QUERY}=${code}`;

/** The heading over that text, where it stands under a Privacy policy. */
export const TOOLS_POLICY_TITLE = 'Cookies and tools on this page';

// ---------------------------------------------------------------------------
// What's kept

export interface SavedTool {
  tool: ToolName;
  value: string;
  on: boolean;
  addedBy: string;
  addedAt: string;
  changedAt: string;
}

export type ToolChange = 'added' | 'changed' | 'on' | 'off' | 'removed';

const NOW = () => new Date().toISOString();

/** One page's tools. The caller has checked who may (`pageTools`). */
export function pageTools(db: D1Database, siteId: string) {
  const note = (tool: ToolName, what: ToolChange, who: string, at: string) =>
    db
      .prepare(
        `INSERT INTO page_tool_changes (site_id, tool, what, who, at)
         VALUES (?1, ?2, ?3, ?4, ?5)`
      )
      .bind(siteId, tool, what, who, at);
  const get = (tool: ToolName) =>
    db
      .prepare(
        `SELECT value, is_on AS isOn FROM page_tools
         WHERE site_id = ?1 AND tool = ?2`
      )
      .bind(siteId, tool)
      .first<{ value: string; isOn: number }>();
  return {
    async list(): Promise<SavedTool[]> {
      const { results } = await db
        .prepare(
          `SELECT tool, value, is_on AS isOn, added_by AS addedBy,
             added_at AS addedAt, changed_at AS changedAt
           FROM page_tools WHERE site_id = ?1`
        )
        .bind(siteId)
        .all<Omit<SavedTool, 'on'> & { isOn: number }>();
      return TOOL_NAMES.flatMap((tool) =>
        results
          .filter((row) => row.tool === tool)
          .map(({ isOn, ...row }) => ({ ...row, on: isOn === 1 }))
      );
    },

    /**
     * Keeps an ID; says what that changed. A new tool is on. One that's
     * there stays as it was, on or off: only `turn` changes that.
     */
    async save(
      tool: ToolName,
      value: string,
      who: string
    ): Promise<'added' | 'changed' | 'same'> {
      const before = await get(tool);
      if (before?.value === value) return 'same';
      const at = NOW();
      const what = before ? 'changed' : 'added';
      await db.batch([
        db
          .prepare(
            `INSERT INTO page_tools
               (site_id, tool, value, is_on, added_by, added_at, changed_at)
             VALUES (?1, ?2, ?3, 1, ?4, ?5, ?5)
             ON CONFLICT (site_id, tool) DO UPDATE SET
               added_by = excluded.added_by, added_at = excluded.added_at,
               value = excluded.value,
               changed_at = excluded.changed_at`
          )
          .bind(siteId, tool, value, who, at),
        note(tool, what, who, at),
      ]);
      return what;
    },

    /** Turns it on or off and keeps its ID. False when it isn't there. */
    async turn(tool: ToolName, on: boolean, who: string): Promise<boolean> {
      const before = await get(tool);
      if (!before) return false;
      if ((before.isOn === 1) === on) return true;
      const at = NOW();
      await db.batch([
        db
          .prepare(
            `UPDATE page_tools SET is_on = ?3, changed_at = ?4
             WHERE site_id = ?1 AND tool = ?2`
          )
          .bind(siteId, tool, on ? 1 : 0, at),
        note(tool, on ? 'on' : 'off', who, at),
      ]);
      return true;
    },

    /** Takes it off the page and forgets its ID. */
    async remove(tool: ToolName, who: string): Promise<boolean> {
      if (!(await get(tool))) return false;
      await db.batch([
        db
          .prepare(`DELETE FROM page_tools WHERE site_id = ?1 AND tool = ?2`)
          .bind(siteId, tool),
        note(tool, 'removed', who, NOW()),
      ]);
      return true;
    },

    /** The last changes, newest first. */
    async changes(most = 10) {
      const { results } = await db
        .prepare(
          `SELECT id, tool, what, who, at FROM page_tool_changes
           WHERE site_id = ?1 ORDER BY id DESC LIMIT ?2`
        )
        .bind(siteId, most)
        .all<{
          id: number;
          tool: string;
          what: ToolChange;
          who: string;
          at: string;
        }>();
      return results.filter((row): row is typeof row & { tool: ToolName } =>
        isToolName(row.tool)
      );
    },

    /** The team's stops that reach this page. */
    async stops(): Promise<{ all: boolean; tools: ToolName[] }> {
      const { results } = await db
        .prepare('SELECT what FROM page_tool_stops')
        .all<{ what: string }>();
      const what = results.map((row) => row.what);
      return {
        all: what.includes('all') || what.includes(`site:${siteId}`),
        tools: TOOL_NAMES.filter((tool) => what.includes(`tool:${tool}`)),
      };
    },

    /** The page's test link, while it works. */
    async test(now = new Date()): Promise<ToolTest | null> {
      return db
        .prepare(
          `SELECT code, ends_at AS endsAt FROM page_tool_tests
           WHERE site_id = ?1 AND ends_at > ?2`
        )
        .bind(siteId, now.toISOString())
        .first<ToolTest>();
    },

    /** Makes a test link for a day; the one before ends at once. */
    async makeTest(who: string, now = new Date()): Promise<ToolTest> {
      const test = {
        code: newPreviewCode(),
        endsAt: new Date(now.getTime() + DAY_MS).toISOString(),
      };
      await db
        .prepare(
          `INSERT INTO page_tool_tests
             (site_id, code, workspace_id, made_by, made_at, ends_at)
           SELECT id, ?2, workspace_id, ?3, ?4, ?5 FROM sites WHERE id = ?1
           ON CONFLICT (site_id) DO UPDATE SET
             code = excluded.code, workspace_id = excluded.workspace_id,
             made_by = excluded.made_by, made_at = excluded.made_at,
             ends_at = excluded.ends_at`
        )
        .bind(siteId, test.code, who, now.toISOString(), test.endsAt)
        .run();
      return test;
    },

    async endTest() {
      await db
        .prepare('DELETE FROM page_tool_tests WHERE site_id = ?1')
        .bind(siteId)
        .run();
    },

    /** Asked for tools without a domain; counted once a page. */
    async wish(who: string) {
      await db
        .prepare(
          `INSERT INTO page_tool_wishes (site_id, who, at) VALUES (?1, ?2, ?3)
           ON CONFLICT (site_id) DO NOTHING`
        )
        .bind(siteId, who, NOW())
        .run();
    },
    async wished(): Promise<boolean> {
      return Boolean(
        await db
          .prepare('SELECT 1 AS yes FROM page_tool_wishes WHERE site_id = ?1')
          .bind(siteId)
          .first()
      );
    },
  };
}

// ---------------------------------------------------------------------------
// The Levuche team (/staff). The caller has checked isStaff.

export interface ToolStop {
  what: string;
  why: string;
  who: string;
  at: string;
  /** The page's address, for one page's stop. */
  handle: string | null;
}

export function toolStops(db: D1Database) {
  return {
    async list(): Promise<ToolStop[]> {
      const { results } = await db
        .prepare(
          `SELECT x.what, x.why, x.who, x.at,
             (SELECT h.handle FROM handles h
              WHERE h.kind = 'site' AND 'site:' || h.site_id = x.what) AS handle
           FROM page_tool_stops x ORDER BY x.at DESC`
        )
        .all<ToolStop>();
      return results;
    },

    /** How many pages have each tool on, and how many asked for no domain. */
    async counts() {
      const [tools, wishes] = await Promise.all([
        db
          .prepare(
            `SELECT tool, COUNT(*) AS pages FROM page_tools
             WHERE is_on = 1 GROUP BY tool`
          )
          .all<{ tool: string; pages: number }>(),
        db
          .prepare('SELECT COUNT(*) AS n FROM page_tool_wishes')
          .first<{ n: number }>(),
      ]);
      return {
        tools: Object.fromEntries(
          TOOL_NAMES.map((tool) => [
            tool,
            tools.results.find((row) => row.tool === tool)?.pages ?? 0,
          ])
        ) as Record<ToolName, number>,
        wishes: wishes?.n ?? 0,
      };
    },

    /** A page's id by its address, for stopping its tools. */
    async siteOf(handle: string): Promise<string | null> {
      const row = await db
        .prepare(
          `SELECT site_id AS id FROM handles WHERE handle = ?1 AND kind = 'site'`
        )
        .bind(handle)
        .first<{ id: string }>();
      return row?.id ?? null;
    },

    async stop(what: string, why: string, who: string) {
      await db
        .prepare(
          `INSERT INTO page_tool_stops (what, why, who, at)
           VALUES (?1, ?2, ?3, ?4)
           ON CONFLICT (what) DO UPDATE SET
             why = excluded.why, who = excluded.who, at = excluded.at`
        )
        .bind(what, why, who, NOW())
        .run();
    },

    async start(what: string): Promise<boolean> {
      const { meta } = await db
        .prepare('DELETE FROM page_tool_stops WHERE what = ?1')
        .bind(what)
        .run();
      return meta.changes > 0;
    },
  };
}
