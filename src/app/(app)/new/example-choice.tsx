import { exampleTheme, exampleThemeById, type Example } from '@levuche/ui';
import Link from 'next/link';
import { blockName } from '@/lib/example-start';
import { examplesOrigin } from '@/lib/site';

/**
 * The example a new page starts from (#171): its name, its theme's colours
 * and the sections the page will open with, with a way back to a blank
 * start. The made-up words stay on levuche.com: the page gets the sections
 * and the look, and the creator fills each one in.
 */
export function ExampleChoice({ example }: { example: Example }) {
  const colors = exampleTheme(example).colors ?? {};
  const swatches = [colors.bg, colors.surface, colors.accent, colors.text];
  const sections = example.blocks.map((block) => blockName(block.type));
  return (
    <section
      aria-labelledby="example-choice"
      data-testid="example-choice"
      className="bg-lv-card border-lv-border rounded-card p-card flex flex-col gap-3 border-2"
    >
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex shrink-0">
          {swatches.map((color, index) => (
            <span
              key={index}
              className="border-lv-border -ms-1 size-7 rounded-full border-2 first:ms-0"
              style={{ background: color }}
            />
          ))}
        </span>
        <h2 id="example-choice" className="text-lead m-0 font-semibold">
          Starting from {example.name}
        </h2>
      </div>
      <p className="text-lv-text-2 text-small m-0">
        Its {sections.length} sections, in the{' '}
        {exampleThemeById(example.theme).name} theme: {sections.join(', ')}. You
        fill each one in with your own words and pictures.
      </p>
      <p className="text-small m-0 flex flex-wrap gap-x-4 gap-y-1">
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
