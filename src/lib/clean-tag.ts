/*
 * One tracking tag's value as page stats keep it (#456), shared by the
 * sites Worker (sites/src/stats.ts, reading visits' utm_ parts) and the
 * app's links for bios (#462, cleaning what a creator types). No imports,
 * so both sides can load it.
 */

/**
 * One tracking tag's value as it may be kept: lowercased, trimmed, at most
 * 64 characters of letters, digits, space and . _ - + / :. A value that
 * looks like it names a person (an email address) or a device or a
 * subscriber (a long id) is replaced by '(id)', never kept.
 */
export function cleanTag(value: string | null | undefined): string {
  if (!value) return '';
  const v = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!v) return '';
  if (v.includes('@')) return '(id)';
  // A run of 16+ hex digits or a uuid: a subscriber, click or device id.
  if (/[0-9a-f]{16,}/.test(v.replace(/-/g, '')) && /\d/.test(v)) return '(id)';
  if (/\d{9,}/.test(v)) return '(id)';
  return v.replace(/[^\p{L}\p{N} ._\-+/:]/gu, '').slice(0, 64);
}
