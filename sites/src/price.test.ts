// The page price on levuche.page's intro, read from Buildbase's public
// add-on list (#284). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  pagesPriceFrom,
  publicAddOnsUrl,
  sitePriceFrom,
} from '../../src/lib/site-price.ts';
import {
  introDescription,
  payOnceWords,
  sitePrice,
  sitePriceHere,
} from './price.ts';

const siteAddOn = (
  pricingVariants: unknown[],
  more: Record<string, unknown> = {}
) => ({
  slug: 'page',
  shape: 'lifetime',
  items: [
    { itemSlug: 'site', itemKind: 'feature', quantityPerUnit: 1, mode: 'add' },
  ],
  pricingVariants,
  ...more,
});

const answer = (...addOns: unknown[]) => ({
  success: true,
  data: { currency: null, addOns },
});

test('the list is the org’s, with a development environment after it', () => {
  assert.equal(
    publicAddOnsUrl('https://api.example.com/', 'org1'),
    'https://api.example.com/api/v1/public/org1/add-ons'
  );
  assert.equal(
    publicAddOnsUrl('https://api.example.com', 'org1', 'devdevdv'),
    'https://api.example.com/api/v1/public/org1-devdevdv/add-ons'
  );
});

test('one page and several have a price each, never mixed up (#6)', () => {
  const one = siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }]);
  const several = siteAddOn([{ currency: 'usd', prices: { oneTime: 2900 } }], {
    items: ['site', 'pages'].map((itemSlug) => ({
      itemSlug,
      itemKind: 'feature',
    })),
  });
  for (const list of [answer(one, several), answer(several, one)]) {
    assert.equal(sitePriceFrom(list), '$9');
    assert.equal(pagesPriceFrom(list), '$29');
  }
  assert.equal(sitePriceFrom(answer(several)), null);
  assert.equal(pagesPriceFrom(answer(one)), null);
});

test('the price is the site add-on’s, as people read it', () => {
  assert.equal(
    sitePriceFrom(
      answer(siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }]))
    ),
    '$9'
  );
  // Another amount or a sale reaches the intro with no deploy.
  assert.equal(
    sitePriceFrom(
      answer(siteAddOn([{ currency: 'usd', prices: { oneTime: 1250 } }]))
    ),
    '$12.50'
  );
  // US dollars when there are any, else the first currency.
  assert.equal(
    sitePriceFrom(
      answer(
        siteAddOn([
          { currency: 'eur', prices: { oneTime: 800 } },
          { currency: 'usd', prices: { oneTime: 900 } },
        ])
      )
    ),
    '$9'
  );
  assert.equal(
    sitePriceFrom(
      answer(siteAddOn([{ currency: 'eur', prices: { oneTime: 800 } }]))
    ),
    '€8'
  );
  // An unwrapped answer reads the same.
  assert.equal(
    sitePriceFrom({
      addOns: [siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }])],
    }),
    '$9'
  );
});

test('the visitor’s own currency when there is a price in it, else dollars', () => {
  const both = answer(
    siteAddOn([
      { currency: 'inr', prices: { oneTime: 90000 } },
      { currency: 'usd', prices: { oneTime: 900 } },
    ])
  );
  assert.equal(sitePriceFrom(both, 'inr'), '₹900');
  assert.equal(sitePriceFrom(both, 'gbp'), '$9');
  // A caller that names none reads dollars, whatever comes first.
  assert.equal(sitePriceFrom(both), '$9');
});

test('the intro reads the price for the visitor’s country', async () => {
  const fetcher = (async () =>
    Response.json(
      answer(
        siteAddOn([
          { currency: 'inr', prices: { oneTime: 90000 } },
          { currency: 'usd', prices: { oneTime: 900 } },
        ])
      )
    )) as typeof fetch;
  const from = (country?: string) => {
    const request = new Request('https://levuche.page/');
    if (country) Object.defineProperty(request, 'cf', { value: { country } });
    return sitePriceHere({ BUILDBASE_ORG_ID: 'org1' }, request, fetcher);
  };
  assert.equal(await from('IN'), '₹900');
  assert.equal(await from('US'), '$9');
  assert.equal(await from('GB'), '$9');
  assert.equal(await from(), '$9');
});

test('no price rather than a wrong one', () => {
  for (const body of [
    null,
    'oops',
    { success: false, message: 'Not found' },
    answer(),
    // An add-on that grants something else.
    answer({
      ...siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }]),
      items: [{ itemSlug: 'pack', itemKind: 'feature' }],
    }),
    // Not paid once: monthly, or for a term.
    answer(
      siteAddOn([{ currency: 'usd', prices: { monthly: 900 } }], {
        shape: 'recurring',
      })
    ),
    answer(
      siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }], {
        shape: 'one_time',
        validityDays: 365,
      })
    ),
    // No set price.
    answer(siteAddOn([])),
    answer(
      siteAddOn([
        { currency: 'usd', prices: { oneTime: 900 }, customAmount: {} },
      ])
    ),
    answer(siteAddOn([{ currency: 'usd', prices: { oneTime: 0 } }])),
  ])
    assert.equal(sitePriceFrom(body), null, JSON.stringify(body));
});

test('the Worker asks Buildbase once the org is set, and never fails the page', async () => {
  const asked: string[] = [];
  const answering =
    (status: number, body: unknown): typeof fetch =>
    async (input) => {
      asked.push(String(input));
      return new Response(JSON.stringify(body), { status });
    };
  const good = answer(
    siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }])
  );

  assert.equal(await sitePrice({}, answering(200, good)), null);
  assert.deepEqual(asked, []);

  assert.equal(
    await sitePrice(
      { BUILDBASE_ORG_ID: 'org1', BUILDBASE_ENVIRONMENT: 'devdevdv' },
      answering(200, good)
    ),
    '$9'
  );
  assert.deepEqual(asked, [
    'https://api.console.buildbase.app/api/v1/public/org1-devdevdv/add-ons',
  ]);

  assert.equal(
    await sitePrice({ BUILDBASE_ORG_ID: 'org1' }, answering(404, {})),
    null
  );
  assert.equal(
    await sitePrice({ BUILDBASE_ORG_ID: 'org1' }, async () => {
      throw new Error('offline');
    }),
    null
  );
});

test('the intro names the price it read, or no price at all', () => {
  assert.equal(payOnceWords('$12.50'), '$12.50 per page, with no monthly fee.');
  assert.equal(payOnceWords(null), 'Once per page, with no monthly fee.');
  assert.match(introDescription('€8'), /Pay €8 once\.$/);
  assert.match(introDescription(null), /Pay once per page\.$/);
  assert.doesNotMatch(introDescription(null), /\$/);
});

test('a domain year’s price is the yearly domain add-on’s (#590)', async () => {
  const { domainPriceFrom } = await import('../../src/lib/site-price.ts');
  const domainAddOn = (more: Record<string, unknown> = {}) => ({
    slug: 'own-domain',
    shape: 'one_time',
    validityDays: 365,
    items: [{ itemSlug: 'domain', itemKind: 'feature', quantityPerUnit: 1 }],
    pricingVariants: [{ currency: 'usd', prices: { oneTime: 1200 } }],
    ...more,
  });
  assert.equal(domainPriceFrom(answer(domainAddOn())), '$12');
  // Not a page's price, and not one that never ends.
  assert.equal(sitePriceFrom(answer(domainAddOn())), null);
  assert.equal(domainPriceFrom(answer(domainAddOn({ validityDays: 0 }))), null);
  assert.equal(
    domainPriceFrom(
      answer(siteAddOn([{ currency: 'usd', prices: { oneTime: 900 } }]))
    ),
    null
  );
});
