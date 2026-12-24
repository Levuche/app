import { WHEN_LIVE, type WhenLive } from '@/lib/when-live';

/** One setting's line on when visitors see a change (#697), WHEN_LIVE. */
export function WhenLiveNote({ when }: { when: WhenLive }) {
  return (
    <p data-when-live={when} className="text-lv-text-2 text-app-small m-0">
      {WHEN_LIVE[when]}
    </p>
  );
}
