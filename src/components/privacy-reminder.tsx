import Link from 'next/link';

const SAY = {
  sells:
    'Your page sells to visitors. Add your Privacy policy before it goes live, so buyers know how you use their details.',
  collects:
    'Your page asks visitors for their details. Add your Privacy policy before it goes live, so they know how you use them.',
};

/**
 * A reminder (#10), on the editor and the Publish screen, to link a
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
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-card p-card m-0"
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
