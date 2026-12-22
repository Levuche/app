import {
  cleanEmail,
  cleanPhone,
  isRichDocText,
  richTextWords,
  type SettingField,
} from '@levuche/ui';

/*
 * How much a typed-in setting holds, and the settings that hold an email
 * address or a phone number (#261). The editor's boxes stop at these
 * lengths, and the save action, Publish and an AI agent's tools check them
 * again (blocks.ts), so nothing longer reaches a page another way. Since ui
 * 0.13.0 each text field carries its own `maxLength` and `kind`, and those
 * win: a page and ui's `fitsSetting` hold words to them. TEXT_LIMITS are
 * only for a field without one.
 */

/** The most characters a setting of each typed-in kind holds. */
export const TEXT_LIMITS: Readonly<Partial<Record<string, number>>> = {
  text: 300,
  link: 2000,
  picture: 2000,
  longText: 5000,
};

/**
 * The most characters `field` takes: its own `maxLength` from ui, else its
 * kind's; undefined when it isn't typed in.
 */
export const textLimit = (
  field: Pick<SettingField, 'type'> & { maxLength?: unknown }
) =>
  typeof field.maxLength === 'number'
    ? field.maxLength
    : TEXT_LIMITS[field.type];

/**
 * How long typed words are against their limit: a rich document (app#1151)
 * by its words, as ui's `textProblem` counts it, never its JSON.
 */
export const textLength = (value: string) =>
  isRichDocText(value) ? Array.from(richTextWords(value)).length : value.length;

/** "3,000", the way the app writes a count. */
export const countWords = (count: number) => count.toLocaleString('en-US');

/** When the editor shows a box's count: from nine tenths of its limit. */
export const showsCount = (length: number, limit: number) =>
  length >= Math.floor(limit * 0.9);

export type ContactKind = 'email' | 'phone';

/**
 * Whether a text setting holds an email address or a phone number: by ui's
 * `kind`, or by its name, as Save contact's Email and Phone.
 */
export function contactKind(field: SettingField): ContactKind | undefined {
  if (field.type !== 'text') return undefined;
  if (field.kind === 'email' || field.kind === 'phone') return field.kind;
  if (field.name === 'email') return 'email';
  if (field.name === 'phone') return 'phone';
  return undefined;
}

/** Whether `value` is an address or number ui's own checkers take. */
export const fitsContact = (kind: ContactKind, value: string) =>
  (kind === 'email' ? cleanEmail(value) : cleanPhone(value)) !== null;

/** What each kind takes, after "isn’t …", for a problem line. */
export const CONTACT_WORDS: Record<ContactKind, string> = {
  email: 'isn’t an email address. Use one such as name@example.com.',
  phone:
    'isn’t a phone number. Use its digits, with + and the country code, such as +44 20 7946 0000.',
};

/** The line under the editor's box once it's left. */
export const CONTACT_ERRORS: Record<ContactKind, string> = {
  email: 'That isn’t an email address. Use one such as name@example.com.',
  phone:
    'That isn’t a phone number. Use its digits, with + and the country code, such as +44 20 7946 0000.',
};

/** The line an AI agent's schema adds to each kind. */
export const CONTACT_NOTES: Record<ContactKind, string> = {
  email: 'An email address, such as name@example.com.',
  phone:
    'A phone number with its country code, such as +44 20 7946 0000: digits, spaces, brackets, dots and dashes.',
};
