import type { Metadata } from 'next';
import Link from 'next/link';
import { SelectField, TextField } from '@/components/app-ui/field';
import { LocalTime } from '@/components/local-time';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { siteAddress } from '@/lib/handle';
import {
  isToolName,
  TOOL_NAMES,
  TOOLS,
  type ToolStop,
  toolStops,
} from '@/lib/page-tools';
import { database } from '@/lib/sites';
import { requireStaff } from '@/lib/staff-session';
import { start, stop } from './actions';

export const metadata: Metadata = { title: 'Tools on pages' };

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const DONE: Record<string, string> = {
  stopped: 'Stopped. It counts from the next visit to each page.',
  started: 'Started again.',
  'no-why': 'Say why, so the rest of the team knows.',
  'no-page': 'No page has that address.',
  'not-changed': 'That was already started again.',
};

const card =
  'bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-4 border';

function whatWords({ what, handle }: ToolStop) {
  if (what === 'all') return 'Every tool, on every page';
  const tool = what.replace(/^tool:/, '');
  if (isToolName(tool)) return `${TOOLS[tool].name}, on every page`;
  return handle ? `Every tool on ${siteAddress(handle)}` : 'A page that’s gone';
}

/**
 * The Levuche team's switches for the tools on creators' pages
 * (src/lib/page-tools.ts): how many pages use each, and a stop for all of
 * them, one tool, or one page. "Not found" for anyone who isn't staff.
 */
export default async function StaffToolsPage({ searchParams }: Props) {
  await requireStaff();
  const { done } = await searchParams;
  const store = toolStops(await database());
  const [stops, { tools, wishes }] = await Promise.all([
    store.list(),
    store.counts(),
  ]);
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
          Tools on pages
        </h1>
      </div>
      <p role="status" className="m-0 font-semibold empty:hidden">
        {typeof done === 'string' ? (DONE[done] ?? null) : null}
      </p>

      <section aria-labelledby="stopped-now" className={card}>
        <h2 id="stopped-now" className="text-app-heading m-0 font-semibold">
          Stopped now
        </h2>
        {stops.length ? (
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {stops.map((one) => (
              <li
                key={one.what}
                data-tool-stop={one.what}
                className="border-lv-line flex flex-col items-start gap-2 border-t pt-4 first:border-t-0 first:pt-0"
              >
                <span className="font-semibold wrap-anywhere">
                  {whatWords(one)}
                </span>
                <span className="wrap-anywhere">{one.why}</span>
                <span className="text-lv-text-2 text-app-small">
                  <LocalTime iso={one.at} />
                </span>
                <form action={start}>
                  <input type="hidden" name="what" value={one.what} />
                  <PressOnce
                    busy="Starting…"
                    aria-label={`Start again: ${whatWords(one)}`}
                    className={buttonClasses('outline')}
                  >
                    Start again
                  </PressOnce>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0">Nothing is stopped.</p>
        )}
      </section>

      <section aria-labelledby="stop-tools" className={card}>
        <h2 id="stop-tools" className="text-app-heading m-0 font-semibold">
          Stop tools
        </h2>
        <p className="m-0">
          Pages stop loading them from the next visit. Owners see “Stopped by
          Levuche” and keep their IDs.
        </p>
        <form
          action={stop}
          data-stop-tools
          className="flex max-w-120 flex-col gap-4"
        >
          <SelectField label="What to stop" name="which" defaultValue="page">
            <option value="page">Every tool on one page</option>
            {TOOL_NAMES.map((tool) => (
              <option key={tool} value={tool}>
                {TOOLS[tool].name}, on every page
              </option>
            ))}
            <option value="all">Every tool, on every page</option>
          </SelectField>
          <TextField
            label="Page address"
            hint="Only for one page, such as maya.levuche.page."
            name="handle"
            optional
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <TextField
            label="Why"
            hint="Only the team sees this."
            name="why"
            required
            maxLength={300}
          />
          <PressOnce
            busy="Stopping…"
            className={buttonClasses('primary', 'self-start')}
          >
            Stop
          </PressOnce>
        </form>
      </section>

      <section aria-labelledby="in-use" className={card}>
        <h2 id="in-use" className="text-app-heading m-0 font-semibold">
          In use
        </h2>
        <dl
          data-tool-counts
          className="m-0 grid grid-cols-[1fr_auto] gap-x-6 gap-y-2"
        >
          {TOOL_NAMES.map((tool) => (
            <div key={tool} className="contents">
              <dt>{TOOLS[tool].name}</dt>
              <dd className="m-0 text-end tabular-nums">
                {tools[tool]} {tools[tool] === 1 ? 'page' : 'pages'}
              </dd>
            </div>
          ))}
          <dt className="border-lv-line border-t pt-2">
            Want tools without a domain
          </dt>
          <dd className="border-lv-line m-0 border-t pt-2 text-end tabular-nums">
            {wishes} {wishes === 1 ? 'page' : 'pages'}
          </dd>
        </dl>
      </section>
    </main>
  );
}
