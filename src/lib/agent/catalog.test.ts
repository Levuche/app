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
  MCP_PATH,
  MCP_SERVER,
  TOOL_GROUPS,
} = await import('./catalog.ts');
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

test('the tools pass the agent directories’ rules', () => {
  const findings = lintMcpTools(
    agentTools.map((tool) => ({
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
  for (const tool of catalog.tools) {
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
