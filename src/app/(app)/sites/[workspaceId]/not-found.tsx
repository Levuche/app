import { PageGone } from '@/components/pages-on';
import { requireUser } from '@/lib/buildbase';

/**
 * A page that isn't there for the signed-in person (#437): either it never
 * was theirs, or they've been taken off its team since they last opened it
 * here. PageGone tells the two apart from this browser alone.
 */
export default async function SiteNotFound() {
  const user = await requireUser();
  return (
    <main className="px-gutter max-w-layout py-page mx-auto flex w-full flex-1 flex-col gap-4">
      <PageGone userId={user.id} />
    </main>
  );
}
