'use client';

import { useRef } from 'react';
import { PressOnce } from '@/components/press-once';
import { DialogActions, Sheet } from '@/components/sheet';
import { buttonClasses } from '@/lib/button';
import { discardChanges } from './actions';

/**
 * Discard changes (#1061), on Publish: the button, and the dialog that
 * says what goes back before anything does. `words` is what the draft
 * changes from the live version ("2 sections and the design"); `seen` is
 * the draft's changed time as this screen shows it, so a draft someone
 * changed since isn't discarded on this press. The safe button has focus
 * when the dialog opens.
 */
export function DiscardChanges({
  workspaceId,
  version,
  words,
  seen,
}: {
  workspaceId: string;
  version: number;
  words: string;
  seen: string;
}) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => sheet.current?.showModal()}
        className={buttonClasses('outline', 'self-start')}
      >
        Discard changes
      </button>
      <Sheet ref={sheet} id="discard-changes" title="Discard your changes?">
        <div className="text-lv-text-2 flex flex-col gap-2">
          <p className="m-0">
            Your draft goes back to version {version}, the one visitors see.
            That puts back {words}.
          </p>
          <p className="m-0">
            You can put your changes back from this screen until the draft is
            changed again.
          </p>
        </div>
        <DialogActions>
          <form method="dialog" className="contents">
            <button
              type="submit"
              // The attribute itself, so showModal() starts here each time.
              ref={(button) => button?.setAttribute('autofocus', '')}
              className={buttonClasses('secondary', 'max-sm:w-full')}
            >
              Keep my changes
            </button>
          </form>
          <form action={discardChanges} className="contents">
            <input type="hidden" name="workspaceId" value={workspaceId} />
            <input type="hidden" name="seen" value={seen} />
            <PressOnce
              className={buttonClasses('danger-fill', 'max-sm:w-full')}
              busy="Discarding…"
            >
              Discard changes
            </PressOnce>
          </form>
        </DialogActions>
      </Sheet>
    </>
  );
}
