import { sayHere } from '@/lib/app-words/here';
import { Fragment } from 'react';
import Link from 'next/link';
import { StatusChip } from '@/components/app-ui/status';
import { buttonClasses } from '@/lib/button';

/** How many rows a list on Publish shows before the rest is folded. */
export const ROWS_SHOWN = 5;

interface SectionRow {
  /** The section to open in the editor; null for the page's background. */
  blockId: string | null;
  /** The section's name in the editor. */
  label: string;
  /** The page it's on, when the site has several. */
  page?: { id: string; title: string };
  /** Where Change goes, for a row that isn't a section of a page. */
  to?: string;
  /** What's there, in plain words. */
  what?: string[];
}

/** `rows` in their order, together by page. */
function byPage(rows: SectionRow[]) {
  const groups: { id: string; title?: string; rows: SectionRow[] }[] = [];
  for (const row of rows) {
    const id = row.page?.id ?? '';
    const last = groups.at(-1);
    if (last?.id === id) last.rows.push(row);
    else groups.push({ id, title: row.page?.title, rows: [row] });
  }
  return groups;
}

/**
 * Sections of the draft to look at, on Publish (#1500), each with its
 * button into the editor. On a site with several pages they're grouped by
 * page, and a long list shows its first few and folds the rest, so a site
 * with ten full pages stays a short screen.
 */
export async function SectionRows({
  rows,
  chip,
  kind,
  workspaceId,
  editable,
}: {
  rows: SectionRow[];
  chip?: string;
  /** Marks each row for the tests, as data-row. */
  kind: string;
  workspaceId: string;
  editable: boolean;
}) {
  const say = await sayHere();
  const list = (some: SectionRow[]) =>
    byPage(some).map((group, at) => (
      <Fragment key={`${group.id}:${at}`}>
        {group.title ? (
          <p className="text-lv-text-2 text-app-small mt-2 mb-0 font-semibold [overflow-wrap:anywhere]">
            {group.title}
          </p>
        ) : null}
        <ul className="[&>li+li]:border-lv-line m-0 flex list-none flex-col p-0 [&>li]:flex [&>li]:flex-wrap [&>li]:items-center [&>li]:gap-x-3 [&>li]:gap-y-2 [&>li]:py-3 [&>li+li]:border-t">
          {group.rows.map((row) => (
            <li key={row.blockId ?? 'background'} data-row={kind}>
              {chip ? <StatusChip tone="draft">{say(chip)}</StatusChip> : null}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-medium">{say(row.label)}</span>
                {row.what ? (
                  <span className="text-lv-text-2 text-app-small">
                    {row.what.map((one) => say(one)).join(' ')}
                  </span>
                ) : null}
              </span>
              {editable ? (
                <Link
                  className={buttonClasses('outline', 'h-8 px-3')}
                  href={
                    row.to ??
                    `/sites/${workspaceId}/edit?${row.blockId ? `block=${row.blockId}` : 'tab=design'}`
                  }
                >
                  {say('Change {name}', {
                    name: say(row.label).toLowerCase(),
                  })}
                  {row.page ? (
                    <span className="sr-only"> on {row.page.title}</span>
                  ) : null}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      </Fragment>
    ));
  // One more than fits isn't worth a press.
  const shown = rows.length > ROWS_SHOWN + 1 ? ROWS_SHOWN : rows.length;
  const rest = rows.slice(shown);
  return (
    <div data-section-rows>
      {list(rows.slice(0, shown))}
      {rest.length ? (
        <details className="border-lv-line border-t">
          <summary className="text-lv-link cursor-pointer py-3 font-semibold">
            {say('Show {count} more', { count: rest.length })}
          </summary>
          {list(rest)}
        </details>
      ) : null}
    </div>
  );
}
