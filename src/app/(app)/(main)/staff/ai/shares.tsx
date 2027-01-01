'use client';

import { useState } from 'react';
import { TextField } from '@/components/app-ui/field';
import { PROVIDER_IDS, type ProviderId, PROVIDERS } from '@/lib/ai/providers';
import { percents } from '@/lib/ai/split';
import { buttonClasses } from '@/lib/button';

const COLOURS: Readonly<Record<ProviderId, string>> = {
  cloudflare: 'bg-lv-primary',
  haiku: 'bg-lv-success',
  luna: 'bg-lv-text-2',
};

const even = { cloudflare: 33, haiku: 33, luna: 33 };
const whole = (text: string) =>
  /^\d{1,3}$/.test(text.trim()) ? Math.min(100, Number(text)) : 0;

/**
 * The shares of the requests, as numbers and as the bar they make, so the
 * team sees what 50 and 25 and 25 comes to before they save it. They needn't
 * add up to 100: 1 and 1 is half each.
 */
export function Shares({
  weights,
}: {
  weights: Readonly<Record<ProviderId, number>>;
}) {
  const [typed, setTyped] = useState(
    () =>
      Object.fromEntries(
        PROVIDER_IDS.map((id) => [id, String(weights[id])])
      ) as Record<ProviderId, string>
  );
  const now = Object.fromEntries(
    PROVIDER_IDS.map((id) => [id, whole(typed[id])])
  ) as Record<ProviderId, number>;
  const shares = percents(now);
  const none = PROVIDER_IDS.every((id) => now[id] === 0);
  const set = (next: Readonly<Record<ProviderId, number>>) =>
    setTyped(
      Object.fromEntries(
        PROVIDER_IDS.map((id) => [id, String(next[id])])
      ) as Record<ProviderId, string>
    );
  return (
    <div className="flex flex-col gap-4">
      <div
        aria-hidden
        data-share-bar
        className="bg-lv-surface-2 rounded-app-sm flex h-3 overflow-hidden"
      >
        {PROVIDER_IDS.map((id) => (
          <span
            key={id}
            className={`${COLOURS[id]} transition-[width] motion-reduce:transition-none`}
            style={{ width: `${shares[id]}%` }}
          />
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {PROVIDER_IDS.map((id) => (
          <TextField
            key={id}
            label={
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden
                  className={`${COLOURS[id]} size-2.5 shrink-0 rounded-full`}
                />
                {PROVIDERS[id].name}
              </span>
            }
            name={`weight-${id}`}
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            step={1}
            required
            value={typed[id]}
            onChange={(event) =>
              setTyped({ ...typed, [id]: event.target.value })
            }
            hint={`${shares[id]}% of requests`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={buttonClasses('outline', 'px-3')}
          onClick={() => set(even)}
        >
          A third each
        </button>
        {PROVIDER_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={buttonClasses('quiet', 'px-3')}
            onClick={() => set({ cloudflare: 0, haiku: 0, luna: 0, [id]: 100 })}
          >
            Only {PROVIDERS[id].name}
          </button>
        ))}
      </div>
      {none ? (
        <p role="status" className="m-0 font-semibold">
          With every share at 0, the AI is off for everyone.
        </p>
      ) : null}
    </div>
  );
}
