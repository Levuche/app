// Every button that sends a server action shows that it was pressed and
// can't be pressed again meanwhile (src/components/press-once.tsx). Read from
// the code: a new form with a plain submit button fails here. Run with
// `npm test`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('..', import.meta.url));

test('a button that sends an action holds and says so while it is sent', () => {
  const plain: string[] = [];
  let forms = 0;
  for (const path of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!path.endsWith('.tsx')) continue;
    const code = readFileSync(join(src, path), 'utf8');
    for (const [form] of code.matchAll(
      /<(?:form|BuyForm)\b(?:(?!<\/(?:form|BuyForm)>)[^])*<\/(?:form|BuyForm)>/g
    )) {
      // An address (GET filters, a preview in its own tab) has no action.
      if (
        !form.startsWith('<BuyForm') &&
        (!/^<form\b[^>]*?\saction=\{/.test(form) ||
          /^<form\b[^>]*?\saction=\{(?:`|base\b)/.test(form))
      )
        continue;
      forms++;
      for (const [button] of form.matchAll(
        /<(?:button|Button)\b(?:(?!<\/(?:button|Button)>)[^])*/g
      ))
        if (
          /type="submit"/.test(button) &&
          !/disabled=\{|loading=\{|aria-busy=\{/.test(button)
        )
          plain.push(`${path}: ${button.replace(/\s+/g, ' ').slice(0, 120)}`);
    }
  }
  assert.ok(forms > 50, `${forms} forms found`);
  assert.deepEqual(plain, []);
});
