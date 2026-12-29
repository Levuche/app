/**
 * The app's Worker entry (wrangler.jsonc, "main"): OpenNext's own Worker,
 * told when a visitor leaves before their page has finished.
 *
 * A browser drops the pages it was loading ahead as soon as someone clicks
 * on. OpenNext only hears of that through the request's signal, which
 * Cloudflare doesn't raise here, so since Next.js 16.5 the page's work waited
 * for a reader that had gone, and Cloudflare logged "your Worker's code had
 * hung". Here the answer's own stream says when its reader has gone, and the
 * request's signal then stops the work.
 */
import app from './.open-next/worker.js';
import { stopWhenLeft } from './src/lib/stop-when-left.ts';

const worker = {
  fetch: (request, env, ctx) =>
    stopWhenLeft(request, (listening) => app.fetch(listening, env, ctx)),
};

export default worker;
