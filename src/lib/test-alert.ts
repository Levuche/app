/**
 * What the test alert writes. The words never change and name nobody:
 * Cloudflare puts the same error into one issue, and the alert has to come
 * for one it has seen before too (docs/DEPLOY.md, "Error alerts").
 */
export const TEST_ALERT =
  'TestAlert: a made-up error from the staff page. Nothing is wrong.';

/** Writes it once, the way every real error is written. False if it couldn't. */
export function sendTestAlert(): boolean {
  try {
    console.error(TEST_ALERT);
    return true;
  } catch {
    return false;
  }
}
