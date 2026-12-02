// The public tool list (catalog.ts, GET /api/agent/tools): every tool the
// server serves is in it once, in a group, with its arguments and the
// permission it needs, and the directories' rules pass. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lintMcpTools } from '@buildbase/sdk/mcp';
import '../../test/load-ui.ts';

const { agentToolCatalog, agentTools, BUILTIN_TOOLS, TOOL_GROUPS } =
  await import('./catalog.ts');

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
    'read_link_card',
  ])
    assert.ok(names.includes(name), name);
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
