/*
 * Ids of courses, lessons and learners: ours, random and in lower case,
 * since a page's addresses are read in lower case. Short, as they are most
 * of each row that grows with every lesson.
 */

/** No i, l, o or u: nobody mistakes them, and no words come out. */
const LETTERS = '0123456789abcdefghjkmnpqrstvwxyz';

function random(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  // 32 letters, so 5 bits of each byte, each letter as likely as another.
  return Array.from(bytes, (byte) => LETTERS[byte & 31]).join('');
}

/** 100 random bits. */
export const newId = (): string => random(20);

const ID = /^[a-z0-9-]{1,64}$/;

/** Whether an address or a form holds something that could be an id of ours. */
export const isId = (value: unknown): value is string =>
  typeof value === 'string' && ID.test(value);

/**
 * A certificate's code, typed by whoever checks it: `4k7m-x2pd-9vhc-t3nq`,
 * 80 random bits, so nobody finds one by trying.
 */
export const newCertificateCode = (): string =>
  random(16).replace(/(.{4})(?=.)/g, '$1-');

/**
 * A code as people type it: any case, with or without the lines, and the
 * letters it never has read as what they look like. Null when it isn't one.
 */
export function readCertificateCode(typed: unknown): string | null {
  if (typeof typed !== 'string' || typed.length > 60) return null;
  const plain = typed
    .toLowerCase()
    .replace(/[\s-]/g, '')
    .replace(/[il]/g, '1')
    .replace(/o/g, '0');
  return new RegExp(`^[${LETTERS}]{16}$`).test(plain)
    ? plain.replace(/(.{4})(?=.)/g, '$1-')
    : null;
}

/** A title as a course's short name in the creator's lists. */
export function slugFrom(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return slug || 'course';
}
