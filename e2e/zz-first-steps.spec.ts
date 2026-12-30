import { expect, test } from '@playwright/test';
import { APP } from './live-page';

const SIZES = { small: [320, 700], phone: [390, 844], tablet: [768, 1024], computer: [1440, 900] } as const;
const PAGES = {
  hi: { name: 'आशा ट्यूशन', line: 'कक्षा 8 से 10, गणित और विज्ञान', items: [['गणित', '₹900', 'महीना'], ['विज्ञान', '₹900', 'महीना'], ['दोनों साथ', '₹1,600', 'महीना']], button: 'WhatsApp पर पूछिए', start: 'मेरा पेज शुरू करें', q: 'डेमो क्लास मिलेगी?', a: 'हाँ, पहली क्लास मुफ़्त है।', list: 'फ़ीस' },
  gu: { name: 'આશા ટ્યુશન', line: 'ધોરણ 8 થી 10, ગણિત અને વિજ્ઞાન', items: [['ગણિત', '₹900', 'મહિનો'], ['વિજ્ઞાન', '₹900', 'મહિનો'], ['બંને સાથે', '₹1,600', 'મહિનો']], button: 'WhatsApp પર પૂછો', start: 'મારું પેજ શરૂ કરો', q: 'ડેમો ક્લાસ મળશે?', a: 'હા, પહેલો ક્લાસ મફત છે.', list: 'ફી' },
};
for (const lang of ['hi', 'gu'] as const)
  for (const [size, [width, height]] of Object.entries(SIZES))
    test(`${lang} ${size}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: size !== 'computer', isMobile: size !== 'computer', deviceScaleFactor: size === 'computer' ? 1 : 2 });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const one = PAGES[lang];
      const shot = async (name: string) => {
        await page.waitForTimeout(700);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (wide > 0) console.log(`WIDE ${lang} ${size} ${name} ${wide}`);
        await page.screenshot({ path: `shots/${lang}-${size}-${name}.png` });
      };
      const step = async (name: string, run: () => Promise<void>) => {
        try { await run(); } catch (error) { console.log(`MISSED ${lang} ${size} ${name}: ${String(error).slice(0, 300)}`); await shot(`${name}-missed`); }
      };
      const made = Buffer.from(JSON.stringify({
        v: 1, name: one.name, named: true, address: `asha-${lang}-${size}-${Date.now() % 100000}`,
        theme: { colors: { bg: '#DCE7FF', accent: '#C93A20' } },
        blocks: [
          { type: 'creator-header', props: { name: one.name, tagline: one.line } },
          { type: 'collection', props: { title: one.list, items: one.items.map(([title, value, per]) => ({ title, price: { value, per } })) } },
          { type: 'featured-link', props: { href: 'https://wa.me/919999999999', title: one.button } },
          { type: 'faq-list', props: { items: [{ question: one.q, answer: one.a }] } },
        ],
        places: [{ x: 0, y: 0, w: 10, h: 5 }, { x: 0, y: 5, w: 10, h: 9 }, { x: 0, y: 14, w: 10, h: 5 }, { x: 0, y: 19, w: 10, h: 5 }],
      })).toString('base64url');
      await page.goto(`${APP}/new?quick=1&made=1&lang=${lang}#made=${made}`);
      await expect(page.getByRole('button', { name: one.start })).toBeVisible();
      await shot('1-start');
      await page.getByRole('button', { name: one.start }).click();
      await expect(page).toHaveURL(/\/edit/, { timeout: 30_000 });
      const id = page.url().split('/sites/')[1].split('/')[0];
      await page.waitForTimeout(2500);
      await shot('2-editor');
      const sections = lang === 'hi' ? 'पेज के हिस्से' : 'પેજના ભાગ';
      await step('3-sections', async () => { await page.getByRole('button', { name: sections, exact: true }).first().click({ timeout: 5000 }); await shot('3-sections'); });
      await step('4-add', async () => {
        await page.getByRole('button', { name: lang === 'hi' ? 'नया हिस्सा जोड़ें' : 'નવો ભાગ ઉમેરો', exact: true }).first().click({ timeout: 5000 });
        await shot('4-add'); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      });
      for (const [n, type, label] of [['5', 'collection', lang === 'hi' ? 'दाम की लिस्ट' : 'ભાવની યાદી'], ['6', 'profile', lang === 'hi' ? 'प्रोफ़ाइल' : 'પ્રોફાઇલ']])
        await step(`${n}-${type}`, async () => {
          await page.goto(`${APP}/sites/${id}/edit`); await page.waitForTimeout(1200);
          if (width < 1024) await page.getByRole('button', { name: sections, exact: true }).first().click({ timeout: 5000 });
          await page.getByRole('button', { name: new RegExp(label) }).filter({ visible: true }).first().click({ timeout: 5000 });
          await shot(`${n}-${type}`);
        });
      await page.goto(`${APP}/sites/${id}/publish`);
      await page.waitForTimeout(800);
      await page.screenshot({ path: `shots/${lang}-${size}-7-publish.png`, fullPage: true });
      await step('8-code', async () => {
        await page.getByRole('button', { name: lang === 'hi' ? /में ख़रीदें/ : /માં ખરીદો/ }).filter({ visible: true }).first().click();
        await page.waitForTimeout(700);
        await page.locator('input[type=email]').filter({ visible: true }).first().fill(`e2e-${Date.now()}@example.com`);
        await page.getByRole('button', { name: lang === 'hi' ? 'कोड भेजें' : 'કોડ મોકલો' }).first().click({ timeout: 5000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `shots/${lang}-${size}-8-code.png`, fullPage: true });
      });
      await context.close();
    });
