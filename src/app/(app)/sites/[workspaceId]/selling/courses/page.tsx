import type { Metadata } from 'next';
import { ButtonLink } from '@/components/app-ui/button';
import { EmptyState } from '@/components/app-ui/empty-state';
import { ReadOnlyNotice } from '@/components/role-notice';
import { coursesPath } from '@/lib/courses/builder/paths';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { CREATOR_SELLING_WORDS } from '@/lib/selling-copy';
import { getSite } from '@/lib/sites';
import { startSellingFor } from '../load';
import { SellingFrame, SetupPending } from '../screen';
import { CoursesTable } from './courses-table';
import { coursesScreen } from './screen';

const WORDS = COURSE_WORDS.list;

type Props = { params: Promise<{ workspaceId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { site } = await getSite((await params).workspaceId);
  return {
    title: `${CREATOR_SELLING_WORDS.area.screens.courses.name}: ${site.name}`,
  };
}

/**
 * Store > Courses: the page's courses, for everyone on its team. Editors make
 * and write them (`edit`), a viewer only looks. A course needs somebody who
 * sells, so before Start selling the owner is led there and an editor told
 * whom to ask.
 */
export default async function SellingCourses({ params }: Props) {
  const { workspaceId } = await params;
  const { access, courses, canEdit } = await coursesScreen(workspaceId);
  const start = access.allows('seeSales')
    ? await startSellingFor(access)
    : null;
  if (!access.site.sellerRef)
    return (
      <SellingFrame tab="courses" workspaceId={workspaceId} start={start}>
        {start ? (
          <SetupPending workspaceId={workspaceId} tab="courses" start={start} />
        ) : (
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={WORDS.noSeller.title}
          >
            {WORDS.noSeller.body}
          </EmptyState>
        )}
      </SellingFrame>
    );
  const [list, counts] = await Promise.all([courses.list(), courses.counts()]);
  return (
    <SellingFrame
      tab="courses"
      workspaceId={workspaceId}
      start={start}
      actions={
        canEdit && list.length ? (
          <ButtonLink
            look="primary"
            href={`${coursesPath(workspaceId)}/new`}
            data-new-course
          >
            {WORDS.add}
          </ButtonLink>
        ) : null
      }
    >
      {canEdit ? null : (
        <ReadOnlyNotice ownerName={access.ownerName} thing="this course list" />
      )}
      {list.length ? (
        <CoursesTable
          workspaceId={workspaceId}
          canRemove={access.allows('publish')}
          rows={list.map((course) => ({
            id: course.id,
            title: course.title,
            state: course.state,
            steps: counts[course.id]?.steps ?? 0,
            changed: counts[course.id]?.changed ?? false,
            updatedAt: course.updatedAt,
          }))}
        />
      ) : (
        <div
          data-courses-empty
          className="border-lv-line rounded-app-lg border border-dashed"
        >
          <EmptyState
            kind="first-use"
            headingLevel={3}
            title={WORDS.empty.title}
            className="py-12"
            actions={
              canEdit ? (
                <ButtonLink
                  look="primary"
                  href={`${coursesPath(workspaceId)}/new`}
                  data-new-course
                >
                  {WORDS.add}
                </ButtonLink>
              ) : null
            }
          >
            {canEdit ? WORDS.empty.body : WORDS.empty.readOnly}
          </EmptyState>
        </div>
      )}
    </SellingFrame>
  );
}
