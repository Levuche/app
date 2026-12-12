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
