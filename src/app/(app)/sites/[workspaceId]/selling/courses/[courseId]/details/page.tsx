import type { Metadata } from 'next';
import { detailsOf } from '@/lib/courses/builder/actions';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { DetailsForm } from '../../details-form';
import { CourseFrame, courseScreen } from '../../screen';

type Props = { params: Promise<{ workspaceId: string; courseId: string }> };
const WORDS = COURSE_WORDS.details;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, courseId } = await params;
  const { course } = await courseScreen(workspaceId, courseId);
  return { title: `${WORDS.title}: ${course.title}` };
}

/** What buyers read about a course; `edit` changes it. */
export default async function CourseDetailsScreen({ params }: Props) {
  const { workspaceId, courseId } = await params;
  const { access, courses, course, canEdit } = await courseScreen(
    workspaceId,
    courseId
  );
  const others = (await courses.list()).filter((one) => one.id !== courseId);
  return (
    <CourseFrame
      access={access}
      course={course}
      title={WORDS.title}
      intro={WORDS.intro}
      help="what-buyers-read"
    >
      <DetailsForm
        workspaceId={workspaceId}
        courseId={courseId}
        details={detailsOf(course)}
        others={others.map(({ id, title }) => ({ id, title }))}
        canEdit={canEdit}
      />
    </CourseFrame>
  );
}
