/**
 * On the Publish screens: who else changed the draft in the last few
 * minutes (#437), worded by teammatesNote (src/lib/draft-saves.ts).
 * Publishing isn't blocked; this only says whose changes go live too.
 * Nothing when nobody else did.
 */
export function TeammatesNote({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <p
      role="note"
      data-teammates-note
      className="border-lv-line rounded-app-md m-0 border px-3 py-2"
    >
      {note}
    </p>
  );
}
