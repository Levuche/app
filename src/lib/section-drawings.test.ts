import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { DRAWING_HEIGHT, DRAWING_WIDTH, SECTION_DRAWINGS, sectionDrawing } =
  await import('./section-drawings.ts');
const { findSections, PAID_PACKS } = await import('./section-menu.ts');

/** Every section "Add a section" can list, the selling and pack ones too. */
const listed = findSections('', undefined, {
  selling: true,
  packs: PAID_PACKS,
}).map((choice) => choice.type as string);

test('every section in Add a section has its own drawing', () => {
  assert.ok(listed.length >= 60);
  const missing = listed.filter((type) => sectionDrawing(type) === null);
  assert.deepEqual(
    missing,
    [],
    'draw each new section in src/lib/section-drawings.ts'
  );
});

test('no drawing is kept for a section the panel no longer lists', () => {
  const gone = Object.keys(SECTION_DRAWINGS).filter(
    (type) => !listed.includes(type)
  );
  assert.deepEqual(gone, []);
});

test('no two sections share a drawing', () => {
  const seen = new Map<string, string>();
  for (const [type, marks] of Object.entries(SECTION_DRAWINGS)) {
    const drawn = JSON.stringify(marks);
    assert.equal(
      seen.get(drawn),
      undefined,
      `${type} is drawn the same as ${seen.get(drawn)}`
    );
    seen.set(drawn, type);
  }
});

test('each drawing is a few marks that stay on its board', () => {
  for (const [type, marks] of Object.entries(SECTION_DRAWINGS)) {
    assert.ok(marks.length >= 2, `${type} needs more than one mark`);
    assert.ok(marks.length <= 60, `${type} is too busy for a small tile`);
    // Something in it is drawn in full strength, not all of it faint.
    assert.ok(
      marks.some((mark) => !('tone' in mark) || mark.tone === 'ink'),
      `${type} is all soft marks`
    );
    for (const mark of marks) {
      const where = `${type}: ${JSON.stringify(mark)}`;
      if (mark.is === 'bar' || mark.is === 'box') {
        assert.ok(mark.w > 0 && mark.h > 0, where);
        assert.ok(mark.x >= 0 && mark.x + mark.w <= DRAWING_WIDTH, where);
        assert.ok(mark.y >= 0 && mark.y + mark.h <= DRAWING_HEIGHT, where);
      } else if (mark.is === 'dot' || mark.is === 'ring') {
        assert.ok(mark.r > 0, where);
        assert.ok(mark.x - mark.r >= 0, where);
        assert.ok(mark.x + mark.r <= DRAWING_WIDTH, where);
        assert.ok(mark.y - mark.r >= 0, where);
        assert.ok(mark.y + mark.r <= DRAWING_HEIGHT, where);
      } else {
        // A path of plain commands and numbers, starting on the board.
        assert.match(mark.d, /^M[\d\s.,MLHVCSQTAZmlhvcsqtaz-]+$/, where);
        const [x, y] = mark.d.match(/-?\d*\.?\d+/g)!.map(Number);
        assert.ok(x >= 0 && x <= DRAWING_WIDTH, where);
        assert.ok(y >= 0 && y <= DRAWING_HEIGHT, where);
      }
    }
  }
});

test('a type with no drawing gives none', () => {
  assert.equal(sectionDrawing('no-such-section'), null);
  assert.equal(sectionDrawing('toString'), null);
});
