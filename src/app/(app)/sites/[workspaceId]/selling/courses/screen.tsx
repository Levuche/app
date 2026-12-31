import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { StatusChip } from '@/components/app-ui/status';
import { GuideLink } from '@/components/guide-link';
import { ReadOnlyNotice } from '@/components/role-notice';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { stateTone } from '@/lib/courses/builder/state-tone';
import {
  type Course,
  courseStore,
  type CourseStore,
} from '@/lib/courses/content-store';
import { coursesOn, sellingVisible } from '@/lib/selling/switches';
import { sellingTabPath } from '@/lib/selling/tabs';
import { databases, getSite, type SiteAccess } from '@/lib/sites';
import { CourseTabs } from './course-tabs';

const WORDS = COURSE_WORDS;

/**
 * What every course screen needs (docs/COURSES.md, "The builder"). Anyone on
 * the page's team may look: an editor writes lessons without seeing a sale,
 * so this isn't held to `seeSales` as the rest of Store is. With courses
 * switched off there is no such screen.
 */
export async function coursesScreen(
  workspaceId: string
): Promise<{ access: SiteAccess; courses: CourseStore; canEdit: boolean }> {
  const access = await getSite(workspaceId);
  if (!coursesOn(process.env) || !sellingVisible(access.site, process.env))
    redirect(
      access.allows('seeSales')
        ? sellingTabPath(workspaceId, 'overview')
        : `/sites/${workspaceId}`
    );
  const { DB } = await databases();
  return {
    access,
    courses: courseStore(DB, { workspaceId }),
    canEdit: access.allows('edit'),
  };
}

/** One course's screen; one of another page is simply not there. */
export async function courseScreen(workspaceId: string, courseId: string) {
  const screen = await coursesScreen(workspaceId);
  const course = await screen.courses.course(courseId);
  if (!course) notFound();
  return { ...screen, course };
}

/** A course's screens: its name and state, its own menu, then the screen. */
export function CourseFrame({
  access,
  course,
  title,
  intro,
  help,
  children,
}: {
  access: SiteAccess;
  course: Course;
  title: string;
  intro?: string;
  /** The heading in the guide about this screen. */
  help: string;
  children: ReactNode;
}) {
  const { workspaceId } = access.site;
  return (
    <main
      data-course={course.id}
      className="font-app flex w-full min-w-0 flex-1 flex-col gap-5 p-4 md:p-6"
    >
      <ScreenHeader title={`${title}: ${course.title}`} hideTitle />
      <div className="flex min-w-0 flex-col gap-3">
        <nav aria-label={WORDS.crumbs} className="text-app-small">
          <Link
            href={sellingTabPath(workspaceId, 'courses')}
            className="text-lv-text-2 hover:text-lv-text inline-flex min-h-6 items-center pointer-coarse:min-h-11"
          >
            {WORDS.tab}
          </Link>
        </nav>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
          <p className="font-app-display text-app-title text-lv-text m-0 min-w-0 font-semibold break-words">
            {course.title}
          </p>
          <StatusChip tone={stateTone(course.state)}>
            {WORDS.states[course.state]}
          </StatusChip>
        </div>
        <CourseTabs workspaceId={workspaceId} courseId={course.id} />
      </div>
      {access.allows('edit') ? null : (
        <ReadOnlyNotice
          ownerName={access.ownerName}
          thing={WORDS.outline.readOnly}
        />
      )}
      <section
        aria-labelledby="course-screen"
        className="flex min-w-0 flex-col gap-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex max-w-180 min-w-0 flex-col gap-1">
            <h2
              id="course-screen"
              className="font-app-display text-app-title text-lv-text m-0 font-semibold"
            >
              {title}
            </h2>
            {intro ? <p className="text-lv-text-2 m-0">{intro}</p> : null}
          </div>
          <GuideLink guide="courses" place={help} />
        </div>
        {children}
      </section>
    </main>
  );
}
