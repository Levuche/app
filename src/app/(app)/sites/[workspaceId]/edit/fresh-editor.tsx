'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';

/** The server renders of the editor that this tab has already shown. */
const shown = new Set<string>();

/**
 * Keeps the editor true to the saved draft when the creator comes back to
 * it. Next.js draws a page it has shown before from its own copy on Back and
 * Forward, and that copy holds the sections as they were when it was read,
 * not as they were saved since: a removed section would be back, and
 * changes to it would fail. `rendered` names each server render, so one
 * shown before is such a copy: the page is read again, and the editor is
 * drawn afresh from it. Any other refresh (a rename in Buildbase's screens)
 * leaves the editor as it is, with whatever is being typed.
 *
 * The built-in AI changes the draft beside the editor (editor-with-ai.tsx):
 * `held` keeps the editor still while it does, and a higher `changed` has
 * the page read again the same way.
 */
export function FreshEditor({
  rendered,
  held = false,
  changed = 0,
  children,
}: {
  /** A new id for each time the server renders the editor's page. */
  rendered: string;
  /** Something else is changing the draft: nothing here can be, meanwhile. */
  held?: boolean;
  /** How many times something else has changed the draft. */
  changed?: number;
  children: ReactNode;
}) {
  const router = useRouter();
  /** The render the editor was drawn from. */
  const [drawn, setDrawn] = useState(rendered);
  /** Shown before, so read again: waiting for the page as it is now. */
  const [stale, setStale] = useState(() => shown.has(rendered));

  const [seen, setSeen] = useState(changed);

  if (changed !== seen) {
    setSeen(changed);
    setStale(true);
  }

  useEffect(() => {
    if (stale) router.refresh();
  }, [stale, router]);

  // Every render this tab is given, also one that leaves the editor as it
  // is (a publish, a rename), so coming back to it later is caught too.
  useEffect(() => {
    shown.add(rendered);
  }, [rendered]);

  // The page as it was read again: draw the editor from it.
  if (stale && rendered !== drawn) {
    setDrawn(rendered);
    setStale(false);
  }

  // While it's read again, the old copy can't be changed: typing there
  // would be drawn over by the page as it was read.
  return (
    <div
      key={drawn}
      className={
        held
          ? 'flex flex-col gap-6 opacity-60 transition-opacity motion-reduce:transition-none'
          : 'contents'
      }
      inert={stale || held}
      aria-busy={stale || held}
    >
      {children}
    </div>
  );
}
