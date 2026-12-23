import Link from 'next/link';
import { PressOnce } from '@/components/press-once';
import { buttonClasses } from '@/lib/button';
import { lineName, type ChangeLine } from '@/lib/change-lines';
import { discardChange, putChangesBack } from './actions';

/**
 * What changed (#1062), on Publish: one line for each part of the draft
 * that differs from the live version, with See it and, for whoever may
 * edit (`canDiscard`), Discard, which puts back that part alone. `seen` is
 * the draft's changed time as this screen shows it, so a draft someone
 * changed since isn't touched on this press. `putBack` is the last discard
 * while it can still be undone, in words: its button sits above the list,
 * where the line just was.
 *
 * Each line is its own form, so it works before the page's scripts load.
 * See it and Discard sit in one group, so on a narrow screen they move
 * under the line's words together, never one beside them and one below.
 */
export function WhatChanged({
  workspaceId,
  version,
  lines,
  seen,
  canDiscard,
  putBack,
}: {
  workspaceId: string;
  version: number;
  lines: ChangeLine[];
  seen: string;
  canDiscard: boolean;
  putBack: string | null;
}) {
  return (
    <section
      id="changes"
      aria-labelledby="changes-title"
      data-what-changed
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <h2 id="changes-title" className="text-app-heading m-0 font-semibold">
        What changed
      </h2>
      <p className="m-0">
        Your draft differs from version {version}, the one visitors see, in{' '}
        {lines.length === 1 ? 'this part' : `these ${lines.length} parts`}.
        {!canDiscard
          ? ''
          : lines.length === 1
            ? ' Discard it to put that part back as visitors see it.'
            : ' Discard one to put that part back as visitors see it. The rest of your draft stays.'}
      </p>
      {putBack ? (
        <form
          action={putChangesBack}
          data-discarded-changes
          className="border-lv-line rounded-app-md flex flex-wrap items-center gap-x-3 gap-y-2 border p-3"
        >
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <p className="m-0 min-w-0 flex-1 basis-56">{putBack}</p>
          <PressOnce
            className={buttonClasses('outline')}
            busy="Putting them back…"
          >
            Put the changes back
          </PressOnce>
        </form>
      ) : null}
      <ul className="[&>li+li]:border-lv-line m-0 flex list-none flex-col p-0 [&>li]:flex [&>li]:flex-wrap [&>li]:items-center [&>li]:gap-x-3 [&>li]:gap-y-2 [&>li]:py-3 [&>li+li]:border-t">
        {lines.map((line) => (
          <li key={line.key} data-change={line.kind}>
            <span className="flex min-w-0 flex-1 basis-56 flex-col">
              <span className="font-medium [overflow-wrap:anywhere]">
                {line.label}
                {line.holds ? (
                  <span className="text-lv-text-2 font-normal">
                    {' '}
                    · {line.holds}
                  </span>
                ) : null}
              </span>
              <span className="text-lv-text-2 text-app-small">
                {line.what}
                {line.page ? ` on ${line.page}` : ''}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-x-3">
              {line.see ? (
                <Link
                  className={buttonClasses('ghost')}
                  href={`/sites/${workspaceId}/${line.see}`}
                >
                  See it
                  <span className="sr-only">: {lineName(line)}</span>
                </Link>
              ) : null}
              {canDiscard ? (
                <form action={discardChange} className="contents">
                  <input type="hidden" name="workspaceId" value={workspaceId} />
                  <input type="hidden" name="seen" value={seen} />
                  <input type="hidden" name="key" value={line.key} />
                  <PressOnce
                    className={buttonClasses('outline')}
                    busy="Discarding…"
                  >
                    Discard
                    <span className="sr-only">: {lineName(line)}</span>
                  </PressOnce>
                </form>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
