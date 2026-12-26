// The buy form kept in the buyer's own browser. Every name, email and answer
// here is made up. Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { backTo, keepForm, keptForm, MOST_PARTS } from './kept-form.ts';

const AT = { path: '/sam/buy/b1', secure: true };
const formOf = (fields: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  return form;
};
const header = (cookies: string[]) =>
  cookies.map((one) => one.split(';')[0]).join('; ');
const read = async (cookies: string | null) => {
  const form = await keptForm(cookies);
  return form && Object.fromEntries(form);
};
/** Text that packs badly, as long as asked. */
const noise = (length: number) => {
  let seed = 7;
  return Array.from({ length }, () => {
    seed = (seed * 48271) % 2147483647;
    return String.fromCharCode(33 + (seed % 90));
  }).join('');
};

test('a form is kept for its own buy page and read back as typed', async () => {
  const fields = {
    name: 'Asha Rao',
    email: 'asha@example.com',
    'q.brief': 'एक बिल्ली, asleep\r\n“on a chair”; a=b',
    'option.size': 'M',
  };
  const cookies = await keepForm(formOf(fields), AT);
  assert.equal(cookies.length, 1);
  assert.match(
    cookies[0],
    /^buy_form_0=1\.[\w-]+; Path=\/sam\/buy\/b1; Max-Age=3600; Secure; HttpOnly; SameSite=Lax$/
  );
  assert.deepEqual(await read(`page_state=a; ${header(cookies)}`), fields);
  // Plain http only on a local server.
  const [local] = await keepForm(formOf(fields), { ...AT, secure: false });
  assert.doesNotMatch(local, /Secure/);
});

test('a yes to the card and the bots’ field are never kept', async () => {
  const cookies = await keepForm(
    formOf({
      name: 'Asha',
      euConsent: 'yes',
      refresh: '1',
      email: '',
    }),
    AT
  );
  assert.deepEqual(await read(header(cookies)), { name: 'Asha' });
});

test('the ticks for emails and a reminder are kept as the buyer left them', async () => {
  const ticked = { name: 'Asha', newsConsent: 'yes', remindMe: 'yes' };
  assert.deepEqual(await read(header(await keepForm(formOf(ticked), AT))), {
    ...ticked,
  });
  const empty = await keepForm(formOf({ name: 'Asha' }), AT);
  assert.deepEqual(await read(header(empty)), { name: 'Asha' });
});

test('long answers take more cookies, each one a browser takes', async () => {
  const fields = { name: 'Asha', 'q.brief': noise(8000) };
  const cookies = await keepForm(formOf(fields), AT);
  assert.ok(cookies.length > 1 && cookies.length <= MOST_PARTS);
  for (const one of cookies) assert.ok(one.length <= 4096);
  assert.deepEqual(await read(header(cookies)), fields);
  // One gone: nothing, never half of an answer.
  assert.equal(await read(header(cookies.slice(0, -1))), null);

  // A shorter form later leaves the old second part behind, unread.
  const short = await keepForm(formOf({ name: 'Bo' }), AT);
  assert.deepEqual(await read(header([...short, ...cookies.slice(1)])), {
    name: 'Bo',
  });
  // Too long for all of them isn't kept at all.
  assert.deepEqual(await keepForm(formOf({ a: noise(40_000) }), AT), []);
});

test('a made-up cookie reads as nothing', async () => {
  const packed = (text: string) =>
    `buy_form_0=1.${deflateRawSync(text).toString('base64url')}`;
  for (const cookie of [
    null,
    '',
    'buy_form_0=',
    'buy_form_0=1.%%%',
    'buy_form_0=9.abc',
    packed('{"name":"Asha"}'),
    packed('[["name",1]]'),
    packed('not json'),
    // Small as sent, far longer than a form once opened.
    packed(JSON.stringify([['name', 'a'.repeat(5_000_000)]])),
  ])
    assert.equal(await read(cookie), null, String(cookie).slice(0, 40));
});

test('the way back keeps an affiliate’s code', () => {
  assert.equal(backTo('/buy/b1'), '/buy/b1?back=1');
  assert.equal(backTo('/buy/b1?ref=FAN10'), '/buy/b1?ref=FAN10&back=1');
});
