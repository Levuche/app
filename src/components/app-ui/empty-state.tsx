import type { ReactNode } from 'react';
import { cn } from '@levuche/kit';

export type EmptyKind = 'first-use' | 'no-results' | 'error' | 'no-access';

const art: Record<EmptyKind, ReactNode> = {
  'first-use': <path d="M10 6v8M6 10h8" />,
  'no-results': (
    <>
      <circle cx="9" cy="9" r="4.5" />
      <path d="M12.5 12.5l3 3" />
    </>
  ),
  error: <path d="M10 6.5v4M10 13.5h.01" />,
  'no-access': (
    <>
      <rect x="6" y="9" width="8" height="6" rx="1.5" />
      <path d="M7.75 9V7.5a2.25 2.25 0 014.5 0V9" />
    </>
  ),
};

/**
 * What a screen or card says when it has nothing to show (app#840): a quiet
 * icon, a title, a line or two and at most two buttons. First use says
 * what will be here and how to fill it; no results says what was searched;
 * an error says what didn't load and gives a reference for support; no
 * access says who can see it. For first use, `preview` can show a faded
 * miniature of the rows to come.
 */
export function EmptyState({
  kind,
  title,
  children,
  actions,
  reference,
  preview,
  headingLevel = 2,
  className,
}: {
  kind: EmptyKind;
  title: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  /** A code to give support, for errors. */
  reference?: string;
  preview?: ReactNode;
  /** 1 when it's the whole screen's message (not found, an error). */
  headingLevel?: 1 | 2 | 3;
  className?: string;
}) {
  const Heading = (['h1', 'h2', 'h3'] as const)[headingLevel - 1];
  return (
    <div
      data-empty={kind}
      role={kind === 'error' ? 'alert' : undefined}
      className={cn(
        'font-app grid justify-items-center gap-1 px-4 py-8 text-center',
        className
      )}
    >
      {preview ? (
        <div
          aria-hidden
          className="mb-3 grid w-[min(260px,100%)] gap-2 opacity-50"
        >
          {preview}
        </div>
      ) : (
        <svg
          aria-hidden
          viewBox="0 0 20 20"
          className={cn(
            'mb-1 size-5 fill-none stroke-current [stroke-width:1.75] [stroke-linecap:round] [stroke-linejoin:round]',
            kind === 'error' ? 'text-lv-danger' : 'text-lv-text-3'
          )}
        >
          {kind === 'error' || kind === 'first-use' ? (
            <circle cx="10" cy="10" r="7.25" />
          ) : null}
          {art[kind]}
        </svg>
      )}
      <Heading className="text-app-heading text-lv-text m-0">{title}</Heading>
      {children ? (
        <div className="text-app-body text-lv-text-2 m-0 max-w-[40ch]">
          {children}
        </div>
      ) : null}
      {actions ? (
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {actions}
        </div>
      ) : null}
      {reference ? (
        <p className="text-app-small text-lv-text-3 m-0 tabular-nums">
          Reference: {reference}
        </p>
      ) : null}
    </div>
  );
}
