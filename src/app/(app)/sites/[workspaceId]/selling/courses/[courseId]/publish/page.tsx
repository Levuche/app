import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { PublishForm } from '../../publish-form';
import { CourseFrame, courseScreen } from '../../screen';

type Props = { params: Promise<{ workspaceId: string; courseId: string }> };
const WORDS = COURSE_WORDS.publish;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, courseId } = await params;
  const { course } = await courseScreen(workspaceId, courseId);
  return { title: `${WORDS.title}: ${course.title}` };
}

/** What a publish changes: the team reads it, `publish` puts it live. */
export default async function PublishCourse({ params }: Props) {
  const { workspaceId, courseId } = await params;
  const { access, courses, course } = await courseScreen(workspaceId, courseId);
  const check = await courses.checkPublish(courseId);
  if (!check.ok) notFound();
  return (
    <CourseFrame
      access={access}
      course={course}
      title={WORDS.title}
      intro={WORDS.intro}
      help="publish-it"
    >
      <PublishForm
        workspaceId={workspaceId}
        courseId={courseId}
        first={check}
        takenDown={course.state === 'taken_down'}
        canPublish={access.allows('publish')}
        freeLesson={(await courses.outline(courseId)).some(
          (one) => one.rules.preview
        )}
      />
    </CourseFrame>
  );
}
