import type { Example } from '@levuche/ui';

/** The kind that shows every example. */
export const EVERY_KIND = '';

const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

/** One of each kind in turn, so a list of them all starts varied. */
function mixed(groups: readonly (readonly Example[])[]): Example[] {
  const longest = Math.max(0, ...groups.map((group) => group.length));
  return Array.from({ length: longest }, (_, i) =>
    groups.flatMap((group) => group[i] ?? [])
  ).flat();
}

/**
 * The examples to offer on Make a page (#1648): those of a kind, or of
 * every kind in turn, that hold every word searched in their name, their
 * line about themselves or their kind's name.
 */
export function findExamples(
  kinds: readonly { id: string; title: string }[],
  examplesOf: (kind: string) => readonly Example[],
  kind: string,
  search: string
): Example[] {
  const words = plain(search).split(/\s+/).filter(Boolean);
  return mixed(
    kinds
      .filter((one) => kind === EVERY_KIND || one.id === kind)
      .map((one) =>
        examplesOf(one.id).filter((example) => {
          const text = plain(`${example.name} ${example.tagline} ${one.title}`);
          return words.every((word) => text.includes(word));
        })
      )
  );
}
