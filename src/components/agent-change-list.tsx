import Link from 'next/link';
import type { AgentChangeLine } from '@/lib/publish';

const link = 'text-lv-link font-semibold underline-offset-4 hover:underline';

/**
 * What AI agents changed since the live version (agentChangeLines), one
 * line each, with every link written out in full so its words can't hide
 * where it goes. On the Publish screen and an agent's publish request.
 */
export function AgentChangeList({
  workspaceId,
  lines,
}: {
  workspaceId: string;
  lines: AgentChangeLine[];
}) {
  return (
    <ul className="m-0 flex flex-col gap-3 pl-5">
      {lines.map((line) => (
        <li
          key={`${line.what}:${line.blockId ?? line.label}:${line.page}`}
          data-agent-change={line.what}
        >
          <span className="font-semibold">{line.label}</span>
          {line.what === 'reordered'
            ? ': sections put in a new order.'
            : line.what === 'layout'
              ? ': layout on bigger screens changed.'
              : line.what === 'site'
                ? ': changed.'
                : `${line.page ? ` on ${line.page}` : ''}: ${line.what}.`}{' '}
          {line.sale ? (
            <>
              <span data-sale-note className="text-lv-text-2">
                {line.sale}.
              </span>{' '}
            </>
          ) : null}
          {line.blockId ? (
            <Link
              className={link}
              href={`/sites/${workspaceId}/edit?block=${line.blockId}`}
            >
              See it
            </Link>
          ) : null}
          {line.links.length ? (
            <ul className="text-app-small m-0 mt-1 flex flex-col gap-1 pl-5">
              {line.links.map((href) => (
                <li key={href} className="break-all" data-agent-link>
                  Goes to {href}
                </li>
              ))}
            </ul>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
