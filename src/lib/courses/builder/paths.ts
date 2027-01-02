/* The addresses of a course's screens, under Store > Courses. */

export const COURSE_SCREENS = [
  'outline',
  'details',
  'schedule',
  'finish',
  'publish',
] as const;
export type CourseScreen = (typeof COURSE_SCREENS)[number];

export const coursesPath = (workspaceId: string) =>
  `/sites/${workspaceId}/selling/courses`;

export function courseScreenPath(
  workspaceId: string,
  courseId: string,
  screen: CourseScreen = 'outline'
): string {
  const base = `${coursesPath(workspaceId)}/${courseId}`;
  return screen === 'outline' ? base : `${base}/${screen}`;
}

export const lessonPath = (
  workspaceId: string,
  courseId: string,
  itemId: string
) => `${courseScreenPath(workspaceId, courseId)}/${itemId}`;

/** Which of a course's screens an address is; the outline for a lesson's. */
export function courseScreenAt(pathname: string): CourseScreen {
  const name = /\/selling\/courses\/[^/]+\/([^/]+)/.exec(pathname)?.[1];
  return (COURSE_SCREENS as readonly string[]).includes(name ?? '')
    ? (name as CourseScreen)
    : 'outline';
}
