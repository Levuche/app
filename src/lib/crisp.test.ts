// Crisp live chat, loaded only when asked for (#203). Run with `npm test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crispWebsiteId, endChat, openChat } from './crisp.ts';

const ID = '01234567-89ab-cdef-0123-456789abcdef';

function fakeScope() {
  const scripts: { src: string; async: boolean }[] = [];
  const scope = {
    $crisp: undefined as { push: (c: unknown[]) => void } | undefined,
    CRISP_WEBSITE_ID: undefined as string | undefined,
    document: {
      createElement: () => ({ src: '', async: false }),
      head: {
        appendChild: (s: { src: string; async: boolean }) => scripts.push(s),
      },
    } as unknown as Pick<Document, 'createElement' | 'head'>,
  };
  return {
    scope,
    scripts,
    commands: () => scope.$crisp as unknown as unknown[][],
  };
}

test('the chat is off unless the website id is set and looks right', () => {
  assert.equal(crispWebsiteId(undefined), null);
  assert.equal(crispWebsiteId(' '), null);
  assert.equal(crispWebsiteId('not-an-id'), null);
  assert.equal(crispWebsiteId(` ${ID.toUpperCase()} `), ID);
});

test('nothing loads until the chat is opened, then it loads once', () => {
  const { scope, scripts, commands } = fakeScope();
  endChat(scope);
  assert.equal(scope.$crisp, undefined);
  openChat(ID, 'user_1', scope);
  openChat(ID, 'user_1', scope);
  assert.equal(scripts.length, 1);
  assert.equal(scripts[0].src, 'https://client.crisp.chat/l.js');
  assert.equal(scope.CRISP_WEBSITE_ID, ID);
  const sent = commands();
  assert.deepEqual(sent[0], ['safe', true]);
  assert.ok(sent.some((c) => c[0] === 'do' && c[1] === 'chat:open'));
});

test('Crisp gets the account id only, and sign-out resets the session', () => {
  const { scope, commands } = fakeScope();
  openChat(ID, 'user_1', scope);
  const data = commands().filter((c) => c[1] === 'session:data');
  assert.deepEqual(data, [['set', 'session:data', [[['account', 'user_1']]]]]);
  assert.ok(!JSON.stringify(commands()).includes('user:email'));
  endChat(scope);
  assert.ok(commands().some((c) => c[1] === 'session:reset'));
});

test('signed out, the chat opens without an id', () => {
  const { scope, commands } = fakeScope();
  openChat(ID, null, scope);
  assert.ok(!commands().some((c) => c[1] === 'session:data'));
});
