import { randomUUID } from 'node:crypto';
import { expect, type Page, test, type TestInfo } from '@playwright/test';
import { expectNoA11yViolations } from './a11y';
import { d1 } from './database';
import { expectCleanLayout } from './layout';
import { SITES } from './live-page';
import {
  ARABIC_SECTIONS,
  LONG_SECTIONS,
  LOOK_VARIATIONS,
  LOOKS,
  OWN_VARIATIONS,
  PACK_SECTIONS,
  type Props,
  TONES,
} from './pack-variations';

// The nine pack sections creators can add (#197, #253), as a visitor sees
// them on a live page: every look in light and dark with every colour,
// every variation of every setting, every screen width, the longest words,
// a page that reads right to left, and the keyboard alone. Each page is
// checked for broken layout (e2e/layout.ts) and for WCAG 2.2 AA problems,
// contrast included (e2e/a11y.ts).

test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'Needs a local database and the sites Worker.'
);
test.skip(
  ({ isMobile }) => isMobile,
  'Widths are set here; the desktop run covers phone sizes too.'
);

const PHONE = 390;
const COMPUTER = 1280;
const WIDTHS = [320, PHONE, 768, 1024, COMPUTER, 1440];

type Block = [type: string, props: Props];
const quoted = (text: string) => `'${text.replaceAll("'", "''")}'`;

/** Puts pages with these sections live, and answers each one's address. */
function publish(pages: { theme?: Props; blocks: Block[] }[]): string[] {
  const run = randomUUID().slice(0, 8);
  const sql = pages.map(({ theme = {}, blocks }, n) => {
    const id = `pack-sections-${run}-${n}`;
    const snapshot = {
      theme,
      pages: [
        {
          id: 'home',
          path: '',
          title: 'Pack sections',
          frame: 'column',
          hidden: false,
          layouts: {},
          blocks: blocks.map(([type, props], at) => ({
            id: `s${at}`,
            type,
            props,
          })),
        },
      ],
    };
    // Selling on, as every new page starts (see render-check.spec.ts).
    return `INSERT INTO sites (id, workspace_id, status, live_version, selling_allowed)
        VALUES (${quoted(id)}, ${quoted(id)}, 'live', 1, 1);
      INSERT INTO handles (handle, site_id, kind)
        VALUES ('ps-${run}-${n}', ${quoted(id)}, 'site');
      INSERT INTO versions (site_id, number, snapshot, published_by)
        VALUES (${quoted(id)}, 1, ${quoted(JSON.stringify(snapshot))}, 'pack-sections');`;
  });
  d1(sql.join('\n'));
  return pages.map((_, n) => `${SITES}/ps-${run}-${n}`);
}

/** A tall picture, so one that isn't cut to its frame shows at once. */
const TALL = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="900"><rect width="300" height="900" fill="#24257a"/></svg>`;

/** Opens a page, with its pictures answered and every section on it. */
async function open(page: Page, address: string, sections: number) {
  await page.route('**/files/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: TALL })
  );
  const answer = await page.goto(address, { waitUntil: 'load' });
  expect(answer?.status()).toBe(200);
  await expect(
    page.locator('[data-block]:not([data-block="creator-footer"])')
  ).toHaveCount(sections);
}

/** Every problem on the page at these widths, by name. */
async function problems(
  page: Page,
  info: TestInfo,
  name: string,
  widths: number[],
  accessible = true
) {
  const found: string[] = [];
  const note = async (check: Promise<void>) => {
    await check.catch((error: Error) => {
      // Playwright's colours, and all but the start, are noise in a list.
      const text = error.message.replace(/\u001b\[[\d;]*m/g, '');
      found.push(text.slice(0, 1500));
    });
  };
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await note(expectCleanLayout(page, info, `${name}-${width}`));
  }
  if (accessible) await note(expectNoA11yViolations(page));
  return found.map((one) => `${name}: ${one}`);
}

const all = Object.entries(PACK_SECTIONS);

test.describe('pack sections on a live page', () => {
  test.beforeEach(() => test.setTimeout(180_000));

  for (const scheme of ['light', 'dark'] as const)
    test(`every look and colour can be read, ${scheme}`, async ({
      page,
    }, info) => {
      const blocks = all.flatMap(([type, props]) =>
        TONES.map((tone): Block => [type, { ...props, tone }])
      );
      const addresses = publish(
        LOOKS.map((look) => ({ theme: { look, scheme }, blocks }))
      );
      const found: string[] = [];
      for (const [n, address] of addresses.entries()) {
        await open(page, address, blocks.length);
        found.push(
          ...(await problems(page, info, `${LOOKS[n]}-${scheme}`, [
            PHONE,
            COMPUTER,
          ]))
        );
      }
      expect(found, found.join('\n\n')).toEqual([]);
    });

  for (const [type, props] of all)
    test(`every variation of ${type} holds together`, async ({
      page,
    }, info) => {
      const blocks = [...OWN_VARIATIONS[type], ...LOOK_VARIATIONS].map(
        (variation): Block => [type, { ...props, ...variation }]
      );
      const [address] = publish([{ theme: { scheme: 'auto' }, blocks }]);
      const found: string[] = [];
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await open(page, address, blocks.length);
        found.push(
          ...(await problems(page, info, `${type}-${colorScheme}`, [
            PHONE,
            768,
            COMPUTER,
          ]))
        );
      }
      expect(found, found.join('\n\n')).toEqual([]);
    });

  test('each fits every screen, with long words and right to left too', async ({
    page,
  }, info) => {
    const sets = {
      usual: { blocks: all },
      long: { blocks: Object.entries(LONG_SECTIONS) },
      arabic: {
        theme: { language: 'ar' },
        blocks: Object.entries(ARABIC_SECTIONS),
      },
    };
    const addresses = publish(Object.values(sets));
    const found: string[] = [];
    for (const [n, name] of Object.keys(sets).entries()) {
      await open(page, addresses[n], all.length);
      if (name === 'arabic')
        await expect(page.locator('[dir="rtl"]').first()).toBeAttached();
      found.push(...(await problems(page, info, name, WIDTHS)));
    }
    expect(found, found.join('\n\n')).toEqual([]);
  });

  test('pictures keep their shape: videos wide, posts square', async ({
    page,
  }) => {
    const [address] = publish([{ blocks: all }]);
    await open(page, address, all.length);
    for (const width of [PHONE, COMPUTER]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [type, ratio] of [
        ['latest-videos', 16 / 9],
        ['latest-posts', 1],
      ] as const) {
        const boxes = await page
          .locator(`[data-block="${type}"] img`)
          .evaluateAll((images) =>
            images.map((image) => {
              const { width, height } = image.getBoundingClientRect();
              return width / height;
            })
          );
        expect(boxes.length, type).toBeGreaterThan(0);
        for (const box of boxes)
          expect(Math.abs(box - ratio), `${type} at ${width}`).toBeLessThan(
            0.1
          );
      }
    }
  });

  test('everything works from the keyboard, with the focus in sight', async ({
    page,
  }) => {
    const lock = PACK_SECTIONS['locked-link'];
    const blocks: Block[] = [
      ...all.filter(([type]) => type !== 'locked-link'),
      ...['code', 'age', 'warning'].map((mode): Block => [
        'locked-link',
        { ...lock, mode },
      ]),
    ];
    const [address] = publish([{ blocks }]);
    await open(page, address, blocks.length);

    // Tab reaches every link and button, in the order they're read, and each
    // shows where the focus is.
    const reachable = await page
      .locator('[data-block]:not([data-block="creator-footer"])')
      .locator('a[href], button, summary, input')
      .filter({ visible: true })
      .count();
    let reached = 0;
    for (let press = 0; press < reachable + 30; press++) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => {
        const one = document.activeElement;
        const block = one?.closest('[data-block]')?.getAttribute('data-block');
        if (!one || !block || block === 'creator-footer') return null;
        const style = getComputedStyle(one);
        return {
          name: `${block}: ${one.tagName} ${one.textContent?.trim().slice(0, 40)}`,
          control: one.matches('a[href], button, summary, input'),
          ring:
            (style.outlineStyle !== 'none' &&
              parseFloat(style.outlineWidth) > 0) ||
            style.boxShadow !== 'none' ||
            // The browser draws its own on a player's controls.
            one.matches('audio'),
        };
      });
      if (!at) continue;
      expect(at.ring, `${at.name} shows no focus`).toBe(true);
      if (at.control) reached += 1;
      if (reached === reachable) break;
    }
    expect(reached).toBe(reachable);

    // Each lock opens with Enter and says what it asks, and the way on is
    // the next stop.
    for (const lock of await page.locator('[data-block="locked-link"]').all()) {
      await lock.locator('summary').focus();
      await page.keyboard.press('Enter');
      await expect(lock.locator('details[open]')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(
        lock.locator('details a:focus, details input:focus')
      ).toHaveCount(1);
    }
    await expectNoA11yViolations(page);
  });
});
