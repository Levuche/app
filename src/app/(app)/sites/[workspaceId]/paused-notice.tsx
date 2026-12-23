import { Banner } from '@/components/app-ui';
import { PressOnce } from '@/components/press-once';
import { fieldBox } from '@/lib/app-ui';
import { buttonClasses } from '@/lib/button';
import { MAX_NOTE, REPORT_REASONS, type ReportReason } from '@/lib/moderation';
import { askToLookAgain } from './actions';

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', {
    dateStyle: 'long',
    timeZone: 'UTC',
  });

/**
 * Why the Levuche team paused this site (#33), and a way for its admins and
 * editors to ask the team to look again, once per pause. A white card on the
 * canvas (#949), with the request once sent shown as a success line.
 */
export function PausedNotice({
  workspaceId,
  notice,
  canAppeal,
}: {
  workspaceId: string;
  notice: {
    reason: ReportReason | null;
    note: string | null;
    pausedAt: string | null;
    appealedAt: string | null;
  };
  canAppeal: boolean;
}) {
  return (
    <section
      aria-labelledby="paused"
      data-paused-notice
      className="font-app text-app-body bg-lv-surface border-lv-line rounded-app-lg text-lv-text-2 flex flex-col gap-3 border p-4"
    >
      <h2 id="paused" className="text-app-heading text-lv-text m-0">
        The Levuche team paused your page
      </h2>
      <p className="m-0">
        {notice.reason
          ? `Someone reported it, and we paused it for: ${REPORT_REASONS[notice.reason].toLowerCase()}.`
          : 'Someone reported it, and we paused it while we look.'}{' '}
        Visitors see that it isn’t available. Your draft and versions are all
        kept.
      </p>
      {notice.note ? (
        <p className="m-0 break-words whitespace-pre-line">
          <span className="text-lv-text font-semibold">Our note:</span>{' '}
          {notice.note}
        </p>
      ) : null}
      {notice.appealedAt ? (
        <Banner
          tone="ok"
          title={`We got your request on ${when(notice.appealedAt)}, and we’ll look again.`}
        />
      ) : canAppeal ? (
        <form action={askToLookAgain} className="flex flex-col gap-3">
          <input type="hidden" name="workspaceId" value={workspaceId} />
          <div className="grid gap-1">
            <label
              htmlFor="appeal"
              className="text-app-label text-lv-text font-semibold"
            >
              If you think this is a mistake, tell us why and we’ll look again.
            </label>
            <textarea
              id="appeal"
              name="note"
              required
              rows={3}
              maxLength={MAX_NOTE}
              aria-describedby="appeal-hint"
              className={`${fieldBox} py-2`}
            />
            <p id="appeal-hint" className="text-app-small text-lv-text-3 m-0">
              Up to {MAX_NOTE} characters.
            </p>
          </div>
          <PressOnce
            busy="Sending…"
            className={buttonClasses('primary', 'self-start')}
          >
            Ask us to look again
          </PressOnce>
        </form>
      ) : (
        <p className="text-app-small text-lv-text-3 m-0">
          An admin or editor of this page can ask us to look again.
        </p>
      )}
    </section>
  );
}
