import { cn } from '@levuche/kit';
import { STATUS_NAMES, type LeadStatus } from '@/lib/leads';

const TONES = {
  good: 'bg-lv-success-bg text-lv-success border-lv-success',
  busy: 'bg-lv-accent-soft text-lv-on-accent-soft border-lv-accent',
  quiet: 'bg-lv-surface-2 text-lv-text-2 border-lv-border',
  bad: 'bg-lv-danger/10 text-lv-danger border-lv-danger-border',
} as const;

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
    <span
      data-status={status}
      className={cn(
        'text-small inline-flex items-center rounded-full border px-2 py-0.5 font-semibold whitespace-nowrap',
        TONES[TONE_OF[status]]
      )}
    >
      {STATUS_NAMES[status]}
    </span>
  );
}
