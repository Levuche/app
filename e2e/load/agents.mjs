// Many creators building pages through their AI agents at the same time
// (POST /mcp), on the local stack only: the app, the stand-in Buildbase
// server and one D1 file. It checks what must hold however busy it gets:
// every section an agent added is there, once, in order and with its own
// words; the same request_key never makes two pages; and no creator's agent
// can read or change another creator's page.
//
// Usage: node e2e/load/agents.mjs [creators] [sections each] [at once]
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mintAgentToken } from '@buildbase/sdk/mcp';

const APP = 'http://localhost:3100';
const MOCK = 'http://localhost:3101';
const SECRET = 'e2e-agent-signing-secret-not-a-real-one-0000000000';
const [creators = 100, sections = 8, atOnce = 100] = process.argv
  .slice(2)
  .map(Number);
const run = randomUUID().slice(0, 6);
/** The pages each creator's agent adds beside Home. */
const MORE_PAGES = 3;

const faults = new Map();
const fault = (what, detail) => {
  const seen = faults.get(what) ?? { times: 0, detail };
  seen.times += 1;
  faults.set(what, seen);
};
const took = {};

const idOf = (session) =>
  createHash('sha256').update(session).digest('hex').slice(0, 24);

async function tokenFor(session) {
  const { token } = await mintAgentToken({
    claims: {
      id: idOf(session),
      email: 'creator@example.com',
      clientId: 'e2e-load',
      scope: ['sites:read', 'sites:edit', 'sites:live', 'sites:manage'],
      resource: [`${APP}/mcp`],
      sessionId: session,
    },
    secret: SECRET,
  });
  return token;
}

let id = 0;
async function tool(token, name, args = {}) {
  const from = performance.now();
  let status = 0;
  try {
    const answer = await fetch(`${APP}/mcp`, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream',
        'Content-Type': 'application/json',
        'MCP-Protocol-Version': '2025-11-25',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: ++id,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    });
    status = answer.status;
    const body = await answer.json();
    const result = body.result;
    return {
      ok: status === 200 && Boolean(result) && !result.isError,
      status,
      data: result?.structuredContent,
      said: result?.content?.[0]?.text ?? JSON.stringify(body).slice(0, 200),
    };
  } catch (error) {
    return { ok: false, status, said: String(error) };
  } finally {
    (took[name] ??= []).push(performance.now() - from);
  }
}

/** Runs jobs, at most `limit` at once. */
async function pool(items, limit, work) {
  const left = [...items.entries()];
  await Promise.all(
    Array.from({ length: Math.min(limit, left.length) }, async () => {
      for (let next = left.shift(); next; next = left.shift())
        await work(next[1], next[0]);
    })
  );
}

const people = await Promise.all(
  Array.from({ length: creators }, async (_, at) => {
    const session = `e2e-load-${run}-${at}`;
    return {
      at,
      session,
      token: await tokenFor(session),
      mark: `${run}-${at}`,
    };
  })
);

// Each creator lets their agent publish and make pages without asking.
const dir = mkdtempSync(join(tmpdir(), 'load-'));
const sql = join(dir, 'allow.sql');
writeFileSync(
  sql,
  people
    .flatMap(({ session }) =>
      ['live', 'manage'].map(
        (group) =>
          `INSERT OR REPLACE INTO agent_settings (user_id, grp, mode) VALUES ('${idOf(session)}', '${group}', 'allow');`
      )
    )
    .join('\n')
);
execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'DB', '--local', '--file', sql],
  {
    env: { ...process.env, CI: '1' },
    stdio: 'pipe',
  }
);

const start = performance.now();
await pool(people, atOnce, async (person) => {
  const { token, mark, at } = person;
  const args = {
    name: `Load ${mark}`,
    handle: `l-${mark}`,
    request_key: `make-${mark}`,
  };
  // An impatient agent asks twice at once.
  const made = await Promise.all([
    tool(token, 'create_site', args),
    tool(token, 'create_site', args),
  ]);
  if (!made.some((one) => one.ok)) return fault('create_site', made[0].said);
  const { data } = await tool(token, 'list_sites');
  const sites = data?.sites ?? [];
  if (sites.length !== 1)
    fault('the same request_key made another number of pages than one', {
      sites: sites.length,
      said: made.map((one) => one.said.slice(0, 160)),
    });
  person.site = sites[0]?.site_id;
  if (!person.site) return;
  const before = await tool(token, 'get_page', { site_id: person.site });
  // The starting sections with nothing in them can't go live.
  for (const { section_id, type } of before.data?.sections ?? [])
    if (['social-icons', 'link-list'].includes(type))
      await tool(token, 'remove_section', { site_id: person.site, section_id });
  // Half of the creators' agents send every section at the same moment.
  const adds = Array.from(
    { length: sections },
    (_, n) => () =>
      tool(token, 'add_section', {
        site_id: person.site,
        type: 'section-heading',
        settings: { title: `Load ${mark} ${n}` },
      })
  );
  const answers = [];
  if (at % 2) answers.push(...(await Promise.all(adds.map((add) => add()))));
  else for (const add of adds) answers.push(await add());
  person.added = answers.filter((one) => one.ok).length;
  for (const one of answers)
    if (!one.ok) fault('add_section refused', `${one.status} ${one.said}`);
  const design = await tool(token, 'set_design', {
    site_id: person.site,
    look: at % 3 ? 'night' : 'soft',
    custom_css: `h2 { letter-spacing: 0.0${at % 9}em }`,
  });
  if (!design.ok) fault('set_design', design.said);
  await fetch(`${MOCK}/e2e/paid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspaceId: person.site }),
  });
  const live = await tool(token, 'publish_draft', {
    site_id: person.site,
    request_key: `live-${mark}`,
  });
  if (!live.ok || live.data?.status !== 'done')
    fault('publish_draft', live.said);
  const link = await tool(token, 'create_short_link', {
    site_id: person.site,
    name: 'spring',
    sends_to: `https://example.com/${mark}`,
    source: 'instagram',
    medium: 'bio',
    campaign: mark,
    request_key: `link-${mark}`,
  });
  if (!link.ok || link.data?.status !== 'done')
    fault('create_short_link', link.said);
  // More pages in the draft, all asked for at once under one name (#1499).
  const pages = await Promise.all(
    Array.from({ length: MORE_PAGES }, () =>
      tool(token, 'add_page', { site_id: person.site, name: `Shop ${mark}` })
    )
  );
  person.pages = pages.flatMap((one) =>
    one.ok ? [one.data.page.path] : (fault('add_page refused', one.said), [])
  );
  await Promise.all(
    person.pages.map((path) =>
      tool(token, 'add_section', {
        site_id: person.site,
        path,
        type: 'section-heading',
        settings: { title: `Load ${mark} on ${path}` },
      })
    )
  );
});
const built = (performance.now() - start) / 1000;

// What each creator has now is what their own agent sent, once each.
await pool(people, atOnce, async (person) => {
  const { token, mark, site, at } = person;
  if (!site) return;
  const page = await tool(token, 'get_page', { site_id: site });
  const titles = (page.data?.sections ?? [])
    .filter((one) => one.type === 'section-heading')
    .map((one) => one.settings?.title);
  const mine = titles.filter((title) => title?.startsWith(`Load ${mark} `));
  if (titles.length !== mine.length)
    fault("another creator's section on a page", titles);
  if (new Set(mine).size !== person.added || mine.length !== person.added)
    fault('sections lost or doubled', {
      sent: person.added,
      there: mine.length,
      at,
    });
  if (at % 2 === 0) {
    const order = mine.map((title) => Number(title.split(' ').at(-1)));
    if (order.some((n, i) => i && n < order[i - 1]))
      fault('sections out of order', order);
  }
  // The pages it added, each at its own address with its own section.
  const listed = (await tool(token, 'list_pages', { site_id: site })).data;
  const paths = (listed?.pages ?? []).slice(1).map((one) => one.path);
  if ([...paths].sort().join() !== [...(person.pages ?? [])].sort().join())
    fault('pages lost, doubled or not theirs', { paths, sent: person.pages });
  for (const path of paths) {
    const { data } = await tool(token, 'get_page', { site_id: site, path });
    const words = (data?.sections ?? []).map((one) => one.settings?.title);
    if (words.join() !== `Shop ${mark},Load ${mark} on ${path}`)
      fault('a page without its own sections', { path, words });
  }
  // A stranger's agent, on this page: nothing may work.
  const stranger = people[(at + 1) % people.length];
  if (stranger === person) return;
  const heading = page.data?.sections?.find(
    (one) => one.type === 'section-heading'
  )?.section_id;
  for (const [name, args] of [
    ['get_page', {}],
    ['get_design', {}],
    ['list_versions', {}],
    ['list_short_links', {}],
    ['list_form_answers', {}],
    ['get_page_stats', {}],
    ['list_draft_changes', {}],
    ['get_selling_status', {}],
    [
      'add_section',
      { type: 'section-heading', settings: { title: 'Not mine' } },
    ],
    [
      'update_section',
      { section_id: heading, settings: { title: 'Not mine' } },
    ],
    ['remove_section', { section_id: heading }],
    ['list_pages', {}],
    ['add_page', { name: 'Not mine' }],
    ['remove_page', { path: paths[0] ?? 'shop' }],
    ['set_design', { look: 'bold' }],
    ['set_sharing', { title: 'Not mine' }],
    ['publish_draft', { request_key: `x-${mark}` }],
    ['set_offline', { offline: true, request_key: `y-${mark}` }],
    [
      'create_short_link',
      {
        name: 'not-mine',
        sends_to: 'https://example.com/',
        request_key: `z-${mark}`,
      },
    ],
    [
      'change_short_link',
      {
        name: 'spring',
        sends_to: 'https://example.com/taken',
        request_key: `w-${mark}`,
      },
    ],
  ]) {
    const got = await tool(stranger.token, name, { site_id: site, ...args });
    if (got.ok)
      fault(`a stranger's agent could ${name}`, got.said.slice(0, 200));
    if (got.said.includes(mark))
      fault(
        `a stranger's refusal says something of the page (${name})`,
        got.said
      );
  }
  // Levuche's own team tools: /mcp doesn't serve them, so none may answer.
  for (const [name, args] of [
    ['list_leads', {}],
    ['find_lead', { queries: ['levuche'] }],
    ['create_lead', { display_name: 'Not staff' }],
    ['make_showcase', { site_id: site, permanent: true }],
    ['list_showcase_stories', {}],
    ['start_research_batch', { brief: 'Not staff' }],
  ]) {
    const got = await tool(token, name, args);
    if (got.ok)
      fault(`a creator's agent could ${name}`, got.said.slice(0, 200));
  }
  const after = await tool(token, 'get_page', { site_id: site });
  if (
    JSON.stringify(after.data?.sections) !== JSON.stringify(page.data?.sections)
  )
    fault('a page changed after a stranger tried', mark);
});

console.log(
  `${creators} creators, ${sections} sections each, ${atOnce} at once: built in ${built.toFixed(1)} s`
);
for (const [name, all] of Object.entries(took)) {
  all.sort((a, b) => a - b);
  const at = (share) =>
    all[Math.min(all.length - 1, Math.floor(all.length * share))];
  console.log(
    `${name.padEnd(20)} ${String(all.length).padStart(6)} calls  median ${at(0.5).toFixed(0)} ms  95% ${at(0.95).toFixed(0)} ms  worst ${at(1).toFixed(0)} ms`
  );
}
if (faults.size) {
  for (const [what, { times, detail }] of faults)
    console.error(
      `FAULT ${times} x ${what}: ${JSON.stringify(detail)?.slice(0, 400)}`
    );
  process.exitCode = 1;
} else console.log('No fault.');
