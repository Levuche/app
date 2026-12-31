/*
 * The languages captions can be in, and those the video host writes by
 * itself. A client file may import this one.
 */

/** What the host writes captions in. Others are uploaded by the creator. */
const AUTOMATIC: ReadonlySet<string> = new Set([
  ...['en', 'es', 'it', 'pt', 'de', 'fr'],
  // Its newer ones, with more mistakes: creators are asked to read them all.
  ...['pl', 'ru', 'nl', 'ca', 'tr', 'sv', 'uk', 'no', 'fi', 'sk', 'el'],
  ...['cs', 'hr', 'da', 'ro', 'bg'],
]);

/** `en` of `en-GB`; Norwegian under the one name the host knows. */
const base = (language: string) => {
  const first = language.trim().toLowerCase().split('-')[0];
  return first === 'nb' || first === 'nn' ? 'no' : first;
};

/** The host's word for a course's language, or null when it has none. */
export const automaticLanguage = (language: string): string | null =>
  AUTOMATIC.has(base(language)) ? base(language) : null;

/** Whether captions come by themselves for a video in this language. */
export const autoCaptions = (language: string): boolean =>
  automaticLanguage(language) !== null;

/** A language tag such as `en` or `pt-BR`, as captions are kept under. */
export function captionTag(language: unknown): string | null {
  if (typeof language !== 'string' || language.length > 35) return null;
  try {
    const [tag] = Intl.getCanonicalLocales(language.trim());
    return tag && !/-[ux]-/.test(tag) ? tag : null;
  } catch {
    return null;
  }
}

/** To pick from, each by its own name. */
export const CAPTION_LANGUAGES: readonly { code: string; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'ar', name: 'العربية' },
  { code: 'bn', name: 'বাংলা' },
  { code: 'bg', name: 'Български' },
  { code: 'ca', name: 'Català' },
  { code: 'zh', name: '中文' },
  { code: 'hr', name: 'Hrvatski' },
  { code: 'cs', name: 'Čeština' },
  { code: 'da', name: 'Dansk' },
  { code: 'nl', name: 'Nederlands' },
  { code: 'fi', name: 'Suomi' },
  { code: 'fr', name: 'Français' },
  { code: 'de', name: 'Deutsch' },
  { code: 'el', name: 'Ελληνικά' },
  { code: 'gu', name: 'ગુજરાતી' },
  { code: 'he', name: 'עברית' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'hu', name: 'Magyar' },
  { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'it', name: 'Italiano' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'mr', name: 'मराठी' },
  { code: 'no', name: 'Norsk' },
  { code: 'pl', name: 'Polski' },
  { code: 'pt', name: 'Português' },
  { code: 'ro', name: 'Română' },
  { code: 'ru', name: 'Русский' },
  { code: 'sk', name: 'Slovenčina' },
  { code: 'es', name: 'Español' },
  { code: 'sv', name: 'Svenska' },
  { code: 'ta', name: 'தமிழ்' },
  { code: 'th', name: 'ไทย' },
  { code: 'tr', name: 'Türkçe' },
  { code: 'uk', name: 'Українська' },
  { code: 'vi', name: 'Tiếng Việt' },
];
