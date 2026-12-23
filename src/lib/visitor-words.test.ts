// Built-in words on a creator's page follow its language (#1335). Run with
// `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import '../test/load-ui.ts';

const { PAGE_LANGUAGES, WORDS_EN } = await import('@levuche/ui');
const { wordsForPage } = await import('./page-words.ts');
const { visitorWords } = await import('./visitor-words.ts');

/** Every string in a set of words, by its place in it. */
const lines = (words: object, at = ''): [string, string][] =>
  Object.entries(words).flatMap(([key, value]) =>
    typeof value === 'string'
      ? [[`${at}${key}`, value] as [string, string]]
      : lines(value as object, `${at}${key}.`)
  );

test('a page in Hindi gets ui’s Hindi words, and a region its language’s', async () => {
  const hindi = await wordsForPage({ language: 'hi' });
  assert.equal(hindi?.contactForm.button, 'संदेश भेजें');
  const brazil = await wordsForPage({ language: 'pt-BR' });
  assert.equal(brazil?.props.privacyPolicy, 'Política de privacidade');
});

test('an English page, or one in a language with no words, draws as before', async () => {
  assert.equal(await wordsForPage(undefined), undefined);
  assert.equal(await wordsForPage({}), undefined);
  assert.equal(await wordsForPage({ language: 'en-GB' }), undefined);
  assert.equal(await wordsForPage({ language: 'ja' }), undefined);
  assert.equal(await wordsForPage({ language: '"><script>' }), undefined);
});

test('the app’s own lines are in every language ui has words for', () => {
  const english = lines(visitorWords('en'));
  for (const language of PAGE_LANGUAGES) {
    const own = new Map(lines(visitorWords(language)));
    assert.equal(own.size, english.length, language);
    for (const [key, words] of english) {
      const said = own.get(key);
      assert.ok(said?.trim(), `${language} ${key}`);
      // A line left in English is one nobody translated.
      if (language !== 'en') assert.notEqual(said, words, `${language} ${key}`);
    }
  }
  assert.deepEqual(visitorWords('ja'), visitorWords('en'));
  assert.deepEqual(visitorWords(undefined), visitorWords('en'));
});

test('ui’s sets are plain words, so a server can hand them to the browser', async () => {
  for (const language of PAGE_LANGUAGES) {
    const words = (await wordsForPage({ language })) ?? WORDS_EN;
    assert.deepEqual(JSON.parse(JSON.stringify(words)), words, language);
  }
});
