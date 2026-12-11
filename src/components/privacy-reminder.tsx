import Link from 'next/link';
import { PRIVACY_REMINDER_WORDS } from '@/lib/legal';

const SAY = PRIVACY_REMINDER_WORDS;

/**
 * A reminder (#10), on the editor and the Publish screen, to add a
 * Privacy policy when the page sells or collects visitors' details
 * (draftPrivacyReminder in src/lib/publish.ts). It never stops a publish.
 */
export function PrivacyReminder({
  why,
  workspaceId,
}: {
  why: keyof typeof SAY | null;
  workspaceId: string;
}) {
  if (!why) return null;
  return (
    <p
      role="note"
      data-privacy-reminder={why}
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg p-card m-0"
    >
      {SAY[why]}{' '}
      <Link
        href={`/sites/${workspaceId}/policies`}
        className="font-semibold underline underline-offset-4"
      >
        Add your Privacy policy
      </Link>
    </p>
  );
}
