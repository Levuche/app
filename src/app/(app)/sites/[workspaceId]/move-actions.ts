'use server';

import { cookies } from 'next/headers';
import {
  MOVE_COOKIE,
  makeMoveTicket,
  moveCookieOptions,
} from '@/lib/move-ticket';
import { appUrl } from '@/lib/site';
import { database, siteAction } from '@/lib/sites';

/** What "Sign in and keep this page" answers before it signs the guest out. */
export type MoveStart = { ok: true } | { ok: false; message: string };

const NOT_MOVABLE =
  'This page can’t be moved to another account. Use another email to keep it.';

/**
 * "Sign in and keep this page" (#1112): a guest whose email already has a
 * Levuche account keeps the page by signing in with that account. Before
 * the browser signs the guest out, this writes a one-time move ticket for
 * the page and puts its secret in a cookie; /move, signed in as the real
 * account, takes it. Only the guest who made the page (its owner) can
 * start a move, and only for a page that isn't live or a showcase.
 */
export const startMove = siteAction(
  'delete',
  {
    workspace: (workspaceId: string) => workspaceId,
    refused: (whoCan): MoveStart => ({ ok: false, message: whoCan }),
    limited: false,
  },
  async (access, workspaceId: string): Promise<MoveStart> => {
    const { site } = access;
    if (!access.guest || site.status !== 'unpublished' || site.showcaseFor)
      return { ok: false, message: NOT_MOVABLE };
    const token = await makeMoveTicket(await database(), {
      guestId: access.userId,
      siteId: site.id,
      workspaceId,
    });
    (await cookies()).set(
      MOVE_COOKIE,
      token,
      moveCookieOptions(appUrl.startsWith('https:'))
    );
    return { ok: true };
  }
);
