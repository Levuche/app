import Link from 'next/link';
import { settingHref, type AccessibilityNote } from '@/lib/accessibility';

const action =
  'text-lv-link shrink-0 cursor-pointer border-0 bg-transparent p-0 text-left font-[inherit] font-semibold underline underline-offset-4';

/**
 * What on the page may be hard to read or use (#734, src/lib/accessibility.ts),
 * in the editor, its Publish sheet and on the Publish screen: folded, with
 * the count said, and each line opening the setting that fixes it. `onOpen`
 * opens it in the editor that's already on the screen; without it, each is a
 * link there. It never stops a publish.
 */
export function AccessibilityList({
  notes,
  workspaceId,
  onOpen,
}: {
  notes: readonly AccessibilityNote[];
  workspaceId: string;
  onOpen?: (note: AccessibilityNote) => void;
}) {
  if (!notes.length) return null;
  return (
    <details
      data-accessibility-list
      className="bg-lv-accent-soft text-lv-on-accent-soft rounded-app-lg p-card m-0"
    >
      <summary className="cursor-pointer font-semibold">
        {notes.length === 1
          ? '1 thing may be hard for some visitors to read or use'
          : `${notes.length} things may be hard for some visitors to read or use`}
      </summary>
      <p className="mt-2 mb-0">You can publish without changing these.</p>
      <ul className="mt-3 mb-0 flex flex-col gap-3 pl-5">
        {notes.map((note) => {
          const where = note.label.toLowerCase();
          const words =
            note.kind === 'picture'
              ? 'Describe it'
              : note.kind === 'colour'
                ? 'Change the colour'
                : 'Open the style';
          // Each link says where it goes when it's heard on its own.
          const name = `${words}, ${where}${note.page ? ` on ${note.page.title}` : ''}`;
          return (
            <li
              key={`${note.blockId}:${note.setting}:${note.what}`}
              data-accessibility-note={note.kind}
            >
              <span className="font-semibold">
                {note.label}
                {note.page && note.blockId ? ` on ${note.page.title}` : ''}:
              </span>{' '}
              {note.what}{' '}
              {onOpen ? (
                <button
                  type="button"
                  className={action}
                  aria-label={name}
                  onClick={() => onOpen(note)}
                >
                  {words}
                </button>
              ) : (
                <Link
                  className="font-semibold underline underline-offset-4"
                  aria-label={name}
                  href={settingHref(workspaceId, note)}
                >
                  {words}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
