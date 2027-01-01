import type { Metadata } from 'next';
import Link from 'next/link';
import { Radio } from '@/components/app-ui/choice';
import { TextField } from '@/components/app-ui/field';
import { LocalTime } from '@/components/local-time';
import { PressOnce } from '@/components/press-once';
import type { Trouble } from '@/lib/ai/chat';
import { PROVIDER_IDS, type ProviderId, PROVIDERS } from '@/lib/ai/providers';
import {
  type AiResults,
  aiStore,
  ASKS_A_DAY,
  dayCapCents,
} from '@/lib/ai/store';
import { buttonClasses } from '@/lib/button';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { saveAi } from './actions';
import { Shares } from './shares';

export const metadata: Metadata = { title: 'Built-in AI' };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const DONE: Record<string, string> = {
  saved: 'Saved. It counts from the next request.',
  'bad-share': 'Each share is a whole number from 0 to 100. Nothing was saved.',
  'bad-cap':
    'The limit is an amount in dollars, up to 1000. Nothing was saved.',
};

const DAYS = [7, 30, 90] as const;

const RESTING: Readonly<Record<Trouble, string>> = {
  credit: 'No AI credit in Cloudflare yet, so its requests go to the others.',
  busy: 'Too busy just now, so its requests go to the others.',
  gone: 'Cloudflare no longer offers this model. Its requests go to the others.',
  refused: 'It declined a request.',
  error: 'It gave an error just now, so its requests go to the others.',
};

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex min-w-0 flex-col gap-4 border';
const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';
const number = 'py-2 pr-4 text-right whitespace-nowrap tabular-nums';

/** Millionths of a dollar, in dollars: small amounts keep their size. */
const dollars = (micros: number) => {
  const amount = micros / 1_000_000;
  return amount.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: amount > 0 && amount < 1 ? 4 : 2,
  });
};

const percent = (part: number, all: number) =>
  all ? `${Math.round((part / all) * 100)}%` : 'None yet';

/** What the table compares, one row each, one column an AI. */
const ROWS: readonly { name: string; value: (row: AiResults) => string }[] = [
  {
    name: 'Requests answered',
    value: (row) => row.requests.toLocaleString('en'),
  },
  {
    name: 'Cost in all',
    value: (row) => dollars(row.costMicros),
  },
  {
    name: 'Cost a request',
    value: (row) =>
      row.requests ? dollars(row.costMicros / row.requests) : 'None yet',
  },
  {
    name: 'Cost of 1,000 requests',
    value: (row) =>
      row.requests
        ? dollars((row.costMicros / row.requests) * 1000)
        : 'None yet',
  },
  { name: 'Finished', value: (row) => percent(row.done, row.requests) },
  {
    name: 'Time it took',
    value: (row) => (row.ms ? `${(row.ms / 1000).toFixed(1)} s` : 'None yet'),
  },
  {
    name: 'Changes our checks turned down',
    value: (row) => percent(row.turnedDown, row.turnedDown + row.changes),
  },
  {
    name: 'Undone by the person',
    value: (row) => percent(row.undone, row.requests),
  },
  {
    name: 'Said good, not good',
    value: (row) => `${row.liked}, ${row.disliked}`,
  },
  {
    name: 'Tokens read, written',
    value: (row) =>
      `${row.tokensIn.toLocaleString('en')}, ${row.tokensOut.toLocaleString('en')}`,
  },
];

/**
 * The Levuche team's screen for the built-in AI (docs/BUILT-IN-AI.md): each
 * AI's share of the requests, who sees the box, the spending limit, and what
 * each AI cost and how well it did. "Not found" for anyone who isn't staff.
 */
export default async function StaffAiPage({ searchParams }: Props) {
  await requireStaff();
  const params = await searchParams;
  const days = DAYS.find((one) => String(one) === params.days) ?? 30;
  const now = new Date();
  const store = aiStore(await database());
  const [settings, spent, results] = await Promise.all([
    store.settings(),
    store.spent(now),
    store.results(new Date(now.getTime() - days * 86_400_000).toISOString()),
  ]);
  const weights = Object.fromEntries(
    PROVIDER_IDS.map((id) => [
      id,
      settings.providers.find((one) => one.id === id)?.weight ?? 0,
    ])
  ) as Record<ProviderId, number>;
  const resting = settings.providers.filter(
    (one) =>
      one.weight > 0 &&
      one.restingFor &&
      one.restingUntil &&
      Date.parse(one.restingUntil) > now.getTime()
  );
  const total = results.reduce((sum, row) => sum + row.requests, 0);
  const capMicros = settings.monthCapCents * 10_000;
  return (
    <main className="font-app max-w-app-content mx-auto flex w-full flex-1 flex-col gap-6 p-4 md:p-6">
      <div className="flex flex-col gap-2">
        <Link
          href="/staff"
          className="text-app-small self-start font-semibold underline"
        >
          Back to Reports and pauses
        </Link>
        <h1 className="font-app-display text-app-display text-lv-text m-0 font-semibold">
          Built-in AI
        </h1>
        <p className="m-0">
          People type what they want above their page and an AI makes it.
          Requests are divided between these AIs, so you can see which costs
          less and which does better.
        </p>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {typeof params.done === 'string' ? (DONE[params.done] ?? null) : null}
      </p>

      <form action={saveAi} data-ai-settings className={card}>
        <h2 className="text-app-heading m-0 font-semibold">
          Who answers the requests
        </h2>
        <Shares key={JSON.stringify(weights)} weights={weights} />
        {resting.length ? (
          <ul data-ai-resting className="m-0 flex list-none flex-col gap-1 p-0">
            {resting.map((one) => (
              <li key={one.id}>
                <span className="font-semibold">{PROVIDERS[one.id].name}:</span>{' '}
                {RESTING[one.restingFor!]}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="text-lv-text-2 text-app-small m-0">
          Claude and OpenAI are paid from AI credit you load in Cloudflare,
          under AI, AI Gateway. Until there is some, Cloudflare’s own AI answers
          for them.
        </p>

        <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="text-app-label mb-1 p-0">Who sees the box</legend>
          <Radio
            name="open"
            value="team"
            label="Only the Levuche team"
            hint="Until the privacy page names Anthropic and OpenAI."
            defaultChecked={settings.openTo === 'team'}
          />
          <Radio
            name="open"
            value="everyone"
            label="Everyone who can edit a page, guests too"
            hint={`Up to ${ASKS_A_DAY} requests a person a day.`}
            defaultChecked={settings.openTo === 'everyone'}
          />
        </fieldset>

        <TextField
          label="Most to spend a month"
          name="cap"
          prefix="$"
          inputMode="decimal"
          required
          defaultValue={(settings.monthCapCents / 100).toFixed(2)}
          hint={`The AI stops for everyone when it’s reached, and at ${dollars(dayCapCents(settings.monthCapCents) * 10_000)} in one day.`}
        />
        <div className="flex flex-wrap items-center gap-3">
          <PressOnce busy="Saving…" className={buttonClasses('primary')}>
            Save
          </PressOnce>
          {settings.changedAt ? (
            <span className="text-lv-text-2 text-app-small">
              Last changed <LocalTime iso={settings.changedAt} />
            </span>
          ) : null}
        </div>
      </form>

      <section aria-labelledby="ai-spent" className={card}>
        <h2 id="ai-spent" className="text-app-heading m-0 font-semibold">
          Spent this month
        </h2>
        <p className="text-app-title m-0 font-semibold tabular-nums">
          <span data-ai-spent>{dollars(spent.month)}</span>{' '}
          <span className="text-lv-text-2 text-app-body font-normal">
            of {dollars(capMicros)}, {dollars(spent.day)} today
          </span>
        </p>
        <div
          aria-hidden
          className="bg-lv-surface-2 rounded-app-sm h-2 overflow-hidden"
        >
          <span
            className="bg-lv-primary block h-full"
            style={{
              width: `${capMicros ? Math.min(100, (spent.month / capMicros) * 100) : 0}%`,
            }}
          />
        </div>
        <p className="text-lv-text-2 text-app-small m-0">
          Counted from each AI’s tokens at its own price. The real bill is a
          little lower for Cloudflare’s AI, which has a free amount each day,
          and 5% higher for the other two, which is Cloudflare’s fee on credit.
        </p>
      </section>

      <section aria-labelledby="ai-results" className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="ai-results" className="text-app-heading m-0 font-semibold">
            Side by side
          </h2>
          <nav aria-label="Days shown" className="flex gap-4">
            {DAYS.map((one) => (
              <Link
                key={one}
                href={`/staff/ai?days=${one}`}
                aria-current={one === days ? 'page' : undefined}
                className={one === days ? 'font-semibold' : link}
              >
                {one} days
              </Link>
            ))}
          </nav>
        </div>
        {total === 0 ? (
          <p className="m-0">
            No requests in these days. Open a page’s editor and ask for
            something.
          </p>
        ) : (
          /* On a phone the table scrolls sideways, so the keyboard can reach it. */
          <div
            className="overflow-x-auto"
            role="region"
            aria-label="Results by AI"
            tabIndex={0}
          >
            <table data-ai-results className="w-full border-collapse text-left">
              <thead className="text-lv-text-2 text-app-small">
                <tr>
                  <th scope="col" className="py-2 pr-4">
                    Last {days} days
                  </th>
                  {results.map((row) => (
                    <th
                      key={row.id}
                      scope="col"
                      className="min-w-32 py-2 pr-4 text-right"
                    >
                      {PROVIDERS[row.id].name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ROWS.map(({ name, value }) => (
                  <tr key={name} className="border-lv-line border-t">
                    <th scope="row" className="min-w-36 py-2 pr-4 font-normal">
                      {name}
                    </th>
                    {results.map((row) => (
                      <td key={row.id} data-ai={row.id} className={number}>
                        {value(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-lv-text-2 text-app-small m-0">
          Only numbers are kept. What people type and what the AI answers isn’t.
        </p>
      </section>
    </main>
  );
}
