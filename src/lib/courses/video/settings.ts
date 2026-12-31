/*
 * Which video host this Worker has, from its settings: null until all of its
 * keys are there, and then video says it isn't set up yet.
 */
import type { VideoHost } from './host.ts';
import { muxHost } from './mux.ts';

const clean = (value: string | undefined) => value?.trim() || null;

/** A stand-in is only ever this computer: never a place on the internet. */
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+(\/[\w/-]*)?$/;

export function videoHost(
  env: Record<string, string | undefined>,
  more: { fetchFn?: typeof fetch; clock?: () => Date } = {}
): VideoHost | null {
  const tokenId = clean(env.MUX_TOKEN_ID);
  const tokenSecret = clean(env.MUX_TOKEN_SECRET);
  const signingKeyId = clean(env.MUX_SIGNING_KEY_ID);
  const signingKey = clean(env.MUX_SIGNING_KEY);
  if (!tokenId || !tokenSecret || !signingKeyId || !signingKey) return null;
  const standIn = clean(env.MUX_STAND_IN);
  return muxHost({
    tokenId,
    tokenSecret,
    signingKeyId,
    signingKey,
    webhookSecret: clean(env.MUX_WEBHOOK_SECRET),
    standIn: standIn && LOCAL.test(standIn) ? standIn : null,
    ...more,
  });
}
