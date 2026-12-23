import { mixedExamples } from '@levuche/ui';
import { IdeaCards, type Idea } from './idea-cards';

/** How many ideas the card shows. */
const SHOWN = 3;

/** A few of levuche.com's examples, the same ones for a site every time. */
function ideasFor(seed: string): Idea[] {
  const all = mixedExamples(2);
  let start = 0;
  for (const letter of seed) start = (start * 31 + letter.charCodeAt(0)) % 997;
  return Array.from({ length: SHOWN }, (_, step) => {
    const { category, slug, name, tagline } = all[(start + step) % all.length];
    return { category, slug, name, tagline };
  });
}

/**
 * "Ideas for your page" on the overview (#172): three of levuche.com's
 * example pages, as small cards of their name and line. Each opens a sheet with a bigger look, a link
 * to every example, and "Use this example", which asks how (#581): replace
 * the page with it, take its look only, or add its sections. Whatever they
 * pick comes as levuche.com draws it, sample words and pictures included,
 * so the preview shows what they picked. Nothing goes live until the
 * creator publishes. They're picked here, on the server, so the browser
 * gets these three names and not every example there is.
 */
export function ExampleIdeas({
  workspaceId,
  sections,
}: {
  workspaceId: string;
  /** How many sections the home page holds now. */
  sections: number;
}) {
  return (
    <IdeaCards
      workspaceId={workspaceId}
      sections={sections}
      ideas={ideasFor(workspaceId)}
    />
  );
}
