'use client';

import { useState } from 'react';
import { SEEN_FIELD } from '@/lib/seen';

/**
 * What a settings form last knew was saved (#437), so its save can refuse
 * to overwrite a teammate's newer change. It starts as the screen was
 * drawn and moves on only when the form's own save answers with what it
 * saved (`answered`, the action's `seen`). A refresh caused by another
 * save on the page doesn't move it, so a teammate's change that arrived
 * meanwhile is never taken as seen.
 */
export function useSeen<T>(initial: T, answered: T | undefined): T {
  const [seen, setSeen] = useState(initial);
  const [last, setLast] = useState(answered);
  if (answered !== last) {
    setLast(answered);
    if (answered !== undefined) setSeen(answered);
  }
  return seen;
}

/**
 * The form's `seen` field: the value useSeen holds, as JSON; `name` for
 * another value sent beside it.
 */
export function SeenField({
  value,
  name = SEEN_FIELD,
}: {
  value: unknown;
  name?: string;
}) {
  return <input type="hidden" name={name} value={JSON.stringify(value)} />;
}
