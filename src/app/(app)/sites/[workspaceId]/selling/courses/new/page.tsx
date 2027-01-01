import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ScreenHeader } from '@/components/app-ui/screen-header';
import { GuideLink } from '@/components/guide-link';
import { coursesPath } from '@/lib/courses/builder/paths';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { siteStore } from '@/lib/db';
import { themeLanguage } from '@/lib/language-tag';
import { database } from '@/lib/sites';
import { coursesScreen } from '../screen';
import { NewCourseForm } from './new-course';

const WORDS = COURSE_WORDS.create;

export const metadata: Metadata = { title: WORDS.title };

/** New course, for those who write lessons; anyone else sees the list. */
export default async function NewCourse({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  const { access, canEdit } = await coursesScreen(workspaceId);
  if (!canEdit || !access.site.sellerRef) redirect(coursesPath(workspaceId));
  const theme = await siteStore(await database(), { workspaceId }).theme(
    access.site.id
  );
  return (
    <main
      data-new-course-screen
      className="font-app flex w-full min-w-0 flex-1 flex-col gap-5 p-4 md:p-6"
    >
      <ScreenHeader title={WORDS.title} hideTitle />
      <div className="max-w-app-form flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-app-display text-app-title text-lv-text m-0 font-semibold">
            {WORDS.title}
          </h2>
          <p className="text-lv-text-2 m-0">{WORDS.intro}</p>
        </div>
        <GuideLink guide="courses" place="make-a-course" />
      </div>
      <NewCourseForm
        workspaceId={workspaceId}
        language={themeLanguage((theme ?? {}) as Record<string, unknown>)}
      />
    </main>
  );
}
