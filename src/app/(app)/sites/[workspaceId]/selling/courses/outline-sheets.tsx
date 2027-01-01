'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/app-ui/button';
import { Radio } from '@/components/app-ui/choice';
import { Dialog, DialogActions } from '@/components/app-ui/dialog';
import { TextField } from '@/components/app-ui/field';
import { Spinner } from '@/components/app-ui/loading';
import { LocalTime } from '@/components/local-time';
import { type Place, sectionsFor } from '@/lib/courses/builder/outline';
import type { OutlineItem } from '@/lib/courses/builder/outline-queue';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { removedLessons } from './actions';

const WORDS = COURSE_WORDS.outline;

/** Opens a dialog while there is something to show in it. */
function useShown(open: boolean) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (open && !el?.open) el?.showModal();
    if (!open && el?.open) el.close();
  }, [open]);
  return dialog;
}

/** Every section something may go into, by name: far moves in one step. */
export function MoveTo({
  item,
  items,
  onMove,
  onClose,
}: {
  item: OutlineItem | null;
  items: readonly OutlineItem[];
  onMove: (id: string, to: Place) => void;
  onClose: () => void;
}) {
  const dialog = useShown(item !== null);
  const [picked, setPicked] = useState<string>('');
  const places = item ? sectionsFor(items, item.id) : [];
  const chosen = places.find((one) => (one.to.parent ?? '') === picked);
  return (
    <Dialog
      ref={dialog}
      id="move-to"
      title={WORDS.moveTitle(item?.title ?? '')}
      wide
      onClose={() => {
        setPicked('');
        onClose();
      }}
    >
      <div className="flex max-h-[50dvh] flex-col gap-2 overflow-y-auto p-0.5">
        {places.map((one) => (
          <Radio
            key={one.to.parent ?? 'top'}
            name="move-to"
            checked={(one.to.parent ?? '') === picked}
            onChange={() => setPicked(one.to.parent ?? '')}
            label={
              one.to.parent === null
                ? WORDS.moveTop
                : WORDS.moveInto(one.names.join(' › '))
            }
          />
        ))}
        {places.length ? null : <p className="m-0">{WORDS.cantMove}</p>}
      </div>
      <DialogActions>
        <Button onClick={() => dialog.current?.close()}>
          {COURSE_WORDS.create.cancel}
        </Button>
        <Button
          look="primary"
          disabled={!chosen}
          onClick={() => {
            if (item && chosen) onMove(item.id, chosen.to);
            dialog.current?.close();
          }}
        >
          {WORDS.moveGo}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

type Removed = Extract<
  Awaited<ReturnType<typeof removedLessons>>,
  { ok: true }
>['items'];

/** What was taken out of the course, to put back. */
export function RemovedLessons({
  open,
  workspaceId,
  courseId,
  onPutBack,
  onClose,
}: {
  open: boolean;
  workspaceId: string;
  courseId: string;
  onPutBack: (id: string, title: string) => void;
  onClose: () => void;
}) {
  const dialog = useShown(open);
  const [list, setList] = useState<Removed | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let left = false;
    void removedLessons(workspaceId, courseId)
      .catch(() => null)
      .then((answer) => {
        if (left) return;
        if (answer?.ok) {
          setList(answer.items);
          setFailed(null);
        } else setFailed(answer?.message ?? COURSE_WORDS.refused['try-again']);
      });
    return () => {
      left = true;
    };
  }, [open, workspaceId, courseId]);
  return (
    <Dialog
      ref={dialog}
      id="removed-lessons"
      title={WORDS.removedList}
      detail
      onClose={() => {
        setList(null);
        onClose();
      }}
    >
      {failed ? (
        <p role="alert" className="m-0">
          {failed}
        </p>
      ) : list === null ? (
        <Spinner label={WORDS.removedList} />
      ) : list.length === 0 ? (
        <p className="m-0">{WORDS.removedNone}</p>
      ) : (
        <>
          <p className="text-lv-text-2 m-0">{WORDS.removedIntro}</p>
          <ul className="m-0 flex list-none flex-col p-0">
            {list.map((one) => (
              <li
                key={one.id}
                data-removed={one.id}
                className="border-lv-line flex min-w-0 items-center gap-3 border-b py-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="break-words">{one.title}</span>
                  <span className="text-lv-text-2 text-app-small block">
                    {one.inside ? `${WORDS.removedWith(one.inside)} · ` : ''}
                    <LocalTime iso={one.at} />
                  </span>
                </span>
                <Button
                  size="sm"
                  aria-label={`${WORDS.putBack}: ${one.title}`}
                  onClick={() => {
                    onPutBack(one.id, one.title);
                    setList((all) =>
                      (all ?? []).filter((other) => other.id !== one.id)
                    );
                  }}
                >
                  {WORDS.putBack}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>
  );
}

/** What the levels are called: "Week", "Day". */
export function LevelNames({
  open,
  names,
  onSave,
  onClose,
}: {
  open: boolean;
  names: readonly string[];
  onSave: (names: string[]) => void;
  onClose: () => void;
}) {
  const dialog = useShown(open);
  const labels = [WORDS.levels.first, WORDS.levels.second, WORDS.levels.third];
  return (
    <Dialog
      ref={dialog}
      id="level-names"
      title={WORDS.levels.title}
      onClose={onClose}
    >
      {open ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const typed = labels.map((_, i) =>
              String(form.get(`level-${i}`) ?? '').trim()
            );
            // A name stands for its place: none is left out in the middle.
            const last = typed.findIndex((one) => !one);
            onSave(last < 0 ? typed : typed.slice(0, last));
            dialog.current?.close();
          }}
        >
          <p className="text-lv-text-2 m-0">{WORDS.levels.intro}</p>
          {labels.map((label, i) => (
            <TextField
              key={label}
              name={`level-${i}`}
              label={label}
              optional
              maxLength={30}
              defaultValue={names[i] ?? ''}
              placeholder={WORDS.levels.example[i]}
            />
          ))}
          <DialogActions>
            <Button type="button" onClick={() => dialog.current?.close()}>
              {COURSE_WORDS.create.cancel}
            </Button>
            <Button type="submit" look="primary">
              {WORDS.levels.save}
            </Button>
          </DialogActions>
        </form>
      ) : null}
    </Dialog>
  );
}
