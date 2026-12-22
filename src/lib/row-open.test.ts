import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clickOpensRow, ROW_CONTROLS } from './row-open.ts';

/** A click target inside (or not inside) one of the row's own controls. */
function target(inside: string | null) {
  return {
    closest(selector: string) {
      assert.equal(selector, ROW_CONTROLS);
      return inside && selector.split(', ').includes(inside) ? {} : null;
    },
  };
}

test('a click on a plain cell opens the row (#1065)', () => {
  assert.equal(clickOpensRow({ target: target(null) }), true);
  assert.equal(
    clickOpensRow({ target: target(null), selection: '', button: 0 }),
    true
  );
});

test("a control of the row's own keeps its own job", () => {
  for (const control of [
    'a',
    'button',
    'input',
    'select',
    'textarea',
    'label',
    'summary',
    '[role="button"]',
    '[role="checkbox"]',
    '[data-row-own]',
  ]) {
    assert.equal(clickOpensRow({ target: target(control) }), false, control);
  }
});

test('the end of a text selection is not a click on the row', () => {
  assert.equal(
    clickOpensRow({ target: target(null), selection: 'buyer@example.com' }),
    false
  );
  // Only white space selected (a stray double click) still opens.
  assert.equal(clickOpensRow({ target: target(null), selection: '  ' }), true);
});

test('only the main mouse button opens, and only an unhandled click', () => {
  assert.equal(clickOpensRow({ target: target(null), button: 1 }), false);
  assert.equal(clickOpensRow({ target: target(null), button: 2 }), false);
  assert.equal(clickOpensRow({ target: target(null), handled: true }), false);
  assert.equal(clickOpensRow({ target: null }), false);
});
