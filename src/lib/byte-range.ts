/*
 * Reading a request's Range header, for a clip a browser plays from the
 * middle (src/app/files/[id]/route.ts, app#999).
 */

/**
 * The part of a clip a `Range` header asks for (one range of bytes), as
 * the first byte and how many, or null for the whole clip. 'unsatisfiable'
 * when it asks for bytes the clip doesn't have.
 */
export function askedRange(
  header: string | null,
  size: number
): { offset: number; length: number } | null | 'unsatisfiable' {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (match[1] === '') {
    // The last N bytes.
    const last = Math.min(Number(match[2]), size);
    return last > 0 ? { offset: size - last, length: last } : 'unsatisfiable';
  }
  const first = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  if (first >= size || end < first) return 'unsatisfiable';
  return { offset: first, length: end - first + 1 };
}
