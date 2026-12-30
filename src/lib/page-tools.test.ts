import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readToolId,
  TOOL_NAMES,
  type ToolName,
  toolIdProblem,
  TOOLS,
  toolsOn,
  toolsPolicy,
  toolsTag,
} from './page-tools.ts';

const rows = (...on: [string, unknown][]) =>
  JSON.stringify(on.map(([tool, value]) => ({ tool, value })));

test('each tool takes its own example, and nothing around it', () => {
  for (const tool of TOOL_NAMES) {
    const { example } = TOOLS[tool];
    assert.equal(readToolId(tool, `  ${example}\n`), example, tool);
    for (const bad of [
      '',
      `${example}"`,
      `${example}'><script>`,
      `${example}\nalert(1)`,
      `../${example}`,
      `${example}/x`,
      'https://evil.example/x.js',
    ])
      // Nothing, or the ID by itself: never what came with it.
      assert.ok(
        [null, example].includes(readToolId(tool, bad)),
        `${tool}: ${bad}`
      );
  }
});

test('the ID is found in the tool’s own code, and only the ID is kept', () => {
  const code: Record<ToolName, string> = {
    crisp: `window.$crisp=[];window.CRISP_WEBSITE_ID="{id}";(function(){d=document;s=d.createElement("script");})();`,
    'google-analytics': `<script async src="https://www.googletagmanager.com/gtag/js?id={id}"></script><script>gtag('config', '{id}');</script>`,
    plausible: `<script async src="https://plausible.io/js/{id}.js"></script><script>plausible.init()</script>`,
    clarity: `<script>(function(c,l,a,r,i,t,y){t.src="https://www.clarity.ms/tag/"+i;})(window, document, "clarity", "script", "{id}");</script>`,
    'meta-pixel': `<script>fbq('init', '{id}');fbq('track', 'PageView');</script>`,
    'tiktok-pixel': `<script>ttq.load('{id}');ttq.page();</script>`,
    'pinterest-tag': `<script>pintrk('load', '{id}', {em: 'x'});pintrk('page');</script>`,
  };
  for (const tool of TOOL_NAMES)
    assert.equal(
      readToolId(tool, code[tool].replaceAll('{id}', TOOLS[tool].example)),
      TOOLS[tool].example,
      tool
    );
});

test('another Google ID gets its own words', () => {
  assert.match(toolIdProblem('google-analytics', 'GTM-ABC123'), /Tag Manager/);
  assert.match(toolIdProblem('google-analytics', 'UA-1234-1'), /old Google/);
  assert.match(toolIdProblem('google-analytics', 'AW-123456'), /Google Ads/);
  assert.equal(readToolId('google-analytics', 'GTM-ABC123'), null);
});

test('only known tools with a good ID run, in one order', () => {
  const on = toolsOn(
    rows(
      ['meta-pixel', '123456789012345'],
      ['crisp', TOOLS.crisp.example],
      ['google-analytics', 'G-X"><script>'],
      ['made-up', 'x'],
      ['clarity', 5]
    ),
    '[]',
    's1'
  );
  assert.deepEqual(
    on.map(({ tool }) => tool),
    ['crisp', 'meta-pixel']
  );
  assert.deepEqual(toolsOn(null, null, 's1'), []);
  assert.deepEqual(toolsOn('not json', '[]', 's1'), []);
});

test('the team’s stops reach every page, one tool or one page', () => {
  const both = rows(
    ['meta-pixel', '123456789012345'],
    ['clarity', 'ab12cd34ef']
  );
  const left = (stops: string[], site = 's1') =>
    toolsOn(both, JSON.stringify(stops), site).map(({ tool }) => tool);
  assert.deepEqual(left(['all']), []);
  assert.deepEqual(left(['tool:meta-pixel']), ['clarity']);
  assert.deepEqual(left(['site:s1']), []);
  assert.deepEqual(left(['site:s1'], 's2'), ['clarity', 'meta-pixel']);
});

test('the words for visitors name what is on, and nothing else', () => {
  const words = toolsPolicy([
    { tool: 'crisp', value: TOOLS.crisp.example },
    { tool: 'google-analytics', value: 'G-AB12CD34EF' },
  ]);
  assert.match(words, /## Crisp chat/);
  assert.match(words, /## Google Analytics/);
  assert.match(words, /Only after you say yes/);
  assert.doesNotMatch(words, /Meta|TikTok|G-AB12CD34EF/);
  // Every tool says who runs it, what they get and what they keep.
  for (const tool of TOOL_NAMES) {
    const { company, gets, keeps, privacy } = TOOLS[tool];
    assert.ok(company && gets && keeps, tool);
    assert.match(privacy, /^https:\/\//);
    // Two underscores in a line would be read as slanted text.
    for (const line of [gets, keeps])
      assert.ok((line.match(/_/g) ?? []).length < 2, line);
  }
});

test('the tag changes with the tools', () => {
  const one = toolsTag([{ tool: 'clarity', value: 'ab12cd34ef' }]);
  assert.notEqual(one, toolsTag([{ tool: 'clarity', value: 'ab12cd34eg' }]));
  assert.equal(one, toolsTag([{ tool: 'clarity', value: 'ab12cd34ef' }]));
});
