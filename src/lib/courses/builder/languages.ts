/* The languages and time zones a course can say it's in. */

/** What people teach in, by its English name; a tag not here still shows. */
export const COURSE_LANGUAGES: readonly { tag: string; name: string }[] = [
  { tag: 'ar', name: 'Arabic' },
  { tag: 'bn', name: 'Bengali' },
  { tag: 'bg', name: 'Bulgarian' },
  { tag: 'ca', name: 'Catalan' },
  { tag: 'zh', name: 'Chinese' },
  { tag: 'hr', name: 'Croatian' },
  { tag: 'cs', name: 'Czech' },
  { tag: 'da', name: 'Danish' },
  { tag: 'nl', name: 'Dutch' },
  { tag: 'en', name: 'English' },
  { tag: 'et', name: 'Estonian' },
  { tag: 'fil', name: 'Filipino' },
  { tag: 'fi', name: 'Finnish' },
  { tag: 'fr', name: 'French' },
  { tag: 'de', name: 'German' },
  { tag: 'el', name: 'Greek' },
  { tag: 'gu', name: 'Gujarati' },
  { tag: 'he', name: 'Hebrew' },
  { tag: 'hi', name: 'Hindi' },
  { tag: 'hu', name: 'Hungarian' },
  { tag: 'id', name: 'Indonesian' },
  { tag: 'it', name: 'Italian' },
  { tag: 'ja', name: 'Japanese' },
  { tag: 'kn', name: 'Kannada' },
  { tag: 'ko', name: 'Korean' },
  { tag: 'lv', name: 'Latvian' },
  { tag: 'lt', name: 'Lithuanian' },
  { tag: 'ms', name: 'Malay' },
  { tag: 'ml', name: 'Malayalam' },
  { tag: 'mr', name: 'Marathi' },
  { tag: 'nb', name: 'Norwegian' },
  { tag: 'fa', name: 'Persian' },
  { tag: 'pl', name: 'Polish' },
  { tag: 'pt', name: 'Portuguese' },
  { tag: 'pt-BR', name: 'Portuguese (Brazil)' },
  { tag: 'pa', name: 'Punjabi' },
  { tag: 'ro', name: 'Romanian' },
  { tag: 'ru', name: 'Russian' },
  { tag: 'sr', name: 'Serbian' },
  { tag: 'sk', name: 'Slovak' },
  { tag: 'sl', name: 'Slovenian' },
  { tag: 'es', name: 'Spanish' },
  { tag: 'sw', name: 'Swahili' },
  { tag: 'sv', name: 'Swedish' },
  { tag: 'ta', name: 'Tamil' },
  { tag: 'te', name: 'Telugu' },
  { tag: 'th', name: 'Thai' },
  { tag: 'tr', name: 'Turkish' },
  { tag: 'uk', name: 'Ukrainian' },
  { tag: 'ur', name: 'Urdu' },
  { tag: 'vi', name: 'Vietnamese' },
];

export const languageName = (tag: string): string =>
  COURSE_LANGUAGES.find((one) => one.tag === tag)?.name ?? tag;

/** The list, with a language of its own the course already has. */
export const languagesWith = (tag: string) =>
  COURSE_LANGUAGES.some((one) => one.tag === tag)
    ? COURSE_LANGUAGES
    : [{ tag, name: tag }, ...COURSE_LANGUAGES];

/** "Asia/Kolkata" as people say it: "Kolkata, Asia". */
export function zoneName(zone: string): string {
  const parts = zone.replaceAll('_', ' ').split('/');
  return parts.length > 1 ? `${parts.slice(1).join(', ')}, ${parts[0]}` : zone;
}

/** Every time zone this browser knows, by its place; `zone` among them. */
export function zonesWith(zone: string): { zone: string; name: string }[] {
  const known =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : [];
  return [...new Set([zone, 'UTC', ...known])]
    .map((one) => ({ zone: one, name: zoneName(one) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
