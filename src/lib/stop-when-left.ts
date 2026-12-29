/**
 * Answers `request` with `answer`, handing it a copy of the request whose
 * signal is raised once whoever asked stops reading the answer (worker.mjs).
 */
export async function stopWhenLeft(
  request: Request,
  answer: (request: Request) => Promise<Response>
): Promise<Response> {
  const left = new AbortController();
  const response = await answer(new Request(request, { signal: left.signal }));
  if (!response.body) return response;
  const reader = response.body.getReader();
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      async cancel(reason) {
        left.abort(reason);
        await reader.cancel(reason);
      },
    },
    // Read a part only when the visitor's side asks for it.
    { highWaterMark: 0 }
  );
  return new Response(body, response);
}
