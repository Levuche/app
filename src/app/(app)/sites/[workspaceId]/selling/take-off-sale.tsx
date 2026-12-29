'use client';

import type { ItemView } from '@buildbase/sdk/react';
import { useEffect, useRef, useState } from 'react';
import { Checkbox } from '@/components/app-ui/choice';
import { useToast } from '@/components/app-ui/toast';
import { DialogActions, Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { endMembersOf } from './members/actions';

const WORDS = CREATOR_SELLING_WORDS.productsTable.sheet.membership.off;

/**
 * Take off sale while people pay for a membership (#386): whether theirs
 * end with it, which is ticked. Off sale first, as the person signed in,
 * then their memberships, by Levuche; the second can be tried again on its
 * own. Closed while `members` is undefined; null when nobody could count.
 */
export function TakeOffSale({
  workspaceId,
  itemId,
  members,
  archive,
  onClose,
  onDone,
}: {
  workspaceId: string;
  itemId: string;
  members: number | null | undefined;
  /** Takes it off sale; undefined when that was refused. */
  archive: () => Promise<ItemView | null | undefined>;
  onClose: () => void;
  onDone: (item: ItemView | null) => void;
}) {
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [end, setEnd] = useState(true);
  const [busy, setBusy] = useState<'off' | 'end' | null>(null);
  const [failed, setFailed] = useState(false);
  /** Off sale already, as Buildbase answered it: only the ending is left. */
  const [gone, setGone] = useState<ItemView | null>(null);
  const open = members !== undefined;
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const closed = () => {
    if (!open) return;
    onClose();
    if (gone) onDone(gone);
    setGone(null);
    setFailed(false);
    setEnd(true);
  };
  const go = async () => {
    setFailed(false);
    let item = gone;
    if (!item) {
      setBusy('off');
      item = (await archive()) ?? null;
      if (!item) {
        // The form behind says why Buildbase refused.
        setBusy(null);
        onClose();
        return;
      }
    }
    if (end) {
      setBusy('end');
      const done = await endMembersOf(workspaceId, itemId).catch(() => null);
      if (!done) {
        setGone(item);
        setFailed(true);
        setBusy(null);
        return;
      }
      // The form behind says it's off sale; this, what became of them.
      if (done.left) toast.show(WORDS.rest);
      else if (done.ended) toast.show(WORDS.ended(done.ended));
    }
    setBusy(null);
    setGone(null);
    onClose();
    onDone(item);
  };

  return (
    <Sheet
      ref={dialog}
      id="membership-off"
      title={WORDS.title}
      onClose={closed}
    >
      <p className="m-0">
        {members ? WORDS.count(members) : WORDS.some} {WORDS.new}
      </p>
      <Checkbox
        label={<span className="font-semibold">{WORDS.end}</span>}
        checked={end}
        disabled={busy !== null || gone !== null}
        onChange={(event) => setEnd(event.target.checked)}
        data-membership-off-end
      />
      <p className="text-lv-text-2 m-0" data-membership-off-hint>
        {end ? WORDS.endHint : WORDS.stay}
      </p>
      {failed ? (
        <p role="alert" className="m-0" data-membership-off-failed>
          {WORDS.failed}
        </p>
      ) : null}
      <DialogActions>
        {gone ? null : (
          <button
            type="button"
            className={buttonClasses('outline')}
            disabled={busy !== null}
            onClick={() => dialog.current?.close()}
          >
            {WORDS.keep}
          </button>
        )}
        <button
          type="button"
          className={buttonClasses('primary')}
          disabled={busy !== null}
          aria-busy={busy !== null || undefined}
          onClick={() => void go()}
          data-membership-off-go
        >
          {busy === 'off'
            ? WORDS.going
            : busy === 'end'
              ? WORDS.ending
              : gone
                ? WORDS.again
                : WORDS.go}
        </button>
      </DialogActions>
    </Sheet>
  );
}
