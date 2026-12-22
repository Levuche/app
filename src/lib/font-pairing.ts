// Font pairs an AI agent can offer a creator (app#1154): ranked for the
// page's letters (its language, else the script most of its words are
// in), its look and the mood the creator asks for ("calm", "playful"), each
// with sample words in the page's script and the set_design input that
// applies it. The agent shows them and applies one only once the creator
// picks it. Plain data and functions; the tool is suggest_font_pairs.
import {
  catalogueFamily,
  FONT_CATALOGUE,
  FONT_PAIRS,
  languageScript,
  textScripts,
  type CatalogueFamily,
  type CatalogueScript,
  type FontPair,
} from '@levuche/ui';
import { pageLanguage, type PageDesign } from './design.ts';
import { SAMPLE_WORDS, type SampleScript } from './font-picker.ts';

/** The moods a pair can suit, in the words creators use. */
export const PAIR_MOODS = [
  'calm',
  'modern',
  'clean',
  'minimal',
  'bold',
  'strong',
  'elegant',
  'classic',
  'luxury',
  'vintage',
  'friendly',
  'soft',
  'playful',
  'creative',
  'tech',
  'fresh',
  'edgy',
] as const;
export type PairMood = (typeof PAIR_MOODS)[number];

/** What each ready-made pair suits, from its name and its two fonts. */
const MOODS_OF: Record<string, readonly PairMood[]> = {
  'modern-clean': ['modern', 'clean', 'elegant'],
  'bold-minimal': ['bold', 'minimal', 'clean'],
  'elegant-classic': ['elegant', 'classic', 'luxury'],
  'creative-stylish': ['creative', 'playful', 'friendly'],
  'strong-modern': ['strong', 'modern', 'classic', 'calm'],
  'minimal-stylish': ['minimal', 'clean', 'calm', 'modern'],
  'vintage-classic': ['vintage', 'classic', 'bold'],
  'tech-modern': ['tech', 'modern', 'strong'],
  'soft-friendly': ['soft', 'friendly', 'calm', 'playful'],
  'luxury-premium': ['luxury', 'elegant', 'calm', 'classic'],
  'edgy-bold': ['edgy', 'bold', 'strong'],
  'fresh-modern': ['fresh', 'modern', 'friendly'],
  'hindi-modern': ['modern', 'clean', 'fresh'],
  'hindi-classic': ['classic', 'elegant', 'calm'],
  'hindi-friendly': ['friendly', 'soft', 'playful'],
  'gujarati-modern': ['modern', 'clean', 'calm'],
  'gujarati-friendly': ['friendly', 'soft', 'playful'],
  'bengali-modern': ['modern', 'clean', 'calm'],
  'tamil-modern': ['modern', 'clean', 'calm'],
  'arabic-modern': ['modern', 'friendly', 'fresh'],
  'arabic-classic': ['classic', 'elegant', 'calm', 'luxury'],
  'arabic-clean': ['clean', 'minimal', 'calm'],
  'japanese-classic': ['classic', 'calm', 'elegant'],
};

/** What each look suits, so a page's pair fits the look it already has. */
const LOOK_MOODS: Record<string, readonly PairMood[]> = {
  clean: ['clean', 'modern', 'minimal'],
  soft: ['soft', 'friendly', 'calm'],
  bold: ['bold', 'strong', 'edgy'],
  night: ['modern', 'tech', 'bold'],
  paper: ['classic', 'elegant', 'vintage', 'calm'],
  terminal: ['tech', 'modern', 'minimal'],
};

/** Other words for a mood, as a creator might type them. */
const MOOD_WORDS: Record<string, PairMood> = {
  quiet: 'calm',
  peaceful: 'calm',
  relaxed: 'calm',
  gentle: 'soft',
  warm: 'friendly',
  fun: 'playful',
  cute: 'playful',
  simple: 'minimal',
  plain: 'minimal',
  premium: 'luxury',
  fancy: 'luxury',
  posh: 'luxury',
  traditional: 'classic',
  timeless: 'classic',
  retro: 'vintage',
  serious: 'strong',
  professional: 'clean',
  corporate: 'clean',
  techy: 'tech',
  futuristic: 'tech',
  artsy: 'creative',
  arty: 'creative',
  stylish: 'creative',
  loud: 'bold',
  punchy: 'bold',
  young: 'fresh',
  new: 'fresh',
  sharp: 'edgy',
};

/** The moods some words ask for, each once, in the order they come. */
export function moodsIn(words: unknown): PairMood[] {
  if (typeof words !== 'string') return [];
  const found: PairMood[] = [];
  for (const word of words.toLowerCase().match(/[a-z]+/g) ?? []) {
    const mood = (PAIR_MOODS as readonly string[]).includes(word)
      ? (word as PairMood)
      : MOOD_WORDS[word];
    if (mood && !found.includes(mood)) found.push(mood);
  }
  return found;
}

/** The scripts the catalogue has pairs and fonts for, Latin aside. */
const PAIR_SCRIPTS = [
  'devanagari',
  'gujarati',
  'bengali',
  'tamil',
  'arabic',
  'japanese',
] as const;
type PairScript = (typeof PAIR_SCRIPTS)[number];
const isPairScript = (script: unknown): script is PairScript =>
  (PAIR_SCRIPTS as readonly unknown[]).includes(script);

/**
 * The letters the pair has to draw: the page language's script when the
 * catalogue has it, else the one most of the page's words are in, else
 * Latin. Chinese characters count as Japanese, whose fonts draw them.
 */
export function pairScript(
  design: PageDesign,
  words: string
): PairScript | 'latin' {
  const language = languageScript(pageLanguage(design));
  if (isPairScript(language)) return language;
  const counts = new Map<PairScript, number>();
  for (const char of words) {
    const [script] = textScripts(char);
    const one = script === 'han' ? 'japanese' : script;
    if (isPairScript(one)) counts.set(one, (counts.get(one) ?? 0) + 1);
  }
  const latin = (words.match(/[A-Za-z]/g) ?? []).length;
  const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return top && top[1] > latin ? top[0] : 'latin';
}

/** One pair to offer, with what the agent shows the creator. */
export type SuggestedPair = {
  /** A ready-made pair's id, or "<heading id>+<text id>" for one made here. */
  pair: string;
  name: string;
  heading_font: { font: `g:${string}`; name: string; kind: string };
  body_font: { font: `g:${string}`; name: string; kind: string };
  /** Why it fits, in plain words. */
  why: string;
  suits: readonly PairMood[];
  /** Words in the page's script, to show in each font. */
  sample: string;
  /** What set_design takes to apply it, once the creator picks it. */
  apply: { font_pair: string } | { heading_font: string; body_font: string };
};

const fontOf = (family: CatalogueFamily) => ({
  font: `g:${family.id}` as const,
  name: family.family,
  kind: family.category,
});

/** A pair the catalogue doesn't have ready, from two fonts with the letters. */
function madePairs(script: PairScript, have: readonly FontPair[]): FontPair[] {
  const fonts = FONT_CATALOGUE.filter((family) =>
    (family.scripts as readonly string[]).includes(script)
  );
  const headings = fonts.filter((family) =>
    ['serif', 'display'].includes(family.category)
  );
  const texts = fonts.filter((family) => family.category === 'sans');
  const made: FontPair[] = [];
  for (const heading of headings.length ? headings : fonts)
    for (const text of texts)
      if (
        heading.id !== text.id &&
        !have.some(
          (pair) => pair.heading === heading.id && pair.text === text.id
        )
      )
        made.push({
          id: `${heading.id}+${text.id}`,
          name: `${heading.family} and ${text.family}`,
          heading: heading.id,
          text: text.id,
          script: script as CatalogueScript,
        });
  return made;
}

const SCRIPT_WORDS: Record<PairScript | 'latin', string> = {
  latin: 'Latin letters',
  devanagari: 'Hindi letters',
  gujarati: 'Gujarati letters',
  bengali: 'Bengali letters',
  tamil: 'Tamil letters',
  arabic: 'Arabic letters',
  japanese: 'Japanese letters',
};

/**
 * Up to `count` pairs for the page, best first: those for its letters,
 * ranked by the moods asked for (three points each), then the moods of its
 * look (one each), then the catalogue's own order.
 */
export function suggestFontPairs({
  design,
  words,
  mood,
  count = 3,
}: {
  design: PageDesign;
  words: string;
  mood?: string;
  count?: number;
}): {
  script: PairScript | 'latin';
  moods: PairMood[];
  pairs: SuggestedPair[];
} {
  const script = pairScript(design, words);
  const asked = moodsIn(mood);
  const look = LOOK_MOODS[design.look ?? ''] ?? [];
  const ready = FONT_PAIRS.filter((pair) =>
    script === 'latin' ? !pair.script : pair.script === script
  );
  const pool =
    script !== 'latin' && ready.length < count
      ? [...ready, ...madePairs(script, ready)]
      : ready;
  const score = (pair: FontPair) => {
    const suits = MOODS_OF[pair.id] ?? [];
    return (
      asked.filter((one) => suits.includes(one)).length * 3 +
      look.filter((one) => suits.includes(one)).length
    );
  };
  const ranked = pool
    .map((pair, at) => ({ pair, at, score: score(pair) }))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, Math.max(1, Math.min(5, count)));
  const sample = SAMPLE_WORDS[script as SampleScript];
  const pairs: SuggestedPair[] = [];
  for (const { pair } of ranked) {
    const heading = catalogueFamily(pair.heading);
    const text = catalogueFamily(pair.text);
    if (!heading || !text) continue;
    const suits = MOODS_OF[pair.id] ?? [];
    const matched = asked.filter((one) => suits.includes(one));
    const reasons = [
      matched.length
        ? `${matched.join(' and ')}, as asked`
        : suits.length
          ? suits.slice(0, 2).join(' and ')
          : `${heading.category} headings over ${text.category} words`,
      `both fonts have ${SCRIPT_WORDS[script]}`,
    ];
    const isReady = FONT_PAIRS.some((one) => one.id === pair.id);
    pairs.push({
      pair: pair.id,
      name: pair.name,
      heading_font: fontOf(heading),
      body_font: fontOf(text),
      why: `${reasons[0][0]!.toUpperCase()}${reasons[0].slice(1)}; ${reasons[1]}.`,
      suits,
      sample,
      apply: isReady
        ? { font_pair: pair.id }
        : { heading_font: `g:${heading.id}`, body_font: `g:${text.id}` },
    });
  }
  return { script, moods: asked, pairs };
}
