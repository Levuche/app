'use client';

import { Banner } from '@/components/app-ui/banner';
import { Button } from '@/components/app-ui/button';
import { SaveSlot, SaveStatus } from '@/components/app-ui/save-status';
import { COURSE_WORDS } from '@/lib/courses-copy';

/**
 * How saving stands on a screen that saves by itself: the line in the top
 * bar (on a phone, here), why it failed with Try again, and the choice when
 * a teammate changed the same answer.
 */
export function SaveNotes({
  state,
  message,
  clash,
  onAgain,
  onChoose,
}: {
  state: 'saved' | 'saving' | 'error' | 'clash';
  message: string | null;
  /** What both changed, by name. */
  clash: string[] | null;
  onAgain: () => void;
  onChoose: (whose: 'mine' | 'theirs') => void;
}) {
  const status = {
    state: state === 'clash' ? ('error' as const) : state,
    ...(state === 'clash' ? { message: COURSE_WORDS.notSaved } : {}),
  };
  return (
    <>
      <SaveSlot {...status} />
      <SaveStatus {...status} className="justify-start md:hidden" />
      {state === 'error' ? (
        <div
          role="alert"
          data-save-failed
          className="border-lv-danger rounded-app-lg flex flex-wrap items-center justify-between gap-3 border p-3"
        >
          <p className="m-0">{message || COURSE_WORDS.refused['try-again']}</p>
          <Button onClick={onAgain}>{COURSE_WORDS.again}</Button>
        </div>
      ) : null}
      {clash ? (
        <div role="alert" data-clash>
          <Banner
            tone="warn"
            title={COURSE_WORDS.clash.title}
            action={
              <span className="flex flex-wrap gap-2">
                <Button onClick={() => onChoose('theirs')} data-take-theirs>
                  {COURSE_WORDS.clash.theirs}
                </Button>
                <Button
                  look="primary"
                  onClick={() => onChoose('mine')}
                  data-keep-mine
                >
                  {COURSE_WORDS.clash.mine}
                </Button>
              </span>
            }
          >
            {COURSE_WORDS.clash.body(clash.join(', '))}
          </Banner>
        </div>
      ) : null}
    </>
  );
}
