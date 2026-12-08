/**
 * Refuses a form POST that another site sent. `refuseCrossSiteAuthPost` from
 * the Buildbase SDK only takes JSON, so the showcase's plain forms (which
 * work without a script) use this: the browser's Origin, or its
 * Sec-Fetch-Site, must say the post came from this app.
 */
export function refuseCrossSiteFormPost(request: Request): Response | null {
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  const ours = new URL(request.url).origin;
  // A showcase sends no referrer, so its posts carry Origin "null": the
  // browser's Sec-Fetch-Site says where they came from. A browser without
  // it must send our own Origin.
  const fine = site ? site === 'same-origin' : origin === ours;
  return fine ? null : Response.json({ error: 'Not allowed' }, { status: 403 });
}
