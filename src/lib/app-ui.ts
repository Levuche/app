/*
 * The decisions behind the app's shared controls (app#840), kept apart
 * from React so each one has a test: when a skeleton shows, how arrow keys
 * move along tabs, where typing a letter jumps in a menu, which chip a
 * status gets and how a count reads.
 */

/** A count badge: up to 99, then 99+. */
export const countLabel = (count: number) =>
  count > 99 ? '99+' : String(Math.max(0, Math.floor(count)));

/*
 * Loading: nothing for the first 300 ms, so a quick load doesn't flash;
 * once a skeleton shows it stays at least 400 ms, so it doesn't flicker.
 */
export const SKELETON_DELAY = 300;
export const SKELETON_MIN = 400;

export type LoadingView = { show: boolean; recheckIn: number | null };

/**
 * Whether the skeleton shows now, and in how many ms to ask again.
 * `started` is when loading began, `shownAt` when the skeleton appeared
 * (null if it hasn't), `done` whether loading has finished.
 */
export function loadingView(
  now: number,
  started: number,
  shownAt: number | null,
  done: boolean
): LoadingView {
  if (shownAt === null) {
    if (done) return { show: false, recheckIn: null };
    const wait = started + SKELETON_DELAY - now;
    return wait > 0
      ? { show: false, recheckIn: wait }
      : { show: true, recheckIn: null };
  }
  if (!done) return { show: true, recheckIn: null };
  const left = shownAt + SKELETON_MIN - now;
  return left > 0
    ? { show: true, recheckIn: left }
    : { show: false, recheckIn: null };
}

/** The tab or segment a key moves to, or null if the key isn't for it. */
export function moveIndex(
  index: number,
  count: number,
  key: string,
  orientation: 'horizontal' | 'vertical' = 'horizontal'
): number | null {
  if (count < 1) return null;
  const back = orientation === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
  const on = orientation === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
  if (key === on) return (index + 1) % count;
  if (key === back) return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/**
 * Typing a letter in a menu jumps to the next item starting with it, after
 * the one with focus, wrapping round; disabled items are skipped.
 */
export function typeAhead(
  labels: { label: string; disabled?: boolean }[],
  from: number,
  letter: string
): number | null {
  const want = letter.toLocaleLowerCase();
  if (want.length !== 1 || !want.trim()) return null;
  for (let step = 1; step <= labels.length; step++) {
    const at = (from + step) % labels.length;
    const item = labels[at];
    if (
      !item.disabled &&
      item.label.trim().toLocaleLowerCase().startsWith(want)
    )
      return at;
  }
  return null;
}

/*
 * Status chips: one set for every status in the app. Only live has a dot;
 * the word always says the state too, so colour is never the only sign.
 */
export type ChipTone = 'live' | 'ok' | 'draft' | 'fix' | 'info' | 'plain';

export const chipToneClasses: Record<ChipTone, string> = {
  live: 'bg-lv-success-soft text-lv-on-success-soft',
  ok: 'bg-lv-success-soft text-lv-on-success-soft',
  draft: 'bg-lv-accent-soft text-lv-on-accent-soft',
  fix: 'bg-lv-danger-soft text-lv-on-danger-soft',
  info: 'bg-lv-brand-soft text-lv-on-brand-soft',
  plain: 'bg-lv-surface-2 text-lv-text-2',
};

export const chipHasDot = (tone: ChipTone) => tone === 'live';

/* Banners: one per screen, the most urgent, at the top of the content. */
export type BannerTone = 'info' | 'warn' | 'ok' | 'err';

export const bannerToneClasses: Record<BannerTone, string> = {
  info: 'bg-lv-brand-soft text-lv-on-brand-soft',
  warn: 'bg-lv-accent-soft text-lv-on-accent-soft',
  ok: 'bg-lv-success-soft text-lv-on-success-soft',
  err: 'bg-lv-danger-soft text-lv-on-danger-soft',
};

/** A banner that says something is wrong is read out at once. */
export const bannerRole = (tone: BannerTone) =>
  tone === 'err' ? 'alert' : 'status';

/** Which of several banners a screen shows: the most urgent one. */
export function mostUrgent<T extends { tone: BannerTone }>(
  banners: T[]
): T | null {
  const rank: Record<BannerTone, number> = { err: 0, warn: 1, info: 2, ok: 3 };
  return banners.reduce<T | null>(
    (best, banner) =>
      best === null || rank[banner.tone] < rank[best.tone] ? banner : best,
    null
  );
}

/*
 * Fields check on leaving them, not on each key; once a field has shown an
 * error it checks on each key, so the error goes the moment it's fixed.
 */
export const checksNow = (event: 'blur' | 'input', shownError: boolean) =>
  event === 'blur' || shownError;

/** The ids a field's input points at: its hint, its error, its counter. */
export const describedIds = (...ids: (string | false | null | undefined)[]) =>
  ids.filter(Boolean).join(' ') || undefined;

/* Buttons: see buttonClasses in ./button.ts. */
export const buttonLooks = {
  primary:
    'bg-lv-primary border-lv-primary text-lv-on-primary font-semibold hover:bg-lv-primary-hover hover:border-lv-primary-hover active:bg-lv-primary-active',
  secondary:
    'bg-lv-surface border-lv-line text-lv-text hover:bg-lv-surface-2 active:bg-lv-surface-3',
  ghost:
    'bg-transparent border-transparent text-lv-text-2 hover:bg-lv-surface-2 hover:text-lv-text active:bg-lv-surface-3',
  danger:
    'bg-lv-surface border-lv-line text-lv-danger hover:bg-lv-danger-soft hover:border-lv-danger-border active:bg-lv-danger-soft',
  'danger-fill':
    'bg-lv-danger border-lv-danger text-lv-on-danger font-semibold hover:bg-lv-danger-hover hover:border-lv-danger-hover',
} as const;

const buttonAliases = { outline: 'secondary', quiet: 'ghost' } as const;

export type ButtonLook = keyof typeof buttonLooks | keyof typeof buttonAliases;
export type ButtonSize = 'sm' | 'md' | 'lg';

export const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-app-control-sm rounded-app-sm px-2 text-app-small font-medium',
  md: 'h-app-control rounded-app-md px-3 text-app-label',
  lg: 'h-app-control-lg rounded-app-md px-4 text-app-body font-medium',
};

/** The look a name stands for, older names included. */
export const lookOf = (look: ButtonLook): keyof typeof buttonLooks =>
  look in buttonAliases
    ? buttonAliases[look as keyof typeof buttonAliases]
    : (look as keyof typeof buttonLooks);

/** What every button shares: press, focus ring, disabled and busy. */
export const buttonBase = [
  'font-app inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 border whitespace-nowrap no-underline transition-[background-color,border-color,color,transform] duration-(--lv-duration-fast) ease-app-out select-none active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 aria-busy:cursor-progress motion-reduce:transition-none motion-reduce:active:scale-100',
  'focus-visible:outline-lv-focus focus-visible:outline-2 focus-visible:outline-offset-2',
];

/** The box of a text field (app#840), for a field drawn outside field.tsx. */
export const fieldBox =
  'font-app bg-lv-surface text-lv-text border-lv-line-strong placeholder:text-lv-text-3 hover:border-lv-text-2 focus:border-lv-focus focus:ring-lv-focus aria-invalid:border-lv-danger aria-invalid:ring-lv-danger read-only:bg-lv-surface-2 read-only:border-lv-line disabled:bg-lv-surface-2 disabled:text-lv-text-3 disabled:border-lv-line w-full rounded-app-md border px-3 text-base transition-[border-color,box-shadow] duration-(--lv-duration-fast) outline-none focus:ring-1 aria-invalid:ring-1 disabled:cursor-not-allowed motion-reduce:transition-none pointer-fine:text-app-body';
