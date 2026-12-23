import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
  test,
} from '@playwright/test';
import { livePage, newCreator, signInAs, SITES } from './live-page';

/*
 * Custom fonts and rich text from end to end (Levuche/app#1134): a creator
 * sets their page's language, picks free fonts and a ready-made pair, sees
 * the warning for a font without their language's letters, gives a text
 * style a font with a width axis, styles words in a Text section, and the
 * live page draws all of it, right to left for Arabic. It takes a picture
 * of each screen into test-results/help-pictures/fonts-*.png, which CI keeps
 * with the help guides' pictures, so the screens can be looked at.
 *
 * The catalogue's files live on fonts.levuche.page, which a test machine
 * can't count on reaching, so each file is answered with the same family's
 * file from Google Fonts (the catalogue's source), matched by its letters.
 * When that fails too, the page shows its fallback fonts and the checks
 * still hold: they read the page, not the font files.
 */
test.skip(
  Boolean(process.env.E2E_BASE_URL),
  'needs the stand-in Buildbase server'
);
test.use({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

const OUT = join('test-results', 'help-pictures');

type Face = {
  style: 'normal' | 'italic';
  weight: [number, number];
  script: string;
  unicodeRange: string;
  file: string;
};
type Family = { id: string; family: string; faces: Face[] };

const CATALOGUE = (
  JSON.parse(
    readFileSync(join('src', 'lib', 'font-catalogue.json'), 'utf8')
  ) as { families: Family[] }
).families;
const FACES = new Map(
  CATALOGUE.flatMap((family) =>
    family.faces.map((face) => [face.file, { family, face }] as const)
  )
);

const normalRange = (range: string) => range.replace(/\s+/g, '').toUpperCase();
const googleCss = new Map<string, Promise<string>>();

/** Google Fonts' CSS for one family, style and weights, fetched once. */
function cssFor(request: APIRequestContext, family: string, face: Face) {
  const [low, high] = face.weight;
  const weight = low === high ? `${low}` : `${low}..${high}`;
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
    family
  )}:ital,wght@${face.style === 'italic' ? 1 : 0},${weight}&display=swap`;
  if (!googleCss.has(url))
    googleCss.set(
      url,
      request
        .get(url, {
          // Google sends WOFF2 only to a browser it knows.
          headers: {
            'user-agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
          },
        })
        .then((response) => (response.ok() ? response.text() : ''))
        .catch(() => '')
    );
  return googleCss.get(url)!;
}

/** Answers fonts.levuche.page with the matching Google Fonts file. */
async function serveCatalogue(
  context: BrowserContext,
  request: APIRequestContext
) {
  await context.route('https://fonts.levuche.page/**', async (route) => {
    const file = new URL(route.request().url()).pathname.slice(1);
    const found = FACES.get(file);
    try {
      if (!found) throw new Error(`not in the catalogue: ${file}`);
      const css = await cssFor(request, found.family.family, found.face);
      const blocks = css.split('@font-face').slice(1);
      const wanted = normalRange(found.face.unicodeRange);
      const block =
        blocks.find((one) => {
          const range = /unicode-range:\s*([^;]+);/.exec(one)?.[1];
          return range && normalRange(range) === wanted;
        }) ?? blocks.find((one) => one.includes(`/* ${found.face.script} */`));
      const src = block && /url\(([^)]+)\)/.exec(block)?.[1];
      if (!src) throw new Error(`no Google file for ${file}`);
      const body = await (await request.get(src)).body();
      await route.fulfill({
        status: 200,
        body,
        headers: {
          'content-type': 'font/woff2',
          'access-control-allow-origin': '*',
          'cache-control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
}

async function picture(page: Page, name: string) {
  // Let late fonts settle, so the picture is the screen at rest.
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.evaluate(() => document.fonts.ready).catch(() => {});
  const path = join(OUT, `fonts-${name}.png`);
  await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
}

const saved = (page: Page) =>
  expect(page.locator('[data-save]')).toHaveText('Saved');

/** Opens a font picker by what it's for, as "Headings". */
async function openPicker(page: Page, label: string) {
  await page
    .getByRole('button', { name: new RegExp(`^${label}: .*\\. Change font$`) })
    .first()
    .click();
  const sheet = page.getByRole('dialog', { name: label, exact: true });
  await expect(sheet).toBeVisible();
  return sheet;
}

async function pickFont(page: Page, label: string, family: string) {
  const sheet = await openPicker(page, label);
  await sheet.getByLabel('Search fonts').fill(family);
  await sheet.locator(`[data-font-option="${family}"]`).click();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await saved(page);
}

async function usePair(page: Page, label: string, pair: string) {
  const sheet = await openPicker(page, label);
  await sheet.getByRole('tab', { name: 'Pairs' }).click();
  await sheet
    .getByRole('button', { name: `Use this pair ${pair}`, exact: true })
    .click();
  if (await sheet.isVisible()) await page.keyboard.press('Escape');
  await saved(page);
}

/** The Design tab's Fonts group, scrolled to the top of the panel. */
async function fontsGroup(page: Page, id: string) {
  await page.goto(`/sites/${id}/edit?tab=design`);
  const group = page.locator('[data-design-type]');
  await expect(group).toBeVisible();
  await group.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  return group;
}

/** Adds a Text section and types words into it. */
async function addText(page: Page, id: string, words: string) {
  await page.goto(`/sites/${id}/edit`);
  await page
    .getByRole('button', { name: 'Add a section', exact: true })
    .click();
  const sheet = page.getByRole('dialog', {
    name: 'Add a section',
    exact: true,
  });
  await sheet
    .getByRole('button', {
      name: 'Text Paragraphs and lists, with bold and links',
    })
    .click();
  await expect(sheet).toBeHidden();
  const editor = page.getByRole('textbox', { name: /^Text/ });
  await editor.click();
  await page.keyboard.type(words);
  await saved(page);
  return editor;
}

async function publish(page: Page, id: string, version: number) {
  await page.goto(`/sites/${id}/publish`);
  await page.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('status').first()).toHaveText(
    `Version ${version} is live.`
  );
}

/** The live page's catalogue @font-face addresses. */
const fontUrls = (page: Page) =>
  page.evaluate(() =>
    document.documentElement.outerHTML.match(
      /https:\/\/fonts\.levuche\.page\/[a-z0-9-]+\//g
    )
  );

test('an Arabic page: language, fonts, pairs, warnings, text styles and rich text, live', async ({
  page,
  context,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.slow();
  await serveCatalogue(context, request);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'مخبز ليلى');

  // The Fonts group: Page language first, then the page's three fonts.
  const group = await fontsGroup(page, id);
  await expect(group.getByLabel('Page language')).toHaveValue('en');
  await picture(page, '01-design-tab');
  await group.getByLabel('Page language').selectOption('ar');
  await saved(page);

  // The picker: every free font, shown in its own letters, by language.
  const sheet = await openPicker(page, 'Headings');
  await picture(page, '02-picker');
  await sheet.getByLabel('Letters').selectOption({ label: 'Arabic and Urdu' });
  await expect(sheet.locator('[data-font-option="Cairo"]')).toBeVisible();
  await expect(sheet.locator('[data-font-option="Fraunces"]')).toHaveCount(0);
  await picture(page, '03-picker-arabic');
  await sheet.getByLabel('Letters').selectOption({ label: 'Japanese' });
  await expect(
    sheet.locator('[data-font-option="Noto Sans JP"]')
  ).toBeVisible();
  await picture(page, '04-picker-japanese');
  // The picker keeps its filter while the editor is open: back to every font.
  await sheet.getByLabel('Letters').selectOption({ label: 'Any language' });
  await page.keyboard.press('Escape');

  // A font without Arabic letters gets a warning under it.
  await pickFont(page, 'Headings', 'Fraunces');
  const warning = group.locator('[data-font-script-warning]');
  await expect(warning.first()).toBeVisible();
  await picture(page, '05-script-warning');

  // A ready-made Arabic pair sets the headings and words at once.
  const pairs = await openPicker(page, 'Words');
  await pairs.getByRole('tab', { name: 'Pairs' }).click();
  await expect(pairs.locator('[data-font-pair="arabic-modern"]')).toBeVisible();
  await pairs
    .locator('[data-font-pair="arabic-modern"]')
    .evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await picture(page, '06-pairs');
  await page.keyboard.press('Escape');
  await usePair(page, 'Words', 'Arabic: modern');
  await expect(
    page.getByRole('button', { name: 'Headings: Cairo. Change font' })
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Words: Tajawal. Change font' })
  ).toBeVisible();
  await expect(warning).toHaveCount(0);
  await picture(page, '07-pair-in-use');

  // A text style with a font that can change its width shows Width.
  const styles = page.locator('[data-design-text-styles]');
  await styles.evaluate((element) =>
    element.scrollIntoView({ block: 'start' })
  );
  // Each text style is a fold; open Title.
  await styles.locator('summary').first().click();
  await picture(page, '08-text-styles');
  // A free font is "Another", which shows the picker.
  await styles
    .locator('details')
    .first()
    .getByText('Another', { exact: true })
    .click();
  await styles
    .getByRole('button', { name: /^Font: .*\. Change font$/ })
    .first()
    .click();
  const fontSheet = page.getByRole('dialog', { name: 'Font', exact: true });
  await fontSheet.getByLabel('Search fonts').fill('Archivo');
  await fontSheet.locator('[data-font-option="Archivo"]').click();
  await page.keyboard.press('Escape');
  await saved(page);
  await expect(styles.getByLabel('Width').first()).toBeVisible();
  await styles
    .getByLabel('Width')
    .first()
    .evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await picture(page, '09-text-style-width');

  // Rich text: words styled one by one, typed right to left.
  const editor = await addText(page, id, 'خبز طازج كل يوم سبت');
  const toolbar = page.getByRole('toolbar', { name: /^Style for / });
  await editor.press('ControlOrMeta+a');
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await toolbar
    .getByLabel('Size', { exact: true })
    .selectOption({ label: 'Larger' });
  await toolbar
    .getByLabel('Colour', { exact: true })
    .selectOption({ label: 'Blue' });
  await saved(page);
  await toolbar
    .getByRole('button', { name: /^Font for these words: / })
    .click();
  const wordsFont = page.getByRole('dialog', {
    name: 'Font for these words',
    exact: true,
  });
  await wordsFont.getByLabel('Search fonts').fill('Amiri');
  await wordsFont.locator('[data-font-option="Amiri"]').click();
  await page.keyboard.press('Escape');
  await saved(page);
  const preview = page.locator(
    '[data-preview-screen] [data-block="text-block"]'
  );
  await expect(preview).toContainText('خبز طازج كل يوم سبت');
  await expect(preview.locator('strong, b').first()).toBeVisible();
  await editor.evaluate((element) =>
    element.scrollIntoView({ block: 'center' })
  );
  await picture(page, '10-rich-text');

  // The live page: Arabic, right to left, in its free fonts.
  await publish(page, id, 2);
  await page.goto(`${SITES}/${handle}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const urls = (await fontUrls(page)) ?? [];
  for (const family of ['cairo', 'tajawal', 'amiri'])
    expect(urls, family).toContain(`https://fonts.levuche.page/${family}/`);
  await expect(
    page.locator('[data-block="text-block"] :is(strong, b)').first()
  ).toContainText('خبز طازج');
  await picture(page, '11-live-arabic');
});

for (const { language, name, pair, words, madeWith, badge, slug } of [
  {
    language: 'hi',
    name: 'आशा की रसोई',
    pair: 'Hindi: classic',
    words: 'हर शनिवार ताज़ी रोटी',
    madeWith: 'Levuche से बनाया गया',
    badge: 'अपना पेज बनाएँ',
    slug: 'hindi',
  },
  {
    language: 'ja',
    name: '東京のパン屋',
    pair: 'Japanese: classic',
    words: '毎週土曜日に焼きたてのパン',
    // No ready words in Japanese yet, so the built-in ones stay English.
    madeWith: 'Made with Levuche',
    badge: 'Get your own page',
    slug: 'japanese',
  },
]) {
  test(`a page in ${slug} uses its pair on the live page`, async ({
    page,
    context,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
    test.slow();
    await serveCatalogue(context, request);
    await signInAs(page, newCreator());
    const { id, handle } = await livePage(page, request, name);

    const group = await fontsGroup(page, id);
    await group.getByLabel('Page language').selectOption(language);
    await saved(page);
    await usePair(page, 'Headings', pair);
    await expect(group.locator('[data-font-script-warning]')).toHaveCount(0);
    await picture(page, `12-${slug}-fonts`);

    await addText(page, id, words);
    await publish(page, id, 2);
    await page.goto(`${SITES}/${handle}`);
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).not.toHaveAttribute('dir', 'rtl');
    await expect(page.locator('[data-block="text-block"]')).toContainText(
      words
    );
    // The words Levuche writes itself follow the page's language (#1335).
    await expect(page.locator('[data-block="creator-footer"]')).toContainText(
      madeWith
    );
    await expect(page.locator('[data-page-badge]')).toContainText(badge);
    expect((await fontUrls(page))?.length ?? 0).toBeGreaterThan(0);
    await picture(page, `13-live-${slug}`);
  });
}

test('a creator uploads their own font, which a page then uses', async ({
  page,
  context,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'pictures on a computer');
  test.slow();
  await serveCatalogue(context, request);
  await signInAs(page, newCreator());
  const { id, handle } = await livePage(page, request, 'Sora Studio');
  await fontsGroup(page, id);
  const own = page.locator('[data-own-fonts]');
  await own.evaluate((element) => element.scrollIntoView({ block: 'start' }));
  await picture(page, '14-upload-form');

  // Not a font: the check says so, and nothing is added.
  await own.getByLabel('Font files').setInputFiles({
    name: 'not-a-font.woff2',
    mimeType: 'font/woff2',
    buffer: Buffer.from('These are words, not a font.'),
  });
  await own.locator('[data-font-licence]').check();
  await own.getByRole('button', { name: 'Add the font' }).click();
  await expect(own.getByRole('alert')).toBeVisible();
  await picture(page, '15-upload-not-a-font');

  // The licence tick comes first.
  await own.locator('[data-font-licence]').uncheck();
  await own
    .getByLabel('Font files')
    .setInputFiles(join('src', 'fonts', 'Sora.woff2'));
  await own.getByRole('button', { name: 'Add the font' }).click();
  await expect(own.getByRole('alert')).toHaveText(
    'Tick that you may use this font on a web page first.'
  );
  await picture(page, '16-upload-licence');

  // A real font is checked, added and listed, under a name of the
  // creator's (Sora is a free font too, so the picker would list two).
  await own.getByLabel('Its name').fill('Studio Sans');
  await own.locator('[data-font-licence]').check();
  await own.getByRole('button', { name: 'Add the font' }).click();
  await expect(own.getByRole('status').last()).toContainText('added', {
    timeout: 30_000,
  });
  await saved(page);
  await expect(
    own.getByRole('button', { name: /^Remove Studio Sans/ })
  ).toBeVisible();
  await picture(page, '17-upload-added');

  // It's in the picker under the page's own fonts, and set for headings.
  const sheet = await openPicker(page, 'Headings');
  await sheet.getByLabel('Search fonts').fill('Studio');
  await expect(
    sheet
      .getByRole('group', { name: 'Your fonts' })
      .locator('[data-font-option="Studio Sans"]')
  ).toBeVisible();
  await picture(page, '18-upload-in-picker');
  await sheet.locator('[data-font-option="Studio Sans"]').click();
  await page.keyboard.press('Escape');
  await saved(page);

  // The live page carries its @font-face rule.
  await publish(page, id, 2);
  await page.goto(`${SITES}/${handle}`);
  const html = await page.evaluate(() => document.documentElement.outerHTML);
  expect(html).toMatch(/@font-face\s*\{[^}]*Studio Sans/);
  await picture(page, '19-upload-live');
});

test('on a phone: the font picker and the rich text bar', async ({
  page,
  context,
  request,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'phone', 'pictures on a phone');
  test.slow();
  // The file's computer-sized window, back to the phone's.
  await page.setViewportSize({ width: 412, height: 915 });
  await serveCatalogue(context, request);
  await signInAs(page, newCreator());
  const { id } = await livePage(page, request, 'Phone fonts');
  await page.goto(`/sites/${id}/edit?tab=design`);
  await expect(page.locator('[data-design-type]')).toBeVisible();
  const sheet = await openPicker(page, 'Headings');
  await expect(sheet.locator('[data-font-option]').first()).toBeVisible();
  await picture(page, '20-phone-picker');
  await sheet.getByRole('tab', { name: 'Pairs' }).click();
  await picture(page, '21-phone-pairs');
  await page.keyboard.press('Escape');

  const editor = await addText(page, id, 'Fresh bread every Saturday');
  await editor.press('ControlOrMeta+a');
  const toolbar = page.getByRole('toolbar', { name: /^Style for / });
  await toolbar.getByRole('button', { name: 'Bold' }).click();
  await toolbar
    .getByLabel('Colour', { exact: true })
    .selectOption({ label: 'Green' });
  await saved(page);
  await toolbar.evaluate((element) =>
    element.scrollIntoView({ block: 'start' })
  );
  await picture(page, '22-phone-rich-text');
});
