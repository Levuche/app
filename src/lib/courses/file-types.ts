/*
 * What a file is, from its first bytes. Its name and what the browser said
 * decide nothing: they're the sender's words.
 */
import type { MediaKind } from './words.ts';

/** How many of a file's first bytes `typeOf` is given. */
export const HEAD_BYTES = 4096;

const at = (head: Uint8Array, offset: number, text: string) =>
  text.length + offset <= head.length &&
  [...text].every((char, i) => head[offset + i] === char.charCodeAt(0));

/** An MP4 family's brands: the first one, and those it also is. */
function brandsOf(head: Uint8Array): string[] {
  if (!at(head, 4, 'ftyp')) return [];
  const size = new DataView(head.buffer, head.byteOffset).getUint32(0);
  const end = Math.min(size, head.length, 256);
  const brands: string[] = [];
  for (let i = 8; i + 4 <= end; i += 4)
    if (i !== 12) brands.push(String.fromCharCode(...head.subarray(i, i + 4)));
  return brands;
}

function audioType(head: Uint8Array): string | null {
  if (at(head, 0, 'ID3')) return 'audio/mpeg';
  if (at(head, 0, 'fLaC')) return 'audio/flac';
  if (at(head, 0, 'OggS')) return 'audio/ogg';
  if (at(head, 0, 'RIFF') && at(head, 8, 'WAVE')) return 'audio/wav';
  // A video in the same family says other brands; it belongs at the host.
  if (brandsOf(head).some((one) => /^M4[AB] $/.test(one))) return 'audio/mp4';
  // MPEG sound with nothing in front: the frame's mark, layer 3 or AAC.
  if (head[0] === 0xff && head.length > 3) {
    const second = head[1];
    if ((second & 0xe6) === 0xe2 && (head[2] & 0xf0) !== 0xf0)
      return 'audio/mpeg';
    if ((second & 0xf6) === 0xf0) return 'audio/aac';
  }
  return null;
}

function pictureType(head: Uint8Array): string | null {
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)
    return 'image/jpeg';
  if (head[0] === 0x89 && at(head, 1, 'PNG\r\n')) return 'image/png';
  if (at(head, 0, 'RIFF') && at(head, 8, 'WEBP')) return 'image/webp';
  return null;
}

/** The mark may stand a little further in; every reader looks for it there. */
const isPdf = (head: Uint8Array) => {
  for (let i = 0; i < Math.min(1024, head.length); i++)
    if (head[i] === 0x25 && at(head, i, '%PDF-')) return true;
  return false;
};

/** Something a computer runs: Windows, Linux, a Mac, or a script. */
const isProgram = (head: Uint8Array) => {
  if (at(head, 0, 'MZ') || at(head, 1, 'ELF') || at(head, 0, '#!')) return true;
  const mark = new DataView(head.buffer, head.byteOffset, head.length);
  const first = head.length >= 4 ? mark.getUint32(0) : 0;
  return [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe].includes(
    first
  );
};
const PROGRAM_NAME =
  /\.(exe|msi|dll|com|scr|bat|cmd|ps1|sh|bash|zsh|py|rb|pl|js|run|bin|so|dylib|appimage|class|jar|app|out|elf|o|sys)$/i;

/**
 * The type of a file of `kind`, or null when it isn't one. Any file goes as
 * `file` but a program that says it's something else.
 */
export function typeOf(
  kind: Exclude<MediaKind, 'video'>,
  head: Uint8Array,
  fileName: string
): string | null {
  if (kind === 'audio') return audioType(head);
  if (kind === 'picture') return pictureType(head);
  if (kind === 'pdf') return isPdf(head) ? 'application/pdf' : null;
  if (isProgram(head) && !PROGRAM_NAME.test(fileName)) return null;
  return isPdf(head) ? 'application/pdf' : 'application/octet-stream';
}
