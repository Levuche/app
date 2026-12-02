// Which numbers in the editor are sliders (#178). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { OFFERED_BLOCKS, blockPanel } = await import('./blocks.ts');
const { slides } = await import('./number-slider.ts');

type Field = import('@levuche/ui').SettingField;

/** Every number of every offered section, by its path. */
function numbers(fields: readonly Field[], at: string): [string, Field][] {
  return fields.flatMap((field): [string, Field][] =>
    field.type === 'number'
      ? [[`${at}.${field.name}`, field]]
      : (field.type === 'list' || field.type === 'group') && field.fields
        ? numbers(field.fields, `${at}.${field.name}`)
        : []
  );
}

const all = new Map(
  OFFERED_BLOCKS.flatMap((type) => {
    const info = blockPanel(type)!;
    return numbers([...info.settings, ...info.look], type);
  })
);

test('ranged numbers are sliders', () => {
  for (const path of [
    'creator-header.avatarSize',
    'creator-header.wordRingSpeed',
  ]) {
    assert.ok(all.has(path), path);
    assert.equal(slides(all.get(path)!), true, path);
  }
});

test('open-ended numbers and places stay boxes', () => {
  const boxes = [...all].filter(([, field]) => !slides(field));
  const names = boxes.map(([path]) => path.split('.').pop());
  assert.ok(names.includes('lat'));
  assert.ok(names.includes('lng'));
  for (const [path, field] of boxes) {
    if (field.type !== 'number') continue;
    if (field.name === 'lat' || field.name === 'lng') continue;
    assert.ok(field.min === undefined || field.max === undefined, path);
  }
});
