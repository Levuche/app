import { StatusChip } from '@/components/app-ui';
import type { ChipTone } from '@/lib/app-ui';
import { STATUS_NAMES, type LeadStatus } from '@/lib/leads';

// Where the work stands, as the app's status chips (app#860): done well,
// under way, nothing to do, or stopped for good.
const TONES = {
  good: 'ok',
  busy: 'draft',
  quiet: 'plain',
  bad: 'fix',
} as const satisfies Record<string, ChipTone>;

const TONE_OF: Record<LeadStatus, keyof typeof TONES> = {
  researched: 'quiet',
  qualified: 'busy',
  page_created: 'busy',
  page_ready: 'busy',
  showcase_ready: 'busy',
  messaged: 'busy',
  replied: 'good',
  claimed: 'good',
  rejected: 'quiet',
  on_hold: 'quiet',
  not_reachable: 'quiet',
  declined: 'quiet',
  expired: 'quiet',
  do_not_contact: 'bad',
};

/** A lead's status as a small label, coloured by where the work stands. */
export function StatusPill({ status }: { status: LeadStatus }) {
  return (
    <span data-status={status} className="inline-flex">
      <StatusChip tone={TONES[TONE_OF[status]]}>
        {STATUS_NAMES[status]}
      </StatusChip>
    </span>
  );
}
