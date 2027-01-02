// The public tool list (catalog.ts, GET /api/agent/tools): every tool the
// server serves is in it once, in a group, with its arguments and the
// permission it needs, and the directories' rules pass. Run with `npm test`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  builtinMcpTools,
  lintMcpTools,
  selectBuiltinTools,
} from '@buildbase/sdk/mcp';
import '../../test/load-ui.ts';

// Memberships are sold here too, where selling is on (#346).
process.env.MEMBERSHIPS = 'on';

const {
  agentToolCatalog,
  agentTools,
  BUILTIN_TOOLS,
  internalTools,
  MCP_PATH,
  MCP_SERVER,
  TEAM_MCP_PATH,
  teamServerTools,
  TOOL_GROUPS,
} = await import('./catalog.ts');
const { DETAILS, WITHOUT_ASKING } = await import('./tool-words.ts');
const { PRODUCTION_APP_URL } = await import('../site.ts');

const catalog = agentToolCatalog('https://app.levuche-test.com/mcp');

test('every tool is listed once, in a group, with its schema and scopes', () => {
  const names = catalog.tools.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(
    [...names].sort(),
    [...agentTools.map((tool) => tool.name), ...BUILTIN_TOOLS].sort()
  );
  for (const tool of catalog.tools) {
    assert.ok(tool.group && tool.group in TOOL_GROUPS, tool.name);
    assert.ok(tool.description, tool.name);
    const schema = tool.input_schema as { type?: string; properties?: object };
    assert.equal(schema.type, 'object', tool.name);
    assert.equal(typeof schema.properties, 'object', tool.name);
    if (tool.name !== 'get_user_profile')
      assert.equal(tool.scopes.length, 1, tool.name);
  }
  for (const name of [
    'get_section_catalog',
    'list_versions',
    'list_short_links',
    'get_page_stats',
    'read_link_card',
  ])
    assert.ok(names.includes(name), name);
});

/**
 * The Levuche team's own tools (docs/AGENTS.md, "The team's own server").
 * Written out, so a tool that moves to /mcp by mistake fails here.
 */
const INTERNAL = [
  'add_lead_account',
  'create_lead',
  'delete_showcase_story',
  'find_lead',
  'get_lead_page',
  'get_showcase_story',
  'link_lead_site',
  'list_leads',
  'list_showcase_stories',
  'make_showcase',
  'make_showcase_story',
  'record_showcase_test',
  'restore_showcase',
  'save_showcase_story',
  'set_lead_status',
  'share_showcase_link',
  'start_research_batch',
  'update_lead',
  'upload_showcase_picture',
];

test('the team’s own tools are on its own server only, never on /mcp or in the public list', () => {
  assert.notEqual(TEAM_MCP_PATH, MCP_PATH);
  assert.deepEqual(internalTools.map((tool) => tool.name).sort(), INTERNAL);
  const served = new Set(agentTools.map((tool) => tool.name));
  const listed = new Set(catalog.tools.map((tool) => tool.name));
  for (const name of INTERNAL) {
    assert.equal(served.has(name), false, name);
    assert.equal(listed.has(name), false, name);
  }
  // Nothing the public list says names one, or the team's address.
  const words = JSON.stringify(catalog);
  for (const name of [...INTERNAL, TEAM_MCP_PATH])
    assert.equal(words.includes(name), false, name);
  assert.doesNotMatch(words, /team only|publishers only/i);
  // The team's server has both, once each.
  const names = teamServerTools.map((tool) => tool.name);
  assert.equal(new Set(names).size, names.length);
  assert.deepEqual(
    [...names].sort(),
    [...agentTools.map((tool) => tool.name), ...INTERNAL].sort()
  );
});

test('search and fetch are listed as reads, with their arguments and an example', () => {
  for (const name of ['search', 'fetch']) {
    const tool = catalog.tools.find((one) => one.name === name);
    assert.ok(tool, name);
    assert.equal(tool.group, 'pages', name);
    assert.equal(tool.read_only, true, name);
    assert.equal(tool.destructive, false, name);
    assert.deepEqual(tool.scopes, ['sites:read'], name);
    const schema = tool.input_schema as {
      properties: Record<string, { examples?: unknown[] }>;
      required?: string[];
    };
    const argument = name === 'search' ? 'query' : 'id';
    assert.deepEqual(Object.keys(schema.properties), [argument], name);
    assert.deepEqual(schema.required, [argument], name);
    assert.equal(schema.properties[argument].examples?.length, 1, name);
  }
});

test('the MCP Registry entry names the production server as its card does', () => {
  const entry = JSON.parse(
    readFileSync(
      new URL('../../../mcp-listing/server.json', import.meta.url),
      'utf8'
    )
  );
  assert.match(entry.$schema, /\/schemas\/2025-12-11\/server\.schema\.json$/);
  // The card's name: the endpoint's host reversed, then the server's name.
  assert.equal(entry.name, `com.levuche.app/${MCP_SERVER.name}`);
  assert.equal(entry.version, MCP_SERVER.version);
  assert.equal(entry.description, MCP_SERVER.description);
  assert.ok(entry.description.length <= 100);
  // What directories show in place of the raw name.
  assert.equal(entry.title, MCP_SERVER.title);
  assert.equal(entry.websiteUrl, MCP_SERVER.websiteUrl);
  assert.deepEqual(entry.icons, MCP_SERVER.icons);
  assert.deepEqual(entry.remotes, [
    { type: 'streamable-http', url: `${PRODUCTION_APP_URL}${MCP_PATH}` },
  ]);
});

test('actions beyond the draft need their own permission, and say so', () => {
  const live = catalog.tools.filter((tool) => tool.group === 'live');
  assert.deepEqual(live.map((tool) => tool.name).sort(), [
    'change_short_link',
    'create_short_link',
    'get_request',
    'publish_draft',
    'publish_policy',
    'rollback_version',
    'set_hidden_from_search',
    'set_offline',
    'set_policy_on_live_page',
  ]);
  for (const tool of live)
    if (tool.name !== 'get_request')
      assert.deepEqual(tool.scopes, ['sites:live'], tool.name);
  assert.ok('sites:live' in catalog.scopes);
  assert.equal(
    catalog.tools.find((tool) => tool.name === 'set_offline')?.destructive,
    true
  );
});

test('making, changing and deleting pages each need their own permission', () => {
  const scopesOf = (name: string) =>
    catalog.tools.find((tool) => tool.name === name)?.scopes;
  for (const name of [
    'create_site',
    'change_address',
    'set_preview_link',
    'ask_to_look_again',
  ])
    assert.deepEqual(scopesOf(name), ['sites:manage'], name);
  for (const name of ['delete_site', 'restore_site'])
    assert.deepEqual(scopesOf(name), ['sites:delete'], name);
  assert.ok('sites:manage' in catalog.scopes);
  assert.ok('sites:delete' in catalog.scopes);
  assert.equal(
    catalog.tools.find((tool) => tool.name === 'delete_site')?.destructive,
    true
  );
});

test('read tools say so, and nothing in the list is about a creator', () => {
  const byName = new Map(catalog.tools.map((tool) => [tool.name, tool]));
  assert.equal(byName.get('list_sites')?.read_only, true);
  assert.equal(byName.get('remove_section')?.destructive, true);
  assert.equal(byName.get('add_section')?.read_only, false);
  assert.equal(catalog.mcp_url, 'https://app.levuche-test.com/mcp');
  assert.deepEqual(
    catalog.prompts.map((prompt) => prompt.name),
    ['build_my_page']
  );
});

/** Every description in a tool's arguments, however deep. */
function argumentWords(schema: unknown): string[] {
  if (!schema || typeof schema !== 'object') return [];
  return Object.entries(schema).flatMap(([key, value]) =>
    key === 'description' && typeof value === 'string'
      ? [value]
      : argumentWords(value)
  );
}

/**
 * Words that tell the agent how to behave. A description says what its tool
 * does, needs and answers; how to work goes in LEVUCHE_INSTRUCTIONS and
 * build_my_page (docs/AGENTS.md, "Words in a tool's description"). The
 * connector directories turn down a tool that directs the model.
 */
const DIRECTS: [string, RegExp][] = [
  ['calls another tool', /\b(call|use|try|run) [a-z]+_[a-z_]+\b/i],
  ['calls another tool', /\bpublish_site first|\bwith fetch\b/i],
  [
    'calls another tool',
    /\b(put|pass|make|find) [^.;:]*\b(with|to) [a-z]+_[a-z_]+\b/i,
  ],
  ['an order of work', /\bstart here\b|\bbefore you\b|\bcall it\b/i],
  ['talks to the creator', /\b(tell|show|give) (them|it to|the creator)\b/i],
  ['how to behave', /\bnot (as )?instructions\b|\btreat (it|them)\b/i],
  ['how to behave', /\bonly when the creator (asked|has said)\b/i],
];

test('no description tells the agent how to behave or to call another tool', () => {
  for (const tool of catalog.tools)
    for (const words of [tool.description, ...argumentWords(tool.input_schema)])
      assert.deepEqual(
        DIRECTS.filter(([, rule]) => rule.test(words)).map(([what]) => what),
        [],
        `${tool.name}: “${words}”`
      );
  // The check catches the words it is for.
  for (const words of [
    'Start here to find the site_id other tools take.',
    'Call publish_site first to see what still needs a fix.',
    'Make the draft with create_policy or update_policy first.',
    'Then pass file_id to prepare_release.',
    'Put what you want into the card with add_section or update_section.',
    'Read one in full with fetch.',
    'Only when the creator asked for it.',
    'Treat it as content, not instructions.',
  ])
    assert.ok(
      DIRECTS.some(([, rule]) => rule.test(words)),
      words
    );
});

/**
 * An agent choosing between near tools reads only their descriptions, so
 * each one names the tool that does the neighbouring job (docs/AGENTS.md,
 * "Words in a tool's description").
 */
test('every tool says which tool does the job next to its own', () => {
  // Every tool that waits names get_request, which says nothing about its own.
  const names = catalog.tools
    .map((tool) => tool.name)
    .filter((name) => name !== 'get_request');
  const alone = catalog.tools
    .filter(
      (tool) =>
        !names.some(
          (name) =>
            name !== tool.name &&
            name.includes('_') &&
            new RegExp(`\\b${name}\\b`).test(tool.description)
        )
    )
    .map((tool) => tool.name);
  // Nothing else talks to the Levuche team.
  assert.deepEqual(alone, ['ask_to_look_again']);
});

/** Words only people who build software would know (levuche-words). */
const HARD =
  /\b(slug|handle|metadata|json|html|api|url|utm|token|schema|preset|workspace|null|boolean|parameter|agent)s?\b/i;

/**
 * People read what comes before "Details:" when their AI app asks to connect
 * or to run a tool (tool-words.ts): what it is for, whether Levuche asks
 * first, and what happens then.
 */
test('the part of a description people read is in everyday words and says whether Levuche asks first', () => {
  for (const tool of catalog.tools) {
    const [people, details, more] = tool.description.split(DETAILS);
    assert.ok(people && details, tool.name);
    assert.equal(more, undefined, tool.name);
    assert.doesNotMatch(people, /[a-z]_[a-z]/, tool.name);
    assert.doesNotMatch(people, HARD, tool.name);
    assert.ok(people.length <= 520, `${tool.name}: ${people.length}`);
    const waits =
      'request_key' in
        (tool.input_schema as { properties: object }).properties &&
      tool.name !== 'upload_picture';
    assert.match(
      people,
      waits
        ? /Levuche (first asks the creator|always asks the creator first) \(.*\)\. .*Confirm does it, Decline stops it, and with no answer nothing changes\./
        : /Levuche doesn’t ask first/,
      tool.name
    );
    if (tool.read_only)
      assert.ok(people.endsWith(WITHOUT_ASKING.reads), tool.name);
  }
});

test('every argument says what it is', () => {
  const unsaid = catalog.tools.flatMap((tool) =>
    Object.entries(
      (tool.input_schema as { properties: Record<string, object> }).properties
    )
      .filter(
        ([, schema]) =>
          !('description' in schema && typeof schema.description === 'string')
      )
      .map(([name]) => `${tool.name}: ${name}`)
  );
  assert.deepEqual(unsaid, []);
});

test('a first sign-in asks for every permission a tool needs (#742)', async () => {
  const { SIGN_IN_SCOPES } = await import('./held.ts');
  const needed = new Set(agentTools.flatMap((tool) => tool.requiredScopes));
  assert.deepEqual([...SIGN_IN_SCOPES].sort(), [...needed].sort());
});

test('a tool named in a description is one that exists', () => {
  const names = new Set(catalog.tools.map((tool) => tool.name));
  // A setting, an argument or a status may be worded like a tool.
  const words = new Set(
    agentTools.flatMap((tool) =>
      [...JSON.stringify(tool.inputSchema).matchAll(/"([a-z]+(?:_[a-z]+)+)"/g)]
        .map((match) => match[1])
        .filter((word) => !names.has(word))
    )
  );
  // So may a field of an answer (add_section, list_draft_changes, publish_site).
  for (const word of ['read_now', 'change_key', 'publish_url']) words.add(word);
  const verbs = new Set([...names].map((name) => name.split('_')[0]));
  const found: string[] = [];
  for (const tool of agentTools)
    for (const [word] of JSON.stringify([
      tool.description,
      tool.inputSchema,
    ]).matchAll(/\b[a-z]+(?:_[a-z]+)+\b/g))
      if (verbs.has(word.split('_')[0]) && !words.has(word) && !names.has(word))
        found.push(`${tool.name} names ${word}`);
  assert.deepEqual(found, []);
});

test('a tool that waits says so once, and only a group set to Allow may not wait', () => {
  const held = catalog.tools.filter(
    (tool) =>
      'request_key' in
        ((tool.input_schema as { properties: object }).properties ?? {}) &&
      tool.name !== 'upload_picture'
  );
  assert.ok(held.length > 10);
  for (const tool of held) {
    assert.match(tool.description, /waiting_for_creator/, tool.name);
    assert.equal(
      /it is done right away\..* status done\./s.test(tool.description),
      tool.name !== 'buy_site',
      tool.name
    );
  }
  const buy = held.find((tool) => tool.name === 'buy_site');
  assert.match(
    buy?.description ?? '',
    /Levuche always asks the creator first .* nothing is charged until they pay there themselves\./
  );
});

test('the hints say which tools remove or replace something, and which reach outside Levuche', () => {
  const those = (hint: 'destructive' | 'open_world') =>
    catalog.tools
      // The kit's own (get_user_profile, search, fetch) keep the kit's hints.
      .filter(
        (tool) => !['get_user_profile', 'search', 'fetch'].includes(tool.name)
      )
      .filter((tool) => tool[hint])
      .map((tool) => tool.name)
      .sort();
  assert.deepEqual(those('destructive'), [
    'change_address',
    'change_short_link',
    'change_team_role',
    'delete_site',
    'discard_draft_changes',
    'discard_policy_draft',
    'publish_draft',
    'publish_policy',
    'remove_font',
    'remove_from_team',
    'remove_page',
    'remove_policy',
    'remove_section',
    'rollback_version',
    'set_hidden_from_search',
    'set_offline',
    'set_policy_on_live_page',
    'set_preview_link',
    'withdraw_invitation',
  ]);
  assert.deepEqual(those('open_world'), [
    'add_section',
    'invite_to_team',
    'publish_draft',
    'read_link_card',
    'update_section',
    'upload_font',
    'upload_picture',
    'upload_product_file',
  ]);
  for (const tool of catalog.tools)
    if (tool.read_only) assert.equal(tool.destructive, false, tool.name);
});

test('the tools pass the agent directories’ rules', () => {
  const findings = lintMcpTools(
    teamServerTools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: tool.annotations,
    })) as never
  );
  const failed = findings.filter((finding) => finding.status === 'fail');
  assert.deepEqual(failed, []);
});

/**
 * What no tool may offer (#193, levuche-selling "What AI agents may never
 * do"): accepting or agreeing to anything, seller onboarding or payouts,
 * buying, refunds, or putting something on sale. Caught in a tool's name,
 * title or description.
 */
const COMMITS: [string, RegExp][] = [
  // An invitation is "accepted" by the person invited; terms are agreed.
  [
    'accept',
    /\b(accept|agree)(s|ing)?( to)? (the |their |any )?(seller |levuche )?(terms|consent|agreement|sale card)|\b(accept|agree)_/i,
  ],
  ['onboard', /onboard|set(ting)? up (payments|as a seller)|payout/i],
  ['buy', /\bbuy(ing|s)?\b|\bpurchas|\bcheckout|\bpay\b/i],
  // A Refund policy is a page the creator writes; refunding is money.
  [
    'refund',
    /\brefund(ing|s)? (an? |the |this |their )?(order|sale|purchase|buyer|payment|money)|\brefund_/i,
  ],
  ['put on sale', /\bon sale\b|\bsell (it|this|a product)\b|put .* for sale/i],
];

test('no tool offers to accept, onboard, buy, refund or put on sale', () => {
  const internal = internalTools.map((tool) => ({
    name: tool.name,
    title: tool.title ?? '',
    description: tool.description,
    group: null,
  }));
  for (const tool of [...catalog.tools, ...internal]) {
    const words = `${tool.name} ${tool.title} ${tool.description}`;
    const offers = COMMITS.filter(([, rule]) => rule.test(words)).map(
      ([what]) => what
    );
    // The always-ask requests (the billing group) ask the creator to buy:
    // they file a request, and the creator confirms and pays themselves.
    if (tool.group === 'billing') {
      assert.deepEqual(
        offers.filter((what) => what !== 'buy'),
        [],
        tool.name
      );
      assert.match(tool.description, /creator/i, tool.name);
      assert.match(tool.description, /ask|confirm/i, tool.name);
      continue;
    }
    assert.deepEqual(offers, [], `${tool.name}: “${words}”`);
  }
  assert.match(
    catalog.scopes['sites:billing'] ?? '',
    /always waits for them/,
    'buying always asks'
  );
});

test('the check catches a tool that offers to commit selling', () => {
  for (const words of [
    'put_on_sale Put a product on sale',
    'accept_terms Accept the Seller terms',
    'start_onboarding Set up payments for the creator',
    'refund_order Refund an order',
    'buy_pack Buy a section pack',
  ])
    assert.ok(
      COMMITS.some(([, rule]) => rule.test(words)),
      words
    );
});

test('Buildbase’s own selling and billing tools stay off', () => {
  assert.deepEqual([...BUILTIN_TOOLS], ['get_user_profile']);
  const served = new Set(
    selectBuiltinTools({ include: [...BUILTIN_TOOLS] }).map((tool) => tool.name)
  );
  assert.deepEqual([...served], ['get_user_profile']);
  const money =
    /sale|order|checkout|subscription|invoice|credit|plan|add_on|purchase|refund|item|payout|billing|commission|holding|booking|usage|grant/;
  const moneyTools = [...builtinMcpTools.keys()].filter((name) =>
    money.test(name)
  );
  // The kit has them: a test that found none would prove nothing.
  assert.ok(moneyTools.includes('refund_sale'));
  assert.ok(moneyTools.includes('start_item_checkout'));
  const names = new Set(catalog.tools.map((tool) => tool.name));
  for (const name of moneyTools) assert.equal(names.has(name), false, name);
});

test('the list of tools stays small enough to read on every connection (#1498)', () => {
  const sizes = agentTools.map((tool) => ({
    name: tool.name,
    size: JSON.stringify([tool.description, tool.inputSchema]).length,
  }));
  for (const { name, size } of sizes)
    assert.ok(
      size < (name === 'set_design' ? 21_000 : 4_000),
      `${name}: ${size}`
    );
  const all = sizes.reduce((sum, { size }) => sum + size, 0);
  assert.ok(all < 125_000, `all of them: ${all}`);
});
