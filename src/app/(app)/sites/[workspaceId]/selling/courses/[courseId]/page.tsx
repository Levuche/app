import type { Metadata } from 'next';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { OutlineEditor } from '../outline-editor';
import { CourseFrame, courseScreen } from '../screen';

type Props = { params: Promise<{ workspaceId: string; courseId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, courseId } = await params;
  const { course } = await courseScreen(workspaceId, courseId);
  return { title: `${COURSE_WORDS.outline.title}: ${course.title}` };
}

/** A course's lessons: anyone on the team reads them, `edit` changes them. */
export default async function CourseOutline({ params }: Props) {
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
      title={COURSE_WORDS.outline.title}
      help="put-lessons-in-order"
    >
      <OutlineEditor
        workspaceId={workspaceId}
        courseId={courseId}
        draft={{
          rev: course.draftRev,
          items: items.map(({ id, parent, kind, title, rules, rev }) => ({
            id,
            parent,
            kind,
            title,
            rules,
            rev,
          })),
        }}
        timezone={course.timezone}
        language={course.language}
        rules={course.rules}
        canEdit={canEdit}
      />
    </CourseFrame>
  );
}
