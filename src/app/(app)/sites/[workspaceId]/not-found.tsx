import { PageGone } from '@/components/pages-on';
import { requireUser } from '@/lib/buildbase';

/**
 * A page that isn't there for the signed-in person (#437): either it never
 * was theirs, or they've been taken off its team since they last opened it
 * here. PageGone tells the two apart from this browser alone, and draws it
 * as the screen's state inside the app shell (app#842).
 */
export default async function SiteNotFound() {
  const user = await requireUser();
  return <PageGone userId={user.id} />;
}
