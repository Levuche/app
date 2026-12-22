/**
 * Levuche's icon (the amber bag with a check, on its navy square) and the
 * lowercase wordmark beside it: the logo every header and simple page in
 * the app and on levuche.page shows, the same lockup as levuche.com's
 * header (owner, 9 Dec 2026). The square stays navy in dark mode, as in
 * the on-dark logo; only the word turns light. Plain SVG and text, so it
 * draws with no script on levuche.page. The paths are the brand file's
 * (Levuche/design brand/logo/svg/levuche-icon.svg), never redrawn.
 */
export function LevucheIcon({
  size = 28,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      className={['shrink-0', className].filter(Boolean).join(' ')}
    >
      <rect width="512" height="512" rx="116" fill="#24257A" />
      <g transform="translate(0 -26)">
        <path
          d="M190 204 C190 140 322 140 322 204"
          fill="none"
          stroke="#FFB627"
          strokeWidth="20"
          strokeLinecap="round"
        />
        <path
          d="M170 190 H342 Q370 190 373 218 L384 342 Q387 384 345 384 H240 L176 432 L188 384 H167 Q125 384 128 342 L139 218 Q142 190 170 190 Z"
          fill="#FFB627"
        />
        <path
          d="M204 290 L244 328 L310 254"
          fill="none"
          stroke="#24257A"
          strokeWidth="28"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/**
 * The logo's classes: the wordmark's size and navy, light in the app's
 * dark mode (`dark`). levuche.page's own screens have no dark mode, so
 * they pass `dark: false`.
 */
export const logoClasses = ({ dark = true }: { dark?: boolean } = {}) =>
  [
    'text-logo text-lv-brand inline-flex w-fit shrink-0 items-center gap-2 no-underline',
    dark ? 'dark:text-lv-text' : '',
  ]
    .filter(Boolean)
    .join(' ');

/**
 * What goes inside the logo's link or paragraph: the icon, then the word.
 * The icon is hidden from screen readers, so the link reads "levuche".
 * `compact` (the signed-in header, which also holds the page switcher and
 * the account button) shows only the icon on screens under 360 px, so
 * nothing overlaps at 320; screen readers still read the word.
 */
export function LevucheLogoMark({ compact = false }: { compact?: boolean }) {
  return (
    <>
      <LevucheIcon />
      <span className={compact ? 'max-[359px]:sr-only' : undefined}>
        levuche
      </span>
    </>
  );
}

/** The logo with no link, for simple pages that have no header. */
export function LevucheLogo() {
  return (
    <p className={`m-0 ${logoClasses()}`} data-levuche-logo="">
      <LevucheLogoMark />
    </p>
  );
}

/**
 * The logo as a link out of the app, for the sign-in screen (#693): a
 * signed-out visitor goes to levuche.com from it, as from the site's header.
 */
export function LevucheLogoLink({ href }: { href: string }) {
  return (
    <p className="m-0">
      <a href={href} className={logoClasses()} data-levuche-logo="">
        <LevucheLogoMark />
      </a>
    </p>
  );
}
