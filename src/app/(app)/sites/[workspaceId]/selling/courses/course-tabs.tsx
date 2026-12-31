'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { COURSE_WORDS } from '@/lib/courses-copy';
import {
  COURSE_SCREENS,
  courseScreenAt,
  courseScreenPath,
} from '@/lib/courses/builder/paths';

/**
 * A course's own menu: its screens side by side, each with an address of its
 * own. On a phone the row scrolls sideways.
 */
export function CourseTabs({
  workspaceId,
  courseId,
}: {
  workspaceId: string;
  courseId: string;
}) {
  const current = courseScreenAt(usePathname() ?? '');
  return (
    <nav
      aria-label={COURSE_WORDS.tabs.label}
      data-course-tabs
      className="border-lv-line -mx-4 overflow-x-auto border-b px-4 md:mx-0 md:px-0"
    >
      <ul className="m-0 flex min-w-max list-none gap-1 p-0">
        {COURSE_SCREENS.map((screen) => (
          <li key={screen}>
            <Link
              href={courseScreenPath(workspaceId, courseId, screen)}
              aria-current={current === screen ? 'page' : undefined}
              data-course-tab={screen}
              className="text-lv-text-2 hover:text-lv-text aria-[current=page]:border-lv-brand aria-[current=page]:text-lv-text text-app-label inline-flex min-h-10 items-center border-b-2 border-transparent px-3 font-semibold no-underline pointer-coarse:min-h-11"
            >
              {COURSE_WORDS.tabs[screen]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
