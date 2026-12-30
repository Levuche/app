'use client';

import Link from 'next/link';
import { useSay } from '@/components/app-words';
import type { FirstStep } from '@/lib/first-steps';

/**
 * A slim line above the sections until the page is first published (#18):
 * what to do here, how far along the creator is, and a way back to the full
 * list on Home. It counts from the sections as they are now, so it moves as
 * soon as a link is added. Quiet on purpose: Publish is the one main button.
 */
export function SetupStrip({
  workspaceId,
  steps,
}: {
  workspaceId: string;
  steps: FirstStep[];
}) {
  const say = useSay();
  const done = steps.filter((step) => step.done).length;
  return (
    <div
      data-setup-strip
      className="bg-lv-surface-2 rounded-app-lg flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
    >
      <p className="m-0 font-semibold">
        {say('Fill in your page, then publish.')}
      </p>
      <p className="text-lv-text-2 text-app-small m-0" data-setup-count>
        {say('{done} of {all} steps done', { done, all: steps.length })}
      </p>
      <Link
        href={`/sites/${workspaceId}`}
        className="text-lv-link text-app-small inline-flex min-h-11 items-center font-semibold underline underline-offset-4"
      >
        {say('See your steps')}
      </Link>
    </div>
  );
}
