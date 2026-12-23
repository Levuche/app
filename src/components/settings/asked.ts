import { createContext } from 'react';

/** A setting picked on the page: the section it's in and its path. */
export type Asked = { section: string; path: string };

/**
 * The setting just picked on the page, for the lists and groups folded
 * around it: each opens itself, since a folded one's settings aren't drawn
 * and the editor couldn't find the box to give the keyboard to. A new one
 * for each pick, and null again once the editor has answered it.
 */
export const AskedSetting = createContext<Asked | null>(null);
