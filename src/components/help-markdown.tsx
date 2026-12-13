import Link from 'next/link';
import { Fragment } from 'react';
import { type Block, type Inline, PICTURE_SIZE } from '@/lib/help';
import { onOurWebsite } from '@/lib/site';

const link = 'text-lv-link font-semibold underline underline-offset-4';
const code =
  'bg-lv-surface-2 rounded-md px-1.5 py-0.5 font-mono text-[0.9em] break-words';

/** A guide's words, as React elements: never as HTML. */
function Inlines({ inlines }: { inlines: Inline[] }) {
  return inlines.map((inline, i) => {
    switch (inline.type) {
      case 'text':
        return <Fragment key={i}>{inline.text}</Fragment>;
      case 'strong':
        return (
          <strong key={i} className="font-semibold">
            <Inlines inlines={inline.children} />
          </strong>
        );
      case 'em':
        return (
          <em key={i}>
            <Inlines inlines={inline.children} />
          </em>
        );
      case 'code':
        return (
          <code key={i} className={code}>
            {inline.text}
          </code>
        );
      case 'link':
        // Guides and app paths stay in the app; an https address opens
        // without passing on where the creator came from. A guide's
        // levuche.com links go to this environment's website (#292).
        return inline.href.startsWith('https://') ? (
          <a
            key={i}
            href={onOurWebsite(inline.href)}
            rel="noopener noreferrer"
            className={link}
          >
            <Inlines inlines={inline.children} />
          </a>
        ) : (
          <Link key={i} href={inline.href} className={link}>
            <Inlines inlines={inline.children} />
          </Link>
        );
    }
  });
}

/**
 * A help guide's blocks (src/lib/help.ts), below the page's own h1: a
 * guide's `##` is an h2 and `###` an h3, with ids to link to. In the help
 * panel, whose title is an h2, `headingLevel={3}` moves each one down.
 */
export function HelpMarkdown({
  blocks,
  headingLevel = 2,
}: {
  blocks: Block[];
  /** The element for a guide's `##`. */
  headingLevel?: 2 | 3;
}) {
  return blocks.map((block, i) => {
    switch (block.type) {
      case 'heading': {
        // The screen's h1 is the guide's title; any other `#` heading in
        // the file sits under it.
        const level = Math.max(block.level, 2);
        const Heading = `h${Math.min(level + headingLevel - 2, 6)}` as
          'h2' | 'h3' | 'h4' | 'h5';
        return (
          <Heading
            key={i}
            id={block.id}
            className={`${level === 2 ? 'text-app-heading mt-4 font-semibold' : 'text-app-heading mt-2 font-semibold'} mb-0 scroll-mt-4`}
          >
            <Inlines inlines={block.children} />
          </Heading>
        );
      }
      case 'paragraph':
        return (
          <p key={i} className="m-0">
            <Inlines inlines={block.children} />
          </p>
        );
      case 'list': {
        const List = block.ordered ? 'ol' : 'ul';
        return (
          <List
            key={i}
            start={block.ordered && block.start !== 1 ? block.start : undefined}
            className={`m-0 flex flex-col gap-2 ps-6 ${block.ordered ? 'list-decimal' : 'list-disc'}`}
          >
            {block.items.map((item, j) => (
              <li key={j} className="ps-1">
                <Inlines inlines={item} />
              </li>
            ))}
          </List>
        );
      }
      case 'picture':
        return (
          // eslint-disable-next-line @next/next/no-img-element -- a guide's own picture from public/, drawn at its size scaled to fit
          <img
            key={i}
            src={block.src}
            alt={block.alt}
            width={PICTURE_SIZE.width}
            height={PICTURE_SIZE.height}
            loading="lazy"
            decoding="async"
            data-guide-picture
            className="border-lv-line rounded-app-md h-auto w-full max-w-full border"
          />
        );
      case 'code':
        return (
          <pre
            key={i}
            className="bg-lv-surface-2 rounded-app-md text-app-small m-0 overflow-x-auto p-3"
          >
            <code className="font-mono">{block.text}</code>
          </pre>
        );
    }
  });
}
