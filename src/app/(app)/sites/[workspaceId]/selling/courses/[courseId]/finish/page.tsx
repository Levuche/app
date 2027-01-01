import type { Metadata } from 'next';
import { detailsOf } from '@/lib/courses/builder/actions';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { FinishForm } from '../../finish-form';
import { CourseFrame, courseScreen } from '../../screen';

type Props = { params: Promise<{ workspaceId: string; courseId: string }> };
const WORDS = COURSE_WORDS.finish;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, courseId } = await params;
  const { course } = await courseScreen(workspaceId, courseId);
  return { title: `${WORDS.title}: ${course.title}` };
}

/** When a course is finished; `edit` changes it. */
export default async function CourseFinish({ params }: Props) {
  const { workspaceId, courseId } = await params;
  const { access, courses, course, canEdit } = await courseScreen(
    workspaceId,
    courseId
  );
  const items = await courses.outline(courseId);
  return (
    <CourseFrame
      access={access}
      course={course}
      title={WORDS.title}
      intro={WORDS.intro}
      help="when-its-finished"
    >
      <FinishForm
        workspaceId={workspaceId}
        courseId={courseId}
        details={detailsOf(course)}
        items={items.map(({ id, parent, kind, title, rules }) => ({
          id,
          parent,
          kind,
          title,
          rules,
        }))}
        canEdit={canEdit}
      />
    </CourseFrame>
  );
}
