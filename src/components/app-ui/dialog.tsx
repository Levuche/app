'use client';

import type { ReactNode, RefObject } from 'react';
import { DialogActions, Sheet } from '../sheet';
import { Button } from './button';

export { Sheet as Dialog, DialogActions };

/**
 * A yes-or-no dialog (app#841): what will happen, then the safe button on
 * the left and the one that does it on the right, named for what it does
 * ("Delete page", never "OK"). `danger` makes that button red. Focus
 * starts on the safe one, so Enter never deletes by accident.
 */
export function ConfirmDialog({
  ref,
  id,
  title,
  children,
  confirm,
  cancel = 'Cancel',
  danger = false,
  busy = false,
  onConfirm,
}: {
  ref: RefObject<HTMLDialogElement | null>;
  id: string;
  title: string;
  children: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Sheet ref={ref} id={id} title={title}>
      <div className="text-lv-text-2 flex flex-col gap-2">{children}</div>
      <DialogActions>
        <Button
          // The attribute itself, so showModal() starts here each time it
          // opens; React's autoFocus only focuses once, on mount.
          ref={(button) => button?.setAttribute('autofocus', '')}
          onClick={() => ref.current?.close()}
        >
          {cancel}
        </Button>
        <Button
          look={danger ? 'danger-fill' : 'primary'}
          loading={busy}
          onClick={onConfirm}
          data-confirm={id}
        >
          {confirm}
        </Button>
      </DialogActions>
    </Sheet>
  );
}
