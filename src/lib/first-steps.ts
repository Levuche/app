/**
 * The first steps on a site's overview (#25): what a new creator does to get
 * their page out, each with the screen that does it. The card hides once
 * every step is done. Adding a product and a first sale join the list when
 * selling opens (#28).
 */
export interface FirstStep {
  id: 'address' | 'links' | 'policies' | 'publish';
  label: string;
  /** Where the step is done, after /sites/<workspace id>. */
  path: string;
  done: boolean;
}

interface BlockLike {
  type: string;
  props: Record<string, unknown>;
}

const filled = (value: unknown) =>
  Array.isArray(value)
    ? value.length > 0
    : typeof value === 'string' && value.trim() !== '';

/**
 * Whether the page has something beyond its header: a link, a social
 * profile, a video or any other block that's been filled in. The starting
 * layout's lists are empty, so a new site has nothing yet.
 */
export function hasOwnContent(blocks: BlockLike[]): boolean {
  return blocks.some(
    (block) =>
      block.type !== 'creator-header' && Object.values(block.props).some(filled)
  );
}

export function firstSteps(site: {
  blocks: BlockLike[];
  policies: number;
  published: boolean;
}): FirstStep[] {
  return [
    { id: 'address', label: 'Claim your address', path: '', done: true },
    {
      id: 'links',
      label: 'Add your links to your page',
      path: '/edit',
      done: hasOwnContent(site.blocks),
    },
    {
      id: 'policies',
      label: 'Link to your policies',
      path: '/policies',
      done: site.policies > 0,
    },
    {
      id: 'publish',
      label: 'Publish your page',
      path: '/publish',
      done: site.published,
    },
  ];
}
