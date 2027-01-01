import type { Metadata } from 'next';
import { dayIn } from '@/lib/courses/clocks';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { ScheduleView } from '../../schedule-view';
import { CourseFrame, courseScreen } from '../../screen';

type Props = { params: Promise<{ workspaceId: string; courseId: string }> };
const WORDS = COURSE_WORDS.schedule;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { workspaceId, courseId } = await params;
  const { course } = await courseScreen(workspaceId, courseId);
  return { title: `${WORDS.title}: ${course.title}` };
}

/** When each lesson opens, by day; `edit` changes it. */
export default async function CourseSchedule({ params }: Props) {
  const { workspaceId, courseId } = await params;
  const { access, courses, course, canEdit } = await courseScreen(
    workspaceId,
    courseId
  );
  const items = await courses.outline(courseId);
  const now = new Date().toISOString();
  return (
    <CourseFrame
      access={access}
      course={course}
      title={WORDS.title}
      intro={WORDS.intro}
      help="choose-when-lessons-open"
    >
      <ScheduleView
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
        today={dayIn(now, course.timezone) ?? now.slice(0, 10)}
        canEdit={canEdit}
      />
    </CourseFrame>
  );
}
