import {
  ChartIcon,
  ChatIcon,
  BagIcon,
  GearIcon,
  HomeIcon,
  PencilIcon,
  PlayIcon,
} from '@/components/app-icons';
import { RoleChip } from '@/components/role-notice';
import { sayHere } from '@/lib/app-words/here';
import { hasDraftChanges } from '@/lib/db';
import { ANSWERS_VIEW } from '@/lib/forms';
import { SITE_PUBLISH } from '@/lib/permissions';
import { policiesChanged } from '@/lib/policy-store';
import { coursesOn, sellingVisible } from '@/lib/selling/switches';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { type SitePlace, sitePlace } from '@/lib/shell-places';
import { SITE_STATUS } from '@/lib/site-status';
import { database, getSite, sitePolicies } from '@/lib/sites';
import type { ShellItem, ShellPage } from './shell-frame';

const PLACES: { place: SitePlace; label: string; icon: React.ReactNode }[] = [
  { place: 'home', label: 'Home', icon: <HomeIcon /> },
  { place: 'page', label: 'Page', icon: <PencilIcon /> },
  { place: 'stats', label: 'Stats', icon: <ChartIcon /> },
  { place: 'answers', label: 'Answers', icon: <ChatIcon /> },
  {
    place: 'sales',
    label: CREATOR_SELLING_WORDS.sales.tab,
    icon: <BagIcon />,
  },
  {
    place: 'courses',
    label: CREATOR_SELLING_WORDS.area.screens.courses.name,
    icon: <PlayIcon />,
  },
  { place: 'settings', label: 'Settings', icon: <GearIcon /> },
];

/** Whether `error` is Next's "not found", thrown by notFound(). */
const isNotFound = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as { digest?: unknown }).digest === 'NEXT_HTTP_ERROR_FALLBACK;404';

/**
 * What the shell shows for the page at /sites/<id> (app#839): its name and
 * state in the switcher, its places in the menu, Publish, and the person's
 * role. Null when the page isn't theirs to open or is deleted: the screen
 * itself says so (its not-found, #437, or the deleted page's overview), so
 * the shell only stops naming the page. getSite asks Buildbase once per
 * request, shared with the screen.
 */
export async function shellSite(
  workspaceId: string
): Promise<(ShellPage & { userId: string }) | null> {
  let access: Awaited<ReturnType<typeof getSite>>;
  try {
    access = await getSite(workspaceId, true);
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
  const { site, can, allows, role, isOwner, memberNames, userId } = access;
  if (site.status === 'deleted') return null;

  const db = await database();
  const seesAnswers = can(ANSWERS_VIEW);
  const [written, unread] = await Promise.all([
    sitePolicies(workspaceId, site.id),
    // The same count the Answers screen reads, only for those who see them.
    seesAnswers
      ? db
          .prepare(
            'SELECT COUNT(*) AS n FROM form_answers WHERE site_id = ?1 AND read_at IS NULL'
          )
          .bind(site.id)
          .first<{ n: number }>()
          .then((row) => row?.n ?? 0)
          .catch(() => 0)
      : 0,
  ]);
  // Changes visitors don't see yet, as Home and the Publish screen count
  // them: a newer draft, or a policy published since the page went out.
  const changes =
    site.liveVersion !== null &&
    (hasDraftChanges(site) || policiesChanged(written));
  const live = site.status === 'live';
  const showSales = allows('seeSales') && sellingVisible(site, process.env);
  // Under Store for those who have it; a place of its own for an editor, who
  // writes lessons and sees no sales, and a viewer, who reads them.
  const showCourses =
    !showSales && sellingVisible(site, process.env) && coursesOn(process.env);

  const say = await sayHere();
  const places: ShellItem[] = PLACES.filter(
    ({ place }) =>
      (place !== 'sales' || showSales) && (place !== 'courses' || showCourses)
  ).map(({ place, label, icon }) => ({
    key: place,
    label: say(label),
    icon,
    ...sitePlace(workspaceId, place),
    ...(place === 'answers' && unread > 0
      ? { count: unread, countWords: say('new') }
      : {}),
  }));

  return {
    userId,
    workspaceId,
    name: site.name,
    state: say(
      changes ? 'Changes not live yet' : SITE_STATUS[site.status].label
    ),
    live: live && !changes,
    places,
    // Selling (#1065) shows by its own address too, so a link to Start
    // selling, which anyone on the team may follow, never lands on a
    // screen with no place lit.
    salesPlace: showSales
      ? null
      : {
          key: 'sales',
          label: say(CREATOR_SELLING_WORDS.sales.tab),
          icon: <BagIcon />,
          ...sitePlace(workspaceId, 'sales'),
        },
    publish:
      can(SITE_PUBLISH) && site.status !== 'paused'
        ? {
            href: `/sites/${workspaceId}/publish`,
            changes: site.liveVersion === null || changes,
          }
        : null,
    roleChip: (
      <RoleChip role={role} isOwner={isOwner} team={memberNames.size > 1} />
    ),
  };
}
