/*
 * Locked link (#513): a link behind a code, an age check or a warning. An
 * age check and a warning are asked on the page itself, with the link in
 * it. A code is checked on the server: a live page runs no script, so what
 * the visitor types is posted to the page (`?unlock=<block id>`,
 * sites/src/unlock.ts). The code and the link behind it never reach the
 * page (readyProps in blocks.ts leaves both out); the link shows only to
 * the visitor who typed the right code.
 *
 * Plain functions, so they run in both Workers, the editor and tests.
 */
import { isSafeHref } from '@levuche/ui';
import { UNLOCK_QUERY, type FormState } from './forms.ts';
import { madeAnchor } from './section-anchor.ts';

export const LOCKED_LINK = 'locked-link';

/** Settings the server alone reads: the panel has them, the page never does. */
export const LOCKED_LINK_SECRETS: readonly string[] = ['code'];

/**
 * What a code's link misses when it isn't a web page: the visitor is sent
 * on by the page itself, which opens no email, phone number or pop-up.
 */
export const CODE_NEEDS_WEB_LINK = 'A link that starts with https://';

type Props = Readonly<Record<string, unknown>>;

const textOf = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export const asksForCode = (props: Props) => props.mode === 'code';

/** The web page a code opens, as saved, or null when it can't open one. */
export function codeTarget(props: Props): string | null {
  const href = textOf(props.href);
  return /^https?:\/\//i.test(href) && isSafeHref(href) ? href : null;
}

/** A code as it's compared: outer spaces and capital letters don't count. */
const plainCode = (value: unknown) =>
  textOf(value).normalize('NFKC').toLowerCase();

/** Whether what a visitor typed is the section's code. */
export function rightCode(typed: unknown, code: unknown): boolean {
  const wanted = plainCode(code);
  const given = plainCode(typed);
  if (!wanted || given.length !== wanted.length) return false;
  // Every letter is looked at, so the time taken says nothing about it.
  let differs = 0;
  for (let i = 0; i < wanted.length; i++)
    differs |= wanted.charCodeAt(i) ^ given.charCodeAt(i);
  return differs === 0;
}

/**
 * The props a live page adds to a locked link that asks for a code: where
 * the code is posted, and whether the one just typed was wrong. The address
 * ends at the section itself, as a form's does (formAction), so what a wrong
 * code says is in view and not the top of the page.
 */
export function unlockProps(
  props: Props,
  blockId: string,
  state?: FormState | null
): { unlockAction?: string; unlockFailed?: true } {
  if (!asksForCode(props)) return {};
  return {
    unlockAction: `?${UNLOCK_QUERY}=${encodeURIComponent(blockId)}#${madeAnchor(blockId)}`,
    ...(state?.blockId === blockId && state.status === 'error'
      ? { unlockFailed: true as const }
      : {}),
  };
}

/**
 * The links behind a page's codes, with each section's words, for the
 * Levuche team looking at a reported page: the page itself doesn't show
 * them.
 */
export function hiddenLinks(
  blocks: readonly { id: string; type: string; props?: unknown }[]
): { id: string; label: string; href: string }[] {
  return blocks.flatMap(({ id, type, props }) => {
    if (type !== LOCKED_LINK || typeof props !== 'object' || !props) return [];
    const own = props as Props;
    const href = textOf(own.href);
    return asksForCode(own) && href
      ? [{ id, label: textOf(own.label), href }]
      : [];
  });
}
