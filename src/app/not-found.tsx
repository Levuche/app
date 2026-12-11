import { ButtonLink, EmptyState } from '@/components/app-ui';
import { PageShell } from '@/components/page-shell';

/**
 * A page outside the app shell that isn't here (app#842). Inside the
 * shell, (main)/not-found.tsx keeps the menu instead.
 */
export default function NotFound() {
  return (
    <PageShell>
      <EmptyState
        kind="no-results"
        title="Page not found"
        headingLevel={1}
        className="bg-lv-surface border-lv-line rounded-app-lg border"
        actions={<ButtonLink href="/">Go to your dashboard</ButtonLink>}
      >
        <p className="m-0">That page isn&apos;t here. It may have moved.</p>
      </EmptyState>
    </PageShell>
  );
}
