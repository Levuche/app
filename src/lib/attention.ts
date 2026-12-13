/**
 * Catch the eye (ui#319, #785): a section's shine or short wiggle, kept on
 * one section of a page. ui's attentionKeeper says which section keeps it;
 * the editor and update_section take it off every other one and say so.
 */
import { attentionKeeper } from '@levuche/ui';

type Section = { id: string; props: Record<string, unknown> };

/** Whether a section's settings give it a shine or a wiggle. */
export function hasAttention(props: Record<string, unknown>): boolean {
  return attentionKeeper([props]) === 0;
}

/**
 * The sections that lose their effect once `chosen` has one: every other
 * section of the page that has one. None when `chosen` has no effect.
 */
export function attentionTakenFrom<S extends Section>(
  sections: readonly S[],
  chosen: string
): S[] {
  const at = sections.findIndex((section) => section.id === chosen);
  if (at < 0 || !hasAttention(sections[at].props)) return [];
  return sections.filter(
    (section, index) => index !== at && hasAttention(section.props)
  );
}

/** A section's settings with its effect taken off. */
export function withoutAttention(
  props: Record<string, unknown>
): Record<string, unknown> {
  const next = { ...props };
  delete next.attention;
  return next;
}

/** Whether a change gave a section an effect it didn't have, or another one. */
export function attentionPicked(
  before: Record<string, unknown>,
  after: Record<string, unknown>
): boolean {
  return (
    hasAttention(after) &&
    JSON.stringify(before.attention ?? null) !==
      JSON.stringify(after.attention ?? null)
  );
}

/** What the creator and an agent are told when the effect moved. */
export function attentionMovedWords(count: number): string {
  return count === 1
    ? 'Catch the eye plays on one section per page, so it’s now off the section that had it.'
    : `Catch the eye plays on one section per page, so it’s now off the ${count} sections that had it.`;
}
