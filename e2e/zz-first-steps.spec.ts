import { expect, test } from '@playwright/test';
import { APP } from './live-page';

const SIZES = { small: [320, 700], phone: [390, 844], tablet: [768, 1024], computer: [1440, 900] } as const;
import { mr } from '../src/lib/app-words/mr.ts';
import { bn } from '../src/lib/app-words/bn.ts';
import { ta } from '../src/lib/app-words/ta.ts';
const WORDS = { mr, bn, ta };
const PAGES = {
  mr: { name: 'आशा क्लास', line: 'इयत्ता 8 वी ते 10 वी, गणित आणि विज्ञान', items: [['गणित', '₹900', 'महिना'], ['विज्ञान', '₹900', 'महिना'], ['दोन्ही एकत्र', '₹1,600', 'महिना']], q: 'डेमो क्लास मिळेल का?', a: 'हो, पहिला क्लास मोफत आहे.', list: 'फी' },
  bn: { name: 'আশা কোচিং', line: 'ক্লাস 8 থেকে 10, অঙ্ক আর বিজ্ঞান', items: [['অঙ্ক', '₹700', 'মাস'], ['বিজ্ঞান', '₹700', 'মাস'], ['দুটো একসঙ্গে', '₹1,200', 'মাস']], q: 'ডেমো ক্লাস পাওয়া যাবে?', a: 'হ্যাঁ, প্রথম ক্লাস ফ্রি।', list: 'ফি' },
  ta: { name: 'ஆஷா வகுப்பு', line: '8 முதல் 10 ஆம் வகுப்பு, கணிதம், அறிவியல்', items: [['கணிதம்', '₹900', 'மாதம்'], ['அறிவியல்', '₹900', 'மாதம்'], ['இரண்டும் சேர்த்து', '₹1,600', 'மாதம்']], q: 'டெமோ வகுப்பு உண்டா?', a: 'ஆம், முதல் வகுப்பு இலவசம்.', list: 'கட்டணம்' },
};
for (const lang of ['mr', 'bn', 'ta'] as const)
  for (const [size, [width, height]] of Object.entries(SIZES))
    test(`${lang} ${size}`, async ({ browser }) => {
      test.setTimeout(150_000);
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: size !== 'computer', isMobile: size !== 'computer', deviceScaleFactor: size === 'computer' ? 1 : 2 });
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const one = PAGES[lang];
      const w = WORDS[lang] as Record<string, string>;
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
      await expect(page.getByRole('button', { name: w['Start my page'] })).toBeVisible();
      await shot('1-start');
      await page.getByRole('button', { name: w['Start my page'] }).click();
      await expect(page).toHaveURL(/\/edit/, { timeout: 30_000 });
      const id = page.url().split('/sites/')[1].split('/')[0];
      await page.waitForTimeout(2500);
      await shot('2-editor');
      const sections = w['Sections'];
      await step('3-sections', async () => { await page.getByRole('button', { name: sections, exact: true }).first().click({ timeout: 5000 }); await shot('3-sections'); });
      await step('4-add', async () => {
        await page.getByRole('button', { name: w['Add a section'], exact: true }).first().click({ timeout: 5000 });
        await shot('4-add'); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      });
      for (const [n, type, label] of [['5', 'collection', w['Collection']], ['6', 'profile', w['Profile']]])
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
        await page.getByRole('button', { name: new RegExp(w['Buy for {price}'].replace('{price}', '').trim()) }).filter({ visible: true }).first().click();
        await page.waitForTimeout(700);
        await page.locator('input[type=email]').filter({ visible: true }).first().fill(`e2e-${Date.now()}@example.com`);
        await page.getByRole('button', { name: w['Send code'] }).first().click({ timeout: 5000 });
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `shots/${lang}-${size}-8-code.png`, fullPage: true });
      });
      await context.close();
    });
