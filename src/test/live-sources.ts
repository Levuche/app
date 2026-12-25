// Stand-ins for the sites live sections are read from (#253), for tests:
// nothing here reaches YouTube, GitHub, npm or a blog. Everything is made up.

/** A small JPEG of the given size. */
export function jpeg(width: number, height: number) {
  const be16 = (n: number) => [(n >> 8) & 0xff, n & 0xff];
  const segment = (marker: number, body: number[]) => [
    0xff,
    marker,
    ...be16(body.length + 2),
    ...body,
  ];
  return new Uint8Array([
    0xff,
    0xd8,
    ...segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...segment(0xc0, [8, ...be16(height), ...be16(width), 1, 1, 0x11, 0]),
    ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    0x12,
    0x34,
    0xff,
    0xd9,
  ]);
}

export type Answer =
  | { status: number }
  | { type: string; body: string }
  | { picture: Uint8Array }
  | { json: unknown };

/** A web of made-up sites: what each address answers, and what was asked. */
export function madeUpWeb(answers: Record<string, Answer> = {}) {
  const asked: string[] = [];
  const headers: Record<string, string>[] = [];
  /** What was sent with each, if anything. */
  const sent: (string | undefined)[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    asked.push(url);
    headers.push({ ...(init?.headers as Record<string, string>) });
    sent.push(typeof init?.body === 'string' ? init.body : undefined);
    const answer = answers[url];
    if (!answer) return new Response('missing', { status: 404 });
    if ('status' in answer)
      return new Response('no', { status: answer.status });
    if ('picture' in answer)
      return new Response(new Uint8Array(answer.picture), {
        headers: { 'content-type': 'image/jpeg' },
      });
    if ('json' in answer)
      return new Response(JSON.stringify(answer.json), {
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    return new Response(answer.body, {
      headers: { 'content-type': answer.type },
    });
  }) as typeof globalThis.fetch;
  return { answers, asked, headers, sent, fetch };
}

/** A blog's feed with these posts, newest first. */
export const blogFeed = (
  posts: { title: string; day: string; picture?: string }[]
): Answer => ({
  type: 'application/rss+xml; charset=utf-8',
  body: `<rss version="2.0"><channel><title>Blog</title>${posts
    .map(
      ({ title, day, picture }) => `<item><title>${title}</title>
      <link>https://blog.example.com/${encodeURIComponent(title)}</link>
      <pubDate>${new Date(day).toUTCString()}</pubDate>
      ${picture ? `<media:thumbnail url="${picture}"/>` : ''}</item>`
    )
    .join('')}</channel></rss>`,
});
