// Pictures on the pages the app draws itself (a showcase, the private
// preview link) get the same width, height and srcset as on a live page
// (#1202). Every section the editor offers is drawn with each picture
// setting holding an upload. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const ui = await import('@levuche/ui');
const { createElement } = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { OFFERED_BLOCKS, blockPanel, readyProps } = await import('./blocks.ts');
const { ADDRESS_ONLY, pagePictureIds, sizedProps, uploadedId } =
  await import('./sized-pictures.ts');
const { pictureSrcSet } = await import('./picture-sizes.ts');
const { appUrl } = await import('./site.ts');

type Field = import('@levuche/ui').SettingField;

let next = 0;
/** A new uploaded picture's address. */
const upload = () =>
  `${appUrl}/files/00000000-0000-4000-8000-${String(++next).padStart(12, '0')}`;

/** Every setting filled in, each picture an upload. */
function filled(fields: readonly Field[], n = 0): Record<string, unknown> {
  return Object.fromEntries(
    fields.map((field) => {
      switch (field.type) {
        case 'picture':
          return [field.name, upload()];
        case 'text':
        case 'longText':
          return [field.name, `Sample ${field.label.toLowerCase()} ${n + 1}`];
        case 'link':
          return [field.name, `https://example.com/${field.name}/${n + 1}`];
        case 'toggle':
          return [field.name, field.default ?? true];
        case 'choice':
          return [field.name, field.default ?? field.options[0]];
        case 'group':
          return [field.name, filled(field.fields, n)];
        case 'list': {
          const count = Math.max(field.min ?? 0, Math.min(field.max ?? 2, 2));
          return [
            field.name,
            Array.from({ length: count }, (_, i) =>
              field.of === 'link'
                ? `https://example.com/item/${i + 1}`
                : field.of
                  ? `Item ${i + 1}`
                  : filled(field.fields ?? [], i)
            ),
          ];
        }
        default:
          return [field.name, 'default' in field ? field.default : undefined];
      }
    })
  );
}

const hasPicture = (fields: readonly Field[]): boolean =>
  fields.some(
    (field) =>
      field.type === 'picture' ||
      (field.type === 'group' && hasPicture(field.fields)) ||
      (field.type === 'list' && hasPicture(field.fields ?? []))
  );

/** The uploaded pictures drawn as an <img>, by their tags. */
const uploadedImgs = (html: string) =>
  [...html.matchAll(/<img\b[^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => tag.includes(` src="${appUrl}/files/`));

/**
 * A section drawn for visitors, from what readyProps keeps, with its
 * pictures sized as pageBlocks sizes them when given `pictures`.
 */
function draw(
  type: string,
  props: Record<string, unknown>,
  pictures?: ReadonlyMap<string, { width: number; height: number }>
) {
  const info = ui.blockInfo(type)!;
  const ready = readyProps(type, props);
  if (ready.missing.length) return null;
  const Component = (ui as unknown as Record<string, unknown>)[
    info.component
  ] as Parameters<typeof createElement>[0];
  const shown = pictures
    ? sizedProps(type, ready.props as Record<string, unknown>, pictures)
    : ready.props;
  return renderToStaticMarkup(createElement(Component, shown));
}

test('a picture setting becomes its sizes; anything else stays as saved', () => {
  const src = upload();
  const id = uploadedId(src, appUrl)!;
  const sizes = new Map([[id, { width: 1600, height: 1200 }]]);
  const field = { name: 'src' } as const;
  const props = { src, alt: 'A cup of chai' };
  const sized = sizedProps('site-image', props, sizes);
  assert.deepEqual(sized[field.name], {
    src,
    width: 1600,
    height: 1200,
    srcSet: pictureSrcSet(src, 1600),
  });
  assert.equal(sized.alt, 'A cup of chai');
  // The focal point is kept.
  const focus = { x: 20, y: 30 };
  assert.deepEqual(
    (
      sizedProps('site-image', { [field.name]: { src, focus } }, sizes)[
        field.name
      ] as { focus: unknown }
    ).focus,
    focus
  );
  // A small picture keeps its size, with no smaller copies to offer.
  const small = sizedProps(
    'site-image',
    props,
    new Map([[id, { width: 420, height: 300 }]])
  )[field.name];
  assert.deepEqual(small, { src, width: 420, height: 300 });
  // A picture from another site, or one with no size, is left as saved.
  for (const [value, known] of [
    ['https://example.com/chai.jpg', sizes],
    [src, new Map()],
  ] as const)
    assert.equal(
      sizedProps('site-image', { [field.name]: value }, known)[field.name],
      value
    );
  assert.equal(sizedProps('site-image', props, sizes) === props, false);
  assert.equal(sizedProps('site-image', props, new Map()), props);
});

test('every section the editor offers draws its uploads at their sizes', () => {
  const blocks = OFFERED_BLOCKS.flatMap((type) => {
    const panel = blockPanel(type);
    return panel && hasPicture(panel.settings)
      ? [{ id: type, type, props: filled(panel.settings) }]
      : [];
  });
  assert.ok(blocks.length >= 10, `only ${blocks.length} sections`);
  const sizes = new Map(
    pagePictureIds(blocks).map((id) => [id, { width: 1600, height: 1200 }])
  );
  let sized = 0;
  for (const block of blocks) {
    const before = draw(block.type, block.props);
    if (before === null) continue;
    const was = uploadedImgs(before);
    const now = uploadedImgs(draw(block.type, block.props, sizes) ?? '');
    // The same pictures show, each now with its sizes; a section ui draws
    // only from plain addresses is left as saved.
    assert.equal(now.length, was.length, block.type);
    if (ADDRESS_ONLY.has(block.type)) {
      assert.equal(sizedProps(block.type, block.props, sizes), block.props);
      continue;
    }
    for (const tag of now) {
      assert.match(tag, / srcSet="/, `${block.type}: ${tag}`);
      // Its own size, or the size the section draws it at (an avatar).
      assert.match(tag, / width="\d+"/, `${block.type}: ${tag}`);
      assert.match(tag, / height="\d+"/, `${block.type}: ${tag}`);
    }
    sized += now.length;
  }
  assert.ok(sized >= 10, `only ${sized} pictures were drawn`);
});
