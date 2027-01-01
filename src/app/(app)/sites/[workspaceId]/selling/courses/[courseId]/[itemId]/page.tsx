import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeftIcon } from '@/components/app-icons';
import { lessonNow } from '@/lib/courses/builder/actions';
import { courseScreenPath } from '@/lib/courses/builder/paths';
import { newId } from '@/lib/courses/ids';
import { mediaStore, tracksOf } from '@/lib/courses/media-store';
import { viewOf } from '@/lib/courses/media-view';
import { placesOf } from '@/lib/courses/opens';
import { mediaIn } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { databases } from '@/lib/sites';
import { LessonEditor, NewerLesson } from '../../_lesson/lesson-editor';
import { CourseFrame, courseScreen } from '../../screen';

type Props = {
  params: Promise<{ workspaceId: string; courseId: string; itemId: string }>;
};
const WORDS = COURSE_WORDS.lesson;
const HELP = {
  lesson: 'write-a-lesson',
  quiz: 'make-a-quiz',
  assignment: 'ask-for-work',
} as const;

/** One of this course's lessons as kept; what was deleted isn't there. */
async function lessonScreen(params: Props['params']) {
  const { workspaceId, courseId, itemId } = await params;
  const screen = await courseScreen(workspaceId, courseId);
  const item = await screen.courses.item(itemId);
  if (
    !item ||
    item.deletedAt ||
    item.courseId !== courseId ||
    item.kind === 'section'
  )
    notFound();
  return { ...screen, item, workspaceId, courseId };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { item, course } = await lessonScreen(params);
  return { title: `${item.title}: ${course.title}` };
}

/** A lesson, quiz or assignment: the team reads it, `edit` writes in it. */
export default async function LessonScreen({ params }: Props) {
  const { access, courses, course, canEdit, item, workspaceId, courseId } =
    await lessonScreen(params);
  const now = await lessonNow(
    { courses, userId: access.userId },
    courseId,
    item.id
  );
  const kind =
    item.kind === 'quiz' || item.kind === 'assignment' ? item.kind : 'lesson';
  const outline = await courses.outline(courseId);
  const ids = now ? mediaIn(now.lesson.body).map((one) => one.media) : [];
  const { DB } = await databases();
  const [files, tracks] = ids.length
    ? await Promise.all([
        mediaStore(DB, { workspaceId }).some(ids),
        tracksOf(DB, ids),
      ])
    : [[], []];
  return (
    <CourseFrame
      access={access}
      course={course}
      title={item.kind === 'unknown' ? WORDS.title.lesson : WORDS.title[kind]}
      help={HELP[kind]}
    >
      <nav aria-label={WORDS.back} className="-mt-3">
        <Link
          href={courseScreenPath(workspaceId, courseId)}
          className="text-lv-text-2 hover:text-lv-text inline-flex min-h-8 items-center gap-1 pointer-coarse:min-h-11"
          data-all-lessons
        >
          <ArrowLeftIcon size={16} className="rtl:rotate-180" />
          {WORDS.back}
        </Link>
      </nav>
      {now ? (
        <LessonEditor
          // Another lesson is another editor, never the last one's words.
          key={item.id}
          workspaceId={workspaceId}
          courseId={courseId}
          itemId={item.id}
          kind={kind}
          lesson={now.lesson}
          rev={now.rev}
          startId={newId()}
          files={files.map((one) => viewOf(one, tracks))}
          language={course.language}
          courseWay={course.rules.completion}
          sectionFree={placesOf(outline)
            .line(item.id)
            .some((one) => one.id !== item.id && one.rules.preview)}
          others={outline
            .filter((one) => one.kind !== 'section' && one.id !== item.id)
            .map(({ id, title }) => ({ id, title }))}
          canEdit={canEdit}
        />
      ) : (
        <NewerLesson />
      )}
    </CourseFrame>
  );
}
