import assert from 'node:assert/strict';
import test from 'node:test';
import { previewPolicyHrefs, previewSeller } from './buyer-preview.ts';

const base = 'https://mia.levuche.page';
const safe = (href: string) => /^https:\/\//.test(href);

test('a published written policy wins over a pasted link, as on the buy page', () => {
  assert.deepEqual(
    previewPolicyHrefs(
      {
        terms: 'https://example.com/terms',
        refund: 'https://example.com/refunds',
      },
      [
        { kind: 'terms', slug: 'terms', newest: { number: 1 } },
        // A draft never goes out, so its pasted link still stands.
        { kind: 'refund', slug: 'refunds', newest: null },
      ],
      base,
      safe
    ),
    {
      terms: `${base}/terms`,
      refund: 'https://example.com/refunds',
    }
  );
});

test('no policy and no link leaves that link out', () => {
  assert.deepEqual(previewPolicyHrefs({}, [], base, safe), {});
  assert.deepEqual(
    previewPolicyHrefs({ privacy: 'javascript:alert(1)' }, [], base, safe),
    {}
  );
});

test('the seller reads as the name the seller gave, else the page', () => {
  assert.equal(previewSeller('Mia Studio', 'Mia'), 'Mia Studio');
  assert.equal(previewSeller('  ', 'Mia'), 'Mia');
  assert.equal(previewSeller(null, 'Mia'), 'Mia');
});
