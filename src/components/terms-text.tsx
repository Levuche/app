/**
 * A legal text as published (the Seller terms, the fans' terms), as plain text: a line starting with #
 * is a heading, lines starting with - or * a list, anything else a
 * paragraph. Nothing in the doc becomes HTML.
 */
export function TermsText({ body }: { body: string }) {
  const blocks = body
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  const plain = (line: string) => line.replace(/\*\*|__/g, '');
  return (
    <div className="flex flex-col gap-3">
      {blocks.map((block, at) => {
        const lines = block.split('\n').map((line) => line.trim());
        if (/^#{1,6}\s/.test(lines[0]))
          return (
            <h3 key={at} className="text-app-body m-0 font-semibold">
              {plain(lines[0].replace(/^#{1,6}\s+/, ''))}
            </h3>
          );
        if (lines.every((line) => /^[-*]\s/.test(line)))
          return (
            <ul key={at} className="m-0 flex list-disc flex-col gap-1 ps-6">
              {lines.map((line, one) => (
                <li key={one}>{plain(line.replace(/^[-*]\s+/, ''))}</li>
              ))}
            </ul>
          );
        return (
          <p key={at} className="m-0">
            {plain(lines.join(' '))}
          </p>
        );
      })}
    </div>
  );
}
