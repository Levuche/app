import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sectionSettingNote } from './setting-notes.ts';

test('the space note shows on a page with the profile beside the rest (#755)', () => {
  const note = sectionSettingNote('space', { frame: 'beside' });
  assert.equal(note?.tone, 'note');
  assert.match(note?.text ?? '', /One column under Design/);
});

test('a one-column page, or another setting, has no note', () => {
  assert.equal(sectionSettingNote('space', { frame: 'column' }), null);
  assert.equal(sectionSettingNote('tone', { frame: 'beside' }), null);
  assert.equal(sectionSettingNote('links.0.space', { frame: 'beside' }), null);
});

test('a blank shadow, card or button style follows the page’s look for every section (#770)', () => {
  const page = { frame: 'column', sectionDefaults: { shadow: 'md' } } as const;
  assert.match(
    sectionSettingNote('shadow', page)?.text ?? '',
    /Design, Every section/
  );
  // Its own value, or a page that doesn't set one, has no note.
  assert.equal(
    sectionSettingNote('shadow', { ...page, values: { shadow: 'sm' } }),
    null
  );
  assert.equal(sectionSettingNote('surface', page), null);
  assert.equal(sectionSettingNote('shadow', { frame: 'column' }), null);
});

test('a badge’s unset parts follow the page’s badge style (#770)', () => {
  const page = {
    frame: 'column',
    sectionDefaults: { badge: { tilt: -3 } },
  } as const;
  assert.equal(sectionSettingNote('tag', page), null);
  assert.match(
    sectionSettingNote('tag', { ...page, values: { tag: { text: 'New' } } })
      ?.text ?? '',
    /Badge style/
  );
});

test('a style warning shows under its group (#753)', () => {
  const warnings = [{ setting: 'buttonStyle', message: 'Too close.' }];
  assert.deepEqual(
    sectionSettingNote('buttonStyle', { frame: 'column', warnings }),
    { tone: 'warning', text: 'Too close.' }
  );
  assert.equal(
    sectionSettingNote('links.0.buttonStyle', { frame: 'column', warnings }),
    null
  );
});

test('Catch the eye says when it moved here from another section (#785)', () => {
  const attentionMoved = 'It’s now off the section that had it.';
  assert.deepEqual(
    sectionSettingNote('attention', { frame: 'column', attentionMoved }),
    { tone: 'note', text: attentionMoved }
  );
  assert.equal(sectionSettingNote('attention', { frame: 'column' }), null);
  assert.equal(
    sectionSettingNote('tone', { frame: 'column', attentionMoved }),
    null
  );
});
