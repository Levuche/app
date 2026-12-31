// Every language says everything the first steps show, and the same things.
// Run with `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import '../../test/load-ui.ts';
import { bn } from './bn.ts';
import { gu } from './gu.ts';
import { hi } from './hi.ts';
import { mr } from './mr.ts';
import { sayProblem } from './problems.ts';
import {
  APP_LANGUAGES,
  appLanguage,
  fillIn,
  partsOf,
  sayAtStart,
  sayFrom,
  sayPrice,
} from './say.ts';
import { START } from './start.ts';
import { ta } from './ta.ts';

const { blockPanel } = await import('../blocks.ts');
const { PANEL_LABELS, splitByPanel } = await import('../setting-panels.ts');
const { findSections, shownGroups } = await import('../section-menu.ts');
const { sayFields } = await import('./fields.ts');
const { CANCEL_LINE } = await import('../cancel.ts');
const { PRICE_REMINDER_WORDS, PRIVACY_REMINDER_WORDS } =
  await import('../legal.ts');
const { GUEST_NAME, GUEST_WORDS } = await import('../guest.ts');
const { EMAIL_STEP_WORDS, upgradeRefusalLine } =
  await import('../guest-upgrade.ts');
const { SITE_STATUS } = await import('../site-status.ts');

const PACKS = { hi, gu, mr, bn, ta };

/** The sections levuche.com/india puts on a page someone keeps. */
const KEPT =
  'creator-header featured-link link-list social-icons image-grid tile-gallery text-block stats-row faq-list map-card timeline event-list collection newsletter-band video-tile audio-player booking-card action-card before-after'.split(
    ' '
  );

/** The words written in the code as `say('…')`. */
function saidInCode(): string[] {
  const src = fileURLToPath(new URL('../../', import.meta.url));
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
    (file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$|app-words\//.test(file)
  );
  const found: string[] = [];
  /** The strings a value can be: both sides of `a ? 'b' : 'c'`. */
  const strings = (node: ts.Node): string[] =>
    ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)
      ? [node.text]
      : ts.isConditionalExpression(node)
        ? [...strings(node.whenTrue), ...strings(node.whenFalse)]
        : ts.isParenthesizedExpression(node)
          ? strings(node.expression)
          : ts.isBinaryExpression(node) &&
              node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
            ? strings(node.right)
            : [];
  for (const file of files) {
    const text = readFileSync(path.join(src, file), 'utf8');
    // Other files have a `say` of their own.
    if (!/app-words/.test(text)) continue;
    const walk = (node: ts.Node) => {
      if (
        ts.isCallExpression(node) &&
        node.arguments.length > 0 &&
        ((ts.isIdentifier(node.expression) && node.expression.text === 'say') ||
          (ts.isCallExpression(node.expression) &&
            ts.isIdentifier(node.expression.expression) &&
            node.expression.expression.text === 'sayFrom'))
      )
        found.push(...strings(node.arguments[0]));
      ts.forEachChild(node, walk);
    };
    walk(
      ts.createSourceFile(
        file,
        text,
        ts.ScriptTarget.ES2022,
        true,
        ts.ScriptKind.TSX
      )
    );
  }
  return found.filter(Boolean);
}

/** The names on the Content tab of the sections a kept page has. */
function settingNames(): string[] {
  const names: string[] = [];
  // sayFields asks for every word it draws, so it says which there are.
  const labels = (text: string) => {
    names.push(text);
    return text;
  };
  for (const type of KEPT) {
    const panel = blockPanel(type);
    assert.ok(panel, `${type} is still a section`);
    for (const tab of splitByPanel(panel.settings, panel.look))
      if (tab.panel === 'content') sayFields(withoutHelp(tab.settings), labels);
  }
  return names;
}
type Fields = Parameters<typeof sayFields>[0];
/** Without the lines behind a "?": a pack may leave those in English. */
const withoutHelp = (fields: Fields): Fields =>
  fields.map((field) => {
    const { help, ...rest } = field as Fields[number] & { fields?: Fields };
    void help;
    return {
      ...rest,
      // A list's or a group's line always shows, so it's said too.
      ...(help && (field.type === 'list' || field.type === 'group')
        ? { help }
        : {}),
      ...(rest.fields ? { fields: withoutHelp(rest.fields) } : {}),
    } as Fields[number];
  });

/** Words kept in lists of their own, which the code hands to `say`. */
const LISTED = [
  ...findSections('').flatMap(({ label, hint }) => [label, hint]),
  ...shownGroups().map(({ label }) => label),
  ...Object.values(PANEL_LABELS),
  CANCEL_LINE,
  ...Object.values(PRICE_REMINDER_WORDS),
  ...Object.values(PRIVACY_REMINDER_WORDS),
  '{price}, paid once',
  // What a section still needs (problems.ts).
  ...['Fill in: {what}', 'Finish or remove what’s unfinished.'],
  'A picture address has to start with https://.',
  '“{link}” isn’t a full link. Start it with https://.',
  '“{link}” looks like a phone number. Use {address}.',
  '“{link}” looks like an email address. Use {address}.',
  GUEST_NAME,
  GUEST_WORDS.banner.title,
  GUEST_WORDS.banner.body,
  GUEST_WORDS.noPage,
  GUEST_WORDS.save,
  ...Object.values(EMAIL_STEP_WORDS),
  ...[
    { unreachable: true as const },
    ...[
      'email_unavailable',
      'disposable_email',
      'cooldown',
      'invalid_code',
      'code_expired',
      'other',
    ].map((code) => ({ code })),
  ].map((refusal) => upgradeRefusalLine(refusal)),
  ...Object.values(SITE_STATUS).map(({ label }) => label),
  ...['Home', 'Page', 'Stats', 'Answers', 'Sales', 'Courses', 'Settings'],
  ...['Phone', 'Tablet', 'Computer', 'Small', 'Wide', 'Tall', 'Large'],
  ...['Add a section below', 'Edit', 'Remove', 'Size'],
  ...['Drag to move on the page', 'Drag to resize'],
  ...['Publish', 'Update your page', 'Edit your page', 'Sections', 'Design'],
  ...['From an example', 'Broken link', 'All', 'Terms', 'Privacy', 'Profile'],
];
export const needed = () => [
  ...new Set([...saidInCode(), ...settingNames(), ...LISTED]),
];

if (process.env.LIST_WORDS)
  console.log(
    needed()
      .map((one) => JSON.stringify(one))
      .join('\n')
  );

for (const [language, pack] of Object.entries(PACKS)) {
  test(`${language} has every word the first steps show`, () => {
    const missing = needed().filter((words) => !Object.hasOwn(pack, words));
    assert.deepEqual(missing, []);
  });

  test(`${language} keeps each {part} of what it says`, () => {
    const marks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
    for (const [english, said] of Object.entries(pack)) {
      assert.ok(said.trim(), english);
      // A person's own name may be all a sentence needs.
      assert.deepEqual(marks(said), marks(english), english);
      assert.doesNotMatch(said, /[–—]/, english);
    }
  });
}

test('every language says the same things', () => {
  for (const [language, pack] of Object.entries(PACKS))
    assert.deepEqual(
      Object.keys(pack).sort(),
      Object.keys(hi).sort(),
      language
    );
});

test('the first screen is in every language', () => {
  for (const language of Object.keys(APP_LANGUAGES))
    if (language !== 'en') assert.ok(Object.hasOwn(START, language), language);
  assert.equal(sayAtStart('hi')('Start my page'), 'मेरा पेज शुरू करें');
  assert.equal(sayAtStart('en')('Start my page'), 'Start my page');
  assert.equal(sayAtStart(null)('Start my page'), 'Start my page');
});

test('words with no translation are said in English, never left blank', () => {
  const say = sayFrom({ Save: 'रखें' });
  assert.equal(say('Save'), 'रखें');
  assert.equal(say('Not in the pack'), 'Not in the pack');
  assert.equal(say('constructor'), 'constructor');
  assert.equal(
    sayFrom(null)('Move {name} up', { name: 'Links' }),
    'Move Links up'
  );
});

test('a value fills its own mark and nothing else', () => {
  assert.equal(fillIn('{a} and {b}', { a: '{b}' }), '{b} and {b}');
  assert.deepEqual(partsOf('Our {privacy} says'), [
    { text: 'Our ', slot: false },
    { text: 'privacy', slot: true },
    { text: ' says', slot: false },
  ]);
});

test('only our own languages are taken from an address or a cookie', () => {
  assert.equal(appLanguage('hi'), 'hi');
  for (const other of ['fr', 'toString', '', null, undefined, ['hi']])
    assert.equal(appLanguage(other), null);
});

test('settings keep their names and choices for saving', () => {
  const settings = blockPanel('link-list')!.settings;
  const said = sayFields(settings, sayFrom(hi));
  assert.deepEqual(
    said.map(({ name, type }) => [name, type]),
    settings.map(({ name, type }) => [name, type])
  );
});

test('what a section still needs is said in the language, or as it was written', () => {
  const say = sayFrom(hi);
  assert.equal(sayProblem('Fill in link.', say), 'यह भरिए: लिंक');
  assert.equal(
    sayProblem('Finish or remove 2 unfinished links.', say),
    'जो अधूरा है उसे पूरा कीजिए या हटाइए।'
  );
  assert.match(
    sayProblem('“wa.me” isn’t a full link. Start it with https://.', say),
    /^“wa\.me”.*https:/
  );
  for (const one of [
    'Fill in link.',
    'Finish or remove the unfinished link.',
    '“9 8 7” looks like a phone number. Use tel:987.',
    'Something else is wrong.',
  ])
    assert.equal(sayProblem(one, sayFrom(null)), one);
  assert.equal(sayProblem('Something else.', say), 'Something else.');
});

test('a price paid once says so in the language', () => {
  assert.equal(sayPrice('₹900, paid once', sayFrom(hi)), '₹900, एक बार');
  assert.equal(sayPrice('₹900, paid once', sayFrom(null)), '₹900, paid once');
  assert.equal(sayPrice('₹100 a year', sayFrom(gu)), '₹100 a year');
});
