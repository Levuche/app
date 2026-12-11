import { exampleTheme, exampleThemeById, type Example } from '@levuche/ui';
import Link from 'next/link';
import { blockName } from '@/lib/example-start';
import { examplesOrigin } from '@/lib/site';

/**
 * The example a new page starts from (#171): its name, its theme's colours
 * and its sections, with a way back to a blank start. The form under it
 * asks whether the page starts as a copy of it or with its look only (#582).
 */
export function ExampleChoice({ example }: { example: Example }) {
  const colors = exampleTheme(example).colors ?? {};
  const swatches = [colors.bg, colors.surface, colors.accent, colors.text];
  const sections = example.blocks.map((block) => blockName(block.type));
  return (
    <section
      aria-labelledby="example-choice"
      data-testid="example-choice"
      className="bg-lv-surface border-lv-line rounded-app-lg p-card flex flex-col gap-3 border"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex shrink-0">
          {swatches.map((color, index) => (
            <span
              key={index}
              className="border-lv-line -ms-1 size-7 rounded-full border first:ms-0"
              style={{ background: color }}
            />
          ))}
        </span>
        <h2 id="example-choice" className="text-app-heading m-0 font-semibold">
          Starting from {example.name}
        </h2>
      </div>
      <p className="text-lv-text-2 text-app-small m-0">
        Its {sections.length} sections, in the{' '}
        {exampleThemeById(example.theme).name} theme: {sections.join(', ')}.
        Your page can start as a copy of it, sample words and pictures included,
        or with its look only.
      </p>
      <p className="text-app-small m-0 flex flex-wrap gap-x-4 gap-y-1">
        <a
          href={`${examplesOrigin}/examples/${example.category}/${example.slug}`}
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          See the example
        </a>
        <Link
          href="/new"
          className="text-lv-link font-semibold underline-offset-4 hover:underline"
        >
          Start blank instead
        </Link>
      </p>
    </section>
  );
}
