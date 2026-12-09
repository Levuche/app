'use client';

import { useActionState, useId } from 'react';
import {
  OVERRIDE_REASON_MIN,
  SHARE_HOURS,
  SHOWCASE_DAYS,
} from '@/lib/showcase';
import { override, restore, type Restore } from './actions';
import { ConfirmAction } from './confirm-action';

/**
 * Restore on a removed showcase's row (owner, 9 Dec 2026). A removal a
 * signed-in team member made: Restore, for anyone on the team. Anyone
 * else's, which may have been the creator: refused, with Override for a
 * Levuche admin only, which needs a written reason. Either way the page is
 * a showcase again, not permanent, and a new share link is shown once.
 */
export function RestoreButton({
  siteId,
  handle,
  byTeam,
  admin,
}: {
  siteId: string;
  handle: string;
  byTeam: boolean;
  admin: boolean;
}) {
  const [done, action, pending] = useActionState<Restore | null, FormData>(
    byTeam ? restore : override,
    null
  );
  const formId = `restore-${useId().replace(/:/g, '')}`;
  const consequences = (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
      <li>It’s a showcase again, not permanent, with its old end date.</li>
      <li>
        If that date has passed, it ends {SHOWCASE_DAYS} days from now instead.
      </li>
      <li>You get a new link that works for {SHARE_HOURS} hours.</li>
      <li>The log keeps who did it, when and why.</li>
    </ul>
  );
  return (
    <div className="flex flex-col gap-2" data-showcase-restore>
      <form id={formId} action={action} hidden>
        <input type="hidden" name="siteId" value={siteId} />
      </form>
      {byTeam ? (
        <ConfirmAction
          label={pending ? 'Restoring…' : 'Restore'}
          look="primary"
          title="Restore this showcase?"
          phrase={handle}
          formId={formId}
          confirmLabel="Restore"
          reason={{ label: 'Why are you restoring it?', min: 3 }}
        >
          <p className="m-0">
            A Levuche team member removed it from a share link.
          </p>
          {consequences}
        </ConfirmAction>
      ) : (
        <>
          <p className="text-small text-lv-text-2 m-0 max-w-60">
            Removed by someone not signed in as the team, maybe the creator. It
            can’t be restored.
          </p>
          {admin ? (
            <ConfirmAction
              label={pending ? 'Overriding…' : 'Override removal'}
              look="quiet"
              title="Override a removal that may be the creator’s?"
              phrase={handle}
              formId={formId}
              confirmLabel="Override and restore"
              danger
              reason={{
                label: 'Why is this right?',
                min: OVERRIDE_REASON_MIN,
                hint: `At least ${OVERRIDE_REASON_MIN} characters. Say who asked and how you know it wasn’t the creator.`,
              }}
            >
              <p className="m-0 font-semibold">
                Someone who wasn’t signed in as the Levuche team removed this
                page. It may have been the creator asking for it to come down.
              </p>
              {consequences}
            </ConfirmAction>
          ) : null}
        </>
      )}
      <div role="status" className="flex max-w-80 flex-col gap-1 empty:hidden">
        {done?.link ? (
          <>
            <input
              readOnly
              value={done.link}
              aria-label="The new share link"
              onFocus={(event) => event.currentTarget.select()}
              data-share-link
              className="border-lv-field-border bg-lv-bg text-lv-text rounded-tile border-2 p-3 font-[inherit]"
            />
            <span className="text-small">
              It’s a showcase again. This link works for {SHARE_HOURS} hours and
              isn’t shown again. Reload to see it in the table.
            </span>
          </>
        ) : done?.error ? (
          <span className="font-semibold">{done.error}</span>
        ) : null}
      </div>
    </div>
  );
}
