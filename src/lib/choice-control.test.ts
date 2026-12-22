// How each single choice in the editor is drawn (#176). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { OFFERED_BLOCKS, blockPanel } = await import('./blocks.ts');
const { choiceControl } = await import('./choice-control.ts');

type Field = import('@levuche/ui').SettingField;
type Choice = Extract<Field, { type: 'choice' }>;

/** Every choice of every offered section, inside lists and groups too. */
function choices(fields: readonly Field[], at: string): [string, Choice][] {
  return fields.flatMap((field): [string, Choice][] =>
    field.type === 'choice'
      ? [[`${at}.${field.name}`, field]]
      : (field.type === 'list' || field.type === 'group') && field.fields
        ? choices(field.fields, `${at}.${field.name}`)
        : []
  );
}

const all = OFFERED_BLOCKS.flatMap((type) => {
  const info = blockPanel(type)!;
  return choices([...info.settings, ...info.look], type);
});

test('every choice gets one of the controls', () => {
  assert.ok(all.length > 50);
  for (const [path, field] of all)
    assert.ok(
      ['segments', 'icons', 'swatches', 'select', 'many'].includes(
        choiceControl(field)
      ),
      path
    );
});

test('the shared look is drawn as buttons, pictures and swatches', () => {
  const look = Object.fromEntries(
    blockPanel('text-block')!.look.map((field) => [
      field.name,
      field.type === 'choice' ? choiceControl(field) : field.type,
    ])
  );
  assert.deepEqual(look, {
    tone: 'swatches',
    size: 'segments',
    radius: 'icons',
    align: 'icons',
    shadow: 'icons',
    surface: 'group',
    tag: 'group',
    overlay: 'text',
    showWhen: 'group',
    space: 'group',
    presence: 'group',
    // The font lists are long, so they keep the browser's list (C11); the
    // editor draws them as the font picker (app#1138).
    font: 'select',
    headingFont: 'select',
    // One group per kind of words in the section (app#1142).
    textStyles: 'group',
    highlightColor: 'colour',
    hideOn: 'many',
    customCss: 'longText',
    // Six ways in, and long words: the browser's list.
    motion: 'select',
    itemEntrance: 'select',
    // Long words under the pointer and on tap: the browser's list (#767).
    hover: 'select',
    cardHover: 'select',
    buttonHover: 'select',
    rowHover: 'select',
    tap: 'select',
    // Catch the eye is a group: its effect and how many times it plays (#785).
    attention: 'group',
    // The section's own background, a clip among them (app#999).
    background: 'group',
  });
});

test('long or many options keep the browser’s list', () => {
  const platform = all.find(([path]) => path === 'social-card.platform')![1];
  assert.equal(choiceControl(platform), 'select');
  const newTab = all.find(([path]) => path === 'link-card.newTab')![1];
  // "Other sites only" is too long for a button in a row.
  assert.equal(choiceControl(newTab), 'select');
  const layout = all.find(([path]) => path === 'creator-header.layout')![1];
  assert.equal(choiceControl(layout), 'segments');
});

test('a few short names are a row of buttons', () => {
  for (const [path, field] of all) {
    if (choiceControl(field) !== 'segments') continue;
    // A count per screen (ui's item layouts) is up to six numbers, which
    // fit a row as well as four words do.
    const numbers = field.options.every((option) => typeof option === 'number');
    assert.ok(field.options.length <= (numbers ? 6 : 4), path);
  }
});

test('ui’s control hints map to the editor’s controls (Levuche/ui#133)', () => {
  const base = {
    name: 'kind',
    label: 'Kind',
    type: 'choice',
    options: ['a', 'b', 'c', 'd', 'e', 'f'],
  } as const;
  const as = (control: string) =>
    choiceControl({ ...base, control } as unknown as Parameters<
      typeof choiceControl
    >[0]);
  assert.equal(as('tiles'), 'icons');
  assert.equal(as('menu'), 'select');
  assert.equal(as('segments'), 'segments');
  assert.equal(as('swatches'), 'swatches');
  assert.equal(as('chips'), 'segments');
  // An unknown hint falls back to the editor's own choice.
  assert.equal(as('dial'), 'select');
});
