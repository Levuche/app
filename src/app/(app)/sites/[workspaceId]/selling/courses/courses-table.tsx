'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/app-ui/dialog';
import { DotsIcon } from '@/components/app-icons';
import { Menu } from '@/components/app-ui/menu';
import { StatusChip } from '@/components/app-ui/status';
import { useToast } from '@/components/app-ui/toast';
import {
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/data-table';
import { LocalTime } from '@/components/local-time';
import { courseScreenPath } from '@/lib/courses/builder/paths';
import { stateTone } from '@/lib/courses/builder/state-tone';
import type { CourseState } from '@/lib/courses/words';
import { COURSE_WORDS } from '@/lib/courses-copy';
import { removeCourse } from './actions';

const WORDS = COURSE_WORDS.list;

export interface CourseRow {
  id: string;
  title: string;
  state: CourseState;
  steps: number;
  /** The draft holds changes learners don't see yet. */
  changed: boolean;
  updatedAt: string;
}

/** The page's courses, the newest first; a name opens its lessons. */
export function CoursesTable({
  workspaceId,
  canRemove,
  rows,
}: {
  workspaceId: string;
  canRemove: boolean;
  rows: CourseRow[];
}) {
  const router = useRouter();
  const toast = useToast();
  const dialog = useRef<HTMLDialogElement>(null);
  const [going, setGoing] = useState<CourseRow | null>(null);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    if (!going) return;
    setBusy(true);
    const answer = await removeCourse(workspaceId, going.id).catch(() => ({
      ok: false as const,
      message: COURSE_WORDS.refused['try-again'],
    }));
    setBusy(false);
    dialog.current?.close();
    if (!answer.ok) {
      toast.show(answer.message, { tone: 'err' });
      return;
    }
    toast.show(WORDS.removed);
    router.refresh();
  };
  return (
    <>
      <TableFrame>
        <Table label={COURSE_WORDS.tab} stack data-courses>
          <TableHeader>
            <TableRow>
              <TableHead>{WORDS.name}</TableHead>
              <TableHead>{WORDS.state}</TableHead>
              <TableHead numeric>{WORDS.lessons}</TableHead>
              <TableHead>{WORDS.changed}</TableHead>
              {canRemove ? (
                <TableHead>
                  <span className="sr-only">
                    {COURSE_WORDS.outline.settings}
                  </span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow
                key={row.id}
                data-course-row={row.id}
                data-state={row.state}
              >
                <TableCell label={WORDS.name}>
                  <Link
                    href={courseScreenPath(workspaceId, row.id)}
                    className="text-lv-text inline-flex min-h-6 items-center font-semibold break-words pointer-coarse:min-h-11"
                  >
                    {row.title}
                  </Link>
                </TableCell>
                <TableCell label={WORDS.state}>
                  <span className="inline-flex flex-wrap gap-1.5">
                    <StatusChip tone={stateTone(row.state)}>
                      {COURSE_WORDS.states[row.state]}
                    </StatusChip>
                    {row.changed ? (
                      <StatusChip tone="draft">
                        {COURSE_WORDS.changesWaiting}
                      </StatusChip>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell numeric label={WORDS.lessons}>
                  {row.steps}
                </TableCell>
                <TableCell label={WORDS.changed}>
                  <LocalTime iso={row.updatedAt} style="date" />
                </TableCell>
                {canRemove ? (
                  <TableCell>
                    <span className="flex justify-end">
                      <Menu
                        label={WORDS.more(row.title)}
                        trigger={<DotsIcon />}
                        iconOnly
                        items={[
                          {
                            label: WORDS.open,
                            onSelect: () =>
                              router.push(
                                courseScreenPath(workspaceId, row.id)
                              ),
                          },
                          {
                            label: WORDS.remove,
                            destructive: true,
                            onSelect: () => {
                              setGoing(row);
                              dialog.current?.showModal();
                            },
                          },
                        ]}
                      />
                    </span>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableFrame>
      <ConfirmDialog
        ref={dialog}
        id="remove-course"
        title={WORDS.removeTitle(going?.title ?? '')}
        confirm={WORDS.remove}
        cancel={WORDS.keep}
        danger
        busy={busy}
        onConfirm={() => void remove()}
      >
        <p className="m-0">{WORDS.removeBody}</p>
      </ConfirmDialog>
    </>
  );
}
