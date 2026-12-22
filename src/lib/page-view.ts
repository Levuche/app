/*
 * The Preview screen (/sites/<id>/view): a signed-in look at the draft, the
 * live version or an earlier one, drawn as visitors would see it, on a
 * phone, a tablet or a computer. The page itself is drawn in a sandboxed
 * frame at /view/<id>/<shown>/<path>, which only the app may frame and
 * only the page's team may open (src/lib/private-paths.ts). Nothing here is
 * shared: a preview link (src/lib/preview-link.ts) shows only the draft.
 * Plain TS with no React, so tests can use it.
 */

/** What the screen shows: the draft, the live version, or version n. */
export type Shown = 'draft' | 'live' | number;

/**
 * `?show=` or the frame's segment read back: 'draft', 'live' or a version
 * number (a whole number from 1). Anything else is null.
 */
export function readShown(value: string | string[] | undefined): Shown | null {
  const one = Array.isArray(value) ? value[0] : value;
  if (one === 'draft' || one === 'live') return one;
  if (one && /^[1-9][0-9]{0,8}$/.test(one)) return Number(one);
  return null;
}

/** The Preview screen's own address, showing `shown`. */
export function viewPath(workspaceId: string, shown: Shown = 'draft') {
  return `/sites/${workspaceId}/view${shown === 'draft' ? '' : `?show=${shown}`}`;
}

/**
 * Where the frame draws `shown`: its home page, or one of its pages or
 * written policies by `path` (a page's path or a policy's slug).
 */
export function viewFramePath(
  workspaceId: string,
  shown: Shown,
  path = ''
): string {
  const base = `/view/${workspaceId}/${shown}`;
  return path ? `${base}/${path}` : base;
}

/**
 * The frame: scripts run in it (the page's own, as on a live page; the
 * app's policy holds it to the app's) with an origin of its own, apart from
 * the app's (no allow-same-origin), so it can't act as the signed-in
 * person. No forms send, and it can't take the screen elsewhere: a link
 * that opens a tab still does. Its response is sandboxed too
 * (src/lib/private-paths.ts), so opened on its own it's no different.
 */
export const VIEW_FRAME_SANDBOX =
  'allow-scripts allow-popups allow-popups-to-escape-sandbox';

/** The widths the page is drawn at, as in the editor. */
export const VIEW_SCREENS = {
  phone: { label: 'Phone', width: 390 },
  tablet: { label: 'Tablet', width: 820 },
  desktop: { label: 'Computer', width: 1200 },
} as const;
export type ViewScreen = keyof typeof VIEW_SCREENS;

/** `?screen=` read back; the phone when it's missing or unknown. */
export function readScreen(value: string | string[] | undefined): ViewScreen {
  const one = Array.isArray(value) ? value[0] : value;
  return one === 'tablet' || one === 'desktop' ? one : 'phone';
}
